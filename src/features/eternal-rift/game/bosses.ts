/**
 * BossController (GDD 11.3): Mini Boss wave 5, Hộ Vệ wave 10, Boss cuối wave 15.
 * Mỗi boss có bộ đòn riêng, nhiều phase theo máu, mọi đòn đều có cảnh báo
 * (telegraph) và có khoảng nghỉ để người chơi phản công.
 */

import { clamp, dist, lerp, TAU } from "../core/math";
import { rnd } from "../core/rng";
import { cancelZone, face, setState, speedOf, stepE, touching } from "./enemies";
import { clampToMap, insideMap } from "./map";
import type { Enemy, Zone } from "./types";
import type { World } from "./world";

export function updateBoss(world: World, e: Enemy, dt: number) {
  e.animT += dt;
  if (e.spawnT > 0) {
    e.spawnT -= dt;
    return;
  }
  if (world.bossIntroT > 0) {
    e.anim = "idle";
    face(e, Math.atan2(world.player.y - e.y, world.player.x - e.x));
    return;
  }
  e.stateT += dt;
  e.cd = Math.max(0, e.cd - dt);
  e.cd2 = Math.max(0, e.cd2 - dt);
  if (world.player.dead) {
    e.anim = "idle";
    e.z = Math.max(0, e.z - dt * 600);
    return;
  }
  if (e.state === "intro") setState(e, "idle");
  if (e.key === "king_slime") kingSlime(world, e, dt);
  else if (e.key === "treant") treant(world, e, dt);
  else nyx(world, e, dt);
}

function zoneOf(world: World, e: Enemy): Zone | null {
  const id = e.mem.zone;
  if (!id) return null;
  return world.zones.find((z) => z.id === id) ?? null;
}

function summonedAlive(world: World) {
  let n = 0;
  for (const o of world.enemies) if (!o.dead && o.summoned) n++;
  return n + world.markers.length;
}

/** Hiệu ứng chuyển phase dùng chung. */
function phaseShift(world: World, e: Enemy, phase: number, text: string, color: string) {
  e.phase = phase;
  cancelZone(world, e);
  setState(e, "roar");
  e.z = 0;
  e.invuln = true;
  world.projectiles = world.projectiles.filter((pr) => pr.owner === "player");
  world.fx.flash(color, 0.5);
  world.fx.shake(0.8);
  world.sfx("bossRoar");
  world.focusCamera(e.x, e.y, 1.1);
  for (let i = 0; i < 3; i++) world.fx.ring(e.x, e.y, 40, 320 + i * 140, 0.6 + i * 0.15, color, 8);
  world.banner = { title: text, sub: `${e.def.name} · Phase ${phase + 1}`, kind: "boss", t: 0, dur: 2.2 };
  // đẩy người chơi ra xa, không gây sát thương
  const p = world.player;
  const a = Math.atan2(p.y - e.y, p.x - e.x);
  const d = dist(p.x, p.y, e.x, e.y);
  if (d < 320) {
    p.vx += Math.cos(a) * 620;
    p.vy += Math.sin(a) * 620;
  }
}

/* ================================ VUA SLIME =============================== */

const KS_P1 = ["jump", "spit", "jump", "summon"];
const KS_P2 = ["triple", "spit", "jump", "summon", "triple", "spit"];

