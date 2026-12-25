/**
 * EnemyController + EnemyAI (GDD mục 11): quái thường, quái đặc biệt và Elite.
 * Mỗi quái là một máy trạng thái nhỏ: chase → windup (có cảnh báo) → attack
 * → rest. Bị choáng / đóng băng trong lúc windup sẽ bị ngắt đòn.
 */

import { clamp, dist, TAU } from "../core/math";
import { rnd } from "../core/rng";
import { type EliteAffix, type MonsterKey, MONSTERS } from "../data/monsters";
import { insideMap, pointBlocked } from "./map";
import { PLAYER_RADIUS } from "./player";
import type { Enemy } from "./types";
import type { World } from "./world";

let nextEnemyId = 1;

export function createEnemy(
  key: MonsterKey,
  x: number,
  y: number,
  hpMul: number,
  dmgMul: number,
  affix: EliteAffix | null,
): Enemy {
  const def = MONSTERS[key];
  const boss = def.tier === "boss";
  const scale = affix ? 1.24 : 1;
  let hp = Math.round(def.hp * hpMul * (affix ? 2.4 : 1));
  if (key === "dummy") hp = def.hp;
  const shield = affix === "bulwark" ? Math.round(hp * 0.6) : 0;
  return {
    id: nextEnemyId++,
    def,
    key,
    x,
    y,
    z: 0,
    kx: 0,
    ky: 0,
    hp,
    maxHp: hp,
    shield,
    maxShield: shield,
    dmg: def.dmg * dmgMul * (affix ? 1.2 : 1),
    speed: def.speed * (affix === "swift" ? 1.4 : 1),
    radius: def.radius * scale,
    facing: 1,
    angle: Math.PI / 2,
    state: boss ? "intro" : "chase",
    stateT: 0,
    anim: "idle",
    animT: rnd(0, 3),
    cd: key === "slime" ? rnd(0.2, 1.2) : rnd(0.8, 2.4),
    cd2: rnd(2.5, 5),
    tx: 0,
    ty: 0,
    hitFlash: 0,
    status: { burn: 0, burnDps: 0, poison: 0, poisonStacks: 0, poisonDps: 0, chill: 0, chillStacks: 0, frozen: 0, stun: 0, slow: 0, slowAmt: 0, dotT: 0.5 },
    affix,
    elite: def.tier === "elite" || affix !== null,
    boss,
    spawnT: boss ? 1 : 0.4,
    dead: false,
    deathT: 0,
    phase: 0,
    mem: {},
    seed: rnd(0, 100),
    invuln: false,
    didHit: false,
    auraCd: 0,
    summoned: false,
    scale,
  };
}

/* ------------------------------- tiện ích ------------------------------- */

export function speedOf(e: Enemy) {
  const s = e.status;
  let k = 1;
  if (s.slow > 0) k *= 1 - s.slowAmt;
  if (s.chill > 0) k *= 0.75;
  return e.speed * k;
}

export function stepE(e: Enemy, ang: number, speed: number, dt: number) {
  e.x += Math.cos(ang) * speed * dt;
  e.y += Math.sin(ang) * speed * dt;
}

export function face(e: Enemy, ang: number) {
  e.angle = ang;
  const c = Math.cos(ang);
  if (Math.abs(c) > 0.12) e.facing = c >= 0 ? 1 : -1;
}

export function setState(e: Enemy, s: string) {
  e.state = s;
  e.stateT = 0;
  e.didHit = false;
}

export function touching(world: World, e: Enemy, extra = 0) {
  const p = world.player;
  return !p.dead && p.z < 40 && dist(e.x, e.y, p.x, p.y) < e.radius + PLAYER_RADIUS + extra;
}

/** Gỡ vùng cảnh báo gắn với quái (khi bị ngắt đòn). */
export function cancelZone(world: World, e: Enemy) {
  const id = e.mem.zone;
  if (!id) return;
  e.mem.zone = 0;
  const i = world.zones.findIndex((z) => z.id === id && !z.triggered);
  if (i >= 0) world.zones.splice(i, 1);
}

const haste = (e: Enemy) => (e.affix === "swift" ? 0.72 : 1);

/* --------------------------------- update -------------------------------- */

