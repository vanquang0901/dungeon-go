/**
 * Công thức chế tác (Group C): rèn trang bị / luyện đá ở Lò Rèn và pha thuốc ở
 * Vạc Giả Kim. Điểm mini game chỉ quyết định *chất lượng* (0..3); bảng dưới đây
 * mới quyết định sản phẩm, nên hiệu suất không bao giờ tự nâng độ hiếm.
 */

import type { Rarity, Slot } from "../data/equipment";
import type { WeaponKind } from "../render/chibi";
import type { MatBag, MatId } from "./materials";
import type { HavenSave, PotionId } from "./progress";

/** Chất lượng một lượt chế tác: 0 Thường/Cơ bản … 3 Hoàn Mỹ/Xuất Sắc. −1 = hỏng (chỉ giả kim). */
export type Quality = -1 | 0 | 1 | 2 | 3;
export const FORGE_QUALITY = ["Thường", "Tốt", "Tuyệt Hảo", "Hoàn Mỹ"];
export const BREW_QUALITY = ["Cơ Bản", "Tốt", "Xuất Sắc", "Xuất Sắc"];

/** Độ chuẩn (0..100) → chất lượng rèn. */
export function forgeQuality(accuracy: number): Quality {
  return accuracy >= 95 ? 3 : accuracy >= 80 ? 2 : accuracy >= 60 ? 1 : 0;
}

/** Độ chuẩn (0..100) → chất lượng pha chế. Dưới 40 là hỏng mẻ. */
export function brewQuality(accuracy: number): Quality {
  return accuracy >= 85 ? 2 : accuracy >= 62 ? 1 : accuracy >= 40 ? 0 : -1;
}

/* --------------------------------- lò rèn -------------------------------- */

export type ForgeTier = "rare" | "epic" | "legendary";

export interface ForgeTarget {
  id: string;
  name: string;
  slot: Slot;
  weaponType?: WeaponKind;
  mats: MatBag;
}

/** Món đồ có thể rèn và nguyên liệu nền (bậc Hiếm). */
export const FORGE_TARGETS: ForgeTarget[] = [
  { id: "sword", name: "Kiếm", slot: "mainHand", weaponType: "sword", mats: { iron_ore: 6, coal: 2, wood: 1 } },
  { id: "greatsword", name: "Đại Kiếm", slot: "mainHand", weaponType: "greatsword", mats: { iron_ore: 8, coal: 3 } },
  { id: "bow", name: "Cung", slot: "mainHand", weaponType: "bow", mats: { wood: 6, copper_ore: 2, coal: 1 } },
  { id: "staff", name: "Trượng", slot: "mainHand", weaponType: "staff", mats: { wood: 5, magic_crystal: 1, coal: 1 } },
  { id: "shield", name: "Khiên", slot: "offHand", mats: { iron_ore: 4, wood: 3, coal: 2 } },
  { id: "head", name: "Mũ", slot: "head", mats: { iron_ore: 4, coal: 2, fish_scale: 1 } },
  { id: "armor", name: "Áo Giáp", slot: "armor", mats: { iron_ore: 6, coal: 3, fish_scale: 2 } },
  { id: "pants", name: "Quần", slot: "pants", mats: { copper_ore: 5, coal: 2 } },
  { id: "gloves", name: "Găng Tay", slot: "gloves", mats: { copper_ore: 4, coal: 2 } },
  { id: "boots", name: "Giày", slot: "boots", mats: { copper_ore: 4, coal: 2 } },
];

export interface ForgeTierDef {
  id: ForgeTier;
  name: string;
  rarity: Rarity;
  /** Nhân nguyên liệu nền. */
  mult: number;
  extra: MatBag;
  gold: number;
  /** Cấp Tay Nghề Rèn cần có. */
  level: number;
  /** Nhịp búa (BPM) và số nốt: bậc cao khó hơn. */
  bpm: number;
  notes: number;
}

