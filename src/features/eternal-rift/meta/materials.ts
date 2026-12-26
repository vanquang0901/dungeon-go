/**
 * Kho nguyên liệu dùng chung của Rift Haven (Resource Manager). Mọi mini game,
 * lò rèn, vạc giả kim, bia cổ ngữ, chuồng thú và chuyến thám hiểm đều đọc/ghi
 * cùng một túi `save.haven.mats`; không hoạt động nào có tiền tệ hay túi riêng.
 *
 * Mỗi nguyên liệu phải có ít nhất một nguồn kiếm và một công dụng. Bài test
 * `meta.test.ts` kiểm tra điều đó để không sót món "chỉ để ngắm".
 */

export type MatId =
  // câu cá
  | "fish_meat" | "fish_scale" | "pearl"
  // khai khoáng
  | "stone" | "coal" | "copper_ore" | "iron_ore" | "silver_ore" | "gold_ore" | "magic_crystal" | "diamond_shard"
  // đốn gỗ
  | "wood" | "ancient_wood" | "magic_bark" | "nature_essence" | "herb"
  // kho báu & cổ ngữ
  | "rune_fragment" | "enh_stone"
  // thử thách kỹ năng
  | "slime_essence" | "refine_dust" | "combat_token" | "defense_crystal" | "move_stone"
  // chế tác
  | "forging_core" | "elemental_essence"
  // thú cưng
  | "pet_food" | "race_token";

export type MatRarity = "common" | "uncommon" | "rare" | "epic";

/** Hình dáng icon vẽ thủ tục (render/matIcons.ts). */
export type MatShape =
  | "meat" | "scale" | "pearl" | "stone" | "coal" | "ore" | "crystal" | "diamond" | "log" | "bark"
  | "drop" | "leaf" | "tablet" | "gem" | "jelly" | "dust" | "token" | "shield" | "boot" | "core"
  | "flask" | "biscuit" | "ticket";

export interface MatDef {
  id: MatId;
  name: string;
  rarity: MatRarity;
  shape: MatShape;
  color: string;
  accent: string;
  /** Kiếm ở đâu. */
  source: string;
  /** Dùng làm gì. */
  use: string;
  /** Giá bán nhanh ở Bảng Phiêu Lưu (vàng / 1 đơn vị). */
  value: number;
}

export const MAT_RARITY: Record<MatRarity, { name: string; color: string }> = {
  common: { name: "Thường", color: "#b9b2a6" },
  uncommon: { name: "Khá", color: "#7cc576" },
  rare: { name: "Hiếm", color: "#62a8e8" },
  epic: { name: "Sử thi", color: "#b07be6" },
};

