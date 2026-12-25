/**
 * WeaponController + SkillSystem (GDD mục 5): hành vi của 4 loại vũ khí.
 * Mỗi đòn là một Action của Player với các mốc sự kiện; số liệu (hồi chiêu,
 * hệ số combo) lấy từ data/weapons.ts.
 */

import { clamp } from "../core/math";
import { rnd } from "../core/rng";
import { type AbilitySlot, WEAPONS } from "../data/weapons";
import { clampToMap, resolveObstacles } from "./map";
import { type Player, PLAYER_RADIUS } from "./player";
import type { World } from "./world";

const cos = Math.cos;
const sin = Math.sin;

/** Điểm đặt kỹ năng: vị trí con trỏ, giới hạn trong tầm và trong bản đồ. */
function aimPoint(world: World, p: Player, max: number, min = 0) {
  const d = clamp(p.aimDist, min, max);
  const pt = { x: p.x + cos(p.aim) * d, y: p.y + sin(p.aim) * d };
  clampToMap(world.map, pt, 46);
  return pt;
}

function comboStep(world: World, p: Player) {
  const def = WEAPONS[p.stats.weapon];
  const i = p.combo % def.combo.length;
  const step = def.combo[i];
  const dur = step.dur / p.attackSpeed(world);
  p.combo = (i + 1) % def.combo.length;
  p.comboT = dur + 0.62;
  return { def, i, step, dur, last: i === def.combo.length - 1 };
}

/** Đa Tiễn cho vũ khí cận chiến: phóng thêm lưỡi sóng ở đòn kết combo. */
function extraWaves(world: World, p: Player, aim: number, mult: number) {
  const n = world.run?.mods.multishot ?? 0;
  for (let k = 0; k < n; k++) {
    const off = n === 1 ? 0 : (k - (n - 1) / 2) * 0.3;
    world.spawnProjectile({
      x: p.x + cos(aim) * 34, y: p.y + sin(aim) * 34, z: 26, angle: aim + off, speed: 720, dmg: mult, kind: "wave",
      pierce: 99, r: 34, life: 0.55, color: "#bfe9ff", knock: 90, source: "basic",
    });
  }
}

/** Song Hồn: thi triển lại phần hiệu ứng của kỹ năng với 50% sức mạnh. */
function withEcho(world: World, p: Player, fn: (power: number) => void, delay = 0.38) {
  fn(1);
  if (world.run?.mods.twinSouls) {
    world.after(delay, () => {
      if (p.dead) return;
      world.fx.text(p.x, p.y, 104, "Song Hồn", "#c9a0ff", 13);
      fn(0.5);
    });
  }
}

/* ============================== ĐÁNH THƯỜNG ============================== */

export function castBasic(world: World, p: Player) {
  switch (p.stats.weapon) {
    case "sword":
      return swordBasic(world, p);
    case "greatsword":
      return greatswordBasic(world, p);
    case "bow":
      return bowBasic(world, p);
    default:
      return staffBasic(world, p);
  }
}

function swordBasic(world: World, p: Player) {
  const { def, i, step, dur, last } = comboStep(world, p);
  const aim = p.aim;
  const area = p.stats.area;
  const range = (last ? 122 : 100) * area;
  const half = last ? 0.62 : 1.08;
  const push = last ? 330 : 170;
  p.startAction({
    id: "basic", anim: last ? "thrust" : i === 0 ? "slash1" : "slash2", dur, basic: true, aim,
    moveMult: def.attackMove, cancelAt: dur * 0.7,
    fvx: cos(aim) * push, fvy: sin(aim) * push, forceUntil: dur * 0.28,
    events: [{
      at: dur * 0.32,
      fn: () => {
        world.sfx(last ? "swingHeavy" : "swing");
        world.fx.slash({ x: p.x, y: p.y, z: 30, angle: aim, half, range, dur: 0.2, color: "#f4fbff", dir: i === 1 ? -1 : 1, kind: last ? "thrust" : "arc", width: last ? 40 : 28 });
        const n = world.strike(world.enemiesInArc(p.x, p.y, aim, half, range), step.mult, { knock: last ? 250 : 110, hitstop: last ? 0.06 : 0.028 });
        if (last) {
          if (n) world.fx.shake(0.22);
          // Nội tại Thế Vững
          world.giveShield(Math.max(p.shield, p.stats.maxHp * 0.06), 4);
          extraWaves(world, p, aim, 0.9);
        }
      },
    }],
  });
}

