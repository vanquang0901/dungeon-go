/**
 * Đua Thú Cưng (Group D): bốn thú đua trên đường cuộn ngang ba làn. Người chơi
 * đổi làn né chướng ngại, giữ Space để nước rút (tốn thể lực) và bấm E dùng
 * tuyệt chiêu của loài. Ba đường đua khác nhau về bố cục: rừng (khúc gỗ, bùn,
 * nhiều ô tăng tốc), hẻm pha lê (đá rơi có bóng báo trước, đoạn hẹp hai làn),
 * bãi trăng (sóng tràn theo nhịp, cua chạy ngang, đường dài phải giữ sức).
 *
 * Toạ độ đường đua tính bằng "đơn vị đường" (1 đơn vị = PX px trên sân khấu).
 */

import { clamp, clamp01, damp, lerp, TAU } from "../core/math";
import { isPetId, PET_BY_ID, PET_IDS, type PetDef, type PetId, petPower, TRACKS, type TrackDef } from "../meta/pets";
import { alpha, type Ctx, darken, drawGlow, ellipsePath, ink, lighten, OUTLINE, roundRectPath, sparkle } from "../render/draw";
import { drawPet, type PetAnim } from "../render/pets";
import {
  banner, darkPanel, drawBlob, drawRockShape, hash, hints, K, keycap, label, meter, MiniFx, paintClouds, paintGround, paintHills,
  paintMoon, paintSky, paintStars, paintSun, paintTreeline, paintVignette, paintWater,
} from "./kit";
import type { MiniEnv, MiniEvent, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H, STAGE_W } from "./types";

/* ------------------------------ thông số chơi ------------------------------ */

/** Số px sân khấu cho một đơn vị đường đua. */
const PX = 4;
const PLAYER_SX = 330;
const LANE_Y0 = 432;
const LANE_GAP = 80;
const TRACK_TOP = 384;
const TRACK_BOT = 640;
const PET_SCALE = 1.5;

const SPRINT = 1.4;
const PAD_BOOST = 1.3;
const PAD_TIME = 1.25;
const EXHAUST_TIME = 2.4;
const EXHAUST_MUL = 0.62;
const STUN_MUL = 0.45;
const SLOW_MUL = 0.6;
const ACC = 70;
const DEC = 110;
/** Đá rơi: bóng hiện khi tay đua đầu tiên tới gần chừng này, rồi rơi sau ROCK_FALL giây. */
const ROCK_TRIGGER = 150;
const ROCK_FALL = 0.9;
/** Nhịp sóng bãi trăng: lặng → vệt báo trước → sóng tràn làn ngoài cùng. */
const WAVE_PERIOD = 7;
const WAVE_WARN_AT = 3.4;
const WAVE_ON_AT = 4.7;
const HARD_CAP = 120;
const END_DUR = 2.3;
/** NPC chạy chậm hơn chỉ số thật một chút ở độ khó thấp, nhỉnh hơn ở độ khó cao. */
const NPC_MUL = [0.91, 0.99, 1.03];
const PLACE_PTS = [800, 560, 360, 160];
/** Tốc độ mốc từng đường để tính thưởng thời gian (đơn vị đường / giây). */
const PAR_SPEED = [72, 73, 76];

export type TrackKind = "forest" | "canyon" | "beach";
const KINDS: TrackKind[] = ["forest", "canyon", "beach"];

type ObKind = "log" | "mud" | "pad" | "rock" | "crystal" | "wall" | "crab" | "castle";

export interface Ob {
  kind: ObKind;
  x: number;
  /** Làn 0..2 (cua: làn giữa, vị trí thật tính theo thời gian). */
  lane: number;
  /** Chiều dài vùng (bùn, vách hẹp); 0 = chướng ngại điểm. */
  len: number;
  /** Đá rơi: idle → falling → landed. */
  state: "idle" | "falling" | "landed";
  fallT: number;
  /** Cua: pha và tốc độ đi ngang. */
  phase: number;
  speed: number;
  /** Bị Hơi Thở Rồng thổi bay. */
  gone: boolean;
  goneT: number;
  /** Vừa bị va / vừa được nhặt: để diễn hoạt. */
  hitT: number;
  seed: number;
}

export interface Row {
  i: number;
  x: number;
  obs: Ob[];
}

interface Derived {
  vmax: number;
  regen: number;
  drain: number;
  laneTime: number;
  /** Phần tốc độ giữ lại khi va. */
  keep: number;
  stunTime: number;
  cooldown: number;
  /** Chỉ số Skill đã nhân hệ số, quyết định độ mạnh tuyệt chiêu. */
  skill: number;
}

interface Brain {
  style: "bold" | "steady" | "smart";
  /** Hàng chướng ngại gần nhất đã cân nhắc né / dùng chiêu. */
  row: number;
  skillRow: number;
  sprint: boolean;
  /** Lần nước rút này có cố quá tới kiệt sức không. */
  push: boolean;
  wave: number;
}

export interface Racer {
  id: PetId;
  def: PetDef;
  isPlayer: boolean;
  evolved: boolean;
  slot: number;
  p: Derived;
  x: number;
  v: number;
  /** Làn đích (số nguyên) và vị trí làn hiện tại (số thực, đang trượt sang). */
  lane: number;
  laneY: number;
  stamina: number;
  exhausted: number;
  wantSprint: boolean;
  sprinting: boolean;
  stun: number;
  boost: number;
  slowed: boolean;
  inWall: boolean;
  /** Phong độ hôm nay của NPC (0,97..1,03); người chơi luôn là 1. */
  form: number;
  /** Hồi chiêu còn lại và thời gian tuyệt chiêu đang chạy. */
  cd: number;
  skillT: number;
  /** Số lần va còn được Mai Rùa đỡ. */
  shell: number;
  nextRow: number;
  finished: boolean;
  finishT: number;
  place: number;
  hits: number;
  slows: number;
  pads: number;
  skills: number;
  flash: number;
  animT: number;
  dustT: number;
  brain: Brain | null;
}

export interface RowInfo {
  blocked: boolean[];
  slow: boolean[];
  /** Làn có ô tăng tốc, −1 nếu không. */
  pad: number;
  eta: number;
}

function derive(def: PetDef, power: number): Derived {
  const sp = def.speed * power;
  const st = def.stamina * power;
  const hd = def.handling * power;
  const sk = def.skill * power;
  return {
    vmax: 72 + 1.8 * sp,
    regen: 4 + 3.2 * st,
    drain: Math.max(16, 28 - 1.5 * st),
    laneTime: clamp(0.42 - 0.05 * hd, 0.12, 0.4),
    keep: clamp(0.25 + 0.07 * hd, 0.3, 0.7),
    stunTime: clamp(0.75 - 0.07 * hd, 0.3, 0.7),
    cooldown: clamp(20 - 2 * sk, 7, 18),
    skill: sk,
  };
}

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** Vị trí làn (0..2, số thực) của một con cua ở thời điểm t. */
export const crabLane = (ob: Ob, t: number) => 1 + Math.sin(ob.phase + ob.speed * t);

export function waveStateAt(t: number): "calm" | "warn" | "on" {
  const ph = ((t % WAVE_PERIOD) + WAVE_PERIOD) % WAVE_PERIOD;
  return ph < WAVE_WARN_AT ? "calm" : ph < WAVE_ON_AT ? "warn" : "on";
}

/** Chọn làn nên chạy qua một hàng chướng ngại: an toàn trước, ít lầy sau, gần làn hiện tại nhất. */
export function pickLane(info: RowInfo, cur: number, wantPad: boolean) {
  const ok = [0, 1, 2].filter((l) => !info.blocked[l]);
  if (!ok.length) return cur;
  if (wantPad && info.pad >= 0 && !info.blocked[info.pad] && !info.slow[info.pad]) return info.pad;
  const clean = ok.filter((l) => !info.slow[l]);
  const pool = clean.length ? clean : ok;
  if (pool.includes(cur)) return cur;
  return pool.sort((a, b) => Math.abs(a - cur) - Math.abs(b - cur) || Math.abs(a - 1) - Math.abs(b - 1))[0];
}

const DUST: Record<TrackKind, string> = { forest: "#e6cfa0", canyon: "#d9b8b0", beach: "#f6e6b8" };

export class PetRaceGame implements MiniGame {
  done = false;
  t = 0;
  readonly tier: number;
  readonly track: TrackDef;
  readonly kind: TrackKind;
  readonly L: number;
  readonly racers: Racer[] = [];
  readonly player: Racer;
  readonly rows: Row[] = [];
  readonly obs: Ob[] = [];
  /** Hạng chung cuộc của người chơi (0 = chưa về đích). */
  place = 0;
  finalTime = 0;
  score = 0;
  timedOut = false;
  /** Bỏ cuộc giữa chừng (finishEarly): tính là về chót. */
  aborted = false;
  private zones: Ob[] = [];
  private walls: Ob[] = [];
  private rocks: Ob[] = [];
  private finishCount = 0;
  private endT = -1;
  private cam = 0;
  private camLead = 0;
  private wave: "calm" | "warn" | "on" = "calm";
  private npcMul: number;
  private fx = new MiniFx();
  private view: MiniView = { left: 0, top: 0, right: STAGE_W, bottom: STAGE_H, scale: 1 };
  private skillPop = 0;
  private deniedT = 0;

  constructor(private env: MiniEnv) {
    this.tier = clamp(Math.round(num(env.tier, 0)), 0, 2);
    this.track = TRACKS[this.tier] ?? TRACKS[0];
    this.kind = (KINDS as string[]).includes(this.track.id) ? (this.track.id as TrackKind) : KINDS[this.tier];
    this.L = this.track.length;
    this.npcMul = NPC_MUL[this.tier];
    const pid: PetId = isPetId(env.options.pet) ? env.options.pet : "honey";
    const evolved = env.options.petEvolved === true;
    const power = petPower({ lv: clamp(num(env.options.petLv, 1), 1, 10), xp: 0, bond: clamp(num(env.options.petBond, 0), 0, 100), evolved });
    const others = env.rng.shuffle(PET_IDS.filter((id) => id !== pid)).slice(0, 3);
    const mk = (id: PetId, isPlayer: boolean, slot: number, lane: number, x: number): Racer => {
      const def = PET_BY_ID[id];
      const style: Brain["style"] = def.speed >= 5 ? "bold" : def.stamina >= 4 ? "steady" : "smart";
      return {
        id, def, isPlayer, slot, evolved: isPlayer ? evolved : this.tier >= 2, p: derive(def, isPlayer ? power : 1),
        x, v: 0, lane, laneY: lane, stamina: 100, exhausted: 0, wantSprint: false, sprinting: false, stun: 0, boost: 0,
        slowed: false, inWall: false, form: isPlayer ? 1 : this.env.rng.range(0.97, 1.03), cd: 3, skillT: 0, shell: 0, nextRow: 0, finished: false, finishT: 0, place: 0,
        hits: 0, slows: 0, pads: 0, skills: 0, flash: 0, animT: slot * 0.37, dustT: 0,
        brain: isPlayer ? null : { style, row: -1, skillRow: -1, sprint: false, push: false, wave: -1 },
      };
    };
    this.player = mk(pid, true, 0, 1, 0);
    this.racers.push(this.player, mk(others[0], false, 1, 0, 0), mk(others[1], false, 2, 2, 0), mk(others[2], false, 3, 1, -34));
    this.build();
    this.cam = this.player.x;
  }