export const MATERIALS: MatDef[] = [
  { id: "fish_meat", name: "Thịt Cá", rarity: "common", shape: "meat", color: "#ff9d8a", accent: "#ffd9c9", source: "Câu Cá", use: "Nấu Bánh Thú Cưng, làm mồi thơm", value: 4 },
  { id: "fish_scale", name: "Vảy Cá Ánh Trăng", rarity: "uncommon", shape: "scale", color: "#8fd3f0", accent: "#e6fbff", source: "Câu Cá (cá Khá trở lên)", use: "Thuốc Thạch Bì, rèn giáp", value: 9 },
  { id: "pearl", name: "Ngọc Trai Hồ", rarity: "rare", shape: "pearl", color: "#f7e9ff", accent: "#d7b8ff", source: "Câu Cá (cá Hiếm trở lên)", use: "Khắc Cổ Ngữ Phú Quý, rèn đồ Sử thi", value: 40 },

  { id: "stone", name: "Đá Tảng", rarity: "common", shape: "stone", color: "#b8b2a8", accent: "#e2ddd4", source: "Khai Khoáng", use: "Tiếp tế cho chuyến Thám Hiểm", value: 2 },
  { id: "coal", name: "Than Đá", rarity: "common", shape: "coal", color: "#4b4654", accent: "#8f8aa0", source: "Khai Khoáng", use: "Nhiên liệu cho mọi công thức rèn", value: 3 },
  { id: "copper_ore", name: "Quặng Đồng", rarity: "common", shape: "ore", color: "#d98a55", accent: "#ffc79a", source: "Khai Khoáng", use: "Rèn găng, giày, quần", value: 5 },
  { id: "iron_ore", name: "Quặng Sắt", rarity: "common", shape: "ore", color: "#9aa3b5", accent: "#dfe6f0", source: "Khai Khoáng", use: "Rèn vũ khí, giáp, mũ", value: 6 },
  { id: "silver_ore", name: "Quặng Bạc", rarity: "uncommon", shape: "ore", color: "#cfd8e6", accent: "#ffffff", source: "Khai Khoáng (mạch bạc)", use: "Rèn đồ Sử thi, khắc Cổ Ngữ", value: 14 },
  { id: "gold_ore", name: "Quặng Vàng", rarity: "rare", shape: "ore", color: "#f2c14e", accent: "#fff3b0", source: "Khai Khoáng (mạch hiếm)", use: "Rèn đồ Huyền thoại", value: 30 },
  { id: "magic_crystal", name: "Tinh Thể Ma Thuật", rarity: "rare", shape: "crystal", color: "#b48cff", accent: "#f0e4ff", source: "Khai Khoáng, cá phát sáng", use: "Rèn trượng, Tinh Chất Nguyên Tố, mồi phát sáng", value: 26 },
  { id: "diamond_shard", name: "Mảnh Kim Cương", rarity: "epic", shape: "diamond", color: "#9fe8ff", accent: "#ffffff", source: "Khai Khoáng (lõi mạch)", use: "Luyện Đá Cường Hoá", value: 60 },

  { id: "wood", name: "Gỗ Sồi", rarity: "common", shape: "log", color: "#c98a4a", accent: "#f2cf9a", source: "Đốn Gỗ", use: "Rèn cung, trượng, khiên", value: 3 },
  { id: "ancient_wood", name: "Gỗ Cổ Thụ", rarity: "rare", shape: "log", color: "#7a5a8a", accent: "#d9b8ff", source: "Đốn Gỗ (cây cổ thụ)", use: "Rèn cung, trượng, khiên Sử thi trở lên", value: 28 },
  { id: "magic_bark", name: "Vỏ Cây Phép", rarity: "uncommon", shape: "bark", color: "#8fb86a", accent: "#e6ffb8", source: "Đốn Gỗ (chuỗi Hoàn Hảo)", use: "Thuốc Cuồng Nộ", value: 10 },
  { id: "nature_essence", name: "Tinh Chất Thiên Nhiên", rarity: "rare", shape: "drop", color: "#7fe0a0", accent: "#eafff0", source: "Đốn Gỗ (hoa linh)", use: "Khắc Cổ Ngữ Sinh Lực, Tinh Chất Nguyên Tố", value: 30 },
  { id: "herb", name: "Thảo Dược", rarity: "common", shape: "leaf", color: "#6fc46a", accent: "#d6f5b8", source: "Đốn Gỗ, Đào Kho Báu, Thám Hiểm", use: "Nguyên liệu nền của mọi bình thuốc", value: 4 },

  { id: "rune_fragment", name: "Mảnh Cổ Ngữ", rarity: "uncommon", shape: "tablet", color: "#9db4e8", accent: "#e8f0ff", source: "Đào Kho Báu, Giải Cổ Ngữ", use: "Khắc Bia Cổ Ngữ (chỉ số vĩnh viễn)", value: 12 },
  { id: "enh_stone", name: "Đá Cường Hoá", rarity: "rare", shape: "gem", color: "#ff8fb0", accent: "#ffe0ea", source: "Đào Kho Báu, Lò Rèn, Bảng Phiêu Lưu", use: "Cường hoá trang bị thay cho vàng và Mảnh Rift", value: 45 },

  { id: "slime_essence", name: "Tinh Chất Slime", rarity: "common", shape: "jelly", color: "#8fe08a", accent: "#e6ffe0", source: "Đập Slime", use: "Bình Máu, Bánh Thú Cưng", value: 4 },
  { id: "refine_dust", name: "Bụi Tinh Luyện", rarity: "uncommon", shape: "dust", color: "#ffd98a", accent: "#fff6d6", source: "Đập Slime, rèn Hoàn Mỹ", use: "Nén 5 bụi thành 1 Đá Cường Hoá", value: 9 },
  { id: "combat_token", name: "Huy Hiệu Chiến Binh", rarity: "uncommon", shape: "token", color: "#ff8a7a", accent: "#ffe0c9", source: "Bắn Cung, Luyện Kiếm", use: "Khắc Cổ Ngữ Sức Mạnh", value: 12 },
  { id: "defense_crystal", name: "Pha Lê Hộ Thân", rarity: "uncommon", shape: "shield", color: "#7ec8ff", accent: "#e6f6ff", source: "Đấu Trường Né Tránh", use: "Khắc Cổ Ngữ Kiên Cố, Thuốc Thạch Bì", value: 12 },
  { id: "move_stone", name: "Đá Tốc Hành", rarity: "uncommon", shape: "boot", color: "#9fe3a8", accent: "#eafff0", source: "Đấu Trường Né Tránh, Đua Thú", use: "Khắc Cổ Ngữ Tốc Hành", value: 12 },

  { id: "forging_core", name: "Lõi Rèn", rarity: "epic", shape: "core", color: "#ff9a4a", accent: "#fff0c2", source: "Rèn đạt Hoàn Mỹ, Bảng Phiêu Lưu", use: "Rèn đồ Huyền thoại", value: 70 },
  { id: "elemental_essence", name: "Tinh Chất Nguyên Tố", rarity: "epic", shape: "flask", color: "#7ee0ff", accent: "#f0fcff", source: "Vạc Giả Kim", use: "Tiến hoá thú cưng, rèn đồ Huyền thoại", value: 70 },

  { id: "pet_food", name: "Bánh Thú Cưng", rarity: "common", shape: "biscuit", color: "#e8b06a", accent: "#fff0cf", source: "Vạc Giả Kim, Đua Thú", use: "Cho thú cưng ăn để lên cấp và tăng thân thiết", value: 6 },
  { id: "race_token", name: "Vé Đua", rarity: "uncommon", shape: "ticket", color: "#ffb347", accent: "#fff0c9", source: "Đua Thú", use: "Nhận nuôi thú cưng mới", value: 15 },
];

