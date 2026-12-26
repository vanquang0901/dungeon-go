/**
 * Game: bộ điều phối. Giữ vòng lặp, hai cảnh (Hub "Trại Lữ Khách" và Dungeon),
 * trạng thái UI cho React, lưu tiến trình và tổng kết run. Logic combat nằm ở
 * World; file này chỉ nối các lớp lại với nhau (GDD 12.1).
 */

import { AudioSys } from "../audio/audio";
import { Input, type UiKey } from "../core/input";
import { Rng } from "../core/rng";
import { addXp, INVENTORY_CAP, loadSave, masteryLevel, newSave, type SaveData, type Settings, writeSave } from "../core/save";
import { type Item, RARITIES, type Rarity, type Slot, SLOTS } from "../data/equipment";
import { DIFFICULTIES } from "../data/monsters";
import type { UpgradeDef } from "../data/upgrades";
import { TOTAL_WAVES } from "../data/waves";
import type { Appearance, WeaponKind } from "../render/chibi";
import { Hud, type Toast } from "../render/hud";
import { Renderer } from "../render/renderer";
import { RODS } from "../meta/collections";
import { BREW_RECIPES, FORGE_RECIPES } from "../meta/crafting";
import { Haven, type MiniResult } from "../meta/haven";
import { hasMats } from "../meta/materials";
import { MINI_DEFS } from "../meta/minigames";
import { MiniHost } from "../mini/host";
import { setKitFont } from "../mini/kit";
import { MINI_FACTORY } from "../mini/registry";
import type { MiniEnv, MiniId, MiniInput, MiniOptions } from "../mini/types";
import { Autopilot } from "./autopilot";
import {
  baseOf, canEnhance, enhanceCost, equippedItems, findFusionFodder, fusionCost, itemName, itemPower,
  MAX_STAR, outfitOf, rollLoot, salvageValue, weaponKindOf,
} from "./items";
import { createDungeonMap, createHubMap, DUMMY_POS } from "./map";
import { applyUpgrade, lootIlvl, newRun, rollUpgradeChoices, type RunState } from "./run";
import { World, type WorldEvent } from "./world";

export type Screen =
  | "title" | "none" | "inventory" | "loadout" | "character" | "upgrade"
  | "pause" | "help" | "boon" | "result" | "tab"
  // Rift Haven
  | "mini" | "board" | "ranch" | "expedition" | "journal";

export type JournalTab = "mats" | "fish" | "relics" | "runes" | "records";

/** Trạng thái của lượt mini game đang mở (cho lớp React). */
export interface MiniUi {
  id: MiniId;
  tier: number;
  /** intro: bảng giới thiệu; play: đang chơi; pause: tạm dừng; result: tổng kết. */
  phase: "intro" | "play" | "pause" | "result";
  options: MiniOptions;
  result: MiniResult | null;
}

export interface BoonDef {
  id: "gold" | "shards" | "relic" | "wisdom" | "mastery";
  name: string;
  desc: string;
  icon: string;
  color: string;
}

const BOONS: BoonDef[] = [
  { id: "gold", name: "Kho Báu Rừng Sâu", desc: "Nhận thêm một rương vàng lớn.", icon: "coin", color: "#f2c14e" },
  { id: "shards", name: "Tinh Hoa Rift", desc: "Nhận thêm nhiều Mảnh Rift để cường hoá trang bị.", icon: "shard", color: "#c9a0ff" },
  { id: "relic", name: "Di Vật Cổ Đại", desc: "Nhận ngay một trang bị Sử thi trở lên.", icon: "prism", color: "#b07be6" },
  { id: "wisdom", name: "Tri Thức Cổ Xưa", desc: "+60% kinh nghiệm nhân vật của run này.", icon: "ult", color: "#7ee0ff" },
  { id: "mastery", name: "Bậc Thầy Vũ Khí", desc: "Gấp đôi điểm thuần thục vũ khí của run này.", icon: "sword", color: "#ff8a7a" },
];

export interface RunResult {
  victory: boolean;
  wave: number;
  time: number;
  difficulty: number;
  weapon: WeaponKind;
  kills: number;
  eliteKills: number;
  bossKills: number;
  damageDealt: number;
  damageTaken: number;
  bestHit: number;
  gold: number;
  shards: number;
  xp: number;
  masteryXp: number;
  loot: Item[];
  salvaged: number;
  levelBefore: number;
  levelAfter: number;
  masteryBefore: number;
  masteryAfter: number;
  unlocked: number | null;
  picks: { id: string; stacks: number }[];
  boon: BoonDef | null;
  record: boolean;
  /** Người chơi tự rời Rift từ bảng tạm dừng, không phải gục ngã. */
  abandoned: boolean;
  /** Nhiệm vụ Bảng Phiêu Lưu vừa hoàn thành nhờ run này. */
  quests: string[];
}

export interface UiState {
  screen: Screen;
  scene: "hub" | "run" | "mini";
  mini: MiniUi | null;
  journalTab: JournalTab;
  /** loadout mở từ cổng Rift (có nút vào trận) hay từ giá vũ khí. */
  loadoutMode: "portal" | "weapons";
  choices: UpgradeDef[] | null;
  bossReward: boolean;
  rerolls: number;
  boons: BoonDef[] | null;
  result: RunResult | null;
  muted: boolean;
  /** Tăng mỗi khi save đổi để React vẽ lại. */
  rev: number;
  /** Thông báo nổi hiện trên menu (toast trên canvas bị menu che mất). */
  notice: { id: number; text: string } | null;
}

const CLOSABLE: Screen[] = ["inventory", "loadout", "character", "pause", "help", "tab", "board", "ranch", "expedition", "journal"];

