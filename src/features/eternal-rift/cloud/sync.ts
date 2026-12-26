/**
 * Đồng bộ save lên Supabase.
 *
 * Game vẫn đọc/ghi localStorage tức thời như cũ (writeSave); lớp này coi bản trên máy là
 * bộ đệm và lo ba việc: chọn đúng bản save khi mở game, đẩy thay đổi lên tài khoản sau
 * mỗi lần lưu, và không bao giờ lặng lẽ ghi đè tiến trình mới hơn từ thiết bị khác.
 * Không phụ thuộc DOM hay Supabase: nơi lưu được truyền vào qua `CloudStore`.
 */

import { normalizeSave, SAVE_KEY, type SaveData } from "../core/save";

export const SYNC_KEY = "eternal-rift-sync-v1";
/** Bản save trên máy bị thay bằng bản tài khoản được giữ lại ở đây, phòng khi chọn nhầm. */
export const BACKUP_KEY = "eternal-rift-save-backup";

export interface CloudRow {
  data: unknown;
  revision: number;
  updatedAt: string;
}

export interface CloudStore {
  readonly userId: string;
  readonly email: string | null;
  /** Dòng save của tài khoản, hoặc null nếu chưa từng lưu. */
  fetch(): Promise<CloudRow | null>;
  /** Tạo dòng đầu tiên. Ném CloudError("duplicate") nếu thiết bị khác vừa tạo trước. */
  insert(data: SaveData, opts?: { keepalive?: boolean }): Promise<CloudRow>;
  /** Ghi đè nếu revision còn khớp. Trả null khi không khớp (thiết bị khác đã ghi). */
  update(data: SaveData, revision: number, opts?: { keepalive?: boolean }): Promise<CloudRow | null>;
}

export type CloudErrorKind = "duplicate" | "missing_table" | "forbidden" | "network" | "unknown";

export class CloudError extends Error {
  constructor(readonly kind: CloudErrorKind, message: string) {
    super(message);
  }
}

/** Phần localStorage mà lớp đồng bộ cần; truyền vào để kiểm thử không cần trình duyệt. */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface SyncMeta {
  /** Tài khoản sở hữu bản save trên máy; null = tiến trình của khách. */
  owner: string | null;
  /** Revision trên tài khoản mà bản trên máy dựa vào; 0 = tài khoản chưa có dòng nào. */
  revision: number;
  /** Trên máy có thay đổi chưa đẩy lên. */
  dirty: boolean;
}

export interface CloudStatus {
  /** guest: chưa đăng nhập. unavailable: đã đăng nhập nhưng không dùng được máy chủ. */
  mode: "guest" | "unavailable" | "cloud";
  state: "idle" | "saving" | "error" | "conflict";
  email: string | null;
  /** Lý do khi mode là unavailable hoặc state là error. */
  detail: string | null;
  lastSyncAt: number | null;
}

export interface SaveSummary {
  name: string;
  level: number;
  gold: number;
  runs: number;
  wins: number;
  bestWave: number;
  minis: number;
  updatedAt: string | null;
}

export type BootResult =
  | { kind: "ready" }
  /** guest: tiến trình khách gặp tài khoản đã có save. diverged: hai thiết bị cùng đi tiếp từ một bản. */
  | { kind: "conflict"; reason: "guest" | "diverged"; local: SaveSummary; cloud: SaveSummary };

export interface SyncOptions {
  /** Chờ bấy nhiêu ms sau lần lưu cuối rồi mới đẩy lên. */
  debounceMs?: number;
  /** Nhưng không để thay đổi nằm chờ quá bấy nhiêu ms. */
  maxWaitMs?: number;
  retryMs?: number;
  now?: () => number;
}

/** Save chưa có tiến trình gì đáng giữ (người chơi mới mở game lần đầu). */
export function isFreshSave(s: SaveData) {
  return (
    s.level <= 1 && s.xp === 0 && s.gold === 0 && s.shards === 0 && s.records.runs === 0 &&
    Object.keys(s.haven.minis).length === 0 && s.haven.board.advXp === 0 && s.haven.expedition.done === 0
  );
}

