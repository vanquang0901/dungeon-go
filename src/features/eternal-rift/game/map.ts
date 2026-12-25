/**
 * Bản đồ (GDD mục 8): tách lớp va chạm (obstacles, biên arena) khỏi lớp hiển
 * thị (props). Arena là một siêu-elip trên mặt đất; qua phép chiếu Isometric
 * 2:1 nó thành khoảng rừng trống hình thoi bo tròn.
 */

import { Rng } from "../core/rng";

export type PropKind =
  | "tree"
  | "pine"
  | "mushroom_giant"
  | "mushroom_small"
  | "rock"
  | "stump"
  | "bush"
  | "flower"
  | "grass"
  | "fern"
  | "lantern"
  | "crystal"
  | "tent"
  | "campfire"
  | "portal"
  | "signpost"
  | "log"
  | "chest"
  | "anvil"
  | "rack"
  | "mirror";

export type InteractKind = "portal" | "bag" | "weapons" | "character";

export interface Prop {
  kind: PropKind;
  x: number;
  y: number;
  scale: number;
  flip: boolean;
  variant: number;
  /** 0 = sáng (gần), 1 = tối (rừng xa). */
  shade: number;
  /** Vật cao có thể che nhân vật → mờ đi khi nhân vật đứng sau. */
  tall: boolean;
  alpha: number;
  interact?: InteractKind;
  label?: string;
}

export interface Obstacle {
  x: number;
  y: number;
  r: number;
}

export interface Pond {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export interface GameMap {
  id: string;
  name: string;
  kind: "hub" | "dungeon";
  ax: number;
  ay: number;
  pow: number;
  obstacles: Obstacle[];
  props: Prop[];
  pond: Pond | null;
  start: { x: number; y: number };
  altarR: number;
  seed: number;
}

/** Giá trị siêu-elip: ≤ 1 là nằm trong arena. */
export function boundValue(map: GameMap, x: number, y: number, margin = 0) {
  const ax = Math.max(1, map.ax - margin);
  const ay = Math.max(1, map.ay - margin);
  return Math.pow(Math.abs(x) / ax, map.pow) + Math.pow(Math.abs(y) / ay, map.pow);
}

export const insideMap = (map: GameMap, x: number, y: number, margin = 0) =>
  boundValue(map, x, y, margin) <= 1;

/** Kéo điểm về trong biên arena. Trả về true nếu có chạm biên. */
export function clampToMap(map: GameMap, p: { x: number; y: number }, margin: number) {
  const v = boundValue(map, p.x, p.y, margin);
  if (v <= 1) return false;
  const k = Math.pow(v, -1 / map.pow);
  p.x *= k;
  p.y *= k;
  return true;
}

/** Đẩy hình tròn ra khỏi vật cản và hồ nước. Trả về true nếu có va chạm. */
export function resolveObstacles(map: GameMap, p: { x: number; y: number }, r: number) {
  let hit = false;
  for (const o of map.obstacles) {
    const dx = p.x - o.x;
    const dy = p.y - o.y;
    const min = o.r + r;
    const d2 = dx * dx + dy * dy;
    if (d2 < min * min) {
      const d = Math.sqrt(d2) || 0.001;
      p.x = o.x + (dx / d) * min;
      p.y = o.y + (dy / d) * min;
      hit = true;
    }
  }
  const pond = map.pond;
  if (pond) {
    const nx = (p.x - pond.x) / (pond.rx + r);
    const ny = (p.y - pond.y) / (pond.ry + r);
    const d = Math.hypot(nx, ny);
    if (d < 1) {
      const k = 1 / (d || 0.001);
      p.x = pond.x + nx * k * (pond.rx + r);
      p.y = pond.y + ny * k * (pond.ry + r);
      hit = true;
    }
  }
  return hit;
}

export function pointBlocked(map: GameMap, x: number, y: number, r: number) {
  if (!insideMap(map, x, y, r + 20)) return true;
  for (const o of map.obstacles) {
    if (Math.hypot(x - o.x, y - o.y) < o.r + r) return true;
  }
  const pond = map.pond;
  if (pond && Math.hypot((x - pond.x) / (pond.rx + r), (y - pond.y) / (pond.ry + r)) < 1) return true;
  return false;
}

const prop = (kind: PropKind, x: number, y: number, o: Partial<Prop> = {}): Prop => ({
  kind, x, y, scale: 1, flip: false, variant: 0, shade: 0, tall: false, alpha: 1, ...o,
});

/** Rải cây quanh biên thành nhiều hàng: hàng ngoài tối dần tạo chiều sâu. */
function ringForest(map: GameMap, rng: Rng, rows: number, spacing: number) {
  for (let row = 0; row < rows; row++) {
    const grow = 1.07 + row * 0.15;
    const count = Math.round((Math.PI * 2 * map.ax * grow) / (spacing + row * 26));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng.range(-0.02, 0.02) + row * 0.37;
      // điểm trên biên siêu-elip theo hướng a
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      const k = Math.pow(Math.pow(Math.abs(cx), map.pow) + Math.pow(Math.abs(cy), map.pow), -1 / map.pow);
      // Phía gần camera (cy > 0): đẩy hàng cây ra xa để tán cây không che arena.
      const front = Math.max(0, cy - 0.1) / 0.9;
      const x = cx * k * map.ax * (grow + front * 0.1) + rng.range(-34, 34);
      const y = cy * k * map.ay * grow + front * 620 + rng.range(-34, 34);
      const pine = rng.chance(0.3);
      map.props.push(
        prop(pine ? "pine" : "tree", x, y, {
          scale: rng.range(1.0, 1.4) * (1 + row * 0.08),
          flip: rng.chance(0.5),
          variant: rng.int(0, 2),
          shade: Math.min(1, row * 0.4 + rng.range(0, 0.12)),
          tall: true,
        }),
      );
    }
  }
}