function greatswordBasic(world: World, p: Player) {
  const { def, i, step, dur, last } = comboStep(world, p);
  const aim = p.aim;
  const area = p.stats.area;
  const range = 132 * area;
  const half = 1.28;
  p.startAction({
    id: "basic", anim: last ? "chop" : i === 0 ? "slash1" : "slash2", dur, basic: true, aim, armor: true,
    moveMult: def.attackMove, cancelAt: dur * 0.78,
    fvx: cos(aim) * 150, fvy: sin(aim) * 150, forceUntil: dur * 0.25,
    events: [{
      at: dur * 0.42,
      fn: () => {
        world.sfx("swingHeavy");
        if (!last) {
          world.fx.slash({ x: p.x, y: p.y, z: 30, angle: aim, half, range, dur: 0.24, color: "#ffe9c9", dir: i === 1 ? -1 : 1, kind: "arc", width: 40 });
          const n = world.strike(world.enemiesInArc(p.x, p.y, aim, half, range), step.mult, { knock: 180, hitstop: 0.05 });
          if (n) world.fx.shake(0.2);
          return;
        }
        // đòn kết: bổ xuống đất, chấn động hình tròn phía trước
        const cx = p.x + cos(aim) * 84 * area;
        const cy = p.y + sin(aim) * 84 * area;
        const r = 104 * area;
        world.fx.slash({ x: p.x, y: p.y, z: 30, angle: aim, half: 0.5, range: 150 * area, dur: 0.22, color: "#ffe9c9", dir: 1, kind: "thrust", width: 54 });
        world.fx.ring(cx, cy, 16, r, 0.32, "#ffd9a0", 8, true);
        world.fx.dust(cx, cy, 8);
        world.fx.burst(cx, cy, 6, 10, { kind: "shard", color: ["#c9b08a", "#f2e3c0"], speed: [120, 340], up: [140, 380], life: [0.35, 0.7], size: [4, 8] });
        const n = world.strike(world.enemiesInCircle(cx, cy, r), step.mult, { knock: 300, hitstop: 0.09, knockAngle: aim });
        world.fx.shake(n ? 0.5 : 0.25);
        world.sfx("thud");
        extraWaves(world, p, aim, 1.3);
      },
    }],
  });
}

function fireArrows(world: World, p: Player, aim: number, count: number, spread: number, mult: number, pierce: number) {
  for (let k = 0; k < count; k++) {
    const off = count === 1 ? 0 : (k - (count - 1) / 2) * spread;
    world.spawnProjectile({
      x: p.x + cos(aim) * 24, y: p.y + sin(aim) * 24, z: 34, angle: aim + off, speed: 1040, dmg: mult, kind: "arrow",
      pierce, r: 12, life: 0.78, color: "#fff3c4", knock: 80, source: "basic",
    });
  }
}

function bowBasic(world: World, p: Player) {
  const { def, step, dur, last } = comboStep(world, p);
  const m = world.run?.mods;
  p.startAction({
    id: "basic", anim: "shoot", dur, basic: true, aim: p.aim,
    moveMult: def.attackMove, cancelAt: dur * 0.68,
    events: [{
      at: dur * 0.42,
      fn: () => {
        // bắn theo hướng nhắm tại thời điểm buông dây (cho phép vừa chạy vừa chỉnh)
        const aim = p.aim;
        p.facing = aim;
        world.sfx("shoot");
        const extra = m?.multishot ?? 0;
        const pierce = m?.pierce ?? 0;
        if (last) fireArrows(world, p, aim, 3 + extra, 0.16, step.mult, pierce);
        else fireArrows(world, p, aim, 1 + extra, 0.12, step.mult, pierce);
        world.fx.burst(p.x + cos(aim) * 26, p.y + sin(aim) * 26, 34, 3, { kind: "spark", color: "#fff3c4", speed: [80, 220], angle: aim, arc: 0.5, life: [0.12, 0.25], up: [0, 40], add: true });
      },
    }],
  });
}