export const MAT_BY_ID = Object.fromEntries(MATERIALS.map((m) => [m.id, m])) as Record<MatId, MatDef>;

export const MAT_IDS = MATERIALS.map((m) => m.id);

export type MatBag = Partial<Record<MatId, number>>;

export const matName = (id: MatId) => MAT_BY_ID[id].name;

/** Cộng dồn `add` vào `into` (không âm, số nguyên). */
export function addMats(into: MatBag, add: MatBag | undefined, mult = 1) {
  if (!add) return into;
  for (const k of Object.keys(add) as MatId[]) {
    const n = Math.round((add[k] ?? 0) * mult);
    if (n > 0) into[k] = (into[k] ?? 0) + n;
  }
  return into;
}

export function hasMats(bag: MatBag, need: MatBag | undefined) {
  if (!need) return true;
  for (const k of Object.keys(need) as MatId[]) {
    if ((bag[k] ?? 0) < (need[k] ?? 0)) return false;
  }
  return true;
}

/** Trừ nguyên liệu. Trả false và không đổi gì nếu thiếu (giao dịch nguyên tử). */
export function takeMats(bag: MatBag, need: MatBag | undefined) {
  if (!hasMats(bag, need)) return false;
  if (!need) return true;
  for (const k of Object.keys(need) as MatId[]) {
    const left = (bag[k] ?? 0) - (need[k] ?? 0);
    if (left > 0) bag[k] = left;
    else delete bag[k];
  }
  return true;
}