export const FORGE_TIERS: ForgeTierDef[] = [
  { id: "rare", name: "Hiếm", rarity: "rare", mult: 1, extra: {}, gold: 150, level: 1, bpm: 96, notes: 22 },
  { id: "epic", name: "Sử thi", rarity: "epic", mult: 2, extra: { silver_ore: 3, pearl: 1 }, gold: 500, level: 3, bpm: 112, notes: 28 },
  { id: "legendary", name: "Huyền thoại", rarity: "legendary", mult: 3, extra: { gold_ore: 3, forging_core: 1, elemental_essence: 1 }, gold: 1500, level: 6, bpm: 128, notes: 34 },
];

export interface ForgeRecipe {
  id: string;
  name: string;
  desc: string;
  kind: "gear" | "stone" | "dust";
  target?: ForgeTarget;
  tier?: ForgeTierDef;
  mats: MatBag;
  gold: number;
  level: number;
  bpm: number;
  notes: number;
}

function scaled(bag: MatBag, mult: number, extra: MatBag): MatBag {
  const out: MatBag = {};
  for (const k of Object.keys(bag) as MatId[]) out[k] = Math.round((bag[k] ?? 0) * mult);
  for (const k of Object.keys(extra) as MatId[]) out[k] = (out[k] ?? 0) + (extra[k] ?? 0);
  return out;
}

/** Đồ gỗ (cung, trượng, khiên) bậc Sử thi trở lên cần thêm Gỗ Cổ Thụ. */
const woodExtra = (g: ForgeTarget, t: ForgeTierDef): MatBag =>
  g.mats.wood && t.id !== "rare" ? { ancient_wood: t.id === "epic" ? 1 : 2 } : {};

const SPECIAL_RECIPES: ForgeRecipe[] = [
  {
    id: "stone", name: "Luyện Đá Cường Hoá", kind: "stone", mats: { diamond_shard: 1, coal: 2 }, gold: 80, level: 1, bpm: 100, notes: 20,
    desc: "Nung mảnh kim cương thành Đá Cường Hoá. Thường/Tốt ×1, Tuyệt Hảo ×2, Hoàn Mỹ ×3.",
  },
  {
    id: "dust", name: "Nén Bụi Tinh Luyện", kind: "dust", mats: { refine_dust: 5, coal: 1 }, gold: 30, level: 1, bpm: 92, notes: 16,
    desc: "Ép 5 Bụi Tinh Luyện thành 1 Đá Cường Hoá. Hoàn Mỹ được thêm 1 viên.",
  },
];

export const FORGE_RECIPES: ForgeRecipe[] = [
  ...SPECIAL_RECIPES,
  ...FORGE_TIERS.flatMap((t) =>
    FORGE_TARGETS.map((g): ForgeRecipe => ({
      id: `${t.id}_${g.id}`, name: `${g.name} ${t.name}`, kind: "gear", target: g, tier: t,
      mats: scaled(g.mats, t.mult, { ...t.extra, ...woodExtra(g, t) }), gold: t.gold, level: t.level, bpm: t.bpm, notes: t.notes,
      desc: `Rèn một ${g.name.toLowerCase()} độ hiếm ${t.name}. Chất lượng cộng thêm 0–3 cấp đồ.`,
    })),
  ),
];

export const FORGE_BY_ID = Object.fromEntries(FORGE_RECIPES.map((r) => [r.id, r])) as Record<string, ForgeRecipe>;

/** Tay nghề: mỗi cấp cần 60 × cấp kinh nghiệm. */
export function craftLevel(xp: number) {
  let lv = 1;
  let rest = xp;
  while (lv < 10 && rest >= lv * 60) {
    rest -= lv * 60;
    lv += 1;
  }
  return { level: lv, rest, need: lv * 60 };
}

export const CRAFT_XP = [10, 20, 35, 50];

/** Số Đá Cường Hoá nhận được theo chất lượng. */
export const stonesFor = (kind: "stone" | "dust", q: Quality) => (kind === "stone" ? [1, 1, 2, 3][Math.max(0, q)] : q >= 3 ? 2 : 1);

/* -------------------------------- giả kim -------------------------------- */

export interface BrewRecipe {
  id: string;
  name: string;
  desc: string;
  /** Ba nguyên liệu theo đúng thứ tự thả. */
  ingredients: [MatId, MatId, MatId];
  potion?: PotionId;
  mat?: MatId;
  /** Số sản phẩm theo chất lượng Cơ Bản / Tốt / Xuất Sắc. */
  yield: [number, number, number];
  /** Gợi ý trong Sổ Công Thức khi chưa khám phá. */
  hint: string;
  color: string;
}

