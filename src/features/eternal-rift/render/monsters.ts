/**
 * Sprite quái vẽ thủ tục (GDD mục 11 + mục 3): chibi dễ thương, mắt to lấp
 * lánh, viền nâu dày. Mỗi quái đọc trạng thái AI (anim/stateT) để squash &
 * stretch, không có frame dựng sẵn. Gốc toạ độ là điểm chân trên mặt đất,
 * quái quay mặt sang phải (+x); renderer lật ngang theo e.facing.
 */

import { clamp, ease, TAU } from "../core/math";
import type { Enemy } from "../game/types";
import { blobPath, type Ctx, darken, drawGlow, ellipsePath, ink, lighten, mix, OUTLINE, roundRectPath, sparkle, starPath } from "./draw";

type Col = (hex: string) => string;

function colorer(e: Enemy): Col {
  const flash = Math.round(clamp(e.hitFlash, 0, 1) * 4) / 4;
  const frozen = e.status.frozen > 0;
  const chill = !frozen && e.status.chill > 0;
  const dying = e.dead ? 0.75 : 0;
  if (!flash && !frozen && !chill && !dying) return (hex) => hex;
  return (hex) => {
    let c = hex;
    if (frozen) c = mix(c, "#a8ecf7", 0.62);
    else if (chill) c = mix(c, "#a8ecf7", 0.28);
    // nét viền giữ đậm để quái không bị "bay màu" khi trúng đòn liên tục
    if (flash) c = mix(c, "#ffffff", flash * (e.boss ? 0.5 : 0.72) * (hex === OUTLINE ? 0.3 : 1));
    if (dying) c = mix(c, "#ffffff", dying);
    return c;
  };
}

/** Mắt to lấp lánh kiểu chibi. */
function eye(ctx: Ctx, C: Col, x: number, y: number, r: number, mode: "open" | "closed" | "angry" | "dizzy" | "happy" | "glow" = "open", glow = "#ffe86b") {
  if (mode === "closed" || mode === "happy") {
    ctx.beginPath();
    if (mode === "happy") ctx.arc(x, y + r * 0.3, r * 0.8, Math.PI * 1.1, Math.PI * 1.9);
    else ctx.arc(x, y - r * 0.3, r * 0.8, Math.PI * 0.1, Math.PI * 0.9);
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = Math.max(2, r * 0.42);
    ctx.lineCap = "round";
    ctx.stroke();
    return;
  }
  if (mode === "dizzy") {
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = Math.max(2, r * 0.4);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - r * 0.7, y - r * 0.7);
    ctx.lineTo(x + r * 0.7, y + r * 0.7);
    ctx.moveTo(x + r * 0.7, y - r * 0.7);
    ctx.lineTo(x - r * 0.7, y + r * 0.7);
    ctx.stroke();
    return;
  }
  if (mode === "glow") {
    ellipsePath(ctx, x, y, r * 0.8, r);
    ctx.fillStyle = C(glow);
    ctx.fill();
    ellipsePath(ctx, x - r * 0.15, y - r * 0.25, r * 0.3, r * 0.4);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    return;
  }
  ellipsePath(ctx, x, y, r * 0.82, r);
  ctx.fillStyle = C(OUTLINE);
  ctx.fill();
  ellipsePath(ctx, x - r * 0.24, y - r * 0.34, r * 0.34, r * 0.4);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ellipsePath(ctx, x + r * 0.3, y + r * 0.42, r * 0.16, r * 0.18);
  ctx.fill();
  if (mode === "angry") {
    ctx.beginPath();
    ctx.moveTo(x - r * 1.3, y - r * 1.5);
    ctx.lineTo(x + r * 1.1, y - r * 0.7);
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = Math.max(2, r * 0.45);
    ctx.lineCap = "round";
    ctx.stroke();
  }
}

/** Hai mắt đối xứng; "angry" tự lật lông mày cho mắt còn lại. */
function eyes(ctx: Ctx, C: Col, x: number, y: number, gap: number, r: number, mode: Parameters<typeof eye>[5] = "open", glow?: string) {
  if (mode === "angry") {
    ctx.save();
    ctx.translate(x - gap, y);
    ctx.scale(-1, 1);
    eye(ctx, C, 0, 0, r, "angry");
    ctx.restore();
    eye(ctx, C, x + gap, y, r, "angry");
    return;
  }
  eye(ctx, C, x - gap, y, r, mode, glow);
  eye(ctx, C, x + gap, y, r, mode, glow);
}

function blush(ctx: Ctx, x: number, y: number, gap: number, r: number) {
  ctx.fillStyle = "rgba(255,120,140,0.42)";
  ellipsePath(ctx, x - gap, y, r, r * 0.6);
  ctx.fill();
  ellipsePath(ctx, x + gap, y, r, r * 0.6);
  ctx.fill();
}

const eyeMode = (e: Enemy, base: "open" | "angry" = "open") =>
  e.dead ? "dizzy" : e.anim === "stun" ? "dizzy" : e.anim === "windup" || e.anim === "attack" ? "angry" : base;

/* --------------------------------- slime --------------------------------- */

function slimeBody(ctx: Ctx, C: Col, w: number, h: number, base: string) {
  const pts = [-w, 0, -w * 1.06, -h * 0.42, -w * 0.62, -h * 0.9, 0, -h, w * 0.62, -h * 0.9, w * 1.06, -h * 0.42, w, 0, 0, h * 0.1];
  blobPath(ctx, pts, true, 0.5);
  ink(ctx, C(base), 2.8, C(OUTLINE));
  ctx.save();
  blobPath(ctx, pts, true, 0.5);
  ctx.clip();
  ctx.fillStyle = C(darken(base, 0.2));
  ellipsePath(ctx, w * 0.1, h * 0.06, w * 1.3, h * 0.3);
  ctx.fill();
  ctx.fillStyle = C(lighten(base, 0.4));
  ellipsePath(ctx, -w * 0.4, -h * 0.72, w * 0.36, h * 0.16, -0.5);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ellipsePath(ctx, -w * 0.52, -h * 0.74, w * 0.12, h * 0.07, -0.5);
  ctx.fill();
  ctx.restore();
}

function slimeSquash(e: Enemy): [number, number] {
  switch (e.anim) {
    case "windup": {
      const k = Math.min(1, e.stateT / 0.4);
      return [1 + 0.3 * k + Math.sin(e.animT * 50) * 0.03, 1 - 0.32 * k];
    }
    case "attack":
    case "air":
      return [0.84, 1.24];
    case "rest":
      return [1.16, 0.84];
    case "stun":
      return [1.08 + Math.sin(e.animT * 9) * 0.04, 0.92];
    case "move": {
      const hop = (e.animT * 2.1 + e.seed) % 1;
      const k = hop < 0.62 ? Math.sin((hop / 0.62) * Math.PI) : -Math.sin(((hop - 0.62) / 0.38) * Math.PI) * 0.6;
      return [1 - k * 0.14, 1 + k * 0.18];
    }
    default: {
      const b = Math.sin(e.animT * 3) * 0.04;
      return [1 + b, 1 - b];
    }
  }
}

