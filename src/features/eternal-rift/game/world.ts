/**
 * World: mô phỏng gameplay của một màn (Hub hoặc Dungeon). Gồm CombatManager,
 * DamageSystem, HitDetection, StatusEffectSystem, WaveManager, SpawnManager và
 * LootManager theo module GDD 12.2. Không vẽ gì: renderer đọc trạng thái ở đây.
 */

import type { InputState } from "../core/input";
import { clamp, damp, dist, distToSegment, inArc, lerp, TAU } from "../core/math";
import { rnd, rndPick } from "../core/rng";
import type { SaveData } from "../core/save";
import { type EliteAffix, DIFFICULTIES, mobDmgScale, type MonsterKey, MONSTERS, waveDmgScale, waveHpScale } from "../data/monsters";
import { type UpgradeDef } from "../data/upgrades";
import { TOTAL_WAVES, type WaveDef, WAVES } from "../data/waves";
import { Fx } from "../render/fx";
import { updateBoss } from "./bosses";
import { createEnemy, updateEnemy } from "./enemies";
import { rollLoot } from "./items";
import { clampToMap, type GameMap, type InteractKind, insideMap, pointBlocked, type Prop, resolveObstacles } from "./map";
import { Player, PLAYER_RADIUS } from "./player";
import { applyUpgrade, lootIlvl, rollUpgradeChoices, type RunState } from "./run";
import { armorFactor, computeStats } from "./stats";
import type { DamageSource, Element, Enemy, HitOpts, Pickup, PickupKind, Projectile, SpawnMarker, Zone } from "./types";

export type WorldPhase = "idle" | "intro" | "fight" | "cleared" | "upgrade" | "victory" | "dead";

export type { SfxName } from "./sfx";
import type { SfxName } from "./sfx";
import { isPetId, type PetId } from "../meta/pets";

export type WorldEvent =
  | { type: "sfx"; name: SfxName; vol?: number }
  | { type: "toast"; text: string }
  | { type: "upgrade"; choices: UpgradeDef[]; boss: boolean }
  | { type: "dead" }
  | { type: "victory" }
  | { type: "interact"; kind: InteractKind }
  | { type: "music"; mood: "hub" | "battle" | "boss" | "final" | "calm" };

export interface Banner {
  title: string;
  sub: string;
  kind: "wave" | "boss" | "clear" | "event";
  t: number;
  dur: number;
}

export const ELEMENT_COLOR: Record<Element, string> = {
  physical: "#fff6e0",
  fire: "#ff9a5c",
  ice: "#9fe3f0",
  lightning: "#ffe86b",
  poison: "#a6e06c",
  arcane: "#c9a0ff",
  light: "#fff1a8",
};

let nextId = 1;
export const genId = () => nextId++;

/** Khe hở giữ lại giữa người chơi và thân quái khi bước lao của đòn đánh thường dừng. */
const BODY_GAP = 6;
/** Phần bán kính thân quái thật sự chặn người chơi (nhỏ hơn 1 để không vướng vào rìa sprite). */
const SOLID_BODY = 0.9;
/** Tốc độ đẩy người chơi ra khi đang lọt trong thân quái (px/giây). */
const BODY_PUSH_SPEED = 900;

/** Quái đủ to và lì đòn để chặn đường người chơi như một vật cản. */
export const isSolid = (e: Enemy) => e.boss || e.key === "dummy" || e.def.knockResist >= 0.5;

export class World {
  map: GameMap;
  save: SaveData;
  run: RunState | null;
  player: Player;
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  zones: Zone[] = [];
  pickups: Pickup[] = [];
  markers: SpawnMarker[] = [];
  fx = new Fx();
  time = 0;
  phase: WorldPhase = "idle";
  phaseT = 0;
  banner: Banner | null = null;
  /** Boss đang hiện thanh máu. */
  boss: Enemy | null = null;
  bossIntroT = 0;
  /** Camera: tâm nhìn trên mặt đất + zoom cộng thêm. */
  cam = { x: 0, y: 0, zoom: 1, punch: 0 };
  camFocus: { x: number; y: number; t: number } | null = null;
  hitstop = 0;
  slowmo = 0;
  slowFactor = 1;
  /** Khe Thời Gian: làm chậm quái và đạn quái. */
  enemySlowT = 0;
  hurtVignette = 0;
  wave: WaveDef | null = null;
  waveT = 0;
  groupIdx = 0;
  hazardT = 0;
  emit: (ev: WorldEvent) => void = () => {};
  /** Prop tương tác gần nhất trong Hub. */
  nearInteract: Prop | null = null;
  /** Thú cưng đang dẫn theo, lon ton sau lưng nhân vật ở Rift Haven. */
  pet = { id: null as PetId | null, evolved: false, x: 0, y: 0, flip: false, moving: false, cheer: 0 };
  private toastCd: Record<string, number> = {};
  private stormT = 0;
  private thornT = 0;
  private fairyT = 0;
  bladeAngle = 0;
  fairy = { x: 0, y: 0, t: 0 };
  /** DPS trên hình nộm ở Hub. */
  dummy = { total: 0, t: 0, dps: 0, window: [] as { t: number; d: number }[] };
  pendingChoices: UpgradeDef[] | null = null;
  private timers: { t: number; fn: () => void }[] = [];

  constructor(map: GameMap, save: SaveData, run: RunState | null) {
    this.map = map;
    this.save = save;
    this.run = run;
    this.player = new Player(computeStats(save, run?.mods ?? null));
    this.player.x = map.start.x;
    this.player.y = map.start.y;
    this.cam.x = this.player.x;
    this.cam.y = this.player.y;
    this.fx.shakeEnabled = save.settings.shake;
    this.fx.numbersEnabled = save.settings.damageNumbers;
    this.fairy.x = this.player.x;
    this.fairy.y = this.player.y;
  }

  get canAct() {
    return this.phase !== "dead" && this.phase !== "victory" && this.bossIntroT <= 0;
  }

  get difficulty() {
    return DIFFICULTIES[this.run?.difficulty ?? 0];
  }

  sfx(name: SfxName, vol?: number) {
    this.emit({ type: "sfx", name, vol });
  }

  toastOnce(key: string, text: string, cd = 1.5) {
    if ((this.toastCd[key] ?? 0) > this.time) return;
    this.toastCd[key] = this.time + cd;
    this.emit({ type: "toast", text });
  }

  /** Hẹn giờ theo thời gian game (bị ảnh hưởng bởi hitstop / slow-motion). */
  after(delay: number, fn: () => void) {
    this.timers.push({ t: delay, fn });
  }

  /** Tính lại chỉ số (sau khi chọn nâng cấp / đổi trang bị), giữ tỉ lệ máu. */
  refreshStats(healFlat = 0) {
    const p = this.player;
    const oldMax = p.stats.maxHp;
    p.stats = computeStats(this.save, this.run?.mods ?? null);
    if (p.stats.maxHp !== oldMax) p.hp = Math.min(p.stats.maxHp, p.hp + Math.max(0, p.stats.maxHp - oldMax));
    p.hp = Math.min(p.stats.maxHp, p.hp + healFlat);
    p.dashCharges = Math.min(p.dashCharges + 1, p.stats.dashCharges);
  }

  /* ============================== vòng lặp ============================== */

