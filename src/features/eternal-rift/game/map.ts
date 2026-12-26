/**
 * Bản đồ (GDD mục 8): tách lớp va chạm (obstacles, biên arena) khỏi lớp hiển
 * thị (props). Arena là một siêu-elip trên mặt đất; qua phép chiếu Isometric
 * 2:1 nó thành khoảng rừng trống hình thoi bo tròn.
 */

import { Rng } from "../core/rng";
import { STATION_ART, STATION_KINDS, type StationKind } from "../render/stations";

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
  | "mirror"
  | "station"
  | "racegate"
  | "npc";

export type InteractKind =
  | "portal" | "bag" | "weapons" | "character"
  | "board" | "ranch" | "expedition" | "journal" | "runes"
  | `mini:${import("../mini/types").MiniId}`;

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
  /** Trạm của Rift Haven (khi `kind` là "station"). */
  station?: StationKind;
  /** Khoảng cách tối đa để bấm F; mặc định 130. */
  reach?: number;
  /** Khoá của người trông coi trong `NPCS` (khi `kind` là "npc"). */
  npc?: string;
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
  /** Lối mòn và bãi đất nện vẽ vào nền (chỉ sảnh dùng). */
  paths?: { x0: number; y0: number; x1: number; y1: number; w: number }[];
  plazas?: { x: number; y: number; rx: number; ry: number }[];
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

/** Thứ tự cố định của các trạm; `Prop.variant` của trạm là chỉ số trong mảng này. */
export { STATION_KINDS };

/** Một trạm của Rift Haven: hình vẽ, chỗ đứng và việc sẽ mở khi bấm F. */
interface StationSpot {
  station: StationKind;
  x: number;
  y: number;
  interact: InteractKind;
  label: string;
  flip?: boolean;
  /** Chỗ đứng của người trông coi, tính từ chân trạm. Bỏ trống = bên phải phía trước. */
  npc?: [number, number];
}

/**
 * Rift Haven: trại giữa rừng, chia bốn khu quanh quảng trường lửa trại.
 * Bắc là cổng Rift, tây là khu Thu Thập (có hồ câu), đông là Thao Trường,
 * đông nam là xưởng Chế Tác, tây nam là khu Thú Cưng và trại Thám Hiểm.
 */
/*
 * Bố cục tính theo màn hình: trục y của thế giới bị ép còn một nửa (ISO_Y), nên hai trạm cùng cột
 * phải cách nhau khoảng 480 đơn vị theo y mới không che nhau, còn theo x chỉ cần khoảng 320.
 */
const HAVEN_SPOTS: StationSpot[] = [
  // quảng trường
  { station: "board", x: 320, y: -330, interact: "board", label: "Bảng Phiêu Lưu" },
  { station: "journal", x: -300, y: -330, interact: "journal", label: "Sổ Tay" },
  // khu Thu Thập (tây)
  { station: "fishing", x: -871, y: -752, interact: "mini:fishing", label: "Câu Cá", npc: [70, 64] },
  { station: "mining", x: -1300, y: -180, interact: "mini:mining", label: "Mỏ Tinh Thạch" },
  { station: "woodcut", x: -1010, y: 350, interact: "mini:woodcut", label: "Đốn Gỗ" },
  { station: "dig", x: -670, y: -200, interact: "mini:dig", label: "Đào Kho Báu" },
  // Thao Trường (đông)
  { station: "archery", x: 960, y: -700, interact: "mini:archery", label: "Bắn Cung" },
  { station: "sword", x: 1320, y: -200, interact: "mini:sword", label: "Luyện Kiếm", npc: [-126, 40] },
  { station: "slime", x: 700, y: -150, interact: "mini:slime", label: "Đập Slime" },
  { station: "dodge", x: 1090, y: 330, interact: "mini:dodge", label: "Đấu Trường Né" },
  // xưởng Chế Tác (đông nam)
  { station: "forge", x: 470, y: 560, interact: "mini:forge", label: "Lò Rèn" },
  { station: "alchemy", x: 740, y: 1110, interact: "mini:alchemy", label: "Vạc Giả Kim" },
  { station: "rune", x: 1110, y: 880, interact: "mini:rune", label: "Giải Cổ Ngữ", npc: [-122, 40] },
  { station: "runes", x: 790, y: 470, interact: "runes", label: "Bia Cổ Ngữ" },
  // khu Thú Cưng và Thám Hiểm (tây nam)
  { station: "petrace", x: -790, y: 900, interact: "ranch", label: "Chuồng Thú" },
  { station: "expedition", x: -60, y: 900, interact: "expedition", label: "Trại Thám Hiểm" },
];