function ksStartJump(world: World, e: Enemy, air: number) {
  const p = world.player;
  setState(e, "air");
  e.mem.sx = e.x;
  e.mem.sy = e.y;
  e.mem.air = air;
  const z = world.addZone({
    x: p.x, y: p.y, r: 168, delay: air, dmg: e.dmg * 1.35, owner: "enemy", style: "shadow", knock: 400,
    onTrigger: (zz) => {
      world.fx.shake(0.75);
      world.hitstop = Math.max(world.hitstop, 0.05);
      world.fx.ring(zz.x, zz.y, 40, zz.r * 1.15, 0.4, "#b6f08a", 10, true);
      world.fx.ring(zz.x, zz.y, 40, zz.r * 1.8, 0.6, "#ffffff", 5);
      world.fx.dust(zz.x, zz.y, 14);
      world.fx.burst(zz.x, zz.y, 10, 22, { kind: "bubble", color: ["#8fd65a", "#c8f7a0", "#5fae3a"], speed: [140, 460], up: [120, 420], life: [0.4, 0.9], size: [5, 11] });
      world.sfx("thud");
      if (e.phase >= 1 && !e.dead) {
        const off = rnd(0, TAU);
        for (let k = 0; k < 10; k++) {
          world.spawnProjectile({ owner: "enemy", x: zz.x, y: zz.y, z: 24, angle: off + (k / 10) * TAU, speed: 250, dmg: e.dmg * 0.7, kind: "slimeball", r: 13, life: 2.2, color: "#8fd65a" });
        }
      }
    },
  });
  e.mem.zone = z.id;
  world.sfx("dash", 0.7);
  world.fx.dust(e.x, e.y, 10);
}

function kingSlime(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const m = e.mem;
  const d = dist(e.x, e.y, p.x, p.y);
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  const p2 = e.phase >= 1;
  if (!p2 && e.hp < e.maxHp * 0.5 && (e.state === "idle" || e.state === "rest")) {
    phaseShift(world, e, 1, "VUA SLIME NỔI GIẬN!", "#b6f08a");
    return;
  }
  switch (e.state) {
    case "roar":
      e.anim = "cast";
      if (e.stateT >= 1.1) {
        e.invuln = false;
        setState(e, "idle");
      }
      break;
    case "idle": {
      e.anim = "move";
      face(e, ang);
      const hop = (e.animT * 1.6) % 1;
      if (d > 150) stepE(e, ang, speedOf(e) * (hop < 0.6 ? 1.3 : 0.1), dt);
      if (e.stateT >= (p2 ? 0.75 : 1.15)) {
        const list = p2 ? KS_P2 : KS_P1;
        m.i = ((m.i ?? -1) + 1) % list.length;
        let next = list[m.i];
        if (next === "summon" && summonedAlive(world) >= 5) next = "spit";
        if (next === "jump" || next === "triple") {
          m.n = next === "triple" ? 3 : 1;
          setState(e, "squat");
        } else {
          setState(e, next);
        }
      }
      break;
    }
    case "squat":
      e.anim = "windup";
      if (e.stateT >= (m.n > 1 || p2 ? 0.34 : 0.48)) ksStartJump(world, e, (m.n ?? 1) > 1 ? 0.8 : p2 ? 0.98 : 1.15);
      break;
    case "air": {
      e.anim = "air";
      const air = m.air ?? 1;
      const u = clamp(e.stateT / air, 0, 1);
      const z = zoneOf(world, e);
      // bóng đổ bám theo người chơi trong 60% đầu rồi khoá vị trí
      if (z && !z.triggered && u < 0.6) {
        z.x = lerp(z.x, p.x, Math.min(1, dt * 7));
        z.y = lerp(z.y, p.y, Math.min(1, dt * 7));
      }
      const tx = z ? z.x : e.x;
      const ty = z ? z.y : e.y;
      const k = u < 0.6 ? u / 0.6 : 1;
      e.x = lerp(m.sx ?? e.x, tx, k * k * (3 - 2 * k));
      e.y = lerp(m.sy ?? e.y, ty, k * k * (3 - 2 * k));
      e.z = Math.sin(u * Math.PI) * 430;
      if (u >= 1) {
        e.z = 0;
        m.zone = 0;
        m.n = (m.n ?? 1) - 1;
        setState(e, m.n > 0 ? "squat" : "rest");
        m.restFor = p2 ? 1.05 : 1.35;
      }
      break;
    }
    case "spit": {
      e.anim = e.stateT < 0.5 ? "windup" : "cast";
      face(e, ang);
      const shots = 3;
      const idx = Math.floor((e.stateT - 0.5) / 0.36);
      if (e.stateT >= 0.5 && idx >= (m.shot ?? 0) && idx < shots) {
        m.shot = idx + 1;
        const n = p2 ? 7 : 5;
        for (let k = 0; k < n; k++) {
          const off = (k - (n - 1) / 2) * 0.21 + (idx % 2 ? 0.105 : 0);
          world.spawnProjectile({ owner: "enemy", x: e.x, y: e.y, z: 50, angle: ang + off, speed: 320, dmg: e.dmg * 0.8, kind: "slimeball", r: 14, life: 2.6, color: "#8fd65a" });
        }
        world.sfx("poison", 0.7);
        world.fx.burst(e.x, e.y, 60, 8, { kind: "bubble", color: ["#8fd65a", "#c8f7a0"], speed: [60, 220], up: [60, 200], life: [0.3, 0.6], size: [4, 8] });
      }
      if (e.stateT >= 0.5 + shots * 0.36 + 0.2) {
        m.shot = 0;
        setState(e, "rest");
        m.restFor = 0.7;
      }
      break;
    }
    case "summon":
      e.anim = "cast";
      if (e.stateT >= 0.8) {
        const n = p2 ? 4 : 3;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU + rnd(0, 1);
          const pos = { x: e.x + Math.cos(a) * 150, y: e.y + Math.sin(a) * 150 };
          clampToMap(world.map, pos, 80);
          world.queueSpawn(p2 && k === 0 ? "spore" : "slime", pos.x, pos.y, null, true, 0.7);
        }
        world.sfx("cast");
        setState(e, "rest");
        m.restFor = 0.6;
      }
      break;
    default:
      e.anim = "rest";
      if (e.stateT >= (m.restFor ?? 1)) setState(e, "idle");
  }
}