  /* ------------------------------ dựng đường đua ---------------------------- */

  private build() {
    const rng = this.env.rng;
    const kind = this.kind;
    const end = this.L - 330;
    let x = 430;
    let nextWall = kind === "canyon" ? rng.range(950, 1350) : Infinity;
    let wallEnd = -1;
    let wallLane = -1;
    const add = (row: Row, k: ObKind, lane: number, len = 0) => {
      const ob: Ob = {
        kind: k, x: row.x, lane, len, state: k === "rock" ? "idle" : "landed", fallT: 0,
        phase: rng.range(0, TAU), speed: rng.range(0.9, 1.4), gone: false, goneT: 0, hitT: 0, seed: rng.int(0, 999),
      };
      row.obs.push(ob);
      this.obs.push(ob);
      if (k === "mud") this.zones.push(ob);
      else if (k === "wall") this.walls.push(ob);
      else if (k === "rock") this.rocks.push(ob);
    };
    while (x < end) {
      const row: Row = { i: this.rows.length, x, obs: [] };
      if (x >= nextWall && x < end - 450) {
        // đoạn hẹp: vách đá lấn một làn ngoài, có biển báo trước
        wallLane = rng.chance(0.5) ? 0 : 2;
        const len = rng.range(240, 300);
        wallEnd = x + len;
        add(row, "wall", wallLane, len);
        this.rows.push(row);
        nextWall = wallEnd + rng.range(1050, 1500);
        x += rng.range(95, 120);
        continue;
      }
      const walled = x <= wallEnd + 30 ? wallLane : -1;
      const free = rng.shuffle([0, 1, 2].filter((l) => l !== walled));
      // trong đoạn hẹp chỉ được chặn thêm một làn để luôn còn lối đi
      const two = walled < 0;
      const r = rng.next();
      if (kind === "forest") {
        if (r < 0.28) add(row, "log", free[0]);
        else if (r < 0.44 && two) {
          add(row, "log", free[0]);
          add(row, "log", free[1]);
        } else if (r < 0.6) add(row, "mud", free[0], rng.range(50, 70));
        else if (r < 0.68 && two) {
          add(row, "mud", free[0], rng.range(50, 70));
          add(row, "mud", free[1], rng.range(50, 70));
        } else if (r < 0.86) add(row, "pad", free[0]);
        else {
          add(row, "log", free[0]);
          add(row, "pad", free[1]);
        }
        x += rng.range(150, 215);
      } else if (kind === "canyon") {
        if (r < 0.36) add(row, "rock", free[0]);
        else if (r < 0.5 && two) {
          add(row, "rock", free[0]);
          add(row, "rock", free[1]);
        } else if (r < 0.72) add(row, "crystal", free[0]);
        else if (r < 0.8 && two) {
          add(row, "crystal", free[0]);
          add(row, "crystal", free[1]);
        } else if (r < 0.88) add(row, "pad", free[0]);
        else if (two) {
          add(row, "rock", free[0]);
          add(row, "crystal", free[1]);
        } else add(row, "crystal", free[0]);
        x += rng.range(128, 172);
      } else {
        if (r < 0.3) add(row, "crab", 1);
        else if (r < 0.54) add(row, "castle", free[0]);
        else if (r < 0.66) {
          add(row, "castle", free[0]);
          add(row, "castle", free[1]);
        } else if (r < 0.82) add(row, "pad", free[0]);
        else if (r < 0.92) {
          add(row, "castle", free[0]);
          add(row, "pad", free[1]);
        } else {
          add(row, "crab", 1);
          add(row, "castle", free[0]);
        }
        x += rng.range(140, 195);
      }
      this.rows.push(row);
    }
  }

  /* --------------------------- tra cứu cho AI / bot -------------------------- */

  /** Làn bị vách đá lấn ở vị trí x (−1 nếu không có). */
  wallAt(x: number) {
    for (const w of this.walls) if (x >= w.x - 6 && x <= w.x + w.len) return w.lane;
    return -1;
  }

  waveState() {
    return this.kind === "beach" ? waveStateAt(this.t) : "calm";
  }

  /** Làn `lane` ở vị trí x có đang lầy không (vũng bùn, hoặc sóng đang / sắp tràn làn ngoài). */
  slowAt(x: number, lane: number) {
    for (const z of this.zones) if (!z.gone && z.lane === lane && x >= z.x - 4 && x <= z.x + z.len) return true;
    return lane === 2 && this.waveState() !== "calm";
  }

  /** Hàng chướng ngại kế tiếp phía trước tay đua. */
  rowAhead(r: Racer): Row | null {
    return this.rows[r.nextRow] ?? null;
  }

  /** Làn nào bị chặn / bị lầy khi tay đua `r` tới hàng `row` (đoán theo tốc độ hiện tại). */
  rowInfo(row: Row, r: Racer): RowInfo {
    const eta = Math.max(0, row.x - r.x) / Math.max(30, r.v);
    const info: RowInfo = { blocked: [false, false, false], slow: [false, false, false], pad: -1, eta };
    for (const ob of row.obs) {
      if (ob.gone) continue;
      if (ob.kind === "pad") info.pad = ob.lane;
      else if (ob.kind === "mud") info.slow[ob.lane] = true;
      else if (ob.kind === "crab") info.blocked[clamp(Math.round(crabLane(ob, this.t + eta)), 0, 2)] = true;
      else info.blocked[ob.lane] = true;
    }
    const w = this.wallAt(row.x);
    if (w >= 0) info.blocked[w] = true;
    if (this.kind === "beach" && waveStateAt(this.t + eta) === "on") info.slow[2] = true;
    return info;
  }

  /** Thứ hạng hiện tại 1..4 của một tay đua. */
  rankOf(r: Racer) {
    let rank = 1;
    for (const o of this.racers) {
      if (o === r) continue;
      if (o.finished && (!r.finished || o.place < r.place)) rank += 1;
      else if (!o.finished && !r.finished && o.x > r.x) rank += 1;
    }
    return rank;
  }

  private sx(wx: number) {
    return PLAYER_SX + (wx - this.cam) * PX;
  }

  private onScreen(wx: number, pad = 60) {
    const s = this.sx(wx);
    return s > this.view.left - pad && s < this.view.right + pad;
  }

  /* --------------------------------- logic -------------------------------- */

  update(dt: number, inp: MiniInput) {
    this.fx.update(dt);
    this.skillPop = Math.max(0, this.skillPop - dt);
    this.deniedT = Math.max(0, this.deniedT - dt);
    if (this.done) return;
    const p = this.player;
    if (this.endT >= 0) {
      this.endT += dt;
      p.wantSprint = false;
      this.stepWorld(dt);
      if (this.endT >= END_DUR) this.done = true;
      return;
    }
    this.t += dt;
    if (inp.upKeyP) this.shift(p, -1);
    if (inp.downKeyP) this.shift(p, 1);
    p.wantSprint = inp.action;
    if (inp.altP && !this.useSkill(p)) {
      this.deniedT = 0.35;
      this.env.sfx("ui", 0.3);
    }
    for (const r of this.racers) if (r.brain) this.think(r, r.brain);
    this.stepWorld(dt);
    if (p.finished) this.finish(false);
    else if (this.t >= HARD_CAP) this.finish(true);
  }

  /** Người chơi đổi làn một bậc. */
  private shift(r: Racer, d: number) {
    const to = clamp(r.lane + d, 0, 2);
    if (to === r.lane) {
      this.env.sfx("block", 0.2);
      return;
    }
    if (this.wallAt(r.x) === to) {
      this.env.sfx("block", 0.4);
      this.fx.text(this.sx(r.x), LANE_Y0 + r.laneY * LANE_GAP - 96, "Vách đá!", K.miss, 20);
      return;
    }
    r.lane = to;
    this.env.sfx("whoosh", 0.25);
  }

  /** Dùng tuyệt chiêu của loài. Trả false nếu còn hồi chiêu. */
  useSkill(r: Racer) {
    if (r.cd > 0 || r.finished || this.endT >= 0) return false;
    r.cd = r.p.cooldown;
    r.skills += 1;
    const x = this.sx(r.x);
    const y = LANE_Y0 + r.laneY * LANE_GAP;
    const vis = this.onScreen(r.x);
    switch (r.id) {
      case "honey":
        r.skillT = 2;
        break;
      case "cloud":
        r.skillT = 2.5;
        break;
      case "ember":
        r.skillT = 1.6;
        break;
      case "moss":
        r.shell = 2;
        r.skillT = 14;
        break;
      case "star":
        r.stamina = Math.min(100, r.stamina + 60);
        r.exhausted = 0;
        r.skillT = 0.7;
        break;
      default: {
        // Hơi Thở Rồng: thổi bay mọi chướng ngại trong tầm phía trước rồi lao tới
        r.skillT = 1;
        for (const ob of this.obs) {
          if (ob.gone || ob.kind === "pad" || ob.kind === "wall") continue;
          if (ob.x > r.x && ob.x < r.x + 230) {
            ob.gone = true;
            ob.goneT = 0;
          }
        }
      }
    }
    if (vis) {
      const c = r.def.color;
      this.fx.ring(x, y - 30, lighten(c, 0.4), 20, 120, 0.45, 7);
      this.fx.burst(x, y - 30, { n: 12, kind: "spark", color: [c, r.def.accent, "#ffffff"], speed: 300, gravity: 120, r: 8, life: 0.7 });
      this.fx.text(x, y - (r.isPlayer ? 150 : 112), r.def.skillName + "!", r.isPlayer ? K.goldLight : K.cream, r.isPlayer ? 26 : 18, 1);
    }
    if (r.isPlayer) {
      this.skillPop = 0.5;
      this.env.sfx(r.id === "star" ? "heal" : r.id === "moss" ? "shield" : r.id === "drake" ? "explode" : "ult", 0.7);
      this.env.note(12, 0.2, 0.12);
      if (r.id === "drake") this.fx.shake(8, 0.3);
    } else if (vis) this.env.sfx("cast", 0.25);
    return true;
  }

