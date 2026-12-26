/**
 * Môi trường (GDD mục 8): nền đất dựng sẵn + sprite prop vẽ thủ tục rồi cache.
 * Tất cả là asset 2D vẽ tay bằng code theo style storybook: khối bo tròn,
 * viền nâu dày, cel-shading 2 tông, highlight mềm.
 */

import { ISO_Y, TAU } from "../core/math";
import { Rng } from "../core/rng";
import { type GameMap, type Prop, type PropKind, STATION_KINDS } from "../game/map";
import { paintStation, paintStationFx, STATION_ART } from "./stations";
import { alpha, blobPath, type Ctx, darken, drawGlow, ellipsePath, ink, lighten, makeCanvas, mix, OUTLINE, roundRectPath, sparkle, starPath } from "./draw";

export interface Sprite {
  c: HTMLCanvasElement;
  ox: number;
  oy: number;
  w: number;
  h: number;
}

const BAKE = 2;
type Col = (hex: string) => string;

function bake(w: number, h: number, ox: number, oy: number, draw: (g: Ctx) => void): Sprite {
  const [c, g] = makeCanvas(w * BAKE, h * BAKE);
  g.scale(BAKE, BAKE);
  g.translate(ox, oy);
  g.lineJoin = "round";
  g.lineCap = "round";
  draw(g);
  return { c, ox, oy, w, h };
}

/** Hợp nhiều hình tròn thành một khối có viền ngoài liền mạch. */
function fluff(g: Ctx, circles: number[], fill: string, lw = 3) {
  g.strokeStyle = OUTLINE;
  g.lineWidth = lw * 2;
  for (let i = 0; i < circles.length; i += 3) {
    g.beginPath();
    g.arc(circles[i], circles[i + 1], circles[i + 2], 0, TAU);
    g.stroke();
  }
  g.fillStyle = fill;
  for (let i = 0; i < circles.length; i += 3) {
    g.beginPath();
    g.arc(circles[i], circles[i + 1], circles[i + 2], 0, TAU);
    g.fill();
  }
}

function clipCircles(g: Ctx, circles: number[]) {
  g.beginPath();
  for (let i = 0; i < circles.length; i += 3) {
    g.moveTo(circles[i] + circles[i + 2], circles[i + 1]);
    g.arc(circles[i], circles[i + 1], circles[i + 2], 0, TAU);
  }
  g.clip();
}

/** Sinh cụm hình tròn cho một tán lá: lõi + các "múi" quanh viền. */
function puff(cx: number, cy: number, rx: number, ry: number, bumps: number, rng: Rng, out: number[]) {
  out.push(cx, cy, Math.min(rx, ry) * 0.92);
  for (let i = 0; i < bumps; i++) {
    const a = (i / bumps) * TAU + rng.range(-0.12, 0.12);
    const r = ((rx + ry) / 2) * rng.range(0.34, 0.46);
    out.push(cx + Math.cos(a) * (rx - r * 0.75), cy + Math.sin(a) * (ry - r * 0.75), r);
  }
}

const CANOPY: [string, string, string][] = [
  ["#7fc65c", "#aee07c", "#57a04c"],
  ["#52b08c", "#86d4ac", "#3b8b74"],
  ["#f4a6bc", "#ffd0dc", "#d87f9f"],
];

function drawTree(g: Ctx, variant: number, C: Col, rng: Rng) {
  const [base, light, dark] = CANOPY[variant % 3];
  // thân
  g.beginPath();
  g.moveTo(-24, 2);
  g.quadraticCurveTo(-12, -8, -12, -40);
  g.lineTo(-10, -96);
  g.lineTo(11, -96);
  g.lineTo(13, -40);
  g.quadraticCurveTo(13, -8, 26, 2);
  g.quadraticCurveTo(0, 8, -24, 2);
  g.closePath();
  ink(g, C("#9a6a48"), 3, C(OUTLINE));
  g.fillStyle = C("#7c5238");
  g.beginPath();
  g.moveTo(4, -96);
  g.lineTo(11, -96);
  g.lineTo(13, -40);
  g.quadraticCurveTo(13, -10, 22, 0);
  g.lineTo(8, 2);
  g.quadraticCurveTo(4, -30, 4, -96);
  g.fill();
  g.strokeStyle = C("#6d463c");
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-4, -30);
  g.quadraticCurveTo(-6, -52, -3, -70);
  g.stroke();
  // tán
  const cs: number[] = [];
  puff(0, -150, 86, 70, 9, rng, cs);
  puff(-56, -122, 48, 40, 6, rng, cs);
  puff(58, -126, 46, 40, 6, rng, cs);
  puff(4, -202, 54, 44, 7, rng, cs);
  fluff(g, cs, C(base), 3);
  g.save();
  clipCircles(g, cs);
  g.fillStyle = C(dark);
  g.beginPath();
  g.ellipse(14, -84, 130, 46, 0, 0, TAU);
  g.fill();
  g.fillStyle = C(light);
  g.beginPath();
  g.ellipse(-22, -206, 74, 46, -0.3, 0, TAU);
  g.fill();
  g.beginPath();
  g.ellipse(-62, -140, 30, 22, -0.3, 0, TAU);
  g.fill();
  g.beginPath();
  g.ellipse(46, -150, 30, 20, -0.2, 0, TAU);
  g.fill();
  // nét lá
  g.strokeStyle = C(dark);
  g.lineWidth = 2.4;
  for (let i = 0; i < 16; i++) {
    const x = rng.range(-90, 90);
    const y = rng.range(-220, -100);
    g.beginPath();
    g.arc(x, y, 7, 0.2, Math.PI - 0.2);
    g.stroke();
  }
  if (variant % 3 === 2) {
    for (let i = 0; i < 22; i++) {
      g.fillStyle = C(i % 3 ? "#fff3f6" : "#ffe08a");
      g.beginPath();
      g.arc(rng.range(-96, 96), rng.range(-232, -96), rng.range(2.2, 4), 0, TAU);
      g.fill();
    }
  }
  g.restore();
}

function drawPine(g: Ctx, variant: number, C: Col) {
  const base = variant % 2 ? "#3f957c" : "#4a9f6c";
  const dark = darken(base, 0.28);
  const light = lighten(base, 0.3);
  g.beginPath();
  g.moveTo(-12, 2);
  g.lineTo(-9, -50);
  g.lineTo(9, -50);
  g.lineTo(13, 2);
  g.closePath();
  ink(g, C("#8a5a3c"), 3, C(OUTLINE));
  const tiers = [
    [-64, 70],
    [-112, 58],
    [-156, 46],
    [-196, 34],
  ];
  for (const [y, w] of tiers) {
    g.beginPath();
    g.moveTo(0, y - 62);
    g.quadraticCurveTo(w * 0.5, y - 26, w, y);
    g.quadraticCurveTo(w * 0.7, y + 8, w * 0.5, y - 2);
    g.quadraticCurveTo(w * 0.25, y + 12, 0, y);
    g.quadraticCurveTo(-w * 0.25, y + 12, -w * 0.5, y - 2);
    g.quadraticCurveTo(-w * 0.7, y + 8, -w, y);
    g.quadraticCurveTo(-w * 0.5, y - 26, 0, y - 62);
    g.closePath();
    ink(g, C(base), 3, C(OUTLINE));
    g.fillStyle = C(dark);
    g.beginPath();
    g.moveTo(w, y);
    g.quadraticCurveTo(w * 0.7, y + 8, w * 0.5, y - 2);
    g.quadraticCurveTo(w * 0.25, y + 12, 0, y);
    g.quadraticCurveTo(w * 0.4, y - 16, w * 0.3, y - 34);
    g.quadraticCurveTo(w * 0.7, y - 14, w, y);
    g.fill();
    g.fillStyle = C(light);
    g.beginPath();
    g.ellipse(-w * 0.3, y - 26, w * 0.2, 9, -0.7, 0, TAU);
    g.fill();
  }
}