function staffBasic(world: World, p: Player) {
  const { def, step, dur, last } = comboStep(world, p);
  const m = world.run?.mods;
  p.startAction({
    id: "basic", anim: "cast", dur, basic: true, aim: p.aim,
    moveMult: def.attackMove, cancelAt: dur * 0.7,
    events: [{
      at: dur * 0.4,
      fn: () => {
        const aim = p.aim;
        p.facing = aim;
        let mult = step.mult;
        const emp = p.empowered > 0;
        if (emp) {
          // Nội tại Dư Âm Phép
          p.empowered -= 1;
          mult *= 1.4;
        }
        world.sfx("cast");
        const count = 1 + (m?.multishot ?? 0);
        for (let k = 0; k < count; k++) {
          const off = count === 1 ? 0 : (k - (count - 1) / 2) * 0.2;
          world.spawnProjectile({
            x: p.x + cos(aim) * 30, y: p.y + sin(aim) * 30, z: 44, angle: aim + off, speed: last ? 560 : 680, dmg: mult,
            kind: last ? "orb" : "bolt", element: "arcane", pierce: last ? 0 : (m?.pierce ?? 0), r: last ? 17 : 12, life: 1.05,
            color: emp ? "#ffd1f8" : "#c9a0ff", knock: last ? 140 : 60, source: "basic", homing: 1.6,
            explodeR: last ? 82 : 0, size: emp ? 1.3 : 1,
          });
        }
        world.fx.burst(p.x + cos(aim) * 30, p.y + sin(aim) * 30, 46, 5, { kind: "star", color: ["#c9a0ff", "#ffffff"], speed: [40, 160], life: [0.2, 0.4], size: [4, 8], up: [0, 60], g: 0, add: true });
      },
    }],
  });
}

/* ================================ KỸ NĂNG ================================ */

export function castAbility(world: World, p: Player, slot: AbilitySlot) {
  const w = p.stats.weapon;
  p.combo = 0;
  if (w === "sword") swordAbility(world, p, slot);
  else if (w === "greatsword") greatswordAbility(world, p, slot);
  else if (w === "bow") bowAbility(world, p, slot);
  else {
    staffAbility(world, p, slot);
    p.empowered = 3;
  }
}

/* --------------------------------- KIẾM --------------------------------- */

