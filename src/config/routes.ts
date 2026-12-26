export const ROUTES = {
  home: "/",
  login: "/login",
  dashboard: "/dashboard",
  play: "/play",
} as const;

export const API_PREFIX = "/apis";

/**
 * Các trang xem được khi chưa đăng nhập, đồng thời là nội dung của sitemap.xml.
 * Mọi trang không có trong danh sách này mặc định là private (xem src/proxy.ts).
 */
export const PUBLIC_PAGES: readonly string[] = [
  ROUTES.home,
  ROUTES.login,
  ROUTES.play,
];

/**
 * Trang chạy hoàn toàn ở trình duyệt nên server không cần đọc session. Game tự đọc session
 * và đồng bộ save lên Supabase bằng client trình duyệt (src/features/eternal-rift/cloud).
 * proxy.ts bỏ qua Supabase cho các trang này, nên game chơi được cả khi chưa điền key.
 */
export const SESSIONLESS_PAGES: readonly string[] = [ROUTES.play];

/** Các nhánh private, khai báo để robots.txt chặn crawler. */
export const PRIVATE_PREFIXES: readonly string[] = [ROUTES.dashboard];

export function isApiPath(pathname: string) {
  return pathname === API_PREFIX || pathname.startsWith(`${API_PREFIX}/`);
}

export function isPublicPage(pathname: string) {
  return PUBLIC_PAGES.includes(pathname);
}

export function isSessionlessPage(pathname: string) {
  return SESSIONLESS_PAGES.includes(pathname);
}