const CAPS: [string, string][] = [
  ["#f27f6c", "#fff3df"],
  ["#a98ae8", "#b8f6ff"],
  ["#5cc4b6", "#fff0a8"],
];

function drawGiantMushroom(g: Ctx, variant: number, C: Col, rng: Rng) {
  const [cap, spot] = CAPS[variant % 3];
  // thân
  g.beginPath();
  g.moveTo(-28, 0);
  g.quadraticCurveTo(-40, -44, -20, -104);
  g.lineTo(20, -104);
  g.quadraticCurveTo(40, -44, 30, 0);
  g.quadraticCurveTo(0, 12, -28, 0);
  g.closePath();
  ink(g, C("#f8ead2"), 3, C(OUTLINE));
  g.fillStyle = C("#e3ccae");
  g.beginPath();
  g.moveTo(6, -104);
  g.lineTo(20, -104);
  g.quadraticCurveTo(40, -44, 30, 0);
  g.lineTo(14, 4);
  g.quadraticCurveTo(22, -50, 6, -104);
  g.fill();
  // váy nấm
  g.beginPath();
  g.moveTo(-24, -84);
  g.quadraticCurveTo(0, -70, 24, -84);
  g.quadraticCurveTo(14, -66, 6, -70);
  g.quadraticCurveTo(0, -60, -8, -70);
  g.quadraticCurveTo(-16, -64, -24, -84);
  g.closePath();
  ink(g, C("#fff6e6"), 2.4, C(OUTLINE));
  // mũ
  g.beginPath();
  g.moveTo(-104, -98);
  g.quadraticCurveTo(-108, -176, 0, -196);
  g.quadraticCurveTo(108, -176, 104, -98);
  g.quadraticCurveTo(60, -84, 0, -86);
  g.quadraticCurveTo(-60, -84, -104, -98);
  g.closePath();
  ink(g, C(cap), 3.2, C(OUTLINE));
  g.save();
  g.clip();
  g.fillStyle = C(darken(cap, 0.25));
  g.beginPath();
  g.ellipse(20, -86, 120, 26, 0, 0, TAU);
  g.fill();
  g.fillStyle = C(lighten(cap, 0.35));
  g.beginPath();
  g.ellipse(-40, -170, 52, 20, -0.35, 0, TAU);
  g.fill();
  for (let i = 0; i < 7; i++) {
    const x = rng.range(-84, 84);
    const y = rng.range(-176, -112);
    const r = rng.range(8, 17);
    g.beginPath();
    g.ellipse(x, y, r, r * 0.74, 0, 0, TAU);
    g.fillStyle = C(spot);
    g.fill();
  }
  g.restore();
  // mang nấm
  g.strokeStyle = C("#d9b99a");
  g.lineWidth = 2;
  for (let i = -3; i <= 3; i++) {
    g.beginPath();
    g.moveTo(i * 22, -90);
    g.lineTo(i * 14, -100);
    g.stroke();
  }
}

function drawRock(g: Ctx, variant: number, C: Col, rng: Rng) {
  const pts = [-58, -4, -62, -36, -40, -66, -6, -76, 34, -66, 60, -36, 58, -4, 20, 8, -24, 8];
  blobPath(g, pts, true, 0.42);
  ink(g, C("#b7b1c6"), 3, C(OUTLINE));
  g.save();
  blobPath(g, pts, true, 0.42);
  g.clip();
  g.fillStyle = C("#938ca8");
  g.beginPath();
  g.moveTo(0, 20);
  g.lineTo(70, 20);
  g.lineTo(70, -60);
  g.quadraticCurveTo(30, -30, 10, 20);
  g.fill();
  g.fillStyle = C("#d8d3e3");
  g.beginPath();
  g.ellipse(-22, -56, 34, 14, -0.25, 0, TAU);
  g.fill();
  // rêu
  g.fillStyle = C("#8fd06c");
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.arc(-34 + i * 16 + rng.range(-4, 4), -70 + Math.abs(i - 2) * 5, rng.range(10, 15), 0, TAU);
    g.fill();
  }
  g.restore();
  g.strokeStyle = C("#7d7694");
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(8, -40);
  g.lineTo(18, -24);
  g.lineTo(12, -8);
  g.stroke();
  if (variant % 2) {
    g.beginPath();
    g.moveTo(-30, -30);
    g.lineTo(-22, -16);
    g.stroke();
  }
}

function drawStump(g: Ctx, variant: number, C: Col) {
  g.beginPath();
  g.moveTo(-44, 0);
  g.quadraticCurveTo(-34, -10, -34, -40);
  g.lineTo(34, -40);
  g.quadraticCurveTo(34, -10, 46, 0);
  g.quadraticCurveTo(24, 6, 14, 0);
  g.quadraticCurveTo(0, 10, -14, 0);
  g.quadraticCurveTo(-26, 8, -44, 0);
  g.closePath();
  ink(g, C("#9a6a48"), 3, C(OUTLINE));
  g.fillStyle = C("#7c5238");
  g.beginPath();
  g.moveTo(10, -40);
  g.lineTo(34, -40);
  g.quadraticCurveTo(34, -10, 44, 0);
  g.lineTo(18, 0);
  g.closePath();
  g.fill();
  ellipsePath(g, 0, -42, 35, 14);
  ink(g, C("#edc892"), 3, C(OUTLINE));
  g.strokeStyle = C("#c99a62");
  g.lineWidth = 2;
  ellipsePath(g, 0, -42, 23, 9);
  g.stroke();
  ellipsePath(g, -1, -42, 11, 4.4);
  g.stroke();
  // nấm con bên hông
  if (variant % 2 === 0) {
    g.beginPath();
    g.moveTo(-36, -12);
    g.lineTo(-36, -22);
    g.lineWidth = 6;
    g.strokeStyle = C("#f8ead2");
    g.stroke();
    g.beginPath();
    g.arc(-36, -24, 9, Math.PI, 0);
    g.closePath();
    ink(g, C("#f27f6c"), 2.4, C(OUTLINE));
  }
  // chồi non
  g.beginPath();
  g.moveTo(14, -46);
  g.quadraticCurveTo(16, -58, 26, -62);
  g.quadraticCurveTo(26, -50, 14, -46);
  ink(g, C("#8fd06c"), 2.2, C(OUTLINE));
}

function drawBush(g: Ctx, variant: number, C: Col, rng: Rng) {
  const base = ["#79c05a", "#5db088", "#8fcb5e"][variant % 3];
  const cs: number[] = [];
  puff(0, -30, 52, 30, 8, rng, cs);
  puff(-34, -22, 26, 20, 5, rng, cs);
  puff(36, -22, 26, 20, 5, rng, cs);
  fluff(g, cs, C(base), 2.8);
  g.save();
  clipCircles(g, cs);
  g.fillStyle = C(darken(base, 0.22));
  g.beginPath();
  g.ellipse(8, -6, 80, 18, 0, 0, TAU);
  g.fill();
  g.fillStyle = C(lighten(base, 0.3));
  g.beginPath();
  g.ellipse(-16, -50, 36, 14, -0.2, 0, TAU);
  g.fill();
  for (let i = 0; i < 6; i++) {
    const x = rng.range(-56, 56);
    const y = rng.range(-50, -14);
    g.beginPath();
    g.arc(x, y, 3.6, 0, TAU);
    g.fillStyle = C(variant % 3 === 0 ? "#ff7f8f" : variant % 3 === 1 ? "#fff3df" : "#ffe08a");
    g.fill();
  }
  g.restore();
}

