/**
 * MiniHost: chạy một mini game trên "sân khấu" 1280×720. Lo phép biến đổi màn
 * hình ↔ sân khấu, đếm ngược 3-2-1, và chuyển input. Không biết gì về phần
 * thưởng hay save: việc đó thuộc về Haven.
 */

import type { Input } from "../core/input";
import type { SfxName } from "../game/sfx";
import type { Ctx } from "../render/draw";
import { K, label } from "./kit";
import { emptyMiniInput, type MiniGame, type MiniInput, type MiniView, STAGE_H, STAGE_W } from "./types";

/** Trò tự có băng rôn mở màn (ĐỢT 1, BÀI 1, CÔNG ĐOẠN 1...) thì không chồng thêm chữ "BẮT ĐẦU!". */
function ownBanner(g: MiniGame) {
  const b = g as unknown as { bannerText?: unknown; bannerT?: unknown };
  return typeof b.bannerText === "string" && b.bannerText.length > 0 && typeof b.bannerT === "number" && b.bannerT < 1.4;
}

export class MiniHost {
  view: MiniView = { left: 0, top: 0, right: STAGE_W, bottom: STAGE_H, scale: 1 };
  game: MiniGame | null = null;
  /** Đếm ngược còn lại (giây); 0 nghĩa là đang chơi. */
  count = 0;
  /** Gameplay đã thực sự bắt đầu (hết đếm ngược). */
  started = false;
  private goT = 9;
  private ox = 0;
  private oy = 0;
  private inp: MiniInput = emptyMiniInput();

  layout(w: number, h: number) {
    const scale = Math.min(w / STAGE_W, h / STAGE_H);
    this.ox = (w - STAGE_W * scale) / 2;
    this.oy = (h - STAGE_H * scale) / 2;
    this.view.scale = scale;
    this.view.left = -this.ox / scale;
    this.view.top = -this.oy / scale;
    this.view.right = STAGE_W + this.ox / scale;
    this.view.bottom = STAGE_H + this.oy / scale;
  }

  toStage = (x: number, y: number) => ({ x: (x - this.ox) / this.view.scale, y: (y - this.oy) / this.view.scale });

  load(game: MiniGame, countdown: boolean) {
    this.game = game;
    this.count = countdown ? 3 : 0;
    this.started = !countdown;
    this.goT = 9;
  }

  clear() {
    this.game = null;
    this.count = 0;
    this.started = false;
  }

  /**
   * Một bước. `live` = false khi có bảng che (giới thiệu, tạm dừng, kết quả): vẫn
   * đọc input để xả hàng đợi nhưng không mô phỏng. Trả true ở bước mini game kết thúc.
   */
  step(dt: number, input: Input, live: boolean, sfx: (name: SfxName, vol?: number) => void): boolean {
    const inp = input.pollMini(this.inp, this.toStage);
    const g = this.game;
    if (!g || !live) return false;
    this.goT += dt;
    if (this.count > 0) {
      const before = Math.ceil(this.count);
      this.count -= dt;
      if (this.count <= 0) {
        this.count = 0;
        this.started = true;
        this.goT = 0;
        sfx("waveStart", 0.7);
      } else if (Math.ceil(this.count) !== before) sfx("tick");
      return false;
    }
    if (g.done) return true;
    g.update(dt, inp);
    return g.done;
  }

  /** Mô phỏng trực tiếp với input cho trước (kiểm thử). */
  stepWith(dt: number, inp: MiniInput) {
    const g = this.game;
    if (!g) return false;
    this.goT += dt;
    if (this.count > 0) {
      this.count = Math.max(0, this.count - dt);
      if (this.count === 0) {
        this.started = true;
        this.goT = 0;
      }
      return false;
    }
    if (!g.done) g.update(dt, inp);
    return g.done;
  }

  render(ctx: Ctx, w: number, h: number, dpr: number, time: number) {
    this.layout(w, h);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#241826";
    ctx.fillRect(0, 0, w, h);
    const s = this.view.scale * dpr;
    ctx.setTransform(s, 0, 0, s, this.ox * dpr, this.oy * dpr);
    const g = this.game;
    if (!g) return;
    ctx.save();
    g.render(ctx, this.view, time);
    ctx.restore();
    ctx.setTransform(s, 0, 0, s, this.ox * dpr, this.oy * dpr);
    ctx.globalAlpha = 1;
    if (this.count > 0) {
      const n = Math.ceil(this.count);
      const u = 1 - (this.count - (n - 1));
      ctx.fillStyle = "rgba(36,24,38,0.28)";
      ctx.fillRect(this.view.left, this.view.top, this.view.right - this.view.left, this.view.bottom - this.view.top);
      const sc = 1.5 - 0.5 * Math.min(1, u * 3);
      ctx.globalAlpha = Math.min(1, (1 - u) * 3);
      label(ctx, String(n), STAGE_W / 2, STAGE_H / 2 - 10, { size: 190 * sc, color: K.goldLight, lw: 16 });
      ctx.globalAlpha = 1;
    } else if (this.goT < 0.9 && !ownBanner(g)) {
      const u = this.goT / 0.9;
      ctx.globalAlpha = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
      label(ctx, "BẮT ĐẦU!", STAGE_W / 2, STAGE_H / 2 - 10, { size: 96 * (0.8 + 0.25 * Math.min(1, u * 5)), color: K.cream, lw: 12 });
      ctx.globalAlpha = 1;
    }
  }
}
