/**
 * Nơi lưu save trên Supabase: bảng `eternal_rift_saves`, mỗi tài khoản một dòng, được RLS
 * giới hạn về đúng người chơi đang đăng nhập (xem supabase/migrations).
 */

import { createBrowserClient } from "@supabase/ssr";
import type { Database, Json } from "@/lib/supabase/database.types";
import { getSupabaseEnv } from "@/lib/supabase/env";
import type { SaveData } from "../core/save";
import { CloudError, type CloudRow, type CloudStore } from "./sync";

const TABLE = "eternal_rift_saves";
const REQUEST_TIMEOUT_MS = 12000;

type PgError = { code?: string; message?: string };

function toCloudError(error: PgError): CloudError {
  const code = error.code ?? "";
  const message = error.message ?? "";
  if (code === "23505") return new CloudError("duplicate", message);
  if (code === "PGRST205" || code === "42P01") return new CloudError("missing_table", message);
  if (code === "42501") return new CloudError("forbidden", message);
  if (!code || /fetch|network/i.test(message)) return new CloudError("network", message);
  return new CloudError("unknown", message);
}

/**
 * Mở nơi lưu cho người chơi đang đăng nhập. Trả null khi chưa cấu hình Supabase hoặc chưa
 * đăng nhập: game khi đó chỉ lưu trên máy như trước.
 */
export async function openCloudStore(): Promise<CloudStore | null> {
  let env: { url: string; publishableKey: string };
  try {
    env = getSupabaseEnv();
  } catch {
    return null;
  }

  // Bật keepalive cho đúng request đẩy save lúc tab sắp đóng, để trình duyệt không huỷ nó.
  let keepalive = false;
  const supabase = createBrowserClient<Database>(env.url, env.publishableKey, {
    global: {
      // Giới hạn thời gian để mạng treo không giữ người chơi mãi ở màn hình tải.
      fetch: (input, init) =>
        fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS), ...(keepalive ? { keepalive: true } : null) }),
    },
  });

  let userId: string;
  let email: string | null;
  try {
    const { data } = await supabase.auth.getClaims();
    if (!data?.claims?.sub) return null;
    userId = data.claims.sub;
    email = typeof data.claims.email === "string" ? data.claims.email : null;
  } catch {
    return null;
  }

  // Client gọi fetch sau khi lấy token (bất đồng bộ), nên cờ phải bật suốt lúc chờ request.
  const withKeepalive = async <T>(on: boolean | undefined, run: () => PromiseLike<T>): Promise<T> => {
    if (!on) return run();
    keepalive = true;
    try {
      return await run();
    } finally {
      keepalive = false;
    }
  };

  const toRow = (r: { data?: Json; revision: number; updated_at: string }, data: unknown): CloudRow => ({
    data: r.data ?? data,
    revision: Number(r.revision),
    updatedAt: r.updated_at,
  });

  return {
    userId,
    email,

    async fetch() {
      const { data, error } = await supabase.from(TABLE).select("data, revision, updated_at").eq("user_id", userId).maybeSingle();
      if (error) throw toCloudError(error);
      return data ? toRow(data, data.data) : null;
    },

    async insert(save: SaveData, opts) {
      const payload = save as unknown as Json;
      const { data, error } = await withKeepalive(opts?.keepalive, () =>
        supabase.from(TABLE).insert({ user_id: userId, data: payload }).select("revision, updated_at").single(),
      );
      if (error) throw toCloudError(error);
      return toRow(data, save);
    },

    async update(save: SaveData, revision: number, opts) {
      const payload = save as unknown as Json;
      const { data, error } = await withKeepalive(opts?.keepalive, () =>
        supabase.from(TABLE).update({ data: payload }).eq("user_id", userId).eq("revision", revision).select("revision, updated_at").maybeSingle(),
      );
      if (error) throw toCloudError(error);
      // Không dòng nào khớp: revision đã bị thiết bị khác đẩy lên trước.
      return data ? toRow(data, save) : null;
    },
  };
}
