/**
 * Autopilot: một "người chơi máy" điều khiển qua đúng InputState như bàn phím
 * và chuột. Dùng để chạy thử cân bằng tự động (bật bằng ?bot=1 hoặc
 * window.__rift.bot(true)); không tham gia vào bản chơi bình thường.
 */

import { emptyInput, type InputState } from "../core/input";
import { dist, distToSegment } from "../core/math";
import { insideMap } from "./map";
import type { Enemy } from "./types";
import { isSolid, type World } from "./world";

export interface BotOpts {
  /** 0..1: mức phản xạ né đòn. 1 = né gần như hoàn hảo, 0.5 = người chơi thường. */
  skill: number;
}

export class Autopilot {
  private input = emptyInput();
  private strafe = 1;
  private strafeT = 0;
  private dashCd = 0;
  private react = 0;
  opts: BotOpts = { skill: 0.7 };

  think(world: World, dt: number): InputState {
    const s = this.input;
    const p = world.player;
    s.moveX = 0;
    s.moveY = 0;
    s.attack = false;
    s.attackPressed = false;
    s.rmb = false;
    s.q = false;
    s.e = false;
    s.r = false;
    s.dash = false;
    s.potion = false;
    s.interact = false;
    s.aimOverride = true;
    if (p.dead || !world.run) return s;
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.strafeT -= dt;
    if (this.strafeT <= 0) {
      this.strafeT = 0.8 + Math.random() * 1.4;
      this.strafe = Math.random() < 0.5 ? -1 : 1;
    }
    const ranged = p.stats.weapon === "bow" || p.stats.weapon === "staff";

    // mục tiêu: ưu tiên quái hồi máu / bắn xa, rồi tới gần nhất
    let target: Enemy | null = null;
    let best = Infinity;
    let near = 0;
    for (const e of world.enemies) {
      if (e.dead || e.spawnT > 0 || e.invuln) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d < 260) near++;
      const score = d - (e.key === "fairy" ? 260 : 0) - (e.key === "spore" || e.key === "sporecaster" ? 90 : 0) - (e.key === "gold_slime" ? 200 : 0);
      if (score < best) {
        best = score;
        target = e;
      }
    }

    let mx = 0;
    let my = 0;
    if (target) {
      const d = dist(p.x, p.y, target.x, target.y);
      const dx = (target.x - p.x) / Math.max(1, d);
      const dy = (target.y - p.y) / Math.max(1, d);
      s.aimX = target.x;
      s.aimY = target.y;
      const reach = target.radius + (ranged ? 360 : p.stats.weapon === "greatsword" ? 96 : 78);
      const tooClose = ranged ? target.radius + 210 : 0;
      if (d > reach) {
        mx = dx;
        my = dy;
      } else if (d < tooClose) {
        mx = -dx + -dy * this.strafe * 0.6;
        my = -dy + dx * this.strafe * 0.6;
      } else if (ranged) {
        mx = -dy * this.strafe;
        my = dx * this.strafe;
      }
      if (d <= reach + 40) {
        s.attack = true;
        s.attackPressed = true;
        if (p.cds.rmb <= 0 && Math.random() < dt * 6) s.rmb = true;
        else if (p.cds.q <= 0 && Math.random() < dt * 5) s.q = true;
        else if (p.cds.e <= 0 && Math.random() < dt * 3 && (!ranged || d < 220)) s.e = true;
        if (p.ult >= 100 && (target.boss || target.elite || near >= 4) && Math.random() < dt * 5) s.r = true;
      }
    } else {
      // không còn quái: đi nhặt đồ
      let pk = null;
      let bd = Infinity;
      for (const k of world.pickups) {
        const d = dist(p.x, p.y, k.x, k.y);
        if (d < bd) {
          bd = d;
          pk = k;
        }
      }
      if (pk && bd > 20) {
        mx = (pk.x - p.x) / bd;
        my = (pk.y - p.y) / bd;
      } else {
        const d = dist(p.x, p.y, 0, 120);
        if (d > 160) {
          mx = -p.x / d;
          my = (120 - p.y) / d;
        }
      }
    }