export function summarize(s: SaveData, updatedAt: string | null = null): SaveSummary {
  return {
    name: s.name, level: s.level, gold: s.gold, runs: s.records.runs, wins: s.records.wins,
    bestWave: s.records.bestWave, minis: Object.keys(s.haven.minis).length, updatedAt,
  };
}

function describe(e: unknown): string {
  if (e instanceof CloudError) {
    if (e.kind === "missing_table") return "Máy chủ chưa có bảng lưu save (chưa chạy migration eternal_rift_saves).";
    if (e.kind === "forbidden") return "Tài khoản chưa được cấp quyền trên bảng lưu save.";
    if (e.kind === "network") return "Không kết nối được máy chủ.";
    return e.message || "Máy chủ lưu trữ báo lỗi.";
  }
  return e instanceof Error && e.message ? e.message : "Máy chủ lưu trữ báo lỗi.";
}

export class CloudSync {
  private meta: SyncMeta;
  private current: CloudStatus;
  private listeners = new Set<() => void>();
  /** Bản save đang sống trong game; chụp lại thành JSON ở thời điểm đẩy. */
  private latest: SaveData | null = null;
  /** Tăng mỗi lần game lưu, để biết lúc đẩy xong còn thay đổi nào mới hơn không. */
  private gen = 0;
  private pushing = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private dirtySince = 0;
  /** Dòng trên tài khoản đang chờ người chơi chọn lúc mở game. */
  private pendingRow: CloudRow | null = null;
  private readonly debounceMs: number;
  private readonly maxWaitMs: number;
  private readonly retryMs: number;
  private readonly now: () => number;

  constructor(private readonly store: CloudStore | null, private readonly cache: KeyValue, opts: SyncOptions = {}) {
    this.debounceMs = opts.debounceMs ?? 2000;
    this.maxWaitMs = opts.maxWaitMs ?? 8000;
    this.retryMs = opts.retryMs ?? 15000;
    this.now = opts.now ?? Date.now;
    this.meta = this.readMeta();
    this.current = { mode: store ? "cloud" : "guest", state: "idle", email: store?.email ?? null, detail: null, lastSyncAt: null };
  }

  /* ------------------------------- trạng thái ------------------------------ */

