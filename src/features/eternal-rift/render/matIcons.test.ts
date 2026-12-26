import { afterEach, describe, expect, it, vi } from "vitest";
import { RELICS } from "../meta/collections";
import { MAT_BY_ID, MAT_IDS, type MatShape } from "../meta/materials";
import { POTION_IDS } from "../meta/progress";
import type { Ctx } from "./draw";
import { drawMatIcon, drawPotionIcon, drawRelicIcon, matIconUrl, potionIconUrl, relicIconUrl } from "./matIcons";

const TAU = Math.PI * 2;
type Mat = [number, number, number, number, number, number];

/** Ctx giả có theo dõi ma trận + vùng cắt để đo phạm vi nét vẽ; còn lại là hàm rỗng. */
function fakeCtx() {
  const stat = { save: 0, restore: 0, draws: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, sig: 0 };
  const fills: unknown[] = []; // mọi màu đã dùng để tô, kể cả điểm dừng gradient
  const grad = { addColorStop(_o: number, col: string) { fills.push(col); } };
  const store: Record<string, unknown> = {};
  const stack: { m: Mat; clipped: boolean; props: Record<string, unknown> }[] = [];
  let m: Mat = [1, 0, 0, 1, 0, 0];
  let clipped = false;

  const dev = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const add = (x: number, y: number) => {
    const p = dev(x, y);
    stat.sig = (stat.sig * 31 + Math.round(p[0] * 10) * 7 + Math.round(p[1] * 10)) % 1000003; // dấu vân tay hình dạng
    if (clipped) return;
    stat.x0 = Math.min(stat.x0, p[0]);
    stat.y0 = Math.min(stat.y0, p[1]);
    stat.x1 = Math.max(stat.x1, p[0]);
    stat.y1 = Math.max(stat.y1, p[1]);
  };
  const mul = (n: Mat) => {
    m = [
      m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
    ];
  };
  const round = (x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number) => {
    const d = Math.min(TAU, Math.abs(a1 - a0)) * Math.sign(a1 - a0);
    for (let i = 0; i <= 24; i++) {
      const a = a0 + (d * i) / 24;
      const ex = Math.cos(a) * rx;
      const ey = Math.sin(a) * ry;
      add(x + ex * Math.cos(rot) - ey * Math.sin(rot), y + ex * Math.sin(rot) + ey * Math.cos(rot));
    }
  };
  const draw = () => { stat.draws += 1; };

  const api: Record<string, (...a: number[]) => unknown> = {
    save: () => { stat.save += 1; stack.push({ m, clipped, props: { ...store } }); },
    restore: () => {
      stat.restore += 1;
      const s = stack.pop();
      if (!s) return;
      m = s.m;
      clipped = s.clipped;
      for (const k of Object.keys(store)) delete store[k];
      Object.assign(store, s.props);
    },
    translate: (x, y) => mul([1, 0, 0, 1, x, y]),
    rotate: (a) => mul([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]),
    scale: (x, y) => mul([x, 0, 0, y, 0, 0]),
    clip: () => { clipped = true; },
    moveTo: add,
    lineTo: add,
    // điểm điều khiển nằm ngoài đường cong nên chỉ tính điểm cuối
    quadraticCurveTo: (_cx, _cy, x, y) => add(x, y),
    bezierCurveTo: (_ax, _ay, _bx, _by, x, y) => add(x, y),
    arc: (x, y, r, a0, a1) => round(x, y, r, r, 0, a0, a1),
    ellipse: (x, y, rx, ry, rot, a0, a1) => round(x, y, rx, ry, rot, a0, a1),
    rect: (x, y, w, h) => { add(x, y); add(x + w, y + h); },
    fillRect: (x, y, w, h) => { draw(); fills.push(store.fillStyle); add(x, y); add(x + w, y + h); },
    fill: () => { draw(); fills.push(store.fillStyle); },
    stroke: draw,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText: () => ({ width: 10 }),
  };

  const ctx = new Proxy(store, {
    get(t, k: string) {
      if (k in api) return api[k];
      if (k in t) return t[k];
      return () => {};
    },
    set(t, k: string, v) {
      t[k] = v;
      return true;
    },
  }) as unknown as Ctx;
  ctx.globalAlpha = 1;
  return { ctx, stat, fills };
}

/** Icon tâm (cx, cy) phải nằm trong ô vuông cạnh `size` (cho phép nửa bề dày viền). */
function expectInside(stat: { x0: number; y0: number; x1: number; y1: number }, cx: number, cy: number, size: number, label: string) {
  const half = size / 2 + size * 0.01;
  expect(stat.x0, `${label} trái`).toBeGreaterThanOrEqual(cx - half);
  expect(stat.x1, `${label} phải`).toBeLessThanOrEqual(cx + half);
  expect(stat.y0, `${label} trên`).toBeGreaterThanOrEqual(cy - half);
  expect(stat.y1, `${label} dưới`).toBeLessThanOrEqual(cy + half);
  // và đủ lớn để đọc được: chiếm ít nhất 60% ô theo chiều lớn hơn
  expect(Math.max(stat.x1 - stat.x0, stat.y1 - stat.y0), `${label} cỡ`).toBeGreaterThanOrEqual(size * 0.6);
}