/* ============================== HỘ VỆ CỔ THỤ ============================= */

function rootLines(world: World, e: Enemy, base: number, count: number, spread: number) {
  for (let k = 0; k < count; k++) {
    const a = base + (k - (count - 1) / 2) * spread;
    world.addZone({
      x: e.x, y: e.y, shape: "line", angle: a, len: 820, width: 76, delay: 0.95, dmg: e.dmg, owner: "enemy", style: "root", knock: 220,
      onTrigger: (z) => {
        for (let s = 1; s <= 7; s++) {
          const x = z.x + Math.cos(z.angle) * z.len * (s / 7.5);
          const y = z.y + Math.sin(z.angle) * z.len * (s / 7.5);
          world.fx.burst(x, y, 4, 3, { kind: "shard", color: ["#7a5236", "#a87c52", "#5f8f3a"], speed: [40, 160], up: [200, 460], life: [0.35, 0.7], size: [4, 8] });
        }
        world.fx.shake(0.25);
        world.sfx("thud", 0.6);
      },
    });
  }
  world.sfx("telegraph", 0.5);
}

function thornRing(world: World, e: Enemy, n: number, off: number, speed: number) {
  for (let k = 0; k < n; k++) {
    world.spawnProjectile({ owner: "enemy", x: e.x, y: e.y, z: 40, angle: off + (k / n) * TAU, speed, dmg: e.dmg * 0.7, kind: "thorn", r: 11, life: 3.4, color: "#a6e06c" });
  }
  world.sfx("shoot", 0.6);
}

/**
 * Đòn nện của Hộ Vệ. Thân boss là vật cản nên người đứng sát không còn chạy xuyên
 * qua nó để thoát: vùng nện và thời gian cảnh báo phải đủ cho người cận chiến kịp
 * chạy vòng ra ngoài (khoảng 215px trong hơn 1 giây).
 */
const TREANT_SLAM_R = 220;
const TREANT_SLAM_DELAY = 1.15;

