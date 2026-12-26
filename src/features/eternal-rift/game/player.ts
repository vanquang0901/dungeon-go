/**
 * CharacterController: di chuyển 8 hướng, lướt, combo đánh thường, kỹ năng.
 * Hành động được mô tả bằng "Action" (thời lượng + các mốc sự kiện) nên logic
 * ra đòn không phụ thuộc vào animation hiển thị.
 */

import type { InputState } from "../core/input";
import { angleDiff, clamp, damp, dir8, dirAngle } from "../core/math";
import type { AbilitySlot } from "../data/weapons";
import { WEAPONS } from "../data/weapons";
import type { AnimName } from "../render/chibiAnim";
import { clampToMap, resolveObstacles } from "./map";
import type { Stats } from "./stats";
import { castAbility, castBasic } from "./weapons";
import type { World } from "./world";

export interface ActionEvent {
  at: number;
  fn: () => void;
  done: boolean;
}

export interface Action {
  id: string;
  anim: AnimName;
  dur: number;
  t: number;
  events: ActionEvent[];
  /** Tỉ lệ tốc độ di chuyển được phép khi đang thực hiện. */
  moveMult: number;
  /** Không bị ngắt, giảm 30% sát thương nhận vào. */
  armor: boolean;
  /** Mốc thời gian cho phép nối đòn / dùng kỹ năng khác. */
  cancelAt: number;
  /** Vận tốc cưỡng bức (lao tới, bật lùi). */
  fvx: number;
  fvy: number;
  forceUntil: number;
  basic: boolean;
  /** Animation lặp (xoay lốc, niệm phép kéo dài). */
  loop: number;
  aim: number;
  onEnd: (() => void) | null;
}

export interface ActionSpec {
  id: string;
  anim: AnimName;
  dur: number;
  events?: { at: number; fn: () => void }[];
  moveMult?: number;
  armor?: boolean;
  cancelAt?: number;
  fvx?: number;
  fvy?: number;
  forceUntil?: number;
  basic?: boolean;
  loop?: number;
  aim?: number;
  onEnd?: () => void;
}

export const PLAYER_RADIUS = 15;
const DASH_TIME = 0.2;
const DASH_SPEED = 860;
const DASH_IFRAME = 0.3;

export class Player {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  /** Độ cao (khi nhảy bằng kỹ năng). */
  z = 0;
  facing = Math.PI / 2;
  dir = 2;
  aim = Math.PI / 2;
  /** Khoảng cách từ nhân vật tới con trỏ (để đặt kỹ năng theo điểm). */
  aimDist = 200;
  hp = 100;
  shield = 0;
  shieldT = 0;
  stats: Stats;
  action: Action | null = null;
  combo = 0;
  comboT = 0;
  dashT = 0;
  dashCharges = 1;
  dashRecharge = 0;
  dashAngle = 0;
  invuln = 0;
  hitT = 0;
  hitFlash = 0;
  dead = false;
  deadT = 0;
  victory = false;
  emoteT = 0;
  cds: Record<Exclude<AbilitySlot, "r">, number> = { rmb: 0, q: 0, e: 0 };
  ult = 0;
  /** Đệm phím: hành động người chơi vừa bấm khi chưa nối được. */
  buffer: "attack" | AbilitySlot | null = null;
  bufferT = 0;
  /** Nội tại Trượng: số đòn đánh thường được cường hoá còn lại. */
  empowered = 0;
  /** Cộng dồn Dồn Dập (tốc đánh sau chí mạng). */
  surge = 0;
  surgeT = 0;
  moving = false;
  stepT = 0;
  ghostT = 0;
  /** Thời gian đã ở trạng thái hiện tại, dùng cho animation. */
  animT = 0;
  potionCd = 0;
  /** Hồi máu theo thời gian từ bình máu. */
  regen = 0;
  /** Đang channel Ultimate của cung. */
  channel = 0;
  channelTick = 0;
  whirlT = 0;
  slowT = 0;
  slowAmt = 0;

  constructor(stats: Stats) {
    this.stats = stats;
    this.hp = stats.maxHp;
    this.dashCharges = stats.dashCharges;
  }

  get busy() {
    return this.action !== null || this.dashT > 0;
  }

  get armored() {
    return this.action?.armor ?? false;
  }

  attackSpeed(world: World) {
    let s = this.stats.atkSpeed + this.surge * 0.06;
    const m = world.run?.mods;
    if (m?.berserk && this.hp < this.stats.maxHp * 0.4) s += 0.2;
    return s;
  }

  startAction(spec: ActionSpec) {
    this.action = {
      id: spec.id,
      anim: spec.anim,
      dur: spec.dur,
      t: 0,
      events: (spec.events ?? []).map((e) => ({ ...e, done: false })),
      moveMult: spec.moveMult ?? 0,
      armor: spec.armor ?? false,
      cancelAt: spec.cancelAt ?? spec.dur,
      fvx: spec.fvx ?? 0,
      fvy: spec.fvy ?? 0,
      forceUntil: spec.forceUntil ?? 0,
      basic: spec.basic ?? false,
      loop: spec.loop ?? 0,
      aim: spec.aim ?? this.aim,
      onEnd: spec.onEnd ?? null,
    };
    this.facing = this.action.aim;
    this.dir = dir8(this.facing);
  }