const SIZES = [22, 56, 72];

describe("render/matIcons", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("vẽ được mọi nguyên liệu ở mọi cỡ, nằm gọn trong ô và trả lại trạng thái canvas", () => {
    expect(MAT_IDS.length).toBeGreaterThan(0);
    for (const id of MAT_IDS) {
      for (const size of SIZES) {
        const { ctx, stat } = fakeCtx();
        expect(() => drawMatIcon(ctx, id, 100, 40, size), id).not.toThrow();
        expect(stat.draws, id).toBeGreaterThan(5);
        expect(stat.save, id).toBe(stat.restore);
        expect(ctx.globalAlpha, id).toBe(1);
        expectInside(stat, 100, 40, size, `${id}@${size}`);
      }
    }
  });

  it("vẽ được mọi cổ vật", () => {
    expect(RELICS.length).toBe(12);
    for (const r of RELICS) {
      for (const size of SIZES) {
        const { ctx, stat } = fakeCtx();
        expect(() => drawRelicIcon(ctx, r.id, -30, 64, size), r.id).not.toThrow();
        expect(stat.draws, r.id).toBeGreaterThan(8);
        expect(stat.save, r.id).toBe(stat.restore);
        expectInside(stat, -30, 64, size, `${r.id}@${size}`);
      }
    }
  });

  it("vẽ được mọi bình thuốc", () => {
    for (const id of POTION_IDS) {
      for (const size of SIZES) {
        const { ctx, stat } = fakeCtx();
        expect(() => drawPotionIcon(ctx, id, 0, 0, size), id).not.toThrow();
        expect(stat.draws, id).toBeGreaterThan(8);
        expect(stat.save, id).toBe(stat.restore);
        expectInside(stat, 0, 0, size, `${id}@${size}`);
      }
    }
  });

  it("id lạ không ném lỗi", () => {
    const { ctx, stat } = fakeCtx();
    expect(() => drawMatIcon(ctx, "khong_co" as never, 0, 0, 56)).not.toThrow();
    expect(() => drawRelicIcon(ctx, "khong_co", 0, 0, 56)).not.toThrow();
    expect(() => drawPotionIcon(ctx, "khong_co" as never, 0, 0, 56)).not.toThrow();
    expect(stat.save).toBe(stat.restore);
  });

  it("mỗi nguyên liệu tô bằng đúng màu chính của mình", () => {
    for (const id of MAT_IDS) {
      const { ctx, fills } = fakeCtx();
      drawMatIcon(ctx, id, 0, 0, 64);
      expect(fills, id).toContain(MAT_BY_ID[id].color);
    }
  });

  it("mọi `shape` có hình riêng; cùng hình khác màu vẫn khác nét (4 loại quặng)", () => {
    const sig = (id: (typeof MAT_IDS)[number]) => {
      const { ctx, stat } = fakeCtx();
      drawMatIcon(ctx, id, 0, 0, 64);
      return stat.sig;
    };
    // đại diện mỗi shape cho một dấu vân tay khác nhau
    const byShape = new Map<MatShape, number>();
    for (const id of MAT_IDS) if (!byShape.has(MAT_BY_ID[id].shape)) byShape.set(MAT_BY_ID[id].shape, sig(id));
    expect(new Set(byShape.values()).size).toBe(byShape.size);
    // bốn loại quặng: hình khối khoáng khác nhau chứ không chỉ đổi màu
    const ores = MAT_IDS.filter((id) => MAT_BY_ID[id].shape === "ore");
    expect(ores.length).toBe(4);
    expect(new Set(ores.map(sig)).size).toBe(4);
  });

  it("các hàm *IconUrl dựng ảnh một lần rồi lấy từ cache", () => {
    let made = 0;
    vi.stubGlobal("document", {
      createElement: () => {
        made += 1;
        return { width: 0, height: 0, getContext: () => fakeCtx().ctx, toDataURL: () => `data:image/png;base64,${made}` };
      },
    });
    const a = matIconUrl(MAT_IDS[0]);
    expect(a.startsWith("data:image/png")).toBe(true);
    expect(matIconUrl(MAT_IDS[0])).toBe(a);
    expect(made).toBe(1);
    expect(matIconUrl(MAT_IDS[0], 22)).not.toBe(a);
    expect(matIconUrl(MAT_IDS[1])).not.toBe(a);
    for (const id of MAT_IDS) expect(matIconUrl(id).startsWith("data:")).toBe(true);
    for (const r of RELICS) expect(relicIconUrl(r.id).startsWith("data:")).toBe(true);
    for (const id of POTION_IDS) expect(potionIconUrl(id).startsWith("data:")).toBe(true);
    const before = made;
    relicIconUrl(RELICS[0].id);
    potionIconUrl(POTION_IDS[0]);
    expect(made).toBe(before);
  });
});