export function createHubMap(): GameMap {
  const rng = new Rng(77);
  const map: GameMap = {
    id: "hub_rift_haven",
    name: "Rift Haven",
    kind: "hub",
    ax: 1650,
    ay: 1500,
    pow: 2.2,
    obstacles: [],
    props: [],
    pond: { x: -1100, y: -760, rx: 220, ry: 150 },
    start: { x: 0, y: 235 },
    altarR: 0,
    seed: 77,
    paths: [
      { x0: 0, y0: 190, x1: 0, y1: -900, w: 56 }, // trục chính lên cổng Rift
      { x0: -60, y0: 30, x1: -560, y1: 60, w: 44 }, // sang khu Thu Thập
      { x0: -560, y0: 60, x1: -980, y1: 40, w: 42 },
      { x0: -980, y0: 40, x1: -1190, y1: -70, w: 36 },
      { x0: -980, y0: 40, x1: -990, y1: 250, w: 36 },
      { x0: -700, y0: 55, x1: -690, y1: -80, w: 34 },
      { x0: -900, y0: 40, x1: -830, y1: -640, w: 36 },
      { x0: 60, y0: 10, x1: 560, y1: 60, w: 44 }, // sang Thao Trường
      { x0: 560, y0: 60, x1: 1000, y1: 40, w: 42 },
      { x0: 1000, y0: 40, x1: 980, y1: -590, w: 36 },
      { x0: 1000, y0: 40, x1: 1200, y1: -110, w: 36 },
      { x0: 1000, y0: 40, x1: 1060, y1: 220, w: 36 },
      { x0: 700, y0: 55, x1: 700, y1: -30, w: 34 },
      { x0: 40, y0: 120, x1: 200, y1: 640, w: 44 }, // xuống xưởng Chế Tác
      { x0: 200, y0: 640, x1: 740, y1: 860, w: 42 },
      { x0: 740, y0: 860, x1: 980, y1: 880, w: 36 },
      { x0: 740, y0: 860, x1: 745, y1: 1000, w: 34 },
      { x0: 740, y0: 860, x1: 785, y1: 580, w: 34 },
      { x0: 330, y0: 690, x1: 400, y1: 640, w: 32 },
      { x0: -30, y0: 160, x1: -70, y1: 760, w: 42 }, // xuống trại Thám Hiểm
      { x0: -75, y0: 640, x1: -480, y1: 830, w: 40 }, // sang khu Thú Cưng
      { x0: -480, y0: 830, x1: -680, y1: 880, w: 36 },
    ],
    plazas: [
      { x: -70, y: 40, rx: 200, ry: 180 },
      { x: 0, y: -950, rx: 170, ry: 150 },
      { x: -980, y: 40, rx: 140, ry: 130 },
      { x: 1000, y: 40, rx: 140, ry: 130 },
      { x: 740, y: 860, rx: 140, ry: 130 },
      { x: -470, y: 900, rx: 190, ry: 160 },
    ],
  };
  const put = (p: Prop, r = 0) => {
    map.props.push(p);
    if (r > 0) map.obstacles.push({ x: p.x, y: p.y, r });
    return p;
  };
  // --- cổng Rift và trại lữ khách ở giữa
  put(prop("portal", 0, -960, { interact: "portal", label: "Vào Rift" }), 0);
  put(prop("tent", -500, -720, { tall: true, interact: "character", label: "Nhân vật" }), 78);
  put(prop("campfire", -70, 30), 26);
  put(prop("log", -190, 100, { variant: 0 }), 24);
  put(prop("log", 40, 150, { variant: 1, flip: true }), 24);
  put(prop("chest", -340, 290, { interact: "bag", label: "Túi đồ" }), 30);
  put(prop("rack", 560, -720, { interact: "weapons", label: "Vũ khí" }), 34);
  put(prop("signpost", 110, -420), 10);
  for (const [lx, ly] of [[-110, -520], [110, -720], [-110, -720], [110, -200], [-150, 400], [130, 380]] as const) put(prop("lantern", lx, ly), 10);

  // --- các trạm và người trông coi
  for (const s of HAVEN_SPOTS) {
    const art = STATION_ART[s.station];
    put(
      prop("station", s.x, s.y, {
        station: s.station, variant: STATION_KINDS.indexOf(s.station), tall: true, flip: !!s.flip,
        interact: s.interact, label: s.label, reach: Math.max(130, art.r + 74),
      }),
      art.r,
    );
    if (s.station !== "journal" && s.station !== "runes") {
      const [dx, dy] = s.npc ?? [art.r + 36, 30];
      put(prop("npc", s.x + dx, s.y + dy, { npc: s.station, variant: 1571 }), 15);
    }
  }
  // cổng xuất phát của đường đua, ngay cạnh Chuồng Thú
  put(prop("racegate", -430, 1040, { tall: true, interact: "mini:petrace", label: "Đua Thú Cưng", reach: 150 }), 0);
  map.obstacles.push({ x: -522, y: 1040, r: 14 }, { x: -338, y: 1040, r: 14 });

  // --- điểm xuyết từng khu
  put(prop("mushroom_giant", 1400, 640, { scale: 1.1, tall: true }), 32);
  put(prop("mushroom_giant", -1370, 420, { scale: 1.2, tall: true, flip: true }), 34);
  put(prop("mushroom_giant", 300, -820, { scale: 1, tall: true }), 30);
  put(prop("stump", -780, 520, { scale: 1 }), 28);
  put(prop("stump", -1220, 560, { scale: 0.9, variant: 1 }), 26);
  put(prop("log", -900, 640, { variant: 1 }), 24);
  put(prop("rock", -1450, -420, { scale: 1.1 }), 36);
  put(prop("rock", 1380, -560, { scale: 0.9, variant: 2 }), 30);
  put(prop("rock", -260, -820, { scale: 0.9, variant: 1 }), 30);
  put(prop("crystal", 1270, 110, { variant: 1 }), 16);
  put(prop("crystal", 1010, 1180, { variant: 2 }), 16);
  put(prop("crystal", -1500, 60, { variant: 3 }), 16);
  put(prop("crystal", 520, 300, { variant: 0 }), 16);
  for (const [lx, ly] of [
    [-460, -40], [470, -30], [-760, 130], [760, 130], [-1090, 150], [1110, 130], [-800, -420], [930, -330],
    [150, 520], [520, 860], [900, 760], [-190, 660], [-620, 780], [-260, 1090],
  ] as const) {
    put(prop("lantern", lx, ly), 10);
  }

  ringForest(map, rng, 3, 140);
  for (let i = 0; i < 76; i++) {
    const a = (i / 76) * Math.PI * 2 + rng.range(-0.03, 0.03);
    if (Math.abs(a - Math.PI * 1.5) < 0.15) continue; // chừa lối tới cổng Rift
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    const k = Math.pow(Math.pow(Math.abs(cx), map.pow) + Math.pow(Math.abs(cy), map.pow), -1 / map.pow);
    map.props.push(prop("bush", cx * k * map.ax * 0.975, cy * k * map.ay * 0.975, { scale: rng.range(0.9, 1.3), flip: rng.chance(0.5), variant: rng.int(0, 2) }));
  }
  scatter(map, rng, "grass", 300, { scale: [0.8, 1.3], avoid: 30 });
  scatter(map, rng, "flower", 220, { scale: [0.8, 1.2], avoid: 30 });
  scatter(map, rng, "mushroom_small", 44, { minR: 260, avoid: 30 });
  scatter(map, rng, "fern", 34, { minR: 520, avoid: 30 });
  return map;
}

export const DUMMY_POS = { x: 245, y: 165 };