  /** Trạng thái animation cho renderer: [tên, tiến độ 0..1]. */
  animState(): [AnimName, number] {
    if (this.dead) return ["death", clamp(this.deadT / 0.9, 0, 1)];
    if (this.victory) return ["victory", 0];
    if (this.dashT > 0) return ["dash", 1 - this.dashT / DASH_TIME];
    if (this.action) {
      const a = this.action;
      const u = a.loop > 0 ? (a.t % a.loop) / a.loop : a.t / a.dur;
      return [a.anim, clamp(u, 0, 1)];
    }
    if (this.hitT > 0) return ["hit", 1 - this.hitT / 0.25];
    if (this.emoteT > 0) return ["emote", 0];
    return [this.moving ? "run" : "idle", 0];
  }

  update(world: World, input: InputState, dt: number) {
    const st = this.stats;
    this.animT += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 5);
    this.hitT = Math.max(0, this.hitT - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.potionCd = Math.max(0, this.potionCd - dt);
    this.emoteT = Math.max(0, this.emoteT - dt);
    this.slowT = Math.max(0, this.slowT - dt);
    if (this.shieldT > 0) {
      this.shieldT -= dt;
      if (this.shieldT <= 0) this.shield = 0;
    }
    if (this.surgeT > 0) {
      this.surgeT -= dt;
      if (this.surgeT <= 0) this.surge = 0;
    }
    if (this.regen > 0) {
      const amt = Math.min(this.regen, st.maxHp * 0.3 * dt);
      this.regen -= amt;
      this.hp = Math.min(st.maxHp, this.hp + amt);
    }

    if (this.dead) {
      this.deadT += dt;
      this.vx = damp(this.vx, 0, 6, dt);
      this.vy = damp(this.vy, 0, 6, dt);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      // xác bị hất văng vẫn phải nằm trong arena, không trượt ra khoảng không hay vào thân cây
      clampToMap(world.map, this, PLAYER_RADIUS + 26);
      resolveObstacles(world.map, this, PLAYER_RADIUS);
      return;
    }
    if (this.victory) {
      this.vx = 0;
      this.vy = 0;
      return;
    }

    // hồi chiêu
    const cdRate = dt;
    this.cds.rmb = Math.max(0, this.cds.rmb - cdRate);
    this.cds.q = Math.max(0, this.cds.q - cdRate);
    this.cds.e = Math.max(0, this.cds.e - cdRate);
    if (this.dashCharges < st.dashCharges) {
      this.dashRecharge -= dt;
      if (this.dashRecharge <= 0) {
        this.dashCharges += 1;
        this.dashRecharge = st.dashCd;
      }
    }
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }
    if (this.bufferT > 0) {
      this.bufferT -= dt;
      if (this.bufferT <= 0) this.buffer = null;
    }

    // hướng nhắm
    const ax = input.aimX - this.x;
    const ay = input.aimY - this.y;
    if (ax * ax + ay * ay > 16) {
      this.aim = Math.atan2(ay, ax);
      this.aimDist = Math.hypot(ax, ay);
    }

    // hướng di chuyển
    let mx = input.moveX;
    let my = input.moveY;
    const ml = Math.hypot(mx, my);
    if (ml > 0) {
      mx /= ml;
      my /= ml;
    }

    /* ------------------------------- lướt ------------------------------- */
    if (input.dash && this.dashCharges > 0 && this.dashT <= 0 && world.canAct) {
      const ang = ml > 0 ? Math.atan2(my, mx) : this.facing;
      this.dashAngle = ang;
      this.dashT = DASH_TIME;
      if (this.dashCharges === st.dashCharges) this.dashRecharge = st.dashCd;
      this.dashCharges -= 1;
      this.invuln = Math.max(this.invuln, DASH_IFRAME);
      if (this.action) {
        this.action.onEnd?.();
        this.action = null;
      }
      this.channel = 0;
      this.whirlT = 0;
      this.z = 0;
      this.facing = ang;
      this.dir = dir8(ang);
      this.ghostT = 0;
      world.onPlayerDash(ang);
    }

    /* ----------------------------- bình máu ----------------------------- */
    if (input.potion) world.usePotion();

    /* ---------------------------- đệm phím bấm --------------------------- */
    if (input.r) this.setBuffer("r");
    else if (input.q) this.setBuffer("q");
    else if (input.e) this.setBuffer("e");
    else if (input.rmb) this.setBuffer("rmb");
    else if (input.attackPressed) this.setBuffer("attack");