function drawSlime(ctx: Ctx, e: Enemy, C: Col, gold: boolean) {
  const [sx, sy] = slimeSquash(e);
  const hop = e.anim === "move" ? Math.max(0, Math.sin((((e.animT * (gold ? 3 : 2.1) + e.seed) % 1) / 0.62) * Math.PI)) * 7 : 0;
  ctx.translate(0, -hop);
  ctx.scale(sx, sy);
  const base = gold ? "#f8c84a" : e.affix === "volatile" ? "#f2955a" : e.affix === "swift" ? "#6fd6c6" : "#8fd65a";
  slimeBody(ctx, C, 21, 33, base);
  const mode = gold ? "open" : eyeMode(e);
  eyes(ctx, C, 3, -15, 8, 4.6, mode);
  blush(ctx, 3, -9, 14, 4);
  // miệng
  ctx.beginPath();
  if (gold) ctx.ellipse(3, -6, 2.6, 3.4, 0, 0, TAU);
  else ctx.arc(3, -9, 3, 0.15, Math.PI - 0.15);
  ctx.strokeStyle = C(OUTLINE);
  ctx.lineWidth = 2;
  ctx.stroke();
  if (gold) {
    // đồng xu trên đầu + mồ hôi
    ellipsePath(ctx, 0, -38, 9, 9);
    ink(ctx, C("#ffe58a"), 2.4, C(OUTLINE));
    starPath(ctx, 0, -38, 5, 2.2, 5);
    ctx.fillStyle = C("#f2a93c");
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-18, -30);
    ctx.quadraticCurveTo(-23, -22, -18, -20);
    ctx.quadraticCurveTo(-14, -22, -18, -30);
    ctx.fillStyle = "#bfeaff";
    ctx.fill();
  } else {
    // mầm lá
    ctx.beginPath();
    ctx.moveTo(0, -32);
    ctx.quadraticCurveTo(-1, -40, 2, -43);
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(2, -43);
    ctx.quadraticCurveTo(12, -52, 17, -44);
    ctx.quadraticCurveTo(10, -38, 2, -43);
    ink(ctx, C("#5fae4a"), 2.2, C(OUTLINE));
    ctx.beginPath();
    ctx.moveTo(2, -43);
    ctx.quadraticCurveTo(-6, -52, -12, -46);
    ctx.quadraticCurveTo(-6, -40, 2, -43);
    ink(ctx, C("#7fc65c"), 2.2, C(OUTLINE));
  }
}

/* --------------------------------- spore --------------------------------- */

function drawSpore(ctx: Ctx, e: Enemy, C: Col) {
  const wind = e.anim === "windup" ? Math.min(1, e.stateT / 0.5) : 0;
  const walk = e.anim === "move" ? Math.sin(e.animT * 9) : 0;
  const bob = Math.sin(e.animT * 3) * 1.2;
  // chân
  for (const s of [-1, 1]) {
    ellipsePath(ctx, s * 7, -2 - Math.max(0, walk * s) * 3, 5.4, 3.6);
    ink(ctx, C("#e3ccae"), 2.2, C(OUTLINE));
  }
  // thân
  ctx.beginPath();
  roundRectPath(ctx, -12, -25 + bob, 24, 23, 9);
  ink(ctx, C("#f8ead2"), 2.6, C(OUTLINE));
  eyes(ctx, C, 2, -13 + bob, 5.5, 3.6, e.anim === "rest" ? "closed" : eyeMode(e));
  blush(ctx, 2, -8 + bob, 10, 3);
  // mũ nấm (phồng lên khi sắp phun)
  ctx.save();
  ctx.translate(0, -22 + bob);
  ctx.scale(1 + wind * 0.22, 1 + wind * 0.28);
  const cap = mix("#a98ae8", "#ff8fb8", wind * 0.6);
  ctx.beginPath();
  ctx.moveTo(-25, 0);
  ctx.quadraticCurveTo(-27, -25, 0, -29);
  ctx.quadraticCurveTo(27, -25, 25, 0);
  ctx.quadraticCurveTo(0, 6, -25, 0);
  ctx.closePath();
  ink(ctx, C(cap), 2.8, C(OUTLINE));
  ctx.fillStyle = C(lighten(cap, 0.45));
  for (const [x, y, r] of [[-12, -13, 5], [6, -18, 4], [14, -8, 3.4], [-2, -5, 2.8]]) {
    ellipsePath(ctx, x, y, r, r * 0.8);
    ctx.fill();
  }
  ctx.restore();
}

/* ---------------------------------- boar --------------------------------- */

function drawBoar(ctx: Ctx, e: Enemy, C: Col) {
  const run = e.anim === "attack";
  const wind = e.anim === "windup";
  const walk = e.anim === "move" || run ? Math.sin(e.animT * (run ? 26 : 10)) : 0;
  const lean = run ? 0.16 : wind ? -0.12 : 0;
  const body = e.affix === "swift" ? "#8fa0b8" : "#b6845c";
  // chân
  for (const [x, ph] of [[-15, 1], [-6, -1], [10, 1], [19, -1]]) {
    const lift = Math.max(0, walk * ph) * 5;
    const paw = wind && x > 5 ? Math.max(0, Math.sin(e.animT * 16)) * 6 : 0;
    ctx.beginPath();
    roundRectPath(ctx, x - 4, -12 - lift - paw, 8, 13, 3);
    ink(ctx, C(darken(body, 0.25)), 2.2, C(OUTLINE));
  }
  ctx.save();
  ctx.translate(0, -20);
  ctx.rotate(lean);
  // đuôi
  ctx.beginPath();
  ctx.moveTo(-27, -4);
  ctx.quadraticCurveTo(-38, -10, -33, -17);
  ctx.strokeStyle = C(OUTLINE);
  ctx.lineWidth = 3.4;
  ctx.stroke();
  // gai lá trên lưng
  for (let i = 0; i < 5; i++) {
    const x = -20 + i * 9;
    ctx.beginPath();
    ctx.moveTo(x - 6, -15 + Math.abs(i - 2) * 1.6);
    ctx.lineTo(x - 2, -31 + Math.abs(i - 2) * 3);
    ctx.lineTo(x + 5, -15 + Math.abs(i - 2) * 1.6);
    ctx.closePath();
    ink(ctx, C(i % 2 ? "#5fae4a" : "#7fc65c"), 2.2, C(OUTLINE));
  }
  // thân
  ellipsePath(ctx, 0, 0, 29, 20);
  ink(ctx, C(body), 2.8, C(OUTLINE));
  ctx.save();
  ellipsePath(ctx, 0, 0, 29, 20);
  ctx.clip();
  ctx.fillStyle = C(lighten(body, 0.35));
  ellipsePath(ctx, 4, 16, 26, 10);
  ctx.fill();
  ctx.restore();
  // tai
  ctx.beginPath();
  ctx.moveTo(8, -14);
  ctx.lineTo(13, -27);
  ctx.lineTo(20, -13);
  ctx.closePath();
  ink(ctx, C(darken(body, 0.18)), 2.2, C(OUTLINE));
  // mõm
  ellipsePath(ctx, 27, 4, 9, 7.5);
  ink(ctx, C("#f4aaa2"), 2.4, C(OUTLINE));
  ctx.fillStyle = C(OUTLINE);
  ellipsePath(ctx, 29, 2, 1.4, 2.2);
  ctx.fill();
  ellipsePath(ctx, 25, 2, 1.4, 2.2);
  ctx.fill();
  // nanh
  ctx.beginPath();
  ctx.moveTo(20, 9);
  ctx.quadraticCurveTo(24, 2, 27, -3 + 12);
  ctx.quadraticCurveTo(22, 14, 20, 9);
  ink(ctx, C("#fff6e0"), 2, C(OUTLINE));
  eye(ctx, C, 16, -4, 4, e.dead || e.anim === "stun" || e.anim === "rest" ? "dizzy" : "angry");
  ctx.restore();
  if (wind && Math.sin(e.animT * 30) > 0) {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ellipsePath(ctx, 34, -30, 5, 3);
    ctx.fill();
    ellipsePath(ctx, 42, -36, 3, 2);
    ctx.fill();
  }
}