export function updateEnemy(world: World, e: Enemy, dt: number) {
  e.animT += dt;
  if (e.spawnT > 0) {
    e.spawnT -= dt;
    return;
  }
  const s = e.status;
  if (s.frozen > 0 || s.stun > 0) {
    e.anim = "stun";
    e.z = 0;
    if (e.state.startsWith("windup") || e.state.startsWith("cast")) {
      cancelZone(world, e);
      setState(e, "chase");
      e.cd = Math.max(e.cd, 0.7);
    } else if (e.state.startsWith("attack")) {
      setState(e, "rest");
    }
    return;
  }
  e.stateT += dt;
  e.cd = Math.max(0, e.cd - dt);
  e.cd2 = Math.max(0, e.cd2 - dt);
  switch (e.key) {
    case "slime":
      return slime(world, e, dt);
    case "spore":
      return spore(world, e, dt);
    case "boar":
      return boar(world, e, dt);
    case "wisp":
      return wisp(world, e, dt);
    case "fairy":
      return fairy(world, e, dt);
    case "brute":
      return brute(world, e, dt);
    case "gold_slime":
      return goldSlime(world, e, dt);
    case "thorn_knight":
      return thornKnight(world, e, dt);
    case "sporecaster":
      return sporecaster(world, e, dt);
    default:
      e.anim = "idle";
  }
}

/* ------------------------------ Slime Rừng ------------------------------ */

function slime(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const d = dist(e.x, e.y, p.x, p.y);
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  switch (e.state) {
    case "chase": {
      face(e, ang);
      e.anim = "move";
      // nhún nhảy: đi theo từng nhịp, lệch nhẹ sang hai bên để vây người chơi
      const hop = (e.animT * 2.1 + e.seed) % 1;
      const k = hop < 0.62 ? 1.55 : 0.12;
      const off = Math.sin(e.seed * 7.3 + e.animT * 0.8) * (d > 150 ? 0.6 : 0.2);
      if (d > 58) stepE(e, ang + off, speedOf(e) * k, dt);
      if (d < 140 && e.cd <= 0 && !p.dead) {
        setState(e, "windup");
        e.tx = ang;
      }
      break;
    }
    case "windup":
      e.anim = "windup";
      if (e.stateT < 0.26) {
        e.tx = ang;
        face(e, ang);
      }
      if (e.stateT >= 0.5 * haste(e)) setState(e, "attack");
      break;
    case "attack": {
      e.anim = "attack";
      const T = 0.34;
      stepE(e, e.tx, 440 * (speedOf(e) / e.def.speed), dt);
      e.z = Math.sin(clamp(e.stateT / T, 0, 1) * Math.PI) * 24;
      if (!e.didHit && touching(world, e, 2)) {
        e.didHit = true;
        world.damagePlayer(e.dmg, e.x, e.y);
      }
      if (e.stateT >= T) {
        e.z = 0;
        setState(e, "rest");
        e.cd = rnd(1.2, 2) * haste(e);
      }
      break;
    }
    default:
      e.anim = "rest";
      if (e.stateT >= 0.5) setState(e, "chase");
  }
}

/* ------------------------------ Nấm Bào Tử ------------------------------ */

function keepRange(e: Enemy, d: number, ang: number, near: number, far: number, dt: number) {
  const sp = speedOf(e);
  if (d > far) stepE(e, ang, sp, dt);
  else if (d < near) stepE(e, ang + Math.PI, sp * 0.95, dt);
  else stepE(e, ang + Math.PI / 2, sp * 0.4 * (e.seed > 50 ? 1 : -1), dt);
}

function spore(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const d = dist(e.x, e.y, p.x, p.y);
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  switch (e.state) {
    case "chase":
      face(e, ang);
      e.anim = "move";
      keepRange(e, d, ang, 220, 400, dt);
      if (d < 480 && e.cd <= 0 && !p.dead) setState(e, "windup");
      break;
    case "windup":
      e.anim = "windup";
      face(e, ang);
      if (e.stateT >= 0.6 * haste(e)) {
        setState(e, "rest");
        e.cd = rnd(2.3, 3.4) * haste(e);
        world.spawnProjectile({ owner: "enemy", x: e.x, y: e.y, z: 34, angle: ang, speed: 300, dmg: e.dmg, kind: "spore", r: 11, life: 2.3, color: "#c79bff" });
        world.fx.burst(e.x, e.y, 40, 5, { kind: "bubble", color: ["#c79bff", "#f0d8ff"], speed: [30, 120], up: [40, 140], life: [0.3, 0.6], size: [3, 6], g: 40 });
        world.sfx("poison", 0.5);
      }
      break;
    default:
      e.anim = "rest";
      if (e.stateT >= 0.4) setState(e, "chase");
  }
}

