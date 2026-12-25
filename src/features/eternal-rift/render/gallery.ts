/**
 * Bảng "asset benchmark": hiển thị rig nhân vật ở 8 hướng với nhiều bộ trang bị
 * và animation để duyệt hình ảnh. Mở bằng /play?gallery=1.
 */

import { DIR_NAMES, dirAngle } from "../core/math";
import { ITEM_BASE_BY_ID } from "../data/equipment";
import { type Appearance, drawChibi, type Outfit } from "./chibi";
import { type AnimName, poseFor } from "./chibiAnim";
import type { MonsterKey } from "../data/monsters";
import { createEnemy } from "../game/enemies";
import type { PropKind } from "../game/map";
import type { Enemy, EnemyAnim } from "../game/types";
import { type Ctx, groundShadow } from "./draw";
import { drawProp, drawPropFx } from "./env";
import { drawMonster } from "./monsters";

const MON_KEYS: MonsterKey[] = ["slime", "gold_slime", "spore", "boar", "wisp", "fairy", "brute", "thorn_knight", "sporecaster", "dummy", "king_slime", "treant", "nyx"];
const ANIMS: EnemyAnim[] = ["idle", "move", "windup", "attack", "cast", "rest"];
const monCache = new Map<string, Enemy>();

function monsterSheet(ctx: Ctx, w: number, h: number, time: number, font: string, bossOnly: boolean) {
  ctx.fillStyle = "#a9d27c";
  ctx.fillRect(0, 0, w, h);
  const keys = bossOnly ? MON_KEYS.slice(10) : MON_KEYS.slice(0, 10);
  const cols = bossOnly ? 3 : 5;
  const rows = bossOnly ? 2 : 2;
  const sc = bossOnly ? Math.min(w / 1280, h / 760) * 1.5 : Math.min(w / 1280, h / 760) * 2.3;
  ctx.font = `700 14px ${font}`;
  ctx.textAlign = "center";
  const count = bossOnly ? 6 : keys.length;
  for (let i = 0; i < count; i++) {
    const key = keys[i % keys.length];
    const id = `${key}${i}`;
    let e = monCache.get(id);
    if (!e) {
      e = createEnemy(key, 0, 0, 1, 1, null);
      e.spawnT = 0;
      monCache.set(id, e);
    }
    const idx = Math.floor(time / 1.6 + (bossOnly && i >= 3 ? 3 : 0)) % ANIMS.length;
    e.anim = ANIMS[idx];
    e.state = e.anim === "windup" ? "windup" : e.anim === "attack" ? "attack" : e.anim === "rest" ? (key === "treant" ? "tired" : "rest") : "idle";
    e.stateT = (time % 1.6) * 0.6;
    e.animT = time;
    e.mem.air = 1;
    if (bossOnly) e.phase = i >= 3 ? (key === "nyx" ? 2 : 1) : 0;
    const cx = (w / cols) * ((i % cols) + 0.5);
    const cy = (h / rows) * (Math.floor(i / cols) + (bossOnly ? 0.9 : 0.8));
    groundShadow(ctx, cx, cy, e.radius * sc * 0.9);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);
    drawMonster(ctx, e, time);
    ctx.restore();
    ctx.fillStyle = "#4a2b29";
    ctx.fillText(`${key} · ${e.anim}`, cx, cy + 26);
  }
}

const PROP_KINDS: PropKind[] = ["tree", "tree", "tree", "pine", "mushroom_giant", "mushroom_giant", "mushroom_giant", "rock", "stump", "bush", "flower", "grass", "fern", "mushroom_small", "lantern", "crystal", "tent", "campfire", "portal", "signpost", "log", "chest", "anvil", "rack"];

function propSheet(ctx: Ctx, w: number, h: number, time: number) {
  ctx.fillStyle = "#a9d27c";
  ctx.fillRect(0, 0, w, h);
  const cols = 8;
  const rows = 3;
  PROP_KINDS.forEach((kind, i) => {
    const cx = (w / cols) * ((i % cols) + 0.5);
    const cy = (h / rows) * (Math.floor(i / cols) + 0.92);
    const big = kind === "tree" || kind === "pine" || kind === "tent" || kind === "portal" || kind === "mushroom_giant";
    const p = { kind, x: i * 40, y: 0, scale: big ? 0.62 : 1.2, flip: false, variant: i % 3, shade: kind === "pine" ? 0.5 : 0, tall: false, alpha: 1 };
    drawProp(ctx, p, cx, cy, time);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(p.scale, p.scale);
    drawPropFx(ctx, p, 0, 0, time);
    ctx.restore();
  });
}

export const LOOK_MALE: Appearance = { gender: "male", skin: "#fcd9b8", hair: "#8a5a3c", eyes: "#2fa7b5" };
export const LOOK_FEMALE: Appearance = { gender: "female", skin: "#fde0c4", hair: "#f2a36b", eyes: "#c2557a" };