/* ---------------------------------- wisp --------------------------------- */

function drawWisp(ctx: Ctx, e: Enemy, C: Col, time: number) {
  const wind = e.anim === "windup" ? Math.min(1, e.stateT / 0.4) : 0;
  const dash = e.anim === "attack";
  const float = Math.sin(time * 4 + e.seed) * 4;
  ctx.translate(0, -30 + float);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  drawGlow(ctx, 0, 0, 44 + wind * 22, "#7ef0ff", 0.55 + wind * 0.4);
  ctx.restore();
  if (wind) ctx.translate(Math.sin(time * 60) * 2 * wind, 0);
  ctx.scale(dash ? 1.35 : 1, dash ? 0.8 : 1);
  const base = mix(e.affix === "volatile" ? "#ffb26b" : "#8ff0f0", "#ffffff", wind * 0.7);
  // đuôi lửa
  const f = (ph: number) => Math.sin(time * 9 + ph + e.seed) * 4;
  ctx.beginPath();
  ctx.moveTo(-15, 2);
  ctx.quadraticCurveTo(-20, -14, -9 + f(0), -27);
  ctx.quadraticCurveTo(-6, -17, -2, -19);
  ctx.quadraticCurveTo(-3, -30, 4 + f(1), -38);
  ctx.quadraticCurveTo(6, -24, 9, -21);
  ctx.quadraticCurveTo(12, -26, 14 + f(2), -30);
  ctx.quadraticCurveTo(20, -12, 15, 2);
  ctx.quadraticCurveTo(12, 16, 0, 16);
  ctx.quadraticCurveTo(-12, 16, -15, 2);
  ctx.closePath();
  ink(ctx, C(base), 2.6, C(OUTLINE));
  ellipsePath(ctx, 0, 3, 9.5, 9);
  ctx.fillStyle = C(lighten(base, 0.6));
  ctx.fill();
  eyes(ctx, C, 1, 1, 5, 3.2, eyeMode(e));
  ctx.beginPath();
  ctx.arc(1, 7, 2, 0, Math.PI);
  ctx.strokeStyle = C(OUTLINE);
  ctx.lineWidth = 1.8;
  ctx.stroke();
}

/* --------------------------------- fairy --------------------------------- */

function drawFairy(ctx: Ctx, e: Enemy, C: Col, time: number) {
  const cast = e.anim === "cast";
  const float = Math.sin(time * 3.4 + e.seed) * 4;
  ctx.translate(0, -32 + float);
  if (cast) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, 0, -6, 46, "#7ee08a", 0.4 + Math.sin(time * 14) * 0.15);
    ctx.restore();
  }
  // cánh
  const flap = 0.55 + Math.abs(Math.sin(time * 22 + e.seed)) * 0.45;
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.scale(s * flap, 1);
    ellipsePath(ctx, 14, -12, 13, 8, -0.5);
    ctx.fillStyle = "rgba(220,250,255,0.8)";
    ctx.fill();
    ctx.strokeStyle = C("#8fc7d8");
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ellipsePath(ctx, 11, -1, 8, 5, 0.5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // váy lá
  ctx.beginPath();
  ctx.moveTo(-6, -8);
  ctx.lineTo(-11, 8);
  ctx.quadraticCurveTo(-6, 5, -4, 10);
  ctx.quadraticCurveTo(0, 5, 4, 10);
  ctx.quadraticCurveTo(6, 5, 11, 8);
  ctx.lineTo(6, -8);
  ctx.closePath();
  ink(ctx, C("#8fd06c"), 2.2, C(OUTLINE));
  // tay + đũa phép
  const ay = cast ? -20 : -4;
  ctx.beginPath();
  ctx.moveTo(6, -6);
  ctx.lineTo(13, ay);
  ctx.strokeStyle = C(OUTLINE);
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = C("#fde0c4");
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(13, ay);
  ctx.lineTo(18, ay - 12);
  ctx.strokeStyle = C("#9a6a48");
  ctx.lineWidth = 2.4;
  ctx.stroke();
  starPath(ctx, 18, ay - 14, 6, 2.6, 5);
  ink(ctx, C("#ffe58a"), 1.8, C(OUTLINE));
  // đầu
  ellipsePath(ctx, 0, -18, 11.5, 10.5);
  ink(ctx, C("#fde0c4"), 2.4, C(OUTLINE));
  eyes(ctx, C, 1, -17, 4.6, 3, e.dead || e.anim === "stun" ? "dizzy" : cast ? "happy" : "open");
  blush(ctx, 1, -13, 8, 2.6);
  // mũ hoa
  for (let i = 0; i < 5; i++) {
    const a = Math.PI + (i / 4) * Math.PI;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * 9, -24 + Math.sin(a) * 6, 7, 4.6, a + Math.PI / 2, 0, TAU);
    ink(ctx, C(i % 2 ? "#ff9ab8" : "#ffc2d6"), 2, C(OUTLINE));
  }
  ellipsePath(ctx, 0, -29, 4, 3);
  ink(ctx, C("#ffe58a"), 1.8, C(OUTLINE));
}

/* --------------------------------- brute --------------------------------- */