/* -------------------------------- Heo Gai ------------------------------- */

function boar(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const d = dist(e.x, e.y, p.x, p.y);
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  switch (e.state) {
    case "chase":
      face(e, ang);
      e.anim = "move";
      if (d > 320) stepE(e, ang, speedOf(e), dt);
      else stepE(e, ang + Math.PI / 2, speedOf(e) * 0.5 * (e.seed > 50 ? 1 : -1), dt);
      if (d < 380 && e.cd <= 0 && !p.dead) {
        setState(e, "windup");
        e.tx = ang;
        const z = world.addZone({ x: e.x, y: e.y, shape: "line", angle: ang, len: 560, width: 60, delay: 0.85 * haste(e), dmg: 0, owner: "enemy", style: "warn", follow: e });
        e.mem.zone = z.id;
        world.sfx("telegraph", 0.35);
      }
      break;
    case "windup":
      e.anim = "windup";
      face(e, e.tx);
      if (Math.random() < dt * 14) world.fx.dust(e.x - Math.cos(e.tx) * 18, e.y - Math.sin(e.tx) * 18, 1);
      if (e.stateT >= 0.85 * haste(e)) {
        e.mem.zone = 0;
        setState(e, "attack");
      }
      break;
    case "attack": {
      e.anim = "attack";
      stepE(e, e.tx, 680 * (speedOf(e) / e.def.speed), dt);
      if (Math.random() < dt * 30) world.fx.dust(e.x, e.y, 1);
      if (!e.didHit && touching(world, e, 2)) {
        e.didHit = true;
        world.damagePlayer(e.dmg, e.x, e.y, { knock: 340 });
      }
      const crashed = pointBlocked(world.map, e.x + Math.cos(e.tx) * 14, e.y + Math.sin(e.tx) * 14, e.radius * 0.6);
      if (crashed) {
        // đâm vào cây / đá: choáng, lộ sơ hở
        e.status.stun = 1.5;
        world.fx.shake(0.2);
        world.fx.dust(e.x, e.y, 8);
        world.fx.burst(e.x, e.y, 50, 5, { kind: "star", color: "#ffe86b", speed: [40, 120], up: [60, 160], life: [0.5, 0.9], size: [5, 8] });
        world.sfx("thud", 0.6);
        setState(e, "rest");
        e.cd = rnd(2.2, 3.2);
      } else if (e.stateT >= 0.82) {
        setState(e, "rest");
        e.cd = rnd(2.4, 3.4) * haste(e);
      }
      break;
    }
    default:
      e.anim = "rest";
      if (e.stateT >= 0.9) setState(e, "chase");
  }
}

/* -------------------------------- Ma Trơi ------------------------------- */

function wisp(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const d = dist(e.x, e.y, p.x, p.y);
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  switch (e.state) {
    case "chase": {
      e.anim = "move";
      face(e, ang);
      // lượn vòng quanh người chơi
      const dirSign = e.seed > 50 ? 1 : -1;
      const fromP = Math.atan2(e.y - p.y, e.x - p.x) + dirSign * 0.8;
      const R = 185 + Math.sin(e.animT * 1.3 + e.seed) * 30;
      const tx = p.x + Math.cos(fromP) * R;
      const ty = p.y + Math.sin(fromP) * R;
      stepE(e, Math.atan2(ty - e.y, tx - e.x), speedOf(e), dt);
      if (d < 290 && e.cd <= 0 && !p.dead) setState(e, "windup");
      break;
    }
    case "windup":
      e.anim = "windup";
      if (e.stateT < 0.3) {
        e.tx = ang;
        face(e, ang);
      }
      if (e.stateT >= 0.46 * haste(e)) {
        setState(e, "attack");
        world.sfx("dash", 0.35);
      }
      break;
    case "attack":
      e.anim = "attack";
      stepE(e, e.tx, 650 * (speedOf(e) / e.def.speed), dt);
      if (Math.random() < dt * 40) world.fx.burst(e.x, e.y, 30, 1, { kind: "dot", color: "#9ff3ff", speed: [0, 20], up: [0, 30], life: [0.2, 0.4], size: [3, 6], g: 0, add: true });
      if (!e.didHit && touching(world, e, 0)) {
        e.didHit = true;
        world.damagePlayer(e.dmg, e.x, e.y, { knock: 120 });
      }
      if (e.stateT >= 0.5 || !insideMap(world.map, e.x, e.y, 30)) {
        setState(e, "rest");
        e.cd = rnd(2.2, 3.6) * haste(e);
      }
      break;
    default:
      e.anim = "rest";
      if (e.stateT >= 0.45) setState(e, "chase");
  }
}