  update(input: InputState, realDt: number) {
    let dt = realDt;
    if (this.hitstop > 0) {
      this.hitstop -= realDt;
      dt = realDt * 0.02;
    } else if (this.slowmo > 0) {
      this.slowmo -= realDt;
      dt = realDt * this.slowFactor;
    }
    this.time += dt;
    this.phaseT += dt;
    if (this.run && (this.phase === "fight" || this.phase === "intro")) this.run.time += dt;
    this.enemySlowT = Math.max(0, this.enemySlowT - realDt);
    this.hurtVignette = Math.max(0, this.hurtVignette - realDt * 1.6);
    if (this.banner) {
      this.banner.t += realDt;
      if (this.banner.t >= this.banner.dur) this.banner = null;
    }
    if (this.bossIntroT > 0) this.bossIntroT -= realDt;

    for (let i = this.timers.length - 1; i >= 0; i--) {
      const tm = this.timers[i];
      tm.t -= dt;
      if (tm.t <= 0) {
        this.timers.splice(i, 1);
        tm.fn();
      }
    }

    const p = this.player;
    p.update(this, input, dt);
    this.updatePassives(dt);

    const edt = this.enemySlowT > 0 ? dt * 0.3 : dt;
    for (const e of this.enemies) {
      if (e.dead) {
        e.deathT += dt;
        continue;
      }
      this.updateStatus(e, dt);
      if (e.boss) updateBoss(this, e, edt);
      else updateEnemy(this, e, edt);
    }
    this.separateEnemies();
    if (this.blockPlayer(dt)) {
      // bị thân quái đẩy thì vẫn không được lọt vào cây hay ra ngoài biên
      clampToMap(this.map, p, PLAYER_RADIUS + 26);
      resolveObstacles(this.map, p, PLAYER_RADIUS);
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead && e.deathT > 0.5) {
        this.enemies.splice(i, 1);
        if (this.boss === e) this.boss = null;
      }
    }
    this.updateMarkers(dt);
    this.updateProjectiles(dt, edt);
    this.updateZones(dt, edt);
    this.updatePickups(dt);
    this.updateWave(dt);
    this.updateHub(input, dt);
    this.updateCamera(realDt);
    this.fx.update(dt, realDt);
  }

  private updateCamera(dt: number) {
    const p = this.player;
    let tx = p.x + Math.cos(p.aim) * 26;
    let ty = p.y + Math.sin(p.aim) * 26;
    if (this.camFocus) {
      this.camFocus.t -= dt;
      tx = this.camFocus.x;
      ty = this.camFocus.y;
      if (this.camFocus.t <= 0) this.camFocus = null;
    } else if (this.boss && !this.boss.dead && this.phase === "fight") {
      // kéo nhẹ khung hình về phía boss để luôn thấy cả hai
      const d = dist(p.x, p.y, this.boss.x, this.boss.y);
      const k = clamp(1 - d / 900, 0, 1) * 0.3;
      tx = lerp(tx, this.boss.x, k);
      ty = lerp(ty, this.boss.y, k);
    }
    this.cam.x = damp(this.cam.x, tx, this.camFocus ? 3.2 : 6.5, dt);
    this.cam.y = damp(this.cam.y, ty, this.camFocus ? 3.2 : 6.5, dt);
    this.cam.punch = damp(this.cam.punch, 0, 7, dt);
  }

  focusCamera(x: number, y: number, t: number) {
    this.camFocus = { x, y, t };
  }

  /* ============================ truy vấn va chạm ========================= */

  enemiesInArc(x: number, y: number, angle: number, half: number, range: number) {
    const out: Enemy[] = [];
    for (const e of this.enemies) {
      if (e.dead || e.spawnT > 0 || e.z > 60) continue;
      if (inArc(x, y, angle, half, range, e.x, e.y, e.radius)) out.push(e);
    }
    return out;
  }

  enemiesInCircle(x: number, y: number, r: number) {
    const out: Enemy[] = [];
    for (const e of this.enemies) {
      if (e.dead || e.spawnT > 0 || e.z > 60) continue;
      if (dist(x, y, e.x, e.y) <= r + e.radius) out.push(e);
    }
    return out;
  }

  enemiesInLine(x: number, y: number, angle: number, len: number, width: number) {
    const out: Enemy[] = [];
    const bx = x + Math.cos(angle) * len;
    const by = y + Math.sin(angle) * len;
    for (const e of this.enemies) {
      if (e.dead || e.spawnT > 0 || e.z > 60) continue;
      if (distToSegment(e.x, e.y, x, y, bx, by) <= width / 2 + e.radius) out.push(e);
    }
    return out;
  }

  nearestEnemy(x: number, y: number, maxDist = 1e9, skip?: Set<number>) {
    let best: Enemy | null = null;
    let bd = maxDist;
    for (const e of this.enemies) {
      if (e.dead || e.spawnT > 0 || e.key === "dummy" && this.enemies.length > 1) continue;
      if (skip?.has(e.id)) continue;
      const d = dist(x, y, e.x, e.y) - e.radius;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  aliveCount(includeSummoned = true) {
    let n = 0;
    for (const e of this.enemies) if (!e.dead && e.key !== "dummy" && (includeSummoned || !e.summoned)) n++;
    return n;
  }

  /* =============================== sát thương ============================ */

  /** Người chơi gây sát thương lên một nhóm quái. Trả về số quái trúng. */
  strike(targets: Enemy[], mult: number, opts: HitOpts = {}) {
    let n = 0;
    for (const e of targets) if (this.damageEnemy(e, mult, opts) > 0) n++;
    if (n > 0 && opts.hitstop) this.hitstop = Math.max(this.hitstop, opts.hitstop);
    return n;
  }

  damageEnemy(e: Enemy, mult: number, opts: HitOpts = {}): number {
    if (e.dead || e.invuln || e.spawnT > 0.15) return 0;
    const p = this.player;
    const st = p.stats;
    const m = this.run?.mods ?? null;
    const source: DamageSource = opts.source ?? "basic";
    const element: Element = opts.element ?? "physical";
    let dmg = st.atk * st.dmgMult * mult;
    if (m?.berserk && p.hp < st.maxHp * 0.4) dmg *= 1.35;
    if (e.elite || e.boss) dmg *= st.eliteDmg;
    if (st.weapon === "bow" && source !== "dot" && dist(p.x, p.y, e.x, e.y) > 330) dmg *= 1.25;
    if (e.status.frozen > 0 && m?.shatter) dmg *= 1.4;
    let crit = false;
    if (!opts.noCrit && source !== "dot") {
      crit = opts.forceCrit === true || Math.random() < st.crit;
      if (m?.executioner && e.hp < e.maxHp * 0.3) crit = true;
    }
    if (crit) dmg *= st.critDmg;
    dmg *= rnd(0.94, 1.06);
    dmg = Math.max(1, dmg);

    // lớp khiên của Elite "Thiết Giáp"
    let toHp = dmg;
    if (e.shield > 0) {
      const ab = Math.min(e.shield, dmg);
      e.shield -= ab;
      toHp = dmg - ab;
      if (e.shield <= 0) {
        this.fx.ring(e.x, e.y, e.radius, e.radius * 3, 0.35, "#f2c14e", 5);
        this.fx.burst(e.x, e.y, e.def.height * 0.5, 14, { kind: "shard", color: ["#f2c14e", "#fff0bf"], speed: [120, 320] });
        this.sfx("block");
      }
    }
    e.hp -= toHp;
    e.hitFlash = 1;
    if (this.run) {
      this.run.damageDealt += dmg;
      if (dmg > this.run.bestHit) this.run.bestHit = dmg;
      this.run.masteryXp += dmg * 0.01;
    }
    if (e.key === "dummy") {
      this.dummy.total += dmg;
      this.dummy.window.push({ t: this.time, d: dmg });
      e.hp = e.maxHp;
    }

    // đẩy lùi
    const knock = (opts.knock ?? (source === "basic" ? 110 : 0)) * (1 - e.def.knockResist);
    if (knock > 0) {
      const ka = opts.knockAngle ?? Math.atan2(e.y - p.y, e.x - p.x);
      e.kx += Math.cos(ka) * knock;
      e.ky += Math.sin(ka) * knock;
    }
    if (opts.stun && !e.boss) e.status.stun = Math.max(e.status.stun, opts.stun * (e.elite ? 0.5 : 1));
    if (opts.slow) {
      e.status.slow = Math.max(e.status.slow, 1.2);
      e.status.slowAmt = Math.max(e.status.slowAmt, opts.slow);
    }

    // phản hồi hình ảnh / âm thanh
    const color = crit ? "#ffd75e" : ELEMENT_COLOR[element];
    const hz = e.z + e.def.height * 0.55;
    if (source !== "dot") {
      this.fx.hitSpark(e.x, e.y, hz, color, crit || mult >= 2.5);
      this.fx.text(e.x, e.y, e.z + e.def.height + 6, crit ? `${Math.round(dmg)}!` : String(Math.round(dmg)), color, crit ? 26 : 18, crit);
      this.sfx(crit ? "crit" : mult >= 2.2 ? "hitHeavy" : "hit");
      if (crit) this.fx.shake(0.16);
    } else {
      this.fx.text(e.x, e.y, e.z + e.def.height, String(Math.round(dmg)), color, 13);
    }

    // hồi máu / nạp tuyệt kỹ
    if (source !== "dot") {
      if (st.lifesteal > 0) this.healPlayer(dmg * st.lifesteal, false);
      if (source !== "ult" && this.run) {
        const gain = Math.min(7, (dmg / (st.atk * st.dmgMult)) * 0.95) * (1 + (m?.ultChargePct ?? 0) / 100);
        p.ult = Math.min(100, p.ult + gain);
      }
      if (crit && m?.critSurge) {
        p.surge = Math.min(5, p.surge + 1);
        p.surgeT = 3;
      }
    }

    // hiệu ứng nguyên tố
    if (!opts.noProc && source !== "dot") this.rollProcs(e, element, opts);
    if (opts.burn) this.applyBurn(e);
    if (opts.freeze) this.applyFreeze(e, opts.freeze);

    // kết liễu
    if (m?.executioner && !e.boss && !e.elite && e.hp > 0 && e.hp < e.maxHp * 0.15) {
      e.hp = 0;
      this.fx.text(e.x, e.y, e.z + e.def.height + 22, "Kết liễu!", "#e0606e", 16);
    }
    if (e.hp <= 0 && e.key !== "dummy") this.killEnemy(e);
    return dmg;
  }

  private rollProcs(e: Enemy, element: Element, opts: HitOpts) {
    const m = this.run?.mods;
    if (!m) {
      if (element === "fire") this.applyBurn(e);
      return;
    }
    const src = opts.source ?? "basic";
    const k = src === "summon" || src === "proc" ? 0.4 : 1;
    if (element === "fire") this.applyBurn(e);
    else if (m.burnChance && Math.random() * 100 < m.burnChance * k) this.applyBurn(e);
    if (element === "ice") this.applyChill(e);
    else if (m.chillChance && Math.random() * 100 < m.chillChance * k) this.applyChill(e);
    if (element === "poison") this.applyPoison(e);
    else if (m.poisonChance && Math.random() * 100 < m.poisonChance * k) this.applyPoison(e);
    if (m.shockChance && Math.random() * 100 < m.shockChance * k) this.chainLightning(e, 0.6);
    if (m.elementalOverload && src !== "summon" && src !== "proc") {
      const r = Math.floor(Math.random() * 4);
      if (r === 0) this.applyBurn(e);
      else if (r === 1) this.applyChill(e);
      else if (r === 2) this.applyPoison(e);
      else this.chainLightning(e, 0.6);
    }
  }

  applyBurn(e: Enemy) {
    if (e.dead) return;
    const p = this.player;
    const m = this.run?.mods;
    const power = (m?.wildfire ? 1.5 : 1) * (m?.elementalOverload ? 2 : 1);
    e.status.burn = 3;
    e.status.burnDps = Math.max(e.status.burnDps, 0.28 * power);
    void p;
  }

  applyChill(e: Enemy) {
    if (e.dead) return;
    const s = e.status;
    s.chill = 3;
    s.chillStacks += 1;
    if (s.chillStacks >= 3) {
      s.chillStacks = 0;
      this.applyFreeze(e, this.run?.mods.elementalOverload ? 2.2 : 1.4);
    }
  }

  applyFreeze(e: Enemy, dur: number) {
    if (e.dead) return;
    if (e.boss) {
      e.status.slow = Math.max(e.status.slow, dur * 1.3);
      e.status.slowAmt = Math.max(e.status.slowAmt, 0.4);
      e.status.chill = Math.max(e.status.chill, dur);
      return;
    }
    e.status.frozen = Math.max(e.status.frozen, dur * (e.elite ? 0.6 : 1));
    this.fx.burst(e.x, e.y, e.def.height * 0.5, 8, { kind: "shard", color: ["#b8f6ff", "#ffffff"], speed: [60, 200], life: [0.3, 0.6] });
    this.sfx("freeze", 0.6);
  }

  applyPoison(e: Enemy) {
    if (e.dead) return;
    const m = this.run?.mods;
    const s = e.status;
    s.poison = 4;
    s.poisonStacks = Math.min(8, s.poisonStacks + (m?.plague ? 2 : 1));
    s.poisonDps = 0.085 * (m?.elementalOverload ? 2 : 1);
  }

  /** Sét lan từ một quái sang các quái gần đó. */
  chainLightning(from: Enemy, mult: number) {
    const m = this.run?.mods;
    const jumps = 2 + (m?.overcharge ? 2 : 0);
    const power = mult * (m?.overcharge ? 1.5 : 1) * (m?.elementalOverload ? 2 : 1);
    const seen = new Set<number>([from.id]);
    let cur = from;
    for (let i = 0; i < jumps; i++) {
      const next = this.nearestEnemy(cur.x, cur.y, 230, seen);
      if (!next) break;
      seen.add(next.id);
      this.fx.bolt(cur.x, cur.y, cur.def.height * 0.5, next.x, next.y, next.def.height * 0.5, "#ffe86b");
      this.damageEnemy(next, power, { element: "lightning", source: "proc", noProc: true, knock: 0 });
      cur = next;
    }
    if (seen.size > 1) this.sfx("zap", 0.5);
  }

  private updateStatus(e: Enemy, dt: number) {
    const s = e.status;
    e.hitFlash = Math.max(0, e.hitFlash - dt * 7);
    e.auraCd = Math.max(0, e.auraCd - dt);
    if (s.frozen > 0) s.frozen -= dt;
    if (s.stun > 0) s.stun -= dt;
    if (s.slow > 0) {
      s.slow -= dt;
      if (s.slow <= 0) s.slowAmt = 0;
    }
    if (s.chill > 0) {
      s.chill -= dt;
      if (s.chill <= 0) s.chillStacks = 0;
    }
    if (s.burn > 0 || s.poison > 0) {
      s.dotT -= dt;
      if (s.dotT <= 0) {
        s.dotT = 0.5;
        if (s.burn > 0) {
          this.damageEnemy(e, s.burnDps * 0.5, { element: "fire", source: "dot", knock: 0 });
          this.fx.burst(e.x, e.y, e.def.height * 0.4, 2, { kind: "ember", color: ["#ff8a4a", "#ffd75e"], speed: [10, 50], up: [80, 160], life: [0.3, 0.6], size: [3, 6], g: -120, add: true });
        }
        if (s.poison > 0 && !e.dead) {
          this.damageEnemy(e, s.poisonDps * s.poisonStacks * 0.5, { element: "poison", source: "dot", knock: 0 });
          this.fx.burst(e.x, e.y, e.def.height * 0.5, 1, { kind: "bubble", color: "#a6e06c", speed: [5, 30], up: [50, 100], life: [0.4, 0.7], size: [3, 6], g: -60 });
        }
      }
      if (s.burn > 0) {
        s.burn -= dt;
        if (s.burn <= 0) s.burnDps = 0;
      }
      if (s.poison > 0) {
        s.poison -= dt;
        if (s.poison <= 0) s.poisonStacks = 0;
      }
    }
    // quán tính đẩy lùi
    if (e.kx !== 0 || e.ky !== 0) {
      e.x += e.kx * dt;
      e.y += e.ky * dt;
      const d = Math.exp(-9 * dt);
      e.kx *= d;
      e.ky *= d;
      if (Math.abs(e.kx) + Math.abs(e.ky) < 4) {
        e.kx = 0;
        e.ky = 0;
      }
    }
  }

  killEnemy(e: Enemy) {
    if (e.dead) return;
    e.dead = true;
    e.deathT = 0;
    e.hp = 0;
    const run = this.run;
    const p = this.player;
    const m = run?.mods;
    const hz = e.def.height * 0.5;
    this.sfx(e.boss ? "bossDie" : "kill");
    this.fx.burst(e.x, e.y, hz, e.boss ? 60 : e.elite ? 26 : 12, {
      kind: "dot", color: ["#ffffff", "#fff0bf", "#ffd1f2"], speed: [80, e.boss ? 560 : 300], up: [60, 320], life: [0.3, 0.8], size: [3, 7],
    });
    this.fx.ring(e.x, e.y, e.radius * 0.5, e.radius * (e.boss ? 6 : 2.6), e.boss ? 0.7 : 0.3, "#ffffff", e.boss ? 9 : 4);
    if (e.elite || e.boss) {
      this.fx.shake(e.boss ? 0.9 : 0.4);
      this.hitstop = Math.max(this.hitstop, e.boss ? 0.22 : 0.08);
    }

    // hiệu ứng khi chết theo build
    if (m) {
      if (m.healOnKill) this.healPlayer(m.healOnKill, false, true);
      if (m.wildfire && e.status.burn > 0) {
        this.fx.ring(e.x, e.y, 20, 125 * p.stats.area, 0.35, "#ff8a4a", 7, true);
        this.fx.burst(e.x, e.y, hz, 16, { kind: "ember", color: ["#ff8a4a", "#ffd75e", "#ff5a3c"], speed: [100, 340], up: [40, 220], life: [0.3, 0.6], size: [4, 8], add: true });
        this.strike(this.enemiesInCircle(e.x, e.y, 125 * p.stats.area), 0.9, { element: "fire", source: "proc", noProc: true, burn: true, knock: 40 });
        this.sfx("explode", 0.5);
      }
      if (m.shatter && e.status.frozen > 0) {
        this.fx.ring(e.x, e.y, 20, 130 * p.stats.area, 0.35, "#b8f6ff", 7, true);
        this.fx.burst(e.x, e.y, hz, 18, { kind: "shard", color: ["#b8f6ff", "#ffffff", "#7fe3f2"], speed: [140, 420], up: [60, 260], life: [0.3, 0.7], size: [4, 8] });
        this.strike(this.enemiesInCircle(e.x, e.y, 130 * p.stats.area), 1.3, { element: "ice", source: "proc", noProc: true, knock: 60 });
        this.sfx("freeze", 0.7);
      }
      if (m.plague && e.status.poisonStacks > 0) {
        this.addZone({ x: e.x, y: e.y, r: 95 * p.stats.area, delay: 0, linger: 3, tick: 0.5, owner: "player", dmg: 0, tickDmg: 0.3, element: "poison", source: "proc", style: "poison" });
      }
    }
    if (e.affix === "volatile") {
      this.addZone({ x: e.x, y: e.y, r: 115, delay: 0.75, owner: "enemy", dmg: e.dmg * 1.3, style: "warn", element: "fire", onTrigger: (z) => this.explosionFx(z.x, z.y, z.r, "#ff6a3c") });
    }
    if (e.key === "king_slime" || e.key === "treant" || e.key === "nyx") this.onBossDeath(e);

    if (!run) return;
    run.kills += 1;
    if (e.elite) run.eliteKills += 1;
    if (e.boss) run.bossKills += 1;
    run.xp += e.def.xp;
    run.masteryXp += e.def.xp * 0.75;
    p.ult = Math.min(100, p.ult + (e.boss ? 0 : 1.2) * (1 + (m?.ultChargePct ?? 0) / 100));
    if (e.summoned && !e.elite && !e.boss && Math.random() < 0.6) return; // quái triệu hồi ít rơi đồ hơn

    // rơi vàng
    const [g0, g1] = e.def.gold;
    const gold = Math.round(rnd(g0, g1) * (1 + (run.wave - 1) * 0.06) * p.stats.goldMult * (1 + run.difficulty * 0.5));
    const coins = Math.min(14, Math.max(1, Math.round(gold / (e.boss ? 14 : e.elite ? 5 : 2.5))));
    for (let i = 0; i < coins; i++) this.dropPickup("gold", e.x, e.y, Math.max(1, Math.round(gold / coins)));
    if (Math.random() < (e.elite ? 0.5 : e.boss ? 1 : 0.035)) this.dropPickup("heal", e.x, e.y, e.boss ? 30 : 12);
    const shardChance = e.boss ? 1 : e.elite ? 1 : 0.03;
    if (Math.random() < shardChance) {
      const n = e.boss ? 6 + run.difficulty * 3 : e.elite ? 2 + run.difficulty : 1;
      for (let i = 0; i < n; i++) this.dropPickup("shard", e.x, e.y, 1);
    }
    // rơi trang bị
    // Elite thật luôn rơi đồ; quái thường mang affix chỉ thỉnh thoảng rơi.
    const lootChance = e.def.tier === "elite" ? 1 : e.elite ? 0.35 : 0.014 + (m?.midas ? 0.02 : 0);
    const lootRolls = e.boss ? (e.key === "nyx" ? 4 : 2) : Math.random() < lootChance ? 1 : 0;
    const luckBase = this.difficulty.loot + (e.key === "nyx" ? 3 : e.boss ? 2 : e.elite ? 1 : 0);
    for (let i = 0; i < lootRolls; i++) {
      const item = rollLoot(run.rng, { ilvl: lootIlvl(run.wave, run.difficulty) + (e.boss ? 1 : 0), luck: luckBase, minRarity: e.key === "nyx" && i === 0 ? "rare" : undefined });
      this.dropPickup("loot", e.x, e.y, 0, item);
    }
  }

  private onBossDeath(e: Enemy) {
    // dọn sạch đạn và quái con để khoảnh khắc hạ boss thật gọn
    this.projectiles = this.projectiles.filter((pr) => pr.owner === "player");
    this.zones = this.zones.filter((z) => z.owner === "player");
    this.markers.length = 0;
    for (const o of this.enemies) if (o !== e && !o.dead) this.killEnemy(o);
    this.slowmo = 1.4;
    this.slowFactor = 0.22;
    this.fx.flash("#ffffff", 0.75);
    this.focusCamera(e.x, e.y, 1.6);
    this.cam.punch = 0.14;
    for (let i = 0; i < 5; i++) {
      this.fx.ring(e.x, e.y, 30, 260 + i * 110, 0.6 + i * 0.16, i % 2 ? "#ffd1f2" : "#fff1a8", 8);
    }
  }

  explosionFx(x: number, y: number, r: number, color: string) {
    this.fx.ring(x, y, r * 0.2, r, 0.35, color, 8, true);
    this.fx.burst(x, y, 10, 18, { kind: "ember", color: [color, "#ffffff", "#ffd75e"], speed: [120, 420], up: [60, 320], life: [0.3, 0.7], size: [4, 9], add: true });
    this.fx.burst(x, y, 6, 8, { kind: "smoke", color: "#5a4658", speed: [40, 160], up: [40, 120], life: [0.5, 0.9], size: [10, 18], g: -30, grow: 16 });
    this.fx.shake(0.35);
    this.sfx("explode");
  }

  /** Sát thương lên người chơi. Trả về true nếu thực sự trúng. */
  damagePlayer(amount: number, sx: number, sy: number, opts: { knock?: number; pierceIframe?: boolean; slow?: number } = {}) {
    const p = this.player;
    if (p.dead || p.victory || this.phase === "cleared" || this.phase === "upgrade" || this.phase === "victory") return false;
    if (p.invuln > 0 && !opts.pierceIframe) return false;
    const st = p.stats;
    if (Math.random() < st.dodge) {
      this.fx.text(p.x, p.y, 96, "Né!", "#9fe3f0", 18);
      p.invuln = Math.max(p.invuln, 0.25);
      return false;
    }
    let dmg = amount * armorFactor(st.def) * (1 - st.dmgReduce);
    if (p.armored) dmg *= 0.7;
    if (p.whirlT > 0) dmg *= 0.6;
    dmg = Math.max(1, dmg);
    if (p.shield > 0) {
      const ab = Math.min(p.shield, dmg);
      p.shield -= ab;
      dmg -= ab;
      this.fx.ring(p.x, p.y, 20, 60, 0.25, "#ffe9a8", 4, false, true, 30);
      if (dmg <= 0.5) {
        this.sfx("block");
        this.fx.text(p.x, p.y, 96, "Chặn!", "#ffe9a8", 17);
        p.invuln = Math.max(p.invuln, 0.3);
        return true;
      }
    }
    p.hp -= dmg;
    p.hitFlash = 1;
    p.invuln = 0.55;
    if (opts.slow) {
      p.slowT = 1.6;
      p.slowAmt = opts.slow;
    }
    if (this.run) {
      this.run.damageTaken += dmg;
      this.run.hitsTaken += 1;
    }
    this.fx.text(p.x, p.y, 96, `-${Math.round(dmg)}`, "#ff6b6b", 20, true);
    this.fx.burst(p.x, p.y, 40, 8, { kind: "dot", color: ["#ff6b6b", "#ffd1d1"], speed: [80, 260], up: [60, 240], life: [0.25, 0.5] });
    this.fx.shake(0.42);
    this.hurtVignette = 1;
    this.hitstop = Math.max(this.hitstop, 0.05);
    this.sfx("hurt");
    const ka = Math.atan2(p.y - sy, p.x - sx);
    const knock = opts.knock ?? 160;
    if (!p.armored && p.dashT <= 0) {
      p.vx += Math.cos(ka) * knock;
      p.vy += Math.sin(ka) * knock;
      if (p.action && !p.action.armor) {
        p.action.onEnd?.();
        p.action = null;
        p.z = 0;
        p.channel = 0;
      }
      p.hitT = 0.25;
    }
    if (p.hp <= 0) this.onPlayerDown();
    return true;
  }

  private onPlayerDown() {
    const p = this.player;
    const run = this.run;
    if (run && run.mods.phoenix && !run.phoenixUsed) {
      run.phoenixUsed = true;
      p.hp = p.stats.maxHp * 0.5;
      p.invuln = 2;
      this.fx.flash("#ffb26b", 0.7);
      this.explosionFx(p.x, p.y, 260, "#ff8a4a");
      this.strike(this.enemiesInCircle(p.x, p.y, 260), 6, { element: "fire", source: "proc", burn: true, knock: 380, noProc: true });
      this.fx.text(p.x, p.y, 110, "Phượng Hoàng!", "#ffb26b", 26, true);
      this.projectiles = this.projectiles.filter((pr) => pr.owner === "player");
      this.sfx("ult");
      return;
    }
    p.hp = 0;
    if (!run) {
      // Ở Hub không thể chết.
      p.hp = p.stats.maxHp;
      return;
    }
    p.dead = true;
    p.deadT = 0;
    p.action = null;
    run.dead = true;
    this.phase = "dead";
    this.phaseT = 0;
    this.slowmo = 1.6;
    this.slowFactor = 0.3;
    this.fx.flash("#ff6b6b", 0.5);
    this.sfx("death");
    this.emit({ type: "music", mood: "calm" });
  }

  healPlayer(amount: number, show = true, quiet = false) {
    const p = this.player;
    if (p.dead || amount <= 0) return;
    const real = Math.min(p.stats.maxHp - p.hp, amount * p.stats.healMult);
    if (real <= 0) return;
    p.hp += real;
    if (show || real >= 3) this.fx.text(p.x, p.y, 92, `+${Math.round(real)}`, "#7ee08a", quiet ? 13 : 18);
    if (show) {
      this.fx.burst(p.x, p.y, 20, 8, { kind: "heart", color: ["#7ee08a", "#c8f7c0"], speed: [20, 90], up: [100, 220], life: [0.5, 0.9], size: [3.5, 6], g: 60 });
      this.sfx("heal");
    }
  }

  giveShield(amount: number, dur: number) {
    const p = this.player;
    p.shield = Math.max(p.shield, amount);
    p.shieldT = dur;
    this.fx.ring(p.x, p.y, 10, 70, 0.4, "#ffe9a8", 5, false, true, 30);
  }

  usePotion() {
    const run = this.run;
    const p = this.player;
    if (!run || p.dead || p.potionCd > 0) return;
    if (run.potions <= 0) {
      this.toastOnce("potion", "Hết bình máu");
      return;
    }
    if (p.hp >= p.stats.maxHp) {
      this.toastOnce("potionfull", "Máu đang đầy");
      return;
    }
    run.potions -= 1;
    p.potionCd = 1;
    const amt = p.stats.maxHp * (0.4 + (run.mods.potionBonus ? 0.15 : 0));
    this.healPlayer(amt * 0.5, true);
    p.regen += amt * 0.5 * p.stats.healMult;
    this.sfx("potion");
  }

  /* ============================ lướt & bóng mờ =========================== */

  onPlayerDash(angle: number) {
    const p = this.player;
    const m = this.run?.mods;
    this.sfx("dash");
    this.fx.dust(p.x, p.y, 6);
    this.fx.ring(p.x, p.y, 12, 56, 0.25, "#ffffff", 3);
    void angle;
    if (m?.dashShield) this.giveShield(m.dashShield, 3);
    if (m?.timeRift) {
      this.enemySlowT = 1.5;
      this.fx.flash("#b48cff", 0.18);
    }
  }

  spawnGhost() {
    const p = this.player;
    // Renderer dựng pose từ trạng thái hiện tại; ở đây chỉ ghi vị trí và hướng.
    this.fx.ghosts.push({ x: p.x, y: p.y, angle: p.spriteAngle, pose: null as never, t: 0, dur: 0.26, color: "#9fd0ff" });
  }

  /* ================================= đạn ================================= */

  spawnProjectile(o: Partial<Projectile> & { x: number; y: number; angle: number; speed: number }): Projectile {
    const pr: Projectile = {
      id: genId(),
      x: o.x,
      y: o.y,
      z: o.z ?? 30,
      vx: Math.cos(o.angle) * o.speed,
      vy: Math.sin(o.angle) * o.speed,
      r: o.r ?? 10,
      life: o.life ?? 1.4,
      age: 0,
      owner: o.owner ?? "player",
      dmg: o.dmg ?? 1,
      element: o.element ?? "physical",
      source: o.source ?? "basic",
      pierce: o.pierce ?? 0,
      hit: new Set(),
      kind: o.kind ?? "arrow",
      homing: o.homing ?? 0,
      target: o.target ?? null,
      explodeR: o.explodeR ?? 0,
      knock: o.knock ?? 60,
      color: o.color ?? "#ffffff",
      size: o.size ?? 1,
      accel: o.accel ?? 0,
      curve: o.curve ?? 0,
    };
    this.projectiles.push(pr);
    return pr;
  }

  private updateProjectiles(dt: number, edt: number) {
    const p = this.player;
    const arr = this.projectiles;
    for (let i = arr.length - 1; i >= 0; i--) {
      const pr = arr[i];
      const d = pr.owner === "enemy" ? edt : dt;
      pr.age += d;
      pr.life -= d;
      if (pr.accel !== 0) {
        const k = 1 + pr.accel * d;
        pr.vx *= k;
        pr.vy *= k;
      }
      if (pr.curve !== 0) {
        const c = Math.cos(pr.curve * d);
        const s = Math.sin(pr.curve * d);
        const vx = pr.vx * c - pr.vy * s;
        pr.vy = pr.vx * s + pr.vy * c;
        pr.vx = vx;
      }
      if (pr.homing > 0) {
        if (!pr.target || pr.target.dead) pr.target = this.nearestEnemy(pr.x, pr.y, 520, pr.hit);
        if (pr.target) {
          const want = Math.atan2(pr.target.y - pr.y, pr.target.x - pr.x);
          const cur = Math.atan2(pr.vy, pr.vx);
          let diff = want - cur;
          while (diff > Math.PI) diff -= TAU;
          while (diff < -Math.PI) diff += TAU;
          const turn = clamp(diff, -pr.homing * d, pr.homing * d);
          const sp = Math.hypot(pr.vx, pr.vy);
          pr.vx = Math.cos(cur + turn) * sp;
          pr.vy = Math.sin(cur + turn) * sp;
        }
      }
      pr.x += pr.vx * d;
      pr.y += pr.vy * d;
      let remove = pr.life <= 0 || !insideMap(this.map, pr.x, pr.y, -160);
      if (!remove && pr.owner === "player") {
        for (const e of this.enemies) {
          if (e.dead || e.spawnT > 0.15 || e.z > 60 || pr.hit.has(e.id)) continue;
          if (dist(pr.x, pr.y, e.x, e.y) > pr.r + e.radius) continue;
          pr.hit.add(e.id);
          if (pr.explodeR > 0) {
            this.projectileExplode(pr);
            remove = true;
          } else {
            this.damageEnemy(e, pr.dmg, { element: pr.element, source: pr.source, knock: pr.knock, knockAngle: Math.atan2(pr.vy, pr.vx) });
            if (pr.pierce > 0) pr.pierce -= 1;
            else remove = true;
          }
          if (remove) break;
        }
        if (remove && pr.life <= 0 && pr.explodeR > 0) this.projectileExplode(pr);
      } else if (!remove && pr.owner === "enemy") {
        // vật cản che được đạn quái: tạo chỗ nấp chiến thuật
        for (const o of this.map.obstacles) {
          if (o.r > 20 && dist(pr.x, pr.y, o.x, o.y) < o.r) {
            remove = true;
            this.fx.burst(pr.x, pr.y, pr.z, 4, { color: pr.color, speed: [40, 140], life: [0.2, 0.4] });
            break;
          }
        }
        if (!remove && !p.dead && p.z < 30 && dist(pr.x, pr.y, p.x, p.y) < pr.r + PLAYER_RADIUS - 2) {
          if (p.invuln <= 0) {
            this.damagePlayer(pr.dmg, pr.x - pr.vx, pr.y - pr.vy, { knock: 110, slow: pr.kind === "spore" ? 0.25 : 0 });
            remove = true;
            this.fx.burst(pr.x, pr.y, pr.z, 6, { color: pr.color, speed: [60, 200], life: [0.2, 0.45] });
          }
        }
      }
      if (remove) {
        arr[i] = arr[arr.length - 1];
        arr.pop();
      }
    }
  }

  private projectileExplode(pr: Projectile) {
    const r = pr.explodeR * this.player.stats.area;
    this.fx.ring(pr.x, pr.y, 10, r, 0.3, pr.color, 7, true);
    this.fx.burst(pr.x, pr.y, pr.z, 14, { kind: "star", color: [pr.color, "#ffffff"], speed: [80, 320], up: [20, 200], life: [0.25, 0.55], size: [5, 10], add: true });
    this.strike(this.enemiesInCircle(pr.x, pr.y, r), pr.dmg, { element: pr.element, source: pr.source, knock: 120, knockAngle: undefined });
    this.sfx("explode", 0.45);
    this.fx.shake(0.14);
  }

  /* ================================ vùng ================================= */

  addZone(o: Partial<Zone> & { x: number; y: number }): Zone {
    const z: Zone = {
      id: genId(),
      x: o.x,
      y: o.y,
      shape: o.shape ?? "circle",
      r: o.r ?? 80,
      angle: o.angle ?? 0,
      len: o.len ?? 0,
      width: o.width ?? 0,
      delay: o.delay ?? 0,
      t: 0,
      linger: o.linger ?? 0,
      tick: o.tick ?? 0.5,
      tickT: 0,
      owner: o.owner ?? "enemy",
      dmg: o.dmg ?? 0,
      tickDmg: o.tickDmg ?? o.dmg ?? 0,
      element: o.element ?? "physical",
      source: o.source ?? "skill",
      style: o.style ?? "warn",
      slow: o.slow ?? 0,
      pull: o.pull ?? 0,
      stun: o.stun ?? 0,
      knock: o.knock ?? 0,
      triggered: false,
      onTrigger: o.onTrigger ?? null,
      onEnd: o.onEnd ?? null,
      follow: o.follow ?? null,
      color: o.color ?? "",
      burn: o.burn ?? false,
      freeze: o.freeze ?? 0,
    };
    this.zones.push(z);
    if (z.delay <= 0) this.triggerZone(z);
    return z;
  }

  private inZone(z: Zone, x: number, y: number, r: number) {
    if (z.shape === "circle") return dist(z.x, z.y, x, y) <= z.r + r * 0.6;
    const bx = z.x + Math.cos(z.angle) * z.len;
    const by = z.y + Math.sin(z.angle) * z.len;
    return distToSegment(x, y, z.x, z.y, bx, by) <= z.width / 2 + r * 0.6;
  }

  private zoneHit(z: Zone, dmg: number) {
    if (dmg <= 0 && !z.slow && !z.pull && !z.stun && !z.freeze) return;
    if (z.owner === "player") {
      for (const e of this.enemies) {
        if (e.dead || e.spawnT > 0 || e.z > 60) continue;
        if (!this.inZone(z, e.x, e.y, e.radius)) continue;
        if (dmg > 0) {
          this.damageEnemy(e, dmg, {
            element: z.element, source: z.source, knock: z.knock, knockAngle: Math.atan2(e.y - z.y, e.x - z.x),
            stun: z.stun, burn: z.burn, freeze: z.freeze, slow: z.slow, noProc: z.source === "proc",
          });
        } else if (z.slow) {
          e.status.slow = Math.max(e.status.slow, 0.7);
          e.status.slowAmt = Math.max(e.status.slowAmt, z.slow);
        }
      }
    } else {
      const p = this.player;
      if (dmg > 0 && p.z < 40 && this.inZone(z, p.x, p.y, PLAYER_RADIUS)) {
        this.damagePlayer(dmg, z.x, z.y, { knock: z.knock || 150, slow: z.slow });
      }
    }
  }

  private triggerZone(z: Zone) {
    z.triggered = true;
    z.t = 0;
    z.tickT = z.tick;
    this.zoneHit(z, z.dmg);
    z.onTrigger?.(z);
  }

  private removeZone(z: Zone) {
    const i = this.zones.indexOf(z);
    if (i >= 0) this.zones.splice(i, 1);
  }

  private updateZones(dt: number, edt: number) {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      // Đòn của một vùng có thể hạ boss; lúc đó danh sách vùng bị lọc lại ngay giữa
      // vòng lặp nên chỉ số có thể vượt quá mảng mới. Vì vậy luôn gỡ theo đối tượng.
      const z = this.zones[i];
      if (!z) continue;
      const d = z.owner === "enemy" ? edt : dt;
      if (z.follow && !z.triggered) {
        if (z.follow.dead) {
          this.removeZone(z);
          continue;
        }
        z.x = z.follow.x;
        z.y = z.follow.y;
      }
      z.t += d;
      if (!z.triggered) {
        if (z.t >= z.delay) this.triggerZone(z);
        continue;
      }
      if (z.pull > 0 && z.owner === "player") {
        for (const e of this.enemies) {
          if (e.dead || e.boss || e.spawnT > 0) continue;
          const dd = dist(z.x, z.y, e.x, e.y);
          if (dd < z.r * 1.25 && dd > 12) {
            const k = (z.pull * d * (1 - e.def.knockResist * 0.7)) / dd;
            e.x += (z.x - e.x) * k;
            e.y += (z.y - e.y) * k;
          }
        }
      }
      if (z.linger > 0) {
        z.tickT -= d;
        if (z.tickT <= 0) {
          z.tickT += z.tick;
          this.zoneHit(z, z.tickDmg);
        }
      }
      if (z.t >= z.linger) {
        z.onEnd?.(z);
        this.removeZone(z);
      }
    }
  }

  /* ================================ loot ================================= */

  dropPickup(kind: PickupKind, x: number, y: number, value: number, item: Pickup["item"] = null) {
    const a = rnd(0, TAU);
    const s = rnd(60, 230);
    this.pickups.push({ kind, x, y, z: 14, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rnd(240, 420), value, item, t: 0, magnet: false, seed: Math.random() * 10 });
  }

  private shardBurst = 0;
  private shardBurstT = 0;

  private updatePickups(dt: number) {
    const p = this.player;
    const run = this.run;
    if (this.shardBurst > 0) {
      this.shardBurstT -= dt;
      if (this.shardBurstT <= 0) {
        this.fx.text(p.x, p.y, 96, `+${this.shardBurst} Mảnh Rift`, "#c9a0ff", 15);
        this.shardBurst = 0;
      }
    }
    const vacuum = this.phase === "cleared" || this.phase === "victory";
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      k.t += dt;
      if (!k.magnet) {
        k.vz -= 980 * dt;
        k.x += k.vx * dt;
        k.y += k.vy * dt;
        k.z += k.vz * dt;
        if (k.z <= 0) {
          k.z = 0;
          k.vz = k.vz < -90 ? -k.vz * 0.42 : 0;
          k.vx *= 0.55;
          k.vy *= 0.55;
        }
        const pos = { x: k.x, y: k.y };
        clampToMap(this.map, pos, 70);
        k.x = pos.x;
        k.y = pos.y;
        const d = dist(p.x, p.y, k.x, k.y);
        if (k.t > 0.35 && !p.dead && (d < p.stats.pickup || vacuum)) k.magnet = true;
      } else {
        const dx = p.x - k.x;
        const dy = p.y - k.y;
        const d = Math.hypot(dx, dy) || 1;
        const sp = 520 + k.t * 900;
        k.x += (dx / d) * sp * dt;
        k.y += (dy / d) * sp * dt;
        k.z = damp(k.z, 26, 10, dt);
        if (d < 26) {
          this.collect(k);
          this.pickups.splice(i, 1);
          continue;
        }
      }
      if (!run && k.t > 20) this.pickups.splice(i, 1);
    }
  }

  private collect(k: Pickup) {
    const run = this.run;
    const p = this.player;
    if (k.kind === "gold") {
      if (run) run.gold += k.value;
      this.sfx("coin", 0.5);
      this.fx.burst(p.x, p.y, 34, 2, { kind: "star", color: "#ffd75e", speed: [10, 60], up: [40, 120], life: [0.2, 0.4], size: [4, 7], g: 0, add: true });
    } else if (k.kind === "heal") {
      this.healPlayer(p.stats.maxHp * (k.value / 100));
    } else if (k.kind === "shard") {
      if (run) run.shards += k.value;
      this.sfx("pickup", 0.6);
      // gom các mảnh nhặt liền nhau thành một dòng chữ
      this.shardBurst += k.value;
      this.shardBurstT = 0.22;
    } else if (k.kind === "loot" && k.item) {
      if (run) run.loot.push(k.item);
      this.sfx("loot");
      this.fx.ring(p.x, p.y, 10, 90, 0.4, "#ffffff", 5);
      this.emit({ type: "toast", text: `Nhặt được trang bị!` });
    }
  }

  /* ============================== spawn quái ============================= */

  /** Tìm điểm spawn hợp lệ, cách người chơi một khoảng tối thiểu. */
  findSpawnPoint(minDist: number, maxDist: number, cx = this.player.x, cy = this.player.y) {
    for (let i = 0; i < 40; i++) {
      const a = rnd(0, TAU);
      const d = rnd(minDist, maxDist);
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      if (!pointBlocked(this.map, x, y, 40)) return { x, y };
    }
    for (let i = 0; i < 40; i++) {
      const a = rnd(0, TAU);
      const d = rnd(200, this.map.ax * 0.8);
      const x = Math.cos(a) * d;
      const y = Math.sin(a) * d;
      if (!pointBlocked(this.map, x, y, 40) && dist(x, y, this.player.x, this.player.y) > 220) return { x, y };
    }
    return { x: 0, y: 0 };
  }

  queueSpawn(key: MonsterKey, x: number, y: number, affix: EliteAffix | null = null, summoned = false, delay = 0.9) {
    const def = MONSTERS[key];
    this.markers.push({ x, y, t: 0, dur: delay, key, affix, summoned, big: def.tier !== "normal" });
  }

  private updateMarkers(dt: number) {
    for (let i = this.markers.length - 1; i >= 0; i--) {
      const mk = this.markers[i];
      mk.t += dt;
      if (mk.t >= mk.dur) {
        this.markers.splice(i, 1);
        this.spawnEnemy(mk.key, mk.x, mk.y, mk.affix, mk.summoned);
      }
    }
  }

  spawnEnemy(key: MonsterKey, x: number, y: number, affix: EliteAffix | null = null, summoned = false): Enemy {
    const wave = this.run?.wave ?? 1;
    const diff = this.difficulty;
    const dmgScale = MONSTERS[key].tier === "boss" ? waveDmgScale(wave) : mobDmgScale(wave);
    const e = createEnemy(key, x, y, waveHpScale(wave) * diff.hp, dmgScale * diff.dmg, affix);
    e.summoned = summoned;
    this.enemies.push(e);
    this.fx.ring(x, y, 10, e.radius * 2.6, 0.35, "#c9a0ff", 5);
    this.fx.burst(x, y, 10, e.boss ? 30 : 8, { kind: "star", color: ["#c9a0ff", "#ffffff", "#7ee0ff"], speed: [60, 260], up: [80, 300], life: [0.3, 0.7], size: [4, 8], add: true });
    if (!e.boss) this.sfx("spawn", 0.35);
    if (e.boss) {
      this.boss = e;
      this.bossIntroT = 2.6;
      this.focusCamera(e.x, e.y, 2.3);
      this.banner = { title: e.def.name, sub: e.def.title ?? "", kind: "boss", t: 0, dur: 2.9 };
      this.sfx("bossRoar");
      this.fx.shake(0.6);
      this.player.invuln = Math.max(this.player.invuln, 2.6);
    }
    return e;
  }

  /**
   * Quãng đường còn trống phía trước (theo hướng `ang`) trước khi chạm thân con quái
   * gần nhất. Bước lao của đòn đánh thường dừng ở đây thay vì xuyên qua mục tiêu.
   */
  lungeRoom(x: number, y: number, ang: number, max: number) {
    const cx = Math.cos(ang);
    const cy = Math.sin(ang);
    let room = max;
    for (const e of this.enemies) {
      if (e.dead || e.spawnT > 0 || e.z > 60) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const along = dx * cx + dy * cy;
      if (along <= 0) continue;
      const reach = PLAYER_RADIUS + e.radius + BODY_GAP;
      const side = Math.abs(dy * cx - dx * cy);
      if (side >= reach) continue;
      room = Math.min(room, along - Math.sqrt(reach * reach - side * side));
    }
    return Math.max(0, room);
  }

  /**
   * Thân quái lớn (boss, hình nộm, quái đỡ đòn, Elite) là vật cản với người chơi:
   * đi bộ hay lao vào đều bị chặn ở mép thân. Lướt vẫn xuyên qua được để né đòn,
   * nếu dừng bên trong thì bị đẩy dần ra ngoài.
   */
  blockPlayer(dt: number) {
    const p = this.player;
    if (p.dead || p.dashT > 0 || p.z > 30) return false;
    let hit = false;
    for (const e of this.enemies) {
      if (e.dead || e.spawnT > 0 || e.z > 60 || !isSolid(e)) continue;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const min = PLAYER_RADIUS + e.radius * SOLID_BODY;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2);
      // tâm trùng nhau (boss đáp ngay lên đầu): đẩy ngược hướng đang nhìn
      const nx = d > 0.001 ? dx / d : -Math.cos(p.facing);
      const ny = d > 0.001 ? dy / d : -Math.sin(p.facing);
      const push = Math.min(min - d, BODY_PUSH_SPEED * dt);
      p.x += nx * push;
      p.y += ny * push;
      // bỏ phần vận tốc đang húc vào thân quái, giữ phần trượt dọc mép
      const into = p.vx * nx + p.vy * ny;
      if (into < 0) {
        p.vx -= nx * into;
        p.vy -= ny * into;
      }
      hit = true;
    }
    return hit;
  }

  private separateEnemies() {
    const es = this.enemies;
    for (let i = 0; i < es.length; i++) {
      const a = es[i];
      if (a.dead || a.z > 30) continue;
      for (let j = i + 1; j < es.length; j++) {
        const b = es[j];
        if (b.dead || b.z > 30) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = (a.radius + b.radius) * 0.85;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) * 0.5;
        const nx = dx / d;
        const ny = dy / d;
        const wa = a.boss || a.key === "dummy" ? 0 : b.boss ? 1 : 0.5;
        const wb = b.boss || b.key === "dummy" ? 0 : a.boss ? 1 : 0.5;
        a.x -= nx * push * wa * 2;
        a.y -= ny * push * wa * 2;
        b.x += nx * push * wb * 2;
        b.y += ny * push * wb * 2;
      }
      if (a.key !== "dummy") {
        clampToMap(this.map, a, a.radius + 10);
        if (!a.boss && a.key !== "wisp" && a.key !== "fairy") resolveObstacles(this.map, a, a.radius * 0.8);
      }
    }
  }

  /* ============================ nội tại theo build ======================== */

  private updatePassives(dt: number) {
    const m = this.run?.mods;
    const p = this.player;
    if (!m || p.dead || this.phase !== "fight") {
      this.fairy.x = damp(this.fairy.x, p.x - 34, 4, dt);
      this.fairy.y = damp(this.fairy.y, p.y - 20, 4, dt);
      return;
    }
    const area = p.stats.area;
    if (m.thornAura) {
      this.thornT -= dt;
      if (this.thornT <= 0) {
        this.thornT = 0.5;
        const r = 105 * area;
        const n = this.strike(this.enemiesInCircle(p.x, p.y, r), 0.42 * m.thornAura, { element: "poison", source: "summon", knock: 30, noCrit: true });
        if (n > 0) this.fx.ring(p.x, p.y, r * 0.6, r, 0.3, "#7cc576", 4);
      }
    }
    if (m.spiritBlades) {
      this.bladeAngle += dt * 3.4;
      const n = m.spiritBlades;
      const R = 92 * area;
      for (let i = 0; i < n; i++) {
        const a = this.bladeAngle + (i / n) * TAU;
        const bx = p.x + Math.cos(a) * R;
        const by = p.y + Math.sin(a) * R;
        for (const e of this.enemies) {
          if (e.dead || e.spawnT > 0 || e.auraCd > 0) continue;
          if (dist(bx, by, e.x, e.y) < e.radius + 20) {
            e.auraCd = 0.45;
            this.damageEnemy(e, 0.6, { source: "summon", knock: 70, knockAngle: a + Math.PI / 2 });
          }
        }
      }
    }
    if (m.stormCaller) {
      this.stormT -= dt;
      if (this.stormT <= 0) {
        const targets = this.enemies.filter((e) => !e.dead && e.spawnT <= 0 && dist(e.x, e.y, p.x, p.y) < 640);
        if (targets.length) {
          this.stormT = 3;
          const e = rndPick(targets);
          this.fx.bolt(e.x + rnd(-40, 40), e.y, 520, e.x, e.y, 0, "#ffe86b", 5);
          this.fx.ring(e.x, e.y, 10, 90, 0.3, "#ffe86b", 6, true);
          this.fx.flash("#fff9c4", 0.12);
          this.sfx("zap");
          this.damageEnemy(e, 2.5, { element: "lightning", source: "proc", noProc: true, knock: 60 });
          this.chainLightning(e, 0.8);
        } else {
          this.stormT = 0.4;
        }
      }
    }
    if (m.fairy) {
      const f = this.fairy;
      f.t += dt;
      const tx = p.x + Math.cos(f.t * 1.6) * 46;
      const ty = p.y - 16 + Math.sin(f.t * 2.1) * 22;
      f.x = damp(f.x, tx, 5, dt);
      f.y = damp(f.y, ty, 5, dt);
      this.fairyT -= dt;
      p.hp = Math.min(p.stats.maxHp, p.hp + dt * p.stats.healMult);
      if (this.fairyT <= 0) {
        const t = this.nearestEnemy(f.x, f.y, 480);
        if (t) {
          this.fairyT = 0.7;
          this.spawnProjectile({ x: f.x, y: f.y, z: 60, angle: Math.atan2(t.y - f.y, t.x - f.x), speed: 560, dmg: 0.55, kind: "fairybolt", source: "summon", homing: 6, target: t, r: 9, color: "#ffb8e0", life: 1.4, knock: 20 });
        } else {
          this.fairyT = 0.3;
        }
      }
    }
  }

  /* ================================ wave ================================ */

  startWave(n: number) {
    const run = this.run;
    if (!run) return;
    const wave = WAVES[n - 1];
    run.wave = n;
    this.wave = wave;
    this.waveT = 0;
    this.groupIdx = 0;
    this.hazardT = 2.5;
    this.phase = "intro";
    this.phaseT = 0;
    const bossWave = !!wave.boss;
    this.banner = { title: bossWave ? `WAVE ${n} · ${wave.kind === "final" ? "BOSS CUỐI" : "BOSS"}` : `WAVE ${n}`, sub: wave.title, kind: "wave", t: 0, dur: 2.4 };
    this.sfx("waveStart");
    this.emit({ type: "music", mood: wave.kind === "final" ? "final" : bossWave ? "boss" : "battle" });
    if (n === 1 || bossWave || wave.hazard || [2, 3, 4, 6, 8, 12].includes(n)) this.emit({ type: "toast", text: wave.hint });
  }

  private spawnGroup(wave: WaveDef, idx: number) {
    const g = wave.groups[idx];
    for (const s of g.spawns) {
      const def = MONSTERS[s.key];
      for (let i = 0; i < s.count; i++) {
        let pos: { x: number; y: number };
        if (def.tier === "boss") pos = { x: 0, y: -260 };
        else pos = this.findSpawnPoint(s.key === "gold_slime" ? 260 : 330, 620);
        this.queueSpawn(s.key, pos.x, pos.y, s.affix ?? null, false, def.tier === "boss" ? 1.4 : 0.9 + i * 0.07);
      }
    }
  }

  private updateWave(dt: number) {
    const run = this.run;
    const wave = this.wave;
    if (!run || !wave) return;
    const p = this.player;
    if (this.phase === "intro") {
      if (this.phaseT >= 1.5) {
        this.phase = "fight";
        this.phaseT = 0;
        this.waveT = 0;
      }
      return;
    }
    if (this.phase === "fight") {
      if (this.bossIntroT > 0) return;
      this.waveT += dt;
      // nhóm kế tiếp: tới giờ, hoặc sân đã sạch
      if (this.groupIdx < wave.groups.length) {
        const g = wave.groups[this.groupIdx];
        const cleared = this.groupIdx > 0 && this.aliveCount(false) === 0 && this.markers.length === 0;
        if (this.waveT >= g.at || cleared) {
          this.spawnGroup(wave, this.groupIdx);
          this.groupIdx += 1;
          if (cleared) this.waveT = Math.max(this.waveT, g.at);
        }
      }
      this.updateHazard(wave, dt);
      const allSpawned = this.groupIdx >= wave.groups.length && this.markers.length === 0;
      let done = false;
      if (wave.surviveFor) {
        if (this.waveT >= wave.surviveFor) {
          done = true;
          for (const e of this.enemies) if (!e.dead) this.killEnemy(e);
        }
      } else if (allSpawned && this.aliveCount(true) === 0) {
        done = true;
      }
      if (done) this.onWaveCleared(wave);
      return;
    }
    if (this.phase === "cleared") {
      const wait = wave.boss ? 3.2 : 1.9;
      if (this.phaseT >= wait && this.pickups.every((k) => k.kind !== "loot" || k.magnet === false ? this.phaseT > wait + 1.2 || k.kind !== "loot" : true)) {
        if (run.wave >= TOTAL_WAVES) {
          this.phase = "victory";
          this.phaseT = 0;
          run.victory = true;
          p.victory = true;
          p.facing = Math.PI / 2;
          p.dir = 2;
          this.sfx("victory");
          this.emit({ type: "music", mood: "calm" });
          this.banner = { title: "RIFT ĐÃ KHÉP LẠI", sub: "Khu Rừng Phép Thuật được giải thoát", kind: "clear", t: 0, dur: 4 };
        } else {
          this.phase = "upgrade";
          this.phaseT = 0;
          const choices = rollUpgradeChoices(run, run.wave, !!wave.boss);
          this.pendingChoices = choices;
          this.emit({ type: "upgrade", choices, boss: !!wave.boss });
        }
      }
      return;
    }
    if (this.phase === "victory") {
      if (Math.random() < dt * 9) {
        const x = p.x + rnd(-420, 420);
        const y = p.y + rnd(-320, 320);
        const c = rndPick(["#ffd75e", "#ff9ad5", "#7ee0ff", "#a6e06c", "#c9a0ff"]);
        this.fx.burst(x, y, rnd(120, 260), 22, { kind: "star", color: [c, "#ffffff"], speed: [60, 300], up: [-60, 200], life: [0.5, 1.1], size: [4, 9], g: 200, add: true });
      }
      if (this.phaseT >= 3.6) {
        this.phaseT = -9999;
        this.emit({ type: "victory" });
      }
      return;
    }
    if (this.phase === "dead") {
      if (this.phaseT >= 1.5 && this.slowmo <= 0) {
        this.phaseT = -9999;
        this.emit({ type: "dead" });
      }
    }
  }

  private onWaveCleared(wave: WaveDef) {
    const run = this.run as RunState;
    const p = this.player;
    this.phase = "cleared";
    this.phaseT = 0;
    run.wavesCleared = run.wave;
    this.projectiles = this.projectiles.filter((pr) => pr.owner === "player");
    this.zones = this.zones.filter((z) => z.owner === "player");
    if (!wave.boss) {
      this.slowmo = 0.5;
      this.slowFactor = 0.35;
    }
    this.banner = { title: `WAVE ${run.wave} HOÀN THÀNH`, sub: wave.boss ? "Phần thưởng Boss đang chờ!" : "Chọn một nâng cấp", kind: "clear", t: 0, dur: 2 };
    this.sfx("waveClear");
    // hồi phục giữa các wave; boss hồi nhiều hơn và nạp lại bình máu
    this.healPlayer(p.stats.maxHp * (wave.boss ? 0.35 : 0.1), true);
    if (wave.boss) {
      run.potions = Math.min(run.maxPotions, run.potions + 1);
      run.rerolls += 1;
    }
    p.ult = Math.min(100, p.ult + 8);
    this.emit({ type: "music", mood: "calm" });
  }

  /** Người chơi đã chọn xong nâng cấp → sang wave kế. */
  chooseUpgrade(u: UpgradeDef) {
    const run = this.run;
    if (!run || this.phase !== "upgrade") return;
    applyUpgrade(run, u);
    this.pendingChoices = null;
    this.refreshStats(u.id === "up_vigor" ? 25 : 0);
    this.sfx("upgrade");
    const p = this.player;
    this.fx.ring(p.x, p.y, 20, 150, 0.6, "#ffe58a", 7);
    this.fx.burst(p.x, p.y, 30, 22, { kind: "star", color: ["#ffe58a", "#ffffff"], speed: [80, 300], up: [100, 340], life: [0.4, 0.9], size: [5, 10], add: true });
    this.startWave(run.wave + 1);
  }

  rerollChoices() {
    const run = this.run;
    if (!run || this.phase !== "upgrade" || run.rerolls <= 0) return null;
    run.rerolls -= 1;
    const boss = !!this.wave?.boss;
    this.pendingChoices = rollUpgradeChoices(run, run.wave, boss);
    return this.pendingChoices;
  }

  private updateHazard(wave: WaveDef, dt: number) {
    if (!wave.hazard) return;
    const p = this.player;
    const scale = mobDmgScale(wave.n) * this.difficulty.dmg;
    this.hazardT -= dt;
    if (this.hazardT > 0) return;
    if (wave.hazard === "brambles") {
      this.hazardT = 3.4;
      for (let i = 0; i < 3; i++) {
        const a = rnd(0, TAU);
        const d = i === 0 ? rnd(0, 60) : rnd(130, 330);
        const x = p.x + Math.cos(a) * d + p.vx * 0.5;
        const y = p.y + Math.sin(a) * d + p.vy * 0.5;
        if (!insideMap(this.map, x, y, 60)) continue;
        this.addZone({
          x, y, r: 92, delay: 1.15, linger: 2.6, tick: 0.5, owner: "enemy", dmg: 13 * scale, tickDmg: 6 * scale,
          style: "bramble", element: "poison", slow: 0.3,
          onTrigger: (z) => {
            this.fx.burst(z.x, z.y, 4, 14, { kind: "leaf", color: ["#6a4c93", "#8fd65a", "#4f8f52"], speed: [60, 240], up: [120, 360], life: [0.4, 0.8], size: [4, 8] });
            this.sfx("thud", 0.5);
          },
        });
      }
      this.sfx("telegraph", 0.5);
    } else {
      this.hazardT = rnd(0.75, 1.15);
      const lead = Math.random() < 0.55;
      const x = lead ? p.x + p.vx * 0.55 + rnd(-40, 40) : p.x + rnd(-460, 460);
      const y = lead ? p.y + p.vy * 0.55 + rnd(-40, 40) : p.y + rnd(-380, 380);
      if (!insideMap(this.map, x, y, 40)) return;
      this.addZone({
        x, y, r: 88, delay: 0.95, owner: "enemy", dmg: 20 * scale, style: "lightning", element: "lightning",
        onTrigger: (z) => {
          this.fx.bolt(z.x + rnd(-60, 60), z.y, 620, z.x, z.y, 0, "#c9a0ff", 6);
          this.fx.ring(z.x, z.y, 14, z.r, 0.3, "#c9a0ff", 7, true);
          this.fx.flash("#e9d8ff", 0.1);
          this.fx.shake(0.2);
          this.sfx("zap", 0.7);
        },
      });
    }
  }

  /* ================================= hub ================================= */

  /** Thú cưng bám theo sau nhân vật một quãng, đứng lại khi đã đủ gần. */
  private updatePet(dt: number) {
    const q = this.pet;
    const active = this.save.haven.pets.active;
    const id = isPetId(active) && this.save.haven.pets.owned[active] ? active : null;
    const p = this.player;
    if (id !== q.id) {
      q.id = id;
      q.x = p.x - 46;
      q.y = p.y + 18;
      q.cheer = 1.2;
    }
    if (!id) return;
    q.evolved = !!this.save.haven.pets.owned[id]?.evolved;
    q.cheer = Math.max(0, q.cheer - dt);
    const dx = p.x - q.x;
    const dy = p.y - q.y;
    const d = Math.hypot(dx, dy);
    q.moving = d > 74;
    if (d > 520) {
      q.x = p.x - 46;
      q.y = p.y + 18;
    } else if (q.moving) {
      const sp = Math.min(d - 60, (150 + d * 1.6) * dt);
      q.x += (dx / d) * sp;
      q.y += (dy / d) * sp;
      if (Math.abs(dx) > 6) q.flip = dx < 0;
      resolveObstacles(this.map, q, 12);
    }
  }

  private updateHub(input: InputState, dt: number) {
    if (this.map.kind !== "hub") return;
    const p = this.player;
    this.updatePet(dt);
    let best: Prop | null = null;
    let bd = 1;
    for (const pr of this.map.props) {
      if (!pr.interact) continue;
      // so theo tỉ lệ tầm với: trạm to có tầm xa hơn nhưng không lấn át vật nhỏ kề bên
      const d = dist(p.x, p.y, pr.x, pr.y) / (pr.reach ?? 130);
      if (d < bd) {
        bd = d;
        best = pr;
      }
    }
    this.nearInteract = best;
    if (best && input.interact) this.emit({ type: "interact", kind: best.interact as InteractKind });
    // đo DPS trên hình nộm trong cửa sổ 4 giây
    const dm = this.dummy;
    while (dm.window.length && dm.window[0].t < this.time - 4) dm.window.shift();
    let sum = 0;
    for (const w of dm.window) sum += w.d;
    dm.dps = dm.window.length ? sum / Math.max(1, Math.min(4, this.time - dm.window[0].t + 0.5)) : 0;
    p.ult = Math.min(100, p.ult + 0.2);
  }
}
