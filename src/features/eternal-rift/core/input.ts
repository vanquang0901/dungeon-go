/**
 * Input: gom bàn phím + chuột thành trạng thái theo frame (GDD 9.1).
 * Logic game chỉ đọc InputState nên có thể thay bằng autopilot khi kiểm thử.
 */

import type { MiniInput } from "../mini/types";

export interface InputState {
  moveX: number;
  moveY: number;
  /** Con trỏ trên màn hình (px CSS, gốc ở góc trái trên canvas). */
  mouseX: number;
  mouseY: number;
  /** Con trỏ quy ra toạ độ mặt đất, do renderer cập nhật mỗi frame. */
  aimX: number;
  aimY: number;
  attack: boolean;
  /** Các cờ "vừa bấm" trong frame này. */
  attackPressed: boolean;
  rmb: boolean;
  q: boolean;
  e: boolean;
  r: boolean;
  dash: boolean;
  potion: boolean;
  interact: boolean;
  /** Dùng bởi autopilot: nhắm thẳng theo toạ độ mặt đất thay cho chuột. */
  aimOverride: boolean;
}

export function emptyInput(): InputState {
  return {
    moveX: 0, moveY: 0, mouseX: 0, mouseY: 0, aimX: 0, aimY: 0,
    attack: false, attackPressed: false, rmb: false, q: false, e: false, r: false,
    dash: false, potion: false, interact: false, aimOverride: false,
  };
}

export type UiKey = "pause" | "tab" | "tabUp" | "inventory" | "character" | "board" | "journal" | "mute" | "1" | "2" | "3" | "enter" | "f";

export class Input {
  state: InputState = emptyInput();
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private mouseL = false;
  private mouseLPressed = false;
  private mouseRPressed = false;
  private mouseLReleased = false;
  private released = new Set<string>();
  private el: HTMLElement | null = null;
  private off: (() => void)[] = [];
  onUiKey: (key: UiKey) => void = () => {};
  /** Game đang nhận điều khiển nhân vật (không có menu che). */
  gameplayActive = () => true;

  attach(el: HTMLElement) {
    this.el = el;
    const on = <K extends keyof WindowEventMap>(
      target: Window | HTMLElement,
      type: K,
      fn: (e: WindowEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      target.addEventListener(type, fn as EventListener, opts);
      this.off.push(() => target.removeEventListener(type, fn as EventListener, opts));
    };

    on(window, "keydown", (e) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const code = e.code;
      if (code === "Tab") {
        e.preventDefault();
        if (!e.repeat) this.onUiKey("tab");
        return;
      }
      if (e.repeat) return;
      if (code === "Escape" || code === "KeyP") this.onUiKey("pause");
      else if (code === "KeyI") this.onUiKey("inventory");
      else if (code === "KeyC") this.onUiKey("character");
      else if (code === "KeyB") this.onUiKey("board");
      else if (code === "KeyN") this.onUiKey("journal");
      else if (code === "KeyM") this.onUiKey("mute");
      else if (code === "Enter") this.onUiKey("enter");
      else if (code === "KeyF") this.onUiKey("f");
      else if (code === "Digit1") this.onUiKey("1");
      else if (code === "Digit2") this.onUiKey("2");
      else if (code === "Digit3") this.onUiKey("3");
      if (code === "Space" || code.startsWith("Arrow")) e.preventDefault();
      this.keys.add(code);
      this.pressed.add(code);
    });
    on(window, "keyup", (e) => {
      if (e.code === "Tab") this.onUiKey("tabUp");
      if (this.keys.has(e.code)) this.released.add(e.code);
      this.keys.delete(e.code);
    });
    on(window, "blur", () => {
      this.keys.clear();
      this.mouseL = false;
    });
    on(el, "mousemove", (e) => this.track(e));
    on(el, "mousedown", (e) => {
      this.track(e);
      if (e.button === 0) {
        this.mouseL = true;
        this.mouseLPressed = true;
      } else if (e.button === 2) {
        this.mouseRPressed = true;
      }
    });
    on(window, "mouseup", (e) => {
      if (e.button === 0) {
        if (this.mouseL) this.mouseLReleased = true;
        this.mouseL = false;
      }
    });
    on(el, "contextmenu", (e) => e.preventDefault());
  }