    // né vùng cảnh báo và đạn
    let danger = false;
    let ex = 0;
    let ey = 0;
    let urgent = false;
    for (const z of world.zones) {
      if (z.owner !== "enemy") continue;
      const lingering = z.triggered && z.linger > 0;
      if (z.triggered && !lingering) continue;
      const left = z.triggered ? 0 : z.delay - z.t;
      const pad = 46;
      if (z.shape === "circle") {
        const d = dist(p.x, p.y, z.x, z.y);
        if (d < z.r + pad) {
          danger = true;
          const k = 1 / Math.max(1, d);
          ex += (p.x - z.x) * k || 1;
          ey += (p.y - z.y) * k;
          if (left < 0.45 && d < z.r + 8) urgent = true;
        }
      } else {
        const x2 = z.x + Math.cos(z.angle) * z.len;
        const y2 = z.y + Math.sin(z.angle) * z.len;
        const d = distToSegment(p.x, p.y, z.x, z.y, x2, y2);
        if (d < z.width / 2 + pad) {
          danger = true;
          const side = Math.sign((p.x - z.x) * -Math.sin(z.angle) + (p.y - z.y) * Math.cos(z.angle)) || 1;
          ex += -Math.sin(z.angle) * side;
          ey += Math.cos(z.angle) * side;
          if (left < 0.4 && d < z.width / 2 + 6) urgent = true;
        }
      }
    }
    for (const pr of world.projectiles) {
      if (pr.owner !== "enemy") continue;
      const sp = Math.hypot(pr.vx, pr.vy);
      if (sp < 1) continue;
      const tx = pr.x + pr.vx * 0.45;
      const ty = pr.y + pr.vy * 0.45;
      const d = distToSegment(p.x, p.y, pr.x, pr.y, tx, ty);
      if (d < pr.r + 30) {
        danger = true;
        const side = Math.sign((p.x - pr.x) * -pr.vy + (p.y - pr.y) * pr.vx) || 1;
        ex += (-pr.vy / sp) * side;
        ey += (pr.vx / sp) * side;
        if (dist(p.x, p.y, pr.x, pr.y) < sp * 0.22) urgent = true;
      }
    }
    if (danger) {
      this.react += dt;
      // phản xạ: skill thấp thì chậm né hơn
      if (this.react > (1 - this.opts.skill) * 0.45) {
        const l = Math.hypot(ex, ey) || 1;
        mx = ex / l;
        my = ey / l;
        // cận chiến gần như đứng yên khi đang vung đòn: muốn né thì phải ngừng đánh
        if (!ranged) {
          s.attack = false;
          s.attackPressed = false;
          s.rmb = false;
          s.q = false;
          s.e = false;
        }
        // hướng né đâm thẳng vào thân quái lớn (vật cản) thì vòng sang bên như người chơi thật
        for (const e of world.enemies) {
          if (e.dead || e.z > 60 || !isSolid(e)) continue;
          const d = dist(p.x, p.y, e.x, e.y);
          if (d > e.radius + 90 || d < 1) continue;
          const nx = (e.x - p.x) / d;
          const ny = (e.y - p.y) / d;
          if (mx * nx + my * ny < 0.25) continue;
          mx = -ny * this.strafe;
          my = nx * this.strafe;
          break;
        }
        if (!insideMap(world.map, p.x + mx * 140, p.y + my * 140, 30)) {
          mx = -p.x;
          my = -p.y;
          const l2 = Math.hypot(mx, my) || 1;
          mx /= l2;
          my /= l2;
        }
        if (urgent && this.dashCd <= 0 && p.dashCharges > 0 && Math.random() < this.opts.skill) {
          s.dash = true;
          this.dashCd = 0.5;
        }
      }
    } else {
      this.react = 0;
    }

    s.moveX = mx;
    s.moveY = my;
    if (p.hp < p.stats.maxHp * 0.42 && world.run.potions > 0) s.potion = true;
    return s;
  }
}