const FLOWERS = ["#ff9ab8", "#ffe08a", "#ffffff", "#c9a0ff"];

function drawFlower(g: Ctx, variant: number, C: Col) {
  const col = FLOWERS[variant % 4];
  const stems: [number, number][] = [
    [-9, -16],
    [2, -24],
    [11, -14],
  ];
  for (const [x, y] of stems) {
    g.beginPath();
    g.moveTo(x * 0.3, 0);
    g.quadraticCurveTo(x * 0.5, y * 0.5, x, y);
    g.strokeStyle = C("#5ea04e");
    g.lineWidth = 2.4;
    g.stroke();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      g.beginPath();
      g.arc(x + Math.cos(a) * 3.6, y + Math.sin(a) * 3.6, 3.2, 0, TAU);
      g.fillStyle = C(col);
      g.fill();
    }
    g.beginPath();
    g.arc(x, y, 2.4, 0, TAU);
    g.fillStyle = C(col === "#ffe08a" ? "#f08a4a" : "#ffd75e");
    g.fill();
  }
}

function drawGrass(g: Ctx, variant: number, C: Col) {
  const cols = ["#7fbf5c", "#8fcb5e", "#6fb565", "#9ad468"];
  const col = cols[variant % 4];
  const blades = [-10, -4, 2, 8, 13];
  blades.forEach((x, i) => {
    const h = 12 + ((i * 7 + variant * 3) % 9);
    const lean = (i - 2) * 3.2;
    g.beginPath();
    g.moveTo(x - 2.4, 0);
    g.quadraticCurveTo(x + lean * 0.3, -h * 0.6, x + lean, -h);
    g.quadraticCurveTo(x + lean * 0.5 + 2, -h * 0.5, x + 2.4, 0);
    g.closePath();
    g.fillStyle = C(i % 2 ? col : darken(col, 0.14));
    g.fill();
  });
}

function drawFern(g: Ctx, variant: number, C: Col) {
  const col = variant % 2 ? "#5db088" : "#6fb565";
  for (const s of [-1, 0, 1]) {
    const ex = s * 30;
    const ey = -34 + Math.abs(s) * 12;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(ex * 0.4, ey, ex, ey);
    g.strokeStyle = C(darken(col, 0.2));
    g.lineWidth = 2.4;
    g.stroke();
    for (let i = 1; i <= 5; i++) {
      const t = i / 6;
      const x = ex * 0.4 * 2 * t * (1 - t) + ex * t * t;
      const y = ey * 2 * t * (1 - t) + ey * t * t;
      for (const side of [-1, 1]) {
        g.beginPath();
        g.ellipse(x + side * 5, y - 2, 7 * (1 - t * 0.5), 3, side * 0.7 + s * 0.4, 0, TAU);
        g.fillStyle = C(col);
        g.fill();
      }
    }
  }
}

function drawLantern(g: Ctx, C: Col) {
  g.beginPath();
  roundRectPath(g, -4, -96, 8, 98, 3);
  ink(g, C("#8a5a3c"), 2.6, C(OUTLINE));
  g.beginPath();
  roundRectPath(g, -4, -96, 30, 7, 3);
  ink(g, C("#8a5a3c"), 2.6, C(OUTLINE));
  g.beginPath();
  g.moveTo(20, -90);
  g.lineTo(20, -80);
  g.strokeStyle = C(OUTLINE);
  g.lineWidth = 2;
  g.stroke();
  g.beginPath();
  roundRectPath(g, 11, -80, 18, 24, 5);
  ink(g, C("#ffe9a0"), 2.6, C(OUTLINE));
  g.beginPath();
  roundRectPath(g, 9, -84, 22, 6, 3);
  ink(g, C("#c98a4a"), 2.4, C(OUTLINE));
  g.beginPath();
  roundRectPath(g, 9, -58, 22, 5, 2);
  ink(g, C("#c98a4a"), 2.4, C(OUTLINE));
  g.fillStyle = "#fff9dc";
  g.beginPath();
  g.ellipse(20, -68, 4, 7, 0, 0, TAU);
  g.fill();
}

function drawCrystal(g: Ctx, variant: number) {
  const cols = ["#b48cff", "#7ee0ff", "#ff9ad5", "#9fe3f0"];
  const col = cols[variant % 4];
  const prism = (x: number, w: number, h: number, lean: number) => {
    g.beginPath();
    g.moveTo(x - w, 0);
    g.lineTo(x - w + lean * 0.5, -h * 0.72);
    g.lineTo(x + lean, -h);
    g.lineTo(x + w + lean * 0.5, -h * 0.72);
    g.lineTo(x + w, 0);
    g.closePath();
    ink(g, col, 2.6, OUTLINE);
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + lean, -h);
    g.lineTo(x + w + lean * 0.5, -h * 0.72);
    g.lineTo(x + w, 0);
    g.closePath();
    g.fillStyle = darken(col, 0.24);
    g.fill();
    g.beginPath();
    g.moveTo(x - w * 0.5, -h * 0.2);
    g.lineTo(x - w * 0.5 + lean * 0.4, -h * 0.66);
    g.strokeStyle = lighten(col, 0.6);
    g.lineWidth = 2.6;
    g.stroke();
  };
  prism(-15, 9, 34, -6);
  prism(16, 9, 40, 7);
  prism(0, 13, 64, 1);
  ellipsePath(g, 0, 0, 30, 8);
  ink(g, "#cfc9d6", 2.4, OUTLINE);
}

function drawTent(g: Ctx) {
  // thân lều
  g.beginPath();
  g.moveTo(-112, 0);
  g.quadraticCurveTo(-60, -80, 0, -150);
  g.quadraticCurveTo(62, -80, 112, 0);
  g.quadraticCurveTo(0, 16, -112, 0);
  g.closePath();
  ink(g, "#fbe9c9", 3.4, OUTLINE);
  g.save();
  g.clip();
  // sọc
  g.fillStyle = "#f08a6a";
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 34, -110);
    g.lineTo(s * 62, -84);
    g.lineTo(s * 100, 20);
    g.lineTo(s * 70, 20);
    g.closePath();
    g.fill();
  }
  g.fillStyle = "rgba(120,80,60,0.16)";
  g.beginPath();
  g.moveTo(0, -150);
  g.lineTo(140, 20);
  g.lineTo(40, 20);
  g.closePath();
  g.fill();
  g.restore();
  // cửa lều
  g.beginPath();
  g.moveTo(-30, 6);
  g.quadraticCurveTo(-16, -60, 0, -92);
  g.quadraticCurveTo(16, -60, 30, 6);
  g.closePath();
  ink(g, "#5a3a4a", 3, OUTLINE);
  g.beginPath();
  g.moveTo(0, -92);
  g.quadraticCurveTo(-18, -50, -44, 4);
  g.lineTo(-30, 6);
  g.quadraticCurveTo(-14, -56, 0, -92);
  ink(g, "#ffd9a0", 2.6, OUTLINE);
  // cột + cờ
  g.beginPath();
  g.moveTo(0, -150);
  g.lineTo(0, -196);
  g.strokeStyle = OUTLINE;
  g.lineWidth = 5;
  g.stroke();
  g.strokeStyle = "#9a6a48";
  g.lineWidth = 2.4;
  g.stroke();
  g.beginPath();
  g.moveTo(0, -196);
  g.lineTo(30, -186);
  g.lineTo(0, -174);
  g.closePath();
  ink(g, "#5cc4b6", 2.4, OUTLINE);
  // cọc
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 112, 0);
    g.lineTo(s * 128, 8);
    g.strokeStyle = OUTLINE;
    g.lineWidth = 2.4;
    g.stroke();
  }
}