  get status(): CloudStatus {
    return this.current;
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  private set(patch: Partial<CloudStatus>) {
    this.current = { ...this.current, ...patch };
    for (const fn of this.listeners) fn();
  }

  private readMeta(): SyncMeta {
    try {
      const raw: unknown = JSON.parse(this.cache.getItem(SYNC_KEY) ?? "null");
      if (typeof raw === "object" && raw !== null) {
        const m = raw as Partial<SyncMeta>;
        return {
          owner: typeof m.owner === "string" ? m.owner : null,
          revision: Math.max(0, Math.floor(Number(m.revision) || 0)),
          dirty: m.dirty === true,
        };
      }
    } catch {
      // meta hỏng: coi như bản save của khách
    }
    return { owner: null, revision: 0, dirty: false };
  }

  private writeMeta(patch: Partial<SyncMeta>) {
    this.meta = { ...this.meta, ...patch };
    try {
      this.cache.setItem(SYNC_KEY, JSON.stringify(this.meta));
    } catch {
      // hết chỗ localStorage: lần mở game sau sẽ hỏi lại thay vì đoán
    }
  }

  private readLocal(): SaveData | null {
    try {
      const txt = this.cache.getItem(SAVE_KEY);
      return txt ? normalizeSave(JSON.parse(txt)) : null;
    } catch {
      return null;
    }
  }

  /** Thay bản trên máy bằng bản tài khoản; bản cũ có tiến trình thì giữ lại một bản dự phòng. */
  private adopt(row: CloudRow, keepBackup: boolean) {
    try {
      const old = this.cache.getItem(SAVE_KEY);
      if (keepBackup && old) this.cache.setItem(BACKUP_KEY, old);
      this.cache.setItem(SAVE_KEY, JSON.stringify(row.data));
    } catch {
      // không ghi được bộ đệm: game vẫn chạy bằng bản đang có
    }
    this.latest = null;
    this.writeMeta({ owner: this.store?.userId ?? null, revision: row.revision, dirty: false });
    this.set({ state: "idle", detail: null, lastSyncAt: this.now() });
  }

  private unavailable(e: unknown) {
    this.set({ mode: "unavailable", state: "error", detail: describe(e) });
  }

  /* ------------------------------- lúc mở game ----------------------------- */

  /**
   * Gọi một lần trước khi tạo Game. Xong thì localStorage đã chứa đúng bản save cần chơi,
   * trừ khi trả về "conflict": lúc đó phải hỏi người chơi rồi gọi `resolve`.
   */
  async boot(): Promise<BootResult> {
    const store = this.store;
    if (!store) return { kind: "ready" };
    const local = this.readLocal();
    const hasProgress = !!local && !isFreshSave(local);
    let row: CloudRow | null;
    try {
      row = await store.fetch();
    } catch (e) {
      // Vẫn chơi được bằng bản trên máy; thay đổi được đánh dấu để lần sau đẩy lên.
      this.unavailable(e);
      return { kind: "ready" };
    }
    const mine = this.meta.owner === store.userId;
    const foreign = this.meta.owner !== null && !mine;

    try {
      if (foreign) {
        // Máy này đang giữ save của tài khoản khác: không được đẩy nó lên tài khoản này.
        if (row) {
          this.adopt(row, hasProgress && this.meta.dirty);
        } else {
          if (hasProgress && this.meta.dirty) this.cache.setItem(BACKUP_KEY, this.cache.getItem(SAVE_KEY) ?? "");
          this.cache.removeItem(SAVE_KEY);
          this.writeMeta({ owner: store.userId, revision: 0, dirty: false });
        }
        return { kind: "ready" };
      }

      if (!row) {
        // Tài khoản chưa có save: mang tiến trình trên máy (của khách hoặc của chính họ) lên.
        if (local && hasProgress) {
          const created = await store.insert(local);
          this.writeMeta({ owner: store.userId, revision: created.revision, dirty: false });
          this.set({ lastSyncAt: this.now() });
        } else {
          this.writeMeta({ owner: store.userId, revision: 0, dirty: false });
        }
        return { kind: "ready" };
      }

      if (!local || !hasProgress) {
        this.adopt(row, false);
        return { kind: "ready" };
      }
      if (mine && !this.meta.dirty) {
        if (row.revision !== this.meta.revision) this.adopt(row, false);
        else this.set({ lastSyncAt: this.now() });
        return { kind: "ready" };
      }
      if (mine && row.revision === this.meta.revision) {
        // Lần trước tắt game khi chưa kịp đẩy: tài khoản chưa đổi gì nên đẩy nốt.
        const pushed = await store.update(local, row.revision);
        if (pushed) {
          this.writeMeta({ revision: pushed.revision, dirty: false });
          this.set({ lastSyncAt: this.now() });
          return { kind: "ready" };
        }
        row = (await store.fetch()) ?? row;
      }
    } catch (e) {
      if (!(e instanceof CloudError && e.kind === "duplicate")) {
        this.unavailable(e);
        return { kind: "ready" };
      }
      // Thiết bị khác vừa tạo dòng save trước: lấy về rồi hỏi người chơi.
      try {
        row = await store.fetch();
      } catch (e2) {
        this.unavailable(e2);
        return { kind: "ready" };
      }
      if (!row) return { kind: "ready" };
    }

    this.pendingRow = row;
    this.set({ state: "conflict" });
    return {
      kind: "conflict",
      reason: mine ? "diverged" : "guest",
      local: summarize(local as SaveData),
      cloud: summarize(normalizeSave(row.data), row.updatedAt),
    };
  }

  /** Người chơi chọn giữ bản nào sau khi `boot` báo xung đột. */
  async resolve(choice: "local" | "cloud"): Promise<void> {
    const store = this.store;
    let row = this.pendingRow;
    if (!store || !row) return;
    if (choice === "cloud") {
      this.adopt(row, true);
      this.pendingRow = null;
      return;
    }
    const local = this.readLocal();
    if (!local) {
      this.adopt(row, false);
      this.pendingRow = null;
      return;
    }
    // Ghi đè có chủ ý: dùng revision mới nhất; thử lại một lần nếu vừa có thiết bị khác ghi.
    for (let attempt = 0; attempt < 2; attempt++) {
      const pushed = await store.update(local, row.revision);
      if (pushed) {
        this.pendingRow = null;
        this.writeMeta({ owner: store.userId, revision: pushed.revision, dirty: false });
        this.set({ state: "idle", detail: null, lastSyncAt: this.now() });
        return;
      }
      const again = await store.fetch();
      if (!again) break;
      row = again;
      this.pendingRow = again;
    }
    throw new CloudError("unknown", "Chưa ghi được lên tài khoản, hãy thử lại.");
  }

  /* -------------------------------- khi chơi ------------------------------- */

  /** Game vừa ghi save xuống máy. */
  notify(save: SaveData) {
    this.latest = save;
    this.gen += 1;
    if (!this.meta.dirty) {
      this.dirtySince = this.now();
      this.writeMeta({ dirty: true });
    }
    if (this.current.mode !== "cloud" || this.current.state === "conflict") return;
    const waited = this.now() - this.dirtySince;
    this.schedule(Math.max(0, Math.min(this.debounceMs, this.maxWaitMs - waited)));
  }

  private schedule(ms: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.push();
    }, ms);
  }

  /** Đẩy ngay (khi tab bị ẩn hoặc sắp đóng). `keepalive` để request sống sót qua lúc đóng trang. */
  flush(keepalive = false) {
    if (!this.meta.dirty) return Promise.resolve();
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    return this.push(keepalive);
  }

  /** Thử lại sau khi mất mạng. */
  retry() {
    if (this.current.mode === "cloud" && this.current.state === "error") return this.push();
    return Promise.resolve();
  }

  private async push(keepalive = false): Promise<void> {
    const store = this.store;
    if (!store || this.current.mode !== "cloud" || this.current.state === "conflict") return;
    const live = this.latest ?? this.readLocal();
    if (!live || !this.meta.dirty) return;
    if (this.pushing) return; // lượt đang chạy sẽ tự xếp lượt kế khi thấy gen đã đổi
    this.pushing = true;
    const gen = this.gen;
    // Chụp lại: game tiếp tục sửa object save trong lúc request đang bay.
    const snapshot = JSON.parse(JSON.stringify(live)) as SaveData;
    this.set({ state: "saving" });
    let again = false;
    try {
      const row = this.meta.revision === 0
        ? await store.insert(snapshot, { keepalive })
        : await store.update(snapshot, this.meta.revision, { keepalive });
      if (!row) {
        this.set({ state: "conflict", detail: "Tiến trình trên tài khoản vừa được thay đổi từ thiết bị khác." });
      } else {
        const clean = gen === this.gen;
        this.writeMeta({ owner: store.userId, revision: row.revision, dirty: !clean });
        if (!clean) this.dirtySince = this.now();
        this.set({ state: "idle", detail: null, lastSyncAt: this.now() });
        again = !clean;
      }
    } catch (e) {
      if (e instanceof CloudError && e.kind === "duplicate") {
        this.set({ state: "conflict", detail: "Tài khoản vừa có save từ thiết bị khác." });
      } else {
        this.set({ state: "error", detail: describe(e) });
        this.pushing = false;
        this.schedule(this.retryMs);
        return;
      }
    }
    this.pushing = false;
    if (again) this.schedule(this.debounceMs);
  }

  /**
   * Xung đột phát hiện giữa lúc chơi. "local": ghi đè tài khoản bằng bản đang chơi.
   * "cloud": lấy bản tài khoản về máy; nơi gọi phải tải lại trang để game đọc bản mới.
   */
  async resolveLive(choice: "local" | "cloud"): Promise<void> {
    const store = this.store;
    if (!store || this.current.state !== "conflict") return;
    const row = await store.fetch();
    if (choice === "cloud") {
      if (row) this.adopt(row, true);
      else this.set({ state: "idle", detail: null });
      return;
    }
    this.writeMeta({ revision: row ? row.revision : 0, dirty: true });
    this.set({ state: "idle", detail: null });
    await this.push();
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.listeners.clear();
  }
}
