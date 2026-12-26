/**
 * HUD trong trận, vẽ trên canvas để bám sát từng frame: máu/khiên, thanh kỹ
 * năng với hồi chiêu, nộ Ultimate, lướt, bình máu, thông tin wave, thanh máu
 * Boss, banner, mũi tên chỉ quái ngoài màn hình và minimap.
 */

import { clamp, clamp01, damp, ease, formatNumber, formatTime, ISO_Y, TAU } from "../core/math";
import { xpForLevel } from "../core/save";
import { MONSTERS } from "../data/monsters";
import { TIER_INFO, UPGRADES } from "../data/upgrades";
import { TOTAL_WAVES, WAVE_KIND_LABEL, WAVES } from "../data/waves";
import { type AbilitySlot, WEAPONS } from "../data/weapons";
import type { World } from "../game/world";
import { type Appearance, drawChibi, type Outfit, restPose } from "./chibi";
import { alpha, type Ctx, darken, inkText, lighten, OUTLINE, roundRectPath, starPath } from "./draw";
import { drawIcon } from "./icons";
import type { Renderer } from "./renderer";

export interface Toast {
  text: string;
  t: number;
  dur: number;
}

const CREAM = "#fff6e0";
const PANEL = "rgba(64,38,44,0.82)";
/** Mép phải của cụm chân dung + thanh máu, tính theo toạ độ HUD. */
const PLAYER_PANEL_RIGHT = 368;
const MINIMAP_R = 66;
/** Bề ngang góc phải mà bản đồ nhỏ chiếm, tính cả lề. */
const MINIMAP_SPACE = MINIMAP_R * 2 + 22;