function treant(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const m = e.mem;
  const d = dist(e.x, e.y, p.x, p.y);
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  const p2 = e.phase >= 1;
  if (!p2 && e.hp < e.maxHp * 0.5 && (e.state === "idle" || e.state === "rest" || e.state === "tired")) {
    phaseShift(world, e, 1, "CƠN THỊNH NỘ CỦA RỪNG GIÀ", "#a6e06c");
    m.count = 0;
    return;
  }
  switch (e.state) {
    case "roar":
      e.anim = "cast";
      if (Math.random() < dt * 30) world.fx.burst(e.x + rnd(-260, 260), e.y + rnd(-200, 200), rnd(200, 360), 1, { kind: "leaf", color: ["#8fd65a", "#f2c14e", "#e98f4a"], speed: [20, 80], up: [-60, -20], life: [1, 1.8], size: [5, 9], g: 60 });
      if (e.stateT >= 1.2) {
        e.invuln = false;
        setState(e, "idle");
      }
      break;
    case "idle": {
      e.anim = "move";
      face(e, ang);
      if (d > 280) stepE(e, ang, speedOf(e), dt);
      if (e.stateT < (p2 ? 0.85 : 1.25)) break;
      // sau 3 đòn thì nghỉ lấy sức: cửa sổ phản công
      if ((m.count ?? 0) >= 3) {
        m.count = 0;
        setState(e, "tired");
        world.fx.text(e.x, e.y, e.def.height + 20, "Kiệt sức!", "#ffe86b", 20, true);
        break;
      }
      m.count = (m.count ?? 0) + 1;
      m.i = (m.i ?? -1) + 1;
      const list = p2 ? ["roots", "ring", "seeds", "slam", "roots", "summon"] : ["roots", "seeds", "slam", "summon"];
      let next = list[m.i % list.length];
      if (next === "slam" && d > 330) next = "roots";
      if (next === "roots" && d < 190) next = "slam";
      if (next === "summon" && summonedAlive(world) >= 4) next = "seeds";
      setState(e, next);
      m.fired = 0;
      if (next === "slam") {
        const cx = e.x + Math.cos(ang) * 130;
        const cy = e.y + Math.sin(ang) * 130;
        world.addZone({
          x: cx, y: cy, r: TREANT_SLAM_R, delay: TREANT_SLAM_DELAY, dmg: e.dmg * 1.5, owner: "enemy", style: "slam", knock: 460,
          onTrigger: (z) => {
            world.fx.shake(0.9);
            world.hitstop = Math.max(world.hitstop, 0.06);
            world.fx.ring(z.x, z.y, 40, z.r, 0.4, "#e9d2a8", 10, true);
            world.fx.ring(z.x, z.y, 40, z.r * 1.6, 0.65, "#ffffff", 5);
            world.fx.dust(z.x, z.y, 16);
            world.fx.burst(z.x, z.y, 6, 20, { kind: "shard", color: ["#7a5236", "#a87c52", "#c9a57a"], speed: [160, 480], up: [200, 560], life: [0.4, 0.9], size: [5, 10] });
            world.sfx("thud");
            if (e.phase >= 1 && !e.dead) thornRing(world, e, 14, rnd(0, TAU), 250);
          },
        });
        world.sfx("telegraph", 0.6);
      }
      break;
    }
    case "roots":
      e.anim = e.stateT < 1.5 ? "windup" : "attack";
      if (e.stateT >= 0.55 && !m.fired) {
        m.fired = 1;
        m.ang = ang;
        rootLines(world, e, ang, p2 ? 5 : 3, p2 ? 0.3 : 0.36);
      }
      if (p2 && e.stateT >= 1.3 && m.fired === 1) {
        m.fired = 2;
        rootLines(world, e, (m.ang ?? ang) + 0.15, 4, 0.3);
      }
      if (e.stateT >= (p2 ? 2.5 : 1.9)) {
        setState(e, "rest");
        m.restFor = 0.7;
      }
      break;
    case "slam":
      e.anim = e.stateT < TREANT_SLAM_DELAY ? "windup" : "attack";
      if (e.stateT >= TREANT_SLAM_DELAY + 0.4) {
        setState(e, "rest");
        m.restFor = 0.9;
      }
      break;
    case "seeds":
      e.anim = "cast";
      if (e.stateT >= 0.6 && !m.fired) {
        m.fired = 1;
        const n = p2 ? 7 : 5;
        for (let k = 0; k < n; k++) {
          const a = rnd(0, TAU);
          const r = k === 0 ? 0 : rnd(100, 300);
          const pos = { x: p.x + Math.cos(a) * r + (k === 0 ? p.vx * 0.5 : 0), y: p.y + Math.sin(a) * r + (k === 0 ? p.vy * 0.5 : 0) };
          clampToMap(world.map, pos, 60);
          world.addZone({
            x: pos.x, y: pos.y, r: 96, delay: 1 + k * 0.16, dmg: e.dmg * 0.9, owner: "enemy", style: "seed", knock: 240,
            onTrigger: (z) => {
              world.explosionFx(z.x, z.y, z.r, "#c6e86f");
              if (e.phase >= 1) {
                world.addZone({ x: z.x, y: z.y, r: 82, delay: 0, linger: 3, tick: 0.5, dmg: 0, tickDmg: e.dmg * 0.3, owner: "enemy", style: "bramble", slow: 0.3 });
              }
            },
          });
        }
        world.sfx("shoot", 0.7);
      }
      if (e.stateT >= 1.5) {
        setState(e, "rest");
        m.restFor = 0.6;
      }
      break;
    case "ring":
      e.anim = "cast";
      if (e.stateT >= 0.6 && !m.fired) {
        m.fired = 1;
        m.ang = rnd(0, TAU);
        thornRing(world, e, 16, m.ang, 240);
      }
      if (e.stateT >= 1.15 && m.fired === 1) {
        m.fired = 2;
        thornRing(world, e, 16, (m.ang ?? 0) + TAU / 32, 240);
      }
      if (e.stateT >= 1.7) {
        setState(e, "rest");
        m.restFor = 0.5;
      }
      break;
    case "summon":
      e.anim = "cast";
      if (e.stateT >= 0.9) {
        const keys = p2 ? (["slime", "spore", "boar", "slime"] as const) : (["slime", "spore", "slime"] as const);
        keys.forEach((key, k) => {
          const a = ang + (k - (keys.length - 1) / 2) * 0.9;
          const pos = { x: e.x + Math.cos(a) * 220, y: e.y + Math.sin(a) * 220 };
          clampToMap(world.map, pos, 80);
          world.queueSpawn(key, pos.x, pos.y, null, true, 0.8);
        });
        world.sfx("cast");
        setState(e, "rest");
        m.restFor = 0.6;
      }
      break;
    case "tired":
      e.anim = "rest";
      if (e.stateT >= (p2 ? 2.2 : 2.8)) setState(e, "idle");
      break;
    default:
      e.anim = "idle";
      if (e.stateT >= (m.restFor ?? 0.8)) setState(e, "idle");
  }
}