  detach() {
    for (const f of this.off) f();
    this.off = [];
    this.el = null;
  }

  private track(e: MouseEvent) {
    if (!this.el) return;
    const r = this.el.getBoundingClientRect();
    this.state.mouseX = e.clientX - r.left;
    this.state.mouseY = e.clientY - r.top;
  }

  /** Gọi đầu mỗi frame: dựng InputState từ sự kiện đã gom. */
  poll(): InputState {
    const s = this.state;
    const k = this.keys;
    const active = this.gameplayActive();
    let mx = 0;
    let my = 0;
    if (active) {
      if (k.has("KeyA") || k.has("ArrowLeft")) mx -= 1;
      if (k.has("KeyD") || k.has("ArrowRight")) mx += 1;
      if (k.has("KeyW") || k.has("ArrowUp")) my -= 1;
      if (k.has("KeyS") || k.has("ArrowDown")) my += 1;
    }
    s.moveX = mx;
    s.moveY = my;
    s.attack = active && (this.mouseL || k.has("KeyJ"));
    s.attackPressed = active && (this.mouseLPressed || this.pressed.has("KeyJ"));
    s.rmb = active && (this.mouseRPressed || this.pressed.has("KeyK") || this.pressed.has("ShiftLeft"));
    s.q = active && this.pressed.has("KeyQ");
    s.e = active && this.pressed.has("KeyE");
    s.r = active && this.pressed.has("KeyR");
    s.dash = active && this.pressed.has("Space");
    s.potion = active && this.pressed.has("Digit1");
    s.interact = active && this.pressed.has("KeyF");
    s.aimOverride = false;
    this.pressed.clear();
    this.released.clear();
    this.mouseLPressed = false;
    this.mouseRPressed = false;
    this.mouseLReleased = false;
    return s;
  }

  /**
   * Input cho mini game: cùng nguồn sự kiện với `poll()` nhưng quy về toạ độ sân
   * khấu và giữ đủ cờ "vừa bấm / vừa nhả" mà các trò canh nhịp cần.
   */
  pollMini(out: MiniInput, toStage: (x: number, y: number) => { x: number; y: number }): MiniInput {
    const k = this.keys;
    const p = this.pressed;
    const m = toStage(this.state.mouseX, this.state.mouseY);
    out.mx = m.x;
    out.my = m.y;
    out.down = this.mouseL;
    out.downP = this.mouseLPressed;
    out.upP = this.mouseLReleased;
    out.rightP = this.mouseRPressed;
    out.moveX = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    out.moveY = (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0) - (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0);
    out.leftP = p.has("KeyA") || p.has("ArrowLeft");
    out.rightKeyP = p.has("KeyD") || p.has("ArrowRight");
    out.upKeyP = p.has("KeyW") || p.has("ArrowUp");
    out.downKeyP = p.has("KeyS") || p.has("ArrowDown");
    out.action = k.has("Space");
    out.actionP = p.has("Space");
    out.actionR = this.released.has("Space");
    out.altP = p.has("KeyE") || p.has("KeyF");
    out.alt2P = p.has("KeyQ") || p.has("ShiftLeft") || p.has("ShiftRight");
    out.num = 0;
    for (let i = 1; i <= 9; i++) if (p.has(`Digit${i}`)) out.num = i;
    out.pressed = p.size ? [...p] : [];
    this.pressed.clear();
    this.released.clear();
    this.mouseLPressed = false;
    this.mouseRPressed = false;
    this.mouseLReleased = false;
    return out;
  }

  /** Bỏ trạng thái giữ chuột khi mở menu để không tự đánh khi quay lại. */
  release() {
    this.mouseL = false;
    this.keys.clear();
    this.pressed.clear();
    this.released.clear();
    this.mouseLPressed = false;
    this.mouseRPressed = false;
    this.mouseLReleased = false;
  }
}