const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export class Hud {
  private hpLag = 1;
  private bossLag = 1;
  private goldShown = 0;
  private ultPulse = 0;
  font = "sans-serif";
  look: Appearance | null = null;
  outfit: Outfit = {};

  private panel(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill = PANEL) {
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  private bar(ctx: Ctx, x: number, y: number, w: number, h: number, k: number, lag: number, col: string, back = "#5a3a40") {
    roundRectPath(ctx, x - 3, y - 3, w + 6, h + 6, (h + 6) / 2);
    ctx.fillStyle = OUTLINE;
    ctx.fill();
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = back;
    ctx.fill();
    ctx.save();
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.clip();
    if (lag > k) {
      ctx.fillStyle = "#ffe9a8";
      ctx.fillRect(x, y, w * clamp01(lag), h);
    }
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, lighten(col, 0.35));
    grad.addColorStop(0.55, col);
    grad.addColorStop(1, darken(col, 0.18));
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w * clamp01(k), h);
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.fillRect(x, y + 1.5, w * clamp01(k), h * 0.28);
    ctx.restore();
  }

  draw(ctx: Ctx, world: World, renderer: Renderer, w: number, h: number, time: number, dt: number, toasts: Toast[], showHud: boolean) {
    const s = clamp(Math.min(w / 1280, h / 720), 0.72, 1.35);
    const W = w / s;
    const H = h / s;
    ctx.save();
    ctx.scale(s, s);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.textBaseline = "middle";

    const run = world.run;
    if (showHud) {
      if (run) {
        this.offscreen(ctx, world, renderer, W, H, s, time);
        this.waveInfo(ctx, world, W, time);
        this.bossBar(ctx, world, W, time, dt);
        this.minimap(ctx, world, W, time);
        this.picks(ctx, world);
      }
      this.playerPanel(ctx, world, time, dt);
      this.skillBar(ctx, world, W, H, time, dt);
      if (!run) this.hubHint(ctx, W, H);
    }
    if (world.banner) this.banner(ctx, world, W, H);
    this.toasts(ctx, toasts, W, run ? (world.boss && !world.boss.dead ? 150 : 104) : 26);
    ctx.restore();
  }

  /* ----------------------------- người chơi ----------------------------- */

  private playerPanel(ctx: Ctx, world: World, time: number, dt: number) {
    const p = world.player;
    const st = p.stats;
    const save = world.save;
    const run = world.run;
    const x = 18;
    const y = 16;
    // chân dung
    const cx = x + 44;
    const cy = y + 44;
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, TAU);
    ctx.fillStyle = "#ffe9bf";
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, TAU);
    ctx.clip();
    const grad = ctx.createLinearGradient(0, cy - 40, 0, cy + 40);
    grad.addColorStop(0, "#bfe8d6");
    grad.addColorStop(1, "#8fcfa0");
    ctx.fillStyle = grad;
    ctx.fillRect(cx - 42, cy - 42, 84, 84);
    if (this.look) {
      const pose = restPose();
      pose.face = p.dead ? "dead" : p.hitFlash > 0.2 || p.hp < st.maxHp * 0.3 ? "hurt" : p.victory ? "happy" : "normal";
      drawChibi(ctx, {
        x: cx, y: cy + 78, scale: 1.35, angle: Math.PI / 2 - 0.25, pose, look: this.look,
        outfit: { head: this.outfit.head, armor: this.outfit.armor }, time, shadow: false,
      });
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, 41, 0, TAU);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 4;
    ctx.stroke();
    // cấp độ
    ctx.beginPath();
    ctx.arc(cx + 30, cy + 30, 15, 0, TAU);
    ctx.fillStyle = "#f2c14e";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.font = `800 15px ${this.font}`;
    ctx.textAlign = "center";
    ctx.fillStyle = OUTLINE;
    ctx.fillText(String(save.level), cx + 30, cy + 31);

    // máu
    const bx = x + 100;
    const bw = PLAYER_PANEL_RIGHT - bx;
    const k = clamp01(p.hp / st.maxHp);
    this.hpLag = this.hpLag < k ? k : damp(this.hpLag, k, 3, dt);
    const low = k < 0.3 && !p.dead;
    this.bar(ctx, bx, y + 14, bw, 22, k, this.hpLag, low ? (Math.sin(time * 10) > 0 ? "#ff5a6a" : "#ff8a8a") : "#ff6b7d");
    if (p.shield > 0) {
      const sk = clamp01(p.shield / st.maxHp);
      roundRectPath(ctx, bx, y + 10, bw * sk, 8, 4);
      ctx.fillStyle = "#ffe9a8";
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.font = `800 14px ${this.font}`;
    ctx.textAlign = "center";
    inkText(ctx, `${Math.ceil(p.hp)} / ${Math.round(st.maxHp)}${p.shield > 0 ? `  (+${Math.ceil(p.shield)})` : ""}`, bx + bw / 2, y + 26, "#ffffff", 3.4);
    // kinh nghiệm
    const xk = clamp01(save.xp / xpForLevel(save.level));
    this.bar(ctx, bx, y + 46, bw * 0.62, 7, xk, 0, "#7ee0ff", "#3c4a66");
    // tiền
    ctx.textAlign = "left";
    ctx.font = `800 15px ${this.font}`;
    const gold = run ? run.gold : save.gold;
    this.goldShown = Math.abs(gold - this.goldShown) < 1 ? gold : damp(this.goldShown, gold, 8, dt);
    const gy = y + 70;
    drawIcon(ctx, "coin", bx + 10, gy, 20, "#f2c14e");
    inkText(ctx, formatNumber(Math.round(this.goldShown)), bx + 24, gy + 1, "#ffe58a", 3.4);
    drawIcon(ctx, "shard", bx + 96, gy, 20, "#c9a0ff");
    inkText(ctx, formatNumber(run ? run.shards : save.shards), bx + 109, gy + 1, "#e6d4ff", 3.4);
    if (run) {
      ctx.font = `700 13px ${this.font}`;
      inkText(ctx, `⏱ ${formatTime(run.time)}`, bx + 170, gy + 1, CREAM, 3);
    } else {
      ctx.font = `800 14px ${this.font}`;
      inkText(ctx, save.name, bx + 170, gy + 1, CREAM, 3.2);
    }
  }

  private picks(ctx: Ctx, world: World) {
    const run = world.run;
    if (!run || !run.picks.length) return;
    let x = 22;
    let y = 118;
    let i = 0;
    for (const pk of run.picks) {
      const u = UPGRADE_BY_ID[pk.id];
      if (!u) continue;
      const info = TIER_INFO[u.tier];
      roundRectPath(ctx, x, y, 30, 30, 8);
      ctx.fillStyle = info.light;
      ctx.fill();
      ctx.strokeStyle = info.dark;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      drawIcon(ctx, u.icon, x + 15, y + 15, 21, u.color);
      if (pk.stacks > 1) {
        ctx.font = `800 11px ${this.font}`;
        ctx.textAlign = "center";
        inkText(ctx, `x${pk.stacks}`, x + 25, y + 26, "#ffffff", 3);
      }
      i++;
      x += 35;
      if (i % 8 === 0) {
        x = 22;
        y += 35;
      }
    }
  }

  /* ----------------------------- thanh kỹ năng --------------------------- */

  private slot(
    ctx: Ctx, x: number, y: number, size: number, icon: string, color: string, key: string,
    cdK: number, cdText: string, ready: boolean, time: number, opts: { ult?: number; count?: string; dim?: boolean } = {},
  ) {
    const r = size * 0.26;
    ctx.save();
    ctx.translate(x, y);
    if (opts.ult !== undefined && opts.ult >= 1) {
      const pul = 1 + Math.sin(time * 7) * 0.05;
      ctx.scale(pul, pul);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(0, 0, size * 0.3, 0, 0, size * 0.95);
      g.addColorStop(0, alpha(color, 0.75));
      g.addColorStop(1, alpha(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(-size, -size, size * 2, size * 2);
      ctx.restore();
    }
    roundRectPath(ctx, -size / 2, -size / 2, size, size, r);
    const grad = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
    grad.addColorStop(0, "#fff8e8");
    grad.addColorStop(1, "#f1dcb4");
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.save();
    roundRectPath(ctx, -size / 2, -size / 2, size, size, r);
    ctx.clip();
    ctx.globalAlpha = ready && !opts.dim ? 1 : 0.5;
    drawIcon(ctx, icon, 0, 0, size * 0.7, color);
    ctx.globalAlpha = 1;
    if (opts.ult !== undefined && opts.ult < 1) {
      // nộ dâng từ dưới lên
      ctx.fillStyle = "rgba(60,36,50,0.62)";
      ctx.fillRect(-size / 2, -size / 2, size, size * (1 - opts.ult));
    } else if (cdK > 0) {
      ctx.fillStyle = "rgba(60,36,50,0.66)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, size, -Math.PI / 2, -Math.PI / 2 + TAU * cdK);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    roundRectPath(ctx, -size / 2, -size / 2, size, size, r);
    ctx.strokeStyle = ready && opts.ult !== undefined ? "#f2a93b" : OUTLINE;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    if (cdText) {
      ctx.font = `800 ${size * 0.36}px ${this.font}`;
      ctx.textAlign = "center";
      inkText(ctx, cdText, 0, 1, "#ffffff", 4);
    }
    // nhãn phím
    ctx.font = `800 12px ${this.font}`;
    const tw = Math.max(22, ctx.measureText(key).width + 12);
    roundRectPath(ctx, -tw / 2, size / 2 - 9, tw, 18, 7);
    ctx.fillStyle = ready ? "#4a2b29" : "#7a5a54";
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = CREAM;
    ctx.fillText(key, 0, size / 2 + 0.5);
    if (opts.count !== undefined) {
      ctx.beginPath();
      ctx.arc(size / 2 - 4, -size / 2 + 4, 11, 0, TAU);
      ctx.fillStyle = "#ff7f8f";
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.font = `800 13px ${this.font}`;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(opts.count, size / 2 - 4, -size / 2 + 5);
    }
    ctx.restore();
  }

  private skillBar(ctx: Ctx, world: World, W: number, H: number, time: number, dt: number) {
    const p = world.player;
    const st = p.stats;
    const def = WEAPONS[st.weapon];
    const run = world.run;
    const big = 62;
    const gap = 12;
    const n = 7;
    const total = n * big + (n - 1) * gap + 14;
    let x = W / 2 - total / 2 + big / 2;
    const y = H - 58;
    // nền
    this.panel(ctx, W / 2 - total / 2 - 14, y - big / 2 - 12, total + 28, big + 34, 22, "rgba(64,38,44,0.6)");
    this.slot(ctx, x, y, big, st.weapon === "bow" ? "arrow" : st.weapon === "staff" ? "bolt" : "sword", def.color, "LMB", 0, "", true, time);
    x += big + gap;
    const slots: [Exclude<AbilitySlot, "r">, string][] = [["rmb", "RMB"], ["q", "Q"], ["e", "E"]];
    for (const [slot, key] of slots) {
      const ab = def.abilities[slot];
      const max = ab.cd * (1 - st.cdr);
      const cd = p.cds[slot];
      this.slot(ctx, x, y, big, ab.icon, ab.color, key, max > 0 ? cd / max : 0, cd > 0 ? (cd < 1 ? cd.toFixed(1) : String(Math.ceil(cd))) : "", cd <= 0, time);
      x += big + gap;
    }
    const ult = clamp01(p.ult / 100);
    this.ultPulse = ult >= 1 ? Math.min(1, this.ultPulse + dt * 3) : 0;
    this.slot(ctx, x + 4, y - 4, big + 10, def.abilities.r.icon, def.abilities.r.color, "R", 0, ult < 1 ? `${Math.floor(ult * 100)}%` : "", ult >= 1, time, { ult });
    x += big + gap + 14;
    // lướt
    const dk = p.dashCharges >= st.dashCharges ? 0 : clamp01(p.dashRecharge / st.dashCd);
    this.slot(ctx, x, y, big, "dash", "#7ee0ff", "SPACE", p.dashCharges > 0 ? 0 : dk, "", p.dashCharges > 0, time, st.dashCharges > 1 ? { count: String(p.dashCharges) } : {});
    if (p.dashCharges > 0 && p.dashCharges < st.dashCharges) {
      ctx.fillStyle = "#7ee0ff";
      ctx.fillRect(x - big / 2 + 6, y + big / 2 - 14, (big - 12) * (1 - dk), 3);
    }
    x += big + gap;
    // bình máu
    const pots = run ? run.potions : 2;
    this.slot(ctx, x, y, big, "potion", "#ff6b7d", "1", 0, "", pots > 0, time, { count: String(pots), dim: pots <= 0 });
  }

  private hubHint(ctx: Ctx, W: number, H: number) {
    ctx.font = `700 14px ${this.font}`;
    ctx.textAlign = "center";
    inkText(ctx, "WASD di chuyển  ·  F tương tác  ·  B nhiệm vụ  ·  N sổ tay  ·  I túi đồ  ·  C nhân vật", W / 2, H - 118, CREAM, 3.4);
  }

  /* -------------------------------- wave -------------------------------- */

  private waveInfo(ctx: Ctx, world: World, W: number, time: number) {
    const run = world.run;
    const wave = world.wave;
    if (!run || !wave) return;
    const pw = 360;
    // Cửa sổ hẹp: bảng wave lùi vào khoảng trống giữa thanh máu (trái) và bản đồ nhỏ (phải)
    // thay vì nằm chính giữa rồi đè lên thanh máu.
    const lo = PLAYER_PANEL_RIGHT + 12 + pw / 2;
    const hi = W - MINIMAP_SPACE - 12 - pw / 2;
    const cx = lo <= hi ? clamp(W / 2, lo, hi) : (lo + hi) / 2;
    this.panel(ctx, cx - pw / 2, 12, pw, 62, 20);
    ctx.textAlign = "center";
    ctx.font = `800 19px ${this.font}`;
    inkText(ctx, `WAVE ${wave.n} / ${TOTAL_WAVES}`, cx - 84, 32, "#ffe58a", 3.6);
    ctx.font = `700 13px ${this.font}`;
    ctx.fillStyle = "#f3dcc0";
    // wave boss: chỉ ghi tên gọn, danh hiệu đầy đủ đã nằm trên thanh máu boss ngay bên dưới
    let sub = `${WAVE_KIND_LABEL[wave.kind]} · ${wave.boss ? MONSTERS[wave.boss].name : wave.title}`;
    if (world.phase === "fight") {
      if (wave.surviveFor) sub = `Sống sót: ${Math.max(0, Math.ceil(wave.surviveFor - world.waveT))} giây`;
      else if (!wave.boss) {
        const left = world.aliveCount(true);
        const more = world.groupIdx < wave.groups.length;
        sub = `Còn ${left} quái${more ? " · sắp có thêm" : ""}`;
      }
    } else if (world.phase === "cleared") sub = "Đã quét sạch!";
    ctx.textAlign = "left";
    ctx.fillText(sub.length > 34 ? `${sub.slice(0, 33)}…` : sub, cx - 6, 33);
    // 15 chấm tiến trình
    const gap = 21;
    const x0 = cx - (gap * (TOTAL_WAVES - 1)) / 2;
    for (let i = 0; i < TOTAL_WAVES; i++) {
      const wd = WAVES[i];
      const x = x0 + i * gap;
      const y = 57;
      const done = i < run.wavesCleared;
      const cur = i === wave.n - 1;
      const bossW = !!wd.boss;
      const r = bossW ? 7.5 : 5;
      ctx.beginPath();
      if (bossW) starPath(ctx, x, y, r + 1.5, r * 0.55, 5);
      else ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = done ? "#f2c14e" : cur ? (Math.sin(time * 6) > 0 ? "#ffffff" : "#ffe58a") : bossW ? "#a0566a" : "#7a5a54";
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private bossBar(ctx: Ctx, world: World, W: number, time: number, dt: number) {
    const b = world.boss;
    if (!b || (b.dead && b.deathT > 1.2)) {
      this.bossLag = 1;
      return;
    }
    const cx = W / 2;
    const bw = Math.min(620, W * 0.52);
    const y = 100;
    const k = clamp01(b.hp / b.maxHp);
    this.bossLag = this.bossLag < k ? k : damp(this.bossLag, k, 2.4, dt);
    const def = MONSTERS[b.key];
    ctx.textAlign = "center";
    ctx.font = `800 17px ${this.font}`;
    inkText(ctx, `${def.name}${def.title ? ` · ${def.title}` : ""}`, cx, y - 15, "#ffd6df", 4);
    this.bar(ctx, cx - bw / 2, y, bw, 18, k, this.bossLag, b.key === "nyx" ? "#c07bf0" : b.key === "treant" ? "#8fcf6a" : "#7fd67a");
    // mốc chuyển phase
    const marks = b.key === "nyx" ? [0.66, 0.33] : [0.5];
    ctx.fillStyle = OUTLINE;
    for (const m of marks) ctx.fillRect(cx - bw / 2 + bw * m - 1.5, y - 2, 3, 22);
    if (b.invuln && !b.dead) {
      ctx.font = `800 12px ${this.font}`;
      inkText(ctx, "MIỄN NHIỄM", cx, y + 9, "#ffffff", 3);
    }
    void time;
  }

  /* ------------------------------- banner -------------------------------- */

  private banner(ctx: Ctx, world: World, W: number, H: number) {
    const b = world.banner;
    if (!b) return;
    const u = b.t / b.dur;
    const inK = ease.outBack(clamp01(b.t / 0.35));
    const outK = clamp01((b.dur - b.t) / 0.4);
    const a = Math.min(1, outK * 1.2) * clamp01(b.t / 0.15);
    const y = H * 0.27;
    ctx.save();
    ctx.globalAlpha = a;
    const col = b.kind === "boss" ? "#ff8aa0" : b.kind === "clear" ? "#b8f08a" : b.kind === "event" ? "#c9a0ff" : "#ffe58a";
    // dải ruy băng
    const bw = Math.min(W * 0.72, 760) * (0.6 + inK * 0.4);
    const grad = ctx.createLinearGradient(W / 2 - bw / 2, 0, W / 2 + bw / 2, 0);
    grad.addColorStop(0, "rgba(64,38,44,0)");
    grad.addColorStop(0.2, "rgba(64,38,44,0.78)");
    grad.addColorStop(0.8, "rgba(64,38,44,0.78)");
    grad.addColorStop(1, "rgba(64,38,44,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(W / 2 - bw / 2, y - 50, bw, 104);
    ctx.fillStyle = alpha(col, 0.9);
    ctx.fillRect(W / 2 - bw * 0.34, y - 50, bw * 0.68, 3);
    ctx.fillRect(W / 2 - bw * 0.34, y + 51, bw * 0.68, 3);
    ctx.textAlign = "center";
    ctx.translate(W / 2, y - 8);
    ctx.scale(0.7 + inK * 0.3, 0.7 + inK * 0.3);
    ctx.font = `800 52px ${this.font}`;
    inkText(ctx, b.title, 0, 0, col, 9);
    ctx.font = `700 21px ${this.font}`;
    inkText(ctx, b.sub, 0, 40, CREAM, 5);
    ctx.restore();
    void u;
  }

  private toasts(ctx: Ctx, toasts: Toast[], W: number, top: number) {
    let y = top;
    ctx.textAlign = "center";
    ctx.font = `700 15px ${this.font}`;
    for (const t of toasts) {
      const a = clamp01(t.t / 0.2) * clamp01((t.dur - t.t) / 0.4);
      const tw = Math.min(W - 40, ctx.measureText(t.text).width + 36);
      ctx.globalAlpha = a;
      roundRectPath(ctx, W / 2 - tw / 2, y, tw, 32, 16);
      ctx.fillStyle = "rgba(255,246,224,0.95)";
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.fillStyle = OUTLINE;
      ctx.fillText(t.text, W / 2, y + 17, tw - 24);
      y += 38;
    }
    ctx.globalAlpha = 1;
  }

  /* ------------------------ chỉ báo ngoài màn hình ------------------------ */

  private offscreen(ctx: Ctx, world: World, renderer: Renderer, W: number, H: number, s: number, time: number) {
    const m = 34;
    let shown = 0;
    for (const e of world.enemies) {
      if (e.dead || e.spawnT > 0) continue;
      const sc = renderer.worldToScreen(e.x, e.y, e.def.height * 0.5);
      const x = sc.x / s;
      const y = sc.y / s;
      if (x > -10 && x < W + 10 && y > -10 && y < H + 10) continue;
      if (!e.boss && !e.elite && shown > 10) continue;
      shown++;
      const cx = clamp(x, m, W - m);
      const cy = clamp(y, m + 70, H - m - 96);
      const a = Math.atan2(y - cy, x - cx);
      const big = e.boss || e.elite;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      const k = big ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(13 * k, 0);
      ctx.lineTo(-7 * k, -9 * k);
      ctx.lineTo(-3 * k, 0);
      ctx.lineTo(-7 * k, 9 * k);
      ctx.closePath();
      ctx.fillStyle = e.boss ? "#ff7ab8" : e.elite ? "#f2c14e" : "#ff6b6b";
      ctx.globalAlpha = 0.75 + Math.sin(time * 6 + e.id) * 0.2;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }
  }

  private minimap(ctx: Ctx, world: World, W: number, time: number) {
    const map = world.map;
    const R = MINIMAP_R;
    const cx = W - R - 22;
    const cy = R + 20;
    const k = (R - 8) / Math.max(map.ax, map.ay);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.ellipse(0, 0, R, R * 0.72, 0, 0, TAU);
    ctx.fillStyle = "rgba(52,80,66,0.82)";
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.save();
    ctx.clip();
    // arena
    ctx.beginPath();
    const n = 2 / map.pow;
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * TAU;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const x = Math.sign(c) * Math.pow(Math.abs(c), n) * map.ax * k;
      const y = Math.sign(sn) * Math.pow(Math.abs(sn), n) * map.ay * k * 0.72;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.fillStyle = "rgba(170,214,140,0.5)";
    ctx.fill();
    const Y = 0.72;
    for (const z of world.zones) {
      if (z.owner !== "enemy" || z.shape === "line") continue;
      ctx.beginPath();
      ctx.arc(z.x * k, z.y * k * Y, Math.max(2, z.r * k), 0, TAU);
      ctx.fillStyle = "rgba(255,90,110,0.4)";
      ctx.fill();
    }
    for (const pk of world.pickups) {
      if (pk.kind !== "loot") continue;
      ctx.fillStyle = "#ffe58a";
      ctx.fillRect(pk.x * k - 2, pk.y * k * Y - 2, 4, 4);
    }
    for (const mk of world.markers) {
      ctx.beginPath();
      ctx.arc(mk.x * k, mk.y * k * Y, 2.4, 0, TAU);
      ctx.fillStyle = "rgba(200,170,255,0.9)";
      ctx.fill();
    }
    for (const e of world.enemies) {
      if (e.dead) continue;
      ctx.beginPath();
      ctx.arc(e.x * k, e.y * k * Y, e.boss ? 6 : e.elite ? 4.4 : 2.8, 0, TAU);
      ctx.fillStyle = e.boss ? "#ff7ab8" : e.elite ? "#f2c14e" : "#ff6b6b";
      ctx.fill();
      if (e.boss || e.elite) {
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
    const p = world.player;
    ctx.save();
    ctx.translate(p.x * k, p.y * k * Y);
    ctx.rotate(Math.atan2(Math.sin(p.aim) * ISO_Y, Math.cos(p.aim)));
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, -5);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    ctx.restore();
    void time;
  }
}
