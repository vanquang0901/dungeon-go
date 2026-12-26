/**
 * Renderer (GDD mục 4 & 8): camera Isometric cố định, mọi thứ là sprite 2D,
 * sắp xếp chiều sâu theo toạ độ y trên mặt đất, vật cao tự mờ khi che nhân vật.
 * Thứ tự lớp: nền → decal mặt đất (vùng cảnh báo, bóng) → thực thể đã sort →
 * hiệu ứng trên cao → chữ nổi → hậu kỳ màn hình.
 */

import { clamp, damp, dist, ISO_Y, TAU } from "../core/math";
import { RARITY_INFO } from "../data/equipment";
import { ELITE_AFFIX } from "../data/monsters";
import { clampToMap, type GameMap, type Prop } from "../game/map";
import type { Enemy, Pickup, Projectile, Zone } from "../game/types";
import type { World } from "../game/world";
import { type Appearance, drawChibi, type Outfit } from "./chibi";
import { poseFor } from "./chibiAnim";
import { alpha, type Ctx, drawGlow, ellipsePath, inkText, makeCanvas, OUTLINE, roundRectPath, sparkle, starPath } from "./draw";
import { bakeGround, drawAltarFx, drawPondFx, drawProp, drawPropFx, getPropSprite, type Ground, GROUND_CLEAR, propRing, propShadow } from "./env";
import { NPCS } from "./npcs";
import { drawPet } from "./pets";
import { drawMonster, drawStunStars } from "./monsters";

interface DrawItem {
  y: number;
  kind: number;
  ref: unknown;
  n: number;
}

const K_PROP = 0;
const K_ENEMY = 1;
const K_PLAYER = 2;
const K_PICKUP = 3;
const K_PROJ = 4;
const K_BLADE = 5;
const K_FAIRY = 6;
const K_PET = 7;

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const WARN: Partial<Record<Zone["style"], string>> = {
  moon: "#b06cff", beam: "#b06cff", lightning: "#b06cff", poison: "#a35cf0", bramble: "#a35cf0", heal: "#5fd67a",
  light: "#ffd75e", meteor: "#ff9a4a", arrows: "#9fd0ff", rift: "#b48cff", fire: "#ff9a4a",
};

export class Renderer {
  private ground: Ground | null = null;
  private groundFor: GameMap | null = null;
  private items: DrawItem[] = [];
  private count = 0;
  private vignette: HTMLCanvasElement | null = null;
  view = { w: 1, h: 1, dpr: 1, zoom: 1, ox: 0, oy: 0 };
  look: Appearance = { gender: "male", skin: "#fcd9b8", hair: "#8a5a3c", eyes: "#2fa7b5" };
  outfit: Outfit = {};
  font = "sans-serif";
  /** Ẩn nhãn tương tác (màn hình tiêu đề). */
  showLabels = true;
  private flames: { x: number; y: number; i: number }[] = [];
  /** Độ mờ của quái to đang che nhân vật. */
  private occl = new WeakMap<Enemy, number>();

  screenToWorld(mx: number, my: number) {
    const v = this.view;
    return { x: (mx - v.ox) / v.zoom, y: ((my - v.oy) / v.zoom + 20) / ISO_Y };
  }

  worldToScreen(x: number, y: number, z = 0) {
    const v = this.view;
    return { x: x * v.zoom + v.ox, y: (y * ISO_Y - z) * v.zoom + v.oy };
  }

  private push(y: number, kind: number, ref: unknown, n = 0) {
    let it = this.items[this.count];
    if (!it) {
      it = { y: 0, kind: 0, ref: null, n: 0 };
      this.items[this.count] = it;
    }
    it.y = y;
    it.kind = kind;
    it.ref = ref;
    it.n = n;
    this.count++;
  }

  render(ctx: Ctx, world: World, w: number, h: number, dpr: number, time: number) {
    const map = world.map;
    if (this.groundFor !== map) {
      this.ground = bakeGround(map);
      this.groundFor = map;
    }
    const cam = world.cam;
    const base = clamp(Math.min(w / 1240, h / 720), 0.5, 1.9);
    const zoom = base * (1 + cam.punch) * cam.zoom;
    const camPos = { x: cam.x, y: cam.y };
    clampToMap(map, camPos, map.kind === "hub" ? 120 : 220);
    const ox = w / 2 - camPos.x * zoom + world.fx.shakeX;
    const oy = h * 0.5 - camPos.y * ISO_Y * zoom + world.fx.shakeY;
    this.view = { w, h, dpr, zoom, ox, oy };
    const L = -ox / zoom;
    const T = -oy / zoom;
    const R = L + w / zoom;
    const B = T + h / zoom;
    const vis = (x: number, y: number, pad: number) => x > L - pad && x < R + pad && y > T - pad && y < B + pad;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = GROUND_CLEAR;
    ctx.fillRect(0, 0, w, h);
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * ox, dpr * oy);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    /* ------------------------------- nền ------------------------------- */
    const g = this.ground as Ground;
    ctx.drawImage(g.c, -g.hx, -g.hy, g.hx * 2, g.hy * 2);
    drawPondFx(ctx, map, time);
    drawAltarFx(ctx, map, time, world.phase === "fight" ? 0.6 : 0.1);

    /* ------------------------- decal mặt đất -------------------------- */
    const p = world.player;
    for (const z of world.zones) if (vis(z.x, z.y * ISO_Y, 900)) this.zoneGround(ctx, z, time);
    for (const mk of world.markers) this.marker(ctx, mk.x, mk.y, mk.t / mk.dur, mk.big, time);