function drawCampfire(g: Ctx) {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    ellipsePath(g, Math.cos(a) * 30, Math.sin(a) * 13 - 2, 9, 6.4);
    ink(g, i % 2 ? "#b7b1c6" : "#cfc9d6", 2.2, OUTLINE);
  }
  g.save();
  g.rotate(0.35);
  g.beginPath();
  roundRectPath(g, -26, -12, 52, 11, 5);
  ink(g, "#9a6a48", 2.4, OUTLINE);
  g.restore();
  g.save();
  g.rotate(-0.35);
  g.beginPath();
  roundRectPath(g, -26, -12, 52, 11, 5);
  ink(g, "#8a5a3c", 2.4, OUTLINE);
  g.restore();
}

function drawPortalFrame(g: Ctx) {
  // bệ
  ellipsePath(g, 0, 0, 104, 30);
  ink(g, "#cfc9d6", 3, OUTLINE);
  ellipsePath(g, 0, -4, 88, 24);
  ink(g, "#e2dde9", 2.4, OUTLINE);
  // vòm đá
  g.beginPath();
  g.moveTo(-84, -4);
  g.lineTo(-84, -130);
  g.quadraticCurveTo(-84, -224, 0, -224);
  g.quadraticCurveTo(84, -224, 84, -130);
  g.lineTo(84, -4);
  g.lineTo(54, -4);
  g.lineTo(54, -130);
  g.quadraticCurveTo(54, -192, 0, -192);
  g.quadraticCurveTo(-54, -192, -54, -130);
  g.lineTo(-54, -4);
  g.closePath();
  ink(g, "#bdb6cc", 3.4, OUTLINE);
  g.save();
  g.clip();
  g.fillStyle = "#9a93b0";
  g.fillRect(60, -230, 40, 240);
  g.fillStyle = "#dcd7e6";
  g.fillRect(-90, -230, 12, 240);
  g.strokeStyle = "#8c84a4";
  g.lineWidth = 2.2;
  for (const y of [-40, -84, -128]) {
    g.beginPath();
    g.moveTo(-90, y);
    g.lineTo(-50, y);
    g.moveTo(50, y);
    g.lineTo(90, y);
    g.stroke();
  }
  for (const a of [-2.5, -2.05, -1.57, -1.1, -0.65]) {
    g.beginPath();
    g.moveTo(Math.cos(a) * 54, -130 + Math.sin(a) * 62);
    g.lineTo(Math.cos(a) * 90, -130 + Math.sin(a) * 96);
    g.stroke();
  }
  g.restore();
  // đá khoá + rune
  g.beginPath();
  g.moveTo(-16, -230);
  g.lineTo(16, -230);
  g.lineTo(11, -188);
  g.lineTo(-11, -188);
  g.closePath();
  ink(g, "#e2dde9", 3, OUTLINE);
  starPath(g, 0, -209, 9, 4, 4);
  g.fillStyle = "#b48cff";
  g.fill();
  for (const s of [-1, 1]) {
    for (const y of [-62, -106]) {
      g.beginPath();
      g.arc(s * 69, y, 5, 0, TAU);
      g.fillStyle = "#b8f6ff";
      g.fill();
    }
  }
  // rêu chân cột
  g.fillStyle = "#8fd06c";
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(s * 70, -6, 14, Math.PI, 0);
    g.fill();
  }
}

function drawSignpost(g: Ctx) {
  g.beginPath();
  roundRectPath(g, -4, -100, 8, 102, 3);
  ink(g, "#8a5a3c", 2.6, OUTLINE);
  const board = (y: number, dir: 1 | -1, col: string) => {
    g.beginPath();
    g.moveTo(-28 * dir, y);
    g.lineTo(24 * dir, y);
    g.lineTo(38 * dir, y + 10);
    g.lineTo(24 * dir, y + 20);
    g.lineTo(-28 * dir, y + 20);
    g.closePath();
    ink(g, col, 2.6, OUTLINE);
    g.strokeStyle = "#8a5a3c";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-16 * dir, y + 10);
    g.lineTo(16 * dir, y + 10);
    g.stroke();
  };
  board(-94, 1, "#edc892");
  board(-66, -1, "#e2b47c");
}

function drawLog(g: Ctx, variant: number) {
  g.beginPath();
  roundRectPath(g, -52, -30, 104, 30, 15);
  ink(g, "#9a6a48", 3, OUTLINE);
  g.fillStyle = "#7c5238";
  g.beginPath();
  roundRectPath(g, -50, -14, 100, 13, 7);
  g.fill();
  ellipsePath(g, 44, -15, 9, 15);
  ink(g, "#edc892", 2.6, OUTLINE);
  ellipsePath(g, 44, -15, 4.5, 8);
  g.strokeStyle = "#c99a62";
  g.lineWidth = 2;
  g.stroke();
  g.strokeStyle = "#6d463c";
  g.beginPath();
  g.moveTo(-30, -22);
  g.lineTo(-8, -22);
  g.moveTo(4, -10);
  g.lineTo(22, -10);
  g.stroke();
  if (variant % 2) {
    g.beginPath();
    g.arc(-20, -32, 7, Math.PI, 0);
    g.closePath();
    ink(g, "#8fd06c", 2.2, OUTLINE);
  }
}

function drawChest(g: Ctx) {
  g.beginPath();
  roundRectPath(g, -36, -36, 72, 38, 6);
  ink(g, "#b0703f", 3, OUTLINE);
  g.fillStyle = "#8f5530";
  g.fillRect(-34, -14, 68, 14);
  // nắp hé mở
  g.beginPath();
  g.moveTo(-38, -38);
  g.quadraticCurveTo(-40, -70, 0, -74);
  g.quadraticCurveTo(40, -70, 38, -38);
  g.closePath();
  ink(g, "#c98a4a", 3, OUTLINE);
  g.fillStyle = "#ffe58a";
  g.beginPath();
  g.ellipse(0, -38, 30, 5, 0, 0, TAU);
  g.fill();
  // đai vàng
  for (const x of [-24, 24]) {
    g.beginPath();
    roundRectPath(g, x - 5, -72, 10, 72, 3);
    ink(g, "#f2c14e", 2.2, OUTLINE);
  }
  g.beginPath();
  roundRectPath(g, -8, -30, 16, 16, 4);
  ink(g, "#f2c14e", 2.4, OUTLINE);
  g.beginPath();
  g.arc(0, -22, 3, 0, TAU);
  g.fillStyle = OUTLINE;
  g.fill();
}

function drawAnvil(g: Ctx) {
  ellipsePath(g, 0, -4, 30, 11);
  ink(g, "#9a6a48", 2.8, OUTLINE);
  g.beginPath();
  roundRectPath(g, -28, -28, 56, 24, 6);
  ink(g, "#9a6a48", 2.8, OUTLINE);
  ellipsePath(g, 0, -28, 28, 9);
  ink(g, "#edc892", 2.6, OUTLINE);
  g.beginPath();
  g.moveTo(-34, -56);
  g.lineTo(26, -56);
  g.quadraticCurveTo(44, -54, 50, -46);
  g.lineTo(18, -46);
  g.lineTo(12, -34);
  g.lineTo(18, -28);
  g.lineTo(-18, -28);
  g.lineTo(-12, -34);
  g.lineTo(-18, -46);
  g.lineTo(-34, -46);
  g.closePath();
  ink(g, "#8f95a8", 3, OUTLINE);
  g.fillStyle = "#c3c8d6";
  g.fillRect(-30, -55, 56, 4);
  // búa
  g.save();
  g.translate(-6, -62);
  g.rotate(-0.5);
  g.beginPath();
  roundRectPath(g, -3, -4, 6, 34, 3);
  ink(g, "#9a6a48", 2.2, OUTLINE);
  g.beginPath();
  roundRectPath(g, -12, -14, 24, 13, 3);
  ink(g, "#aab0c0", 2.4, OUTLINE);
  g.restore();
}

