/**
 * Thú cưng (Group D): 6 loài, chỉ số đua, tuyệt chiêu, cấp độ, thân thiết và
 * tiến hoá. Thú cưng là nội dung bổ trợ: đặc quyền của chúng chỉ tác động tới
 * mini game, vàng/kinh nghiệm phụ và thám hiểm, không cộng sức mạnh chiến đấu.
 */

import type { MatBag } from "./materials";
import type { HavenSave, PetState } from "./progress";

export type PetId = "honey" | "cloud" | "ember" | "moss" | "star" | "drake";
export const PET_IDS: PetId[] = ["honey", "cloud", "ember", "moss", "star", "drake"];

export type PetPerk = "miniGold" | "miniXp" | "advXp" | "expedition" | "riftGold" | "petXp";

export interface PetDef {
  id: PetId;
  name: string;
  species: string;
  desc: string;
  color: string;
  accent: string;
  /** Chỉ số đua 1..5. */
  speed: number;
  stamina: number;
  handling: number;
  skill: number;
  skillName: string;
  skillDesc: string;
  /** Tên dạng tiến hoá. */
  evolvedName: string;
  perk: PetPerk;
  perkPct: number;
  perkText: string;
  /** Vé Đua cần để nhận nuôi (0 = có sẵn). */
  cost: number;
  /** Điều kiện thêm ngoài Vé Đua. */
  requireText?: string;
  require?: (h: HavenSave) => boolean;
}

export const PETS: PetDef[] = [
  {
    id: "honey", name: "Mật", species: "Slime Mật", color: "#ffc857", accent: "#fff0b8",
    desc: "Bé slime vàng óng lúc nào cũng dính dính. Chậm mà dai sức, không bao giờ chịu bỏ cuộc.",
    speed: 2, stamina: 5, handling: 3, skill: 3, skillName: "Nảy Bật", skillDesc: "Nảy qua mọi chướng ngại trong 2 giây.",
    evolvedName: "Slime Mật Ong Chúa", perk: "miniGold", perkPct: 8, perkText: "+8% vàng từ mini game", cost: 0,
  },
  {
    id: "cloud", name: "Bông", species: "Thỏ Mây", color: "#f4f1ff", accent: "#c9b8ff",
    desc: "Nhẹ như một cụm mây, đổi làn trong chớp mắt. Rất sợ sấm.",
    speed: 3, stamina: 3, handling: 5, skill: 3, skillName: "Bước Mây", skillDesc: "Lơ lửng 2,5 giây: xuyên qua chướng ngại và không tốn thể lực.",
    evolvedName: "Thỏ Mây Giông", perk: "miniXp", perkPct: 10, perkText: "+10% kinh nghiệm từ mini game", cost: 3,
  },
  {
    id: "ember", name: "Than", species: "Cáo Lửa", color: "#ff8a4a", accent: "#ffe08a",
    desc: "Đuôi là một đốm lửa không bao giờ tắt. Nhanh nhất trên đường thẳng, nhưng hơi khó bảo.",
    speed: 5, stamina: 2, handling: 3, skill: 4, skillName: "Vệt Lửa", skillDesc: "Bứt tốc cực mạnh trong 1,6 giây.",
    evolvedName: "Cáo Chín Đuôi Lửa", perk: "advXp", perkPct: 10, perkText: "+10% điểm Phiêu Lưu", cost: 6,
  },
  {
    id: "moss", name: "Rêu", species: "Rùa Rêu", color: "#7fc65c", accent: "#d6f5b8",
    desc: "Trên mai mọc cả một khu vườn nhỏ. Chẳng vội gì cả, và cũng chẳng gì cản được.",
    speed: 2, stamina: 4, handling: 4, skill: 5, skillName: "Mai Rùa", skillDesc: "Hai lần va chạm kế tiếp không làm khựng lại, mỗi lần đỡ còn bật nhẹ về phía trước.",
    evolvedName: "Rùa Vườn Cổ", perk: "expedition", perkPct: 15, perkText: "Thám hiểm về sớm hơn 15%", cost: 8,
    requireText: "Về nhất một lần ở Đường Rừng", require: (h) => h.pets.raceWins >= 1,
  },
  {
    id: "star", name: "Sao", species: "Cú Sao", color: "#7a8fe0", accent: "#ffe58a",
    desc: "Đếm sao mỗi đêm và chưa lần nào đếm sai. Bay thấp, tính toán từng nhịp vỗ cánh.",
    speed: 4, stamina: 3, handling: 4, skill: 4, skillName: "Hít Thở Sâu", skillDesc: "Hồi ngay 60% thể lực.",
    evolvedName: "Cú Thiên Hà", perk: "petXp", perkPct: 20, perkText: "+20% kinh nghiệm thú cưng", cost: 12,
  },
  {
    id: "drake", name: "Khói", species: "Rồng Con", color: "#b07be6", accent: "#ffd75e",
    desc: "Mới nở, hắt hơi ra khói. Tốc độ kinh hồn nhưng ôm cua thì… tuỳ hứng.",
    speed: 5, stamina: 4, handling: 2, skill: 5, skillName: "Hơi Thở Rồng", skillDesc: "Thổi bay chướng ngại phía trước và lao tới.",
    evolvedName: "Rồng Rift Non", perk: "riftGold", perkPct: 6, perkText: "+6% vàng nhặt trong Rift", cost: 20,
    requireText: "Đạt hạng Vàng ở Bãi Trăng", require: (h) => (h.minis.petrace?.rank[2] ?? 0) >= 3,
  },
];

