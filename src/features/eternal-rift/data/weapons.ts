/**
 * Định nghĩa vũ khí (GDD mục 5). Mỗi vũ khí có combo đánh thường, kỹ năng
 * chính (chuột phải), Skill 1 (Q), Skill 2 (E), Ultimate (R) và nội tại.
 * Số liệu ở đây là dữ liệu cân bằng; hành vi nằm ở game/weapons.ts.
 */

import type { WeaponKind } from "../render/chibi";

export type AbilitySlot = "rmb" | "q" | "e" | "r";

export interface AbilityDef {
  id: string;
  name: string;
  desc: string;
  /** Giây hồi chiêu. Ultimate dùng thanh nộ thay cho hồi chiêu. */
  cd: number;
  /** Ký hiệu icon vẽ ở render/icons.ts. */
  icon: string;
  color: string;
}

export interface ComboStep {
  /** Thời lượng một đòn (giây) ở tốc đánh 100%. */
  dur: number;
  /** Hệ số sát thương so với ATK. */
  mult: number;
}

export interface WeaponDef {
  kind: WeaponKind;
  name: string;
  tagline: string;
  role: string;
  range: "Cận chiến" | "Tầm xa";
  damageType: string;
  color: string;
  combo: ComboStep[];
  /** Tốc độ di chuyển khi đang đánh thường (so với bình thường). */
  attackMove: number;
  abilities: Record<AbilitySlot, AbilityDef>;
  passive: { name: string; desc: string };
  /** Điểm 1..5 hiển thị ở màn chọn vũ khí. */
  ratings: { dmg: number; speed: number; reach: number; ease: number };
}

