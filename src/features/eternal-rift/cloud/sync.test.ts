import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newSave, SAVE_KEY, type SaveData } from "../core/save";
import { BACKUP_KEY, CloudError, type CloudRow, type CloudStore, CloudSync, isFreshSave, type KeyValue, SYNC_KEY } from "./sync";

const USER = "user-a";

class MemoryCache implements KeyValue {
  map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  save(): SaveData | null {
    const t = this.map.get(SAVE_KEY);
    return t ? (JSON.parse(t) as SaveData) : null;
  }
  meta() {
    return JSON.parse(this.map.get(SYNC_KEY) ?? "null") as { owner: string | null; revision: number; dirty: boolean } | null;
  }
}

/** Bảng eternal_rift_saves thu nhỏ: một dòng, revision tăng sau mỗi lần ghi. */
class FakeStore implements CloudStore {
  userId = USER;
  email = "a@example.com";
  row: CloudRow | null = null;
  inserts = 0;
  updates = 0;
  fetches = 0;
  failFetch: CloudError | null = null;
  failWrite: CloudError | null = null;
  /** Chạy ngay trước khi một lần ghi được áp dụng (giả lập thiết bị khác chen vào). */
  beforeWrite: (() => void) | null = null;

  async fetch() {
    this.fetches += 1;
    if (this.failFetch) throw this.failFetch;
    return this.row ? { ...this.row } : null;
  }
  async insert(data: SaveData) {
    this.inserts += 1;
    this.beforeWrite?.();
    if (this.failWrite) throw this.failWrite;
    if (this.row) throw new CloudError("duplicate", "duplicate key");
    this.row = { data: JSON.parse(JSON.stringify(data)), revision: 1, updatedAt: "2026-12-26T10:00:00Z" };
    return { ...this.row };
  }
  async update(data: SaveData, revision: number) {
    this.updates += 1;
    this.beforeWrite?.();
    if (this.failWrite) throw this.failWrite;
    if (!this.row || this.row.revision !== revision) return null;
    this.row = { data: JSON.parse(JSON.stringify(data)), revision: revision + 1, updatedAt: "2026-12-26T10:05:00Z" };
    return { ...this.row };
  }
  /** Thiết bị khác lưu đè lên tài khoản. */
  remoteWrite(save: SaveData) {
    this.row = { data: JSON.parse(JSON.stringify(save)), revision: (this.row?.revision ?? 0) + 1, updatedAt: "2026-12-26T11:00:00Z" };
  }
}

function played(gold: number, level = 3): SaveData {
  const s = newSave();
  s.gold = gold;
  s.level = level;
  s.records.runs = 2;
  return s;
}