function scatter(
  map: GameMap,
  rng: Rng,
  kind: PropKind,
  count: number,
  o: { minR?: number; maxR?: number; scale?: [number, number]; margin?: number; avoid?: number },
) {
  let tries = 0;
  let placed = 0;
  while (placed < count && tries < count * 30) {
    tries++;
    const a = rng.range(0, Math.PI * 2);
    const rr = Math.sqrt(rng.next());
    const x = Math.cos(a) * rr * map.ax;
    const y = Math.sin(a) * rr * map.ay;
    const d = Math.hypot(x, y);
    if (d < (o.minR ?? 0) || d > (o.maxR ?? 1e9)) continue;
    if (!insideMap(map, x, y, o.margin ?? 40)) continue;
    if (pointBlocked(map, x, y, o.avoid ?? 6)) continue;
    map.props.push(
      prop(kind, x, y, {
        scale: rng.range(o.scale?.[0] ?? 0.85, o.scale?.[1] ?? 1.15),
        flip: rng.chance(0.5),
        variant: rng.int(0, 3),
      }),
    );
    placed++;
  }
}

export function createDungeonMap(seed: number): GameMap {
  const rng = new Rng(seed);
  const map: GameMap = {
    id: "dungeon_enchanted_forest_01",
    name: "Khu Rừng Phép Thuật",
    kind: "dungeon",
    ax: 1180,
    ay: 1180,
    pow: 1.8,
    obstacles: [],
    props: [],
    pond: { x: -560, y: 300, rx: 215, ry: 150 },
    start: { x: 0, y: 260 },
    altarR: 170,
    seed,
  };
  // Vật cản chiến thuật: đặt theo các "ô" quanh tâm để lần nào cũng có chỗ nấp.
  const slots: { a: number; d: number; kind: PropKind; r: number; s: number }[] = [
    { a: -2.4, d: 540, kind: "mushroom_giant", r: 34, s: 1.25 },
    { a: -0.7, d: 520, kind: "mushroom_giant", r: 30, s: 1.05 },
    { a: 0.75, d: 610, kind: "mushroom_giant", r: 34, s: 1.2 },
    { a: -1.55, d: 720, kind: "tree", r: 30, s: 1.25 },
    { a: 0.15, d: 800, kind: "tree", r: 30, s: 1.15 },
    { a: 2.95, d: 380, kind: "rock", r: 38, s: 1.15 },
    { a: -0.15, d: 330, kind: "rock", r: 32, s: 0.95 },
    { a: 1.45, d: 640, kind: "rock", r: 36, s: 1.1 },
    { a: -2.95, d: 800, kind: "stump", r: 30, s: 1.1 },
    { a: 1.95, d: 420, kind: "stump", r: 28, s: 1 },
    { a: -1.1, d: 300, kind: "stump", r: 26, s: 0.9 },
  ];
  for (const s of slots) {
    const a = s.a + rng.range(-0.12, 0.12);
    const d = s.d + rng.range(-40, 40);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    if (pointBlocked(map, x, y, s.r + 30)) continue;
    map.obstacles.push({ x, y, r: s.r });
    map.props.push(prop(s.kind, x, y, { scale: s.s, variant: rng.int(0, 2), flip: rng.chance(0.5), tall: s.kind !== "rock" && s.kind !== "stump" }));
  }
  ringForest(map, rng, 3, 150);
  // Bụi cây viền mép arena
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rng.range(-0.05, 0.05);
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    const k = Math.pow(Math.pow(Math.abs(cx), map.pow) + Math.pow(Math.abs(cy), map.pow), -1 / map.pow);
    map.props.push(prop("bush", cx * k * map.ax * 0.985, cy * k * map.ay * 0.985, { scale: rng.range(0.9, 1.35), flip: rng.chance(0.5), variant: rng.int(0, 2) }));
  }
  // Pha lê Rift quanh bệ đá trung tâm + đèn lồng dẫn lối
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    map.props.push(prop("crystal", Math.cos(a) * 215, Math.sin(a) * 215, { scale: 1, variant: i }));
    map.obstacles.push({ x: Math.cos(a) * 215, y: Math.sin(a) * 215, r: 16 });
  }
  for (const [lx, ly] of [[-150, 560], [150, 560], [-170, 880], [170, 880]] as const) {
    map.props.push(prop("lantern", lx, ly, { tall: false }));
    map.obstacles.push({ x: lx, y: ly, r: 10 });
  }
  scatter(map, rng, "grass", 120, { minR: 190, scale: [0.8, 1.3] });
  scatter(map, rng, "flower", 64, { minR: 190, scale: [0.8, 1.2] });
  scatter(map, rng, "mushroom_small", 26, { minR: 220, scale: [0.8, 1.25] });
  scatter(map, rng, "fern", 22, { minR: 500, scale: [0.9, 1.3] });
  return map;
}