function drawRack(g: Ctx) {
  for (const x of [-48, 48]) {
    g.beginPath();
    roundRectPath(g, x - 4, -84, 8, 86, 3);
    ink(g, "#8a5a3c", 2.6, OUTLINE);
  }
  for (const y of [-78, -30]) {
    g.beginPath();
    roundRectPath(g, -54, y, 108, 8, 3);
    ink(g, "#9a6a48", 2.6, OUTLINE);
  }
  // kiếm
  g.save();
  g.translate(-28, -4);
  g.rotate(-0.08);
  g.beginPath();
  g.moveTo(-5, -34);
  g.lineTo(-5, -92);
  g.lineTo(0, -102);
  g.lineTo(5, -92);
  g.lineTo(5, -34);
  g.closePath();
  ink(g, "#dfe6f0", 2.4, OUTLINE);
  g.beginPath();
  roundRectPath(g, -12, -36, 24, 6, 3);
  ink(g, "#f2c14e", 2.2, OUTLINE);
  g.beginPath();
  roundRectPath(g, -3, -30, 6, 18, 3);
  ink(g, "#8a5a3c", 2.2, OUTLINE);
  g.restore();
  // cung
  g.beginPath();
  g.moveTo(0, -100);
  g.quadraticCurveTo(26, -56, 0, -10);
  g.strokeStyle = OUTLINE;
  g.lineWidth = 8;
  g.stroke();
  g.strokeStyle = "#c98a4a";
  g.lineWidth = 4;
  g.stroke();
  g.beginPath();
  g.moveTo(0, -100);
  g.lineTo(0, -10);
  g.strokeStyle = "#fff6e0";
  g.lineWidth = 1.6;
  g.stroke();
  // trượng
  g.save();
  g.translate(30, -2);
  g.rotate(0.07);
  g.beginPath();
  roundRectPath(g, -3, -90, 6, 90, 3);
  ink(g, "#9a6a48", 2.4, OUTLINE);
  g.beginPath();
  g.arc(0, -98, 10, 0, TAU);
  ink(g, "#b48cff", 2.4, OUTLINE);
  g.fillStyle = "#e9d8ff";
  g.beginPath();
  g.arc(-3, -101, 3.4, 0, TAU);
  g.fill();
  g.restore();
}

function drawSmallMushroom(g: Ctx, variant: number, C: Col) {
  const [cap, spot] = CAPS[variant % 3];
  const one = (x: number, s: number) => {
    g.beginPath();
    g.moveTo(x - 4 * s, 0);
    g.quadraticCurveTo(x - 5 * s, -8 * s, x - 3 * s, -14 * s);
    g.lineTo(x + 3 * s, -14 * s);
    g.quadraticCurveTo(x + 5 * s, -8 * s, x + 4 * s, 0);
    g.closePath();
    ink(g, C("#f8ead2"), 2, C(OUTLINE));
    g.beginPath();
    g.moveTo(x - 12 * s, -12 * s);
    g.quadraticCurveTo(x - 12 * s, -28 * s, x, -28 * s);
    g.quadraticCurveTo(x + 12 * s, -28 * s, x + 12 * s, -12 * s);
    g.quadraticCurveTo(x, -9 * s, x - 12 * s, -12 * s);
    g.closePath();
    ink(g, C(cap), 2.2, C(OUTLINE));
    g.fillStyle = C(spot);
    g.beginPath();
    g.arc(x - 4 * s, -20 * s, 2.6 * s, 0, TAU);
    g.arc(x + 5 * s, -17 * s, 2 * s, 0, TAU);
    g.fill();
  };
  one(-8, 0.7);
  one(6, 1);
}

/* --------------------------------- cache --------------------------------- */

const SIZE: Record<PropKind, [number, number, number, number]> = {
  // w, h, ox, oy
  tree: [250, 280, 125, 262],
  pine: [170, 290, 85, 276],
  mushroom_giant: [240, 230, 120, 212],
  mushroom_small: [50, 44, 25, 38],
  rock: [150, 110, 75, 92],
  stump: [120, 96, 60, 78],
  bush: [150, 90, 75, 78],
  flower: [44, 44, 22, 38],
  grass: [44, 36, 22, 32],
  fern: [90, 60, 45, 52],
  lantern: [60, 116, 16, 106],
  crystal: [80, 90, 40, 76],
  tent: [280, 230, 140, 208],
  campfire: [90, 50, 45, 30],
  portal: [230, 280, 115, 244],
  signpost: [96, 120, 48, 108],
  log: [124, 60, 62, 46],
  chest: [100, 96, 50, 84],
  anvil: [110, 100, 54, 88],
  rack: [130, 124, 65, 112],
  mirror: [10, 10, 5, 5],
  station: [10, 10, 5, 5], // kích thước thật lấy từ STATION_ART
  npc: [10, 10, 5, 5], // vẽ bằng drawChibi trong renderer
  racegate: [250, 190, 125, 172],
};

/** Cổng xuất phát đường đua thú cưng: hai cột kẹo, băng rôn ca-rô và vạch xuất phát. */
function drawRaceGate(g: Ctx) {
  // vạch xuất phát trên mặt đất
  g.save();
  g.scale(1, ISO_Y);
  for (let i = 0; i < 12; i++) {
    for (let r = 0; r < 2; r++) {
      g.fillStyle = (i + r) % 2 ? "#fff8e8" : "#3a2a33";
      g.fillRect(-84 + i * 14, -14 + r * 14, 14, 14);
    }
  }
  g.strokeStyle = OUTLINE;
  g.lineWidth = 3;
  g.strokeRect(-84, -14, 168, 28);
  g.restore();
  // hai cột sọc kẹo
  for (const s of [-1, 1]) {
    const x = s * 92;
    g.save();
    g.beginPath();
    roundRectPath(g, x - 9, -150, 18, 154, 8);
    g.clip();
    g.fillStyle = "#fff4e0";
    g.fillRect(x - 12, -152, 24, 160);
    g.fillStyle = "#ff7a6b";
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.moveTo(x - 12, -150 + i * 22);
      g.lineTo(x + 12, -162 + i * 22);
      g.lineTo(x + 12, -151 + i * 22);
      g.lineTo(x - 12, -139 + i * 22);
      g.closePath();
      g.fill();
    }
    g.restore();
    g.beginPath();
    roundRectPath(g, x - 9, -150, 18, 154, 8);
    g.strokeStyle = OUTLINE;
    g.lineWidth = 3.5;
    g.stroke();
    g.beginPath();
    g.arc(x, -156, 9, 0, TAU);
    ink(g, "#f2c14e", 3);
    g.beginPath();
    g.ellipse(x, 2, 16, 7, 0, 0, TAU);
    ink(g, "#b98a5e", 3);
  }
  // băng rôn
  g.beginPath();
  g.moveTo(-92, -140);
  g.quadraticCurveTo(0, -112, 92, -140);
  g.lineTo(92, -104);
  g.quadraticCurveTo(0, -76, -92, -104);
  g.closePath();
  ink(g, "#ffd76a", 3.5);
  g.save();
  g.beginPath();
  g.moveTo(-92, -140);
  g.quadraticCurveTo(0, -112, 92, -140);
  g.lineTo(92, -104);
  g.quadraticCurveTo(0, -76, -92, -104);
  g.closePath();
  g.clip();
  for (let i = 0; i < 14; i++) {
    const x = -91 + i * 13;
    const sag = 28 * (1 - Math.pow(x / 92 + 0.07, 2));
    g.fillStyle = i % 2 ? "#3a2a33" : "#fff8e8";
    g.fillRect(x, -140 + sag * 0.5, 13, 9);
    g.fillStyle = i % 2 ? "#fff8e8" : "#3a2a33";
    g.fillRect(x, -113 + sag * 0.5, 13, 9);
  }
  g.restore();
  g.font = "800 17px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = OUTLINE;
  g.fillText("ĐUA!", 0, -108);
}