/* =================================== NYX ================================== */

const NYX_LISTS = [
  ["spiral", "dive", "moons", "beams"],
  ["spiral", "dive", "summon", "beams", "moons"],
  ["dive", "spiral", "beams", "moons", "dive", "summon"],
];

/** Bán kính Nyx lượn quanh người chơi lúc chờ ra đòn. */
const NYX_ORBIT = 230;
/** Thời gian (giây) của cú bổ nhào cuối trong chuỗi: đủ để lướt qua người chơi chừng 150px. */
const NYX_LAST_DIVE = 0.34;
/** Thời gian kiệt sức sau chuỗi bổ nhào, theo phase. */
const NYX_TIRED = [2.6, 2.3, 2.0];

function nyxBlink(world: World, e: Enemy, x: number, y: number) {
  world.fx.burst(e.x, e.y, 70, 16, { kind: "petal", color: ["#c9a0ff", "#ff9ad5", "#ffffff"], speed: [60, 240], up: [20, 200], life: [0.4, 0.8], size: [5, 9], g: 60 });
  world.fx.ring(e.x, e.y, 60, 10, 0.25, "#c9a0ff", 5);
  e.x = x;
  e.y = y;
  world.fx.ring(e.x, e.y, 10, 90, 0.3, "#ff9ad5", 6);
  world.fx.burst(e.x, e.y, 70, 12, { kind: "star", color: ["#c9a0ff", "#ffffff"], speed: [60, 220], up: [20, 160], life: [0.3, 0.6], size: [5, 9], add: true });
  world.sfx("cast", 0.6);
}