function swordAbility(world: World, p: Player, slot: AbilitySlot) {
  const aim = p.aim;
  const area = p.stats.area;
  if (slot === "rmb") {
    // Đập Khiên: lao tới, húc và làm choáng
    const hitSet = new Set<number>();
    const bash = (power: number) => {
      const targets = world.enemiesInArc(p.x, p.y, aim, 1.15, 112 * area).filter((e) => !hitSet.has(e.id));
      for (const e of targets) hitSet.add(e.id);
      const n = world.strike(targets, 1.6 * power, { source: "skill", stun: 1.2, knock: 300, knockAngle: aim, hitstop: 0.07 });
      if (n) {
        world.fx.shake(0.35);
        world.fx.ring(p.x + cos(aim) * 50, p.y + sin(aim) * 50, 10, 80, 0.25, "#ffe9a8", 6);
        world.sfx("block");
      }
    };
    p.invuln = Math.max(p.invuln, 0.34);
    world.sfx("dash");
    p.startAction({
      id: "sword_bash", anim: "bash", dur: 0.44, aim, armor: true, cancelAt: 0.36,
      fvx: cos(aim) * 760, fvy: sin(aim) * 760, forceUntil: 0.22,
      events: [
        { at: 0.06, fn: () => bash(1) },
        { at: 0.14, fn: () => bash(1) },
        {
          at: 0.22,
          fn: () => {
            bash(1);
            world.fx.slash({ x: p.x, y: p.y, z: 28, angle: aim, half: 1.1, range: 110 * area, dur: 0.2, color: "#ffe9a8", dir: 1, kind: "arc", width: 34 });
            if (world.run?.mods.twinSouls) {
              hitSet.clear();
              world.after(0.2, () => bash(0.5));
            }
          },
        },
      ],
    });
    return;
  }
  if (slot === "q") {
    // Sóng Kiếm
    p.startAction({
      id: "sword_wave", anim: "slash2", dur: 0.42, aim, moveMult: 0.2, cancelAt: 0.32,
      events: [{
        at: 0.16,
        fn: () => {
          world.sfx("swingHeavy");
          world.fx.slash({ x: p.x, y: p.y, z: 30, angle: aim, half: 1.2, range: 110 * area, dur: 0.22, color: "#9fe3f0", dir: -1, kind: "arc", width: 34 });
          world.strike(world.enemiesInArc(p.x, p.y, aim, 1.2, 110 * area), 1, { source: "skill", knock: 160 });
          withEcho(world, p, (power) => {
            world.spawnProjectile({
              x: p.x + cos(aim) * 40, y: p.y + sin(aim) * 40, z: 26, angle: aim, speed: 820, dmg: 2.2 * power, kind: "wave", element: "light",
              pierce: 99, r: 46 * area, life: 0.82, color: "#9fe3f0", knock: 150, source: "skill", size: 1.5 * area,
            });
          }, 0.22);
        },
      }],
    });
    return;
  }
  if (slot === "e") {
    // Thánh Quang Hộ Thể
    p.startAction({
      id: "sword_guard", anim: "castUp", dur: 0.4, aim, armor: true, moveMult: 0.3, cancelAt: 0.3,
      events: [{
        at: 0.12,
        fn: () => {
          world.sfx("shield");
          withEcho(world, p, (power) => {
            const r = 165 * area;
            world.giveShield(Math.max(p.shield, p.stats.maxHp * 0.35) * (power < 1 ? 1.25 : 1), 5);
            world.fx.ring(p.x, p.y, 20, r, 0.4, "#ffe9a8", 9, true);
            world.fx.burst(p.x, p.y, 30, 16, { kind: "star", color: ["#ffe9a8", "#ffffff"], speed: [120, 380], up: [40, 260], life: [0.3, 0.7], size: [5, 10], add: true });
            world.strike(world.enemiesInCircle(p.x, p.y, r), 0.8 * power, { source: "skill", element: "light", knock: 420 });
          });
        },
      }],
    });
    return;
  }
  // Phán Quyết Ánh Sáng
  const pt = aimPoint(world, p, 430, 40);
  world.sfx("ult");
  world.fx.flash("#fff6d0", 0.35);
  p.invuln = Math.max(p.invuln, 0.9);
  p.startAction({
    id: "sword_judgement", anim: "castUp", dur: 0.85, aim, armor: true, cancelAt: 0.7,
    events: [{
      at: 0.1,
      fn: () => {
        withEcho(world, p, (power) => {
          const r = (power < 1 ? 170 : 215) * area;
          world.addZone({
            x: pt.x, y: pt.y, r, delay: 0.55, owner: "player", dmg: 9 * power, element: "light", source: "ult", style: "light",
            stun: 1.6, knock: 240,
            onTrigger: (z) => {
              world.fx.flash("#fffbe6", 0.6);
              world.fx.shake(1);
              world.hitstop = Math.max(world.hitstop, 0.14);
              world.cam.punch = 0.07;
              world.fx.ring(z.x, z.y, 30, z.r * 1.25, 0.5, "#fff1a8", 12, true);
              world.fx.ring(z.x, z.y, 30, z.r * 1.7, 0.75, "#ffffff", 6);
              world.fx.burst(z.x, z.y, 20, 40, { kind: "star", color: ["#fff1a8", "#ffffff", "#ffd75e"], speed: [160, 620], up: [80, 520], life: [0.4, 1], size: [5, 12], add: true });
              world.fx.burst(z.x, z.y, 6, 12, { kind: "shard", color: ["#f2e3c0", "#c9b08a"], speed: [120, 380], up: [160, 420], life: [0.4, 0.8], size: [5, 9] });
              world.sfx("explode");
            },
          });
        }, 0.5);
      },
    }],
  });
}

/* ------------------------------- ĐẠI KIẾM ------------------------------- */