export const PET_BY_ID = Object.fromEntries(PETS.map((p) => [p.id, p])) as Record<PetId, PetDef>;

export const PET_MAX_LEVEL = 10;
export const petXpFor = (lv: number) => 30 + lv * 30;
/** Cấp tối thiểu để tiến hoá và nguyên liệu cần. */
export const EVOLVE_LEVEL = 5;
export const EVOLVE_COST: MatBag = { elemental_essence: 1, nature_essence: 2 };
/** Một Bánh Thú Cưng cho bao nhiêu kinh nghiệm và thân thiết. */
export const FOOD_XP = 22;
export const FOOD_BOND = 4;

export function isPetId(id: unknown): id is PetId {
  return typeof id === "string" && id in PET_BY_ID;
}

/** Cộng kinh nghiệm cho thú, trả về số cấp vừa lên. */
export function addPetXp(st: PetState, amount: number) {
  let ups = 0;
  st.xp += Math.max(0, Math.round(amount));
  while (st.lv < PET_MAX_LEVEL && st.xp >= petXpFor(st.lv)) {
    st.xp -= petXpFor(st.lv);
    st.lv += 1;
    ups += 1;
  }
  if (st.lv >= PET_MAX_LEVEL) st.xp = 0;
  return ups;
}

/** Hệ số chỉ số đua theo cấp và thân thiết: tối đa +18% + 6%, cố ý nhỏ. */
export const petPower = (st: PetState | undefined) => 1 + ((st?.lv ?? 1) - 1) * 0.02 + ((st?.bond ?? 0) / 100) * 0.06;

/** Phần trăm đặc quyền của thú đang dẫn theo cho một loại `perk` (0 nếu không có). */
export function activePerk(h: HavenSave, perk: PetPerk) {
  const id = h.pets.active;
  if (!id || !isPetId(id) || !h.pets.owned[id]) return 0;
  const def = PET_BY_ID[id];
  if (def.perk !== perk) return 0;
  return def.perkPct * (h.pets.owned[id].evolved ? 1.5 : 1);
}

export function canAdopt(h: HavenSave, id: PetId) {
  const def = PET_BY_ID[id];
  if (h.pets.owned[id]) return false;
  if ((h.mats.race_token ?? 0) < def.cost) return false;
  return def.require ? def.require(h) : true;
}

/* --------------------------------- đường đua ------------------------------ */

export interface TrackDef {
  id: string;
  name: string;
  desc: string;
  /** Chiều dài (đơn vị thế giới) và mật độ chướng ngại. */
  length: number;
  terrain: string;
}

export const TRACKS: TrackDef[] = [
  { id: "forest", name: "Đường Rừng", desc: "Khúc gỗ, vũng bùn và nhiều ô tăng tốc. Hợp để làm quen.", length: 5200, terrain: "Bằng phẳng, chướng ngại thưa" },
  { id: "canyon", name: "Hẻm Pha Lê", desc: "Đá rơi báo trước bằng bóng đổ, đoạn hẹp chỉ còn hai làn.", length: 6200, terrain: "Hẹp, cần đổi làn liên tục" },
  { id: "beach", name: "Bãi Trăng", desc: "Sóng tràn theo nhịp làm chậm làn ngoài, cua chạy ngang đường.", length: 7000, terrain: "Dài, đòi hỏi giữ thể lực" },
];