const cache = new Map<string, Sprite>();
const SHADE_TINT = "#2c4a66";

export function getPropSprite(kind: PropKind, variant: number, shade: number): Sprite {
  const sb = Math.round(shade * 3);
  const key = `${kind}|${variant}|${sb}`;
  let sp = cache.get(key);
  if (sp) return sp;
  const k = (sb / 3) * 0.62;
  const C: Col = k > 0 ? (hex) => mix(hex, SHADE_TINT, k) : (hex) => hex;
  const rng = new Rng(kind.length * 131 + variant * 17 + 5);
  if (kind === "station") {
    const st = STATION_KINDS[variant] ?? STATION_KINDS[0];
    const art = STATION_ART[st];
    // chừa lề để nét viền và chi tiết nhô ra không bị cắt
    sp = bake(art.w + 24, art.h + 24, art.ax + 12, art.ay + 12, (g) => paintStation(g, st));
    cache.set(key, sp);
    return sp;
  }
  const [w, h, ox, oy] = SIZE[kind];
  sp = bake(w, h, ox, oy, (g) => {
    switch (kind) {
      case "tree":
        return drawTree(g, variant, C, rng);
      case "pine":
        return drawPine(g, variant, C);
      case "mushroom_giant":
        return drawGiantMushroom(g, variant, C, rng);
      case "mushroom_small":
        return drawSmallMushroom(g, variant, C);
      case "rock":
        return drawRock(g, variant, C, rng);
      case "stump":
        return drawStump(g, variant, C);
      case "bush":
        return drawBush(g, variant, C, rng);
      case "flower":
        return drawFlower(g, variant, C);
      case "grass":
        return drawGrass(g, variant, C);
      case "fern":
        return drawFern(g, variant, C);
      case "lantern":
        return drawLantern(g, C);
      case "crystal":
        return drawCrystal(g, variant);
      case "tent":
        return drawTent(g);
      case "campfire":
        return drawCampfire(g);
      case "portal":
        return drawPortalFrame(g);
      case "signpost":
        return drawSignpost(g);
      case "log":
        return drawLog(g, variant);
      case "chest":
        return drawChest(g);
      case "anvil":
        return drawAnvil(g);
      case "rack":
        return drawRack(g);
      case "racegate":
        return drawRaceGate(g);
      default:
        return undefined;
    }
  });
  cache.set(key, sp);
  return sp;
}

/** Bán kính bóng đổ dưới chân prop. */
const SHADOW: Partial<Record<PropKind, number>> = {
  tree: 62, pine: 44, mushroom_giant: 58, rock: 62, stump: 48, bush: 58, lantern: 14, crystal: 30, tent: 120,
  campfire: 40, signpost: 16, log: 56, chest: 42, anvil: 36, rack: 58, mushroom_small: 14,
};

export const propShadow = (p: Prop) =>
  p.kind === "station" && p.station ? STATION_ART[p.station].r * 1.25 : SHADOW[p.kind] ?? 0;

/** Bán kính vòng sáng dưới chân vật đang chọn ở sảnh. */
export const propRing = (p: Prop) =>
  p.kind === "station" && p.station ? STATION_ART[p.station].r + 34
    : p.kind === "portal" ? 118 : p.kind === "tent" ? 130 : p.kind === "racegate" ? 96 : 62;

const SWAY: Partial<Record<PropKind, number>> = { grass: 0.16, flower: 0.12, fern: 0.07, bush: 0.02, tree: 0.012, pine: 0.01 };

/** Vẽ prop tại toạ độ màn hình của điểm chân. */
export function drawProp(ctx: Ctx, p: Prop, sx: number, sy: number, time: number) {
  const sp = getPropSprite(p.kind, p.variant, p.shade);
  const sway = SWAY[p.kind];
  ctx.save();
  ctx.translate(sx, sy);
  if (sway) {
    const k = Math.sin(time * 1.3 + p.x * 0.013 + p.y * 0.017) * sway;
    ctx.transform(1, 0, k, 1, 0, 0);
  }
  ctx.scale(p.flip ? -p.scale : p.scale, p.scale);
  if (p.alpha < 1) ctx.globalAlpha *= p.alpha;
  ctx.drawImage(sp.c, -sp.ox, -sp.oy, sp.w, sp.h);
  ctx.restore();
}

