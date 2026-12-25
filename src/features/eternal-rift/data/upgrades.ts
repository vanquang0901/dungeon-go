/**
 * Run Upgrade (GDD mục 6): sau mỗi wave chọn 1 trong 3. Bốn bậc Đồng → Bạc →
 * Vàng → Kim cương, tách hẳn khỏi rarity của trang bị. Mỗi nâng cấp chỉ cộng
 * số vào RunMods nên toàn bộ là data, chỉnh cân bằng không cần sửa logic.
 */

import type { WeaponKind } from "../render/chibi";

export interface RunMods {
  dmgPct: number;
  atkSpeedPct: number;
  critPct: number;
  critDmgPct: number;
  hpFlat: number;
  moveSpeedPct: number;
  defFlat: number;
  pickupPct: number;
  goldPct: number;
  dashCdPct: number;
  cdrPct: number;
  areaPct: number;
  pierce: number;
  eliteDmgPct: number;
  lifestealPct: number;
  healOnKill: number;
  burnChance: number;
  chillChance: number;
  poisonChance: number;
  shockChance: number;
  dashShield: number;
  extraDash: number;
  multishot: number;
  wildfire: number;
  shatter: number;
  overcharge: number;
  plague: number;
  executioner: number;
  berserk: number;
  thornAura: number;
  spiritBlades: number;
  critSurge: number;
  ultChargePct: number;
  twinSouls: number;
  elementalOverload: number;
  glassCannon: number;
  phoenix: number;
  timeRift: number;
  stormCaller: number;
  fairy: number;
  midas: number;
  potionBonus: number;
}

export function emptyMods(): RunMods {
  return {
    dmgPct: 0, atkSpeedPct: 0, critPct: 0, critDmgPct: 0, hpFlat: 0, moveSpeedPct: 0,
    defFlat: 0, pickupPct: 0, goldPct: 0, dashCdPct: 0, cdrPct: 0, areaPct: 0, pierce: 0,
    eliteDmgPct: 0, lifestealPct: 0, healOnKill: 0, burnChance: 0, chillChance: 0,
    poisonChance: 0, shockChance: 0, dashShield: 0, extraDash: 0, multishot: 0, wildfire: 0,
    shatter: 0, overcharge: 0, plague: 0, executioner: 0, berserk: 0, thornAura: 0,
    spiritBlades: 0, critSurge: 0, ultChargePct: 0, twinSouls: 0, elementalOverload: 0,
    glassCannon: 0, phoenix: 0, timeRift: 0, stormCaller: 0, fairy: 0, midas: 0, potionBonus: 0,
  };
}

export type UpgradeTier = 1 | 2 | 3 | 4;

export const TIER_INFO: Record<UpgradeTier, { name: string; color: string; dark: string; light: string; glow: string }> = {
  1: { name: "Đồng", color: "#d08a55", dark: "#8f5530", light: "#f6d2b0", glow: "#ffb37a" },
  2: { name: "Bạc", color: "#b9c6d6", dark: "#74859b", light: "#f1f6fb", glow: "#e3f0ff" },
  3: { name: "Vàng", color: "#f2c14e", dark: "#b9831c", light: "#fff0bf", glow: "#ffe58a" },
  4: { name: "Kim cương", color: "#7fe3f2", dark: "#3b9fc0", light: "#e2fbff", glow: "#b8f6ff" },
};

export type UpgradeTag =
  | "Sát thương"
  | "Tốc đánh"
  | "Chí mạng"
  | "Lửa"
  | "Băng"
  | "Sét"
  | "Độc"
  | "Đạn"
  | "Triệu hồi"
  | "Phòng thủ"
  | "Hồi phục"
  | "Cơ động"
  | "Kỹ năng"
  | "Tài lộc";

export interface UpgradeDef {
  id: string;
  name: string;
  /** Mô tả; {n} được thay bằng giá trị cộng dồn ở stack hiện tại nếu có `scale`. */
  desc: string;
  tier: UpgradeTier;
  tags: UpgradeTag[];
  /** Số lần chọn tối đa. */
  max: number;
  mods: Partial<RunMods>;
  /** Chỉ xuất hiện với các loại vũ khí này. */
  weapons?: WeaponKind[];
  /** Cần đã có ít nhất một trong các mod này (> 0) mới xuất hiện: tạo synergy. */
  requiresAny?: (keyof RunMods)[];
  icon: string;
  color: string;
  /** Wave sớm nhất có thể xuất hiện. */
  minWave?: number;
}

