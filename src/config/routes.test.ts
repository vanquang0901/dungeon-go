import { describe, expect, it } from "vitest";
import { getSafeRedirectPath } from "@/lib/auth/redirect";
import {
  isApiPath,
  isPublicPage,
  isSessionlessPage,
  PUBLIC_PAGES,
  ROUTES,
} from "./routes";

describe("phân loại đường dẫn", () => {
  it("trang chủ, đăng nhập và game là public, còn lại mặc định là private", () => {
    expect(PUBLIC_PAGES).toEqual([ROUTES.home, ROUTES.login, ROUTES.play]);
    expect(isPublicPage(ROUTES.play)).toBe(true);
    expect(isPublicPage(ROUTES.home)).toBe(true);
    expect(isPublicPage(ROUTES.login)).toBe(true);
    expect(isPublicPage(ROUTES.dashboard)).toBe(false);
    expect(isPublicPage("/trang-chua-khai-bao")).toBe(false);
  });

  it("chỉ trang game bỏ qua session Supabase", () => {
    expect(isSessionlessPage(ROUTES.play)).toBe(true);
    expect(isSessionlessPage(ROUTES.home)).toBe(false);
    expect(isSessionlessPage(ROUTES.dashboard)).toBe(false);
    expect(isSessionlessPage("/play/khac")).toBe(false);
  });

  it("chỉ /apis và các đường dẫn con mới là API", () => {
    expect(isApiPath("/apis")).toBe(true);
    expect(isApiPath("/apis/health")).toBe(true);
    expect(isApiPath("/apis-khac")).toBe(false);
    expect(isApiPath("/dashboard")).toBe(false);
  });
});

describe("đường dẫn quay lại sau khi đăng nhập", () => {
  it("giữ nguyên đường dẫn nội bộ kèm query", () => {
    expect(getSafeRedirectPath("/dashboard?tab=trang-bi")).toBe("/dashboard?tab=trang-bi");
  });

  it("thiếu hoặc trỏ ra ngoài thì về dashboard", () => {
    for (const next of [undefined, "", "dashboard", "https://evil.com", "//evil.com", "/.//evil.com"]) {
      expect(getSafeRedirectPath(next), String(next)).toBe(ROUTES.dashboard);
    }
  });
});