function drawBrute(ctx: Ctx, e: Enemy, C: Col) {
  const wind = e.anim === "windup" ? clamp(e.stateT / 0.7, 0, 1) : 0;
  const hit = e.anim === "attack";
  const walk = e.anim === "move" ? Math.sin(e.animT * 6) : 0;
  const bark = e.affix === "bulwark" ? "#8f8a78" : "#9a6a48";
  ctx.rotate(walk * 0.04);
  // chân
  for (const s of [-1, 1]) {
    ctx.beginPath();
    roundRectPath(ctx, s * 15 - 9, -14 - Math.max(0, walk * s) * 4, 18, 16, 5);
    ink(ctx, C(darken(bark, 0.2)), 2.6, C(OUTLINE));
  }
  // tay sau
  const armY = hit ? 8 : -18 - wind * 58;
  const armX = hit ? 34 : 30 - wind * 8;
  const arm = (s: number) => {
    ctx.beginPath();
    ctx.moveTo(s * 24, -46);
    ctx.quadraticCurveTo(s * 44, -44 - wind * 30, s * armX, armY - 8);
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = 19;
    ctx.stroke();
    ctx.strokeStyle = C(darken(bark, 0.08));
    ctx.lineWidth = 14;
    ctx.stroke();
    ellipsePath(ctx, s * armX, armY - 6, 14, 13);
    ink(ctx, C(bark), 2.6, C(OUTLINE));
    ctx.strokeStyle = C(darken(bark, 0.3));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(s * armX, armY - 6, 7, 0.4, 2.6);
    ctx.stroke();
  };
  arm(-1);
  // thân khúc gỗ
  ctx.beginPath();
  roundRectPath(ctx, -27, -70, 54, 62, 12);
  ink(ctx, C(bark), 3, C(OUTLINE));
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, -27, -70, 54, 62, 12);
  ctx.clip();
  ctx.fillStyle = C(darken(bark, 0.2));
  ctx.fillRect(10, -74, 22, 70);
  ctx.strokeStyle = C(darken(bark, 0.34));
  ctx.lineWidth = 2.2;
  for (const x of [-16, -4, 14]) {
    ctx.beginPath();
    ctx.moveTo(x, -18);
    ctx.quadraticCurveTo(x + 3, -12, x, -6);
    ctx.stroke();
  }
  ctx.restore();
  // mặt: hốc mắt phát sáng
  ellipsePath(ctx, -9, -44, 6.4, 7.4);
  ctx.fillStyle = C("#3b2420");
  ctx.fill();
  ellipsePath(ctx, 11, -44, 6.4, 7.4);
  ctx.fill();
  const g = e.anim === "stun" || e.dead ? "#8a7a6a" : wind || hit ? "#ff8a4a" : "#ffe86b";
  ellipsePath(ctx, -8, -44, 3, 3.6);
  ctx.fillStyle = C(g);
  ctx.fill();
  ellipsePath(ctx, 12, -44, 3, 3.6);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-10, -28);
  ctx.lineTo(-5, -24);
  ctx.lineTo(0, -28);
  ctx.lineTo(5, -24);
  ctx.lineTo(11, -28);
  ctx.strokeStyle = C("#3b2420");
  ctx.lineWidth = 2.6;
  ctx.stroke();
  // mặt cắt + lá
  ellipsePath(ctx, 0, -70, 27, 9);
  ink(ctx, C("#edc892"), 2.8, C(OUTLINE));
  ellipsePath(ctx, 0, -70, 15, 4.6);
  ctx.strokeStyle = C("#c99a62");
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const [x, r, c] of [[-14, 12, "#7fc65c"], [2, 14, "#8fd06c"], [16, 10, "#5fae4a"]] as const) {
    ctx.beginPath();
    ctx.arc(x, -76, r, Math.PI, 0);
    ctx.closePath();
    ink(ctx, C(c), 2.4, C(OUTLINE));
  }
  arm(1);
}

/* ------------------------------ thorn knight ----------------------------- */

function drawThornKnight(ctx: Ctx, e: Enemy, C: Col) {
  const wind = e.state === "windup" ? clamp(e.stateT / 0.6, 0, 1) : 0;
  const thrust = e.state === "attack";
  const spin = e.state === "windup2" || e.state === "attack2";
  const walk = e.anim === "move" ? Math.sin(e.animT * 9) : 0;
  const steel = "#6f9a88";
  ctx.rotate(thrust ? 0.2 : -wind * 0.14);
  // áo choàng
  ctx.beginPath();
  ctx.moveTo(-10, -44);
  ctx.quadraticCurveTo(-30 - (thrust ? 16 : 0), -30, -24 - (thrust ? 20 : 0), -6);
  ctx.quadraticCurveTo(-14, -12, -6, -8);
  ctx.closePath();
  ink(ctx, C("#4f8f52"), 2.6, C(OUTLINE));
  // chân
  for (const s of [-1, 1]) {
    ctx.beginPath();
    roundRectPath(ctx, s * 8 - 6, -16 - Math.max(0, walk * s) * 4, 12, 17, 4);
    ink(ctx, C(darken(steel, 0.25)), 2.4, C(OUTLINE));
  }
  // thân giáp
  ctx.beginPath();
  roundRectPath(ctx, -15, -44, 30, 32, 9);
  ink(ctx, C(steel), 2.8, C(OUTLINE));
  ctx.fillStyle = C(lighten(steel, 0.4));
  ellipsePath(ctx, -5, -34, 5, 8);
  ctx.fill();
  // dây gai quấn
  ctx.beginPath();
  ctx.moveTo(-15, -22);
  ctx.quadraticCurveTo(0, -30, 15, -20);
  ctx.strokeStyle = C("#5fae4a");
  ctx.lineWidth = 3.4;
  ctx.stroke();
  // mũ trụ
  ellipsePath(ctx, 1, -57, 18, 16);
  ink(ctx, C(steel), 2.8, C(OUTLINE));
  ctx.fillStyle = C(lighten(steel, 0.4));
  ellipsePath(ctx, -6, -65, 6, 4, -0.4);
  ctx.fill();
  ctx.beginPath();
  roundRectPath(ctx, -4, -62, 24, 9, 4);
  ctx.fillStyle = C("#2f2a3a");
  ctx.fill();
  const glow = e.anim === "stun" || e.dead ? "#7a8a8a" : wind || thrust || spin ? "#ff7a5c" : "#c6e86f";
  ellipsePath(ctx, 5, -57.5, 2.6, 2.6);
  ctx.fillStyle = C(glow);
  ctx.fill();
  ellipsePath(ctx, 14, -57.5, 2.6, 2.6);
  ctx.fill();
  // mào gai
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(-12 + i * 6, -69 - i * 0.6);
    ctx.lineTo(-18 + i * 7, -86 + i * 3);
    ctx.lineTo(-5 + i * 6, -71);
    ctx.closePath();
    ink(ctx, C(i % 2 ? "#7fc65c" : "#5fae4a"), 2.2, C(OUTLINE));
  }
  // khiên lá
  ctx.beginPath();
  ctx.moveTo(-22, -42);
  ctx.quadraticCurveTo(-32, -30, -22, -14);
  ctx.quadraticCurveTo(-10, -28, -22, -42);
  ink(ctx, C("#7fc65c"), 2.4, C(OUTLINE));
  // thương
  ctx.save();
  ctx.translate(12, -30);
  if (spin) ctx.rotate(e.stateT * 16);
  else ctx.rotate(thrust ? 0 : -0.5 + wind * 0.5);
  const reach = thrust ? 14 : -wind * 14;
  ctx.beginPath();
  roundRectPath(ctx, -26 + reach, -2.5, 66, 5, 2);
  ink(ctx, C("#8a5a3c"), 2.2, C(OUTLINE));
  ctx.beginPath();
  ctx.moveTo(38 + reach, -7);
  ctx.lineTo(62 + reach, 0);
  ctx.lineTo(38 + reach, 7);
  ctx.closePath();
  ink(ctx, C("#dfe6f0"), 2.4, C(OUTLINE));
  ctx.beginPath();
  ctx.moveTo(34 + reach, -8);
  ctx.lineTo(38 + reach, 0);
  ctx.lineTo(34 + reach, 8);
  ctx.strokeStyle = C("#5fae4a");
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
  // tay cầm
  ellipsePath(ctx, 13, -30, 5.5, 5.5);
  ink(ctx, C(darken(steel, 0.15)), 2.2, C(OUTLINE));
}