    // bóng đổ
    this.count = 0;
    for (const pr of map.props) {
      const sy = pr.y * ISO_Y;
      if (!vis(pr.x, sy, 260)) continue;
      const sh = propShadow(pr);
      if (sh) {
        ctx.fillStyle = "rgba(40,24,46,0.2)";
        ellipsePath(ctx, pr.x, sy, sh * pr.scale, sh * pr.scale * 0.38);
        ctx.fill();
      }
      this.push(pr.y, K_PROP, pr);
    }
    for (const e of world.enemies) {
      const sy = e.y * ISO_Y;
      if (!vis(e.x, sy, 300)) continue;
      const k = e.dead ? 1 - clamp(e.deathT / 0.5, 0, 1) : e.spawnT > 0 ? 0.5 : 1;
      const shrink = 1 - clamp(e.z / 700, 0, 0.55);
      if (e.elite && !e.dead) this.eliteAura(ctx, e, time);
      ctx.fillStyle = `rgba(40,24,46,${0.26 * k})`;
      ellipsePath(ctx, e.x, sy, e.radius * 0.95 * shrink, e.radius * 0.4 * shrink);
      ctx.fill();
      this.push(e.y + (e.boss ? 10 : 0), K_ENEMY, e);
    }
    for (const k of world.pickups) {
      if (!vis(k.x, k.y * ISO_Y, 60)) continue;
      ctx.fillStyle = "rgba(40,24,46,0.2)";
      ellipsePath(ctx, k.x, k.y * ISO_Y, 8, 3.4);
      ctx.fill();
      this.push(k.y, K_PICKUP, k);
    }
    for (const pr of world.projectiles) {
      if (!vis(pr.x, pr.y * ISO_Y, 80)) continue;
      if (pr.owner === "enemy") {
        ctx.fillStyle = "rgba(255,60,80,0.3)";
        ellipsePath(ctx, pr.x, pr.y * ISO_Y, pr.r * 1.25, pr.r * 0.55);
        ctx.fill();
      } else {
        ctx.fillStyle = "rgba(40,24,46,0.16)";
        ellipsePath(ctx, pr.x, pr.y * ISO_Y, pr.r * 0.8, pr.r * 0.34);
        ctx.fill();
      }
      this.push(pr.y, K_PROJ, pr);
    }
    this.push(p.y, K_PLAYER, p);
    const mods = world.run?.mods;
    if (mods?.spiritBlades && !p.dead) {
      const n = mods.spiritBlades;
      const Rr = 92 * p.stats.area;
      for (let i = 0; i < n; i++) {
        const a = world.bladeAngle + (i / n) * TAU;
        this.push(p.y + Math.sin(a) * Rr, K_BLADE, null, i);
      }
    }
    if (mods?.fairy && !p.dead) this.push(world.fairy.y, K_FAIRY, null);
    const pet = world.pet;
    if (pet.id) {
      ctx.fillStyle = "rgba(40,24,46,0.2)";
      ellipsePath(ctx, pet.x, pet.y * ISO_Y, 20, 8);
      ctx.fill();
      this.push(pet.y, K_PET, null);
    }
    if (mods?.thornAura && !p.dead && world.phase === "fight") {
      ctx.save();
      ctx.translate(p.x, p.y * ISO_Y);
      ctx.scale(1, ISO_Y);
      ctx.rotate(time * 0.8);
      ctx.strokeStyle = "rgba(110,190,100,0.55)";
      ctx.lineWidth = 5;
      ctx.setLineDash([16, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, 105 * p.stats.area, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    this.hubGround(ctx, world, time);
    this.aimMark(ctx, world);
    world.fx.drawRings(ctx);
    world.fx.drawParticles(ctx, true);

    /* ---------------------- thực thể sắp theo chiều sâu ----------------- */
    this.ghosts(ctx, world);
    const items = this.items;
    const n = this.count;
    // insertion sort: danh sách gần như đã có thứ tự giữa các frame
    for (let i = 1; i < n; i++) {
      const it = items[i];
      let j = i - 1;
      while (j >= 0 && items[j].y > it.y) {
        items[j + 1] = items[j];
        j--;
      }
      items[j + 1] = it;
    }
    const dtA = 1 / 60;
    for (let i = 0; i < n; i++) {
      const it = items[i];
      switch (it.kind) {
        case K_PROP: {
          const pr = it.ref as Prop;
          if (pr.kind === "npc") {
            this.npc(ctx, pr, world, time);
            break;
          }
          // vật cao che nhân vật → mờ đi
          let target = 1;
          if (pr.tall && pr.y > p.y) {
            const sp = getPropSprite(pr.kind, pr.variant, pr.shade);
            const halfW = sp.w * pr.scale * 0.42;
            const top = pr.y * ISO_Y - sp.oy * pr.scale;
            const py = p.y * ISO_Y - 34;
            if (Math.abs(pr.x - p.x) < halfW && py > top && py < pr.y * ISO_Y) target = 0.36;
          }
          pr.alpha = damp(pr.alpha, target, 10, dtA);
          drawProp(ctx, pr, pr.x, pr.y * ISO_Y, time);
          drawPropFx(ctx, pr, pr.x, pr.y * ISO_Y, time);
          break;
        }
        case K_ENEMY:
          this.enemy(ctx, it.ref as Enemy, world, time);
          break;
        case K_PLAYER:
          this.player(ctx, world, time);
          break;
        case K_PICKUP:
          this.pickup(ctx, it.ref as Pickup, time);
          break;
        case K_PROJ:
          this.projectile(ctx, it.ref as Projectile, time);
          break;
        case K_BLADE:
          this.blade(ctx, world, it.n);
          break;
        case K_PET: {
          const q = world.pet;
          if (q.id) {
            drawPet(ctx, q.id, q.x, q.y * ISO_Y, {
              scale: 1.1, anim: q.moving ? "run" : q.cheer > 0 ? "win" : "idle", time, flip: q.flip ? -1 : 1, evolved: q.evolved, shadow: false,
            });
          }
          break;
        }
        default:
          this.fairy(ctx, world, time);
      }
    }

    /* --------------------------- lớp trên cao -------------------------- */
    for (const z of world.zones) if (vis(z.x, z.y * ISO_Y, 900)) this.zoneOver(ctx, z, time);
    world.fx.drawParticles(ctx, false);
    world.fx.drawSlashes(ctx);
    world.fx.drawBolts(ctx);
    for (const e of world.enemies) this.enemyOverlay(ctx, e, time);
    this.hubLabels(ctx, world, time);
    world.fx.drawTexts(ctx, this.font);

    /* ------------------------------ hậu kỳ ----------------------------- */
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.post(ctx, world, w, h, time);
  }

  /* ============================== vùng / zone ============================== */

  private zoneGround(ctx: Ctx, z: Zone, time: number) {
    const enemy = z.owner === "enemy";
    const col = WARN[z.style] ?? (enemy ? "#ff4d5e" : "#ffe58a");
    ctx.save();
    ctx.translate(z.x, z.y * ISO_Y);
    ctx.scale(1, ISO_Y);
    if (!z.triggered) {
      const u = clamp(z.t / Math.max(0.001, z.delay), 0, 1);
      const pulse = 0.75 + Math.sin(time * 18) * 0.25 * u;
      if (z.shape === "line") {
        ctx.rotate(z.angle);
        const hw = z.width / 2;
        ctx.fillStyle = alpha(col, 0.16);
        ctx.fillRect(0, -hw, z.len, z.width);
        ctx.fillStyle = alpha(col, 0.3 * pulse);
        ctx.fillRect(0, -hw, z.len * u, z.width);
        ctx.strokeStyle = alpha(col, 0.9);
        ctx.lineWidth = 3.5;
        ctx.strokeRect(0, -hw, z.len, z.width);
        // mũi tên chỉ hướng
        ctx.fillStyle = alpha("#ffffff", 0.5);
        for (let i = 0; i < 4; i++) {
          const x = ((time * 260 + i * (z.len / 4)) % z.len);
          ctx.beginPath();
          ctx.moveTo(x, -hw * 0.5);
          ctx.lineTo(x + hw * 0.7, 0);
          ctx.lineTo(x, hw * 0.5);
          ctx.lineTo(x + hw * 0.25, 0);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        if (z.style === "shadow") {
          ctx.fillStyle = `rgba(30,18,40,${0.2 + u * 0.36})`;
          ctx.beginPath();
          ctx.arc(0, 0, z.r * (0.45 + u * 0.5), 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = alpha(col, enemy ? 0.15 : 0.1);
        ctx.beginPath();
        ctx.arc(0, 0, z.r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = alpha(col, (enemy ? 0.3 : 0.2) * pulse);
        ctx.beginPath();
        ctx.arc(0, 0, z.r * u, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = alpha(col, 0.92);
        ctx.lineWidth = enemy ? 4.5 : 3.5;
        if (enemy) {
          ctx.setLineDash([18, 12]);
          ctx.lineDashOffset = -time * 70;
        }
        ctx.beginPath();
        ctx.arc(0, 0, z.r, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
      return;
    }
    // sau khi kích hoạt: vùng tồn tại gây hiệu ứng theo thời gian
    const life = z.linger > 0 ? clamp((z.linger - z.t) / 0.4, 0, 1) * clamp(z.t / 0.2, 0, 1) : 0;
    if (life <= 0) {
      ctx.restore();
      return;
    }
    switch (z.style) {
      case "fire": {
        const grad = ctx.createRadialGradient(0, 0, z.r * 0.1, 0, 0, z.r);
        grad.addColorStop(0, `rgba(255,214,120,${0.5 * life})`);
        grad.addColorStop(0.72, `rgba(255,120,50,${0.36 * life})`);
        grad.addColorStop(1, "rgba(255,90,40,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, z.r, 0, TAU);
        ctx.fill();
        // viền than hồng chạy vòng quanh
        ctx.strokeStyle = `rgba(255,170,80,${0.6 * life})`;
        ctx.lineWidth = 5;
        ctx.setLineDash([20, 14]);
        ctx.lineDashOffset = -time * 46;
        ctx.beginPath();
        ctx.arc(0, 0, z.r * 0.95, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        // lưỡi lửa hai lớp, sắp theo chiều sâu để lửa gần che lửa xa
        const n = clamp(Math.round(z.r / 12), 10, 26);
        const fl = this.flames;
        fl.length = 0;
        for (let i = 0; i < n; i++) {
          const a = hash(z.id + i) * TAU;
          const rr = Math.sqrt(hash(z.id * 3 + i)) * z.r * 0.9;
          fl.push({ x: z.x + Math.cos(a) * rr, y: (z.y + Math.sin(a) * rr) * ISO_Y, i });
        }
        fl.sort((p, q) => p.y - q.y);
        for (const f of fl) {
          const i = f.i;
          const flick = 0.72 + Math.sin(time * 9 + i * 2.1) * 0.2 + Math.sin(time * 15.3 + i) * 0.08;
          const hgt = (26 + hash(i + 7) * 30) * flick * life;
          const wd = 9 + hash(i + 3) * 6;
          const sway = Math.sin(time * 6.5 + i * 1.7) * 4;
          for (let layer = 0; layer < 2; layer++) {
            const k = layer === 0 ? 1 : 0.55;
            const h2 = hgt * k;
            const w2 = wd * k;
            ctx.beginPath();
            ctx.moveTo(f.x - w2, f.y);
            ctx.bezierCurveTo(f.x - w2 * 1.25, f.y - h2 * 0.45, f.x - w2 * 0.2 + sway * 0.4, f.y - h2 * 0.62, f.x + sway * k, f.y - h2);
            ctx.bezierCurveTo(f.x + w2 * 0.5 + sway * 0.3, f.y - h2 * 0.6, f.x + w2 * 1.25, f.y - h2 * 0.4, f.x + w2, f.y);
            ctx.closePath();
            ctx.fillStyle = layer === 0 ? (i % 2 ? "#ff7a3a" : "#ff9548") : "#ffe27a";
            ctx.fill();
            if (layer === 0) {
              ctx.strokeStyle = "rgba(170,58,36,0.75)";
              ctx.lineWidth = 2;
              ctx.stroke();
            }
          }
        }
        return;
      }
      case "poison":
      case "slime": {
        ctx.fillStyle = `rgba(150,110,230,${0.3 * life})`;
        ctx.beginPath();
        ctx.arc(0, 0, z.r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(166,224,108,${0.34 * life})`;
        ctx.beginPath();
        ctx.arc(0, 0, z.r * 0.72, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = `rgba(110,70,180,${0.7 * life})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, z.r, 0, TAU);
        ctx.stroke();
        for (let i = 0; i < 6; i++) {
          const ph = (time * 0.9 + hash(z.id + i)) % 1;
          const a = hash(z.id * 5 + i) * TAU;
          const rr = hash(z.id * 7 + i) * z.r * 0.8;
          ctx.strokeStyle = `rgba(230,255,200,${(1 - ph) * life})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, 4 + ph * 10, 0, TAU);
          ctx.stroke();
        }
        break;
      }
      case "arrows": {
        ctx.fillStyle = `rgba(159,208,255,${0.18 * life})`;
        ctx.beginPath();
        ctx.arc(0, 0, z.r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = `rgba(200,230,255,${0.75 * life})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 10]);
        ctx.lineDashOffset = time * 40;
        ctx.beginPath();
        ctx.arc(0, 0, z.r, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        break;
      }
      case "rift": {
        const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, z.r);
        grad.addColorStop(0, `rgba(20,8,40,${0.95 * life})`);
        grad.addColorStop(0.45, `rgba(70,36,140,${0.75 * life})`);
        grad.addColorStop(1, "rgba(150,110,255,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, z.r, 0, TAU);
        ctx.fill();
        ctx.lineWidth = 5;
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          for (let t = 0; t <= 1.001; t += 0.06) {
            const a = -time * 3.2 + (i / 5) * TAU + t * 4.2;
            const rr = z.r * (0.08 + t * 0.9);
            const x = Math.cos(a) * rr;
            const y = Math.sin(a) * rr;
            if (t === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = i % 2 ? `rgba(200,170,255,${0.75 * life})` : `rgba(126,224,255,${0.6 * life})`;
          ctx.stroke();
        }
        ctx.strokeStyle = `rgba(230,210,255,${0.85 * life})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, z.r * (0.92 + Math.sin(time * 10) * 0.03), 0, TAU);
        ctx.stroke();
        break;
      }
      case "bramble": {
        ctx.fillStyle = `rgba(70,50,110,${0.42 * life})`;
        ctx.beginPath();
        ctx.arc(0, 0, z.r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = `rgba(95,150,70,${0.9 * life})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const a = (i / 40) * TAU;
          const rr = z.r * (0.7 + Math.sin(a * 5 + z.id) * 0.18);
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.stroke();
        ctx.restore();
        for (let i = 0; i < 11; i++) {
          const a = (i / 11) * TAU + z.id;
          const rr = z.r * (0.35 + hash(z.id + i) * 0.55);
          const tx = z.x + Math.cos(a) * rr;
          const ty = (z.y + Math.sin(a) * rr) * ISO_Y;
          const hh = (18 + hash(i + z.id) * 14) * life;
          ctx.beginPath();
          ctx.moveTo(tx - 6, ty);
          ctx.lineTo(tx + (hash(i) - 0.5) * 8, ty - hh);
          ctx.lineTo(tx + 6, ty);
          ctx.closePath();
          ctx.fillStyle = i % 2 ? "#6a4c93" : "#5f9646";
          ctx.fill();
          ctx.strokeStyle = OUTLINE;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        return;
      }
      default:
    }
    ctx.restore();
  }

  private zoneOver(ctx: Ctx, z: Zone, time: number) {
    const sx = z.x;
    const sy = z.y * ISO_Y;
    if (!z.triggered) {
      const u = clamp(z.t / Math.max(0.001, z.delay), 0, 1);
      if (z.style === "light") {
        // thánh kiếm khổng lồ giáng xuống
        const hgt = (1 - u * u) * 760;
        ctx.save();
        ctx.translate(sx, sy - hgt);
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, 0, -70, 190, "#ffe58a", 0.6);
        ctx.globalCompositeOperation = "source-over";
        const s = z.r / 150;
        ctx.scale(s, s);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-24, -46);
        ctx.lineTo(-24, -210);
        ctx.lineTo(24, -210);
        ctx.lineTo(24, -46);
        ctx.closePath();
        ctx.fillStyle = "#fffbe6";
        ctx.fill();
        ctx.strokeStyle = "#f2c14e";
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.fillStyle = "#ffe58a";
        ctx.fillRect(-5, -205, 10, 170);
        ctx.beginPath();
        roundRectPath(ctx, -56, -230, 112, 22, 10);
        ctx.fillStyle = "#f2c14e";
        ctx.fill();
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        roundRectPath(ctx, -10, -290, 20, 62, 8);
        ctx.fillStyle = "#c98a4a";
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = `rgba(255,240,170,${0.16 + u * 0.2})`;
        ctx.fillRect(sx - z.r * 0.3, sy - 900, z.r * 0.6, 900);
        ctx.restore();
      } else if (z.style === "meteor" || z.style === "seed") {
        const seed = z.style === "seed";
        const hgt = (1 - u) * (seed ? 520 : 700);
        const mx = sx - (seed ? 0 : (1 - u) * 240);
        const my = sy - hgt;
        const rr = seed ? 15 : 30;
        if (!seed) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          drawGlow(ctx, mx, my, 110, "#ff8a3c", 0.75);
          for (let i = 1; i <= 6; i++) drawGlow(ctx, mx - i * 16, my - i * 46, 46 - i * 5, "#ffb060", 0.5 - i * 0.07);
          ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(mx, my, rr, 0, TAU);
        ctx.fillStyle = seed ? "#8f6444" : "#ffb04a";
        ctx.fill();
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(mx - rr * 0.25, my - rr * 0.25, rr * 0.45, 0, TAU);
        ctx.fillStyle = seed ? "#c6e86f" : "#fff0b0";
        ctx.fill();
      }
      return;
    }
    if (z.linger <= 0) return;
    if (z.style === "arrows") {
      ctx.save();
      ctx.lineWidth = 3;
      for (let i = 0; i < 14; i++) {
        const ph = (time * 2.6 + hash(z.id + i * 3)) % 1;
        const cyc = Math.floor(time * 2.6 + hash(z.id + i * 3));
        const a = hash(z.id + i + cyc * 13) * TAU;
        const rr = Math.sqrt(hash(z.id * 2 + i + cyc * 7)) * z.r * 0.92;
        const x = z.x + Math.cos(a) * rr;
        const y = (z.y + Math.sin(a) * rr) * ISO_Y;
        const hgt = (1 - ph) * 360;
        if (ph < 0.86) {
          ctx.strokeStyle = "rgba(255,246,214,0.95)";
          ctx.beginPath();
          ctx.moveTo(x + 6, y - hgt - 30);
          ctx.lineTo(x, y - hgt);
          ctx.stroke();
          ctx.strokeStyle = "rgba(159,208,255,0.4)";
          ctx.beginPath();
          ctx.moveTo(x + 14, y - hgt - 70);
          ctx.lineTo(x + 6, y - hgt - 30);
          ctx.stroke();
        } else {
          const k = (ph - 0.86) / 0.14;
          ctx.strokeStyle = `rgba(255,255,255,${1 - k})`;
          ctx.beginPath();
          ctx.ellipse(x, y, 5 + k * 12, (5 + k * 12) * ISO_Y, 0, 0, TAU);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else if (z.style === "rift") {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, sx, sy, z.r * 1.2, "#8a5cff", 0.45, 0.6);
      for (let i = 0; i < 10; i++) {
        const ph = (time * 0.9 + hash(z.id + i)) % 1;
        const a = hash(z.id * 3 + i) * TAU + time * 2;
        const rr = z.r * 1.15 * (1 - ph);
        sparkle(ctx, z.x + Math.cos(a) * rr, (z.y + Math.sin(a) * rr) * ISO_Y - ph * 30, 3 + (1 - ph) * 4, "#e9d8ff", time * 3 + i);
      }
      ctx.restore();
    } else if (z.style === "fire") {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, sx, sy, z.r * 1.1, "#ff8a3c", 0.22, 0.55);
      ctx.restore();
    }
  }

  private marker(ctx: Ctx, x: number, y: number, u: number, big: boolean, time: number) {
    const r = big ? 46 : 26;
    const sy = y * ISO_Y;
    ctx.save();
    ctx.translate(x, sy);
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, 0, 0, r * 2.4, "#a77bff", 0.3 + u * 0.4, 0.5);
    ctx.fillStyle = `rgba(200,170,255,${0.1 + u * 0.22})`;
    ctx.fillRect(-r * 0.5 * u, -160 * u, r * u, 160 * u);
    ctx.globalCompositeOperation = "source-over";
    ctx.scale(1, ISO_Y);
    ctx.rotate(time * 4);
    ctx.strokeStyle = `rgba(230,214,255,${0.5 + u * 0.5})`;
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.25 - u * 0.25), 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = `rgba(60,30,110,${0.5 * u})`;
    ctx.beginPath();
    ctx.arc(0, 0, r * u, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  private eliteAura(ctx: Ctx, e: Enemy, time: number) {
    const col = e.affix ? ELITE_AFFIX[e.affix].color : e.boss ? "#ff7ab8" : "#f2c14e";
    ctx.save();
    ctx.translate(e.x, e.y * ISO_Y);
    ctx.scale(1, ISO_Y);
    ctx.rotate(time * 1.6);
    ctx.strokeStyle = alpha(col, 0.75);
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 9]);
    ctx.beginPath();
    ctx.arc(0, 0, e.radius * 1.45, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = alpha(col, 0.12);
    ctx.fill();
    ctx.restore();
  }

  private aimMark(ctx: Ctx, world: World) {
    const p = world.player;
    if (p.dead || p.victory || !world.canAct) return;
    ctx.save();
    ctx.translate(p.x, p.y * ISO_Y);
    ctx.scale(1, ISO_Y);
    ctx.rotate(p.aim);
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.moveTo(46, 0);
    ctx.lineTo(32, -9);
    ctx.lineTo(36, 0);
    ctx.lineTo(32, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ============================== thực thể ============================== */

  private enemy(ctx: Ctx, e: Enemy, world: World, time: number) {
    const sx = e.x;
    const sy = e.y * ISO_Y - e.z;
    const hgt = e.def.height * e.scale;
    // quái to đứng trước che mất nhân vật → mờ đi để vẫn thấy mình
    let a = 1;
    if (hgt > 84 && !e.dead) {
      const p = world.player;
      let target = 1;
      if (e.y > p.y + 4) {
        const py = p.y * ISO_Y - 34;
        if (Math.abs(e.x - p.x) < e.radius * 1.3 + 16 && py > sy - hgt - 14) target = 0.4;
      }
      a = damp(this.occl.get(e) ?? 1, target, 12, 1 / 60);
      this.occl.set(e, a);
    }
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(e.facing, 1);
    ctx.globalAlpha = a;
    drawMonster(ctx, e, time);
    ctx.restore();
    if (e.dead) return;
    if (e.status.frozen > 0) {
      // khối băng trùm lên
      const w = e.radius * 1.25;
      ctx.beginPath();
      ctx.moveTo(sx - w, sy + 4);
      ctx.lineTo(sx - w * 1.05, sy - hgt * 0.55);
      ctx.lineTo(sx - w * 0.5, sy - hgt * 1.08);
      ctx.lineTo(sx + w * 0.55, sy - hgt * 1.12);
      ctx.lineTo(sx + w * 1.05, sy - hgt * 0.5);
      ctx.lineTo(sx + w, sy + 4);
      ctx.closePath();
      ctx.fillStyle = "rgba(170,236,250,0.42)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sx - w * 0.6, sy - hgt * 0.8);
      ctx.lineTo(sx - w * 0.3, sy - hgt * 0.3);
      ctx.stroke();
    } else if (e.status.stun > 0) {
      drawStunStars(ctx, sx, sy - hgt - 8, time, Math.max(14, e.radius * 0.7));
    }
    if (e.shield > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = "rgba(242,193,78,0.8)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(sx, sy - hgt * 0.5, e.radius * 1.25, hgt * 0.68, 0, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = "rgba(242,193,78,0.1)";
      ctx.fill();
      ctx.restore();
    }
    void world;
  }

  private enemyOverlay(ctx: Ctx, e: Enemy, time: number) {
    if (e.dead || e.boss || e.key === "dummy" || e.spawnT > 0) return;
    const hurt = e.hp < e.maxHp || e.shield < e.maxShield;
    if (!hurt && !e.elite) return;
    const w = e.elite ? 58 : 38;
    const hgt = e.def.height * e.scale;
    const x = e.x - w / 2;
    const y = e.y * ISO_Y - e.z - hgt - (e.key === "wisp" || e.key === "fairy" ? 44 : 16);
    ctx.beginPath();
    roundRectPath(ctx, x - 2, y - 2, w + 4, 9, 4.5);
    ctx.fillStyle = OUTLINE;
    ctx.fill();
    ctx.beginPath();
    roundRectPath(ctx, x, y, w, 5, 2.5);
    ctx.fillStyle = "#5a3a40";
    ctx.fill();
    const k = clamp(e.hp / e.maxHp, 0, 1);
    if (k > 0) {
      ctx.beginPath();
      roundRectPath(ctx, x, y, Math.max(3, w * k), 5, 2.5);
      ctx.fillStyle = e.elite ? "#f2c14e" : "#ff6b6b";
      ctx.fill();
    }
    if (e.maxShield > 0 && e.shield > 0) {
      ctx.beginPath();
      roundRectPath(ctx, x, y - 5, w * clamp(e.shield / e.maxShield, 0, 1), 3.4, 1.7);
      ctx.fillStyle = "#ffe9a8";
      ctx.fill();
    }
    // trạng thái
    let ix = x + w + 7;
    const pip = (col: string) => {
      ctx.beginPath();
      ctx.arc(ix, y + 2.5, 4, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ix += 10;
    };
    if (e.status.burn > 0) pip("#ff8a4a");
    if (e.status.poisonStacks > 0) pip("#a6e06c");
    if (e.status.chill > 0 || e.status.frozen > 0) pip("#9fe3f0");
    if (e.affix) {
      ctx.font = `800 11px ${this.font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      inkText(ctx, ELITE_AFFIX[e.affix].name, e.x, y - 8, ELITE_AFFIX[e.affix].color, 3);
    }
    void time;
  }

  private player(ctx: Ctx, world: World, time: number) {
    const p = world.player;
    const sx = p.x;
    const sy = p.y * ISO_Y - p.z;
    const [anim, u] = p.animState();
    const wk = this.outfit.weapon?.kind ?? null;
    const pose = poseFor(anim, u, world.time, wk, !!this.outfit.offhand);
    const blink = p.invuln > 0 && p.dashT <= 0 && !p.action && Math.sin(time * 40) > 0;
    drawChibi(ctx, {
      x: sx, y: sy, scale: 1, angle: p.spriteAngle, pose, look: this.look, outfit: this.outfit, time: world.time,
      flash: clamp(p.hitFlash, 0, 1) * 0.8, alpha: blink ? 0.55 : 1,
    });
    if (p.shield > 0) {
      ctx.save();
      const pul = 1 + Math.sin(time * 6) * 0.03;
      ctx.beginPath();
      ctx.ellipse(sx, sy - 36, 33 * pul, 44 * pul, 0, 0, TAU);
      ctx.fillStyle = "rgba(255,233,168,0.16)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,240,190,0.9)";
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(sx - 12, sy - 56, 9, 5, -0.6, 0, TAU);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fill();
      ctx.restore();
    }
    if (p.empowered > 0) {
      for (let i = 0; i < p.empowered; i++) {
        const a = time * 3 + (i / 3) * TAU;
        sparkle(ctx, sx + Math.cos(a) * 26, sy - 40 + Math.sin(a) * 9, 5, "#e9d8ff", time * 2);
      }
    }
    if (p.surge > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, sx, sy - 30, 50 + p.surge * 5, "#ffb26b", 0.12 * p.surge);
      ctx.restore();
    }
  }

  /** Người trông coi trạm: đứng thở, quay mặt theo người chơi và chào khi lại gần. */
  private npc(ctx: Ctx, pr: Prop, world: World, time: number) {
    const def = NPCS[pr.npc ?? ""];
    if (!def) return;
    const p = world.player;
    const d = Math.hypot(p.x - pr.x, p.y - pr.y);
    const near = d < 250;
    // xa thì nhìn về phía camera, gần thì nhìn theo người chơi
    const want = near ? Math.atan2(p.y - pr.y, p.x - pr.x) : Math.PI / 2;
    const cur = pr.variant / 1000;
    let diff = want - cur;
    while (diff > Math.PI) diff -= TAU;
    while (diff < -Math.PI) diff += TAU;
    const ang = cur + diff * 0.12;
    pr.variant = ang * 1000;
    const t = time + pr.x * 0.013;
    const wk = def.outfit.weapon?.kind ?? null;
    drawChibi(ctx, {
      x: pr.x, y: pr.y * ISO_Y, scale: 0.96, angle: ang, pose: poseFor("idle", (t % 1.2) / 1.2, t, wk, false),
      look: def.look, outfit: def.outfit, time: t,
    });
    if (near && this.showLabels) {
      const k = clamp((250 - d) / 60, 0, 1);
      ctx.globalAlpha = k;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 12px ${this.font}`;
      inkText(ctx, def.name, pr.x, pr.y * ISO_Y - 100, "#fff3c4", 4);
      if (d < 170) {
        ctx.font = `700 12px ${this.font}`;
        const tw = ctx.measureText(def.hello).width + 18;
        const by = pr.y * ISO_Y - 122 + Math.sin(time * 2.4 + pr.x) * 1.5;
        ctx.beginPath();
        roundRectPath(ctx, pr.x - tw / 2, by - 11, tw, 22, 11);
        ctx.fillStyle = "#fffaf0";
        ctx.fill();
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = OUTLINE;
        ctx.fillText(def.hello, pr.x, by + 1);
      }
      ctx.globalAlpha = 1;
    }
  }

  private ghosts(ctx: Ctx, world: World) {
    const gs = world.fx.ghosts;
    if (!gs.length) return;
    const wk = this.outfit.weapon?.kind ?? null;
    const pose = poseFor("dash", 0.5, world.time, wk, !!this.outfit.offhand);
    for (const gh of gs) {
      const k = 1 - gh.t / gh.dur;
      drawChibi(ctx, {
        x: gh.x, y: gh.y * ISO_Y, scale: 1, angle: gh.angle, pose, look: this.look, outfit: this.outfit, time: world.time,
        alpha: 0.4 * k, tint: gh.color, tintAmount: 0.85, shadow: false,
      });
    }
  }

  private blade(ctx: Ctx, world: World, i: number) {
    const p = world.player;
    const n = world.run?.mods.spiritBlades ?? 1;
    const a = world.bladeAngle + (i / n) * TAU;
    const R = 92 * p.stats.area;
    const x = p.x + Math.cos(a) * R;
    const y = (p.y + Math.sin(a) * R) * ISO_Y - 30;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, 0, 0, 30, "#7ee0ff", 0.55);
    ctx.globalCompositeOperation = "source-over";
    ctx.rotate(Math.atan2(Math.cos(a) * ISO_Y, -Math.sin(a)));
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(4, -6);
    ctx.lineTo(-12, -4);
    ctx.lineTo(-12, 4);
    ctx.lineTo(4, 6);
    ctx.closePath();
    ctx.fillStyle = "#e6fbff";
    ctx.fill();
    ctx.strokeStyle = "#3b9fc0";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = "#7ee0ff";
    ctx.fillRect(-18, -2.5, 8, 5);
    ctx.restore();
  }

  private fairy(ctx: Ctx, world: World, time: number) {
    const f = world.fairy;
    const x = f.x;
    const y = f.y * ISO_Y - 58 + Math.sin(time * 5) * 4;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, x, y, 30, "#ffb8e0", 0.7);
    ctx.globalCompositeOperation = "source-over";
    const flap = 0.5 + Math.abs(Math.sin(time * 26)) * 0.5;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(x + s * 7 * flap, y - 4, 7 * flap, 5, s * 0.5, 0, TAU);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, TAU);
    ctx.fillStyle = "#fff0f8";
    ctx.fill();
    ctx.strokeStyle = "#e07ab0";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  private pickup(ctx: Ctx, k: Pickup, time: number) {
    const x = k.x;
    const bob = k.z <= 0.5 && !k.magnet ? Math.sin(time * 4 + k.seed) * 3 + 4 : 0;
    const y = k.y * ISO_Y - k.z - bob;
    if (k.kind === "gold") {
      const sx = Math.abs(Math.cos(time * 5 + k.seed));
      ctx.beginPath();
      ctx.ellipse(x, y - 7, 7 * Math.max(0.25, sx), 7, 0, 0, TAU);
      ctx.fillStyle = "#ffd75e";
      ctx.fill();
      ctx.strokeStyle = "#a8701c";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(x - 1.5 * sx, y - 9, 2.4 * sx, 2.6, 0, 0, TAU);
      ctx.fillStyle = "#fff6c9";
      ctx.fill();
    } else if (k.kind === "heal") {
      ctx.save();
      ctx.translate(x, y - 12);
      const s = 1 + Math.sin(time * 6 + k.seed) * 0.08;
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.bezierCurveTo(-14, -2, -8, -13, 0, -5);
      ctx.bezierCurveTo(8, -13, 14, -2, 0, 8);
      ctx.fillStyle = "#ff7f8f";
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-4, -4, 2.2, 0, TAU);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
    } else if (k.kind === "shard") {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, x, y - 10, 22, "#b48cff", 0.6);
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(x, y - 22);
      ctx.lineTo(x + 7, y - 11);
      ctx.lineTo(x, y);
      ctx.lineTo(x - 7, y - 11);
      ctx.closePath();
      ctx.fillStyle = "#c9a0ff";
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - 22);
      ctx.lineTo(x - 7, y - 11);
      ctx.lineTo(x, y - 11);
      ctx.closePath();
      ctx.fillStyle = "#ead9ff";
      ctx.fill();
    } else {
      const info = k.item ? RARITY_INFO[k.item.rarity] : RARITY_INFO.common;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const grad = ctx.createLinearGradient(0, y - 200, 0, y);
      grad.addColorStop(0, alpha(info.color, 0));
      grad.addColorStop(1, alpha(info.color, 0.5));
      ctx.fillStyle = grad;
      ctx.fillRect(x - 9, y - 200, 18, 200);
      drawGlow(ctx, x, y - 14, 40, info.color, 0.7);
      ctx.restore();
      ctx.beginPath();
      roundRectPath(ctx, x - 11, y - 24, 22, 20, 5);
      ctx.fillStyle = info.color;
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = info.light;
      ctx.fillRect(x - 11, y - 17, 22, 4);
      ctx.beginPath();
      ctx.arc(x, y - 14, 3.2, 0, TAU);
      ctx.fillStyle = "#fff6c9";
      ctx.fill();
      ctx.stroke();
      sparkle(ctx, x + Math.sin(time * 3 + k.seed) * 14, y - 30 - ((time * 20 + k.seed * 9) % 24), 4, "#ffffff", time);
    }
  }

  private projectile(ctx: Ctx, pr: Projectile, time: number) {
    const x = pr.x;
    const y = pr.y * ISO_Y - pr.z;
    const ang = Math.atan2(pr.vy * ISO_Y, pr.vx);
    const s = pr.size;
    ctx.save();
    ctx.translate(x, y);
    switch (pr.kind) {
      case "arrow":
      case "bigarrow": {
        const big = pr.kind === "bigarrow";
        if (big) {
          ctx.globalCompositeOperation = "lighter";
          drawGlow(ctx, 0, 0, 44, pr.color, 0.7);
          ctx.globalCompositeOperation = "source-over";
        }
        ctx.rotate(ang);
        ctx.scale(big ? 1.9 : 1, big ? 1.9 : 1);
        ctx.strokeStyle = alpha(pr.color, 0.5);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-44, 0);
        ctx.lineTo(-10, 0);
        ctx.stroke();
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(8, 0);
        ctx.stroke();
        ctx.strokeStyle = "#c98a4a";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.lineTo(6, -4.5);
        ctx.lineTo(6, 4.5);
        ctx.closePath();
        ctx.fillStyle = big ? pr.color : "#eef2f8";
        ctx.fill();
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-14, -3, 5, 6);
        break;
      }
      case "star": {
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, 0, 0, 26, pr.color, 0.8);
        ctx.globalCompositeOperation = "source-over";
        ctx.save();
        ctx.rotate(ang);
        ctx.fillStyle = alpha(pr.color, 0.45);
        ctx.beginPath();
        ctx.moveTo(-36, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        starPath(ctx, 0, 0, 10, 4.4, 5, time * 9);
        ctx.fillStyle = "#fff6c9";
        ctx.fill();
        ctx.strokeStyle = "#e09a2c";
        ctx.lineWidth = 2;
        ctx.stroke();
        break;
      }
      case "bolt":
      case "fairybolt": {
        const sm = pr.kind === "fairybolt" ? 0.6 : 1;
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, 0, 0, 30 * s * sm, pr.color, 0.8);
        ctx.globalCompositeOperation = "source-over";
        ctx.rotate(ang);
        ctx.scale(s * sm, s * sm);
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.quadraticCurveTo(2, -9, -22, 0);
        ctx.quadraticCurveTo(2, 9, 16, 0);
        ctx.fillStyle = pr.color;
        ctx.fill();
        ctx.strokeStyle = alpha(OUTLINE, 0.7);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(4, 0, 6, 3.4, 0, 0, TAU);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        break;
      }
      case "orb": {
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, 0, 0, 46 * s, pr.color, 0.85);
        ctx.globalCompositeOperation = "source-over";
        ctx.beginPath();
        ctx.arc(0, 0, 13 * s, 0, TAU);
        ctx.fillStyle = pr.color;
        ctx.fill();
        ctx.strokeStyle = alpha(OUTLINE, 0.8);
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.rotate(time * 8);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 7 * s, 0, 3.4);
        ctx.stroke();
        break;
      }
      case "wave": {
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, 0, 0, 60 * s, pr.color, 0.5);
        ctx.rotate(ang);
        ctx.scale(s, s * 0.75);
        ctx.beginPath();
        ctx.arc(-26, 0, 44, -1.05, 1.05);
        ctx.arc(-46, 0, 52, 0.78, -0.78, true);
        ctx.closePath();
        ctx.fillStyle = alpha(pr.color, 0.9);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-26, 0, 41, -0.8, 0.8);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 4;
        ctx.stroke();
        break;
      }
      case "spore": {
        const wob = 1 + Math.sin(time * 14 + pr.id) * 0.1;
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, 0, 0, 24 * s, "#ff5a7a", 0.45);
        ctx.globalCompositeOperation = "source-over";
        ctx.beginPath();
        ctx.ellipse(0, 0, 10 * s * wob, 10 * s / wob, 0, 0, TAU);
        ctx.fillStyle = pr.color;
        ctx.fill();
        ctx.strokeStyle = "#5a2a6a";
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.fillStyle = "#f6e4ff";
        ctx.beginPath();
        ctx.arc(-3 * s, -3 * s, 2.6 * s, 0, TAU);
        ctx.arc(3.4 * s, 1.6 * s, 1.8 * s, 0, TAU);
        ctx.fill();
        break;
      }
      case "slimeball": {
        const wob = 1 + Math.sin(time * 12 + pr.id) * 0.12;
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, 0, 0, 28, "#ff5a7a", 0.4);
        ctx.globalCompositeOperation = "source-over";
        ctx.beginPath();
        ctx.ellipse(0, 0, 13 * wob, 13 / wob, 0, 0, TAU);
        ctx.fillStyle = pr.color;
        ctx.fill();
        ctx.strokeStyle = "#356a2a";
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(-4, -5, 4, 2.6, -0.5, 0, TAU);
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        ctx.fill();
        break;
      }
      case "petal":
      case "moon": {
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, 0, 0, 26, pr.color, 0.6);
        ctx.globalCompositeOperation = "source-over";
        ctx.rotate(time * 5 + pr.id);
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.quadraticCurveTo(0, -11, 12, 0);
        ctx.quadraticCurveTo(0, 11, -12, 0);
        ctx.fillStyle = pr.color;
        ctx.fill();
        ctx.strokeStyle = "#5a2a6a";
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-7, 0);
        ctx.lineTo(7, 0);
        ctx.strokeStyle = "rgba(255,255,255,0.8)";
        ctx.lineWidth = 1.8;
        ctx.stroke();
        break;
      }
      default: {
        // thorn / seed
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.lineTo(-9, -6.5);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-9, 6.5);
        ctx.closePath();
        ctx.fillStyle = pr.color;
        ctx.fill();
        ctx.strokeStyle = "#2f5a2a";
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* ================================= hub ================================= */