function setup(opts: { local?: SaveData; meta?: { owner: string | null; revision: number; dirty: boolean }; row?: SaveData; rowRevision?: number; store?: boolean } = {}) {
  const cache = new MemoryCache();
  if (opts.local) cache.setItem(SAVE_KEY, JSON.stringify(opts.local));
  if (opts.meta) cache.setItem(SYNC_KEY, JSON.stringify(opts.meta));
  const store = new FakeStore();
  if (opts.row) store.row = { data: JSON.parse(JSON.stringify(opts.row)), revision: opts.rowRevision ?? 1, updatedAt: "2026-12-25T09:00:00Z" };
  const sync = new CloudSync(opts.store === false ? null : store, cache, { debounceMs: 2000, maxWaitMs: 8000, retryMs: 15000 });
  return { cache, store, sync };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("CloudSync: chọn bản save lúc mở game", () => {
  it("save mới tinh được nhận ra là chưa có tiến trình", () => {
    expect(isFreshSave(newSave())).toBe(true);
    expect(isFreshSave(played(10))).toBe(false);
  });

  it("khách chưa đăng nhập: chỉ lưu trên máy, không gọi máy chủ", async () => {
    const { sync, cache } = setup({ local: played(50), store: false });
    expect(await sync.boot()).toEqual({ kind: "ready" });
    expect(sync.status.mode).toBe("guest");
    sync.notify(played(60));
    await vi.advanceTimersByTimeAsync(20000);
    expect(cache.meta()).toEqual({ owner: null, revision: 0, dirty: true });
  });

  it("tài khoản chưa có save: tiến trình trên máy được đưa lên", async () => {
    const { sync, store, cache } = setup({ local: played(281) });
    expect(await sync.boot()).toEqual({ kind: "ready" });
    expect(store.inserts).toBe(1);
    expect((store.row?.data as SaveData).gold).toBe(281);
    expect(cache.meta()).toEqual({ owner: USER, revision: 1, dirty: false });
    expect(sync.status).toMatchObject({ mode: "cloud", state: "idle", email: "a@example.com" });
  });

  it("tài khoản chưa có save và máy cũng chưa chơi: không tạo dòng rỗng, lần lưu đầu mới tạo", async () => {
    const { sync, store, cache } = setup();
    await sync.boot();
    expect(store.inserts).toBe(0);
    sync.notify(played(5));
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.inserts).toBe(1);
    expect(cache.meta()).toEqual({ owner: USER, revision: 1, dirty: false });
  });

  it("máy mới, tài khoản đã có save: tải bản tài khoản về", async () => {
    const { sync, cache } = setup({ row: played(900, 7), rowRevision: 4 });
    expect(await sync.boot()).toEqual({ kind: "ready" });
    expect(cache.save()?.gold).toBe(900);
    expect(cache.meta()).toEqual({ owner: USER, revision: 4, dirty: false });
  });

  it("bản trên máy sạch nhưng cũ hơn tài khoản: lấy bản tài khoản; cùng revision thì giữ nguyên", async () => {
    const older = setup({ local: played(100), meta: { owner: USER, revision: 2, dirty: false }, row: played(700), rowRevision: 5 });
    await older.sync.boot();
    expect(older.cache.save()?.gold).toBe(700);
    expect(older.cache.meta()?.revision).toBe(5);

    const same = setup({ local: played(100), meta: { owner: USER, revision: 5, dirty: false }, row: played(100), rowRevision: 5 });
    await same.sync.boot();
    expect(same.store.updates + same.store.inserts).toBe(0);
    expect(same.cache.save()?.gold).toBe(100);
  });

  it("lần trước tắt game khi chưa kịp đẩy: đẩy nốt nếu tài khoản chưa đổi", async () => {
    const { sync, store, cache } = setup({ local: played(450), meta: { owner: USER, revision: 3, dirty: true }, row: played(400), rowRevision: 3 });
    expect(await sync.boot()).toEqual({ kind: "ready" });
    expect((store.row?.data as SaveData).gold).toBe(450);
    expect(cache.meta()).toEqual({ owner: USER, revision: 4, dirty: false });
  });

  it("tiến trình của khách gặp tài khoản đã có save: hỏi người chơi, không tự ghi đè", async () => {
    const { sync, store, cache } = setup({ local: played(281, 2), row: played(900, 7), rowRevision: 4 });
    const res = await sync.boot();
    expect(res).toMatchObject({ kind: "conflict", reason: "guest", local: { gold: 281, level: 2 }, cloud: { gold: 900, level: 7 } });
    expect(store.updates + store.inserts).toBe(0);
    expect(cache.save()?.gold).toBe(281);
    // trong lúc chờ chọn, game có lưu cũng không được đẩy lên
    sync.notify(played(300));
    await vi.advanceTimersByTimeAsync(20000);
    expect(store.updates).toBe(0);
  });

  it("chọn bản tài khoản: bản trên máy được giữ làm dự phòng", async () => {
    const { sync, cache } = setup({ local: played(281, 2), row: played(900, 7), rowRevision: 4 });
    await sync.boot();
    await sync.resolve("cloud");
    expect(cache.save()?.gold).toBe(900);
    expect((JSON.parse(cache.getItem(BACKUP_KEY) ?? "{}") as SaveData).gold).toBe(281);
    expect(cache.meta()).toEqual({ owner: USER, revision: 4, dirty: false });
    expect(sync.status.state).toBe("idle");
  });

  it("chọn bản trên máy: ghi đè lên tài khoản", async () => {
    const { sync, store, cache } = setup({ local: played(281, 2), row: played(900, 7), rowRevision: 4 });
    await sync.boot();
    await sync.resolve("local");
    expect((store.row?.data as SaveData).gold).toBe(281);
    expect(cache.meta()).toEqual({ owner: USER, revision: 5, dirty: false });
  });

  it("hai thiết bị cùng đi tiếp từ một bản: báo xung đột", async () => {
    const { sync } = setup({ local: played(450), meta: { owner: USER, revision: 3, dirty: true }, row: played(800), rowRevision: 6 });
    expect(await sync.boot()).toMatchObject({ kind: "conflict", reason: "diverged" });
  });

  it("máy đang giữ save của tài khoản khác: không bao giờ đẩy nó lên tài khoản này", async () => {
    const withRow = setup({ local: played(5000), meta: { owner: "user-b", revision: 9, dirty: true }, row: played(120), rowRevision: 2 });
    expect(await withRow.sync.boot()).toEqual({ kind: "ready" });
    expect(withRow.store.updates + withRow.store.inserts).toBe(0);
    expect(withRow.cache.save()?.gold).toBe(120);

    const noRow = setup({ local: played(5000), meta: { owner: "user-b", revision: 9, dirty: false } });
    expect(await noRow.sync.boot()).toEqual({ kind: "ready" });
    expect(noRow.store.inserts).toBe(0);
    expect(noRow.cache.save()).toBeNull();
    expect(noRow.cache.meta()).toEqual({ owner: USER, revision: 0, dirty: false });
  });

  it("máy chủ lỗi lúc mở game: vẫn chơi bằng bản trên máy và nói rõ lý do", async () => {
    const { sync, store, cache } = setup({ local: played(281) });
    store.failFetch = new CloudError("missing_table", "relation does not exist");
    expect(await sync.boot()).toEqual({ kind: "ready" });
    expect(sync.status.mode).toBe("unavailable");
    expect(sync.status.detail).toContain("migration");
    sync.notify(played(300));
    await vi.advanceTimersByTimeAsync(20000);
    expect(store.inserts + store.updates).toBe(0);
    expect(cache.save()?.gold).toBe(281);
    expect(cache.meta()?.dirty).toBe(true);
  });
});