/* ------------------------------- sporecaster ----------------------------- */

function drawSporecaster(ctx: Ctx, e: Enemy, C: Col, time: number) {
  const cast = e.anim === "cast" || e.anim === "windup";
  const k = cast ? clamp(e.stateT / 0.5, 0, 1) : 0;
  const bob = Math.sin(e.animT * 2.4) * 1.6;
  const robe = "#8a72c0";
  // áo choàng
  ctx.beginPath();
  ctx.moveTo(-14, -48 + bob);
  ctx.quadraticCurveTo(-28, -20, -24, 0);
  ctx.quadraticCurveTo(-12, 5, 0, 0);
  ctx.quadraticCurveTo(12, 5, 24, 0);
  ctx.quadraticCurveTo(28, -20, 14, -48 + bob);
  ctx.closePath();
  ink(ctx, C(robe), 2.8, C(OUTLINE));
  ctx.fillStyle = C(darken(robe, 0.22));
  ctx.beginPath();
  ctx.moveTo(6, -46 + bob);
  ctx.quadraticCurveTo(24, -20, 22, 0);
  ctx.lineTo(10, 2);
  ctx.quadraticCurveTo(14, -22, 6, -46 + bob);
  ctx.fill();
  ctx.strokeStyle = C("#ffe58a");
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-22, -6);
  ctx.quadraticCurveTo(0, 0, 22, -6);
  ctx.stroke();
  // mặt trong bóng mũ
  ellipsePath(ctx, 1, -50 + bob, 14, 12);
  ink(ctx, C("#f1e2d0"), 2.6, C(OUTLINE));
  const g = e.anim === "stun" || e.dead ? "dizzy" : "glow";
  eyes(ctx, C, 3, -51 + bob, 5.5, 3.4, g, cast ? "#ff8fd0" : "#b8f6ff");
  // râu rêu
  ctx.beginPath();
  ctx.moveTo(-9, -44 + bob);
  ctx.quadraticCurveTo(-6, -26, 2, -24 + bob);
  ctx.quadraticCurveTo(12, -28, 13, -44 + bob);
  ctx.quadraticCurveTo(2, -40, -9, -44 + bob);
  ink(ctx, C("#bfe6a0"), 2.2, C(OUTLINE));
  // mũ nấm cong như mũ phù thuỷ
  const cap = "#5cc4b6";
  ctx.beginPath();
  ctx.moveTo(-32, -54 + bob);
  ctx.quadraticCurveTo(-26, -78, -6, -86 + bob);
  ctx.quadraticCurveTo(4, -102, 24, -100 + bob);
  ctx.quadraticCurveTo(14, -90, 18, -80 + bob);
  ctx.quadraticCurveTo(32, -72, 34, -54 + bob);
  ctx.quadraticCurveTo(0, -46, -32, -54 + bob);
  ctx.closePath();
  ink(ctx, C(cap), 2.8, C(OUTLINE));
  ctx.fillStyle = C("#fff0a8");
  for (const [x, y, r] of [[-16, -66, 5], [4, -76, 4], [18, -62, 4.4], [12, -94, 3]]) {
    ellipsePath(ctx, x, y + bob, r, r * 0.8);
    ctx.fill();
  }
  // trượng + cầu bào tử
  const sx = 26;
  const sy = -30 - k * 22 + bob;
  ctx.beginPath();
  ctx.moveTo(sx - 4, 0);
  ctx.lineTo(sx + 2, sy - 34);
  ctx.strokeStyle = C(OUTLINE);
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = C("#9a6a48");
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  drawGlow(ctx, sx + 2, sy - 40, 22 + k * 20, "#c79bff", 0.5 + k * 0.4 + Math.sin(time * 8) * 0.1);
  ctx.restore();
  ellipsePath(ctx, sx + 2, sy - 40, 8 + k * 2, 8 + k * 2);
  ink(ctx, C("#c79bff"), 2.4, C(OUTLINE));
  ellipsePath(ctx, sx, sy - 43, 2.6, 2.6);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ellipsePath(ctx, 22, -34 - k * 14 + bob, 5.5, 5.5);
  ink(ctx, C("#f1e2d0"), 2.2, C(OUTLINE));
}

/* -------------------------------- vua slime ------------------------------ */