export const BREW_RECIPES: BrewRecipe[] = [
  {
    id: "potion_hp", name: "Bình Máu Lớn", potion: "hp", ingredients: ["herb", "slime_essence", "herb"], yield: [1, 2, 3], color: "#ff6b7a",
    desc: "Mang vào Rift: thêm 1 bình máu cho run đó.", hint: "Công thức gia truyền của Luna.",
  },
  {
    id: "potion_atk", name: "Thuốc Cuồng Nộ", potion: "atk", ingredients: ["herb", "magic_bark", "slime_essence"], yield: [1, 2, 3], color: "#ff9a4a",
    desc: "Mang vào Rift: +12% sát thương suốt run đó.", hint: "Vỏ của một cái cây biết phép, thêm chút gì nhớp nháp…",
  },
  {
    id: "potion_def", name: "Thuốc Thạch Bì", potion: "def", ingredients: ["herb", "fish_scale", "defense_crystal"], yield: [1, 2, 3], color: "#7ec8ff",
    desc: "Mang vào Rift: +18 giáp suốt run đó.", hint: "Thứ gì lấp lánh từ dưới hồ, và một viên pha lê cứng cáp.",
  },
  {
    id: "potion_luck", name: "Thuốc Phú Quý", potion: "luck", ingredients: ["fish_scale", "herb", "copper_ore"], yield: [1, 2, 3], color: "#f2c14e",
    desc: "Mang vào Rift: +25% vàng nhặt được suốt run đó.", hint: "Vảy cá trước, rồi lá, rồi một mẩu kim loại màu đồng xu.",
  },
  {
    id: "pet_food", name: "Bánh Thú Cưng", mat: "pet_food", ingredients: ["fish_meat", "slime_essence", "herb"], yield: [2, 4, 6], color: "#e8b06a",
    desc: "Thức ăn thú cưng: tăng cấp và độ thân thiết.", hint: "Bọn nhỏ thích cá. Thêm chút dai dai và một nhúm lá thơm.",
  },
  {
    id: "elemental", name: "Tinh Chất Nguyên Tố", mat: "elemental_essence", ingredients: ["magic_crystal", "nature_essence", "slime_essence"], yield: [1, 1, 2], color: "#7ee0ff",
    desc: "Nguyên liệu tiến hoá thú cưng và rèn đồ Huyền thoại.", hint: "Tinh thể tím, tinh chất của rừng, rồi thứ gì đó để kết dính.",
  },
];

export const BREW_BY_ID = Object.fromEntries(BREW_RECIPES.map((r) => [r.id, r])) as Record<string, BrewRecipe>;

/** Nguyên liệu có thể bỏ vào vạc khi thử nghiệm. */
export const BREW_INGREDIENTS: MatId[] = [
  "herb", "slime_essence", "fish_meat", "fish_scale", "magic_bark", "magic_crystal", "nature_essence", "defense_crystal", "copper_ore",
];

export function brewCost(r: BrewRecipe): MatBag {
  const out: MatBag = {};
  for (const m of r.ingredients) out[m] = (out[m] ?? 0) + 1;
  return out;
}

/** Tìm công thức khớp với ba nguyên liệu (không xét thứ tự) khi thử nghiệm. */
export function matchExperiment(picked: MatId[]): BrewRecipe | null {
  const key = [...picked].sort().join("|");
  return BREW_RECIPES.find((r) => [...r.ingredients].sort().join("|") === key) ?? null;
}

export const knowsRecipe = (h: HavenSave, id: string) => h.recipes.includes(id);

export const POTION_INFO: Record<PotionId, { name: string; short: string; color: string }> = {
  hp: { name: "Bình Máu Lớn", short: "+1 bình máu", color: "#ff6b7a" },
  atk: { name: "Thuốc Cuồng Nộ", short: "+12% sát thương", color: "#ff9a4a" },
  def: { name: "Thuốc Thạch Bì", short: "+18 giáp", color: "#7ec8ff" },
  luck: { name: "Thuốc Phú Quý", short: "+25% vàng", color: "#f2c14e" },
};