/* ----------------------------- Tiên Hoa Dại ----------------------------- */

function fairy(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const d = dist(e.x, e.y, p.x, p.y);
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  const R = 300;
  switch (e.state) {
    case "chase": {
      e.anim = "move";
      face(e, ang);
      // tìm đồng minh gần nhất để bay theo
      let ally: Enemy | null = null;
      let bd = 1e9;
      let hurt = false;
      for (const o of world.enemies) {
        if (o === e || o.dead || o.key === "fairy" || o.spawnT > 0) continue;
        const dd = dist(e.x, e.y, o.x, o.y);
        if (dd < bd) {
          bd = dd;
          ally = o;
        }
        if (dd < R && o.hp < o.maxHp * 0.92) hurt = true;
      }
      if (d < 290) stepE(e, ang + Math.PI + Math.sin(e.animT * 2 + e.seed) * 0.7, speedOf(e), dt);
      else if (ally && bd > 200) stepE(e, Math.atan2(ally.y - e.y, ally.x - e.x), speedOf(e) * 0.8, dt);
      else stepE(e, e.animT * 0.9 + e.seed, speedOf(e) * 0.3, dt);
      if (e.cd <= 0 && hurt) {
        setState(e, "cast");
        const z = world.addZone({ x: e.x, y: e.y, r: R, delay: 1, dmg: 0, owner: "enemy", style: "heal", follow: e });
        e.mem.zone = z.id;
      }
      break;
    }
    case "cast":
      e.anim = "cast";
      if (e.stateT >= 1) {
        e.mem.zone = 0;
        setState(e, "rest");
        e.cd = 4.6;
        let healed = 0;
        for (const o of world.enemies) {
          if (o === e || o.dead || o.spawnT > 0 || dist(e.x, e.y, o.x, o.y) > R + o.radius) continue;
          const amt = Math.min(o.maxHp - o.hp, o.maxHp * (o.boss ? 0.02 : o.elite ? 0.1 : 0.22));
          if (amt <= 0) continue;
          o.hp += amt;
          healed++;
          world.fx.text(o.x, o.y, o.def.height + 8, `+${Math.round(amt)}`, "#7ee08a", 14);
          world.fx.burst(o.x, o.y, o.def.height * 0.5, 4, { kind: "heart", color: ["#7ee08a", "#c8f7c0"], speed: [10, 60], up: [80, 180], life: [0.5, 0.8], size: [3, 5], g: 40 });
        }
        world.fx.ring(e.x, e.y, 20, R, 0.5, "#7ee08a", 6);
        if (healed) world.sfx("heal", 0.5);
      }
      break;
    default:
      e.anim = "rest";
      if (e.stateT >= 0.5) setState(e, "chase");
  }
}

/* ---------------------------- Gỗ Mục Khổng Lồ ---------------------------- */

function brute(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const d = dist(e.x, e.y, p.x, p.y);
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  const T = 0.95 * haste(e);
  switch (e.state) {
    case "chase":
      face(e, ang);
      e.anim = "move";
      if (d > 84) stepE(e, ang, speedOf(e), dt);
      if (d < 124 && e.cd <= 0 && !p.dead) {
        setState(e, "windup");
        const z = world.addZone({
          x: e.x, y: e.y, r: 146 * e.scale, delay: T, dmg: e.dmg, owner: "enemy", style: "slam", knock: 320, follow: e,
          onTrigger: (zz) => {
            world.fx.shake(0.45);
            world.fx.ring(zz.x, zz.y, 30, zz.r, 0.35, "#e9d2a8", 8, true);
            world.fx.dust(zz.x, zz.y, 12);
            world.fx.burst(zz.x, zz.y, 6, 10, { kind: "shard", color: ["#8f6a48", "#c9a57a"], speed: [120, 340], up: [160, 420], life: [0.4, 0.8], size: [4, 8] });
            world.sfx("thud");
          },
        });
        e.mem.zone = z.id;
        world.sfx("telegraph", 0.4);
      }
      break;
    case "windup":
      e.anim = "windup";
      if (e.stateT >= T) {
        e.mem.zone = 0;
        setState(e, "attack");
      }
      break;
    case "attack":
      e.anim = "attack";
      if (e.stateT >= 0.35) {
        setState(e, "rest");
        e.cd = 2.2 * haste(e);
      }
      break;
    default:
      e.anim = "rest";
      if (e.stateT >= 0.9) setState(e, "chase");
  }
}