function nyxBeams(world: World, e: Enemy, count: number, off: number) {
  for (let k = 0; k < count; k++) {
    const a = off + (k / count) * TAU;
    world.addZone({
      x: e.x, y: e.y, shape: "line", angle: a, len: 1500, width: 72, delay: 1, dmg: e.dmg * 1.25, owner: "enemy", style: "beam", knock: 200,
      onTrigger: (z) => {
        world.fx.beam(z.x, z.y, z.angle, z.len, z.width * 1.5, 0.4, "#d9a8ff");
      },
    });
  }
  world.sfx("telegraph", 0.7);
  world.after(1, () => {
    if (e.dead) return;
    world.fx.shake(0.45);
    world.fx.flash("#e9d8ff", 0.22);
    world.sfx("zap", 0.9);
  });
}

function nyx(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const m = e.mem;
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  const ph = e.phase;
  const calm = e.state === "idle" || e.state === "rest" || e.state === "tired";
  if (calm && ph === 0 && e.hp < e.maxHp * 0.66) {
    phaseShift(world, e, 1, "VŨ ĐIỆU CÁNH BƯỚM ĐÊM", "#c9a0ff");
    return;
  }
  if (calm && ph === 1 && e.hp < e.maxHp * 0.33) {
    phaseShift(world, e, 2, "VỰC THẲM THỨC GIẤC", "#ff7ab8");
    return;
  }
  // bay lơ lửng; kiệt sức thì đáp hẳn xuống đất. Đổi độ cao mượt để không giật hình.
  const hover = e.state === "tired" ? 0 : e.state === "dash" ? 10 : 26 + Math.sin(e.animT * 2.4) * 8;
  e.z += (hover - e.z) * Math.min(1, dt * 12);
  switch (e.state) {
    case "roar":
      e.anim = "cast";
      if (e.stateT >= 0.5 && !m.nova) {
        m.nova = 1;
        const n = 26 + ph * 6;
        const off = rnd(0, TAU);
        for (let k = 0; k < n; k++) {
          world.spawnProjectile({ owner: "enemy", x: e.x, y: e.y, z: 50, angle: off + (k / n) * TAU, speed: 210, dmg: e.dmg * 0.7, kind: "petal", r: 10, life: 4, color: ph === 2 ? "#ff7ab8" : "#c9a0ff" });
        }
      }
      if (e.stateT >= 1.5) {
        m.nova = 0;
        e.invuln = false;
        setState(e, "idle");
      }
      break;
    case "idle": {
      e.anim = "move";
      face(e, ang);
      // lượn quanh người chơi ở khoảng cách vừa phải
      const orbit = Math.atan2(e.y - p.y, e.x - p.x) + 0.7;
      const gx = p.x + Math.cos(orbit) * NYX_ORBIT;
      const gy = p.y + Math.sin(orbit) * NYX_ORBIT;
      if (insideMap(world.map, gx, gy, 120)) stepE(e, Math.atan2(gy - e.y, gx - e.x), speedOf(e), dt);
      else stepE(e, Math.atan2(-e.y, -e.x), speedOf(e), dt);
      if (e.stateT < [1.05, 0.8, 0.55][ph]) break;
      const list = NYX_LISTS[ph];
      m.i = (m.i ?? -1) + 1;
      let next = list[m.i % list.length];
      if (next === "summon" && summonedAlive(world) >= 4) next = "moons";
      m.fired = 0;
      m.n = 0;
      if (next === "spiral" || next === "beams") {
        // về giữa sân để đòn phủ đều
        const cx = clamp(p.x * 0.25, -200, 200);
        const cy = clamp(p.y * 0.25, -200, 200);
        nyxBlink(world, e, cx, cy);
      }
      if (next === "dive") m.n = [2, 3, 4][ph];
      setState(e, next === "dive" ? "aim" : next);
      break;
    }
    case "spiral": {
      e.anim = "cast";
      const T = ph === 2 ? 3.3 : 2.7;
      const start = 0.55;
      if (e.stateT >= start) {
        m.fireT = (m.fireT ?? 0) - dt;
        if (m.fireT <= 0) {
          m.fireT = ph === 2 ? 0.105 : 0.115;
          m.rot = (m.rot ?? rnd(0, TAU)) + (ph === 2 ? 0.2 : 0.23);
          const arms = [3, 4, 4][ph];
          for (let k = 0; k < arms; k++) {
            const a = m.rot + (k / arms) * TAU;
            world.spawnProjectile({ owner: "enemy", x: e.x, y: e.y, z: 54, angle: a, speed: 235, dmg: e.dmg * 0.7, kind: "petal", r: 10, life: 4.2, color: "#c9a0ff" });
            // phase 3: thêm một xoắn ngược chiều
            if (ph === 2 && (m.tick ?? 0) % 2 === 0) {
              world.spawnProjectile({ owner: "enemy", x: e.x, y: e.y, z: 54, angle: -a, speed: 185, dmg: e.dmg * 0.7, kind: "petal", r: 10, life: 5, color: "#ff7ab8" });
            }
          }
          m.tick = (m.tick ?? 0) + 1;
          if ((m.tick ?? 0) % 3 === 0) world.sfx("shoot", 0.25);
        }
      }
      if (e.stateT >= start + T) {
        m.fireT = 0;
        setState(e, "rest");
        m.restFor = 1.3;
      }
      break;
    }
    case "aim": {
      // dịch chuyển ra xa, hiện vệt cảnh báo xuyên qua người chơi
      e.anim = "windup";
      if (!m.fired) {
        m.fired = 1;
        let bx = e.x;
        let by = e.y;
        for (let t = 0; t < 12; t++) {
          const a = rnd(0, TAU);
          bx = p.x + Math.cos(a) * 400;
          by = p.y + Math.sin(a) * 400;
          if (insideMap(world.map, bx, by, 110)) break;
        }
        const pos = { x: bx, y: by };
        clampToMap(world.map, pos, 110);
        nyxBlink(world, e, pos.x, pos.y);
        e.tx = Math.atan2(p.y + p.vy * 0.2 - e.y, p.x + p.vx * 0.2 - e.x);
        face(e, e.tx);
        const z = world.addZone({ x: e.x, y: e.y, shape: "line", angle: e.tx, len: 860, width: 96, delay: [0.66, 0.58, 0.5][ph], dmg: 0, owner: "enemy", style: "warn", follow: e });
        m.zone = z.id;
        world.sfx("telegraph", 0.6);
      }
      if (e.stateT >= [0.66, 0.58, 0.5][ph]) {
        m.zone = 0;
        setState(e, "dash");
        world.sfx("dash");
      }
      break;
    }
    case "dash": {
      e.anim = "attack";
      stepE(e, e.tx, 1650, dt);
      if (!e.didHit && touching(world, e, 10)) {
        e.didHit = true;
        world.damagePlayer(e.dmg * 1.25, e.x, e.y, { knock: 380 });
      }
      m.trail = (m.trail ?? 0) - dt;
      if (m.trail <= 0) {
        m.trail = 0.06;
        world.fx.burst(e.x, e.y, 50, 2, { kind: "petal", color: ["#c9a0ff", "#ff9ad5"], speed: [10, 60], up: [0, 60], life: [0.4, 0.7], size: [5, 8], g: 30 });
        if (ph >= 1) {
          for (const s of [-1, 1]) {
            world.spawnProjectile({ owner: "enemy", x: e.x, y: e.y, z: 40, angle: e.tx + (Math.PI / 2) * s, speed: 95, dmg: e.dmg * 0.6, kind: "petal", r: 9, life: 2.6, color: "#ff9ad5" });
          }
        }
      }
      // cú bổ nhào cuối dừng ngay sau lưng người chơi thay vì bay hết sân
      const last = (m.n ?? 1) <= 1;
      if (e.stateT >= (last ? NYX_LAST_DIVE : 0.5) || !insideMap(world.map, e.x, e.y, 90)) {
        clampToMap(world.map, e, 90);
        m.n = (m.n ?? 1) - 1;
        m.fired = 0;
        if (m.n > 0) setState(e, "aim");
        else {
          // bổ nhào liên hoàn xong thì kiệt sức: cửa sổ phản công cho cả cận chiến
          setState(e, "tired");
          world.fx.text(e.x, e.y, e.def.height + 20, "Kiệt sức!", "#ffe86b", 20, true);
          world.fx.dust(e.x, e.y, 8);
        }
      }
      break;
    }
    case "moons": {
      e.anim = "cast";
      const total = [6, 8, 10][ph];
      const gap = [0.36, 0.32, 0.27][ph];
      const idx = Math.floor((e.stateT - 0.5) / gap);
      if (e.stateT >= 0.5 && idx >= (m.n ?? 0) && (m.n ?? 0) < total) {
        m.n = (m.n ?? 0) + 1;
        const lead = (m.n ?? 0) % 2 === 0 ? 0.55 : 0.1;
        const pos = { x: p.x + p.vx * lead, y: p.y + p.vy * lead };
        clampToMap(world.map, pos, 50);
        world.addZone({
          x: pos.x, y: pos.y, r: 104, delay: 0.92, dmg: e.dmg * 1.1, owner: "enemy", style: "moon", knock: 160,
          onTrigger: (z) => {
            world.fx.ring(z.x, z.y, 10, z.r, 0.3, "#e9d8ff", 8, true);
            world.fx.burst(z.x, z.y, 10, 12, { kind: "star", color: ["#e9d8ff", "#c9a0ff", "#ffffff"], speed: [80, 320], up: [100, 420], life: [0.3, 0.7], size: [5, 10], add: true });
            world.fx.shake(0.18);
            world.sfx("explode", 0.35);
          },
        });
        world.sfx("telegraph", 0.3);
      }
      // vẫn lượn nhẹ trong lúc niệm
      stepE(e, ang + Math.PI / 2, speedOf(e) * 0.35, dt);
      if (e.stateT >= 0.5 + total * gap + 0.8) {
        setState(e, "rest");
        m.restFor = 0.9;
      }
      break;
    }
    case "beams": {
      e.anim = "cast";
      const count = [4, 6, 8][ph];
      if (e.stateT >= 0.45 && !m.fired) {
        m.fired = 1;
        m.ang = rnd(0, TAU);
        nyxBeams(world, e, count, m.ang);
      }
      if (e.stateT >= 1.25 && m.fired === 1) {
        m.fired = 2;
        nyxBeams(world, e, count, (m.ang ?? 0) + Math.PI / count);
      }
      if (ph === 2 && e.stateT >= 2.05 && m.fired === 2) {
        m.fired = 3;
        nyxBeams(world, e, count, (m.ang ?? 0) + Math.PI / count / 2);
      }
      if (e.stateT >= (ph === 2 ? 3.3 : 2.5)) {
        setState(e, "rest");
        m.restFor = 1.2;
      }
      break;
    }
    case "summon":
      e.anim = "cast";
      if (e.stateT >= 0.7) {
        const n = ph === 2 ? 4 : 3;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU + rnd(0, 1);
          const pos = { x: e.x + Math.cos(a) * 170, y: e.y + Math.sin(a) * 170 };
          clampToMap(world.map, pos, 80);
          world.queueSpawn("wisp", pos.x, pos.y, null, true, 0.7);
        }
        world.sfx("cast");
        setState(e, "rest");
        m.restFor = 0.7;
      }
      break;
    case "tired":
      e.anim = "rest";
      if (e.stateT >= NYX_TIRED[ph]) setState(e, "idle");
      break;
    default:
      // nghỉ: đứng yên tại chỗ, dễ trúng đòn
      e.anim = "rest";
      if (e.stateT >= (m.restFor ?? 1)) setState(e, "idle");
  }
}