function drawKingSlime(ctx: Ctx, e: Enemy, C: Col, time: number) {
  let sx = 1;
  let sy = 1;
  if (e.anim === "windup") {
    const k = Math.min(1, e.stateT / 0.3);
    sx = 1 + 0.26 * k + Math.sin(time * 50) * 0.015;
    sy = 1 - 0.3 * k;
  } else if (e.anim === "air") {
    const u = clamp(e.stateT / (e.mem.air || 1), 0, 1);
    sx = u < 0.5 ? 0.86 : 0.94;
    sy = u < 0.5 ? 1.22 : 1.1;
  } else if (e.anim === "rest") {
    const k = Math.max(0, 1 - e.stateT * 2.4);
    sx = 1.08 + k * 0.28;
    sy = 0.92 - k * 0.3;
  } else if (e.anim === "cast") {
    sx = 1 + Math.sin(time * 24) * 0.03;
    sy = 1.04 - Math.sin(time * 24) * 0.03;
  } else {
    const hop = (e.animT * 1.6) % 1;
    const k = hop < 0.6 ? Math.sin((hop / 0.6) * Math.PI) : 0;
    sx = 1 - k * 0.08;
    sy = 1 + k * 0.1;
    ctx.translate(0, -k * 14);
  }
  ctx.scale(sx, sy);
  const p2 = e.phase >= 1;
  const base = p2 ? "#c9d94e" : "#7fd65e";
  slimeBody(ctx, C, 62, 96, base);
  // bong bóng bên trong
  ctx.fillStyle = "rgba(255,255,255,0.3)";
  for (const [x, y, r] of [[-34, -30, 7], [36, -44, 9], [20, -18, 5], [-18, -62, 5]]) {
    ellipsePath(ctx, x, y + Math.sin(time * 2 + x) * 3, r, r);
    ctx.fill();
  }
  const mode = e.dead ? "dizzy" : e.anim === "rest" && e.stateT < 0.5 ? "dizzy" : p2 || e.anim === "windup" || e.anim === "air" ? "angry" : "open";
  eyes(ctx, C, 6, -50, 22, 11, mode);
  blush(ctx, 6, -34, 40, 9);
  // miệng
  ctx.beginPath();
  if (e.anim === "cast") {
    ctx.ellipse(6, -24, 12, 10, 0, 0, TAU);
    ctx.fillStyle = C("#5a2a3a");
    ctx.fill();
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = 2.8;
    ctx.stroke();
  } else {
    ctx.arc(6, p2 ? -22 : -30, 10, p2 ? Math.PI + 0.3 : 0.2, p2 ? TAU - 0.3 : Math.PI - 0.2);
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  // vương miện
  ctx.save();
  ctx.translate(0, -94);
  ctx.rotate(-0.08);
  ctx.beginPath();
  ctx.moveTo(-30, 4);
  ctx.lineTo(-34, -24);
  ctx.lineTo(-18, -10);
  ctx.lineTo(-8, -32);
  ctx.lineTo(2, -10);
  ctx.lineTo(14, -32);
  ctx.lineTo(22, -10);
  ctx.lineTo(36, -24);
  ctx.lineTo(32, 4);
  ctx.quadraticCurveTo(0, 12, -30, 4);
  ctx.closePath();
  ink(ctx, C("#f8c84a"), 3, C(OUTLINE));
  ctx.fillStyle = C("#ffe58a");
  ctx.fillRect(-26, -4, 52, 4);
  for (const [x, c] of [[-16, "#ff7f8f"], [2, "#7ee0ff"], [20, "#c9a0ff"]] as const) {
    ellipsePath(ctx, x, 2, 4.4, 4.4);
    ink(ctx, C(c), 2, C(OUTLINE));
  }
  for (const x of [-34, -8, 14, 36]) {
    ellipsePath(ctx, x, x === -8 || x === 14 ? -33 : -25, 3.6, 3.6);
    ink(ctx, C("#fff3b0"), 1.8, C(OUTLINE));
  }
  ctx.restore();
}

/* --------------------------------- treant -------------------------------- */

function drawTreant(ctx: Ctx, e: Enemy, C: Col, time: number) {
  const p2 = e.phase >= 1;
  const tired = e.state === "tired";
  const wind = e.anim === "windup" ? clamp(e.stateT / 0.8, 0, 1) : 0;
  const slam = e.anim === "attack";
  const cast = e.anim === "cast";
  const sway = Math.sin(time * 1.4) * 0.015 + (e.anim === "move" ? Math.sin(e.animT * 4) * 0.02 : 0);
  const bark = "#8f6444";
  const leaf = p2 ? "#f0a44c" : "#6fbf5a";
  ctx.rotate(sway + (tired ? 0.07 : 0));
  // rễ
  for (const [x, w] of [[-58, 30], [-24, 26], [22, 28], [58, 30]]) {
    ctx.beginPath();
    ctx.moveTo(x - w * 0.5, -22);
    ctx.quadraticCurveTo(x - w * 0.8, -2, x - w, 4);
    ctx.quadraticCurveTo(x, 12, x + w, 4);
    ctx.quadraticCurveTo(x + w * 0.8, -2, x + w * 0.5, -22);
    ctx.closePath();
    ink(ctx, C(darken(bark, 0.16)), 3, C(OUTLINE));
  }
  // tay (cành to + nắm đấm gỗ)
  const lift = cast ? 0.7 : wind;
  const arm = (s: number) => {
    const hx = s * (86 + (slam ? 10 : 0) - lift * 14);
    const hy = slam ? -16 : tired ? -14 : -46 - lift * 130 + Math.sin(time * 2 + s) * 3;
    ctx.beginPath();
    ctx.moveTo(s * 50, -112);
    ctx.quadraticCurveTo(s * (104 - lift * 10), -120 - lift * 40, hx, hy - 14);
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = 34;
    ctx.stroke();
    ctx.strokeStyle = C(darken(bark, 0.06));
    ctx.lineWidth = 28;
    ctx.stroke();
    ellipsePath(ctx, hx, hy - 8, 28, 26);
    ink(ctx, C(bark), 3.2, C(OUTLINE));
    ctx.strokeStyle = C(darken(bark, 0.32));
    ctx.lineWidth = 2.6;
    for (const dx of [-10, 0, 10]) {
      ctx.beginPath();
      ctx.moveTo(hx + dx, hy + 4);
      ctx.lineTo(hx + dx, hy + 14);
      ctx.stroke();
    }
    // lá trên vai
    ctx.beginPath();
    ctx.arc(s * 62, -128, 16, Math.PI, 0);
    ctx.closePath();
    ink(ctx, C(leaf), 2.6, C(OUTLINE));
  };
  arm(-1);
  // thân
  const trunk = [-62, -8, -58, -70, -48, -130, -34, -160, 34, -160, 48, -130, 58, -70, 62, -8, 0, 4];
  blobPath(ctx, trunk, true, 0.4);
  ink(ctx, C(bark), 3.4, C(OUTLINE));
  ctx.save();
  blobPath(ctx, trunk, true, 0.4);
  ctx.clip();
  ctx.fillStyle = C(darken(bark, 0.2));
  ctx.fillRect(22, -170, 60, 190);
  ctx.fillStyle = C(lighten(bark, 0.22));
  ctx.fillRect(-64, -170, 14, 190);
  ctx.strokeStyle = C(darken(bark, 0.34));
  ctx.lineWidth = 3;
  for (const [x, y] of [[-36, -36], [-12, -22], [18, -40], [40, -24], [-30, -140], [30, -146]]) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 5, y + 10, x, y + 22);
    ctx.stroke();
  }
  ctx.restore();
  // mặt
  const eyeCol = e.dead || tired ? "#6a5a4a" : p2 ? "#ff6a4a" : "#ffd75e";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 34, -112);
    ctx.quadraticCurveTo(s * 20, -122 - (p2 ? 6 : 0), s * 8, -106 + (p2 ? 8 : 0));
    ctx.quadraticCurveTo(s * 20, -90, s * 34, -98);
    ctx.closePath();
    ctx.fillStyle = C("#3b2420");
    ctx.fill();
    if (tired) {
      ctx.beginPath();
      ctx.moveTo(s * 14, -104);
      ctx.lineTo(s * 30, -104);
      ctx.strokeStyle = C("#c9a57a");
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, s * 22, -105, 22, eyeCol, 0.5);
      ctx.restore();
      ellipsePath(ctx, s * 22, -105, 6, 7);
      ctx.fillStyle = C(eyeCol);
      ctx.fill();
    }
  }
  ctx.beginPath();
  if (cast || slam || wind > 0.3) {
    ctx.ellipse(0, -66, 20, 16, 0, 0, TAU);
    ctx.fillStyle = C("#3b2420");
    ctx.fill();
  } else {
    ctx.moveTo(-22, -70);
    ctx.lineTo(-11, -60);
    ctx.lineTo(0, -70);
    ctx.lineTo(11, -60);
    ctx.lineTo(22, -70);
    ctx.strokeStyle = C("#3b2420");
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  // nấm trên thân
  ctx.beginPath();
  ctx.arc(-50, -52, 11, Math.PI, 0);
  ctx.closePath();
  ink(ctx, C("#f27f6c"), 2.4, C(OUTLINE));
  ctx.beginPath();
  ctx.arc(52, -86, 9, Math.PI, 0);
  ctx.closePath();
  ink(ctx, C("#a98ae8"), 2.4, C(OUTLINE));
  // tán lá
  const shake = cast ? Math.sin(time * 40) * 3 : 0;
  const cs: [number, number, number][] = [
    [0, -196, 62],
    [-58, -176, 44],
    [58, -176, 44],
    [-32, -226, 40],
    [34, -228, 40],
    [-88, -150, 28],
    [88, -150, 28],
    [0, -250, 30],
  ];
  ctx.strokeStyle = C(OUTLINE);
  ctx.lineWidth = 6.4;
  for (const [x, y, r] of cs) {
    ctx.beginPath();
    ctx.arc(x + shake, y, r, 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = C(leaf);
  for (const [x, y, r] of cs) {
    ctx.beginPath();
    ctx.arc(x + shake, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = C(lighten(leaf, 0.32));
  for (const [x, y, r] of [[-22, -224, 26], [-62, -188, 18], [40, -214, 16]]) {
    ellipsePath(ctx, x + shake, y, r, r * 0.6, -0.3);
    ctx.fill();
  }
  ctx.fillStyle = C(darken(leaf, 0.2));
  for (const [x, y, r] of [[20, -162, 40], [-50, -150, 22], [74, -146, 20]]) {
    ellipsePath(ctx, x + shake, y, r, r * 0.4);
    ctx.fill();
  }
  // quả / hoa trên tán
  for (const [x, y] of [[-40, -200], [30, -186], [0, -236], [66, -168], [-70, -160]]) {
    ellipsePath(ctx, x + shake, y, 5, 5);
    ink(ctx, C(p2 ? "#ff6a4a" : "#ff9ab8"), 2, C(OUTLINE));
  }
  arm(1);
}

/* ---------------------------------- nyx ---------------------------------- */

function drawNyx(ctx: Ctx, e: Enemy, C: Col, time: number) {
  const ph = e.phase;
  const dash = e.anim === "attack";
  const cast = e.anim === "cast";
  const rest = e.anim === "rest";
  const wingA = ["#9a7be6", "#b07be6", "#e0609a"][ph];
  const wingB = ["#ffb8e0", "#ff9ad5", "#ffd75e"][ph];
  const flap = dash ? 0.45 : rest ? 0.82 + Math.sin(time * 3) * 0.06 : 0.72 + Math.sin(time * (cast ? 11 : 6.5)) * 0.26;
  ctx.translate(0, rest ? -40 : -62);
  ctx.rotate(dash ? 0.3 : 0);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  drawGlow(ctx, 0, -30, 150 + ph * 20, wingA, 0.3 + ph * 0.08 + (cast ? 0.15 : 0));
  ctx.restore();
  // cánh
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.scale(s * flap, 1);
    // cánh dưới
    ctx.beginPath();
    ctx.moveTo(6, -22);
    ctx.quadraticCurveTo(64, -18, 78, 22);
    ctx.quadraticCurveTo(72, 44, 54, 40);
    ctx.quadraticCurveTo(50, 56, 34, 46);
    ctx.quadraticCurveTo(14, 30, 6, -4);
    ctx.closePath();
    ink(ctx, C(darken(wingA, 0.12)), 3, C(OUTLINE));
    ellipsePath(ctx, 48, 18, 13, 13);
    ctx.fillStyle = C(wingB);
    ctx.fill();
    // cánh trên
    ctx.beginPath();
    ctx.moveTo(6, -30);
    ctx.quadraticCurveTo(40, -112, 112, -116);
    ctx.quadraticCurveTo(132, -96, 122, -70);
    ctx.quadraticCurveTo(134, -52, 116, -36);
    ctx.quadraticCurveTo(118, -16, 96, -12);
    ctx.quadraticCurveTo(50, -6, 6, -18);
    ctx.closePath();
    ink(ctx, C(wingA), 3.2, C(OUTLINE));
    ctx.save();
    ctx.clip();
    ctx.fillStyle = C(lighten(wingA, 0.32));
    ellipsePath(ctx, 56, -86, 50, 18, -0.5);
    ctx.fill();
    ctx.fillStyle = C(wingB);
    ellipsePath(ctx, 122, -60, 22, 70, 0.1);
    ctx.fill();
    ctx.restore();
    // mắt bướm
    ellipsePath(ctx, 84, -66, 21, 21);
    ink(ctx, C("#2f2350"), 2.6, C(OUTLINE));
    ellipsePath(ctx, 84, -66, 13, 13);
    ctx.fillStyle = C(wingB);
    ctx.fill();
    ellipsePath(ctx, 84, -66, 6, 6);
    ctx.fillStyle = C("#ffffff");
    ctx.fill();
    // gân cánh
    ctx.strokeStyle = C(darken(wingA, 0.3));
    ctx.lineWidth = 2;
    for (const [x, y] of [[100, -108], [118, -78], [108, -40]]) {
      ctx.beginPath();
      ctx.moveTo(10, -26);
      ctx.quadraticCurveTo(x * 0.5, y * 0.7, x, y);
      ctx.stroke();
    }
    ctx.restore();
  }
  // váy tan vào sương rift
  const tail = Math.sin(time * 3) * 5;
  ctx.beginPath();
  ctx.moveTo(-15, -22);
  ctx.quadraticCurveTo(-28, 14, -18 + tail, 44);
  ctx.quadraticCurveTo(-10, 34, -6 + tail * 0.5, 54);
  ctx.quadraticCurveTo(0, 38, 6 - tail * 0.5, 56);
  ctx.quadraticCurveTo(12, 36, 20 - tail, 42);
  ctx.quadraticCurveTo(28, 14, 15, -22);
  ctx.closePath();
  ink(ctx, C("#4a3a7c"), 3, C(OUTLINE));
  ctx.fillStyle = C("#6a54a8");
  ctx.beginPath();
  ctx.moveTo(-10, -20);
  ctx.quadraticCurveTo(-18, 10, -10, 36);
  ctx.quadraticCurveTo(-2, 10, -2, -20);
  ctx.fill();
  for (const [x, y] of [[-8, 4], [8, 14], [0, 28]]) sparkle(ctx, x, y, 3.4, "#ffe9a8", time + x);
  // tay
  const ay = cast ? -62 : -14;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 13, -32);
    ctx.quadraticCurveTo(s * 26, -30, s * (cast ? 30 : 22), ay);
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = C("#efe0ff");
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  if (cast) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, 0, -92, 40, wingB, 0.8);
    ctx.restore();
    sparkle(ctx, 0, -92, 12 + Math.sin(time * 20) * 3, "#ffffff", time * 3);
  }
  // cổ lông
  for (const [x, r] of [[-13, 9], [0, 11], [13, 9]]) {
    ellipsePath(ctx, x, -32, r, r * 0.8);
    ink(ctx, C("#fbf3ff"), 2.4, C(OUTLINE));
  }
  // tóc sau
  ctx.beginPath();
  ctx.moveTo(-23, -58);
  ctx.quadraticCurveTo(-34, -30, -26, -8);
  ctx.quadraticCurveTo(-14, -22, -12, -40);
  ctx.lineTo(12, -40);
  ctx.quadraticCurveTo(14, -22, 26, -8);
  ctx.quadraticCurveTo(34, -30, 23, -58);
  ctx.closePath();
  ink(ctx, C("#e9dcff"), 2.8, C(OUTLINE));
  // đầu
  ellipsePath(ctx, 0, -58, 23, 21);
  ink(ctx, C("#f6eaff"), 3, C(OUTLINE));
  // tóc mái
  ctx.beginPath();
  ctx.moveTo(-23, -58);
  ctx.quadraticCurveTo(-24, -84, 0, -82);
  ctx.quadraticCurveTo(24, -84, 23, -58);
  ctx.quadraticCurveTo(16, -70, 8, -66);
  ctx.quadraticCurveTo(2, -74, -6, -66);
  ctx.quadraticCurveTo(-14, -72, -23, -58);
  ctx.closePath();
  ink(ctx, C("#e9dcff"), 2.8, C(OUTLINE));
  // mắt
  const em = e.dead ? "dizzy" : rest ? "closed" : "glow";
  eyes(ctx, C, 0, -55, 9.5, 5.4, em, ["#c9a0ff", "#ff9ad5", "#ff5a7a"][ph]);
  blush(ctx, 0, -48, 14, 4);
  ctx.beginPath();
  ctx.arc(0, -47, 2.6, 0.2, Math.PI - 0.2);
  ctx.strokeStyle = C(OUTLINE);
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // râu bướm
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 8, -78);
    ctx.quadraticCurveTo(s * 14, -104, s * 30, -108 + Math.sin(time * 4 + s) * 3);
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = 3;
    ctx.stroke();
    ellipsePath(ctx, s * 31, -108 + Math.sin(time * 4 + s) * 3, 5, 5);
    ink(ctx, C(wingB), 2, C(OUTLINE));
  }
  // vương miện
  ctx.beginPath();
  ctx.moveTo(-12, -78);
  ctx.lineTo(-13, -90);
  ctx.lineTo(-6, -84);
  ctx.lineTo(0, -95);
  ctx.lineTo(6, -84);
  ctx.lineTo(13, -90);
  ctx.lineTo(12, -78);
  ctx.closePath();
  ink(ctx, C("#f8c84a"), 2.4, C(OUTLINE));
  ellipsePath(ctx, 0, -82, 2.8, 2.8);
  ctx.fillStyle = C("#ff7ab8");
  ctx.fill();
}