  private hubGround(ctx: Ctx, world: World, time: number) {
    const pr = world.nearInteract;
    if (!pr) return;
    ctx.save();
    ctx.translate(pr.x, pr.y * ISO_Y);
    ctx.scale(1, ISO_Y);
    ctx.strokeStyle = `rgba(255,240,170,${0.6 + Math.sin(time * 5) * 0.25})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, propRing(pr), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  private hubLabels(ctx: Ctx, world: World, time: number) {
    if (world.map.kind !== "hub" || !this.showLabels) return;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const pr of world.map.props) {
      if (!pr.interact || !pr.label) continue;
      const near = world.nearInteract === pr;
      const sp = getPropSprite(pr.kind, pr.variant, pr.shade);
      // lều rất cao: đặt nhãn ngang thân lều để không chui dưới HUD góc trái
      const lift = pr.kind === "tent" ? 0.56 : 1;
      const y = pr.y * ISO_Y - sp.oy * pr.scale * lift - 14 + (near ? Math.sin(time * 5) * 3 : 0);
      const text = pr.label;
      ctx.font = `800 ${near ? 17 : 14}px ${this.font}`;
      const tw = ctx.measureText(text).width + (near ? 50 : 22);
      ctx.beginPath();
      roundRectPath(ctx, pr.x - tw / 2, y - 14, tw, 28, 14);
      ctx.fillStyle = near ? "#fff6e0" : "rgba(255,246,224,0.82)";
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = near ? 3 : 2;
      ctx.stroke();
      if (near) {
        ctx.beginPath();
        roundRectPath(ctx, pr.x - tw / 2 + 7, y - 9, 22, 18, 5);
        ctx.fillStyle = "#f2c14e";
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = OUTLINE;
        ctx.font = `800 13px ${this.font}`;
        ctx.fillText("F", pr.x - tw / 2 + 18, y + 1);
        ctx.font = `800 17px ${this.font}`;
        ctx.fillText(text, pr.x + 14, y + 1);
      } else {
        ctx.fillStyle = OUTLINE;
        ctx.fillText(text, pr.x, y + 1);
      }
    }
    // DPS trên hình nộm
    const dummy = world.enemies.find((e) => e.key === "dummy");
    if (dummy) {
      const y = dummy.y * ISO_Y - 96;
      ctx.font = `800 14px ${this.font}`;
      inkText(ctx, world.dummy.dps > 0 ? `DPS ${Math.round(world.dummy.dps)}` : "Hình nộm tập luyện", dummy.x, y, world.dummy.dps > 0 ? "#ffe58a" : "#fff6e0", 4);
    }
  }

  /* ================================ hậu kỳ =============================== */

  private post(ctx: Ctx, world: World, w: number, h: number, time: number) {
    const hub = world.map.kind === "hub";
    // tia nắng xiên
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 4; i++) {
      const x = ((i * 0.31 + time * 0.006) % 1.3) * w - w * 0.15;
      const ww = w * (0.07 + (i % 2) * 0.05);
      ctx.fillStyle = hub ? "rgba(255,200,140,0.045)" : "rgba(255,250,210,0.05)";
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + ww, 0);
      ctx.lineTo(x + ww - h * 0.45, h);
      ctx.lineTo(x - h * 0.45, h);
      ctx.closePath();
      ctx.fill();
    }
    // đom đóm / phấn hoa
    for (let i = 0; i < 26; i++) {
      const px = (hash(i) * w * 1.2 + Math.sin(time * 0.3 + i) * 40 - world.cam.x * 0.25 + 4000 * w) % (w * 1.2) - w * 0.1;
      const py = (hash(i + 50) * h * 1.2 - time * (6 + hash(i + 9) * 10) - world.cam.y * 0.12 + 4000 * h) % (h * 1.2) - h * 0.1;
      const tw = 0.35 + Math.sin(time * (1.5 + hash(i + 3) * 2) + i) * 0.3;
      drawGlow(ctx, px, py, 7 + hash(i + 20) * 9, hub ? "#ffd98a" : i % 3 ? "#fff6b8" : "#b8f6ff", tw);
    }
    ctx.restore();

    // tông màu theo bối cảnh
    const boss = world.boss && !world.boss.dead ? world.boss : null;
    if (hub) {
      ctx.fillStyle = "rgba(255,150,90,0.09)";
      ctx.fillRect(0, 0, w, h);
    } else if (boss) {
      ctx.fillStyle = boss.key === "nyx" ? `rgba(70,30,120,${0.12 + boss.phase * 0.06})` : "rgba(60,40,90,0.08)";
      ctx.fillRect(0, 0, w, h);
    }
    if (world.wave?.hazard === "riftstorm" && world.phase === "fight") {
      ctx.fillStyle = "rgba(60,30,110,0.16)";
      ctx.fillRect(0, 0, w, h);
    }
    if (world.enemySlowT > 0) {
      ctx.fillStyle = `rgba(120,90,220,${0.14 * Math.min(1, world.enemySlowT * 2)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // vignette
    if (!this.vignette) {
      const [c, g] = makeCanvas(256, 256);
      const grad = g.createRadialGradient(128, 128, 60, 128, 128, 182);
      grad.addColorStop(0, "rgba(30,16,44,0)");
      grad.addColorStop(1, "rgba(30,16,44,0.62)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
      this.vignette = c;
    }
    ctx.globalAlpha = hub ? 0.9 : 0.72;
    ctx.drawImage(this.vignette, 0, 0, w, h);
    ctx.globalAlpha = 1;

    // viền đỏ khi trúng đòn / máu thấp
    const p = world.player;
    const low = world.run && !p.dead && p.hp < p.stats.maxHp * 0.3 ? 0.3 + Math.sin(time * 6) * 0.12 : 0;
    const red = Math.max(world.hurtVignette * 0.6, low);
    if (red > 0.01) {
      const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.max(w, h) * 0.72);
      grad.addColorStop(0, "rgba(255,40,60,0)");
      grad.addColorStop(1, `rgba(255,40,60,${red})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    if (world.fx.flashA > 0.01) {
      ctx.fillStyle = alpha(world.fx.flashColor, Math.min(0.85, world.fx.flashA));
      ctx.fillRect(0, 0, w, h);
    }
    if (p.dead) {
      ctx.fillStyle = `rgba(30,16,44,${clamp(p.deadT * 0.35, 0, 0.5)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
}

export const distSq = (ax: number, ay: number, bx: number, by: number) => dist(ax, ay, bx, by) ** 2;