export const WEAPONS: Record<WeaponKind, WeaponDef> = {
  sword: {
    kind: "sword",
    name: "Kiếm & Khiên",
    tagline: "Cân bằng công thủ, dễ làm quen",
    role: "Đấu sĩ",
    range: "Cận chiến",
    damageType: "Vật lý",
    color: "#6f95c9",
    combo: [
      { dur: 0.3, mult: 1 },
      { dur: 0.3, mult: 1.05 },
      { dur: 0.4, mult: 1.6 },
    ],
    attackMove: 0.3,
    abilities: {
      rmb: { id: "sword_bash", name: "Đập Khiên", desc: "Lao tới húc khiên, gây 160% sát thương và làm choáng 1.2 giây. Bất tử khi đang lao.", cd: 5, icon: "shield", color: "#e3b65a" },
      q: { id: "sword_wave", name: "Sóng Kiếm", desc: "Chém ra một lưỡi sóng xuyên qua mọi kẻ địch, gây 220% sát thương.", cd: 6, icon: "wave", color: "#9fe3f0" },
      e: { id: "sword_guard", name: "Thánh Quang Hộ Thể", desc: "Tạo khiên bằng 35% máu tối đa trong 5 giây và đẩy lùi kẻ địch xung quanh.", cd: 12, icon: "aegis", color: "#ffe9a8" },
      r: { id: "sword_judgement", name: "Phán Quyết Ánh Sáng", desc: "Triệu hồi thánh kiếm khổng lồ giáng xuống vị trí con trỏ: 900% sát thương diện rộng và làm choáng.", cd: 0, icon: "judgement", color: "#fff1a8" },
    },
    passive: { name: "Thế Vững", desc: "Đòn thứ 3 của combo tạo khiên bằng 6% máu tối đa." },
    ratings: { dmg: 3, speed: 4, reach: 2, ease: 5 },
  },
  greatsword: {
    kind: "greatsword",
    name: "Đại Kiếm",
    tagline: "Chậm mà chắc, quét sạch cả bầy",
    role: "Cuồng chiến",
    range: "Cận chiến",
    damageType: "Vật lý / Lửa",
    color: "#e0606e",
    combo: [
      { dur: 0.5, mult: 1.55 },
      { dur: 0.56, mult: 1.9 },
      { dur: 0.72, mult: 2.4 },
    ],
    attackMove: 0.22,
    abilities: {
      rmb: { id: "gs_charged", name: "Trảm Tích Lực", desc: "Dồn lực rồi bổ một nhát chém xa về phía trước, gây 420% sát thương.", cd: 5, icon: "cleave", color: "#ffb26b" },
      q: { id: "gs_smash", name: "Chấn Địa", desc: "Nhảy tới vị trí con trỏ và nện xuống đất: 320% sát thương, làm choáng 1 giây.", cd: 7, icon: "smash", color: "#f4c95d" },
      e: { id: "gs_whirl", name: "Lốc Xoáy", desc: "Xoay kiếm liên tục 2 giây, vừa di chuyển vừa chém mọi thứ xung quanh.", cd: 9, icon: "whirl", color: "#ff8a7a" },
      r: { id: "gs_inferno", name: "Hỏa Ngục Giáng", desc: "Bật cao rồi giáng xuống: 1000% sát thương lửa và để lại biển lửa 6 giây.", cd: 0, icon: "inferno", color: "#ff6a3c" },
    },
    passive: { name: "Thân Thép", desc: "Khi đang ra đòn, sát thương nhận vào giảm 30% và không bị ngắt đòn." },
    ratings: { dmg: 5, speed: 2, reach: 3, ease: 3 },
  },
  bow: {
    kind: "bow",
    name: "Cung",
    tagline: "Giữ khoảng cách, bắn không ngừng",
    role: "Xạ thủ",
    range: "Tầm xa",
    damageType: "Vật lý",
    color: "#6fb86a",
    combo: [
      { dur: 0.34, mult: 0.95 },
      { dur: 0.34, mult: 0.95 },
      { dur: 0.46, mult: 0.75 },
    ],
    attackMove: 0.62,
    abilities: {
      rmb: { id: "bow_pierce", name: "Xuyên Tâm Tiễn", desc: "Bắn một mũi tên lớn xuyên mọi kẻ địch trên đường bay, gây 340% sát thương.", cd: 4.5, icon: "arrow", color: "#c6e86f" },
      q: { id: "bow_rain", name: "Mưa Tên", desc: "Trút mưa tên xuống vị trí con trỏ trong 3 giây, làm chậm kẻ địch 35%.", cd: 9, icon: "rain", color: "#9fd0ff" },
      e: { id: "bow_backflip", name: "Nhảy Lùi", desc: "Bật lùi về sau (bất tử) và bắn ra 5 mũi tên hình quạt.", cd: 6, icon: "flip", color: "#ffe08a" },
      r: { id: "bow_starfall", name: "Tinh Tú Liên Xạ", desc: "Trong 3 giây bắn liên tục 36 mũi tên sao tự tìm mục tiêu.", cd: 0, icon: "stars", color: "#ffd75e" },
    },
    passive: { name: "Mắt Ưng", desc: "Gây thêm 25% sát thương lên kẻ địch ở xa." },
    ratings: { dmg: 3, speed: 5, reach: 5, ease: 4 },
  },
  staff: {
    kind: "staff",
    name: "Trượng Phép",
    tagline: "Phép diện rộng, khống chế cả chiến trường",
    role: "Pháp sư",
    range: "Tầm xa",
    damageType: "Phép thuật",
    color: "#9a7be6",
    combo: [
      { dur: 0.4, mult: 1.05 },
      { dur: 0.4, mult: 1.05 },
      { dur: 0.54, mult: 1.6 },
    ],
    attackMove: 0.5,
    abilities: {
      rmb: { id: "staff_nova", name: "Băng Hoàn", desc: "Bùng nổ băng quanh người: 200% sát thương và đóng băng kẻ địch 1.6 giây.", cd: 7, icon: "nova", color: "#9fe3f0" },
      q: { id: "staff_meteor", name: "Thiên Thạch", desc: "Gọi thiên thạch rơi xuống vị trí con trỏ: 360% sát thương lửa và gây cháy.", cd: 6, icon: "meteor", color: "#ff8a4a" },
      e: { id: "staff_blink", name: "Dịch Chuyển", desc: "Dịch chuyển tức thời tới vị trí con trỏ, để lại vụ nổ phép ở chỗ cũ.", cd: 6, icon: "blink", color: "#c9a0ff" },
      r: { id: "staff_rift", name: "Hố Rift", desc: "Mở hố đen hút mọi kẻ địch trong 3.5 giây rồi phát nổ gây 600% sát thương.", cd: 0, icon: "rift", color: "#b48cff" },
    },
    passive: { name: "Dư Âm Phép", desc: "Sau khi dùng kỹ năng, 3 đòn đánh thường kế tiếp mạnh hơn 40%." },
    ratings: { dmg: 4, speed: 3, reach: 4, ease: 3 },
  },
};

export const WEAPON_KINDS: WeaponKind[] = ["sword", "greatsword", "bow", "staff"];