function greatswordAbility(world: World, p: Player, slot: AbilitySlot) {
  const aim = p.aim;
  const area = p.stats.area;
  if (slot === "rmb") {
    // Trảm Tích Lực
    world.sfx("telegraph", 0.5);
    p.startAction({
      id: "gs_charged", anim: "chop", dur: 0.86, aim, armor: true, moveMult: 0.12, cancelAt: 0.74,
      events: [
        {
          at: 0.02,
          fn: () => {
            world.fx.burst(p.x, p.y, 40, 14, { kind: "ember", color: ["#ffb26b", "#ffe9a8"], speed: [-160, -60], up: [-20, 120], life: [0.3, 0.45], size: [3, 6], g: 0, spread: 60, add: true });
          },
        },
        {
          at: 0.5,
          fn: () => {
            world.sfx("swingHeavy");
            withEcho(world, p, (power) => {
              const len = 350 * area;
              world.fx.beam(p.x, p.y, aim, len, 120, 0.3, "#ffb26b");
              world.fx.slash({ x: p.x, y: p.y, z: 30, angle: aim, half: 0.55, range: len * 0.75, dur: 0.26, color: "#ffe2b8", dir: 1, kind: "thrust", width: 70 });
              for (let k = 1; k <= 4; k++) world.fx.dust(p.x + cos(aim) * len * (k / 4.5), p.y + sin(aim) * len * (k / 4.5), 3);
              const n = world.strike(world.enemiesInLine(p.x, p.y, aim, len, 120), 4.2 * power, { source: "skill", knock: 340, knockAngle: aim, hitstop: 0.11 });
              world.fx.shake(n ? 0.65 : 0.35);
              world.sfx("thud");
            }, 0.25);
          },
        },
      ],
    });
    return;
  }
  if (slot === "q") {
    // Chấn Địa: nhảy tới điểm nhắm
    const pt = aimPoint(world, p, 380, 70);
    const T = 0.36;
    const dx = pt.x - p.x;
    const dy = pt.y - p.y;
    p.invuln = Math.max(p.invuln, T + 0.1);
    world.sfx("dash");
    world.fx.dust(p.x, p.y, 6);
    p.startAction({
      id: "gs_smash", anim: "leap", dur: 0.66, aim, armor: true, cancelAt: 0.56,
      fvx: dx / T, fvy: dy / T, forceUntil: T,
      events: [{
        at: T + 0.02,
        fn: () => {
          withEcho(world, p, (power) => {
            const r = 158 * area;
            world.fx.ring(p.x, p.y, 20, r, 0.38, "#f4c95d", 10, true);
            world.fx.ring(p.x, p.y, 20, r * 1.3, 0.55, "#ffffff", 5);
            world.fx.dust(p.x, p.y, 12);
            world.fx.burst(p.x, p.y, 6, 16, { kind: "shard", color: ["#c9b08a", "#f2e3c0", "#8f7a5c"], speed: [140, 420], up: [180, 480], life: [0.4, 0.8], size: [4, 9] });
            world.strike(world.enemiesInCircle(p.x, p.y, r), 3.2 * power, { source: "skill", stun: 1, knock: 220, hitstop: 0.09 });
            world.fx.shake(0.7);
            world.sfx("thud");
          }, 0.3);
        },
      }],
    });
    return;
  }
  if (slot === "e") {
    // Lốc Xoáy
    const dur = 2;
    p.whirlT = dur;
    const events: { at: number; fn: () => void }[] = [];
    for (let k = 0; k < 8; k++) {
      events.push({
        at: 0.05 + k * 0.25,
        fn: () => {
          const r = 140 * area;
          world.sfx("swing", 0.7);
          world.fx.slash({ x: p.x, y: p.y, z: 28, angle: k * 1.7, half: Math.PI, range: r, dur: 0.26, color: "#ffd0c4", dir: 1, kind: "spin", width: 34 });
          world.strike(world.enemiesInCircle(p.x, p.y, r), 0.78, { source: "skill", knock: 70 });
          if (world.run?.mods.twinSouls && k % 2 === 1) {
            world.fx.ring(p.x, p.y, r * 0.5, r * 1.35, 0.25, "#c9a0ff", 5);
            world.strike(world.enemiesInCircle(p.x, p.y, r * 1.35), 0.78, { source: "skill", knock: 40 });
          }
        },
      });
    }
    p.startAction({
      id: "gs_whirl", anim: "spin", dur, aim, armor: true, moveMult: 0.86, loop: 0.3, cancelAt: dur,
      events,
      onEnd: () => {
        p.whirlT = 0;
      },
    });
    return;
  }
  // Hỏa Ngục Giáng
  const pt = aimPoint(world, p, 420, 0);
  const T = 0.55;
  p.invuln = Math.max(p.invuln, T + 0.5);
  world.sfx("ult");
  world.fx.flash("#ffd0a8", 0.35);
  world.fx.dust(p.x, p.y, 10);
  world.addZone({ x: pt.x, y: pt.y, r: 250 * area, delay: T + 0.04, owner: "player", dmg: 0, style: "shadow", source: "ult" });
  p.startAction({
    id: "gs_inferno", anim: "leap", dur: 1.05, aim, armor: true, cancelAt: 0.9,
    fvx: (pt.x - p.x) / T, fvy: (pt.y - p.y) / T, forceUntil: T,
    events: [{
      at: T + 0.04,
      fn: () => {
        withEcho(world, p, (power) => {
          const r = (power < 1 ? 190 : 255) * area;
          world.fx.flash("#ffb26b", 0.55);
          world.explosionFx(p.x, p.y, r, "#ff6a3c");
          world.fx.ring(p.x, p.y, 30, r * 1.5, 0.7, "#ffd75e", 7);
          world.fx.burst(p.x, p.y, 10, 36, { kind: "ember", color: ["#ff6a3c", "#ffd75e", "#ff9a5c"], speed: [160, 640], up: [100, 620], life: [0.4, 1.1], size: [5, 12], add: true });
          world.strike(world.enemiesInCircle(p.x, p.y, r), 10 * power, { source: "ult", element: "fire", burn: true, knock: 380, hitstop: 0.14 });
          world.fx.shake(1);
          world.cam.punch = 0.07;
          world.addZone({
            x: p.x, y: p.y, r: r * 0.86, delay: 0, linger: 6, tick: 0.5, owner: "player", dmg: 0, tickDmg: 0.55 * power, element: "fire",
            source: "ult", style: "fire", burn: true,
          });
        }, 0.55);
      },
    }],
  });
}