export class Game {
  canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  input = new Input();
  renderer = new Renderer();
  hud = new Hud();
  audio = new AudioSys();
  bot = new Autopilot();
  botOn = false;
  /** Số bước mô phỏng mỗi frame (tua nhanh khi chạy thử tự động). */
  speed = 1;
  save: SaveData;
  world: World;
  ui: UiState;
  toasts: Toast[] = [];
  haven: Haven;
  mini = new MiniHost();
  private havenT = 0;
  fps = 60;
  private listeners = new Set<() => void>();
  private raf = 0;
  private last = 0;
  private time = 0;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private running = false;

  constructor(canvas: HTMLCanvasElement, fontFamily: string) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false }) as CanvasRenderingContext2D;
    this.renderer.font = fontFamily;
    this.hud.font = fontFamily;
    setKitFont(fontFamily);
    this.save = loadSave();
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this.haven = new Haven({
      get save() {
        return self.save;
      },
      toast: (t, d) => this.toast(t, d),
      sfx: (n, v) => this.audio.play(n, v),
      saved: () => this.afterSaveChange(),
    });
    if (this.haven.tick()) writeSave(this.save);
    this.ui = {
      screen: "title", scene: "hub", loadoutMode: "portal", choices: null, bossReward: false,
      rerolls: 0, boons: null, result: null, muted: false, rev: 0, notice: null, mini: null, journalTab: "mats",
    };
    this.world = this.makeHub();
    this.syncLook();
    this.audio.setVolumes(this.save.settings.music, this.save.settings.sfx);
    this.input.gameplayActive = () => this.ui.screen === "none";
    this.input.onUiKey = (k) => this.onUiKey(k);
  }

  /* ------------------------------ vòng đời ------------------------------ */

  start() {
    if (this.running) return;
    this.running = true;
    this.input.attach(this.canvas);
    this.resize();
    this.input.state.mouseX = this.w / 2;
    this.input.state.mouseY = this.h / 2 + 140;
    this.last = performance.now();
    const loop = (ts: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      this.frame(ts);
    };
    this.raf = requestAnimationFrame(loop);
    window.addEventListener("resize", this.resize);
    // Trình duyệt chỉ cho phát âm thanh sau thao tác đầu tiên của người chơi.
    window.addEventListener("pointerdown", this.wake);
    window.addEventListener("keydown", this.wake);
    this.audio.setMood("hub");
  }

  private wake = () => {
    this.audio.start();
    window.removeEventListener("pointerdown", this.wake);
    window.removeEventListener("keydown", this.wake);
  };

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("pointerdown", this.wake);
    window.removeEventListener("keydown", this.wake);
    this.input.detach();
    this.audio.stop();
  }

  private resize = () => {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(320, Math.round(r.width));
    this.h = Math.max(240, Math.round(r.height));
    const cw = Math.round(this.w * this.dpr);
    const ch = Math.round(this.h * this.dpr);
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
  };

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getState = () => this.ui;

  private setUi(patch: Partial<UiState>) {
    // Thông báo nổi thuộc về màn hình đang mở. Đổi màn hình thì bỏ nó đi, nếu không lần mở
    // bảng kế tiếp sẽ dựng lại đúng thông báo cũ và phát lại hiệu ứng.
    if (patch.screen !== undefined && patch.screen !== this.ui.screen && patch.notice === undefined) patch = { ...patch, notice: null };
    this.ui = { ...this.ui, ...patch };
    for (const fn of this.listeners) fn();
  }

  private bump() {
    this.setUi({ rev: this.ui.rev + 1 });
  }

  /* ------------------------------- vòng lặp ------------------------------ */

  private frame(ts: number) {
    const realDt = Math.min(0.05, Math.max(0.001, (ts - this.last) / 1000));
    this.last = ts;
    this.fps += (1 / realDt - this.fps) * 0.05;
    const r = this.canvas.getBoundingClientRect();
    if (Math.round(r.width) !== this.w || Math.round(r.height) !== this.h) this.resize();
    this.tick(realDt);
    this.draw(realDt);
  }

  /** Một bước mô phỏng: đọc input, cập nhật thế giới, xử lý bot. */
  private tick(realDt: number) {
    this.time += realDt;
    if (this.ui.scene === "mini") {
      this.tickMini(realDt);
      return;
    }
    if (this.ui.scene === "hub") {
      // nhiệm vụ ngày mới và đồng hồ thám hiểm được kiểm tra vài giây một lần
      this.havenT -= realDt;
      if (this.havenT <= 0) {
        this.havenT = 5;
        if (this.haven.tick()) {
          writeSave(this.save);
          this.bump();
        }
      }
    }
    const world = this.world;
    const polled = this.input.poll();
    const active = this.ui.screen === "none";
    const inp = this.botOn && active ? this.bot.think(world, realDt) : polled;
    if (!inp.aimOverride) {
      const g = this.renderer.screenToWorld(inp.mouseX, inp.mouseY);
      inp.aimX = g.x;
      inp.aimY = g.y;
    }
    const scr = this.ui.screen;
    // menu trong trận thì dừng hẳn; ở Hub và khi chọn nâng cấp thế giới vẫn sống.
    const frozen = this.ui.scene === "run" && scr !== "none" && scr !== "upgrade" && scr !== "boon" && scr !== "result";
    if (!frozen) {
      const steps = this.botOn ? this.speed : 1;
      for (let i = 0; i < steps; i++) {
        this.world.update(inp, realDt);
        if (this.world !== world || this.ui.screen !== "none") break;
        if (i < steps - 1 && this.botOn) Object.assign(inp, this.bot.think(world, realDt));
      }
    }
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].t += realDt;
      if (this.toasts[i].t >= this.toasts[i].dur) this.toasts.splice(i, 1);
    }
    // bot tự chọn nâng cấp để chạy thử trọn một run
    if (this.botOn) this.botUi();
  }

  private draw(realDt: number) {
    const scr = this.ui.screen;
    if (this.ui.scene === "mini") {
      this.mini.render(this.ctx, this.w, this.h, this.dpr, this.time);
      return;
    }
    this.renderer.showLabels = scr !== "title";
    this.renderer.render(this.ctx, this.world, this.w, this.h, this.dpr, this.time);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const showHud = scr !== "title" && scr !== "result" && scr !== "boon";
    this.hud.draw(this.ctx, this.world, this.renderer, this.w, this.h, this.time, realDt, this.toasts, showHud);
  }

  /**
   * Kiểm thử: chạy `seconds` giây mô phỏng với bước cố định rồi vẽ một frame.
   * Không phụ thuộc requestAnimationFrame nên dùng được cả khi tab chạy nền.
   */
  simulate(seconds: number, dt = 1 / 60) {
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) this.tick(dt);
    this.draw(dt);
    this.last = performance.now();
    return this.debug();
  }

  private botUi() {
    const s = this.ui.screen;
    if (s === "upgrade" && this.ui.choices && this.world.phaseT > 0.4) {
      const ch = this.ui.choices;
      // ưu tiên bậc cao, sau đó là sát thương / sinh tồn
      const best = [...ch].sort((a, b) => b.tier - a.tier)[0];
      this.chooseUpgrade(ch.indexOf(best));
    } else if (s === "boon" && this.ui.boons) {
      this.chooseBoon(0);
    }
  }

  toast(text: string, dur = 3.2) {
    if (this.toasts.some((t) => t.text === text && t.t < 1)) return;
    this.toasts.push({ text, t: 0, dur });
    if (this.toasts.length > 4) this.toasts.shift();
    const scr = this.ui.screen;
    if (this.ui.scene === "mini" || scr === "inventory" || scr === "loadout" || scr === "character" || scr === "board" || scr === "ranch" || scr === "expedition" || scr === "journal") {
      this.setUi({ notice: { id: (this.ui.notice?.id ?? 0) + 1, text } });
    }
  }

  /* -------------------------------- cảnh -------------------------------- */

  private makeHub() {
    const w = new World(createHubMap(), this.save, null);
    w.emit = this.onEvent;
    w.spawnEnemy("dummy", DUMMY_POS.x, DUMMY_POS.y);
    w.player.ult = 100;
    return w;
  }

  private syncLook() {
    const worn = equippedItems(this.save.inventory, this.save.equipped);
    const outfit = outfitOf(worn);
    this.renderer.look = this.save.character;
    this.renderer.outfit = outfit;
    this.hud.look = this.save.character;
    this.hud.outfit = outfit;
  }

  private afterSaveChange(persist = true) {
    if (persist) writeSave(this.save);
    this.syncLook();
    this.world.save = this.save;
    this.world.refreshStats(0);
    if (!this.world.run) this.world.player.hp = this.world.player.stats.maxHp;
    this.bump();
  }

  enterHub() {
    this.world = this.makeHub();
    this.toasts.length = 0;
    this.input.release();
    this.mini.clear();
    this.setUi({ scene: "hub", screen: "none", choices: null, boons: null, result: null, mini: null });
    this.audio.setMood("hub");
  }

  startRun(seed = (Math.random() * 0x7fffffff) | 0) {
    const worn = equippedItems(this.save.inventory, this.save.equipped);
    const weapon = baseOf(worn.mainHand as Item).weaponType ?? "sword";
    const run = newRun(seed, this.save.difficulty, weapon);
    const w = new World(createDungeonMap(seed), this.save, run);
    w.emit = this.onEvent;
    this.world = w;
    this.toasts.length = 0;
    this.input.release();
    this.setUi({ scene: "run", screen: "none", choices: null, boons: null, result: null, rerolls: run.rerolls, mini: null });
    this.sfx("ui");
    // thuốc pha ở Vạc Giả Kim được uống ngay khi bước qua cổng
    const used = this.haven.applyPotions(run);
    if (used.length) {
      writeSave(this.save);
      w.refreshStats(0);
      w.player.hp = w.player.stats.maxHp;
    }
    w.startWave(1);
    if (used.length) this.toast(`Đã uống: ${used.join(", ")}`, 3.5);
  }

  private sfx(name: Parameters<AudioSys["play"]>[0], vol?: number) {
    this.audio.play(name, vol);
  }

  private onEvent = (ev: WorldEvent) => {
    switch (ev.type) {
      case "sfx":
        this.audio.play(ev.name, ev.vol);
        break;
      case "toast":
        this.toast(ev.text);
        break;
      case "music":
        this.audio.setMood(ev.mood);
        break;
      case "upgrade":
        this.input.release();
        this.setUi({ screen: "upgrade", choices: ev.choices, bossReward: ev.boss, rerolls: this.world.run?.rerolls ?? 0 });
        break;
      case "dead":
        this.finalize(false, null);
        break;
      case "victory": {
        const run = this.world.run as RunState;
        const pool = [...BOONS];
        const picks: BoonDef[] = [];
        while (picks.length < 3) picks.push(pool.splice(Math.floor(run.rng.next() * pool.length), 1)[0]);
        this.input.release();
        this.setUi({ screen: "boon", boons: picks });
        break;
      }
      case "interact":
        this.input.release();
        this.sfx("ui");
        if (ev.kind === "portal") this.setUi({ screen: "loadout", loadoutMode: "portal" });
        else if (ev.kind === "weapons") this.setUi({ screen: "loadout", loadoutMode: "weapons" });
        else if (ev.kind === "bag") this.setUi({ screen: "inventory" });
        else if (ev.kind === "character") this.setUi({ screen: "character" });
        else if (ev.kind === "runes") this.setUi({ screen: "journal", journalTab: "runes" });
        else if (ev.kind === "board" || ev.kind === "ranch" || ev.kind === "expedition" || ev.kind === "journal") this.setUi({ screen: ev.kind });
        else if (ev.kind.startsWith("mini:")) this.openMini(ev.kind.slice(5) as MiniId);
        break;
    }
  };

  /* --------------------------------- phím -------------------------------- */

  private onUiKey(k: UiKey) {
    this.audio.start();
    const s = this.ui.screen;
    if (k === "mute") {
      this.toggleMute();
      return;
    }
    if (s === "title") {
      if (k === "enter") this.closeTitle();
      return;
    }
    if (this.ui.scene === "mini") {
      const m = this.ui.mini;
      if (!m) return;
      if (k === "pause") {
        if (m.phase === "play") this.pauseMini();
        else if (m.phase === "pause") this.resumeMini();
        else if (m.phase === "intro") this.leaveMini();
      } else if (k === "enter") {
        if (m.phase === "intro") this.startMini();
        else if (m.phase === "result") this.leaveMini();
        else if (m.phase === "pause") this.resumeMini();
      }
      return;
    }
    if (s === "upgrade" || s === "boon") {
      const idx = k === "1" ? 0 : k === "2" ? 1 : k === "3" ? 2 : -1;
      if (idx >= 0) {
        if (s === "upgrade") this.chooseUpgrade(idx);
        else this.chooseBoon(idx);
      }
      return;
    }
    if (s === "result") {
      if (k === "enter") this.enterHub();
      return;
    }
    if (k === "pause") {
      if (s === "none") this.open("pause");
      else this.close();
    } else if (k === "inventory") {
      if (s === "inventory") this.close();
      else if (s === "none") this.open("inventory");
    } else if (k === "character") {
      if (s === "character") this.close();
      else if (s === "none") this.open("character");
    } else if (k === "board") {
      if (s === "board") this.close();
      else if (s === "none" && this.ui.scene === "hub") this.open("board");
    } else if (k === "journal") {
      if (s === "journal") this.close();
      else if (s === "none" && this.ui.scene === "hub") this.openJournal("mats");
    } else if (k === "tab") {
      if (s === "tab") this.close();
      else if (s === "none" && this.ui.scene === "run") this.open("tab");
    }
  }

  open(screen: Screen) {
    this.input.release();
    this.sfx("ui");
    this.setUi({ screen });
  }

  close() {
    if (!CLOSABLE.includes(this.ui.screen)) return;
    this.input.release();
    this.sfx("ui");
    this.setUi({ screen: "none" });
  }

  closeTitle() {
    this.audio.start();
    this.audio.setMood("hub");
    this.sfx("upgrade");
    this.input.release();
    if (!this.save.seenHelp) {
      this.save.seenHelp = true;
      writeSave(this.save);
      this.setUi({ screen: "help" });
    } else {
      this.setUi({ screen: "none" });
    }
  }

  toggleMute() {
    const muted = !this.ui.muted;
    this.audio.setMuted(muted);
    this.setUi({ muted });
  }

  /* ------------------------------ trong trận ----------------------------- */

  chooseUpgrade(i: number) {
    const ch = this.ui.choices;
    if (!ch || !ch[i] || this.ui.screen !== "upgrade") return;
    this.input.release();
    this.setUi({ screen: "none", choices: null });
    this.world.chooseUpgrade(ch[i]);
  }

  reroll() {
    const next = this.world.rerollChoices();
    if (!next) return;
    this.sfx("ui");
    this.setUi({ choices: next, rerolls: this.world.run?.rerolls ?? 0 });
  }

  chooseBoon(i: number) {
    const b = this.ui.boons?.[i];
    if (!b || this.ui.screen !== "boon") return;
    this.sfx("upgrade");
    this.finalize(true, b);
  }

  abandonRun() {
    if (this.ui.scene !== "run" || !this.world.run) return;
    this.finalize(false, null, true);
  }

  /** Tổng kết run: chuyển phần thưởng tạm thời thành tiến trình vĩnh viễn (GDD 10). */
  private finalize(victory: boolean, boon: BoonDef | null, abandoned = false) {
    const run = this.world.run;
    if (!run || this.ui.result) return;
    const save = this.save;
    const st = this.world.player.stats;
    const diffMul = 1 + run.difficulty * 0.6;
    let gold = run.gold + Math.round(run.wavesCleared * 14 * diffMul) + (victory ? Math.round(260 * diffMul) : 0);
    let shards = run.shards + Math.floor(run.wavesCleared / 3) + (victory ? Math.round(18 * diffMul) : 0);
    let xp = (run.xp + run.wavesCleared * 22 + (victory ? 320 : 0)) * st.xpMult * diffMul;
    let mastery = run.masteryXp + run.wavesCleared * 12 + (victory ? 160 : 0);
    const loot = [...run.loot];
    if (boon) {
      if (boon.id === "gold") gold += Math.round(420 * diffMul);
      else if (boon.id === "shards") shards += Math.round(45 * diffMul);
      else if (boon.id === "wisdom") xp *= 1.6;
      else if (boon.id === "mastery") mastery *= 2;
      else {
        const it = rollLoot(new Rng(run.seed ^ 0x5bd1e995), { ilvl: lootIlvl(TOTAL_WAVES, run.difficulty) + 2, luck: 2 + run.difficulty, minRarity: "epic" });
        loot.push(it);
      }
    }
    xp = Math.round(xp);
    mastery = Math.round(mastery);
    const levelBefore = save.level;
    const masteryBefore = masteryLevel(save.mastery[run.weapon] ?? 0).level;
    addXp(save, xp);
    save.mastery[run.weapon] = (save.mastery[run.weapon] ?? 0) + mastery;
    // đồ rơi vào túi; túi đầy thì tự phân giải món yếu nhất
    let salvaged = 0;
    for (const it of loot) {
      it.isNew = true;
      save.inventory.push(it);
    }
    if (save.inventory.length > INVENTORY_CAP) {
      const worn = new Set(Object.values(save.equipped));
      const cands = save.inventory.filter((i) => !worn.has(i.uid)).sort((a, b) => itemPower(a) - itemPower(b));
      while (save.inventory.length > INVENTORY_CAP && cands.length) {
        const it = cands.shift() as Item;
        const v = salvageValue(it);
        gold += v.gold;
        shards += v.shards;
        save.inventory.splice(save.inventory.indexOf(it), 1);
        const li = loot.indexOf(it);
        if (li >= 0) loot.splice(li, 1);
        salvaged++;
      }
    }
    save.gold += gold;
    save.shards += shards;
    const rec = save.records;
    const record = run.wavesCleared > rec.bestWave;
    rec.runs += 1;
    rec.kills += run.kills;
    rec.bossKills += run.bossKills;
    rec.bestWave = Math.max(rec.bestWave, run.wavesCleared);
    let unlocked: number | null = null;
    if (victory) {
      rec.wins += 1;
      rec.fastestWin = rec.fastestWin > 0 ? Math.min(rec.fastestWin, run.time) : run.time;
      if (run.difficulty >= save.difficultyUnlocked && save.difficultyUnlocked < DIFFICULTIES.length - 1) {
        save.difficultyUnlocked += 1;
        unlocked = save.difficultyUnlocked;
      }
    }
    const quests = this.haven.onRunEnd({ waves: run.wavesCleared, kills: run.kills, bossKills: run.bossKills, victory });
    writeSave(save);
    const result: RunResult = {
      victory, wave: run.wavesCleared, time: run.time, difficulty: run.difficulty, weapon: run.weapon,
      kills: run.kills, eliteKills: run.eliteKills, bossKills: run.bossKills,
      damageDealt: Math.round(run.damageDealt), damageTaken: Math.round(run.damageTaken), bestHit: Math.round(run.bestHit),
      gold, shards, xp, masteryXp: mastery, loot, salvaged, levelBefore, levelAfter: save.level,
      masteryBefore, masteryAfter: masteryLevel(save.mastery[run.weapon]).level,
      unlocked, picks: [...run.picks], boon, record, abandoned, quests,
    };
    this.input.release();
    this.audio.setMood(victory ? "calm" : "hub");
    this.setUi({ screen: "result", result, boons: null, choices: null, rev: this.ui.rev + 1 });
  }

  /* ------------------------------- mini game ------------------------------ */

  private miniEnv(tier: number, options: MiniOptions, seed: number): MiniEnv {
    const worn = equippedItems(this.save.inventory, this.save.equipped);
    return {
      rng: new Rng(seed >>> 0 || 1), tier, options, look: this.save.character, outfit: outfitOf(worn),
      font: this.renderer.font, level: this.save.level,
      sfx: (n, v) => this.audio.play(n, v),
      note: (st, d, v) => this.audio.blip(st, d, v),
    };
  }

  /** Lựa chọn mặc định khi mở bảng giới thiệu: thứ tốt nhất người chơi đang có. */
  private miniDefaults(id: MiniId): MiniOptions {
    const h = this.save.haven;
    if (id === "fishing") return { bait: "worm", rod: [...RODS].reverse().find((r) => r.unlocked(h))?.id ?? "bamboo" };
    if (id === "forge") {
      const lv = this.haven.forgeLevel().level;
      const ok = FORGE_RECIPES.find((r) => r.kind === "gear" && r.level <= lv && this.save.gold >= r.gold && hasMats(h.mats, r.mats));
      return { recipe: (ok ?? FORGE_RECIPES.find((r) => r.kind === "gear") ?? FORGE_RECIPES[0]).id };
    }
    if (id === "alchemy") return { recipe: (BREW_RECIPES.find((r) => h.recipes.includes(r.id)) ?? BREW_RECIPES[0]).id };
    if (id === "petrace") return { pet: h.pets.active ?? Object.keys(h.pets.owned)[0] ?? "honey" };
    return {};
  }

  /** Bổ sung dữ liệu chỉ-đọc mà mini game cần (cấp thú cưng...). */
  private miniResolve(id: MiniId, options: MiniOptions): MiniOptions {
    const o: MiniOptions = { ...options };
    if (id === "petrace") {
      const st = this.save.haven.pets.owned[String(o.pet)];
      o.petLv = st?.lv ?? 1;
      o.petBond = st?.bond ?? 0;
      o.petEvolved = !!st?.evolved;
    }
    if (id === "dig") o.relicsOwned = this.save.haven.relics.length;
    if (id === "fishing") o.seen = Object.keys(this.save.haven.fish);
    return o;
  }

  private loadPreview(id: MiniId, tier: number, options: MiniOptions) {
    this.mini.load(MINI_FACTORY[id](this.miniEnv(tier, this.miniResolve(id, options), 12345 + tier)), false);
  }

  /** Mở bảng giới thiệu của một mini game (từ trạm ở sảnh). */
  openMini(id: MiniId, tier?: number) {
    if (this.ui.scene === "run") return;
    const t = Math.max(0, Math.min(tier ?? this.haven.topTier(id), this.haven.topTier(id)));
    const options = this.miniDefaults(id);
    this.input.release();
    this.sfx("ui");
    this.loadPreview(id, t, options);
    this.setUi({ scene: "mini", screen: "mini", mini: { id, tier: t, phase: "intro", options, result: null } });
  }

  setMiniTier(tier: number) {
    const m = this.ui.mini;
    if (!m || m.phase !== "intro" || !this.haven.tierUnlocked(m.id, tier)) return;
    this.sfx("ui");
    this.loadPreview(m.id, tier, m.options);
    this.setUi({ mini: { ...m, tier } });
  }

  setMiniOptions(patch: MiniOptions) {
    const m = this.ui.mini;
    if (!m || m.phase !== "intro") return;
    this.sfx("ui");
    this.setUi({ mini: { ...m, options: { ...m.options, ...patch } } });
  }

  /** Xác nhận bắt đầu: đây là lúc duy nhất chi phí (mồi, nguyên liệu rèn...) bị trừ. */
  startMini() {
    const m = this.ui.mini;
    if (!m || (m.phase !== "intro" && m.phase !== "result")) return false;
    const chk = this.haven.begin(m.id, m.tier, m.options);
    if (!chk.ok) {
      this.sfx("block");
      this.toast(chk.reason ?? "Chưa thể bắt đầu");
      return false;
    }
    const def = MINI_DEFS[m.id];
    const env = this.miniEnv(m.tier, this.miniResolve(m.id, m.options), (Math.random() * 0x7fffffff) | 0);
    this.mini.load(MINI_FACTORY[m.id](env), def.countdown);
    this.input.release();
    this.sfx("upgrade");
    this.audio.setMood(def.group === "skill" || def.group === "pet" ? "battle" : "calm");
    this.setUi({ screen: "none", mini: { ...m, phase: "play", result: null } });
    return true;
  }

  pauseMini() {
    const m = this.ui.mini;
    if (!m || m.phase !== "play") return;
    this.input.release();
    this.sfx("ui");
    this.setUi({ screen: "mini", mini: { ...m, phase: "pause" } });
  }

  resumeMini() {
    const m = this.ui.mini;
    if (!m || m.phase !== "pause") return;
    this.input.release();
    this.sfx("ui");
    this.setUi({ screen: "none", mini: { ...m, phase: "play" } });
  }

  /** Chơi lại từ đầu. Lượt bỏ dở không được thưởng và không tính vào số lượt trong ngày. */
  restartMini() {
    const m = this.ui.mini;
    if (!m || m.phase !== "pause" || MINI_DEFS[m.id].keepOnQuit) return;
    this.setUi({ mini: { ...m, phase: "intro" } });
    this.startMini();
  }

  /**
   * Kết thúc sớm từ bảng tạm dừng. Trò thu thập / chế tác giữ lại những gì đã làm
   * được (phần còn lại coi như trượt); các trò khác thì rời đi tay trắng.
   */
  endMiniEarly() {
    const m = this.ui.mini;
    if (!m || m.phase !== "pause") return;
    const g = this.mini.game;
    if (MINI_DEFS[m.id].keepOnQuit && g && this.mini.started) {
      g.finishEarly?.();
      this.finishMini(true);
    } else {
      this.leaveMini();
    }
  }

  private finishMini(early: boolean) {
    const m = this.ui.mini;
    const g = this.mini.game;
    if (!m || !g || m.phase === "result" || m.phase === "intro") return;
    const result = this.haven.settle(m.id, m.tier, m.options, g.outcome(), early);
    this.input.release();
    this.sfx(result.rank >= 3 ? "victory" : result.rank >= 1 ? "fanfare" : "fail");
    this.audio.setMood("calm");
    this.setUi({ screen: "mini", mini: { ...m, phase: "result", result }, rev: this.ui.rev + 1 });
  }

  /** Từ bảng kết quả: chơi lại. Trò có lựa chọn / chi phí quay về bảng giới thiệu để xác nhận lại. */
  replayMini() {
    const m = this.ui.mini;
    if (!m || m.phase !== "result") return;
    const def = MINI_DEFS[m.id];
    if (def.group === "craft" && m.id !== "rune") {
      this.loadPreview(m.id, m.tier, m.options);
      this.setUi({ mini: { ...m, phase: "intro", result: null } });
      return;
    }
    if (!this.startMini()) this.setUi({ mini: { ...m, phase: "intro", result: null } });
  }

  /** Về lại sảnh. Lượt chế tác chưa có kết quả được hoàn nguyên liệu. */
  leaveMini() {
    const m = this.ui.mini;
    if (!m) return;
    if (m.phase !== "result") this.haven.refundPending();
    this.mini.clear();
    this.input.release();
    this.sfx("ui");
    this.audio.setMood("hub");
    this.setUi({ scene: "hub", screen: "none", mini: null });
  }

  private tickMini(realDt: number) {
    const m = this.ui.mini;
    const live = !!m && m.phase === "play" && this.ui.screen === "none" && !this.debugFrozen;
    const done = this.mini.step(realDt, this.input, live, (n, v) => this.audio.play(n, v));
    if (done && live) this.finishMini(false);
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].t += realDt;
      if (this.toasts[i].t >= this.toasts[i].dur) this.toasts.splice(i, 1);
    }
  }

  /** Kiểm thử: đứng hình mini game (vẫn vẽ) để chụp một khoảnh khắc. */
  private debugFrozen = false;

  /**
   * Kiểm thử: chạy mini game đang mở với input tự cấp, không cần bàn phím.
   * `drive` trả `false` thì dừng ngay và đứng hình tại đó cho tới lần gọi kế tiếp.
   */
  debugMini(seconds: number, drive: (g: unknown, inp: MiniInput, t: number) => void | boolean, dt = 1 / 60) {
    const m = this.ui.mini;
    this.debugFrozen = false;
    if (!m || m.phase !== "play") return this.debug();
    const inp: MiniInput = {
      mx: 640, my: 360, down: false, downP: false, upP: false, rightP: false, moveX: 0, moveY: 0, leftP: false, rightKeyP: false,
      upKeyP: false, downKeyP: false, action: false, actionP: false, actionR: false, altP: false, alt2P: false, num: 0, pressed: [],
    };
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) {
      this.time += dt;
      inp.downP = inp.upP = inp.rightP = inp.leftP = inp.rightKeyP = inp.upKeyP = inp.downKeyP = false;
      inp.actionP = inp.actionR = inp.altP = inp.alt2P = false;
      inp.num = 0;
      inp.pressed = [];
      if (drive(this.mini.game, inp, i * dt) === false) {
        this.debugFrozen = true;
        break;
      }
      if (this.mini.stepWith(dt, inp)) {
        this.finishMini(false);
        break;
      }
    }
    this.draw(dt);
    this.last = performance.now();
    return this.debug();
  }

  openJournal(tab: JournalTab) {
    this.input.release();
    this.sfx("ui");
    this.setUi({ screen: "journal", journalTab: tab });
  }

  /* ----------------------------- trang bị (Hub) --------------------------- */

  get inRun() {
    return this.ui.scene === "run";
  }

  private item(uid: string) {
    return this.save.inventory.find((i) => i.uid === uid) ?? null;
  }

  equip(uid: string) {
    if (this.inRun) return this.toast("Không thể đổi trang bị khi đang ở trong Rift");
    const it = this.item(uid);
    if (!it) return;
    const base = baseOf(it);
    const eq = this.save.equipped;
    if (base.slot === "offHand") {
      const main = eq.mainHand ? this.item(eq.mainHand) : null;
      if (main && baseOf(main).twoHanded) return this.toast("Vũ khí hai tay không dùng được tay phụ");
    }
    eq[base.slot] = uid;
    it.isNew = false;
    this.sfx("pickup");
    this.afterSaveChange();
  }

  unequip(slot: Slot) {
    if (this.inRun) return this.toast("Không thể đổi trang bị khi đang ở trong Rift");
    if (slot === "mainHand") return this.toast("Luôn phải cầm một vũ khí");
    delete this.save.equipped[slot];
    this.sfx("ui");
    this.afterSaveChange();
  }

  /** Chọn loại vũ khí: cầm món mạnh nhất thuộc loại đó trong túi. */
  equipWeaponKind(kind: WeaponKind) {
    if (this.inRun) return;
    const cands = this.save.inventory.filter((i) => baseOf(i).weaponType === kind).sort((a, b) => itemPower(b) - itemPower(a));
    if (!cands.length) return this.toast("Chưa có vũ khí loại này");
    this.save.equipped.mainHand = cands[0].uid;
    this.sfx("pickup");
    this.afterSaveChange();
    this.world.player.emoteT = 1.2;
  }

  /** Mặc món mạnh nhất cho từng ô, giữ nguyên loại vũ khí đang dùng. */
  autoEquip(silent = false) {
    if (this.inRun) return this.toast("Không thể đổi trang bị khi đang ở trong Rift");
    const save = this.save;
    const eq = save.equipped;
    const kind = weaponKindOf(equippedItems(save.inventory, eq));
    let changed = 0;
    for (const slot of SLOTS) {
      if (slot === "offHand") {
        const main = eq.mainHand ? this.item(eq.mainHand) : null;
        if (main && baseOf(main).twoHanded) continue;
      }
      const best = save.inventory
        .filter((i) => baseOf(i).slot === slot && (slot !== "mainHand" || baseOf(i).weaponType === kind))
        .sort((a, b) => itemPower(b) - itemPower(a))[0];
      if (!best) continue;
      const cur = eq[slot] ? this.item(eq[slot] as string) : null;
      if (cur && itemPower(cur) >= itemPower(best)) continue;
      eq[slot] = best.uid;
      best.isNew = false;
      changed++;
    }
    if (!silent) {
      this.sfx(changed ? "pickup" : "ui");
      this.toast(changed ? `Đã thay ${changed} món mạnh hơn` : "Bạn đang mặc bộ mạnh nhất rồi", 2);
    }
    this.afterSaveChange();
    return changed;
  }

  enhance(uid: string) {
    if (this.inRun) return this.toast("Chỉ cường hoá được ở Trại");
    const it = this.item(uid);
    if (!it || !canEnhance(it)) return;
    const c = enhanceCost(it);
    if (this.save.gold < c.gold || this.save.shards < c.shards) return this.toast("Không đủ vàng hoặc Mảnh Rift");
    this.save.gold -= c.gold;
    this.save.shards -= c.shards;
    it.enh += 1;
    this.sfx("upgrade");
    this.toast(`${itemName(it)} — cường hoá thành công!`, 2);
    this.afterSaveChange();
  }

  fuse(uid: string) {
    if (this.inRun) return this.toast("Chỉ hợp nhất được ở Trại");
    const it = this.item(uid);
    if (!it || it.star >= MAX_STAR) return;
    const fodder = findFusionFodder(it, this.save.inventory, this.save.equipped);
    if (!fodder) return this.toast("Cần thêm một món cùng loại để hợp nhất");
    const cost = fusionCost(it);
    if (this.save.gold < cost) return this.toast("Không đủ vàng");
    this.save.gold -= cost;
    this.save.inventory.splice(this.save.inventory.indexOf(fodder), 1);
    it.star += 1;
    this.sfx("loot");
    this.toast(`${itemName(it)} lên ${it.star} sao!`, 2);
    this.afterSaveChange();
  }

  salvage(uid: string) {
    if (this.inRun) return this.toast("Chỉ phân giải được ở Trại");
    const it = this.item(uid);
    if (!it || Object.values(this.save.equipped).includes(uid)) return;
    const v = salvageValue(it);
    this.save.inventory.splice(this.save.inventory.indexOf(it), 1);
    this.save.gold += v.gold;
    this.save.shards += v.shards;
    this.sfx("coin");
    this.afterSaveChange();
  }

  /** Phân giải hàng loạt mọi món chưa mặc có độ hiếm ≤ maxRarity. */
  salvageAll(maxRarity: Rarity) {
    if (this.inRun) return;
    const worn = new Set(Object.values(this.save.equipped));
    const lim = RARITIES.indexOf(maxRarity);
    let n = 0;
    let gold = 0;
    let shards = 0;
    // giữ lại ít nhất một vũ khí mỗi loại để luôn chọn được
    const keep = new Set<string>();
    for (const kind of ["sword", "greatsword", "bow", "staff"] as WeaponKind[]) {
      const best = this.save.inventory.filter((i) => baseOf(i).weaponType === kind).sort((a, b) => itemPower(b) - itemPower(a))[0];
      if (best) keep.add(best.uid);
    }
    this.save.inventory = this.save.inventory.filter((it) => {
      if (worn.has(it.uid) || keep.has(it.uid) || RARITIES.indexOf(it.rarity) > lim) return true;
      const v = salvageValue(it);
      gold += v.gold;
      shards += v.shards;
      n++;
      return false;
    });
    if (!n) return this.toast("Không có món nào để phân giải");
    this.save.gold += gold;
    this.save.shards += shards;
    this.sfx("coin");
    this.toast(`Đã phân giải ${n} món: +${gold} vàng, +${shards} Mảnh Rift`);
    this.afterSaveChange();
  }

  markSeen() {
    let changed = false;
    for (const it of this.save.inventory) {
      if (it.isNew) {
        it.isNew = false;
        changed = true;
      }
    }
    if (changed) writeSave(this.save);
  }

  setCharacter(patch: Partial<Appearance>) {
    this.save.character = { ...this.save.character, ...patch };
    this.afterSaveChange();
  }

  setName(name: string) {
    this.save.name = name.trim().slice(0, 16) || "Lữ Khách";
    this.afterSaveChange();
  }

  setDifficulty(d: number) {
    if (d < 0 || d > this.save.difficultyUnlocked) return;
    this.save.difficulty = d;
    this.sfx("ui");
    writeSave(this.save);
    this.bump();
  }

  setSettings(patch: Partial<Settings>) {
    this.save.settings = { ...this.save.settings, ...patch };
    this.audio.setVolumes(this.save.settings.music, this.save.settings.sfx);
    this.world.fx.shakeEnabled = this.save.settings.shake;
    this.world.fx.numbersEnabled = this.save.settings.damageNumbers;
    writeSave(this.save);
    this.bump();
  }

  resetSave() {
    this.save = newSave();
    writeSave(this.save);
    this.world = this.makeHub();
    this.syncLook();
this.mini.clear();
    this.setUi({ scene: "hub", screen: "title", result: null, choices: null, boons: null, mini: null, rev: this.ui.rev + 1 });
  }

  /* --------------------------- hook kiểm thử ----------------------------- */

  /** Kiểm thử: làm việc người chơi hay làm giữa hai run — mặc đồ tốt nhất rồi dồn vàng cường hoá. */
  debugGearUp() {
    this.autoEquip(true);
    for (let guard = 0; guard < 80; guard++) {
      const worn = Object.values(equippedItems(this.save.inventory, this.save.equipped)) as Item[];
      const cands = worn.filter((it) => canEnhance(it)).sort((a, b) => enhanceCost(a).gold - enhanceCost(b).gold);
      const it = cands.find((c) => enhanceCost(c).gold <= this.save.gold && enhanceCost(c).shards <= this.save.shards);
      if (!it) break;
      const c = enhanceCost(it);
      this.save.gold -= c.gold;
      this.save.shards -= c.shards;
      it.enh += 1;
    }
    this.afterSaveChange();
  }

  /** Kiểm thử: vào thẳng wave n, kèm `picks` nâng cấp ngẫu nhiên để giống tiến trình thật. */
  debugJump(n: number, picks = Math.max(0, n - 1)) {
    this.startRun();
    const w = this.world;
    const run = w.run as RunState;
    w.enemies.length = 0;
    w.markers.length = 0;
    for (let i = 0; i < picks; i++) {
      const ch = rollUpgradeChoices(run, Math.max(1, Math.round(((i + 1) / Math.max(1, picks)) * (n - 1))), false);
      if (ch.length) applyUpgrade(run, ch[0]);
    }
    run.wavesCleared = n - 1;
    w.refreshStats(0);
    w.player.hp = w.player.stats.maxHp;
    w.startWave(n);
    this.bump();
  }

  debug() {
    const w = this.world;
    const p = w.player;
    return {
      screen: this.ui.screen,
      scene: this.ui.scene,
      phase: w.phase,
      wave: w.run?.wave ?? 0,
      cleared: w.run?.wavesCleared ?? 0,
      time: Math.round(w.run?.time ?? 0),
      hp: Math.round(p.hp),
      maxHp: p.stats.maxHp,
      shield: Math.round(p.shield),
      x: Math.round(p.x),
      y: Math.round(p.y),
      ult: Math.round(p.ult),
      enemies: w.enemies.filter((e) => !e.dead).length,
      boss: w.boss ? { key: w.boss.key, hp: Math.round(w.boss.hp), maxHp: Math.round(w.boss.maxHp), phase: w.boss.phase } : null,
      kills: w.run?.kills ?? 0,
      potions: w.run?.potions ?? 0,
      picks: w.run?.picks.length ?? 0,
      dmgTaken: Math.round(w.run?.damageTaken ?? 0),
      hits: w.run?.hitsTaken ?? 0,
      gold: w.run?.gold ?? this.save.gold,
      loot: w.run?.loot.length ?? 0,
      fps: Math.round(this.fps),
      level: this.save.level,
      inventory: this.save.inventory.length,
      weapon: p.stats.weapon,
      zones: w.zones.length,
      projectiles: w.projectiles.length,
      particles: w.fx.particles.length,
      result: this.ui.result ? { victory: this.ui.result.victory, wave: this.ui.result.wave, time: Math.round(this.ui.result.time) } : null,
      mini: this.ui.mini ? {
        id: this.ui.mini.id, tier: this.ui.mini.tier, phase: this.ui.mini.phase, started: this.mini.started,
        score: this.ui.mini.result?.score ?? null, rank: this.ui.mini.result?.rank ?? null,
      } : null,
    };
  }
}