  /** AI của NPC: quản lý nước rút theo tính cách, né chướng ngại theo Handling, dùng tuyệt chiêu. */
  private think(r: Racer, b: Brain) {
    if (r.finished) {
      r.wantSprint = false;
      return;
    }
    const rng = this.env.rng;
    const prog = r.x / this.L;
    // nước rút
    if (r.exhausted > 0) b.sprint = false;
    else if (b.style === "bold") {
      // liều: rút gần cạn, thỉnh thoảng cố quá thành thở dốc
      if (!b.sprint && r.stamina > 45) {
        b.sprint = true;
        b.push = rng.chance(0.16 - 0.05 * this.tier);
      } else if (b.sprint && !b.push && r.stamina < 8) b.sprint = false;
    } else if (b.style === "steady") {
      if (!b.sprint && r.stamina > 72) b.sprint = true;
      else if (b.sprint && r.stamina < 34) b.sprint = false;
    } else {
      // khôn: giữ sức, dồn hết cho đoạn cuối
      const late = prog > 0.72;
      if (!b.sprint && r.stamina > (late ? 14 : 88)) b.sprint = true;
      else if (b.sprint && r.stamina < (late ? 4 : 58)) b.sprint = false;
    }
    r.wantSprint = b.sprint;
    // né chướng ngại
    const notice = clamp(0.52 + 0.09 * r.def.handling + 0.08 * this.tier, 0, 0.98);
    const row = this.rowAhead(r);
    const dist = row ? row.x - r.x : 1e9;
    if (row && row.i !== b.row && dist < 95 + 12 * r.def.handling) {
      const info = this.rowInfo(row, r);
      const safe = pickLane(info, r.lane, false);
      // đang chạy cạnh vũng bùn thì chờ qua hẳn rồi mới sang làn (trừ khi sắp đâm)
      if (safe === r.lane || dist < 40 || !this.slowAt(r.x + 6, safe)) {
        b.row = row.i;
        const isWall = row.obs.some((o) => o.kind === "wall");
        if (rng.chance(isWall ? Math.min(1, notice + 0.2) : notice)) {
          const pad = pickLane(info, r.lane, rng.chance((b.style === "smart" ? 0.6 : 0.35) + 0.15 * this.tier));
          r.lane = this.slowAt(r.x + 6, pad) ? safe : pad;
        }
      }
    }
    // sóng tràn: rời làn ngoài cùng nếu kịp để ý
    if (this.kind === "beach" && this.wave !== "calm") {
      const idx = Math.floor(this.t / WAVE_PERIOD);
      if (idx !== b.wave) {
        b.wave = idx;
        if (r.lane === 2 && rng.chance(notice)) r.lane = 1;
      }
    }
    if (this.wallAt(r.x) === r.lane) r.lane = 1;
    // tuyệt chiêu
    if (r.cd > 0 || r.x < 160) return;
    const info = row && dist < 120 ? this.rowInfo(row, r) : null;
    const danger = !!info && (info.blocked[r.lane] || info.slow[r.lane]);
    const tough = !!info && info.blocked.filter(Boolean).length >= 2;
    let use = false;
    if (r.id === "star") use = r.exhausted > 1 || (r.stamina < 26 && r.exhausted <= 0);
    else if (r.id === "ember") use = (dist > 130 && r.stamina < 55) || prog > 0.86;
    else if (row && row.i !== b.skillRow && dist < (r.id === "drake" ? 100 : 55) && (danger || tough)) {
      // chiêu thoát hiểm: mỗi hàng chỉ cân nhắc một lần
      b.skillRow = row.i;
      use = rng.chance((danger ? 0.6 : 0.4) + 0.15 * this.tier);
    }
    if (use) this.useSkill(r);
  }

  private stepWorld(dt: number) {
    // đá rơi
    for (const rock of this.rocks) {
      if (rock.gone) continue;
      if (rock.state === "idle") {
        for (const r of this.racers) {
          if (!r.finished && r.x < rock.x && rock.x - r.x < ROCK_TRIGGER) {
            rock.state = "falling";
            rock.fallT = ROCK_FALL;
            if (this.onScreen(rock.x)) this.env.sfx("telegraph", 0.45);
            break;
          }
        }
      } else if (rock.state === "falling") {
        rock.fallT -= dt;
        if (rock.fallT <= 0) {
          rock.state = "landed";
          rock.fallT = 0;
          if (this.onScreen(rock.x)) {
            const x = this.sx(rock.x);
            const y = LANE_Y0 + rock.lane * LANE_GAP;
            this.env.sfx("thud", 0.7);
            this.fx.shake(6, 0.2);
            this.fx.burst(x, y, { n: 10, kind: "smoke", color: DUST.canyon, speed: 200, angle: -Math.PI / 2, spread: 3, gravity: -60, r: 13, life: 0.6 });
            this.fx.burst(x, y - 10, { n: 6, kind: "chip", color: ["#9a8fa8", "#6a6478"], speed: 300, angle: -Math.PI / 2, spread: 2.4, gravity: 900, r: 6 });
          }
          // rơi trúng tay đua đang đứng ngay đó
          for (const r of this.racers) {
            if (Math.abs(r.x - rock.x) < 7 && Math.abs(r.laneY - rock.lane) < 0.5 && !this.immune(r)) this.bump(r, rock);
          }
        }
      }
    }
    // sóng
    if (this.kind === "beach" && this.endT < 0) {
      const w = waveStateAt(this.t);
      if (w !== this.wave) {
        this.wave = w;
        if (w === "warn") this.env.sfx("telegraph", 0.3);
        else if (w === "on") this.env.sfx("splash", 0.5);
      }
    }
    for (const ob of this.obs) {
      if (ob.hitT > 0) ob.hitT = Math.max(0, ob.hitT - dt);
      if (ob.gone && ob.goneT < 1) ob.goneT += dt;
    }
    for (const r of this.racers) this.stepRacer(r, dt);
    const p = this.player;
    this.camLead = damp(this.camLead, clamp((p.v - p.p.vmax) * 0.14, -4, 12), 3, dt);
    // qua vạch đích thì máy quay dừng lại để thấy cổng đích và khán đài
    this.cam = Math.min(p.x + this.camLead, this.L + 29);
  }

  private immune(r: Racer) {
    return r.skillT > 0 && (r.id === "honey" || r.id === "cloud");
  }

  private skillSpeed(r: Racer) {
    switch (r.id) {
      case "honey":
        return 1.08 + 0.01 * r.p.skill;
      case "cloud":
        return 1.06 + 0.01 * r.p.skill;
      case "ember":
        return 1.4 + 0.05 * r.p.skill;
      case "drake":
        return 1.3 + 0.05 * r.p.skill;
      default:
        return 1;
    }
  }

  private stepRacer(r: Racer, dt: number) {
    const p = r.p;
    // đổi làn
    const dl = r.lane - r.laneY;
    if (dl !== 0) {
      const st = dt / p.laneTime;
      r.laneY = Math.abs(dl) <= st ? r.lane : r.laneY + Math.sign(dl) * st;
    }
    r.stun = Math.max(0, r.stun - dt);
    r.boost = Math.max(0, r.boost - dt);
    r.cd = Math.max(0, r.cd - dt);
    r.flash = Math.max(0, r.flash - dt * 3.5);
    if (r.skillT > 0) {
      r.skillT -= dt;
      if (r.skillT <= 0) {
        r.skillT = 0;
        if (r.id === "moss") r.shell = 0;
      }
    }
    const immune = this.immune(r);
    const burst = r.skillT > 0 && (r.id === "ember" || r.id === "drake");
    // thể lực
    let sprint = false;
    if (r.exhausted > 0) {
      r.exhausted -= dt;
      r.stamina = Math.min(100, r.stamina + p.regen * 0.5 * dt);
    } else if (r.wantSprint && r.stamina > 0 && !r.finished) {
      sprint = true;
      // Bước Mây: lơ lửng không tốn thể lực
      if (!(r.id === "cloud" && r.skillT > 0)) r.stamina -= p.drain * dt;
      if (r.stamina <= 0) {
        r.stamina = 0;
        r.exhausted = EXHAUST_TIME;
        sprint = false;
        if (r.isPlayer) {
          this.env.sfx("fail", 0.45);
          this.fx.text(this.sx(r.x), LANE_Y0 + r.laneY * LANE_GAP - 104, "THỞ DỐC!", K.miss, 26, 1.1);
        }
      }
    } else r.stamina = Math.min(100, r.stamina + p.regen * dt);
    if (sprint && !r.sprinting && r.isPlayer) this.env.sfx("whoosh", 0.3);
    r.sprinting = sprint;
    // vùng làm chậm: bùn và sóng tràn
    let slowed = false;
    if (!immune && !r.finished) {
      for (const z of this.zones) {
        if (!z.gone && r.x >= z.x && r.x <= z.x + z.len && Math.abs(r.laneY - z.lane) < 0.5) slowed = true;
      }
      if (this.wave === "on" && r.laneY > 1.5) slowed = true;
    }
    if (slowed && !r.slowed) {
      r.slows += 1;
      if (r.isPlayer) {
        this.env.sfx("splash", 0.5);
        const x = this.sx(r.x);
        const y = LANE_Y0 + r.laneY * LANE_GAP;
        this.fx.text(x, y - 100, this.kind === "beach" ? "Sóng cản!" : "Lầy!", K.miss, 22);
        this.fx.burst(x, y, { n: 8, kind: "drop", color: this.kind === "beach" ? ["#bfe6ff", "#ffffff"] : ["#7a5234", "#a8703f"], speed: 220, angle: -Math.PI / 2, spread: 2, gravity: 800, r: 6 });
      }
    }
    r.slowed = slowed;
    // tốc độ
    let mul = 1;
    if (sprint) mul *= SPRINT;
    if (r.boost > 0) mul *= PAD_BOOST;
    if (r.skillT > 0) mul *= this.skillSpeed(r);
    if (r.exhausted > 0 && !burst) mul *= EXHAUST_MUL;
    if (r.stun > 0) mul *= STUN_MUL;
    if (slowed) mul *= SLOW_MUL;
    // cao su co giãn rất nhẹ (tối đa ±3,5%) để NPC không bỏ quá xa hay tụt quá sâu
    if (!r.isPlayer) mul *= this.npcMul * r.form * (1 + clamp((this.player.x - r.x) / 6000, -0.035, 0.035));
    let target = p.vmax * Math.min(mul, 2.2);
    if (r.finished) target = r.x > this.L + 46 + r.slot * 22 ? 0 : p.vmax * 0.55;
    r.v += clamp(target - r.v, -DEC * dt, ACC * dt);
    r.x += r.v * dt;
    r.animT += dt * (0.55 + 0.6 * clamp01(r.v / p.vmax) + (sprint || r.boost > 0 || burst ? 0.35 : 0));
    // chướng ngại theo hàng
    while (r.nextRow < this.rows.length && this.rows[r.nextRow].x <= r.x) {
      for (const ob of this.rows[r.nextRow].obs) this.cross(r, ob, immune);
      r.nextRow += 1;
    }
    // vách hẹp: bị đẩy vào làn giữa
    const wl = this.wallAt(r.x);
    if (wl >= 0 && Math.abs(r.laneY - wl) < 0.6) {
      r.lane = 1;
      if (!r.inWall) {
        r.inWall = true;
        const w = this.walls.find((o) => r.x >= o.x - 6 && r.x <= o.x + o.len);
        if (w && !immune) this.bump(r, w);
      }
    } else if (wl < 0) r.inWall = false;
    // bụi dưới chân + vệt tuyệt chiêu
    r.dustT -= dt;
    if (r.dustT <= 0 && r.v > 30 && this.onScreen(r.x, 0)) {
      r.dustT = sprint || burst ? 0.07 : 0.14;
      const x = this.sx(r.x) - 22;
      const y = LANE_Y0 + r.laneY * LANE_GAP + 2;
      if (!immune) this.fx.burst(x, y, { n: 1, kind: "smoke", color: DUST[this.kind], speed: 90, angle: Math.PI + 0.3, spread: 0.7, gravity: -40, r: sprint ? 10 : 7, life: 0.42 });
      if (r.id === "ember" && r.skillT > 0) this.fx.burst(x, y - 26, { n: 2, kind: "spark", color: ["#ff8a4a", "#ffe08a"], speed: 220, angle: Math.PI, spread: 0.9, gravity: -80, r: 9, life: 0.4 });
      else if (r.boost > 0) this.fx.burst(x, y - 20, { n: 1, kind: "spark", color: ["#9fe8ff", "#ffffff"], speed: 200, angle: Math.PI, spread: 0.6, gravity: 0, r: 7, life: 0.35 });
    }
    // đích
    if (!r.finished && r.x >= this.L) {
      r.finished = true;
      r.finishT = this.t - (r.x - this.L) / Math.max(1, r.v);
      this.finishCount += 1;
      r.place = this.finishCount;
      if (!r.isPlayer && this.onScreen(r.x)) this.env.sfx("pickup", 0.4);
    }
  }