/* --------------------------------- CUNG --------------------------------- */

function bowAbility(world: World, p: Player, slot: AbilitySlot) {
  const area = p.stats.area;
  const m = world.run?.mods;
  if (slot === "rmb") {
    // Xuyên Tâm Tiễn
    p.startAction({
      id: "bow_pierce", anim: "shoot", dur: 0.52, aim: p.aim, moveMult: 0.25, cancelAt: 0.42,
      events: [{
        at: 0.26,
        fn: () => {
          const aim = p.aim;
          p.facing = aim;
          world.sfx("shoot");
          world.sfx("swingHeavy", 0.6);
          world.fx.shake(0.22);
          p.vx -= cos(aim) * 240;
          p.vy -= sin(aim) * 240;
          withEcho(world, p, (power) => {
            world.spawnProjectile({
              x: p.x + cos(aim) * 28, y: p.y + sin(aim) * 28, z: 34, angle: aim, speed: 1380, dmg: 3.4 * power, kind: "bigarrow",
              pierce: 99, r: 24, life: 0.8, color: "#c6e86f", knock: 220, source: "skill", size: 1.2,
            });
            world.fx.ring(p.x + cos(aim) * 30, p.y + sin(aim) * 30, 6, 60, 0.22, "#c6e86f", 5);
          }, 0.18);
        },
      }],
    });
    return;
  }
  if (slot === "q") {
    // Mưa Tên
    const pt = aimPoint(world, p, 540, 0);
    p.startAction({
      id: "bow_rain", anim: "castUp", dur: 0.45, aim: p.aim, moveMult: 0.4, cancelAt: 0.34,
      events: [{
        at: 0.16,
        fn: () => {
          world.sfx("shoot");
          for (let k = 0; k < 5; k++) world.fx.burst(p.x, p.y, 60, 1, { kind: "spark", color: "#fff3c4", speed: [10, 60], up: [900, 1300], life: [0.3, 0.45], size: [3, 5], g: 0, add: true });
          withEcho(world, p, (power) => {
            world.addZone({
              x: pt.x, y: pt.y, r: 172 * area, delay: 0.35, linger: 3, tick: 0.3, owner: "player", dmg: 0, tickDmg: 0.46 * power,
              source: "skill", style: "arrows", slow: 0.35,
            });
          }, 0.5);
        },
      }],
    });
    return;
  }
  if (slot === "e") {
    // Nhảy Lùi
    const aim = p.aim;
    p.invuln = Math.max(p.invuln, 0.42);
    world.sfx("dash");
    world.fx.dust(p.x, p.y, 6);
    p.startAction({
      id: "bow_backflip", anim: "leap", dur: 0.42, aim, armor: true, cancelAt: 0.32,
      fvx: -cos(aim) * 780, fvy: -sin(aim) * 780, forceUntil: 0.27,
      events: [{
        at: 0.05,
        fn: () => {
          world.sfx("shoot");
          withEcho(world, p, (power) => {
            const n = 5 + (m?.multishot ?? 0) * 2;
            for (let k = 0; k < n; k++) {
              const off = (k - (n - 1) / 2) * 0.17;
              world.spawnProjectile({
                x: p.x, y: p.y, z: 34, angle: p.aim + off, speed: 980, dmg: 0.95 * power, kind: "arrow", pierce: (m?.pierce ?? 0) + 1,
                r: 12, life: 0.7, color: "#ffe08a", knock: 160, source: "skill",
              });
            }
          }, 0.2);
        },
      }],
    });
    return;
  }
  // Tinh Tú Liên Xạ
  const dur = 3;
  const shots = 36;
  p.channel = dur;
  world.sfx("ult");
  world.fx.flash("#fff3c4", 0.3);
  world.fx.ring(p.x, p.y, 20, 220, 0.5, "#ffd75e", 8);
  const events: { at: number; fn: () => void }[] = [];
  for (let k = 0; k < shots; k++) {
    events.push({
      at: 0.12 + (k * (dur - 0.2)) / shots,
      fn: () => {
        const aim = p.aim + rnd(-0.34, 0.34);
        p.facing = p.aim;
        world.sfx("shoot", 0.55);
        const fire = (power: number, a: number) => {
          world.spawnProjectile({
            x: p.x + cos(a) * 22, y: p.y + sin(a) * 22, z: 40, angle: a, speed: 900, dmg: 0.85 * power, kind: "star", element: "light",
            pierce: 0, r: 13, life: 1.3, color: "#ffd75e", knock: 50, source: "ult", homing: 5.5,
          });
        };
        fire(1, aim);
        if (m?.twinSouls && k % 2 === 0) fire(0.5, aim + rnd(-0.5, 0.5));
        if (m?.multishot && k % 3 === 0) fire(1, aim + rnd(-0.6, 0.6));
      },
    });
  }
  p.startAction({
    id: "bow_starfall", anim: "shoot", dur, aim: p.aim, armor: true, moveMult: 0.72, loop: 0.17, cancelAt: dur,
    events,
    onEnd: () => {
      p.channel = 0;
    },
  });
}