/* ---------------------------- Slime Hoàng Kim ---------------------------- */

function goldSlime(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const m = e.mem;
  m.life = (m.life ?? 0) + dt;
  m.turn = (m.turn ?? 0) - dt;
  e.anim = "move";
  // rơi vàng mỗi khi mất 10% máu
  const lost = Math.floor((1 - e.hp / e.maxHp) * 10);
  if (lost > (m.lost ?? 0)) {
    m.lost = lost;
    for (let i = 0; i < 3; i++) world.dropPickup("gold", e.x, e.y, 2 + (world.run?.wave ?? 1));
    world.sfx("coin", 0.5);
  }
  if (m.turn <= 0) {
    m.turn = rnd(0.45, 0.9);
    const away = Math.atan2(e.y - p.y, e.x - p.x);
    let a = away + rnd(-1, 1);
    // gần biên thì chạy men theo biên về phía trung tâm
    if (!insideMap(world.map, e.x + Math.cos(a) * 160, e.y + Math.sin(a) * 160, 60)) {
      const toC = Math.atan2(-e.y, -e.x);
      a = toC + (Math.random() < 0.5 ? 1 : -1) * rnd(0.5, 1.1);
    }
    e.tx = a;
  }
  face(e, e.tx);
  const hop = (e.animT * 3 + e.seed) % 1;
  stepE(e, e.tx, speedOf(e) * (hop < 0.7 ? 1.3 : 0.3), dt);
  if (Math.random() < dt * 6) world.fx.burst(e.x, e.y, 20, 1, { kind: "star", color: "#ffd75e", speed: [10, 50], up: [40, 120], life: [0.3, 0.6], size: [4, 7], add: true });
  if (m.life > 24) {
    e.dead = true;
    e.deathT = 1;
    world.fx.burst(e.x, e.y, 20, 14, { kind: "smoke", color: "#fff0bf", speed: [40, 160], up: [40, 160], life: [0.4, 0.8], size: [8, 14], g: -30, grow: 14 });
    world.emit({ type: "toast", text: "Slime Hoàng Kim đã trốn mất!" });
  }
}

/* ------------------------------- Kỵ Sĩ Gai ------------------------------ */

function thornKnight(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const d = dist(e.x, e.y, p.x, p.y);
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  const hard = (world.run?.difficulty ?? 0) > 0 || (world.run?.wave ?? 1) >= 9;
  switch (e.state) {
    case "chase":
      face(e, ang);
      e.anim = "move";
      if (d > 96) stepE(e, ang, speedOf(e), dt);
      if (p.dead) break;
      if (d < 158 && e.cd2 <= 0) {
        setState(e, "windup2");
        const z = world.addZone({
          x: e.x, y: e.y, r: 172, delay: 0.72, dmg: e.dmg * 1.1, owner: "enemy", style: "thorn", knock: 300, follow: e,
          onTrigger: (zz) => {
            world.fx.slash({ x: zz.x, y: zz.y, z: 34, angle: 0, half: Math.PI, range: zz.r, dur: 0.3, color: "#c6e86f", dir: 1, kind: "spin", width: 36 });
            world.fx.shake(0.3);
            world.sfx("swingHeavy");
          },
        });
        e.mem.zone = z.id;
        world.sfx("telegraph", 0.4);
      } else if (d > 120 && d < 470 && e.cd <= 0) {
        setState(e, "windup");
        e.tx = ang;
        const z = world.addZone({ x: e.x, y: e.y, shape: "line", angle: ang, len: 490, width: 64, delay: 0.75, dmg: 0, owner: "enemy", style: "warn", follow: e });
        e.mem.zone = z.id;
        world.sfx("telegraph", 0.4);
      }
      break;
    case "windup":
      e.anim = "windup";
      face(e, e.tx);
      if (e.stateT >= 0.75) {
        e.mem.zone = 0;
        setState(e, "attack");
        world.sfx("dash", 0.6);
      }
      break;
    case "attack":
      e.anim = "attack";
      stepE(e, e.tx, 800 * (speedOf(e) / e.def.speed), dt);
      if (Math.random() < dt * 40) world.fx.dust(e.x, e.y, 1);
      if (!e.didHit && touching(world, e, 6)) {
        e.didHit = true;
        world.damagePlayer(e.dmg * 1.25, e.x, e.y, { knock: 360 });
      }
      if (e.stateT >= 0.55 || !insideMap(world.map, e.x, e.y, e.radius + 30)) {
        // Wave sau: đâm xong tung thêm ba gai nhọn toả ra
        if (hard) {
          for (let k = -1; k <= 1; k++) {
            world.spawnProjectile({ owner: "enemy", x: e.x, y: e.y, z: 30, angle: e.tx + Math.PI + k * 0.5, speed: 340, dmg: e.dmg * 0.7, kind: "thorn", r: 10, life: 1.6, color: "#a6e06c" });
          }
        }
        setState(e, "rest");
        e.cd = 2.9;
      }
      break;
    case "windup2":
      e.anim = "windup";
      if (e.stateT >= 0.72) {
        e.mem.zone = 0;
        setState(e, "attack2");
      }
      break;
    case "attack2":
      e.anim = "cast";
      if (e.stateT >= 0.36) {
        setState(e, "rest");
        e.cd2 = 4.4;
        e.cd = Math.max(e.cd, 1);
      }
      break;
    default:
      e.anim = "rest";
      if (e.stateT >= 0.7) setState(e, "chase");
  }
}