/** Phần động của prop (lửa trại, cổng Rift, pha lê, đèn lồng). */
export function drawPropFx(ctx: Ctx, p: Prop, sx: number, sy: number, time: number) {
  switch (p.kind) {
    case "station": {
      if (!p.station) break;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(p.flip ? -p.scale : p.scale, p.scale);
      if (p.alpha < 1) ctx.globalAlpha *= p.alpha;
      paintStationFx(ctx, p.station, time + p.x * 0.01);
      ctx.restore();
      break;
    }
    case "racegate": {
      // cờ ca-rô phất trên hai cột
      ctx.save();
      ctx.translate(sx, sy);
      if (p.alpha < 1) ctx.globalAlpha *= p.alpha;
      for (const s of [-1, 1]) {
        const bx = s * 92;
        const by = -158;
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2.5;
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 4; c++) {
            const wv = Math.sin(time * 5 + c * 0.9 + s) * (1.5 + c);
            ctx.fillStyle = (r + c) % 2 ? "#fff8e8" : "#3a2a33";
            ctx.fillRect(bx + s * c * 8 - (s < 0 ? 8 : 0), by + r * 7 + wv, 8, 7);
          }
        }
        const w0 = Math.sin(time * 5 + s) * 1.5;
        const w3 = Math.sin(time * 5 + 2.7 + s) * 4.5;
        ctx.beginPath();
        ctx.moveTo(bx, by + w0);
        ctx.lineTo(bx + s * 32, by + w3);
        ctx.lineTo(bx + s * 32, by + 21 + w3);
        ctx.lineTo(bx, by + 21 + w0);
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case "campfire": {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, sx, sy - 20, 150, "#ffb060", 0.5 + Math.sin(time * 9) * 0.06);
      ctx.restore();
      const flame = (w: number, h: number, col: string, ph: number) => {
        const k = Math.sin(time * 8 + ph) * 0.12;
        const k2 = Math.sin(time * 13 + ph * 2) * 0.1;
        ctx.beginPath();
        ctx.moveTo(sx - w, sy - 10);
        ctx.quadraticCurveTo(sx - w * (1.1 + k2), sy - 10 - h * 0.5, sx + w * k * 2, sy - 10 - h * (1 + k));
        ctx.quadraticCurveTo(sx + w * (1.1 - k2), sy - 10 - h * 0.5, sx + w, sy - 10);
        ctx.quadraticCurveTo(sx, sy - 2, sx - w, sy - 10);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
      };
      flame(19, 54, "#ff8a3c", 0);
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      flame(13, 38, "#ffc24a", 1.3);
      flame(7, 22, "#fff3b0", 2.4);
      break;
    }
    case "portal": {
      const cy = sy - 108;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sx - 54, sy - 6);
      ctx.lineTo(sx - 54, sy - 130);
      ctx.quadraticCurveTo(sx - 54, sy - 192, sx, sy - 192);
      ctx.quadraticCurveTo(sx + 54, sy - 192, sx + 54, sy - 130);
      ctx.lineTo(sx + 54, sy - 6);
      ctx.closePath();
      ctx.clip();
      const grad = ctx.createRadialGradient(sx, cy, 4, sx, cy, 120);
      grad.addColorStop(0, "#fdf6ff");
      grad.addColorStop(0.25, "#c9a0ff");
      grad.addColorStop(0.6, "#6a4bd0");
      grad.addColorStop(1, "#2a1f5c");
      ctx.fillStyle = grad;
      ctx.fillRect(sx - 60, sy - 200, 120, 200);
      ctx.lineCap = "round";
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        for (let t = 0; t <= 1; t += 0.05) {
          const a = time * 1.5 + i * (TAU / 4) + t * 5;
          const r = 8 + t * 96;
          const x = sx + Math.cos(a) * r * 0.62;
          const y = cy + Math.sin(a) * r;
          if (t === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = i % 2 ? "rgba(184,246,255,0.75)" : "rgba(255,255,255,0.6)";
        ctx.lineWidth = 5;
        ctx.stroke();
      }
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4 + time * (0.6 + (i % 3) * 0.2);
        const r = 20 + ((i * 37 + time * 30) % 80);
        sparkle(ctx, sx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r, 3 + (i % 3) * 1.5, "#ffffff", time + i);
      }
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, sx, cy, 210, "#a77bff", 0.42 + Math.sin(time * 2) * 0.06);
      ctx.restore();
      break;
    }
    case "crystal": {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const col = ["#b48cff", "#7ee0ff", "#ff9ad5", "#9fe3f0"][p.variant % 4];
      drawGlow(ctx, sx, sy - 30, 70, col, 0.36 + Math.sin(time * 2.2 + p.variant) * 0.12);
      ctx.restore();
      sparkle(ctx, sx + Math.sin(time * 1.1 + p.variant * 2) * 16, sy - 60 - ((time * 14 + p.variant * 9) % 30), 4, "#ffffff", time);
      break;
    }
    case "lantern": {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, sx + 20, sy - 68, 80, "#ffd98a", 0.42 + Math.sin(time * 3 + p.x) * 0.05);
      ctx.restore();
      break;
    }
    case "chest": {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, sx, sy - 40, 50, "#ffe58a", 0.3 + Math.sin(time * 2.6) * 0.1);
      ctx.restore();
      sparkle(ctx, sx - 14 + Math.sin(time * 1.7) * 6, sy - 52 - ((time * 18) % 22), 4, "#fff6c9", time * 2);
      break;
    }
    default:
  }
}

/* ---------------------------------- nền ---------------------------------- */

/** Màu nền rừng sâu, cũng dùng để xoá màn hình ngoài phạm vi nền dựng sẵn. */
export const GROUND_CLEAR = "#457a62";

export interface Ground {
  c: HTMLCanvasElement;
  /** Nửa bề rộng / cao (đơn vị thế giới, trục y đã nhân ISO). */
  hx: number;
  hy: number;
  scale: number;
}