/* --------------------------------- dummy --------------------------------- */

function drawDummy(ctx: Ctx, e: Enemy, C: Col, time: number) {
  const wob = Math.sin(time * 26) * e.hitFlash * 0.16;
  ctx.beginPath();
  roundRectPath(ctx, -4, -30, 8, 32, 3);
  ink(ctx, C("#8a5a3c"), 2.6, C(OUTLINE));
  ctx.translate(0, -26);
  ctx.rotate(wob);
  // tay ngang
  ctx.beginPath();
  roundRectPath(ctx, -30, -24, 60, 7, 3);
  ink(ctx, C("#9a6a48"), 2.6, C(OUTLINE));
  for (const s of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(s * 30, -20);
      ctx.lineTo(s * 40, -20 + i * 7);
      ctx.strokeStyle = C("#e8c876");
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  // thân bao rơm
  ctx.beginPath();
  roundRectPath(ctx, -17, -32, 34, 36, 10);
  ink(ctx, C("#edd28a"), 2.8, C(OUTLINE));
  ctx.strokeStyle = C("#c9a650");
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-17, -2);
  ctx.lineTo(17, -2);
  ctx.stroke();
  ellipsePath(ctx, 0, -15, 10, 10);
  ink(ctx, C("#ffffff"), 2.2, C(OUTLINE));
  ellipsePath(ctx, 0, -15, 6, 6);
  ctx.fillStyle = C("#ff7f8f");
  ctx.fill();
  ellipsePath(ctx, 0, -15, 2.4, 2.4);
  ctx.fillStyle = C("#ffffff");
  ctx.fill();
  // đầu + xô
  ellipsePath(ctx, 0, -42, 13, 12);
  ink(ctx, C("#edd28a"), 2.8, C(OUTLINE));
  eyes(ctx, C, 0, -41, 5, 2.6, e.hitFlash > 0.3 ? "dizzy" : "closed");
  ctx.beginPath();
  ctx.moveTo(-13, -48);
  ctx.lineTo(-10, -64);
  ctx.lineTo(10, -64);
  ctx.lineTo(13, -48);
  ctx.closePath();
  ink(ctx, C("#aab0c0"), 2.6, C(OUTLINE));
  ctx.fillStyle = C("#d6dbe6");
  ctx.fillRect(-9, -62, 4, 12);
}