  private cross(r: Racer, ob: Ob, immune: boolean) {
    if (ob.gone || r.finished) return;
    if (ob.kind === "mud" || ob.kind === "wall") return;
    const lane = ob.kind === "crab" ? crabLane(ob, this.t) : ob.lane;
    const on = Math.abs(r.laneY - lane) < 0.5;
    if (ob.kind === "pad") {
      if (!on) return;
      r.boost = PAD_TIME;
      r.pads += 1;
      r.stamina = Math.min(100, r.stamina + 8);
      ob.hitT = 0.5;
      if (r.isPlayer) {
        const x = this.sx(r.x);
        const y = LANE_Y0 + r.laneY * LANE_GAP;
        this.env.sfx("whoosh", 0.7);
        this.env.note(7 + Math.min(12, r.pads), 0.16, 0.12);
        this.fx.text(x, y - 100, "TĂNG TỐC!", K.great, 24);
        this.fx.ring(x, y - 6, "#9fe8ff", 20, 110, 0.35, 6);
      }
      return;
    }
    if (ob.kind === "rock" && (ob.state === "idle" || (ob.state === "falling" && ob.fallT > 0.22))) return;
    if (!on) return;
    if (immune) {
      if (r.isPlayer) {
        this.fx.text(this.sx(r.x), LANE_Y0 + r.laneY * LANE_GAP - 120, "Vượt qua!", K.good, 20);
        this.env.sfx("pop", 0.4);
      }
      return;
    }
    this.bump(r, ob);
  }

  private bump(r: Racer, ob: Ob) {
    ob.hitT = 0.5;
    const x = this.sx(r.x);
    const y = LANE_Y0 + r.laneY * LANE_GAP;
    const vis = this.onScreen(r.x);
    if (r.shell > 0) {
      // Mai Rùa đỡ cú va
      r.shell -= 1;
      if (r.shell === 0) r.skillT = 0;
      if (vis) {
        this.fx.ring(x, y - 30, "#b6f0a0", 20, 90, 0.3, 6);
        this.fx.text(x, y - 100, "Mai rùa đỡ!", K.good, r.isPlayer ? 22 : 16);
      }
      if (r.isPlayer) this.env.sfx("block", 0.7);
      // húc văng chướng ngại: bật nhẹ về phía trước
      r.boost = Math.max(r.boost, 0.7);
      return;
    }
    r.v *= r.p.keep;
    r.stun = r.p.stunTime;
    r.hits += 1;
    r.flash = 1;
    if (vis) {
      this.fx.burst(x + 14, y - 24, { n: 8, kind: ob.kind === "log" ? "chip" : "star", color: ob.kind === "log" ? ["#a8703f", "#e0b98a"] : ["#fff0a8", "#ffffff"], speed: 280, gravity: 700, r: 7 });
    }
    if (r.isPlayer) {
      this.env.sfx("hurt", 0.7);
      this.fx.shake(10, 0.28);
      this.fx.flash("#ff8a7a", 0.16);
      this.fx.text(x, y - 104, "Ối!", K.miss, 28);
    } else if (vis) this.env.sfx("thud", 0.3);
  }

  private finish(timeout: boolean) {
    if (this.endT >= 0) return;
    const p = this.player;
    this.timedOut = timeout;
    this.place = this.aborted ? 4 : this.rankOf(p);
    this.finalTime = p.finished ? p.finishT : this.t;
    this.score = this.calcScore(this.place, this.finalTime, timeout);
    this.endT = 0;
    const x = this.sx(Math.min(p.x, this.L));
    if (this.place === 1) {
      this.env.sfx("fanfare", 0.9);
      this.fx.flash("#fff3b0", 0.35);
      for (let i = 0; i < 4; i++) this.fx.burst(x + (i - 1.5) * 150, 300, { n: 16, kind: "star", color: ["#ffe58a", "#ff8fb0", "#9fe8ff", "#b6f0a0"], speed: 480, angle: -Math.PI / 2, spread: 2.2, gravity: 500, r: 10, life: 1.4 });
    } else if (this.place <= 3) {
      this.env.sfx("victory", 0.7);
      this.fx.burst(x, 320, { n: 18, kind: "star", color: ["#ffe58a", "#ffffff"], speed: 380, angle: -Math.PI / 2, spread: 2.2, gravity: 500, r: 9, life: 1.1 });
    } else this.env.sfx("fail", 0.7);
  }

  /** Thoát giữa chừng: chốt ngay, tính là về chót và không có thưởng thời gian. */
  finishEarly() {
    if (this.endT < 0) {
      this.aborted = !this.player.finished;
      this.finish(!this.player.finished);
    }
    this.done = true;
  }

  private calcScore(place: number, time: number, timeout: boolean) {
    const p = this.player;
    const par = this.L / PAR_SPEED[this.tier];
    const timeBonus = timeout ? 0 : Math.round(clamp((par - time) * 26, 0, 600));
    const clean = Math.max(0, 400 - 80 * p.hits - 30 * p.slows);
    const pads = Math.min(8, p.pads) * 30;
    return PLACE_PTS[clamp(place, 1, 4) - 1] + timeBonus + clean + pads;
  }

  outcome(): MiniOutcome {
    const p = this.player;
    // chưa về đích (thoát giữa chừng, hết giờ) thì không tính lên bục
    const ended = this.place > 0;
    const place = ended ? this.place : 4;
    const time = ended ? this.finalTime : this.t;
    const score = ended ? this.score : this.calcScore(4, time, true);
    const success = p.finished && place <= 3;
    const events: MiniEvent[] = [{ type: "race", n: 1 }];
    if (success && place === 1) events.push({ type: "race_win", n: 1 });
    return {
      score,
      success,
      stats: [
        { label: "Thứ hạng", value: `${place}/4` },
        { label: "Thời gian", value: `${time.toFixed(1)} giây` },
        { label: "Va chạm", value: String(p.hits + p.slows) },
        { label: "Ô tăng tốc", value: String(p.pads) },
        { label: "Tuyệt chiêu", value: `${p.skills} lần` },
      ],
      events,
      detail: { place, time: Math.round(time * 10) / 10, track: this.track.id },
    };
  }

  /* ---------------------------------- vẽ ---------------------------------- */

  render(ctx: Ctx, view: MiniView, time: number) {
    this.view = view;
    const fx = this.fx;
    ctx.save();
    ctx.translate(fx.ox, fx.oy);
    this.paintBackdrop(ctx, view, time);
    this.paintTrack(ctx, view, time);
    this.drawGates(ctx, view, time);
    this.drawFlat(ctx, time);
    this.drawActors(ctx, time);
    this.paintFront(ctx, view, time);
    this.drawSpeedLines(ctx, view, time);
    fx.draw(ctx);
    ctx.restore();
    this.drawHud(ctx, view, time);
    paintVignette(ctx, view, 0.26);
    fx.drawFlash(ctx, view);
  }

  private paintBackdrop(ctx: Ctx, view: MiniView, time: number) {
    const sh = this.cam * PX;
    if (this.kind === "forest") {
      paintSky(ctx, view, [[0, "#7fd0f0"], [0.6, "#c8efd8"], [1, "#f4f1c4"]], view.top, TRACK_TOP);
      paintSun(ctx, 1040, 112, 44);
      paintClouds(ctx, view, time, { y: 90, n: 6, speed: 7, alpha: 0.9, band: 100 });
      paintHills(ctx, view, { baseY: 262, amp: 46, color: "#a6d9a0", seed: 2, wave: 340, shift: sh * 0.05 });
      paintTreeline(ctx, view, { baseY: 312, color: "#62b070", light: "#84cf88", seed: 4, size: 78, shift: sh * 0.14, pines: 0.4 });
      paintHills(ctx, view, { baseY: 336, amp: 16, color: "#8ccf70", top: "#aee68a", seed: 7, wave: 380, shift: sh * 0.26 });
      paintTreeline(ctx, view, { baseY: TRACK_TOP + 6, color: "#4f9a5c", light: "#6fb86a", seed: 9, size: 62, gap: 170, shift: sh * 0.5, pines: 0.25 });
    } else if (this.kind === "canyon") {
      paintSky(ctx, view, [[0, "#35265f"], [0.55, "#a8629e"], [1, "#ffb88a"]], view.top, TRACK_TOP);
      paintStars(ctx, view, time, 26, 3, 170);
      paintSun(ctx, 990, 190, 56, "#ffe6bd", "#ff9a6a");
      paintHills(ctx, view, { baseY: 268, amp: 62, color: "#74467f", seed: 5, wave: 170, shift: sh * 0.05 });
      this.paintSpires(ctx, view, time, sh * 0.16, 322, 1);
      paintHills(ctx, view, { baseY: 344, amp: 26, color: "#8a4a5c", top: "#b56a5e", seed: 8, wave: 230, shift: sh * 0.28 });
      this.paintSpires(ctx, view, time, sh * 0.5, TRACK_TOP + 4, 0.62);
      paintHills(ctx, view, { baseY: TRACK_TOP - 2, amp: 10, color: "#6a3a4c", seed: 11, wave: 150, shift: sh * 0.62, outline: true });
    } else {
      paintSky(ctx, view, [[0, "#121840"], [0.6, "#34448a"], [1, "#8778b8"]], view.top, TRACK_TOP);
      paintStars(ctx, view, time, 60, 6, 230);
      paintMoon(ctx, 1010, 118, 46);
      paintClouds(ctx, view, time, { y: 150, n: 4, speed: 5, alpha: 0.16, band: 80, color: "#c9d4ff" });
      paintHills(ctx, view, { baseY: 268, amp: 20, color: "#27336a", seed: 3, wave: 520, shift: sh * 0.03 });
      paintWater(ctx, view, time, { y0: 276, y1: TRACK_TOP, top: "#3b5a9c", bottom: "#5f8cc0", ripples: 14, sparkles: 9, seed: 2 });
      // vệt trăng trên mặt biển
      ctx.fillStyle = "rgba(240,240,255,0.2)";
      for (let i = 0; i < 6; i++) {
        const w = 150 - i * 20 + Math.sin(time * 2 + i) * 10;
        roundRectPath(ctx, 1010 - w / 2, 284 + i * 15, w, 5, 3);
        ctx.fill();
      }
      this.paintPalms(ctx, view, time, sh * 0.45);
    }
  }