function outfit(ids: string[]): Outfit {
  const o: Outfit = {};
  for (const id of ids) {
    const v = ITEM_BASE_BY_ID[id].visual;
    if (v.slot === "head") o.head = v.look;
    else if (v.slot === "armor") o.armor = v.look;
    else if (v.slot === "pants") o.pants = v.look;
    else if (v.slot === "gloves") o.gloves = v.look;
    else if (v.slot === "boots") o.boots = v.look;
    else if (v.slot === "mainHand") o.weapon = v.look;
    else o.offhand = v.look;
  }
  return o;
}

const ROWS: { look: Appearance; outfit: Outfit; anim: AnimName; label: string }[] = [
  { look: LOOK_MALE, outfit: outfit(["armor_traveler_tunic", "pants_cloth", "gloves_leather", "boots_leather", "weapon_iron_sword", "offhand_wood_shield"]), anim: "idle", label: "male · starter · idle" },
  { look: LOOK_FEMALE, outfit: outfit(["armor_royal_coat", "pants_royal", "gloves_silk", "boots_winged", "weapon_star_staff", "head_witch_hat"]), anim: "idle", label: "female · royal · idle" },
  { look: LOOK_MALE, outfit: outfit(["armor_forest_tunic", "pants_forest", "gloves_forest", "boots_forest", "weapon_leaf_bow", "head_leaf_cap"]), anim: "run", label: "male · forest · run" },
  { look: LOOK_FEMALE, outfit: outfit(["armor_knight_plate", "pants_plate", "gloves_gauntlet", "boots_plate", "weapon_dragon_greatsword", "head_iron_helm"]), anim: "idle", label: "female · knight · idle" },
  { look: LOOK_MALE, outfit: outfit(["armor_star_robe", "pants_royal", "gloves_silk", "boots_leather", "weapon_eclipse_staff", "head_feather_cap"]), anim: "cast", label: "male · robe · cast" },
  { look: LOOK_FEMALE, outfit: outfit(["armor_sun_shirt", "pants_cloth", "boots_leather", "weapon_crystal_sword", "offhand_knight_shield", "head_rift_crown"]), anim: "slash1", label: "female · sun · slash" },
];

export function drawGallery(ctx: Ctx, w: number, h: number, time: number, font: string, page: number) {
  if (page === 6 || page === 7) return monsterSheet(ctx, w, h, time, font, page === 7);
  if (page === 8) return propSheet(ctx, w, h, time);
  ctx.fillStyle = "#f3dccf";
  ctx.fillRect(0, 0, w, h);
  if (page >= 2) {
    // phóng to để soi chi tiết
    const sc = Math.min(w / 1280, h / 760) * 3.4;
    const set = page === 2 ? [ROWS[0], ROWS[1]] : page === 3 ? [ROWS[2], ROWS[3]] : [ROWS[4], ROWS[5]];
    const dirs = page >= 5 ? [6, 7, 0, 4, 5] : [2, 1, 0, 6, 3];
    set.forEach((row, r) => {
      dirs.forEach((dir, i) => {
        const pose = poseFor(row.anim === "run" ? "run" : "idle", 0, time, row.outfit.weapon?.kind ?? null, !!row.outfit.offhand);
        drawChibi(ctx, { x: (w / 5) * (i + 0.5), y: (h / 2) * (r + 0.9), scale: sc, angle: dirAngle(dir), pose, look: row.look, outfit: row.outfit, time });
      });
    });
    return;
  }
  const rows = page === 0 ? ROWS : ROWS.map((r, i) => ({ ...r, anim: (["slash2", "thrust", "shoot", "chop", "spin", "victory"] as AnimName[])[i] }));
  const scale = Math.min(w / 1280, h / 760) * 1.25;
  const colW = w / 8;
  const rowH = h / rows.length;
  ctx.font = `700 ${13 * scale}px ${font}`;
  ctx.textAlign = "center";
  rows.forEach((row, r) => {
    const cy = rowH * (r + 0.82);
    for (let d = 0; d < 8; d++) {
      // thứ tự cột: S, SE, E, NE, N, NW, W, SW
      const dir = [2, 1, 0, 7, 6, 5, 4, 3][d];
      const cx = colW * (d + 0.5);
      const u = (time * 1.1 + d * 0.0) % 1.4;
      const pose = poseFor(row.anim, Math.min(1, u), time, row.outfit.weapon?.kind ?? null, !!row.outfit.offhand);
      drawChibi(ctx, { x: cx, y: cy, scale, angle: dirAngle(dir), pose, look: row.look, outfit: row.outfit, time });
      if (r === 0) {
        ctx.fillStyle = "#4a2b29";
        ctx.fillText(DIR_NAMES[dir], cx, 16 * scale);
      }
    }
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(74,43,41,0.55)";
    ctx.fillText(row.label, 8, rowH * r + 30 * scale);
    ctx.textAlign = "center";
  });
}