/* --------------------------------- public -------------------------------- */

/** Vẽ quái tại gốc (0,0) = điểm chân. Renderer đã translate + lật ngang. */
export function drawMonster(ctx: Ctx, e: Enemy, time: number) {
  const C = colorer(e);
  let s = e.scale;
  if (e.spawnT > 0) s *= ease.outBack(clamp(1 - e.spawnT / (e.boss ? 1 : 0.4), 0, 1));
  if (e.dead) {
    const k = clamp(e.deathT / 0.5, 0, 1);
    s *= 1 + k * 0.25;
    ctx.globalAlpha *= 1 - k;
  }
  ctx.scale(s, s);
  if (e.status.stun > 0 && !e.boss) ctx.rotate(Math.sin(time * 9) * 0.06);
  switch (e.key) {
    case "slime":
      return drawSlime(ctx, e, C, false);
    case "gold_slime":
      return drawSlime(ctx, e, C, true);
    case "spore":
      return drawSpore(ctx, e, C);
    case "boar":
      return drawBoar(ctx, e, C);
    case "wisp":
      return drawWisp(ctx, e, C, time);
    case "fairy":
      return drawFairy(ctx, e, C, time);
    case "brute":
      return drawBrute(ctx, e, C);
    case "thorn_knight":
      return drawThornKnight(ctx, e, C);
    case "sporecaster":
      return drawSporecaster(ctx, e, C, time);
    case "king_slime":
      return drawKingSlime(ctx, e, C, time);
    case "treant":
      return drawTreant(ctx, e, C, time);
    case "nyx":
      return drawNyx(ctx, e, C, time);
    default:
      return drawDummy(ctx, e, C, time);
  }
}

/** Sao quay trên đầu khi choáng. */
export function drawStunStars(ctx: Ctx, x: number, y: number, time: number, r = 16) {
  for (let i = 0; i < 3; i++) {
    const a = time * 5 + (i / 3) * TAU;
    starPath(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.36, 5.5, 2.4, 5, a);
    ctx.fillStyle = "#ffe86b";
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
}