/* -------------------------------- TRƯỢNG -------------------------------- */

function staffAbility(world: World, p: Player, slot: AbilitySlot) {
  const area = p.stats.area;
  if (slot === "rmb") {
    // Băng Hoàn
    p.startAction({
      id: "staff_nova", anim: "castUp", dur: 0.46, aim: p.aim, moveMult: 0.3, cancelAt: 0.34,
      events: [{
        at: 0.16,
        fn: () => {
          world.sfx("freeze");
          withEcho(world, p, (power) => {
            const r = (power < 1 ? 235 : 195) * area;
            world.fx.ring(p.x, p.y, 20, r, 0.4, "#9fe3f0", 10, true);
            world.fx.ring(p.x, p.y, 20, r * 0.7, 0.3, "#ffffff", 5);
            world.fx.burst(p.x, p.y, 16, 26, { kind: "shard", color: ["#b8f6ff", "#ffffff", "#7fe3f2"], speed: [200, 560], up: [20, 200], life: [0.3, 0.6], size: [4, 9] });
            world.strike(world.enemiesInCircle(p.x, p.y, r), 2 * power, { source: "skill", element: "ice", freeze: 1.6, knock: 130, hitstop: 0.05 });
            world.fx.shake(0.3);
          });
        },
      }],
    });
    return;
  }
  if (slot === "q") {
    // Thiên Thạch
    const pt = aimPoint(world, p, 580, 0);
    p.startAction({
      id: "staff_meteor", anim: "castUp", dur: 0.46, aim: p.aim, moveMult: 0.3, cancelAt: 0.34,
      events: [{
        at: 0.14,
        fn: () => {
          world.sfx("cast");
          withEcho(world, p, (power) => {
            const ox = power < 1 ? rnd(-70, 70) : 0;
            const oy = power < 1 ? rnd(-70, 70) : 0;
            world.addZone({
              x: pt.x + ox, y: pt.y + oy, r: 140 * area, delay: 0.7, owner: "player", dmg: 3.6 * power, element: "fire", source: "skill",
              style: "meteor", burn: true, knock: 220,
              onTrigger: (z) => {
                world.explosionFx(z.x, z.y, z.r, "#ff8a4a");
                world.hitstop = Math.max(world.hitstop, 0.07);
                world.addZone({ x: z.x, y: z.y, r: z.r * 0.7, delay: 0, linger: 2.5, tick: 0.5, owner: "player", dmg: 0, tickDmg: 0.3 * power, element: "fire", source: "skill", style: "fire", burn: true });
              },
            });
          }, 0.3);
        },
      }],
    });
    return;
  }
  if (slot === "e") {
    // Dịch Chuyển
    const pt = aimPoint(world, p, 400, 0);
    resolveObstacles(world.map, pt, PLAYER_RADIUS);
    const ox = p.x;
    const oy = p.y;
    p.invuln = Math.max(p.invuln, 0.4);
    world.sfx("cast");
    world.sfx("dash", 0.6);
    const blast = (x: number, y: number, power: number) => {
      const r = 135 * area;
      world.fx.ring(x, y, 10, r, 0.35, "#c9a0ff", 8, true);
      world.fx.burst(x, y, 30, 18, { kind: "star", color: ["#c9a0ff", "#ffffff", "#7ee0ff"], speed: [100, 380], up: [40, 280], life: [0.3, 0.7], size: [4, 9], add: true });
      world.strike(world.enemiesInCircle(x, y, r), 1.8 * power, { source: "skill", element: "arcane", knock: 200 });
    };
    blast(ox, oy, 1);
    world.fx.bolt(ox, oy, 40, pt.x, pt.y, 40, "#c9a0ff", 4);
    p.x = pt.x;
    p.y = pt.y;
    p.vx = 0;
    p.vy = 0;
    if (world.run?.mods.twinSouls) world.after(0.12, () => blast(p.x, p.y, 0.5));
    world.fx.ring(p.x, p.y, 60, 12, 0.25, "#ffffff", 4);
    p.startAction({ id: "staff_blink", anim: "cast", dur: 0.22, aim: p.aim, moveMult: 0.6, cancelAt: 0.12 });
    return;
  }
  // Hố Rift
  const pt = aimPoint(world, p, 500, 0);
  world.sfx("ult");
  world.fx.flash("#d9c2ff", 0.35);
  p.invuln = Math.max(p.invuln, 0.8);
  p.startAction({
    id: "staff_rift", anim: "castUp", dur: 0.8, aim: p.aim, armor: true, cancelAt: 0.62,
    events: [{
      at: 0.2,
      fn: () => {
        withEcho(world, p, (power) => {
          const ox = power < 1 ? rnd(-120, 120) : 0;
          const oy = power < 1 ? rnd(-120, 120) : 0;
          world.addZone({
            x: pt.x + ox, y: pt.y + oy, r: (power < 1 ? 160 : 235) * area, delay: 0.3, linger: 3.5, tick: 0.4, owner: "player", dmg: 0,
            tickDmg: 0.5 * power, element: "arcane", source: "ult", style: "rift", pull: 360, slow: 0.4,
            onEnd: (z) => {
              world.fx.flash("#e9d8ff", 0.5);
              world.explosionFx(z.x, z.y, z.r * 1.15, "#b48cff");
              world.fx.ring(z.x, z.y, 30, z.r * 1.7, 0.7, "#ffffff", 6);
              world.fx.burst(z.x, z.y, 30, 34, { kind: "star", color: ["#b48cff", "#ffffff", "#7ee0ff"], speed: [160, 620], up: [60, 520], life: [0.4, 1], size: [5, 12], add: true });
              world.strike(world.enemiesInCircle(z.x, z.y, z.r * 1.15), 6 * power, { source: "ult", element: "arcane", knock: 320, hitstop: 0.12 });
              world.fx.shake(0.9);
            },
          });
        }, 0.6);
      },
    }],
  });
}