    // Tuyệt kỹ đã nạp đầy được phép cắt ngang chiêu đang ra — nút "lật kèo" phải luôn ăn.
    if (this.buffer === "r" && this.ult >= 100 && this.dashT <= 0 && world.canAct && this.action && this.action.t < this.action.cancelAt) {
      this.action.onEnd?.();
      this.action = null;
      this.channel = 0;
      this.whirlT = 0;
      this.z = 0;
    }
    const free = this.dashT <= 0 && (!this.action || this.action.t >= this.action.cancelAt);
    if (free && world.canAct) {
      const want = this.buffer ?? (input.attack ? "attack" : null);
      if (want === "attack") {
        if (!this.action || this.action.basic || this.action.t >= this.action.dur) {
          this.buffer = null;
          castBasic(world, this);
        }
      } else if (want) {
        const ok = this.tryAbility(world, want);
        this.buffer = null;
        if (!ok && input.attack && !this.action) castBasic(world, this);
      }
    }

    /* ------------------------------ action ------------------------------ */
    let moveMult = 1;
    let forced = false;
    if (this.dashT > 0) {
      this.dashT -= dt;
      this.vx = Math.cos(this.dashAngle) * DASH_SPEED;
      this.vy = Math.sin(this.dashAngle) * DASH_SPEED;
      forced = true;
      this.ghostT -= dt;
      if (this.ghostT <= 0) {
        this.ghostT = 0.035;
        world.spawnGhost();
      }
      if (this.dashT <= 0) {
        this.vx *= 0.35;
        this.vy *= 0.35;
      }
    } else if (this.action) {
      const a = this.action;
      a.t += dt;
      for (const ev of a.events) {
        if (!ev.done && a.t >= ev.at) {
          ev.done = true;
          ev.fn();
          if (this.action !== a) break;
        }
      }
      if (this.action === a) {
        moveMult = a.moveMult;
        if (a.t < a.forceUntil) {
          let k = 1;
          if (a.basic) {
            // bước lao của đòn đánh thường dừng ở mép thân mục tiêu, không xuyên qua nó
            const step = Math.hypot(a.fvx, a.fvy) * dt;
            if (step > 0) k = Math.min(1, world.lungeRoom(this.x, this.y, Math.atan2(a.fvy, a.fvx), step) / step);
          }
          this.vx = a.fvx * k;
          this.vy = a.fvy * k;
          forced = true;
        }
        if (a.t >= a.dur) {
          a.onEnd?.();
          if (this.action === a) this.action = null;
        }
      }
    }

    /* ----------------------------- di chuyển ---------------------------- */
    if (!forced) {
      const slow = this.slowT > 0 ? 1 - this.slowAmt : 1;
      // Rift Haven rộng: ở sảnh nhân vật chạy thong thả nhanh hơn một chút
      const sp = st.moveSpeed * moveMult * slow * (world.map.kind === "hub" ? 1.32 : 1);
      const tvx = mx * sp;
      const tvy = my * sp;
      const lam = ml > 0 ? 22 : 16;
      this.vx = damp(this.vx, tvx, lam, dt);
      this.vy = damp(this.vy, tvy, lam, dt);
    }
    this.moving = ml > 0 && moveMult > 0.05 && !forced;
    if (this.dashT <= 0) {
      if (this.action) {
        if (this.action.moveMult > 0.4 && ml > 0 && !this.action.basic) {
          // kỹ năng cho phép chạy (lốc xoáy, liên xạ): nhìn theo hướng nhắm
          this.facing = this.channel > 0 ? this.aim : this.facing;
        }
      } else if (ml > 0) {
        const target = Math.atan2(my, mx);
        this.facing += angleDiff(this.facing, target) * Math.min(1, dt * 22);
      }
      this.dir = dir8(this.facing);
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const hitWall = clampToMap(world.map, this, PLAYER_RADIUS + 26);
    const hitObs = resolveObstacles(world.map, this, PLAYER_RADIUS);
    if ((hitWall || hitObs) && this.dashT > 0) this.dashT = Math.min(this.dashT, 0.04);

    // bụi chân khi chạy
    if (this.moving) {
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = 0.23;
        world.fx.dust(this.x - Math.cos(this.facing) * 8, this.y - Math.sin(this.facing) * 8, 1);
        world.sfx("step");
      }
    }
  }

  private setBuffer(b: "attack" | AbilitySlot) {
    this.buffer = b;
    this.bufferT = 0.5;
  }

  private tryAbility(world: World, slot: AbilitySlot) {
    if (slot === "r") {
      if (this.ult < 100) {
        world.toastOnce("ult", "Tuyệt kỹ chưa nạp đủ");
        return false;
      }
      this.ult = 0;
      castAbility(world, this, "r");
      return true;
    }
    if (this.cds[slot] > 0) return false;
    const def = WEAPONS[this.stats.weapon].abilities[slot];
    this.cds[slot] = def.cd * (1 - this.stats.cdr);
    castAbility(world, this, slot);
    return true;
  }

  /** Hướng sprite đã lượng tử hoá 8 hướng (rad). */
  get spriteAngle() {
    return dirAngle(this.dir);
  }
}
