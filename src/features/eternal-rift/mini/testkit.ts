/**
 * Đồ nghề kiểm thử không giao diện cho mini game: môi trường giả, input rỗng và
 * vòng lặp bước cố định. Dùng trong vitest và để cân chỉnh ngưỡng hạng bằng bot.
 */

import { Rng } from "../core/rng";
import { emptyMiniInput, type MiniEnv, type MiniGame, type MiniInput, type MiniOptions } from "./types";

export function testEnv(seed = 1, tier = 0, options: MiniOptions = {}): MiniEnv {
  return {
    rng: new Rng(seed), tier, options,
    look: { gender: "male", skin: "#fcd9b8", hair: "#8a5a3c", eyes: "#2fa7b5" },
    outfit: {}, font: "sans-serif", level: 1,
    sfx: () => {}, note: () => {},
  };
}

/** Xoá các cờ "vừa bấm" trước mỗi bước. */
export function clearEdges(inp: MiniInput) {
  inp.downP = inp.upP = inp.rightP = inp.leftP = inp.rightKeyP = inp.upKeyP = inp.downKeyP = false;
  inp.actionP = inp.actionR = inp.altP = inp.alt2P = false;
  inp.num = 0;
  inp.pressed = [];
}

/**
 * Chạy mini game tới khi xong hoặc hết `maxSeconds`. `drive` được gọi trước mỗi
 * bước để bot đặt input. Trả về số giây đã mô phỏng.
 */
export function runMini<G extends MiniGame>(
  game: G, drive: (g: G, inp: MiniInput, t: number, dt: number) => void, maxSeconds = 600, dt = 1 / 60,
) {
  const inp = emptyMiniInput();
  let t = 0;
  while (!game.done && t < maxSeconds) {
    clearEdges(inp);
    drive(game, inp, t, dt);
    game.update(dt, inp);
    t += dt;
  }
  return t;
}
