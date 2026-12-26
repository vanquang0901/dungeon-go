/**
 * Gắn lớp đồng bộ vào trình duyệt: mở nơi lưu Supabase cho phiên đăng nhập hiện tại, chọn
 * bản save trước khi game khởi động, rồi nghe mọi lần game lưu để đẩy lên tài khoản.
 */

import { setSaveListener } from "../core/save";
import { openCloudStore } from "./supabaseStore";
import { type BootResult, CloudSync, type KeyValue } from "./sync";

export interface CloudSession {
  sync: CloudSync;
  result: BootResult;
  dispose(): void;
}

/** localStorage có thể bị chặn (chế độ riêng tư): khi đó coi như bộ đệm rỗng. */
const safeStorage: KeyValue = {
  getItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    window.localStorage.setItem(key, value);
  },
  removeItem(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // không có gì để xoá
    }
  },
};

// Các lần mở nối đuôi nhau: React dev gắn component hai lần, và hai lần chọn save chạy song
// song có thể cùng tạo dòng đầu tiên trên tài khoản.
let queue: Promise<unknown> = Promise.resolve();
let active: CloudSync | null = null;

/** Lớp đồng bộ của phiên chơi hiện tại (null trước khi mở xong). */
export function currentCloud() {
  return active;
}

export function openCloudSession(): Promise<CloudSession> {
  const run = queue.then(async (): Promise<CloudSession> => {
    const store = await openCloudStore();
    const sync = new CloudSync(store, safeStorage);
    const result = await sync.boot();

    const onHide = () => {
      if (document.visibilityState === "hidden") void sync.flush(true);
    };
    const onLeave = () => void sync.flush(true);
    const onOnline = () => void sync.retry();
    setSaveListener((save) => sync.notify(save));
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("online", onOnline);
    active = sync;

    return {
      sync,
      result,
      dispose() {
        void sync.flush();
        document.removeEventListener("visibilitychange", onHide);
        window.removeEventListener("pagehide", onLeave);
        window.removeEventListener("online", onOnline);
        if (active === sync) {
          active = null;
          setSaveListener(null);
        }
        sync.dispose();
      },
    };
  });
  queue = run.catch(() => undefined);
  return run;
}
