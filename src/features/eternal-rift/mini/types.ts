/**
 * Hợp đồng chung của mọi mini game ở Rift Haven.
 *
 * Một mini game là một lớp thuần logic + vẽ: `update` không đụng DOM (chạy được
 * trong vitest), `render` vẽ lên "sân khấu" 1280×720 đã được MiniHost đặt sẵn
 * phép biến đổi. Mini game KHÔNG tự cộng thưởng hay ghi save: nó chỉ trả
 * `MiniOutcome`, phần thưởng do RewardManager cấp đúng một lần.
 */

import type { Rng } from "../core/rng";
import type { MatBag } from "../meta/materials";
import type { Appearance, Outfit } from "../render/chibi";
import type { Ctx } from "../render/draw";
import type { SfxName } from "../game/sfx";

export type MiniId =
  | "fishing" | "mining" | "dig" | "woodcut"
  | "slime" | "archery" | "sword" | "dodge"
  | "forge" | "alchemy" | "rune"
  | "petrace";

export const MINI_IDS: MiniId[] = [
  "fishing", "mining", "dig", "woodcut", "slime", "archery", "sword", "dodge", "forge", "alchemy", "rune", "petrace",
];

/** Kích thước sân khấu logic. Mọi toạ độ trong mini game dùng hệ này. */
export const STAGE_W = 1280;
export const STAGE_H = 720;

/** Input của một frame, đã quy về toạ độ sân khấu. Cờ có đuôi `P` là "vừa bấm". */
export interface MiniInput {
  /** Con trỏ chuột trên sân khấu. */
  mx: number;
  my: number;
  /** Chuột trái: đang giữ / vừa bấm / vừa nhả. */
  down: boolean;
  downP: boolean;
  upP: boolean;
  /** Chuột phải vừa bấm. */
  rightP: boolean;
  /** Trục di chuyển từ WASD / phím mũi tên, mỗi trục −1..1. */
  moveX: number;
  moveY: number;
  /** Vừa bấm một hướng (WASD / mũi tên). */
  leftP: boolean;
  rightKeyP: boolean;
  upKeyP: boolean;
  downKeyP: boolean;
  /** Space: đang giữ / vừa bấm / vừa nhả. */
  action: boolean;
  actionP: boolean;
  actionR: boolean;
  /** Phím phụ: E hoặc F vừa bấm. */
  altP: boolean;
  /** Phím phụ thứ hai: Q hoặc Shift vừa bấm. */
  alt2P: boolean;
  /** Phím số 1..9 vừa bấm, 0 nếu không có. */
  num: number;
  /** Mã phím (KeyboardEvent.code) vừa bấm trong frame này, ví dụ "KeyQ", "KeyJ". */
  pressed: string[];
}

export function emptyMiniInput(): MiniInput {
  return {
    mx: STAGE_W / 2, my: STAGE_H / 2, down: false, downP: false, upP: false, rightP: false,
    moveX: 0, moveY: 0, leftP: false, rightKeyP: false, upKeyP: false, downKeyP: false,
    action: false, actionP: false, actionR: false, altP: false, alt2P: false, num: 0, pressed: [],
  };
}

/** Vùng nhìn thấy, tính theo toạ độ sân khấu. Sân khấu 1280×720 luôn nằm trọn trong đó. */
export interface MiniView {
  /** Mép trái/trên có thể âm, mép phải/dưới có thể vượt 1280/720 khi cửa sổ không phải 16:9. */
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** Số px màn hình cho một đơn vị sân khấu. */
  scale: number;
}

/** Lựa chọn trước khi vào chơi (mồi câu, công thức rèn, thú cưng...). */
export type MiniOptions = Record<string, string | number | boolean | string[]>;

/** Những gì mini game được biết về người chơi và môi trường. Chỉ đọc. */
export interface MiniEnv {
  /** RNG có seed của phiên chơi. Dùng nó thay cho Math.random để test tái lập được. */
  rng: Rng;
  /** Độ khó 0..2 (Dễ / Thường / Khó). */
  tier: number;
  options: MiniOptions;
  look: Appearance;
  outfit: Outfit;
  font: string;
  /** Cấp nhân vật, dùng để co giãn nhẹ nếu cần. */
  level: number;
  sfx(name: SfxName, vol?: number): void;
  /** Phát một nốt nhạc ngắn (nửa cung so với La4) cho phản hồi combo / nhịp. */
  note(semitone: number, dur?: number, vol?: number): void;
}

export interface MiniStat {
  label: string;
  value: string;
}

/** Sự kiện gameplay thật gửi cho Bảng Phiêu Lưu và bộ sưu tập. */
export interface MiniEvent {
  type: string;
  n?: number;
  tag?: string;
}

export interface MiniOutcome {
  score: number;
  /** Đạt mục tiêu chính của lượt chơi (bắt được cá, sống sót, giải xong...). */
  success: boolean;
  stats: MiniStat[];
  /** Nguyên liệu thu trực tiếp trong lúc chơi (cá, quặng, gỗ...). */
  loot?: MatBag;
  gold?: number;
  events?: MiniEvent[];
  /** Dữ liệu riêng cho lớp chế tác / sưu tập: chất lượng rèn, danh sách cá... */
  detail?: Record<string, unknown>;
}

export interface MiniGame {
  /** Mô phỏng một bước. Không đụng DOM. */
  update(dt: number, inp: MiniInput): void;
  /** Vẽ toàn bộ khung hình: nền phải phủ kín `view`, không chỉ 1280×720. */
  render(ctx: Ctx, view: MiniView, time: number): void;
  /** true khi lượt chơi đã kết thúc; MiniHost sẽ gọi `outcome()` đúng một lần. */
  readonly done: boolean;
  outcome(): MiniOutcome;
  /**
   * Người chơi chọn "Kết thúc sớm". Nếu có, mini game chốt kết quả với những gì
   * đã làm được (phần còn lại coi như trượt) rồi đặt `done = true`.
   */
  finishEarly?(): void;
}

export type MiniFactory = (env: MiniEnv) => MiniGame;
