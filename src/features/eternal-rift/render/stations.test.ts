import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ctx } from "./draw";
import { paintStation, paintStationFx, STATION_ART, STATION_KINDS, type StationKind } from "./stations";

const KINDS: StationKind[] = [
  "fishing", "mining", "dig", "woodcut", "slime", "archery", "sword", "dodge",
  "forge", "alchemy", "rune", "petrace", "board", "expedition", "journal", "runes",
];
const TIMES = [0, 0.016, 0.37, 1.3, 2.71, 7.77, 12.345, 59.9, 600.1, 86400.5];
const TAU = Math.PI * 2;

type Mat = [number, number, number, number, number, number];

/**
 * Ctx giả: mọi lệnh vẽ là hàm rỗng, nhưng có theo dõi ma trận biến đổi, vùng cắt và
 * save/restore như canvas thật để đo được toạ độ thật của từng nét.
 */
function fakeCtx() {
  const stat = { save: 0, restore: 0, draws: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const grad = { addColorStop() {} };
  const store: Record<string, unknown> = {};
  const stack: { m: Mat; clipped: boolean; props: Record<string, unknown> }[] = [];
  let m: Mat = [1, 0, 0, 1, 0, 0];
  let clipped = false;
  let cur: [number, number] = [0, 0];

  const dev = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const add = (p: [number, number]) => {
    cur = p;
    if (clipped) return; // nét trong vùng cắt đã bị giới hạn bởi chính đường cắt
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
  const sweep = (a0: number, a1: number, ccw?: boolean) => {
    let d = a1 - a0;
    if (!ccw) {
      if (d >= TAU) return TAU;
      d %= TAU;
      return d < 0 ? d + TAU : d;
    }
    if (d <= -TAU) return -TAU;
    d %= TAU;
    return d > 0 ? d - TAU : d;
  };
  const curve = (pts: [number, number][]) => {
    // lấy mẫu Bézier trong không gian thiết bị
    const [p0, p1, p2, p3] = pts.length === 3 ? [pts[0], pts[1], pts[2], pts[2]] : pts;
    for (let i = 1; i <= 10; i++) {
      const t = i / 10;
      const u = 1 - t;
      if (pts.length === 3) add([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
      else {
        add([
          u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
          u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
        ]);
      }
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
    transform: (a, b, c, d, e, f) => mul([a, b, c, d, e, f]),
    setTransform: (a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) => { m = [a, b, c, d, e, f]; },
    resetTransform: () => { m = [1, 0, 0, 1, 0, 0]; },
    clip: () => { clipped = true; },
    moveTo: (x, y) => add(dev(x, y)),
    lineTo: (x, y) => add(dev(x, y)),
    quadraticCurveTo: (cx, cy, x, y) => curve([cur, dev(cx, cy), dev(x, y)]),
    bezierCurveTo: (c1x, c1y, c2x, c2y, x, y) => curve([cur, dev(c1x, c1y), dev(c2x, c2y), dev(x, y)]),
    arc: (x, y, r, a0, a1, ccw) => {
      const d = sweep(a0, a1, !!ccw);
      for (let i = 0; i <= 24; i++) {
        const a = a0 + (d * i) / 24;
        add(dev(x + Math.cos(a) * r, y + Math.sin(a) * r));
      }
    },
    ellipse: (x, y, rx, ry, rot, a0, a1, ccw) => {
      const d = sweep(a0, a1, !!ccw);
      for (let i = 0; i <= 24; i++) {
        const a = a0 + (d * i) / 24;
        const ex = Math.cos(a) * rx;
        const ey = Math.sin(a) * ry;
        add(dev(x + ex * Math.cos(rot) - ey * Math.sin(rot), y + ex * Math.sin(rot) + ey * Math.cos(rot)));
      }
    },
    rect: (x, y, w, h) => { for (const p of [dev(x, y), dev(x + w, y), dev(x + w, y + h), dev(x, y + h)]) add(p); },
    fillRect: (x, y, w, h) => { draw(); const keep = cur; for (const p of [dev(x, y), dev(x + w, y), dev(x + w, y + h), dev(x, y + h)]) add(p); cur = keep; },
    strokeRect: (x, y, w, h) => { draw(); const keep = cur; for (const p of [dev(x, y), dev(x + w, y), dev(x + w, y + h), dev(x, y + h)]) add(p); cur = keep; },
    fill: draw,
    stroke: draw,
    drawImage: draw,
    fillText: draw,
    strokeText: draw,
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
  ctx.globalCompositeOperation = "source-over";
  return { ctx, stat };
}

/** `document` giả cho drawGlow (sprite ánh sáng dựng bằng canvas phụ). */
function stubDocument() {
  vi.stubGlobal("document", {
    createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx().ctx, toDataURL: () => "data:image/png;base64,AA" }),
  });
}

describe("render/stations", () => {
  beforeEach(stubDocument);
  afterEach(() => vi.unstubAllGlobals());

  it("STATION_ART có đủ 16 trạm, đúng thứ tự, kích thước hợp lệ", () => {
    expect(Object.keys(STATION_ART)).toEqual(KINDS);
    expect(STATION_KINDS).toEqual(KINDS);
    for (const kind of KINDS) {
      const a = STATION_ART[kind];
      expect(a.w, kind).toBeGreaterThan(0);
      expect(a.h, kind).toBeGreaterThan(0);
      expect(a.r, kind).toBeGreaterThan(0);
      expect(a.ax, kind).toBeGreaterThanOrEqual(0);
      expect(a.ax, kind).toBeLessThanOrEqual(a.w);
      expect(a.ay, kind).toBeGreaterThanOrEqual(0);
      expect(a.ay, kind).toBeLessThanOrEqual(a.h);
      // vòng va chạm không rộng hơn hình vẽ
      expect(a.r * 2, kind).toBeLessThanOrEqual(a.w);
      for (const v of [a.w, a.h, a.ax, a.ay, a.r]) expect(Number.isInteger(v), kind).toBe(true);
    }
  });

  it("paintStation vẽ được mọi trạm, không ném lỗi, trả lại nguyên trạng thái canvas", () => {
    for (const kind of KINDS) {
      const { ctx, stat } = fakeCtx();
      expect(() => paintStation(ctx, kind), kind).not.toThrow();
      expect(stat.draws, kind).toBeGreaterThan(40); // đủ lớp chi tiết
      expect(stat.save, kind).toBe(stat.restore);
      expect(ctx.globalAlpha, kind).toBe(1);
      expect(ctx.globalCompositeOperation, kind).toBe("source-over");
    }
  });

  it("paintStationFx chạy ở mọi thời điểm, nhẹ (≤ 40 lệnh vẽ) và trả lại trạng thái canvas", () => {
    for (const kind of KINDS) {
      let total = 0;
      for (const time of TIMES) {
        const { ctx, stat } = fakeCtx();
        expect(() => paintStationFx(ctx, kind, time), `${kind}@${time}`).not.toThrow();
        expect(stat.draws, `${kind}@${time}`).toBeLessThanOrEqual(40);
        expect(stat.save, `${kind}@${time}`).toBe(stat.restore);
        expect(ctx.globalAlpha, `${kind}@${time}`).toBe(1);
        expect(ctx.globalCompositeOperation, `${kind}@${time}`).toBe("source-over");
        total += stat.draws;
      }
      expect(total, kind).toBeGreaterThan(0); // trạm nào cũng có chuyển động
    }
  });

  it("phần tĩnh nằm gọn trong khung w×h quanh mỏ neo và lấp gần đầy khung", () => {
    const TOL = 4; // toạ độ nét; cộng nửa bề dày viền vẫn dưới lề 12px khi nướng sprite
    for (const kind of KINDS) {
      const a = STATION_ART[kind];
      const { ctx, stat } = fakeCtx();
      paintStation(ctx, kind);
      expect(stat.x0, `${kind} trái`).toBeGreaterThanOrEqual(-a.ax - TOL);
      expect(stat.x1, `${kind} phải`).toBeLessThanOrEqual(a.w - a.ax + TOL);
      expect(stat.y0, `${kind} trên`).toBeGreaterThanOrEqual(-a.ay - TOL);
      expect(stat.y1, `${kind} dưới`).toBeLessThanOrEqual(a.h - a.ay + TOL);
      // khung không khai báo thừa quá nhiều (đỡ tốn bộ nhớ sprite)
      expect(stat.x1 - stat.x0, `${kind} rộng`).toBeGreaterThanOrEqual(a.w * 0.85);
      expect(stat.y1 - stat.y0, `${kind} cao`).toBeGreaterThanOrEqual(a.h * 0.7);
      // mỏ neo là điểm chạm đất: hình phải trùm qua (0,0)
      expect(stat.x0, kind).toBeLessThan(0);
      expect(stat.x1, kind).toBeGreaterThan(0);
      expect(stat.y0, kind).toBeLessThan(0);
      expect(stat.y1, kind).toBeGreaterThan(0);
    }
  });

  it("phần động không vượt khung quá 12px ở mọi thời điểm", () => {
    const TOL = 12;
    for (const kind of KINDS) {
      const a = STATION_ART[kind];
      for (let time = 0; time < 24; time += 0.173) {
        const { ctx, stat } = fakeCtx();
        paintStationFx(ctx, kind, time);
        if (stat.x0 === Infinity) continue; // khung hình này không vẽ nét nào
        const at = `${kind}@${time.toFixed(2)}`;
        expect(stat.x0, at).toBeGreaterThanOrEqual(-a.ax - TOL);
        expect(stat.x1, at).toBeLessThanOrEqual(a.w - a.ax + TOL);
        expect(stat.y0, at).toBeGreaterThanOrEqual(-a.ay - TOL);
        expect(stat.y1, at).toBeLessThanOrEqual(a.h - a.ay + TOL);
      }
    }
  });

  it("phần tĩnh tất định (nướng lại cho cùng kết quả), phần động đổi theo thời gian", () => {
    for (const kind of KINDS) {
      const a = fakeCtx();
      const b = fakeCtx();
      paintStation(a.ctx, kind);
      paintStation(b.ctx, kind);
      expect(a.stat, kind).toEqual(b.stat);
      const f1 = fakeCtx();
      const f2 = fakeCtx();
      paintStationFx(f1.ctx, kind, 1.1);
      paintStationFx(f2.ctx, kind, 1.9);
      expect(f1.stat, kind).not.toEqual(f2.stat);
    }
  });
});