/* ----------------------------- Pháp Sư Nấm Cổ ---------------------------- */

function sporecaster(world: World, e: Enemy, dt: number) {
  const p = world.player;
  const d = dist(e.x, e.y, p.x, p.y);
  const ang = Math.atan2(p.y - e.y, p.x - e.x);
  const m = e.mem;
  switch (e.state) {
    case "chase": {
      face(e, ang);
      e.anim = "move";
      keepRange(e, d, ang, 250, 430, dt);
      if (p.dead) break;
      const minions = world.enemies.filter((o) => !o.dead && o.summoned && o.key === "spore").length;
      if (e.cd2 <= 0 && minions < 4) {
        setState(e, "cast2");
        world.sfx("cast", 0.6);
      } else if (e.cd <= 0 && d < 560) {
        m.alt = ((m.alt ?? 0) + 1) % 2;
        setState(e, m.alt ? "cast" : "windup");
        world.sfx("telegraph", 0.35);
      }
      break;
    }
    case "windup":
      // loạt bào tử hình quạt
      e.anim = "windup";
      face(e, ang);
      if (e.stateT >= 0.7) {
        setState(e, "rest");
        e.cd = 3.2;
        for (let k = -2; k <= 2; k++) {
          world.spawnProjectile({ owner: "enemy", x: e.x, y: e.y, z: 50, angle: ang + k * 0.23, speed: 310, dmg: e.dmg, kind: "spore", r: 12, life: 2.4, color: "#c79bff", size: 1.2 });
        }
        world.sfx("poison", 0.6);
      }
      break;
    case "cast":
      // mưa bào tử: các vòng tròn rơi quanh người chơi
      e.anim = "cast";
      if (e.stateT >= 0.8) {
        setState(e, "rest");
        e.cd = 3.6;
        for (let k = 0; k < 5; k++) {
          const a = rnd(0, TAU);
          const r = k === 0 ? 0 : rnd(90, 250);
          const x = p.x + Math.cos(a) * r + (k === 0 ? p.vx * 0.4 : 0);
          const y = p.y + Math.sin(a) * r + (k === 0 ? p.vy * 0.4 : 0);
          world.addZone({
            x, y, r: 88, delay: 1.05 + k * 0.12, linger: 1.6, tick: 0.5, dmg: e.dmg * 0.9, tickDmg: e.dmg * 0.35, owner: "enemy", style: "poison", slow: 0.25,
            onTrigger: (zz) => {
              world.fx.burst(zz.x, zz.y, 10, 10, { kind: "bubble", color: ["#c79bff", "#a6e06c"], speed: [40, 180], up: [80, 240], life: [0.4, 0.8], size: [4, 8], g: 80 });
              world.sfx("poison", 0.4);
            },
          });
        }
      }
      break;
    case "cast2":
      e.anim = "cast";
      if (e.stateT >= 0.9) {
        setState(e, "rest");
        e.cd2 = 13;
        e.cd = Math.max(e.cd, 1.2);
        for (let k = 0; k < 2; k++) {
          const a = rnd(0, TAU);
          world.queueSpawn("spore", e.x + Math.cos(a) * 110, e.y + Math.sin(a) * 110, null, true, 0.7);
        }
      }
      break;
    default:
      e.anim = "rest";
      if (e.stateT >= 0.6) setState(e, "chase");
  }
}