function arenaPath(g: Ctx, map: GameMap, grow = 1) {
  const n = 2 / map.pow;
  g.beginPath();
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const x = Math.sign(c) * Math.pow(Math.abs(c), n) * map.ax * grow;
    const y = Math.sign(s) * Math.pow(Math.abs(s), n) * map.ay * grow * ISO_Y;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

export function bakeGround(map: GameMap): Ground {
  const rng = new Rng(map.seed + 9);
  const ext = map.kind === "hub" ? 1.7 : 1.62;
  const hx = map.ax * ext;
  const hy = map.ay * ext * ISO_Y;
  const scale = 1;
  const [c, g] = makeCanvas(hx * 2 * scale, hy * 2 * scale);
  g.scale(scale, scale);
  g.translate(hx, hy);
  g.lineCap = "round";
  g.lineJoin = "round";

  // 1. Nền rừng sâu bên ngoài
  const hub = map.kind === "hub";
  g.fillStyle = GROUND_CLEAR;
  g.fillRect(-hx, -hy, hx * 2, hy * 2);
  for (let i = 0; i < 260; i++) {
    const x = rng.range(-hx, hx);
    const y = rng.range(-hy, hy);
    g.fillStyle = i % 2 ? "rgba(46,84,74,0.34)" : "rgba(98,150,110,0.24)";
    g.beginPath();
    g.ellipse(x, y, rng.range(50, 150), rng.range(20, 56), 0, 0, TAU);
    g.fill();
  }

  // 2. Viền bóng râm quanh khoảng trống
  arenaPath(g, map, 1.05);
  g.fillStyle = "#6f9f62";
  g.fill();

  // 3. Cỏ trong arena
  arenaPath(g, map, 1);
  const grad = g.createLinearGradient(0, -map.ay * ISO_Y, 0, map.ay * ISO_Y);
  grad.addColorStop(0, hub ? "#a6cf7a" : "#9fcf7c");
  grad.addColorStop(1, hub ? "#b4d982" : "#aed886");
  g.fillStyle = grad;
  g.fill();
  g.save();
  arenaPath(g, map, 1);
  g.clip();
  // mảng sáng / tối
  for (let i = 0; i < 150; i++) {
    const a = rng.range(0, TAU);
    const r = Math.sqrt(rng.next()) * map.ax;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * ISO_Y;
    const big = rng.range(60, 190);
    g.fillStyle = i % 3 === 0 ? "rgba(132,186,104,0.42)" : i % 3 === 1 ? "rgba(196,232,150,0.4)" : "rgba(160,210,120,0.4)";
    g.beginPath();
    g.ellipse(x, y, big, big * rng.range(0.28, 0.42), rng.range(-0.3, 0.3), 0, TAU);
    g.fill();
  }
  // bóng râm từ hàng cây quanh mép
  g.strokeStyle = "rgba(70,120,84,0.3)";
  g.lineWidth = 150;
  arenaPath(g, map, 1.02);
  g.stroke();
  g.strokeStyle = "rgba(70,120,84,0.22)";
  g.lineWidth = 280;
  arenaPath(g, map, 1.04);
  g.stroke();

  // 4. Lối mòn
  const dirt = (x: number, y: number, rx: number, ry: number, col: string) => {
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(x, y * ISO_Y, rx, ry * ISO_Y, 0, 0, TAU);
    g.fill();
  };
  const pathTo = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 34);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const wob = Math.sin(t * 7 + x0) * 26 * (hub ? Math.sin(t * Math.PI) : 1);
        const x = x0 + (x1 - x0) * t + wob;
        const y = y0 + (y1 - y0) * t;
        const r = w * (0.82 + Math.sin(i * 1.9) * 0.18);
        if (pass === 0) dirt(x, y, r + 12, r + 12, "rgba(190,170,120,0.5)");
        else dirt(x, y, r, r, "#e6cf9f");
      }
    }
  };
  if (hub) {
    for (const q of map.paths ?? []) pathTo(q.x0, q.y0, q.x1, q.y1, q.w);
    for (const q of map.plazas ?? []) dirt(q.x, q.y, q.rx + 16, q.ry + 16, "rgba(190,170,120,0.55)");
    for (const q of map.plazas ?? []) dirt(q.x, q.y, q.rx, q.ry, "#e6cf9f");
  } else {
    pathTo(0, map.ay * 0.98, 0, map.altarR + 30, 62);
  }
  // sỏi và đốm đất
  for (let i = 0; i < (hub ? 130 : 110); i++) {
    const a = rng.range(0, TAU);
    const r = Math.sqrt(rng.next()) * map.ax * 0.95;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * ISO_Y;
    g.fillStyle = i % 2 ? "rgba(214,206,190,0.8)" : "rgba(120,170,96,0.6)";
    g.beginPath();
    g.ellipse(x, y, rng.range(3, 8), rng.range(2, 4), 0, 0, TAU);
    g.fill();
  }
  // nét cỏ nhỏ
  g.lineWidth = 2;
  for (let i = 0; i < (hub ? 900 : 800); i++) {
    const a = rng.range(0, TAU);
    const r = Math.sqrt(rng.next()) * map.ax;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * ISO_Y;
    g.strokeStyle = i % 2 ? "rgba(112,168,90,0.7)" : "rgba(214,240,170,0.7)";
    g.beginPath();
    g.moveTo(x - 4, y);
    g.lineTo(x - 2, y - 6);
    g.moveTo(x, y);
    g.lineTo(x + 1, y - 8);
    g.moveTo(x + 4, y);
    g.lineTo(x + 5, y - 5);
    g.stroke();
  }

  // 5. Hồ nước
  if (map.pond) {
    const p = map.pond;
    const py = p.y * ISO_Y;
    g.fillStyle = "#e9dcb0";
    g.beginPath();
    g.ellipse(p.x, py, p.rx + 22, (p.ry + 22) * ISO_Y, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.ellipse(p.x, py, p.rx, p.ry * ISO_Y, 0, 0, TAU);
    const wg = g.createLinearGradient(0, py - p.ry * ISO_Y, 0, py + p.ry * ISO_Y);
    wg.addColorStop(0, "#7fd6e2");
    wg.addColorStop(1, "#5bb6d6");
    g.fillStyle = wg;
    g.fill();
    g.strokeStyle = alpha(OUTLINE, 0.75);
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.24)";
    g.beginPath();
    g.ellipse(p.x - p.rx * 0.2, py - p.ry * 0.18, p.rx * 0.55, p.ry * 0.2, -0.1, 0, TAU);
    g.fill();
    // lá súng
    for (let i = 0; i < 7; i++) {
      const a = rng.range(0, TAU);
      const r = rng.range(0.25, 0.75);
      const x = p.x + Math.cos(a) * p.rx * r;
      const y = py + Math.sin(a) * p.ry * r * ISO_Y;
      g.beginPath();
      g.moveTo(x, y);
      g.ellipse(x, y, 16, 8, 0, 0.5, TAU - 0.2);
      g.closePath();
      g.fillStyle = "#7fc65c";
      g.fill();
      g.strokeStyle = alpha(OUTLINE, 0.7);
      g.lineWidth = 2;
      g.stroke();
      if (i % 3 === 0) {
        for (let k = 0; k < 5; k++) {
          const fa = (k / 5) * TAU;
          g.beginPath();
          g.ellipse(x + Math.cos(fa) * 4, y - 4 + Math.sin(fa) * 2.4, 4, 2.6, fa, 0, TAU);
          g.fillStyle = "#ffc8dc";
          g.fill();
        }
      }
    }
  }

  // 6. Bệ đá Rift ở trung tâm (dungeon)
  if (map.altarR > 0) {
    const R = map.altarR;
    const ring = (r: number, col: string, lw = 3) => {
      g.beginPath();
      g.ellipse(0, 0, r, r * ISO_Y, 0, 0, TAU);
      g.fillStyle = col;
      g.fill();
      if (lw) {
        g.strokeStyle = alpha(OUTLINE, 0.7);
        g.lineWidth = lw;
        g.stroke();
      }
    };
    ring(R + 16, "rgba(120,150,110,0.5)", 0);
    ring(R, "#cfc9d6");
    ring(R - 20, "#ddd8e6");
    ring(R - 62, "#c3bdd0");
    ring(R - 78, "#e6e1ee");
    // khe gạch
    g.strokeStyle = alpha("#8c84a4", 0.8);
    g.lineWidth = 2.2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      g.beginPath();
      g.moveTo(Math.cos(a) * (R - 20), Math.sin(a) * (R - 20) * ISO_Y);
      g.lineTo(Math.cos(a) * R, Math.sin(a) * R * ISO_Y);
      g.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2;
      g.beginPath();
      g.moveTo(Math.cos(a) * (R - 78), Math.sin(a) * (R - 78) * ISO_Y);
      g.lineTo(Math.cos(a) * (R - 62), Math.sin(a) * (R - 62) * ISO_Y);
      g.stroke();
    }
    // rune ngôi sao
    g.save();
    g.scale(1, ISO_Y);
    starPath(g, 0, 0, R - 86, (R - 86) * 0.42, 8, 0);
    g.strokeStyle = "rgba(160,120,240,0.8)";
    g.lineWidth = 5;
    g.stroke();
    g.beginPath();
    g.arc(0, 0, (R - 86) * 0.34, 0, TAU);
    g.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + TAU / 16;
      g.beginPath();
      g.arc(Math.cos(a) * (R - 41), Math.sin(a) * (R - 41), 7, 0, TAU);
      g.fillStyle = "rgba(160,120,240,0.75)";
      g.fill();
    }
    g.restore();
    // rêu
    for (let i = 0; i < 9; i++) {
      const a = rng.range(0, TAU);
      g.fillStyle = "rgba(143,208,108,0.85)";
      g.beginPath();
      g.ellipse(Math.cos(a) * R, Math.sin(a) * R * ISO_Y, rng.range(14, 28), rng.range(5, 10), 0, 0, TAU);
      g.fill();
    }
  }
  g.restore();

  // 7. Viền mép arena: nét cỏ sẫm
  arenaPath(g, map, 1);
  g.strokeStyle = "rgba(74,43,41,0.2)";
  g.lineWidth = 4;
  g.stroke();
  return { c, hx, hy, scale };
}

/** Gợn nước và lấp lánh trên hồ. */
export function drawPondFx(ctx: Ctx, map: GameMap, time: number) {
  const p = map.pond;
  if (!p) return;
  const py = p.y * ISO_Y;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(p.x, py, p.rx - 4, (p.ry - 4) * ISO_Y, 0, 0, TAU);
  ctx.clip();
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  for (let i = 0; i < 7; i++) {
    const t = (time * 0.22 + i / 7) % 1;
    const x = p.x - p.rx + ((i * 173) % (p.rx * 2));
    const y = py - p.ry * ISO_Y * 0.7 + ((i * 97) % (p.ry * ISO_Y * 1.4));
    const w = 14 + t * 26;
    ctx.globalAlpha = Math.sin(t * Math.PI) * 0.8;
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x, y - 4, x + w, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 6; i++) {
    const tw = Math.sin(time * 2.4 + i * 1.7);
    if (tw < 0.2) continue;
    sparkle(ctx, p.x + Math.cos(i * 2.3) * p.rx * 0.6, py + Math.sin(i * 3.1) * p.ry * ISO_Y * 0.6, 5 * tw, "#ffffff", time);
  }
  ctx.restore();
}

/** Ánh rune thở nhịp trên bệ đá trung tâm. */
export function drawAltarFx(ctx: Ctx, map: GameMap, time: number, power: number) {
  if (map.altarR <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  drawGlow(ctx, 0, 0, map.altarR * 1.5, "#a77bff", (0.16 + Math.sin(time * 1.6) * 0.05) * (0.6 + power), ISO_Y);
  ctx.restore();
}

