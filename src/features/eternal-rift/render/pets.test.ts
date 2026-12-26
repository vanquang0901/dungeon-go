import { afterEach, describe, expect, it, vi } from "vitest";
import { PET_IDS } from "../meta/pets";
import type { Ctx } from "./draw";
import { drawPet, type PetAnim, petIconUrl } from "./pets";

/** Ctx giả: mọi lệnh vẽ là hàm rỗng; save/restore giữ globalAlpha như canvas thật và được đếm để bắt lỗi lệch ngăn xếp. */
function fakeCtx() {
  const stat = { save: 0, restore: 0, calls: 0 };
  const grad = { addColorStop() {} };
  const store: Record<string, unknown> = {};
  const alphas: unknown[] = [];
  const ctx = new Proxy(store, {
    get(t, k: string) {
      if (k in t) return t[k];
      if (k === "save") return () => { stat.save += 1; alphas.push(t.globalAlpha); };
      if (k === "restore") return () => { stat.restore += 1; if (alphas.length) t.globalAlpha = alphas.pop(); };
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => grad;
      if (k === "measureText") return () => ({ width: 10 });
      return () => { stat.calls += 1; };
    },
    set(t, k: string, v) {
      t[k] = v;
      return true;
    },
  }) as unknown as Ctx;
  ctx.globalAlpha = 1;
  return { ctx, stat };
}

const ANIMS: PetAnim[] = ["idle", "run", "win", "lose"];

describe("render/pets", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("vẽ được mọi loài × animation × dạng tiến hoá mà không ném lỗi", () => {
    for (const id of PET_IDS) {
      for (const anim of ANIMS) {
        for (const evolved of [false, true]) {
          for (const time of [0, 0.37, 1.9, 12.345, 600.1]) {
            const { ctx, stat } = fakeCtx();
            expect(() => drawPet(ctx, id, 100, 200, { anim, time, evolved })).not.toThrow();
            expect(stat.calls).toBeGreaterThan(40);
            // trạng thái canvas phải được trả lại nguyên vẹn
            expect(stat.save).toBe(stat.restore);
            expect(ctx.globalAlpha).toBe(1);
          }
        }
      }
    }
  });

  it("nhận đủ các tuỳ chọn: lật, chớp sáng, mờ, không bóng, tỉ lệ", () => {
    for (const id of PET_IDS) {
      const { ctx, stat } = fakeCtx();
      expect(() => drawPet(ctx, id, 0, 0, { time: 3.3, anim: "run", flip: -1, flash: 0.7, alpha: 0.5, shadow: false, scale: 2.4, evolved: true })).not.toThrow();
      expect(() => drawPet(ctx, id, 0, 0, { time: -2 })).not.toThrow();
      expect(stat.save).toBe(stat.restore);
    }
  });

  it("id lạ rơi về Slime Mật thay vì ném lỗi", () => {
    const { ctx } = fakeCtx();
    expect(() => drawPet(ctx, "khong_co" as never, 0, 0, { time: 1 })).not.toThrow();
  });

  it("petIconUrl dựng ảnh một lần rồi lấy từ cache", () => {
    let made = 0;
    vi.stubGlobal("document", {
      createElement: () => {
        made += 1;
        return { width: 0, height: 0, getContext: () => fakeCtx().ctx, toDataURL: () => `data:image/png;base64,${made}` };
      },
    });
    const a = petIconUrl("drake", true, 64);
    const b = petIconUrl("drake", true, 64);
    expect(a).toBe(b);
    expect(a.startsWith("data:image/png")).toBe(true);
    expect(made).toBe(1);
    expect(petIconUrl("drake", false, 64)).not.toBe(a);
    for (const id of PET_IDS) expect(petIconUrl(id).startsWith("data:")).toBe(true);
  });
});