describe("CloudSync: đẩy save khi đang chơi", () => {
  async function ready(gold = 100) {
    const ctx = setup({ local: played(gold), meta: { owner: USER, revision: 1, dirty: false }, row: played(gold), rowRevision: 1 });
    await ctx.sync.boot();
    return ctx;
  }

  it("gom nhiều lần lưu liên tiếp thành một lần đẩy", async () => {
    const { sync, store, cache } = await ready();
    const live = played(100);
    for (let i = 1; i <= 5; i++) {
      live.gold = 100 + i;
      sync.notify(live);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(store.updates).toBe(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.updates).toBe(1);
    expect((store.row?.data as SaveData).gold).toBe(105);
    expect(cache.meta()).toEqual({ owner: USER, revision: 2, dirty: false });
    expect(sync.status.state).toBe("idle");
  });

  it("lưu dồn dập vẫn được đẩy trong giới hạn chờ tối đa", async () => {
    const { sync, store } = await ready();
    const live = played(100);
    for (let i = 0; i < 12; i++) {
      live.gold += 1;
      sync.notify(live);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(store.updates).toBeGreaterThanOrEqual(1);
  });

  it("save đổi tiếp trong lúc request đang bay: đẩy thêm một lượt, không mất thay đổi", async () => {
    const { sync, store, cache } = await ready();
    const live = played(100);
    live.gold = 200;
    sync.notify(live);
    store.beforeWrite = () => {
      store.beforeWrite = null;
      live.gold = 300;
      sync.notify(live);
    };
    await vi.advanceTimersByTimeAsync(2000);
    expect((store.row?.data as SaveData).gold).toBe(200);
    expect(cache.meta()?.dirty).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect((store.row?.data as SaveData).gold).toBe(300);
    expect(cache.meta()).toEqual({ owner: USER, revision: 3, dirty: false });
  });

  it("flush đẩy ngay không chờ", async () => {
    const { sync, store } = await ready();
    sync.notify(played(555));
    await sync.flush(true);
    expect(store.updates).toBe(1);
    expect((store.row?.data as SaveData).gold).toBe(555);
  });

  it("thiết bị khác vừa lưu: dừng đẩy và chờ người chơi quyết định", async () => {
    const { sync, store, cache } = await ready();
    store.remoteWrite(played(9000, 12));
    sync.notify(played(150));
    await vi.advanceTimersByTimeAsync(2000);
    expect(sync.status.state).toBe("conflict");
    expect((store.row?.data as SaveData).gold).toBe(9000);
    const before = store.updates;
    sync.notify(played(160));
    await vi.advanceTimersByTimeAsync(30000);
    expect(store.updates).toBe(before);
    expect(cache.meta()?.dirty).toBe(true);
  });

  it("xung đột giữa lúc chơi: giữ bản đang chơi thì ghi đè tài khoản", async () => {
    const { sync, store, cache } = await ready();
    store.remoteWrite(played(9000, 12));
    sync.notify(played(150));
    await vi.advanceTimersByTimeAsync(2000);
    await sync.resolveLive("local");
    expect((store.row?.data as SaveData).gold).toBe(150);
    expect(sync.status.state).toBe("idle");
    expect(cache.meta()).toEqual({ owner: USER, revision: 3, dirty: false });
  });

  it("xung đột giữa lúc chơi: tải bản tài khoản về máy và giữ bản cũ làm dự phòng", async () => {
    const { sync, store, cache } = await ready();
    store.remoteWrite(played(9000, 12));
    const live = played(150);
    cache.setItem(SAVE_KEY, JSON.stringify(live));
    sync.notify(live);
    await vi.advanceTimersByTimeAsync(2000);
    await sync.resolveLive("cloud");
    expect(cache.save()?.gold).toBe(9000);
    expect((JSON.parse(cache.getItem(BACKUP_KEY) ?? "{}") as SaveData).gold).toBe(150);
    expect(cache.meta()).toEqual({ owner: USER, revision: 2, dirty: false });
  });

  it("mất mạng: báo lỗi, giữ thay đổi và tự thử lại", async () => {
    const { sync, store, cache } = await ready();
    store.failWrite = new CloudError("network", "Failed to fetch");
    sync.notify(played(175));
    await vi.advanceTimersByTimeAsync(2000);
    expect(sync.status).toMatchObject({ mode: "cloud", state: "error" });
    expect(cache.meta()?.dirty).toBe(true);
    store.failWrite = null;
    await vi.advanceTimersByTimeAsync(15000);
    expect((store.row?.data as SaveData).gold).toBe(175);
    expect(sync.status.state).toBe("idle");
    expect(cache.meta()?.dirty).toBe(false);
  });

  it("hai thiết bị cùng tạo dòng đầu tiên: bên đến sau không ghi đè", async () => {
    const { sync, store } = setup();
    await sync.boot();
    sync.notify(played(40));
    store.beforeWrite = () => {
      store.beforeWrite = null;
      store.remoteWrite(played(70));
    };
    await vi.advanceTimersByTimeAsync(2000);
    expect(sync.status.state).toBe("conflict");
    expect((store.row?.data as SaveData).gold).toBe(70);
  });
});