  /** Cột pha lê phát sáng của Hẻm Pha Lê. */
  private paintSpires(ctx: Ctx, view: MiniView, time: number, shift: number, baseY: number, k: number) {
    const gap = 210 * k + 60;
    const i0 = Math.floor((view.left + shift) / gap) - 1;
    const i1 = Math.ceil((view.right + shift) / gap) + 1;
    for (let i = i0; i <= i1; i++) {
      const x = i * gap - shift + (hash(i * 1.7 + k) - 0.5) * gap * 0.5;
      const h = (70 + hash(i * 3.3 + k) * 90) * k;
      const w = (22 + hash(i * 5.1) * 18) * k;
      const c = hash(i * 7.7) < 0.5 ? "#b48cff" : "#7ee0ff";
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, x, baseY - h * 0.6, h * 0.9, c, 0.16 + 0.06 * Math.sin(time * 2 + i));
      ctx.restore();
      for (const [dx, hk, wk] of [[-w * 0.9, 0.55, 0.6], [w * 0.8, 0.7, 0.7], [0, 1, 1]] as const) {
        ctx.beginPath();
        ctx.moveTo(x + dx - w * wk, baseY + 4);
        ctx.lineTo(x + dx - w * wk * 0.7, baseY - h * hk * 0.7);
        ctx.lineTo(x + dx, baseY - h * hk);
        ctx.lineTo(x + dx + w * wk * 0.7, baseY - h * hk * 0.7);
        ctx.lineTo(x + dx + w * wk, baseY + 4);
        ctx.closePath();
        ink(ctx, darken(c, 0.12 + (1 - k) * 0.3), 3 * k + 0.6);
        ctx.beginPath();
        ctx.moveTo(x + dx - w * wk * 0.45, baseY + 4);
        ctx.lineTo(x + dx - w * wk * 0.4, baseY - h * hk * 0.66);
        ctx.lineTo(x + dx, baseY - h * hk * 0.92);
        ctx.lineTo(x + dx - w * wk * 0.05, baseY + 4);
        ctx.closePath();
        ctx.fillStyle = alpha(lighten(c, 0.5), 0.55);
        ctx.fill();
      }
    }
  }

  private paintPalms(ctx: Ctx, view: MiniView, time: number, shift: number) {
    const gap = 330;
    const i0 = Math.floor((view.left + shift) / gap) - 1;
    const i1 = Math.ceil((view.right + shift) / gap) + 1;
    for (let i = i0; i <= i1; i++) {
      const x = i * gap - shift + (hash(i * 2.3) - 0.5) * 150;
      const h = 120 + hash(i * 4.1) * 60;
      const lean = (hash(i * 6.7) - 0.5) * 50;
      const sway = Math.sin(time * 1.2 + i) * 6;
      ctx.beginPath();
      ctx.moveTo(x - 9, TRACK_TOP + 4);
      ctx.quadraticCurveTo(x + lean * 0.3 - 4, TRACK_TOP - h * 0.5, x + lean - 5, TRACK_TOP - h);
      ctx.lineTo(x + lean + 5, TRACK_TOP - h);
      ctx.quadraticCurveTo(x + lean * 0.3 + 8, TRACK_TOP - h * 0.5, x + 10, TRACK_TOP + 4);
      ctx.closePath();
      ink(ctx, "#6a5a78", 3);
      for (let j = 0; j < 6; j++) {
        const a = -Math.PI * 0.95 + (j / 5) * Math.PI * 0.9;
        const tx = x + lean + Math.cos(a) * 78 + sway;
        const ty = TRACK_TOP - h + Math.sin(a) * 34 + 26;
        ctx.beginPath();
        ctx.moveTo(x + lean, TRACK_TOP - h);
        ctx.quadraticCurveTo((x + lean + tx) / 2, TRACK_TOP - h - 34, tx, ty);
        ctx.quadraticCurveTo((x + lean + tx) / 2, TRACK_TOP - h - 6, x + lean, TRACK_TOP - h);
        ctx.closePath();
        ink(ctx, j % 2 ? "#3f7f86" : "#4f9a8e", 2.6);
      }
    }
  }

  /** Bụi cỏ nhỏ cuộn theo mặt đất (khác paintTufts của kit vốn đứng yên). */
  private scrollTufts(ctx: Ctx, view: MiniView, shift: number, y0: number, y1: number, gap: number, color: string, light: string) {
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    const i0 = Math.floor((view.left + shift) / gap) - 1;
    const i1 = Math.ceil((view.right + shift) / gap) + 1;
    for (let i = i0; i <= i1; i++) {
      const x = i * gap - shift + (hash(i * 1.7 + y0) - 0.5) * gap;
      const k = hash(i * 3.3 + y0);
      const y = lerp(y0, y1, k);
      const s = 0.8 + k * 0.7;
      ctx.strokeStyle = i % 2 ? color : light;
      ctx.beginPath();
      ctx.moveTo(x - 5 * s, y);
      ctx.lineTo(x - 3 * s, y - 8 * s);
      ctx.moveTo(x, y);
      ctx.lineTo(x + s, y - 11 * s);
      ctx.moveTo(x + 5 * s, y);
      ctx.lineTo(x + 6 * s, y - 7 * s);
      ctx.stroke();
    }
  }

  private paintTrack(ctx: Ctx, view: MiniView, time: number) {
    const sh = this.cam * PX;
    const w = view.right - view.left;
    const col: Record<TrackKind, [string, string, string]> = {
      forest: ["#e2bd84", "#c99a62", "#b8834f"], canyon: ["#c79a9a", "#a06d78", "#7f505e"], beach: ["#f6e2aa", "#e4c486", "#cfa868"],
    };
    const [top, bot, deep] = col[this.kind];
    const g = ctx.createLinearGradient(0, TRACK_TOP, 0, TRACK_BOT);
    g.addColorStop(0, top);
    g.addColorStop(1, bot);
    ctx.fillStyle = g;
    ctx.fillRect(view.left, TRACK_TOP, w, TRACK_BOT - TRACK_TOP);
    // sỏi / vết nứt cuộn theo đường
    const span = w + 160;
    for (let i = 0; i < 46 + Math.round((w - STAGE_W) / 30); i++) {
      const px = view.left - 80 + ((((hash(i * 1.9) * span - sh) % span) + span) % span);
      const py = TRACK_TOP + 14 + hash(i * 4.3) * (TRACK_BOT - TRACK_TOP - 28);
      ctx.fillStyle = alpha(i % 3 ? deep : "#ffffff", i % 3 ? 0.22 : 0.2);
      ellipsePath(ctx, px, py, 6 + hash(i + 3) * 12, 2.4 + hash(i + 8) * 2.4);
      ctx.fill();
    }
    // vạch làn đứt đoạn
    ctx.lineCap = "round";
    for (let l = 1; l < 3; l++) {
      const y = LANE_Y0 + l * LANE_GAP - LANE_GAP / 2 + 6;
      const off = ((sh % 96) + 96) % 96;
      for (let x = view.left - off - 96; x < view.right + 96; x += 96) {
        roundRectPath(ctx, x, y - 3, 52, 6, 3);
        ctx.fillStyle = this.kind === "canyon" ? "rgba(255,230,240,0.5)" : "rgba(255,255,255,0.6)";
        ctx.fill();
      }
    }
    // mép trên của đường
    ctx.fillStyle = alpha(OUTLINE, 0.55);
    ctx.fillRect(view.left, TRACK_TOP - 2, w, 5);
    if (this.kind === "forest") this.scrollTufts(ctx, view, sh, TRACK_TOP - 3, TRACK_TOP + 8, 62, "#5fae5a", "#bfe89a");
    // sóng tràn làn ngoài cùng (bãi trăng)
    if (this.kind === "beach") {
      const ph = this.t % WAVE_PERIOD;
      const yEdge = LANE_Y0 + 2 * LANE_GAP - LANE_GAP / 2 + 6;
      if (this.wave === "warn") {
        // vệt báo trước: mép bọt nhấp nháy + mũi tên chỉ vùng sắp ngập
        const u = (ph - WAVE_WARN_AT) / (WAVE_ON_AT - WAVE_WARN_AT);
        const blink = 0.45 + 0.4 * Math.sin(time * 16);
        ctx.fillStyle = `rgba(190,230,255,${0.18 + 0.2 * u})`;
        ctx.fillRect(view.left, lerp(TRACK_BOT, yEdge, u * 0.5), w, TRACK_BOT - lerp(TRACK_BOT, yEdge, u * 0.5));
        ctx.strokeStyle = `rgba(255,255,255,${blink})`;
        ctx.lineWidth = 5;
        ctx.setLineDash([22, 16]);
        ctx.beginPath();
        ctx.moveTo(view.left, yEdge);
        ctx.lineTo(view.right, yEdge);
        ctx.stroke();
        ctx.setLineDash([]);
        for (let x = view.left + 120 - ((sh * 0.2) % 260); x < view.right; x += 260) {
          label(ctx, "▲ SÓNG", x, yEdge + 26, { size: 17, color: `rgba(255,255,255,${blink + 0.1})`, lw: 0 });
        }
      } else if (this.wave === "on") {
        const u = (ph - WAVE_ON_AT) / (WAVE_PERIOD - WAVE_ON_AT);
        const cover = Math.sin(clamp01(u) * Math.PI) ** 0.5;
        const y0 = lerp(TRACK_BOT, yEdge - 4, cover);
        ctx.fillStyle = "rgba(120,190,240,0.5)";
        ctx.beginPath();
        ctx.moveTo(view.left, TRACK_BOT + 4);
        for (let x = view.left; x <= view.right + 40; x += 40) ctx.lineTo(x, y0 + Math.sin(x * 0.02 + time * 4) * 6);
        ctx.lineTo(view.right + 40, TRACK_BOT + 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 6;
        ctx.beginPath();
        for (let x = view.left; x <= view.right + 40; x += 40) {
          const y = y0 + Math.sin(x * 0.02 + time * 4) * 6;
          if (x === view.left) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  }

  /** Cổng xuất phát, cổng đích với cờ và khán giả, cột mốc tiến độ. */
  private drawGates(ctx: Ctx, view: MiniView, time: number) {
    // cột mốc 25 / 50 / 75%
    for (const k of [0.25, 0.5, 0.75]) {
      const x = this.sx(this.L * k);
      if (x < view.left - 80 || x > view.right + 80) continue;
      roundRectPath(ctx, x - 4, TRACK_TOP - 58, 8, 62, 4);
      ink(ctx, "#a8703f", 3);
      roundRectPath(ctx, x - 34, TRACK_TOP - 76, 68, 30, 9);
      ink(ctx, K.cream, 3.4);
      label(ctx, `${Math.round(k * 100)}%`, x, TRACK_TOP - 60, { size: 17, color: OUTLINE, lw: 0 });
    }
    for (const [wx, text, colr] of [[0, "XUẤT PHÁT", "#62a8e8"], [this.L, "ĐÍCH", "#ff6b6b"]] as const) {
      const x = this.sx(wx);
      if (x < view.left - 560 || x > view.right + 560) continue;
      const isEnd = wx > 0;
      if (isEnd) {
        // khán đài + khán giả nhún nhảy
        roundRectPath(ctx, x - 470, TRACK_TOP - 44, 940, 46, 12);
        ink(ctx, "#b98352", 4);
        const cols = ["#8fe08a", "#ffd34d", "#8fc7ff", "#ff9db5", "#c9b8ff", "#ffb347"];
        for (let i = 0; i < 15; i++) {
          const bx = x - 430 + i * 61;
          const hop = Math.abs(Math.sin(time * (5 + (i % 3)) + i * 1.3)) * (this.endT >= 0 ? 16 : 7);
          drawBlob(ctx, bx, TRACK_TOP - 30 - hop, { r: 17, color: cols[i % cols.length], face: "happy", time: time + i, squash: 1 + Math.sin(time * 9 + i) * 0.05 });
        }
        roundRectPath(ctx, x - 474, TRACK_TOP - 30, 948, 22, 8);
        ink(ctx, "#f3dcae", 3.4);
        // vạch đích ca rô
        for (let r = 0; r < Math.ceil((TRACK_BOT - TRACK_TOP) / 20); r++) {
          for (let c = 0; c < 2; c++) {
            ctx.fillStyle = (r + c) % 2 ? "#ffffff" : "#3a2a36";
            ctx.fillRect(x - 20 + c * 20, TRACK_TOP + r * 20, 20, Math.min(20, TRACK_BOT - TRACK_TOP - r * 20));
          }
        }
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillRect(x - 6, TRACK_TOP, 12, TRACK_BOT - TRACK_TOP);
      }
      // cổng chào
      for (const s of [-1, 1]) {
        roundRectPath(ctx, x + s * 150 - 9, TRACK_TOP - 190, 18, 196, 8);
        ink(ctx, "#f3dcae", 4);
      }
      roundRectPath(ctx, x - 172, TRACK_TOP - 214, 344, 58, 18);
      ink(ctx, colr, 5);
      label(ctx, text, x, TRACK_TOP - 184, { size: 34, color: K.cream, lw: 7 });
      // dây cờ
      const fl = ["#ffd34d", "#8fe08a", "#ff9db5", "#9fe8ff"];
      for (let i = 0; i < 9; i++) {
        const fxp = x - 132 + i * 33;
        const fy = TRACK_TOP - 152 + Math.sin((i / 8) * Math.PI) * 16;
        const wv = Math.sin(time * 6 + i) * 4;
        ctx.beginPath();
        ctx.moveTo(fxp - 11, fy);
        ctx.lineTo(fxp + 11, fy);
        ctx.lineTo(fxp + wv, fy + 26);
        ctx.closePath();
        ink(ctx, fl[i % 4], 2.6);
      }
    }
  }

  /** Thứ nằm bẹp trên mặt đường: bùn, ô tăng tốc, bóng đá rơi, biển báo đoạn hẹp. */
  private drawFlat(ctx: Ctx, time: number) {
    for (const ob of this.obs) {
      if (ob.gone) continue;
      const x = this.sx(ob.x);
      if (x < this.view.left - 400 || x > this.view.right + (ob.kind === "wall" ? 900 : 200)) continue;
      const y = LANE_Y0 + ob.lane * LANE_GAP;
      if (ob.kind === "mud") {
        const w = ob.len * PX;
        ellipsePath(ctx, x + w / 2, y + 2, w / 2, 27);
        ink(ctx, "#7a5234", 4);
        ellipsePath(ctx, x + w / 2 - 8, y - 2, w / 2 - 22, 16);
        ctx.fillStyle = "#946848";
        ctx.fill();
        for (let i = 0; i < 4; i++) {
          const u = (time * 0.6 + hash(ob.seed + i)) % 1;
          ellipsePath(ctx, x + 30 + hash(ob.seed + i * 3) * (w - 60), y + (hash(ob.seed + i * 7) - 0.5) * 22, 7 * Math.sin(u * Math.PI), 5 * Math.sin(u * Math.PI));
          ink(ctx, "#a87a56", 2);
        }
      } else if (ob.kind === "pad") {
        const hot = ob.hitT > 0;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, x, y, hot ? 110 : 70, "#7ee0ff", hot ? 0.8 : 0.4 + 0.12 * Math.sin(time * 6), 0.42);
        ctx.restore();
        ellipsePath(ctx, x, y + 2, 58, 24);
        ink(ctx, hot ? "#b8f0ff" : "#62c6ec", 3.4, "#eafcff");
        for (let i = 0; i < 3; i++) {
          const k = ((time * 3 + i) % 3) / 3;
          const cx = x - 30 + i * 28;
          ctx.beginPath();
          ctx.moveTo(cx - 9, y - 14);
          ctx.lineTo(cx + 9, y + 2);
          ctx.lineTo(cx - 9, y + 18);
          ctx.strokeStyle = OUTLINE;
          ctx.lineWidth = 11;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.stroke();
          ctx.strokeStyle = k < 0.34 ? "#ffffff" : K.goldLight;
          ctx.lineWidth = 6;
          ctx.stroke();
        }
      } else if (ob.kind === "rock" && ob.state === "falling") {
        // bóng đổ lớn dần báo chỗ đá sắp rơi
        const u = 1 - ob.fallT / ROCK_FALL;
        ellipsePath(ctx, x, y + 4, 16 + u * 30, 6 + u * 12);
        ctx.fillStyle = `rgba(40,16,40,${0.25 + u * 0.35})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(255,90,90,${0.5 + 0.5 * Math.sin(time * 22)})`;
        ctx.lineWidth = 4;
        ctx.stroke();
        label(ctx, "!", x, y - 46, { size: 36, color: K.red });
      } else if (ob.kind === "wall") {
        // biển báo đoạn hẹp đặt trước vách
        const sx0 = x - 175 * PX;
        const sy = ob.lane === 0 ? TRACK_TOP + 14 : TRACK_BOT - 6;
        roundRectPath(ctx, sx0 - 5, sy - 96, 10, 98, 5);
        ink(ctx, "#a8703f", 3);
        ctx.beginPath();
        ctx.moveTo(sx0, sy - 152);
        ctx.lineTo(sx0 + 58, sy - 84);
        ctx.lineTo(sx0 - 58, sy - 84);
        ctx.closePath();
        ink(ctx, "#ffd34d", 5);
        label(ctx, ob.lane === 0 ? "▼" : "▲", sx0, sy - 104, { size: 30, color: OUTLINE, lw: 0 });
        label(ctx, "ĐƯỜNG HẸP", sx0, sy - 70, { size: 14, color: K.cream, lw: 4 });
      }
    }
  }

  /** Thú và chướng ngại đứng, vẽ theo thứ tự xa → gần. */
  private drawActors(ctx: Ctx, time: number) {
    const items: { y: number; draw: () => void }[] = [];
    for (const ob of this.obs) {
      if (ob.kind === "mud" || ob.kind === "pad") continue;
      const x = this.sx(ob.x);
      if (x < this.view.left - (ob.kind === "wall" ? ob.len * PX + 200 : 240) || x > this.view.right + 240) continue;
      if (ob.gone && ob.goneT >= 0.6) continue;
      const lane = ob.kind === "crab" ? crabLane(ob, this.t) : ob.lane;
      const y = LANE_Y0 + lane * LANE_GAP;
      items.push({ y: y + (ob.kind === "wall" ? (ob.lane === 0 ? -60 : 40) : 0), draw: () => this.drawOb(ctx, ob, x, y, time) });
    }
    for (const r of this.racers) {
      const x = this.sx(r.x);
      if (x < this.view.left - 160 || x > this.view.right + 160) continue;
      const y = LANE_Y0 + r.laneY * LANE_GAP + (r.slot - 1.5) * 5;
      items.push({ y: y + 1, draw: () => this.drawRacer(ctx, r, x, y, time) });
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
  }

  private drawOb(ctx: Ctx, ob: Ob, x0: number, y0: number, time: number) {
    let x = x0;
    let y = y0;
    ctx.save();
    if (ob.gone) {
      // bị thổi bay: xoay tít về phía trước rồi tan
      const u = ob.goneT / 0.6;
      x += u * 520;
      y -= Math.sin(u * Math.PI) * 190 + u * 60;
      ctx.globalAlpha = 1 - u;
      ctx.translate(x, y - 20);
      ctx.rotate(u * 9);
      ctx.translate(-x, -(y - 20));
    }
    const bumpK = ob.hitT > 0 ? Math.sin(ob.hitT * 40) * ob.hitT * 10 : 0;
    x += bumpK;
    switch (ob.kind) {
      case "log": {
        ellipsePath(ctx, x, y + 4, 44, 11);
        ctx.fillStyle = "rgba(40,24,46,0.2)";
        ctx.fill();
        roundRectPath(ctx, x - 38, y - 32, 76, 36, 17);
        ink(ctx, "#a8703f", 4);
        ctx.strokeStyle = "rgba(90,50,30,0.5)";
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x - 24, y - 22);
        ctx.lineTo(x + 8, y - 22);
        ctx.moveTo(x - 14, y - 10);
        ctx.lineTo(x + 16, y - 10);
        ctx.stroke();
        ellipsePath(ctx, x + 30, y - 14, 9, 17);
        ink(ctx, "#e6c392", 3.4);
        ellipsePath(ctx, x + 30, y - 14, 4.5, 9);
        ink(ctx, null, 2, "#b98352");
        ellipsePath(ctx, x - 18, y - 36, 9, 5, -0.5);
        ink(ctx, "#7fc65c", 2.4);
        break;
      }
      case "rock": {
        if (ob.state === "idle") break;
        const fall = ob.state === "falling" ? (ob.fallT / ROCK_FALL) ** 2 * 620 : 0;
        if (ob.state === "landed") {
          ellipsePath(ctx, x, y + 5, 40, 11);
          ctx.fillStyle = "rgba(40,24,46,0.24)";
          ctx.fill();
        }
        drawRockShape(ctx, x, y + 6 - fall, 33, 50, "#9a8fa8", ob.seed);
        break;
      }
      case "crystal": {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, x, y - 20, 60, "#b48cff", 0.3 + 0.1 * Math.sin(time * 3 + ob.seed));
        ctx.restore();
        ellipsePath(ctx, x, y + 4, 36, 10);
        ctx.fillStyle = "rgba(40,24,46,0.22)";
        ctx.fill();
        for (const [dx, h, w, rot] of [[-17, 30, 10, -0.3], [17, 34, 11, 0.28], [0, 52, 14, 0]] as const) {
          ctx.save();
          ctx.translate(x + dx, y + 4);
          ctx.rotate(rot);
          ctx.beginPath();
          ctx.moveTo(-w, 0);
          ctx.lineTo(-w, -h * 0.72);
          ctx.lineTo(0, -h);
          ctx.lineTo(w, -h * 0.72);
          ctx.lineTo(w, 0);
          ctx.closePath();
          ink(ctx, "#b48cff", 3.4);
          ctx.beginPath();
          ctx.moveTo(-w * 0.8, -2);
          ctx.lineTo(-w * 0.8, -h * 0.7);
          ctx.lineTo(0, -h * 0.92);
          ctx.lineTo(-w * 0.2, -2);
          ctx.closePath();
          ctx.fillStyle = "#e8d8ff";
          ctx.fill();
          ctx.restore();
        }
        sparkle(ctx, x + 12, y - 44, 5 + Math.sin(time * 5 + ob.seed) * 2.4, "#ffffff", time);
        break;
      }
      case "castle": {
        ellipsePath(ctx, x, y + 4, 42, 10);
        ctx.fillStyle = "rgba(40,24,46,0.2)";
        ctx.fill();
        for (const [dx, w, h] of [[-22, 22, 30], [22, 22, 30], [0, 30, 48]] as const) {
          roundRectPath(ctx, x + dx - w / 2, y + 4 - h, w, h, 5);
          ink(ctx, "#f0cf8a", 3.4);
          for (let i = 0; i < 3; i++) {
            roundRectPath(ctx, x + dx - w / 2 + i * (w / 3) + 1, y - h - 3, w / 3 - 2, 9, 2);
            ink(ctx, "#f0cf8a", 2.6);
          }
        }
        roundRectPath(ctx, x - 6, y - 14, 12, 18, 6);
        ctx.fillStyle = "#b98a52";
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x, y - 46);
        ctx.lineTo(x, y - 66);
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y - 66);
        ctx.lineTo(x + 16 + Math.sin(time * 6) * 2, y - 60);
        ctx.lineTo(x, y - 54);
        ctx.closePath();
        ink(ctx, "#ff6b7a", 2.4);
        break;
      }
      case "crab": {
        const wig = Math.sin(time * 14 + ob.seed);
        const dir = Math.cos(ob.phase + ob.speed * this.t) >= 0 ? 1 : -1;
        ellipsePath(ctx, x, y + 4, 34, 9);
        ctx.fillStyle = "rgba(40,24,46,0.22)";
        ctx.fill();
        ctx.strokeStyle = OUTLINE;
        ctx.lineCap = "round";
        for (const s of [-1, 1]) {
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.moveTo(x + s * (14 + i * 5), y - 10);
            ctx.lineTo(x + s * (26 + i * 6), y + 2 + (i % 2 ? wig : -wig) * 3);
            ctx.lineWidth = 6;
            ctx.strokeStyle = OUTLINE;
            ctx.stroke();
            ctx.lineWidth = 2.6;
            ctx.strokeStyle = "#ff8a6a";
            ctx.stroke();
          }
          // càng
          ctx.save();
          ctx.translate(x + s * 30, y - 30);
          ctx.rotate(s * (0.3 + wig * 0.18));
          ellipsePath(ctx, 0, 0, 11, 8);
          ink(ctx, "#ff6b5a", 3);
          ctx.beginPath();
          ctx.moveTo(s * 4, -3);
          ctx.lineTo(s * 13, -9);
          ctx.lineTo(s * 9, 0);
          ctx.closePath();
          ctx.fillStyle = OUTLINE;
          ctx.fill();
          ctx.restore();
          // mắt trên cuống
          ctx.beginPath();
          ctx.moveTo(x + s * 9, y - 30);
          ctx.lineTo(x + s * 11, y - 44);
          ctx.lineWidth = 3;
          ctx.strokeStyle = OUTLINE;
          ctx.stroke();
          ellipsePath(ctx, x + s * 11, y - 46, 5.5, 6);
          ink(ctx, "#ffffff", 2.4);
          ellipsePath(ctx, x + s * 11 + 1.5, y - 45 + dir * 1.6, 2.4, 2.8);
          ctx.fillStyle = OUTLINE;
          ctx.fill();
        }
        ellipsePath(ctx, x, y - 18, 26, 18);
        ink(ctx, "#ff6b5a", 4);
        ctx.fillStyle = "rgba(255,255,255,0.4)";
        ellipsePath(ctx, x - 9, y - 26, 8, 4, -0.4);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y - 16, 6, Math.PI * 0.15, Math.PI * 0.85);
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2.6;
        ctx.stroke();
        // mũi tên báo hướng cua đang đi
        label(ctx, dir > 0 ? "▼" : "▲", x, y - 74, { size: 18, color: K.goldLight, lw: 3.4 });
        break;
      }
      case "wall": {
        // vách đá lấn trọn một làn suốt đoạn hẹp
        const w = ob.len * PX;
        const top = ob.lane === 0 ? TRACK_TOP - 30 : y - 34;
        const bot = ob.lane === 0 ? y + 30 : TRACK_BOT + 20;
        roundRectPath(ctx, x, top, w, bot - top, 26);
        ink(ctx, "#7f505e", 5);
        ctx.save();
        roundRectPath(ctx, x, top, w, bot - top, 26);
        ctx.clip();
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.fillRect(x, top, w, 14);
        ctx.fillStyle = "rgba(30,12,30,0.25)";
        ctx.fillRect(x, bot - 20, w, 20);
        ctx.restore();
        for (let i = 0; i * 96 < w - 30; i++) {
          drawRockShape(ctx, x + 50 + i * 96, (ob.lane === 0 ? bot + 4 : bot - 22) - (i % 2) * 8, 44, 62 + hash(ob.seed + i) * 26, i % 2 ? "#9a6d78" : "#b08a94", ob.seed + i);
        }
        break;
      }
      default:
    }
    ctx.restore();
  }

  private drawRacer(ctx: Ctx, r: Racer, x: number, y: number, time: number) {
    const s = PET_SCALE;
    const tall = 46 * s * (r.evolved ? 1.2 : 1);
    let lift = 0;
    if (r.skillT > 0 && r.id === "honey") lift = Math.abs(Math.sin(r.skillT * 7.5)) * 58;
    else if (r.skillT > 0 && r.id === "cloud") lift = (26 + Math.sin(time * 6) * 4) * clamp01(Math.min(r.skillT, 2.5 - r.skillT) * 5);
    // vòng dưới chân người chơi
    if (r.isPlayer) {
      ellipsePath(ctx, x, y + 3, 44, 12);
      ctx.strokeStyle = alpha(K.goldLight, 0.55 + 0.25 * Math.sin(time * 5));
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    if (lift > 0) {
      ctx.fillStyle = "rgba(40,24,46,0.2)";
      ellipsePath(ctx, x, y + 2, 26 - lift * 0.12, 7 - lift * 0.03);
      ctx.fill();
      if (r.id === "cloud") {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        for (const dx of [-18, 0, 18]) {
          ellipsePath(ctx, x + dx, y - lift + 6 + Math.sin(time * 5 + dx) * 2, 16, 9);
          ctx.fill();
        }
      }
    }
    if (r.skillT > 0 && r.id === "drake" && r.skillT > 0.45) {
      // luồng hơi thở rồng
      const u = (1 - r.skillT) / 0.55;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 5; i++) {
        drawGlow(ctx, x + 50 + i * 70 * (0.4 + u), y - 46 + Math.sin(time * 20 + i) * 8, 50 + i * 16, i % 2 ? "#ffd75e" : "#b07be6", (1 - u) * 0.8);
      }
      ctx.restore();
    }
    let anim: PetAnim = r.v > 12 ? "run" : "idle";
    if (r.finished) anim = r.place <= 3 ? (r.v < 30 ? "win" : "run") : r.v < 30 ? "lose" : "run";
    else if (r.exhausted > 0 || r.stun > 0) anim = "lose";
    if (this.timedOut && r.isPlayer) anim = "lose";
    drawPet(ctx, r.id, x, y - lift, { scale: s, anim, time: r.animT, evolved: r.evolved, flash: r.flash * 0.8, shadow: lift <= 0 });
    if (r.shell > 0) {
      // Mai Rùa: vòng khiên xanh, số vạch = số lần còn đỡ được
      for (let i = 0; i < r.shell; i++) {
        ctx.beginPath();
        ctx.ellipse(x, y - tall * 0.45, 46 + i * 8, 40 + i * 7, 0, 0, TAU);
        ctx.strokeStyle = alpha("#b6f0a0", 0.75 + 0.2 * Math.sin(time * 6 + i));
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    }
    if (r.stun > 0) {
      for (let i = 0; i < 3; i++) {
        const a = time * 7 + i * (TAU / 3);
        sparkle(ctx, x + Math.cos(a) * 24, y - lift - tall - 4 + Math.sin(a) * 7, 6, "#ffe58a", a);
      }
    }
    const nameY = y - lift - tall - 16;
    if (r.isPlayer) {
      label(ctx, "BẠN", x, nameY - 4, { size: 16, color: K.goldLight, lw: 4 });
      ctx.beginPath();
      ctx.moveTo(x - 7, nameY + 8);
      ctx.lineTo(x + 7, nameY + 8);
      ctx.lineTo(x, nameY + 17 + Math.sin(time * 6) * 2);
      ctx.closePath();
      ink(ctx, K.goldLight, 2.4);
    } else label(ctx, r.def.name, x, nameY + 6, { size: 13, color: K.cream, lw: 3.4, weight: 700 });
  }

  private paintFront(ctx: Ctx, view: MiniView, time: number) {
    const sh = this.cam * PX * 1.25;
    if (this.kind === "forest") {
      paintGround(ctx, view, TRACK_BOT, "#86cc68", "#5ca854", "#4f9a4a");
      this.scrollTufts(ctx, view, sh, TRACK_BOT + 12, Math.max(view.bottom, STAGE_H) - 4, 44, "#4f9a4a", "#c2ec9a");
      const gap = 250;
      for (let i = Math.floor((view.left + sh) / gap) - 1; i <= Math.ceil((view.right + sh) / gap) + 1; i++) {
        const x = i * gap - sh + (hash(i * 3.1) - 0.5) * 120;
        const y = TRACK_BOT + 46 + hash(i * 5.3) * 24;
        const r = 26 + hash(i * 7.9) * 16;
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 7;
        const cs: [number, number, number][] = [[0, -r * 0.7, r], [-r * 0.9, -r * 0.3, r * 0.7], [r * 0.9, -r * 0.35, r * 0.72]];
        for (const [cx, cy, rr] of cs) {
          ctx.beginPath();
          ctx.arc(x + cx, y + cy, rr, 0, TAU);
          ctx.stroke();
        }
        ctx.fillStyle = i % 2 ? "#5fae5a" : "#6fbe62";
        for (const [cx, cy, rr] of cs) {
          ctx.beginPath();
          ctx.arc(x + cx, y + cy, rr, 0, TAU);
          ctx.fill();
        }
        for (let j = 0; j < 3; j++) {
          ellipsePath(ctx, x - r * 0.6 + j * r * 0.6, y - r * (0.5 + hash(i + j) * 0.7), 5, 5);
          ink(ctx, j % 2 ? "#ffb3d1" : "#fff3a0", 2);
        }
      }
    } else if (this.kind === "canyon") {
      paintGround(ctx, view, TRACK_BOT, "#6a3a4c", "#3f2236", "#8a5868");
      const gap = 290;
      for (let i = Math.floor((view.left + sh) / gap) - 1; i <= Math.ceil((view.right + sh) / gap) + 1; i++) {
        const x = i * gap - sh + (hash(i * 2.9) - 0.5) * 140;
        drawRockShape(ctx, x, Math.max(view.bottom, STAGE_H) + 6, 70 + hash(i * 4.7) * 40, 74 + hash(i * 6.1) * 40, i % 2 ? "#7a4a5c" : "#8f5a68", i);
        if (i % 2 === 0) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          drawGlow(ctx, x + 60, TRACK_BOT + 50, 50, "#7ee0ff", 0.28 + 0.1 * Math.sin(time * 3 + i));
          ctx.restore();
          ctx.beginPath();
          ctx.moveTo(x + 48, TRACK_BOT + 74);
          ctx.lineTo(x + 52, TRACK_BOT + 40);
          ctx.lineTo(x + 61, TRACK_BOT + 24);
          ctx.lineTo(x + 70, TRACK_BOT + 42);
          ctx.lineTo(x + 72, TRACK_BOT + 74);
          ctx.closePath();
          ink(ctx, "#7ee0ff", 3);
        }
      }
    } else {
      // mép nước của bãi trăng
      paintWater(ctx, view, time, { y0: TRACK_BOT, top: "#4f7fc0", bottom: "#27407e", ripples: 12, sparkles: 8, seed: 9 });
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let x = view.left - 20; x <= view.right + 40; x += 30) {
        const y = TRACK_BOT + 2 + Math.sin(x * 0.018 + time * 2.4) * 5 + Math.sin(x * 0.05 - time * 1.6) * 2;
        if (x === view.left - 20) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      const gap = 340;
      for (let i = Math.floor((view.left + sh) / gap) - 1; i <= Math.ceil((view.right + sh) / gap) + 1; i++) {
        const x = i * gap - sh + (hash(i * 3.7) - 0.5) * 160;
        drawRockShape(ctx, x, Math.max(view.bottom, STAGE_H) + 10, 46 + hash(i * 5.9) * 30, 46 + hash(i * 2.1) * 26, "#4a5a8a", i);
      }
    }
  }

  private drawSpeedLines(ctx: Ctx, view: MiniView, time: number) {
    const p = this.player;
    const k = clamp01((p.v - p.p.vmax * 1.08) / (p.p.vmax * 0.5));
    if (k <= 0.02 || p.finished) return;
    const w = view.right - view.left + 400;
    ctx.lineCap = "round";
    for (let i = 0; i < 16; i++) {
      const y = TRACK_TOP - 60 + hash(i * 1.3) * (TRACK_BOT - TRACK_TOP + 110);
      const sp = 1500 * (0.7 + hash(i * 2.9) * 0.7);
      const x = view.right + 200 - (((hash(i * 4.1) * w + time * sp) % w) + w) % w;
      const len = (70 + hash(i * 6.3) * 150) * (0.5 + k);
      ctx.strokeStyle = `rgba(255,255,255,${(0.16 + hash(i) * 0.24) * k})`;
      ctx.lineWidth = 3 + hash(i * 8.1) * 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();
    }
  }

  private drawHud(ctx: Ctx, view: MiniView, time: number) {
    const p = this.player;
    const L = Math.max(view.left, 0) + 18;
    const R = Math.min(view.right, STAGE_W) - 18;
    const T = Math.max(view.top, 0) + 14;
    const B = Math.min(view.bottom, STAGE_H) - 16;
    const rank = this.place || this.rankOf(p);
    // thứ hạng hiện tại
    darkPanel(ctx, L, T, 170, 62, 18);
    label(ctx, "HẠNG", L + 18, T + 17, { size: 13, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
    label(ctx, String(rank), L + 18, T + 41, { size: 30, align: "left", color: rank === 1 ? K.goldLight : rank === 4 ? K.miss : K.cream });
    label(ctx, "/4", L + 44, T + 44, { size: 17, align: "left", color: "#f3dcc0", lw: 3 });
    label(ctx, this.track.name, L + 158, T + 20, { size: 12, align: "right", color: "#f3dcc0", lw: 0, weight: 700 });
    // đồng hồ
    const tt = this.place ? this.finalTime : this.t;
    darkPanel(ctx, R - 150, T, 150, 62, 18);
    label(ctx, "THỜI GIAN", R - 132, T + 17, { size: 13, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
    label(ctx, `${Math.floor(tt / 60)}:${(tt % 60).toFixed(1).padStart(4, "0")}`, R - 132, T + 41, { size: 26, align: "left", color: K.cream });
    // thanh tiến độ với bốn chấm thú
    const bx = L + 190;
    const bw = R - 170 - bx;
    darkPanel(ctx, bx, T, bw, 62, 18);
    const x0 = bx + 34;
    const x1 = bx + bw - 44;
    roundRectPath(ctx, x0, T + 40, x1 - x0, 8, 4);
    ctx.fillStyle = "#5a3a40";
    ctx.fill();
    roundRectPath(ctx, x0, T + 40, (x1 - x0) * clamp01(p.x / this.L), 8, 4);
    ctx.fillStyle = K.gold;
    ctx.fill();
    for (const k of [0.25, 0.5, 0.75]) {
      ctx.fillStyle = "rgba(255,246,224,0.5)";
      ctx.fillRect(lerp(x0, x1, k) - 1, T + 37, 2, 14);
    }
    // cờ đích
    ctx.fillStyle = K.cream;
    ctx.fillRect(x1 + 6, T + 14, 3, 38);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? "#3a2a36" : "#ffffff";
      ctx.fillRect(x1 + 9 + (i % 2) * 9, T + 14 + Math.floor(i / 2) * 9, 9, 9);
      ctx.fillStyle = i % 2 ? "#ffffff" : "#3a2a36";
      ctx.fillRect(x1 + 18 - (i % 2) * 9, T + 14 + Math.floor(i / 2) * 9, 9, 9);
    }
    const order = [...this.racers].sort((a, b) => Number(a.isPlayer) - Number(b.isPlayer));
    for (const r of order) {
      const px = lerp(x0, x1, clamp01(r.x / this.L));
      if (r.isPlayer) {
        ctx.beginPath();
        ctx.arc(px, T + 33, 17, 0, TAU);
        ctx.fillStyle = "rgba(255,229,138,0.3)";
        ctx.fill();
        ctx.strokeStyle = K.goldLight;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      drawPet(ctx, r.id, px, T + 47, { scale: r.isPlayer ? 0.62 : 0.5, anim: r.finished ? "idle" : "run", time: r.animT, evolved: false, shadow: false });
    }
    // thể lực
    const tired = p.exhausted > 0;
    darkPanel(ctx, L, B - 66, 340, 66, 18);
    label(ctx, tired ? "THỞ DỐC!" : "THỂ LỰC", L + 18, B - 48, { size: 13, align: "left", color: tired ? K.miss : "#f3dcc0", lw: 0, weight: 700 });
    const stc = tired ? (Math.sin(time * 18) > 0 ? K.red : "#a85a5a") : p.stamina < 30 ? "#ffb347" : p.sprinting ? "#ffe58a" : K.green;
    meter(ctx, L + 18, B - 34, 232, 18, p.stamina / 100, { color: stc });
    ctx.globalAlpha = p.sprinting ? 1 : 0.75;
    keycap(ctx, L + 264, B - 26, "Space", 26);
    ctx.globalAlpha = 1;
    // tuyệt chiêu + hồi chiêu
    const ready = p.cd <= 0 && !p.finished;
    const pop = 1 + this.skillPop * 0.3;
    const shakeX = this.deniedT > 0 ? Math.sin(this.deniedT * 60) * 5 : 0;
    darkPanel(ctx, R - 320 + shakeX, B - 66, 320, 66, 18);
    const ix = R - 284 + shakeX;
    const iy = B - 33;
    if (ready) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, ix, iy, 54 + Math.sin(time * 6) * 6, p.def.color, 0.7);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(ix, iy, 25 * pop, 0, TAU);
    ink(ctx, ready ? p.def.color : "#6a5560", 3.4);
    if (!ready && p.p.cooldown > 0) {
      ctx.beginPath();
      ctx.moveTo(ix, iy);
      ctx.arc(ix, iy, 23, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.cd / p.p.cooldown));
      ctx.closePath();
      ctx.fillStyle = alpha(p.def.color, 0.75);
      ctx.fill();
    }
    label(ctx, "E", ix, iy + 1, { size: 24, color: K.cream, lw: 5 });
    label(ctx, p.def.skillName, R - 248 + shakeX, B - 44, { size: 18, align: "left", color: ready ? K.goldLight : K.cream, lw: 4 });
    const sub = p.shell > 0 ? `Còn đỡ ${p.shell} lần` : p.skillT > 0 && p.id !== "star" ? "Đang kích hoạt!" : ready ? "Sẵn sàng" : `Hồi ${p.cd.toFixed(1)} giây`;
    label(ctx, sub, R - 248 + shakeX, B - 22, { size: 13, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
    // gợi ý phím vài giây đầu
    if (this.t < 7 && this.endT < 0) {
      ctx.globalAlpha = clamp01((7 - this.t) / 1.2);
      hints(ctx, STAGE_W / 2, T + 100, [["W / S", "Đổi làn"], ["Giữ Space", "Nước rút"], ["E", p.def.skillName]]);
      ctx.globalAlpha = 1;
    }
    if (this.endT >= 0) {
      const u = this.endT / END_DUR;
      const text = this.aborted ? "BỎ CUỘC" : this.timedOut ? "HẾT GIỜ!" : this.place === 1 ? "VỀ NHẤT!" : `HẠNG ${this.place}`;
      banner(ctx, text, u, {
        color: this.place === 1 ? K.goldLight : this.place <= 3 && !this.aborted ? K.cream : K.miss, y: 168,
        sub: `${this.finalTime.toFixed(1)} giây · ${this.score} điểm`,
      });
    }
  }
}

export const create: MiniFactory = (env) => new PetRaceGame(env);