export const UPGRADES: UpgradeDef[] = [
  /* --------------------------------- Đồng -------------------------------- */
  { id: "up_sharp_edge", name: "Lưỡi Sắc", desc: "+12% sát thương.", tier: 1, tags: ["Sát thương"], max: 5, mods: { dmgPct: 12 }, icon: "sword", color: "#ff8a7a" },
  { id: "up_swift_hands", name: "Nhanh Tay", desc: "+10% tốc độ đánh.", tier: 1, tags: ["Tốc đánh"], max: 5, mods: { atkSpeedPct: 10 }, icon: "speed", color: "#ffd75e" },
  { id: "up_keen_eye", name: "Mắt Tinh", desc: "+6% tỉ lệ chí mạng.", tier: 1, tags: ["Chí mạng"], max: 5, mods: { critPct: 6 }, icon: "eye", color: "#ffb26b" },
  { id: "up_vigor", name: "Sinh Lực", desc: "+25 máu tối đa và hồi ngay 25 máu.", tier: 1, tags: ["Phòng thủ", "Hồi phục"], max: 5, mods: { hpFlat: 25 }, icon: "heart", color: "#ff7f8f" },
  { id: "up_fleet_foot", name: "Chân Nhẹ", desc: "+8% tốc độ chạy.", tier: 1, tags: ["Cơ động"], max: 3, mods: { moveSpeedPct: 8 }, icon: "boot", color: "#9fe3a8" },
  { id: "up_tough_hide", name: "Da Dày", desc: "+8 giáp.", tier: 1, tags: ["Phòng thủ"], max: 5, mods: { defFlat: 8 }, icon: "armor", color: "#b9c6d6" },
  { id: "up_magnet", name: "Nam Châm Vàng", desc: "+40% tầm nhặt và +15% vàng nhận được.", tier: 1, tags: ["Tài lộc"], max: 2, mods: { pickupPct: 40, goldPct: 15 }, icon: "magnet", color: "#f2c14e" },
  { id: "up_quick_dash", name: "Lướt Gọn", desc: "Hồi chiêu lướt nhanh hơn 15%.", tier: 1, tags: ["Cơ động"], max: 3, mods: { dashCdPct: 15 }, icon: "dash", color: "#9fd0ff" },
  /* --------------------------------- Bạc --------------------------------- */
  { id: "up_ember_touch", name: "Chạm Lửa", desc: "Đòn đánh có 25% cơ hội gây Cháy trong 3 giây.", tier: 2, tags: ["Lửa"], max: 3, mods: { burnChance: 25 }, icon: "fire", color: "#ff8a4a" },
  { id: "up_frost_touch", name: "Chạm Băng", desc: "Đòn đánh có 20% cơ hội gây Lạnh; đủ 3 lần sẽ Đóng băng.", tier: 2, tags: ["Băng"], max: 3, mods: { chillChance: 20 }, icon: "ice", color: "#9fe3f0" },
  { id: "up_venom_touch", name: "Chạm Độc", desc: "Đòn đánh có 25% cơ hội gây Độc cộng dồn.", tier: 2, tags: ["Độc"], max: 3, mods: { poisonChance: 25 }, icon: "poison", color: "#a6e06c" },
  { id: "up_spark_touch", name: "Chạm Sét", desc: "Đòn đánh có 20% cơ hội phóng sét lan sang 2 kẻ địch gần đó.", tier: 2, tags: ["Sét"], max: 3, mods: { shockChance: 20 }, icon: "bolt", color: "#ffe86b" },
  { id: "up_vampiric", name: "Hồn Sinh", desc: "Hồi 2 máu mỗi khi tiêu diệt một kẻ địch.", tier: 2, tags: ["Hồi phục"], max: 3, mods: { healOnKill: 2 }, icon: "soul", color: "#ff9ab0" },
  { id: "up_brutal", name: "Tàn Bạo", desc: "+30% sát thương chí mạng.", tier: 2, tags: ["Chí mạng"], max: 3, mods: { critDmgPct: 30 }, icon: "crit", color: "#ff7a5c" },
  { id: "up_cooldown", name: "Tâm Tĩnh", desc: "Kỹ năng hồi nhanh hơn 10%.", tier: 2, tags: ["Kỹ năng"], max: 4, mods: { cdrPct: 10 }, icon: "hourglass", color: "#c9a0ff" },
  { id: "up_reach", name: "Vươn Xa", desc: "+15% tầm đánh và bán kính kỹ năng.", tier: 2, tags: ["Kỹ năng"], max: 3, mods: { areaPct: 15 }, icon: "area", color: "#9fd0ff" },
  { id: "up_pierce", name: "Xuyên Thấu", desc: "Đạn xuyên thêm 1 mục tiêu.", tier: 2, tags: ["Đạn"], max: 3, mods: { pierce: 1 }, weapons: ["bow", "staff"], icon: "pierce", color: "#c6e86f" },
  { id: "up_giant_slayer", name: "Diệt Khổng Lồ", desc: "+20% sát thương lên Elite và Boss.", tier: 2, tags: ["Sát thương"], max: 3, mods: { eliteDmgPct: 20 }, icon: "skull", color: "#e0606e" },
  { id: "up_dash_shield", name: "Lướt Hộ Thể", desc: "Sau khi lướt nhận khiên 18 máu trong 3 giây.", tier: 2, tags: ["Phòng thủ", "Cơ động"], max: 3, mods: { dashShield: 18 }, icon: "dashshield", color: "#ffe9a8" },
  { id: "up_second_dash", name: "Song Bộ", desc: "Có thêm 1 lượt lướt.", tier: 2, tags: ["Cơ động"], max: 1, mods: { extraDash: 1 }, icon: "dash2", color: "#7ee0ff" },
  { id: "up_potion", name: "Bình Dự Phòng", desc: "Nhận thêm 1 bình máu và bình hồi nhiều hơn 15%.", tier: 2, tags: ["Hồi phục"], max: 2, mods: { potionBonus: 1 }, icon: "potion", color: "#ff7f8f" },
  /* --------------------------------- Vàng -------------------------------- */
  { id: "up_multishot", name: "Đa Tiễn", desc: "Bắn thêm 1 đạn mỗi đòn; vũ khí cận chiến phóng thêm một lưỡi sóng ở đòn kết combo.", tier: 3, tags: ["Đạn", "Sát thương"], max: 2, mods: { multishot: 1 }, icon: "multishot", color: "#c6e86f", minWave: 3 },
  { id: "up_wildfire", name: "Lửa Lan", desc: "Kẻ địch đang Cháy khi chết sẽ nổ, lan lửa sang kẻ địch gần đó. Cháy mạnh hơn 50%.", tier: 3, tags: ["Lửa"], max: 1, mods: { wildfire: 1 }, requiresAny: ["burnChance", "elementalOverload"], icon: "wildfire", color: "#ff6a3c" },
  { id: "up_shatter", name: "Vỡ Băng", desc: "Kẻ địch Đóng băng nhận thêm 40% sát thương và vỡ tung gây sát thương diện rộng khi chết.", tier: 3, tags: ["Băng"], max: 1, mods: { shatter: 1 }, requiresAny: ["chillChance", "elementalOverload"], icon: "shatter", color: "#b8f6ff" },
  { id: "up_overcharge", name: "Quá Tải", desc: "Sét lan thêm 2 mục tiêu và mạnh hơn 50%.", tier: 3, tags: ["Sét"], max: 1, mods: { overcharge: 1 }, requiresAny: ["shockChance", "stormCaller", "elementalOverload"], icon: "overcharge", color: "#fff06b" },
  { id: "up_plague", name: "Dịch Hạch", desc: "Độc cộng dồn gấp đôi; kẻ địch nhiễm độc khi chết tạo vũng độc.", tier: 3, tags: ["Độc"], max: 1, mods: { plague: 1 }, requiresAny: ["poisonChance", "elementalOverload"], icon: "plague", color: "#8fd65a" },
  { id: "up_executioner", name: "Đao Phủ", desc: "Kết liễu ngay quái thường dưới 15% máu; luôn chí mạng lên kẻ địch dưới 30% máu.", tier: 3, tags: ["Chí mạng", "Sát thương"], max: 1, mods: { executioner: 1 }, icon: "axe", color: "#e0606e", minWave: 3 },
  { id: "up_berserk", name: "Cuồng Nộ", desc: "Khi máu dưới 40%: +35% sát thương và +20% tốc độ đánh.", tier: 3, tags: ["Sát thương", "Tốc đánh"], max: 1, mods: { berserk: 1 }, icon: "rage", color: "#ff5a5a" },
  { id: "up_thorn_aura", name: "Vòng Gai", desc: "Vòng gai quanh người liên tục gây sát thương cho kẻ địch đứng gần.", tier: 3, tags: ["Phòng thủ", "Sát thương"], max: 2, mods: { thornAura: 1 }, icon: "thorn", color: "#7cc576" },
  { id: "up_spirit_blades", name: "Linh Kiếm", desc: "2 lưỡi kiếm linh hồn xoay quanh bạn, chém kẻ địch chạm phải.", tier: 3, tags: ["Triệu hồi"], max: 3, mods: { spiritBlades: 2 }, icon: "blades", color: "#9fe3f0" },
  { id: "up_lifesteal", name: "Hút Máu", desc: "Hồi máu bằng 4% sát thương gây ra.", tier: 3, tags: ["Hồi phục"], max: 2, mods: { lifestealPct: 4 }, icon: "fang", color: "#ff7f8f" },
  { id: "up_crit_surge", name: "Dồn Dập", desc: "Mỗi đòn chí mạng tăng 6% tốc độ đánh trong 3 giây, cộng dồn 5 lần.", tier: 3, tags: ["Chí mạng", "Tốc đánh"], max: 1, mods: { critSurge: 1 }, requiresAny: ["critPct", "critDmgPct"], icon: "surge", color: "#ffb26b" },
  { id: "up_ult_charge", name: "Khí Thế", desc: "Tuyệt kỹ nạp nhanh hơn 35%.", tier: 3, tags: ["Kỹ năng"], max: 2, mods: { ultChargePct: 35 }, icon: "ult", color: "#ffd75e" },
  /* ------------------------------ Kim cương ------------------------------ */
  { id: "up_twin_souls", name: "Song Hồn", desc: "Mọi kỹ năng được thi triển thêm một lần nữa với 50% sát thương.", tier: 4, tags: ["Kỹ năng"], max: 1, mods: { twinSouls: 1 }, icon: "twin", color: "#c9a0ff", minWave: 4 },
  { id: "up_elemental_overload", name: "Nguyên Tố Bùng Nổ", desc: "Mọi đòn đánh luôn gây một hiệu ứng nguyên tố ngẫu nhiên. Hiệu ứng nguyên tố mạnh gấp đôi.", tier: 4, tags: ["Lửa", "Băng", "Sét", "Độc"], max: 1, mods: { elementalOverload: 1 }, icon: "prism", color: "#ff9ad5", minWave: 4 },
  { id: "up_glass_cannon", name: "Pháo Thủy Tinh", desc: "+80% sát thương, nhưng máu tối đa giảm 30%.", tier: 4, tags: ["Sát thương"], max: 1, mods: { glassCannon: 1 }, icon: "glass", color: "#ff7a5c", minWave: 4 },
  { id: "up_phoenix", name: "Phượng Hoàng", desc: "Khi gục ngã, hồi sinh một lần với 50% máu và bùng nổ lửa quanh người.", tier: 4, tags: ["Phòng thủ", "Lửa"], max: 1, mods: { phoenix: 1 }, icon: "phoenix", color: "#ff8a4a", minWave: 4 },
  { id: "up_time_rift", name: "Khe Thời Gian", desc: "Lướt làm chậm thời gian 1.5 giây. Lượt lướt hồi nhanh hơn 30%.", tier: 4, tags: ["Cơ động"], max: 1, mods: { timeRift: 1, dashCdPct: 30 }, icon: "clock", color: "#b48cff", minWave: 4 },
  { id: "up_storm_caller", name: "Gọi Bão", desc: "Cứ 3 giây, sét đánh xuống một kẻ địch ngẫu nhiên gây 250% sát thương và lan sang kẻ địch gần đó.", tier: 4, tags: ["Sét"], max: 1, mods: { stormCaller: 1 }, icon: "storm", color: "#ffe86b", minWave: 4 },
  { id: "up_fairy", name: "Tiên Đồng Hành", desc: "Một nàng tiên nhỏ bay theo bạn: tự bắn kẻ địch và hồi 1 máu mỗi giây.", tier: 4, tags: ["Triệu hồi", "Hồi phục"], max: 1, mods: { fairy: 1 }, icon: "fairy", color: "#ffb8e0", minWave: 4 },
  { id: "up_midas", name: "Bàn Tay Vàng", desc: "Quái rơi gấp đôi vàng và có thêm cơ hội rơi trang bị.", tier: 4, tags: ["Tài lộc"], max: 1, mods: { midas: 1 }, icon: "coin", color: "#f2c14e", minWave: 2 },
];

export const UPGRADE_BY_ID: Record<string, UpgradeDef> = Object.fromEntries(
  UPGRADES.map((u) => [u.id, u]),
);

/**
 * Trọng số xuất hiện của từng bậc theo wave vừa hoàn thành. Boss wave nghiêng
 * mạnh về bậc cao để phần thưởng boss có cảm giác riêng.
 */
export function tierWeights(wave: number, bossReward: boolean): Record<UpgradeTier, number> {
  const p = Math.min(1, (wave - 1) / 13);
  const w: Record<UpgradeTier, number> = {
    1: 60 - 38 * p,
    2: 32 + 4 * p,
    3: 7 + 20 * p,
    4: 1 + 9 * p,
  };
  if (bossReward) {
    w[1] = 0;
    w[2] *= 0.5;
    w[3] *= 2.2;
    w[4] *= 3;
  }
  return w;
}