export function createHubMap(): GameMap {
  const rng = new Rng(77);
  const map: GameMap = {
    id: "hub_wanderer_camp",
    name: "Trại Lữ Khách",
    kind: "hub",
    ax: 640,
    ay: 640,
    pow: 2.2,
    obstacles: [],
    props: [],
    pond: null,
    start: { x: 0, y: 235 },
    altarR: 0,
    seed: 77,
  };
  const put = (p: Prop, r = 0) => {
    map.props.push(p);
    if (r > 0) map.obstacles.push({ x: p.x, y: p.y, r });
  };
  put(prop("portal", 0, -400, { interact: "portal", label: "Vào Rift" }), 0);
  put(prop("tent", -330, -170, { tall: true, interact: "character", label: "Nhân vật" }), 78);
  put(prop("campfire", -70, 30), 26);
  put(prop("log", -190, 90, { variant: 0 }), 24);
  put(prop("log", 30, 150, { variant: 1, flip: true }), 24);
  put(prop("chest", -300, 210, { interact: "bag", label: "Túi đồ" }), 30);
  put(prop("rack", 300, -200, { interact: "weapons", label: "Vũ khí" }), 34);
  put(prop("anvil", 350, -20, { interact: "bag", label: "Lò rèn" }), 28);
  put(prop("signpost", 150, -300), 10);
  put(prop("lantern", -150, -330), 10);
  put(prop("lantern", 150, -470), 10);
  put(prop("lantern", -150, -470), 10);
  put(prop("mushroom_giant", 500, 300, { scale: 1.1, tall: true }), 32);
  put(prop("stump", -420, 40, { scale: 1 }), 28);
  ringForest(map, rng, 3, 140);
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + rng.range(-0.06, 0.06);
    if (Math.abs(a - Math.PI * 1.5) < 0.32) continue; // chừa lối tới cổng Rift
    map.props.push(prop("bush", Math.cos(a) * map.ax * 0.97, Math.sin(a) * map.ay * 0.97, { scale: rng.range(0.9, 1.3), flip: rng.chance(0.5), variant: rng.int(0, 2) }));
  }
  scatter(map, rng, "grass", 60, { scale: [0.8, 1.3] });
  scatter(map, rng, "flower", 40, { scale: [0.8, 1.2] });
  scatter(map, rng, "mushroom_small", 12, { minR: 200 });
  scatter(map, rng, "fern", 8, { minR: 380 });
  return map;
}

export const DUMMY_POS = { x: 250, y: 150 };
