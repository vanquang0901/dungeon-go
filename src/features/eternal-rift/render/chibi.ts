/**
 * Rig nhân vật chibi nhiều lớp, hiển thị theo 8 hướng (GDD 3.2 – 3.5).
 *
 * Nhân vật là sprite 2D dựng bằng code: mỗi lớp (Shadow, Body, Face, Eyes,
 * Hair_Back, Pants, Boots, Armor, Gloves, Hair_Front, Head_Equipment, Cape,
 * Main_Weapon, Offhand) là một hàm vẽ độc lập nhận hướng nhìn + pose. Thay một
 * món trang bị chỉ thay "look" của đúng lớp đó, không dựng lại nhân vật.
 *
 * Toạ độ cục bộ của rig: (r, f, h) = (sang phải nhân vật, ra trước mặt, cao).
 * Hàm chiếu P() đưa về màn hình theo hướng nhìn, nhờ vậy vũ khí luôn ở tay
 * phải, khiên luôn ở tay trái ở mọi hướng (không flip chi tiết bất đối xứng).
 */

import { clamp, ISO_Y, lerp, TAU } from "../core/math";
import {
  blobPath,
  type Ctx,
  darken,
  drawGlow,
  ellipsePath,
  groundShadow,
  ink,
  lighten,
  limb,
  mix,
  OUTLINE,
  polyPath,
  roundRectPath,
  sparkle,
  starPath,
} from "./draw";

/* --------------------------------- types --------------------------------- */

export interface Appearance {
  gender: "male" | "female";
  skin: string;
  hair: string;
  eyes: string;
}

export interface HeadLook {
  kind: "leaf_cap" | "feather_cap" | "witch_hat" | "iron_helm" | "crown";
  main: string;
  trim: string;
  accent: string;
}

export interface ArmorLook {
  kind: "shirt" | "tunic" | "coat" | "plate" | "robe";
  main: string;
  trim: string;
  accent: string;
  /** Màu áo choàng; bỏ trống nếu bộ giáp không có áo choàng. */
  cape?: string;
  pauldrons?: boolean;
}

export interface PantsLook {
  kind: "shorts" | "long" | "greaves";
  main: string;
  trim: string;
}

export interface GlovesLook {
  main: string;
  trim: string;
}

export interface BootsLook {
  main: string;
  trim: string;
  wings?: boolean;
}

export type WeaponKind = "sword" | "greatsword" | "bow" | "staff";

export interface WeaponLook {
  kind: WeaponKind;
  /** 0 = thường, 1 = tinh xảo, 2 = huyền thoại: đổi silhouette + ornament + VFX. */
  tier: 0 | 1 | 2;
  blade: string;
  trim: string;
  gem: string;
}

export interface OffhandLook {
  kind: "shield";
  tier: 0 | 1 | 2;
  main: string;
  trim: string;
  emblem: string;
}

export interface Outfit {
  head?: HeadLook | null;
  armor?: ArmorLook | null;
  pants?: PantsLook | null;
  gloves?: GlovesLook | null;
  boots?: BootsLook | null;
  weapon?: WeaponLook | null;
  offhand?: OffhandLook | null;
}

export type FaceKind =
  | "normal"
  | "blink"
  | "happy"
  | "hurt"
  | "dead"
  | "angry"
  | "shout"
  | "focus";

export type Vec3 = [number, number, number];

export interface Pose {
  /** Nhún thân trên (px, dương = lên). */
  bob: number;
  /** Độ cao nhảy của cả nhân vật. */
  lift: number;
  /** Ngả người ra trước theo hướng nhìn (px). */
  lean: number;
  /** Xoay cả người trên màn hình (rad), dùng cho ngã / lăn. */
  tilt: number;
  /** Xoay quanh trục đứng cộng thêm vào hướng nhìn (rad), dùng cho đòn xoay. */
  spin: number;
  squashX: number;
  squashY: number;
  handR: Vec3;
  handL: Vec3;
  /** [đưa ra trước, nhấc lên] */
  footR: [number, number];
  footL: [number, number];
  /** Hướng vũ khí trong hệ (r, f, h). */
  weaponDir: Vec3;
  /** Độ kéo dây cung 0..1. */
  draw: number;
  face: FaceKind;
  headTurn: number;
  headDip: number;
  /** Áo choàng / tóc bay 0..1. */
  flow: number;
}

export interface ChibiOpts {
  x: number;
  y: number;
  scale?: number;
  /** Hướng nhìn trên mặt đất (rad). 0 = Đông, PI/2 = Nam (về camera). */
  angle: number;
  pose: Pose;
  look: Appearance;
  outfit: Outfit;
  time: number;
  flash?: number;
  alpha?: number;
  shadow?: boolean;
  /** Màu phủ toàn thân (đóng băng, bóng mờ lướt...). */
  tint?: string;
  tintAmount?: number;
  /**
   * Vật cầm tay phải thay cho vũ khí (cần câu, cuốc, rìu, búa...). Vẽ dọc trục +x,
   * gốc toạ độ là điểm nắm, giống drawWeaponSprite. Dùng trong mini game ở Hub.
   */
  held?: (ctx: Ctx, C: (hex: string) => string) => void;
  /**
   * Nếu có, drawChibi ghi lại vị trí hai bàn tay trên màn hình (bỏ qua tilt) và góc
   * của vật cầm, để cảnh bên ngoài nối dây câu, mũi tên... vào đúng tay.
   */
  probe?: { rx: number; ry: number; lx: number; ly: number; ang: number; k: number };
}

/* ------------------------------- hằng số rig ------------------------------ */

const H_HIP = 19;
const H_SHOULDER = 38;
const H_HEAD = 56.5;
const HEAD_RX = 20.5;
const HEAD_RY = 18.5;
const LW = 2.3;

export const DEFAULT_ARMOR: ArmorLook = {
  kind: "shirt",
  main: "#f6ead8",
  trim: "#d9c3a5",
  accent: "#c98f5a",
};
export const DEFAULT_PANTS: PantsLook = {
  kind: "shorts",
  main: "#8f6b55",
  trim: "#6f4f40",
};
export const DEFAULT_BOOTS: BootsLook = { main: "#c79a6b", trim: "#a37548" };

export function restPose(): Pose {
  return {
    bob: 0,
    lift: 0,
    lean: 0,
    tilt: 0,
    spin: 0,
    squashX: 1,
    squashY: 1,
    handR: [12.5, 1.5, 23],
    handL: [-12.5, 1.5, 23],
    footR: [0, 0],
    footL: [0, 0],
    weaponDir: [0.5, 0.2, 0.84],
    draw: 0,
    face: "normal",
    headTurn: 0,
    headDip: 0,
    flow: 0,
  };
}

/** Góc quay của đầu so với camera: ép nhỏ ở hướng chéo để thấy rõ cả hai mắt. */
function headYaw(sa: number, ca: number) {
  const psi = Math.atan2(ca, sa); // 0 = nhìn camera
  const s = psi < 0 ? -1 : 1;
  const m = Math.abs(psi);
  const HALF = Math.PI / 2;
  const SIDE = 1.2; // ~69°
  if (m <= HALF) return s * Math.pow(m / HALF, 1.12) * SIDE;
  return s * lerp(SIDE, Math.PI, (m - HALF) / HALF);
}

/* ================================ nhân vật ================================ */

export function drawChibi(ctx: Ctx, o: ChibiOpts) {
  const { pose, look, outfit, time } = o;
  const scale = o.scale ?? 1;
  const flash = o.flash ?? 0;
  const tintAmt = o.tint ? (o.tintAmount ?? 0.5) : 0;
  const C = (hex: string) => {
    let c = hex;
    if (tintAmt > 0) c = mix(c, o.tint as string, tintAmt);
    if (flash > 0) c = mix(c, "#ffffff", flash);
    return c;
  };
  const OL = C(OUTLINE);

  const a = o.angle + pose.spin;
  const sa = Math.sin(a);
  const ca = Math.cos(a);
  /** Chiếu điểm cục bộ (r, f, h) ra màn hình: [x, y, độ sâu về phía camera]. */
  const P = (r: number, f: number, h: number): Vec3 => [
    -r * sa + f * ca,
    (r * ca + f * sa) * ISO_Y - h,
    r * ca + f * sa,
  ];

  const armor = outfit.armor ?? DEFAULT_ARMOR;
  const pants = outfit.pants ?? DEFAULT_PANTS;
  const boots = outfit.boots ?? DEFAULT_BOOTS;
  const gloves = outfit.gloves ?? null;
  const weapon = outfit.weapon ?? null;
  const offhand = outfit.offhand ?? null;
  const B = pose.bob;
  const ff = Math.abs(sa); // 1 = chính diện / sau lưng, 0 = nhìn ngang

  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  ctx.translate(o.x, o.y);
  if (o.shadow !== false) {
    const sh = 1 - clamp(pose.lift / 70, 0, 0.6);
    groundShadow(ctx, 0, 0, 17 * scale * sh, 7 * scale * sh, 0.28);
  }
  ctx.translate(0, -pose.lift * scale);
  ctx.scale(scale * pose.squashX, scale * pose.squashY);
  if (pose.tilt !== 0) {
    ctx.translate(0, -28);
    ctx.rotate(pose.tilt);
    ctx.translate(0, 28);
  }

  const items: { d: number; fn: () => void }[] = [];
  const add = (d: number, fn: () => void) => items.push({ d, fn });

  /* ------------------------------- thân ------------------------------- */
  const wTop = lerp(8.4, 10.6, ff);
  const wBot = lerp(10.2, 12.8, ff);
  const isLong = armor.kind === "coat" || armor.kind === "robe";
  const hemH = armor.kind === "robe" ? 9 : armor.kind === "coat" ? 14 : 17.5;
  const Pt = P(0, pose.lean * 0.6, 42.5 + B);
  const Pb = P(0, pose.lean * 0.1, hemH + B * 0.4);
  const frontX = ca; // vị trí đường giữa ngực: 0 = giữa, ±1 = mép
  const frontVisible = sa > -0.3;

  const torsoPath = () => {
    const sway = isLong ? Math.sin(time * 5) * pose.flow * 1.5 : 0;
    blobPath(
      ctx,
      [
        Pt[0] - wTop + 1,
        Pt[1] + 1,
        Pt[0],
        Pt[1] - 1.2,
        Pt[0] + wTop - 1,
        Pt[1] + 1,
        Pt[0] + wTop + 0.6,
        lerp(Pt[1], Pb[1], 0.45),
        Pb[0] + wBot + (isLong ? 1.5 : 0) + sway,
        Pb[1] - 1,
        Pb[0] + wBot * 0.5 + sway,
        Pb[1] + 2.2,
        Pb[0] - wBot * 0.5 + sway,
        Pb[1] + 2.2,
        Pb[0] - wBot - (isLong ? 1.5 : 0) + sway,
        Pb[1] - 1,
        Pt[0] - wTop - 0.6,
        lerp(Pt[1], Pb[1], 0.45),
      ],
      true,
      0.42,
    );
  };

  const drawTorso = () => {
    const main = C(armor.main);
    const trim = C(armor.trim);
    const acc = C(armor.accent);
    torsoPath();
    ink(ctx, main, LW, OL);
    ctx.save();
    torsoPath();
    ctx.clip();
    // bóng một bên thân
    ctx.fillStyle = C(darken(armor.main, 0.16));
    ctx.fillRect(Pt[0] - 20, Pt[1] - 4, 20 - wTop * 0.45 + frontX * 3, 60);
    const cx = Pt[0] + frontX * wTop * 0.85;
    const beltY = lerp(Pt[1], Pb[1], isLong ? 0.5 : 0.66);
    if (armor.kind === "plate") {
      // giáp ngực: mảng sáng + viền + tabard
      ctx.fillStyle = C(lighten(armor.main, 0.35));
      ctx.fillRect(Pt[0] - 3 + frontX * 2, Pt[1], 9, 9);
      ctx.fillStyle = trim;
      ctx.fillRect(Pt[0] - 20, beltY - 1.5, 40, 3.4);
      if (frontVisible) {
        ctx.fillStyle = acc;
        polyPath(ctx, [cx - 4.5, beltY + 1.5, cx + 4.5, beltY + 1.5, cx + 3.5, Pb[1] + 4, cx, Pb[1] + 1, cx - 3.5, Pb[1] + 4]);
        ctx.fill();
        ctx.fillStyle = C(lighten(armor.accent, 0.5));
        starPath(ctx, cx, Pt[1] + 9, 3.6, 1.6, 4);
        ctx.fill();
      }
    } else {
      // viền gấu áo
      if (armor.kind !== "shirt") {
        ctx.fillStyle = trim;
        ctx.fillRect(Pb[0] - 22, Pb[1] - 1.2, 44, 6);
      }
      if (frontVisible) {
        // nẹp giữa
        ctx.fillStyle = armor.kind === "shirt" ? C(darken(armor.main, 0.1)) : trim;
        ctx.fillRect(cx - (armor.kind === "coat" ? 2.6 : 2), Pt[1], armor.kind === "coat" ? 5.2 : 4, 60);
        ctx.strokeStyle = C(darken(armor.trim, 0.35));
        ctx.lineWidth = 1.1;
        ctx.lineCap = "round";
        if (armor.kind === "tunic") {
          // dây buộc chéo như hình tham chiếu
          for (let i = 0; i < 2; i++) {
            const y = Pt[1] + 5 + i * 3.6;
            ctx.beginPath();
            ctx.moveTo(cx - 1.8, y);
            ctx.lineTo(cx + 1.8, y + 2.2);
            ctx.moveTo(cx + 1.8, y);
            ctx.lineTo(cx - 1.8, y + 2.2);
            ctx.stroke();
          }
        } else if (armor.kind === "coat" || armor.kind === "robe") {
          // khuy cài ngang kiểu áo choàng
          ctx.strokeStyle = acc;
          ctx.lineWidth = 2;
          for (let i = 0; i < 2; i++) {
            const y = Pt[1] + 6.5 + i * 5;
            ctx.beginPath();
            ctx.moveTo(cx - 4.2, y);
            ctx.lineTo(cx + 4.2, y);
            ctx.stroke();
          }
        }
      }
      // thắt lưng
      if (armor.kind !== "shirt") {
        ctx.fillStyle = C(armor.kind === "robe" ? armor.accent : "#8a5a3c");
        ctx.fillRect(Pt[0] - 22, beltY - 1.6, 44, 3.6);
        ctx.strokeStyle = OL;
        ctx.lineWidth = 1;
        ctx.strokeRect(Pt[0] - 22, beltY - 1.6, 44, 3.6);
        if (frontVisible) {
          roundRectPath(ctx, cx - 2.6, beltY - 2.6, 5.2, 5.6, 1.4);
          ink(ctx, C("#f2c14e"), 1.1, OL);
        }
      }
    }
    ctx.restore();
    torsoPath();
    ink(ctx, null, LW, OL);
  };

  /* ------------------------------- chân ------------------------------- */
  const drawLeg = (side: 1 | -1, foot: [number, number]) => {
    const hip = P(side * 5.4, 0, H_HIP + B * 0.4);
    const ank = P(side * 5.6, foot[0], 5 + foot[1]);
    const pcol = C(pants.main);
    if (pants.kind === "shorts") {
      limb(ctx, hip[0], hip[1], ank[0], ank[1], 6.6, C(look.skin), LW, OL);
      const mx = lerp(hip[0], ank[0], 0.45);
      const my = lerp(hip[1], ank[1], 0.45);
      limb(ctx, hip[0], hip[1], mx, my, 8, pcol, LW, OL);
    } else {
      limb(ctx, hip[0], hip[1], ank[0], ank[1], 7.6, pcol, LW, OL);
      if (pants.kind === "greaves") {
        const mx = lerp(hip[0], ank[0], 0.55);
        const my = lerp(hip[1], ank[1], 0.55);
        limb(ctx, mx, my, ank[0], ank[1], 7.2, C(pants.trim), LW, OL);
      }
    }
    // giày: mũi giày hướng theo hướng nhìn
    const bx = ank[0] + ca * 2.4;
    const by = ank[1] + 2.6 + sa * 1;
    ellipsePath(ctx, bx, by, 6.3 - ff * 0.5, 4.7);
    ink(ctx, C(boots.main), LW, OL);
    ctx.save();
    ellipsePath(ctx, bx, by, 6.3 - ff * 0.5, 4.7);
    ctx.clip();
    ctx.fillStyle = C(darken(boots.main, 0.2));
    ctx.fillRect(bx - 8, by + 1.8, 16, 4);
    ctx.restore();
    // cổ giày
    roundRectPath(ctx, ank[0] - 4.9, ank[1] - 3.6, 9.8, 4.6, 2);
    ink(ctx, C(boots.trim), LW * 0.85, OL);
    if (boots.wings) {
      const wx = ank[0] - ca * 4.5 - (ff > 0.5 ? side * 4 : 0);
      ctx.save();
      ctx.translate(wx, ank[1] - 2);
      ctx.rotate(-0.5 + Math.sin(time * 9 + side) * 0.2);
      ellipsePath(ctx, -3 * (ca >= 0 ? 1 : -1), -2, 5, 2.4, ca >= 0 ? 0.5 : -0.5);
      ink(ctx, C("#ffffff"), 1.4, OL);
      ctx.restore();
    }
  };
  const dR = P(5.6, pose.footR[0], 0)[2];
  const dL = P(-5.6, pose.footL[0], 0)[2];
  add(-50 + dR * 0.01, () => drawLeg(1, pose.footR));
  add(-50 + dL * 0.01, () => drawLeg(-1, pose.footL));
  add(0, drawTorso);

  /* ---------------------------- áo choàng ---------------------------- */
  if (armor.cape) {
    const cape = armor.cape;
    const fl = pose.flow;
    const w1 = Math.sin(time * 6.2) * (1 + fl * 2.2);
    const w2 = Math.sin(time * 6.2 + 1.7) * (1 + fl * 2.2);
    const back = -4 - fl * 9;
    const drawCape = () => {
      const tl = P(-9.5, -3 + pose.lean * 0.5, 41 + B);
      const tr = P(9.5, -3 + pose.lean * 0.5, 41 + B);
      const br = P(13.5 + fl * 2, back + w1 * 0.6, 13 + fl * 6 + w2 * 0.5);
      const bm = P(0, back - 2 + w2 * 0.8, 10 + fl * 7);
      const bl = P(-13.5 - fl * 2, back + w2 * 0.6, 13 + fl * 6 + w1 * 0.5);
      const pts = [tl[0], tl[1], tr[0], tr[1], br[0] + w1 * 0.5, br[1], lerp(br[0], bm[0], 0.5), lerp(br[1], bm[1], 0.5) + 2.5, bm[0], bm[1], lerp(bl[0], bm[0], 0.5), lerp(bl[1], bm[1], 0.5) + 2.5, bl[0] + w2 * 0.5, bl[1]];
      blobPath(ctx, pts, true, 0.38);
      ink(ctx, C(cape), LW, OL);
      ctx.save();
      blobPath(ctx, pts, true, 0.38);
      ctx.clip();
      ctx.fillStyle = C(darken(cape, 0.2));
      ctx.fillRect(Math.min(tl[0], bl[0]) - 6, tl[1] - 4, Math.abs(tr[0] - tl[0]) * 0.42 + 8, 60);
      ctx.strokeStyle = C(darken(cape, 0.3));
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(lerp(tl[0], tr[0], 0.62), tl[1] + 6);
      ctx.lineTo(lerp(bm[0], br[0], 0.4), bm[1] - 3);
      ctx.stroke();
      ctx.restore();
    };
    add(sa > -0.3 ? -100 : 1, drawCape);
    // cổ áo choàng quấn quanh vai (thấy ở mọi hướng)
    add(3, () => {
      const y = Pt[1] + 1.5;
      const x = Pt[0];
      const w = wTop + 2.8;
      const dip = frontVisible ? 3.4 : 1.2;
      blobPath(ctx, [x - w, y - 2.2, x, y - 3.4, x + w, y - 2.2, x + w - 0.5, y + 2.6, x + frontX * 5, y + 2.4 + dip, x - w + 0.5, y + 2.6], true, 0.4);
      ink(ctx, C(lighten(cape, 0.12)), LW * 0.9, OL);
      if (frontVisible) {
        for (const s of [-1, 1]) {
          ellipsePath(ctx, x + frontX * 5 + s * 4.2, y + 2.4, 1.5, 1.5);
          ink(ctx, C("#f2c14e"), 0.9, OL);
        }
      }
    });
  }

  /* -------------------------------- tay ------------------------------- */
  const shR = P(wTop + 1.2, pose.lean * 0.6, H_SHOULDER + B);
  const shL = P(-(wTop + 1.2), pose.lean * 0.6, H_SHOULDER + B);
  const hR = P(pose.handR[0], pose.handR[1], pose.handR[2] + B);
  const hL = P(pose.handL[0], pose.handL[1], pose.handL[2] + B);
  const sleeve = C(armor.kind === "plate" ? armor.trim : armor.main);
  const handCol = C(gloves ? gloves.main : look.skin);

  const drawArm = (sh: Vec3, hand: Vec3, side: 1 | -1) => {
    const ex = lerp(sh[0], hand[0], 0.56);
    const ey = lerp(sh[1], hand[1], 0.56);
    limb(ctx, ex, ey, hand[0], hand[1], 5.4, gloves ? handCol : C(look.skin), LW, OL);
    limb(ctx, sh[0], sh[1], ex, ey, 7, sleeve, LW, OL);
    if (armor.kind !== "shirt" && armor.kind !== "plate") {
      // viền tay áo
      ellipsePath(ctx, ex, ey, 3.9, 3.9);
      ink(ctx, C(armor.trim), 1, OL);
    }
    ellipsePath(ctx, hand[0], hand[1], 4.5, 4.5);
    ink(ctx, handCol, LW, OL);
    if (gloves) {
      const cx = lerp(ex, hand[0], 0.55);
      const cy = lerp(ey, hand[1], 0.55);
      ellipsePath(ctx, cx, cy, 3.7, 3.7);
      ink(ctx, C(gloves.trim), 1.1, OL);
    }
    if (armor.pauldrons) {
      ellipsePath(ctx, sh[0] + side * (ff * 0.8), sh[1] - 1, 6.6, 5.2);
      ink(ctx, C(armor.accent), LW, OL);
      ellipsePath(ctx, sh[0] + side * (ff * 0.8) - 1.5, sh[1] - 2.6, 2.4, 1.4);
      ctx.fillStyle = C(lighten(armor.accent, 0.55));
      ctx.fill();
    }
  };
  const armDepth = (sh: Vec3, hand: Vec3) => 2 + sh[2] * 0.35 + hand[2] * 0.65;
  const dArmR = armDepth(shR, hR);
  const dArmL = armDepth(shL, hL);
  add(dArmR, () => drawArm(shR, hR, 1));
  add(dArmL, () => drawArm(shL, hL, -1));

  /* ------------------------------ vũ khí ------------------------------ */
  if (o.held) {
    const held = o.held;
    const wd = pose.weaponDir;
    const vx = -wd[0] * sa + wd[1] * ca;
    const vy = (wd[0] * ca + wd[1] * sa) * ISO_Y - wd[2];
    const vd = wd[0] * ca + wd[1] * sa;
    const ang = Math.atan2(vy, vx);
    const k = clamp(Math.hypot(vx, vy), 0.55, 1);
    add(dArmR + 0.5 + vd * 9, () => {
      ctx.save();
      ctx.translate(hR[0], hR[1]);
      ctx.rotate(ang);
      ctx.scale(k, 1);
      held(ctx, C);
      ctx.restore();
      ellipsePath(ctx, hR[0], hR[1], 4.3, 4.3);
      ink(ctx, handCol, LW, OL);
    });
  } else if (weapon) {
    if (weapon.kind === "bow") {
      // Cung cầm tay trái; xoay mặt cung ra phía màn hình để silhouette luôn rõ.
      const ang = Math.atan2(sa * 0.6, ca + 0.55 * sa);
      const pull = pose.draw;
      add(dArmL + 0.6, () => {
        ctx.save();
        ctx.translate(hL[0], hL[1]);
        ctx.rotate(ang);
        drawBow(ctx, weapon, C, pull, time);
        ctx.restore();
      });
    } else {
      const wd = pose.weaponDir;
      const vx = -wd[0] * sa + wd[1] * ca;
      const vy = (wd[0] * ca + wd[1] * sa) * ISO_Y - wd[2];
      const vd = wd[0] * ca + wd[1] * sa;
      const ang = Math.atan2(vy, vx);
      const k = clamp(Math.hypot(vx, vy), 0.55, 1);
      add(dArmR + 0.5 + vd * 9, () => {
        ctx.save();
        ctx.translate(hR[0], hR[1]);
        ctx.rotate(ang);
        ctx.scale(k, 1);
        drawWeaponSprite(ctx, weapon, C, time);
        ctx.restore();
        // bàn tay nắm chuôi vẽ đè lên
        ellipsePath(ctx, hR[0], hR[1], 4.3, 4.3);
        ink(ctx, handCol, LW, OL);
      });
    }
  }

  /* ------------------------------- khiên ------------------------------ */
  if (offhand && !o.held && (!weapon || weapon.kind === "sword" || weapon.kind === "staff")) {
    const n: Vec3 = [-0.75, 0.66, 0];
    const nd = n[0] * ca + n[1] * sa;
    const sc = P(pose.handL[0] - 2.2, pose.handL[1] + 2.6, pose.handL[2] + B + 1);
    add(dArmL + (nd > 0 ? 1.2 : -1.2), () => {
      ctx.save();
      ctx.translate(sc[0], sc[1]);
      ctx.scale(Math.max(0.34, Math.abs(nd)) * (nd >= 0 ? 1 : 1), 1);
      drawShieldSprite(ctx, offhand, C, nd >= 0, 0.78);
      ctx.restore();
    });
  }

  /* -------------------------------- đầu ------------------------------- */
  const th = headYaw(sa, ca) + pose.headTurn;
  const hp = P(0, pose.lean, H_HEAD + B);
  const hx = hp[0];
  const hy = hp[1] + pose.headDip;
  const longHair = look.gender === "female";
  if (longHair) {
    const behind = Math.cos(th) > 0.25;
    add(behind ? -90 : 5, () => drawLongHair(ctx, hx, hy, th, look, C, OL, time, pose.flow));
  }
  add(6, () => drawHead(ctx, hx, hy, th, look, pose.face, C, OL, time, outfit.head ?? null));

  items.sort((p, q) => p.d - q.d);
  for (const it of items) it.fn();

  if (o.probe) {
    const sx = scale * pose.squashX;
    const sy = scale * pose.squashY;
    const wd = pose.weaponDir;
    const vx = -wd[0] * sa + wd[1] * ca;
    const vy = (wd[0] * ca + wd[1] * sa) * ISO_Y - wd[2];
    o.probe.rx = o.x + hR[0] * sx;
    o.probe.ry = o.y - pose.lift * scale + hR[1] * sy;
    o.probe.lx = o.x + hL[0] * sx;
    o.probe.ly = o.y - pose.lift * scale + hL[1] * sy;
    o.probe.ang = Math.atan2(vy, vx);
    o.probe.k = clamp(Math.hypot(vx, vy), 0.55, 1);
  }

  // VFX của vũ khí bậc cao
  if (weapon && weapon.tier === 2 && !o.held) {
    const g = weapon.kind === "bow" ? hL : hR;
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, g[0], g[1] - 6, 26 + Math.sin(time * 4) * 3, weapon.gem, 0.35);
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.restore();
}

/* ================================== đầu ================================== */

function drawHead(
  ctx: Ctx,
  hx: number,
  hy: number,
  th: number,
  look: Appearance,
  face: FaceKind,
  C: (h: string) => string,
  OL: string,
  time: number,
  hat: HeadLook | null,
) {
  const sT = Math.sin(th);
  const cT = Math.cos(th);
  const skin = C(look.skin);
  const hair = C(look.hair);
  const hairDark = C(darken(look.hair, 0.22));
  const hairLight = C(lighten(look.hair, 0.38));
  const female = look.gender === "female";
  const helm = hat?.kind === "iron_helm";

  // 0. da đầu
  ellipsePath(ctx, hx, hy, HEAD_RX, HEAD_RY);
  ink(ctx, skin, LW, OL);

  // 1. khối tóc phủ quanh đầu
  const back = Math.max(0, -cT); // 1 = nhìn từ sau
  const shift = -sT * 2.6;
  // Tóc nữ ôm trọn hai bên má xuống tới cằm; tóc nam chỉ tới ngang tai.
  const hairBottom = female ? HEAD_RY - 1.2 : lerp(6.5, HEAD_RY - 1.5, back);
  const tufts = female
    ? [0.0, 0.5, 0.2, 0.9, 0.25, 0.7, 0.2, 0.5, 0.0]
    : [0.9, 0.2, 1.0, 0.25, 1.3, 0.3, 1.0, 0.2, 0.9];
  const pts: number[] = [];
  const N = tufts.length;
  for (let i = 0; i < N; i++) {
    // quét từ mép trái (dưới) vòng qua đỉnh đầu tới mép phải
    const u = i / (N - 1);
    const phi = Math.PI * (1.12 - 1.24 * u);
    const tip = tufts[i];
    const bulge = 1 + Math.max(0, -Math.cos(phi) * sT) * 0.14;
    const rx = (HEAD_RX + (female ? 1.6 : 2.6) + tip * (female ? 1.2 : 3.2)) * bulge;
    const ry = HEAD_RY + (female ? 2.8 : 3.4) + tip * (female ? 1.4 : 3.4);
    pts.push(hx + shift + Math.cos(phi) * rx, hy + 1 - Math.sin(phi) * ry);
    if (i < N - 1) {
      const phi2 = Math.PI * (1.12 - 1.24 * (u + 0.5 / (N - 1)));
      const rx2 = (HEAD_RX + 1.6) * bulge;
      const ry2 = HEAD_RY + 2.2;
      pts.push(hx + shift + Math.cos(phi2) * rx2, hy + 1 - Math.sin(phi2) * ry2);
    }
  }
  // mép dưới của tóc (tóc mai hai bên, gáy khi nhìn từ sau)
  pts.push(hx + shift + HEAD_RX - 1.5 - back * 3, hy + hairBottom);
  if (back > 0.3) pts.push(hx + shift, hy + hairBottom + 2.5);
  pts.push(hx + shift - HEAD_RX + 1.5 + back * 3, hy + hairBottom);
  if (!helm) {
    if (female) blobPath(ctx, pts, true, 0.5);
    else polyPath(ctx, pts);
    ink(ctx, hair, LW, OL);
  }

  // 2. cửa sổ khuôn mặt vẽ đè lên tóc
  const faceVisible = cT > -0.12;
  const Rf = HEAD_RX * 0.9;
  if (faceVisible) {
    const fcx = hx + sT * Rf * 0.7;
    const w = (female ? 15 : 15.6) * Math.pow(Math.max(0.2, cT), 0.7);
    const top = hy - 9.5;
    const locks = Math.max(2, Math.min(female ? 4 : 5, Math.round((2 * w) / 6.2)));
    const fr: number[] = [];
    for (let i = 0; i <= locks; i++) {
      const x = fcx - w + (2 * w * i) / locks;
      fr.push(x, top - (female ? 0.5 : 1.5));
      if (i < locks) {
        const mid = i === Math.floor(locks / 2);
        const xm = x + w / locks + (female ? 0 : (i % 2 ? 1.2 : -1));
        fr.push(xm, top + (female ? 5.5 : mid ? 8.5 : 5.8 + (i % 2) * 1.6));
      }
    }
    // mép tóc mai: xiên ra ngoài khi xuống dưới để tóc trông như vuốt ra sau
    const slant = 3.2 + Math.abs(sT) * 3.4;
    ctx.save();
    ellipsePath(ctx, hx, hy, HEAD_RX - 0.6, HEAD_RY - 0.6);
    ctx.clip();
    if (!helm) {
      ctx.beginPath();
      ctx.moveTo(fcx - w - slant - 6, hy + 40);
      ctx.lineTo(fcx - w - slant - 1.5, hy + 12);
      ctx.quadraticCurveTo(fcx - w - slant * 0.2, hy + 3, fr[0], fr[1]);
      if (female) {
        for (let i = 2; i < fr.length; i += 4) {
          ctx.quadraticCurveTo(fr[i], fr[i + 1] + 3.5, fr[i + 2], fr[i + 3]);
        }
      } else {
        for (let i = 2; i < fr.length; i += 2) ctx.lineTo(fr[i], fr[i + 1]);
      }
      ctx.quadraticCurveTo(fcx + w + slant * 0.2, hy + 3, fcx + w + slant + 1.5, hy + 12);
      ctx.lineTo(fcx + w + slant + 6, hy + 40);
      ctx.closePath();
      ctx.fillStyle = skin;
      ctx.fill();
      ctx.lineWidth = 1.9;
      ctx.strokeStyle = OL;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
    // má bóng nhẹ phía dưới
    ctx.fillStyle = C(mix(look.skin, "#f2a88f", 0.35));
    ellipsePath(ctx, fcx, hy + HEAD_RY + 4, 16, 8);
    ctx.fill();
    drawFace(ctx, hx, hy, th, Rf, look, face, C, OL, time);
    ctx.restore();
    // viền cằm / má
    ctx.save();
    ctx.beginPath();
    ctx.rect(fcx - w - slant - 1, hy + 5.5, (w + slant + 1) * 2, 40);
    ctx.clip();
    ellipsePath(ctx, hx, hy, HEAD_RX, HEAD_RY);
    ink(ctx, null, LW, OL);
    ctx.restore();
  }

  if (!helm) {
    // vệt sáng trên tóc
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = hairLight;
    ctx.lineWidth = 2.6;
    const gy = hy - HEAD_RY * 0.78;
    const gx = hx + shift + sT * 5;
    ctx.beginPath();
    ctx.moveTo(gx - 10, gy + 3.2);
    ctx.quadraticCurveTo(gx - 5, gy - 0.5, gx - 1, gy - 0.6);
    ctx.moveTo(gx + 3, gy - 0.4);
    ctx.quadraticCurveTo(gx + 6.5, gy, gx + 9, gy + 2.2);
    ctx.stroke();
    if (back > 0.3) {
      // vài lọn tóc phía sau gáy
      ctx.strokeStyle = hairDark;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const s of [-7, 0, 7]) {
        ctx.moveTo(hx + shift + s, hy - 3);
        ctx.quadraticCurveTo(hx + shift + s * 1.25, hy + 6, hx + shift + s * 1.1, hy + hairBottom - 2);
      }
      ctx.stroke();
    }
    ctx.restore();
    if (!female) {
      // chỏm tóc dựng (ahoge)
      const ax = hx + shift + sT * 3 - 1;
      const ay = hy - HEAD_RY - 5;
      ctx.beginPath();
      ctx.moveTo(ax - 2.5, ay + 3);
      ctx.quadraticCurveTo(ax - 1, ay - 5, ax + 5.5 + Math.sin(time * 3) * 0.8, ay - 5.5);
      ctx.quadraticCurveTo(ax + 2.5, ay - 1.5, ax + 2.2, ay + 3.2);
      ink(ctx, hair, 1.9, OL);
    }
    if (female && !hat) drawRibbon(ctx, hx + shift - sT * 9 + (cT > 0 ? 12.5 : 0), hy - HEAD_RY - 1 + back * 6, C, OL, back > 0.3 ? 1.25 : 0.95);
    if (female && faceVisible && Math.abs(sT) < 0.62) {
      // hai lọn tóc mai dài ôm má
      const fcx = hx + sT * Rf * 0.7;
      const w = 15 * Math.pow(Math.max(0.2, cT), 0.7);
      for (const s of [-1, 1]) {
        const lx = fcx + s * (w + 0.4);
        if (Math.abs(lx - hx) > HEAD_RX + 1) continue;
        ctx.beginPath();
        ctx.moveTo(lx - 2.6, hy - 6);
        ctx.quadraticCurveTo(lx - 3.4 * s - 1, hy + 6, lx + s * 0.6, hy + 15 + Math.sin(time * 3 + s) * 0.6);
        ctx.quadraticCurveTo(lx + 3.4, hy + 6, lx + 2.6, hy - 6);
        ink(ctx, hair, 1.8, OL);
      }
    }
  }

  if (hat) drawHat(ctx, hx, hy, th, hat, C, OL, time);
}

function drawRibbon(
  ctx: Ctx,
  x: number,
  y: number,
  C: (h: string) => string,
  OL: string,
  s: number,
) {
  const col = C("#ff8fa8");
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.rotate(0.35);
  for (const k of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(k * 5, -7.5, k * 10.5, -4.5);
    ctx.quadraticCurveTo(k * 9, 0, k * 10.5, 4.5);
    ctx.quadraticCurveTo(k * 5, 5.5, 0, 0);
    ink(ctx, col, 1.7, OL);
  }
  ellipsePath(ctx, 0, 0, 2.7, 2.7);
  ink(ctx, C("#ffc2d0"), 1.5, OL);
  ctx.restore();
}

function drawLongHair(
  ctx: Ctx,
  hx: number,
  hy: number,
  th: number,
  look: Appearance,
  C: (h: string) => string,
  OL: string,
  time: number,
  flow: number,
) {
  const sT = Math.sin(th);
  const sway = Math.sin(time * 4.4) * (0.8 + flow * 2.4);
  const back = -sT * (5 + flow * 8);
  const top = hy - 2;
  const len = 35;
  const w = HEAD_RX - 0.5;
  const w2 = HEAD_RX - 5.5;
  const pts = [
    hx - w, top,
    hx + w, top,
    hx + w + 0.5 + back * 0.35, top + len * 0.45,
    hx + w2 + back + sway, top + len - 4,
    hx + w2 * 0.5 + back + sway, top + len + 1.5,
    hx + back + sway * 0.8, top + len - 2.5,
    hx - w2 * 0.5 + back + sway, top + len + 1.5,
    hx - w2 + back + sway, top + len - 4,
    hx - w - 0.5 + back * 0.35, top + len * 0.45,
  ];
  blobPath(ctx, pts, true, 0.4);
  ink(ctx, C(darken(look.hair, 0.1)), LW, OL);
  ctx.save();
  ctx.strokeStyle = C(darken(look.hair, 0.3));
  ctx.lineWidth = 1.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const s of [-0.45, 0.1, 0.55]) {
    ctx.moveTo(hx + w * s, top + 18);
    ctx.quadraticCurveTo(hx + w * s + back * 0.5, top + 28, hx + w * s + back + sway, top + len - 5);
  }
  ctx.stroke();
  ctx.restore();
}

function drawFace(
  ctx: Ctx,
  hx: number,
  hy: number,
  th: number,
  Rf: number,
  look: Appearance,
  face: FaceKind,
  C: (h: string) => string,
  OL: string,
  time: number,
) {
  const eyeY = hy + 4;
  const blinkNow = face === "blink" || (face === "normal" && (time * 0.37) % 1 > 0.965);
  for (const s of [-1, 1]) {
    const ang = th + s * 0.43;
    const c = Math.cos(ang);
    if (c < 0.18) continue;
    const ex = hx + Math.sin(ang) * Rf * 0.98;
    const rx = 5 * Math.pow(c, 0.85);
    const ry = 6.9;
    // má hồng
    const bang = th + s * 0.66;
    const bc = Math.cos(bang);
    if (bc > 0.25) {
      ctx.fillStyle = "rgba(255,128,128,0.42)";
      ellipsePath(ctx, hx + Math.sin(bang) * Rf, eyeY + 7.6, 4.4 * bc, 2.5);
      ctx.fill();
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (face === "happy" || blinkNow) {
      ctx.beginPath();
      if (face === "happy") {
        ctx.moveTo(ex - rx, eyeY + 2);
        ctx.quadraticCurveTo(ex, eyeY - 5.5, ex + rx, eyeY + 2);
      } else {
        ctx.moveTo(ex - rx, eyeY + 1);
        ctx.quadraticCurveTo(ex, eyeY + 4, ex + rx, eyeY + 1);
      }
      ctx.strokeStyle = OL;
      ctx.lineWidth = 2.3;
      ctx.stroke();
      continue;
    }
    if (face === "hurt") {
      ctx.beginPath();
      ctx.moveTo(ex - s * rx, eyeY - 3.5);
      ctx.lineTo(ex + s * rx * 0.7, eyeY);
      ctx.lineTo(ex - s * rx, eyeY + 3.5);
      ctx.strokeStyle = OL;
      ctx.lineWidth = 2.3;
      ctx.stroke();
      continue;
    }
    if (face === "dead") {
      ctx.beginPath();
      ctx.moveTo(ex - rx * 0.8, eyeY - 3.5);
      ctx.lineTo(ex + rx * 0.8, eyeY + 3.5);
      ctx.moveTo(ex + rx * 0.8, eyeY - 3.5);
      ctx.lineTo(ex - rx * 0.8, eyeY + 3.5);
      ctx.strokeStyle = OL;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      continue;
    }
    const squint = face === "angry" || face === "shout" || face === "focus" ? 0.86 : 1;
    // viền mắt + mi trên
    ellipsePath(ctx, ex, eyeY, rx + 1.1, ry * squint + 1.1);
    ctx.fillStyle = OL;
    ctx.fill();
    // mống mắt
    const g = ctx.createLinearGradient(0, eyeY - ry, 0, eyeY + ry);
    g.addColorStop(0, C(darken(look.eyes, 0.42)));
    g.addColorStop(0.55, C(look.eyes));
    g.addColorStop(1, C(lighten(look.eyes, 0.55)));
    ellipsePath(ctx, ex, eyeY + 0.5, rx, ry * squint - 0.3);
    ctx.fillStyle = g;
    ctx.fill();
    // con ngươi
    ellipsePath(ctx, ex, eyeY - 0.4, rx * 0.5, ry * 0.5 * squint);
    ctx.fillStyle = C(darken(look.eyes, 0.72));
    ctx.fill();
    // highlight
    ctx.fillStyle = "#ffffff";
    ellipsePath(ctx, ex - rx * 0.32, eyeY - ry * 0.42 * squint, rx * 0.42, rx * 0.46);
    ctx.fill();
    ellipsePath(ctx, ex + rx * 0.38, eyeY + ry * 0.38 * squint, rx * 0.2, rx * 0.22);
    ctx.fill();
    // lông mày: đầu trong hạ thấp khi tức giận
    const browY = eyeY - ry - 3.4;
    const tiltB = face === "angry" || face === "shout" ? 2.6 : face === "focus" ? 1.4 : -0.6;
    ctx.beginPath();
    ctx.moveTo(ex + s * rx * 0.95, browY - tiltB * 0.5);
    ctx.lineTo(ex - s * rx * 0.75, browY + tiltB * 0.5);
    ctx.strokeStyle = C(darken(look.hair, 0.3));
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  // miệng
  const cT = Math.cos(th);
  if (cT > 0.1) {
    const mx = hx + Math.sin(th) * Rf * 0.96;
    const my = hy + 12.4;
    const mw = 3.4 * cT;
    ctx.lineCap = "round";
    if (face === "happy" || face === "shout") {
      const mh = face === "shout" ? 4.6 : 4.2;
      ctx.beginPath();
      ctx.moveTo(mx - mw * 1.25, my - 1.2);
      ctx.quadraticCurveTo(mx, my + mh * 2, mx + mw * 1.25, my - 1.2);
      ctx.closePath();
      ink(ctx, C("#b5434f"), 1.4, OL);
      ctx.fillStyle = C("#ff9aa5");
      ellipsePath(ctx, mx, my + mh * 0.62, mw * 0.6, 1.4);
      ctx.fill();
    } else if (face === "hurt" || face === "dead") {
      ctx.beginPath();
      ctx.moveTo(mx - mw, my + 1.5);
      ctx.quadraticCurveTo(mx - mw * 0.4, my - 1.5, mx, my + 1);
      ctx.quadraticCurveTo(mx + mw * 0.4, my + 3, mx + mw, my);
      ctx.strokeStyle = OL;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (face === "angry" || face === "focus") {
      ctx.beginPath();
      ctx.moveTo(mx - mw * 0.8, my + 1.2);
      ctx.lineTo(mx + mw * 0.8, my + 0.4);
      ctx.strokeStyle = OL;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(mx - mw, my - 0.4);
      ctx.quadraticCurveTo(mx, my + 3.4, mx + mw, my - 0.4);
      ctx.strokeStyle = OL;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}

/* ============================== trang bị đầu ============================== */

export function drawHat(
  ctx: Ctx,
  hx: number,
  hy: number,
  th: number,
  hat: HeadLook,
  C: (h: string) => string,
  OL: string,
  time: number,
) {
  const sT = Math.sin(th);
  const cT = Math.cos(th);
  const main = C(hat.main);
  const trim = C(hat.trim);
  const acc = C(hat.accent);
  const topY = hy - HEAD_RY;
  const sway = Math.sin(time * 3.2) * 0.8;

  switch (hat.kind) {
    case "witch_hat": {
      const by = hy - 9.5;
      // chóp nón cong về phía sau
      const tipX = hx - sT * 9 + 10 + sway;
      const tipY = topY - 30;
      ctx.beginPath();
      ctx.moveTo(hx - 15.5, by - 1);
      ctx.quadraticCurveTo(hx - 9, topY - 14, hx + 1, topY - 20);
      ctx.quadraticCurveTo(tipX - 6, tipY - 3, tipX + 3, tipY + 3);
      ctx.quadraticCurveTo(tipX - 2, tipY + 5, hx + 9, topY - 8);
      ctx.quadraticCurveTo(hx + 14, topY - 2, hx + 15.5, by - 1);
      ctx.closePath();
      ink(ctx, main, LW, OL);
      // vành nón
      ellipsePath(ctx, hx, by, 30, 8.6, -0.05);
      ink(ctx, main, LW, OL);
      ctx.save();
      ellipsePath(ctx, hx, by, 30, 8.6, -0.05);
      ctx.clip();
      ctx.fillStyle = C(darken(hat.main, 0.18));
      ctx.fillRect(hx - 32, by + 2.5, 64, 10);
      ctx.restore();
      // thân nón che phần giữa vành
      ctx.beginPath();
      ctx.moveTo(hx - 15.5, by - 1);
      ctx.quadraticCurveTo(hx - 10, topY - 12, hx - 2, topY - 17);
      ctx.lineTo(hx + 9, topY - 8);
      ctx.quadraticCurveTo(hx + 14, topY - 2, hx + 15.5, by - 1);
      ctx.quadraticCurveTo(hx, by + 4.5, hx - 15.5, by - 1);
      ctx.closePath();
      ctx.fillStyle = main;
      ctx.fill();
      // dải băng
      ctx.beginPath();
      ctx.moveTo(hx - 15.6, by - 1.4);
      ctx.quadraticCurveTo(hx, by + 4.2, hx + 15.6, by - 1.4);
      ctx.lineTo(hx + 14, by - 6.4);
      ctx.quadraticCurveTo(hx, by - 1.4, hx - 14, by - 6.4);
      ctx.closePath();
      ink(ctx, trim, 1.5, OL);
      // hoa
      if (cT > -0.3) {
        const fx = hx + sT * 12 + 5;
        const fy = by - 3;
        ctx.fillStyle = acc;
        for (let i = 0; i < 5; i++) {
          const an = (i / 5) * TAU + 0.3;
          ellipsePath(ctx, fx + Math.cos(an) * 3, fy + Math.sin(an) * 3, 2.5, 2.5);
          ink(ctx, acc, 1.1, OL);
        }
        ellipsePath(ctx, fx, fy, 1.9, 1.9);
        ink(ctx, C("#ffe9a8"), 1, OL);
      }
      break;
    }
    case "feather_cap": {
      const by = hy - 10;
      // lông vũ
      const fx = hx - sT * 6 + 12;
      ctx.save();
      ctx.translate(fx, topY - 6);
      ctx.rotate(0.35 + sway * 0.05);
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.quadraticCurveTo(4, -14, 15, -20);
      ctx.quadraticCurveTo(17, -9, 6, 3);
      ctx.closePath();
      ink(ctx, acc, 1.8, OL);
      ctx.beginPath();
      ctx.moveTo(1.5, 1);
      ctx.quadraticCurveTo(7, -9, 13.5, -17);
      ctx.strokeStyle = C(darken(hat.accent, 0.3));
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
      // chóp mũ thấp
      ctx.beginPath();
      ctx.moveTo(hx - 15, by);
      ctx.quadraticCurveTo(hx - 15, topY - 12, hx - 1, topY - 13);
      ctx.quadraticCurveTo(hx + 15, topY - 12, hx + 15, by);
      ctx.closePath();
      ink(ctx, main, LW, OL);
      ellipsePath(ctx, hx, by, 28, 7.8, 0.04);
      ink(ctx, main, LW, OL);
      ctx.beginPath();
      ctx.moveTo(hx - 15, by - 0.5);
      ctx.quadraticCurveTo(hx - 15, topY - 11, hx - 1, topY - 12);
      ctx.quadraticCurveTo(hx + 15, topY - 11, hx + 15, by - 0.5);
      ctx.quadraticCurveTo(hx, by + 4.5, hx - 15, by - 0.5);
      ctx.fillStyle = main;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(hx - 15.2, by - 1);
      ctx.quadraticCurveTo(hx, by + 4.4, hx + 15.2, by - 1);
      ctx.lineTo(hx + 14.4, by - 5.4);
      ctx.quadraticCurveTo(hx, by - 0.6, hx - 14.4, by - 5.4);
      ctx.closePath();
      ink(ctx, trim, 1.5, OL);
      if (cT > -0.3) {
        // huy hiệu trái tim
        const gx = hx + sT * 11 + 4;
        const gy = by - 2.4;
        ctx.beginPath();
        ctx.moveTo(gx, gy + 3);
        ctx.bezierCurveTo(gx - 5, gy - 1, gx - 2, gy - 4.5, gx, gy - 1.6);
        ctx.bezierCurveTo(gx + 2, gy - 4.5, gx + 5, gy - 1, gx, gy + 3);
        ink(ctx, C("#ff7f8f"), 1.1, OL);
      }
      break;
    }
    case "leaf_cap": {
      const by = hy - 8.5;
      // đuôi mũ rủ về sau
      const tx = hx - sT * 16 - (Math.abs(sT) < 0.3 ? 15 : 0);
      ctx.beginPath();
      ctx.moveTo(hx - sT * 4 - 6, topY - 5);
      ctx.quadraticCurveTo(tx - 6, topY - 12 + sway, tx - 4, topY + 8 + sway);
      ctx.quadraticCurveTo(tx + 4, topY + 2, hx - sT * 4 + 7, topY - 3);
      ctx.closePath();
      ink(ctx, main, LW, OL);
      ctx.beginPath();
      ctx.moveTo(hx - HEAD_RX - 1, by);
      ctx.quadraticCurveTo(hx - 18, topY - 8, hx, topY - 8.5);
      ctx.quadraticCurveTo(hx + 18, topY - 8, hx + HEAD_RX + 1, by);
      ctx.quadraticCurveTo(hx, by + 5.5, hx - HEAD_RX - 1, by);
      ctx.closePath();
      ink(ctx, main, LW, OL);
      ctx.beginPath();
      ctx.moveTo(hx - HEAD_RX - 1.4, by - 0.4);
      ctx.quadraticCurveTo(hx, by + 5.4, hx + HEAD_RX + 1.4, by - 0.4);
      ctx.lineTo(hx + HEAD_RX - 0.6, by - 5);
      ctx.quadraticCurveTo(hx, by + 0.6, hx - HEAD_RX + 0.6, by - 5);
      ctx.closePath();
      ink(ctx, trim, 1.5, OL);
      // chiếc lá cài
      const lx = hx + sT * 9 + 8;
      ctx.save();
      ctx.translate(lx, by - 6);
      ctx.rotate(-0.7);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(6, -7, 13, -1);
      ctx.quadraticCurveTo(6, 4.5, 0, 0);
      ink(ctx, acc, 1.5, OL);
      ctx.restore();
      break;
    }
    case "iron_helm": {
      const by = hy + 2.5;
      ctx.beginPath();
      ctx.moveTo(hx - HEAD_RX - 2.2, by);
      ctx.quadraticCurveTo(hx - HEAD_RX - 3.4, topY - 5.4, hx, topY - 6.2);
      ctx.quadraticCurveTo(hx + HEAD_RX + 3.4, topY - 5.4, hx + HEAD_RX + 2.2, by);
      if (cT > -0.12) {
        // khoét phần mặt
        const fcx = hx + sT * HEAD_RX * 0.62;
        const w = 14.4 * Math.pow(Math.max(0.2, cT), 0.7);
        const r = Math.min(hx + HEAD_RX + 2.2, fcx + w);
        const l = Math.max(hx - HEAD_RX - 2.2, fcx - w);
        ctx.lineTo(r, by);
        ctx.lineTo(r, hy - 3.5);
        ctx.quadraticCurveTo(fcx, hy - 8.5, l, hy - 3.5);
        ctx.lineTo(l, by);
      } else {
        ctx.quadraticCurveTo(hx, by + 9, hx - HEAD_RX - 2.2, by);
      }
      ctx.closePath();
      ink(ctx, main, LW, OL);
      // sống mũ + vành
      ctx.strokeStyle = trim;
      ctx.lineWidth = 3.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(hx - sT * 3, topY - 5);
      ctx.quadraticCurveTo(hx + sT * 12, topY + 2, hx + sT * 16, hy - 7);
      ctx.stroke();
      ctx.fillStyle = C(lighten(hat.main, 0.5));
      ellipsePath(ctx, hx - 9 - sT * 2, topY + 2.5, 4, 2.2, -0.5);
      ctx.fill();
      // đinh tán
      for (const s of [-1, 1]) {
        ellipsePath(ctx, hx + s * (HEAD_RX - 1) * Math.max(0.3, Math.abs(cT)) + sT * 3, hy - 1, 1.7, 1.7);
        ink(ctx, acc, 1, OL);
      }
      break;
    }
    case "crown": {
      const by = topY - 0.5;
      const w = 12.5;
      ctx.beginPath();
      ctx.moveTo(hx - w, by + 3);
      ctx.lineTo(hx - w - 1.5, by - 9);
      ctx.lineTo(hx - w * 0.5, by - 3.4);
      ctx.lineTo(hx, by - 12.5);
      ctx.lineTo(hx + w * 0.5, by - 3.4);
      ctx.lineTo(hx + w + 1.5, by - 9);
      ctx.lineTo(hx + w, by + 3);
      ctx.quadraticCurveTo(hx, by + 6.5, hx - w, by + 3);
      ctx.closePath();
      ink(ctx, main, LW, OL);
      ctx.beginPath();
      ctx.moveTo(hx - w, by + 3);
      ctx.quadraticCurveTo(hx, by + 6.5, hx + w, by + 3);
      ctx.lineTo(hx + w - 0.4, by - 0.5);
      ctx.quadraticCurveTo(hx, by + 3, hx - w + 0.4, by - 0.5);
      ctx.closePath();
      ink(ctx, trim, 1.3, OL);
      ellipsePath(ctx, hx + sT * 6, by + 1.8, 2.3, 2.3);
      ink(ctx, acc, 1.1, OL);
      for (const px of [-w - 1.5, 0, w + 1.5]) {
        ellipsePath(ctx, hx + px, by - (px === 0 ? 13.5 : 10), 1.9, 1.9);
        ink(ctx, acc, 1, OL);
      }
      sparkle(ctx, hx + 6 + sway, by - 14, 3.2 + Math.sin(time * 5) * 1, "#fff8d8");
      break;
    }
  }
}

/* ================================ vũ khí ================================= */

/**
 * Vẽ vũ khí cận chiến / trượng dọc theo trục +x, gốc toạ độ là điểm nắm (grip).
 * Dùng chung cho sprite cầm tay lẫn icon.
 */
export function drawWeaponSprite(
  ctx: Ctx,
  w: WeaponLook,
  C: (h: string) => string,
  time: number,
) {
  const OL = C(OUTLINE);
  const blade = C(w.blade);
  const trim = C(w.trim);
  const gem = C(w.gem);
  if (w.kind === "sword") {
    const L = w.tier === 2 ? 44 : w.tier === 1 ? 40 : 36;
    const hw = w.tier === 2 ? 4.6 : 3.9;
    // chuôi
    roundRectPath(ctx, -8, -1.9, 9, 3.8, 1.6);
    ink(ctx, C("#8a5a3c"), 1.6, OL);
    ellipsePath(ctx, -9, 0, 2.6, 2.6);
    ink(ctx, w.tier > 0 ? gem : trim, 1.5, OL);
    // lưỡi
    ctx.beginPath();
    ctx.moveTo(2, -hw);
    if (w.tier === 1) {
      ctx.lineTo(L * 0.42, -hw - 0.8);
      ctx.lineTo(L * 0.5, -hw + 0.6);
      ctx.lineTo(L - 7, -hw + 0.5);
    } else {
      ctx.lineTo(L - 8, -hw + 0.3);
    }
    ctx.lineTo(L, 0);
    if (w.tier === 1) {
      ctx.lineTo(L - 7, hw - 0.5);
      ctx.lineTo(L * 0.5, hw - 0.6);
      ctx.lineTo(L * 0.42, hw + 0.8);
    } else {
      ctx.lineTo(L - 8, hw - 0.3);
    }
    ctx.lineTo(2, hw);
    ctx.closePath();
    ink(ctx, blade, 2, OL);
    ctx.fillStyle = C(lighten(w.blade, 0.6));
    ctx.beginPath();
    ctx.moveTo(4, -hw + 1.2);
    ctx.lineTo(L - 9, -hw + 1.3);
    ctx.lineTo(L - 4, -0.2);
    ctx.lineTo(4, -0.2);
    ctx.fill();
    if (w.tier === 2) {
      ctx.fillStyle = gem;
      ctx.fillRect(6, -0.8, L - 18, 1.6);
    }
    // chắn tay
    if (w.tier === 0) {
      roundRectPath(ctx, -0.5, -7, 4, 14, 1.8);
      ink(ctx, trim, 1.8, OL);
    } else {
      ctx.beginPath();
      ctx.moveTo(-1, 0);
      ctx.quadraticCurveTo(-3.5, -7, 5.5, -10.5);
      ctx.quadraticCurveTo(3.2, -5, 4.2, 0);
      ctx.quadraticCurveTo(3.2, 5, 5.5, 10.5);
      ctx.quadraticCurveTo(-3.5, 7, -1, 0);
      ink(ctx, trim, 1.8, OL);
      ellipsePath(ctx, 1.6, 0, 2.4, 2.4);
      ink(ctx, gem, 1.3, OL);
    }
    if (w.tier === 2) sparkle(ctx, L * 0.7, -1, 3.5 + Math.sin(time * 6) * 1.2, "#ffffff", time);
    return;
  }
  if (w.kind === "greatsword") {
    const L = w.tier === 2 ? 66 : 60;
    const hw = w.tier === 2 ? 8.6 : 7.4;
    roundRectPath(ctx, -15, -2.3, 16, 4.6, 2);
    ink(ctx, C("#7b4a36"), 1.8, OL);
    ellipsePath(ctx, -16.5, 0, 3.2, 3.2);
    ink(ctx, w.tier > 0 ? gem : trim, 1.6, OL);
    ctx.beginPath();
    ctx.moveTo(3, -hw * 0.82);
    ctx.lineTo(L * 0.3, -hw);
    ctx.lineTo(L - 13, -hw * 0.9);
    ctx.lineTo(L, 0);
    ctx.lineTo(L - 13, hw * 0.9);
    ctx.lineTo(L * 0.3, hw);
    ctx.lineTo(3, hw * 0.82);
    ctx.closePath();
    ink(ctx, blade, 2.2, OL);
    ctx.fillStyle = C(lighten(w.blade, 0.55));
    ctx.beginPath();
    ctx.moveTo(6, -hw * 0.62);
    ctx.lineTo(L - 15, -hw * 0.68);
    ctx.lineTo(L - 6, -0.4);
    ctx.lineTo(6, -0.4);
    ctx.fill();
    // rãnh giữa / lõi
    ctx.fillStyle = w.tier > 0 ? gem : C(darken(w.blade, 0.25));
    roundRectPath(ctx, 8, -1.5, L * 0.58, 3, 1.5);
    ctx.fill();
    // chắn tay to
    ctx.beginPath();
    ctx.moveTo(-1.5, 0);
    ctx.quadraticCurveTo(-3, -9, 2, -13.5);
    ctx.lineTo(6, -10);
    ctx.quadraticCurveTo(4.4, -5, 5, 0);
    ctx.quadraticCurveTo(4.4, 5, 6, 10);
    ctx.lineTo(2, 13.5);
    ctx.quadraticCurveTo(-3, 9, -1.5, 0);
    ink(ctx, trim, 2, OL);
    if (w.tier > 0) {
      ellipsePath(ctx, 2, 0, 3, 3);
      ink(ctx, gem, 1.4, OL);
    }
    if (w.tier === 2) {
      sparkle(ctx, L * 0.55, -2, 4 + Math.sin(time * 5) * 1.5, "#fff3c4", time * 0.7);
    }
    return;
  }
  if (w.kind === "staff") {
    const L = 40;
    // cán
    ctx.beginPath();
    ctx.moveTo(-17, 0);
    ctx.lineTo(L - 9, 0);
    ctx.strokeStyle = OL;
    ctx.lineWidth = 6.4;
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.strokeStyle = C("#9c6b45");
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = trim;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(L - 17, 0);
    ctx.lineTo(L - 12, 0);
    ctx.stroke();
    const bob = Math.sin(time * 3) * 0.8;
    if (w.tier === 0) {
      // đầu trượng cuộn + viên đá
      ctx.beginPath();
      ctx.arc(L - 4, 0, 6.5, Math.PI * 0.9, Math.PI * 2.55);
      ctx.strokeStyle = OL;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = C("#9c6b45");
      ctx.lineWidth = 2.8;
      ctx.stroke();
      ellipsePath(ctx, L - 4, 0, 3.3, 3.3);
      ink(ctx, gem, 1.4, OL);
    } else if (w.tier === 1) {
      // vòng sao
      ellipsePath(ctx, L - 2, 0, 8, 8);
      ink(ctx, null, 5.6, OL);
      ellipsePath(ctx, L - 2, 0, 8, 8);
      ink(ctx, null, 2.6, trim);
      starPath(ctx, L - 2, bob, 5.4, 2.4, 5, time * 0.6);
      ink(ctx, gem, 1.3, OL);
    } else {
      // trăng lưỡi liềm ôm pha lê lơ lửng
      ctx.beginPath();
      ctx.arc(L - 1, 0, 10, Math.PI * 0.62, Math.PI * 1.38, true);
      ctx.arc(L + 3.5, 0, 8, Math.PI * 1.3, Math.PI * 0.7, false);
      ctx.closePath();
      ink(ctx, trim, 1.8, OL);
      polyPath(ctx, [L + 1, -5.5 + bob, L + 5, bob, L + 1, 5.5 + bob, L - 3, bob]);
      ink(ctx, gem, 1.4, OL);
      sparkle(ctx, L + 1, bob, 4 + Math.sin(time * 6) * 1.2, "#ffffff", time);
    }
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ellipsePath(ctx, L - 5, -1.4, 1.2, 1.2);
    ctx.fill();
  }
}

/** Cung: gốc ở tay cầm, bụng cung hướng +x, dây ở x = 0. */
export function drawBow(
  ctx: Ctx,
  w: WeaponLook,
  C: (h: string) => string,
  pull: number,
  time: number,
) {
  const OL = C(OUTLINE);
  const R = w.tier === 2 ? 19 : 17;
  const px = -pull * 11;
  // dây
  ctx.beginPath();
  ctx.moveTo(-1, -R);
  ctx.lineTo(px - 1, 0);
  ctx.lineTo(-1, R);
  ctx.strokeStyle = C("#fff6e0");
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // thân cung
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(-1.5, -R);
    ctx.quadraticCurveTo(13, -R * 0.55, 7.5, 0);
    ctx.quadraticCurveTo(13, R * 0.55, -1.5, R);
  };
  body();
  ctx.strokeStyle = OL;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
  body();
  ctx.strokeStyle = C(w.blade);
  ctx.lineWidth = 3.6;
  ctx.stroke();
  // tay nắm + đầu cung
  roundRectPath(ctx, 5, -4, 4.6, 8, 2);
  ink(ctx, C(w.trim), 1.4, OL);
  if (w.tier > 0) {
    for (const s of [-1, 1]) {
      ellipsePath(ctx, -1.5, s * R, 2.6, 2.6);
      ink(ctx, C(w.gem), 1.2, OL);
    }
  }
  if (w.tier === 2) sparkle(ctx, 8, -R * 0.6, 3.4 + Math.sin(time * 6), "#ffffff", time);
  // mũi tên đang giương
  if (pull > 0.05) {
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px + 26, 0);
    ctx.strokeStyle = OL;
    ctx.lineWidth = 3.6;
    ctx.stroke();
    ctx.strokeStyle = C("#e8d2a8");
    ctx.lineWidth = 1.6;
    ctx.stroke();
    polyPath(ctx, [px + 30, 0, px + 23.5, -3.4, px + 23.5, 3.4]);
    ink(ctx, C("#dfe9f2"), 1.3, OL);
  }
}

/** Khiên hình heater như hình tham chiếu. Gốc toạ độ ở tâm khiên. */
export function drawShieldSprite(
  ctx: Ctx,
  s: OffhandLook,
  C: (h: string) => string,
  front: boolean,
  size = 1,
) {
  const OL = C(OUTLINE);
  const w = 13 * size;
  const h = 15.5 * size;
  const shape = (k: number) => {
    ctx.beginPath();
    ctx.moveTo(-w * k, -h * k * 0.82);
    ctx.quadraticCurveTo(0, -h * k * 1.06, w * k, -h * k * 0.82);
    ctx.quadraticCurveTo(w * k * 1.08, h * k * 0.22, 0, h * k);
    ctx.quadraticCurveTo(-w * k * 1.08, h * k * 0.22, -w * k, -h * k * 0.82);
    ctx.closePath();
  };
  shape(1);
  ink(ctx, C(front ? s.trim : darken(s.main, 0.35)), LW, OL);
  if (!front) return;
  shape(0.78);
  ink(ctx, C(s.main), 1.3, OL);
  ctx.save();
  shape(0.78);
  ctx.clip();
  if (s.tier === 0) {
    // vân ván gỗ
    ctx.strokeStyle = C(darken(s.main, 0.28));
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const x of [-0.4, 0, 0.4]) {
      ctx.moveTo(w * x, -h);
      ctx.lineTo(w * x, h);
    }
    ctx.stroke();
  } else {
    ctx.fillStyle = C(lighten(s.main, 0.3));
    ctx.fillRect(-w, -h, w * 0.75, h * 2);
  }
  ctx.restore();
  // huy hiệu
  if (s.tier === 0) {
    ellipsePath(ctx, 0, -h * 0.08, w * 0.3, w * 0.3);
    ink(ctx, C(s.emblem), 1.2, OL);
  } else if (s.tier === 1) {
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.5);
    ctx.lineTo(w * 0.16, -h * 0.1);
    ctx.lineTo(w * 0.48, -h * 0.28);
    ctx.lineTo(w * 0.22, h * 0.1);
    ctx.lineTo(0, h * 0.52);
    ctx.lineTo(-w * 0.22, h * 0.1);
    ctx.lineTo(-w * 0.48, -h * 0.28);
    ctx.lineTo(-w * 0.16, -h * 0.1);
    ctx.closePath();
    ink(ctx, C(s.emblem), 1.2, OL);
  } else {
    starPath(ctx, 0, -h * 0.06, w * 0.5, w * 0.2, 4);
    ink(ctx, C(s.emblem), 1.2, OL);
    ellipsePath(ctx, 0, -h * 0.06, w * 0.14, w * 0.14);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }
}

/* ============================ layer dùng cho icon ========================= */

/** Vẽ riêng lớp áo (không có người mặc) cho Equipment Icon, tâm ở (0, 0). */
export function drawArmorIcon(ctx: Ctx, armor: ArmorLook, s = 1) {
  ctx.save();
  ctx.scale(s, s);
  const main = armor.main;
  const body = () => {
    blobPath(ctx, [-11, -15, 0, -13, 11, -15, 12.5, -2, 15.5, 15, 7, 17.5, -7, 17.5, -15.5, 15, -12.5, -2], true, 0.38);
  };
  if (armor.cape) {
    blobPath(ctx, [-13, -14, 13, -14, 21, 16, 9, 21, 0, 18, -9, 21, -21, 16], true, 0.38);
    ink(ctx, armor.cape, 2.4);
  }
  // tay áo
  for (const k of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(k * 9, -14);
    ctx.quadraticCurveTo(k * 21, -13, k * 23, -1);
    ctx.lineTo(k * 15.5, 2);
    ctx.quadraticCurveTo(k * 13, -5, k * 10.5, -5);
    ctx.closePath();
    ink(ctx, armor.kind === "plate" ? armor.trim : main, 2.4);
    if (armor.kind !== "shirt") {
      ctx.beginPath();
      ctx.moveTo(k * 23.3, -1.5);
      ctx.lineTo(k * 15.3, 2.4);
      ctx.strokeStyle = armor.kind === "plate" ? armor.accent : armor.trim;
      ctx.lineWidth = 3.4;
      ctx.lineCap = "round";
      ctx.stroke();
    }
    if (armor.pauldrons) {
      ellipsePath(ctx, k * 15, -12, 8.5, 6.2);
      ink(ctx, armor.accent, 2.2);
    }
  }
  body();
  ink(ctx, main, 2.4);
  ctx.save();
  body();
  ctx.clip();
  ctx.fillStyle = darken(main, 0.16);
  ctx.fillRect(-20, -20, 13, 44);
  if (armor.kind === "plate") {
    ctx.fillStyle = lighten(main, 0.35);
    ctx.fillRect(-2, -12, 9, 10);
    ctx.fillStyle = armor.trim;
    ctx.fillRect(-20, 3, 40, 3.6);
    ctx.fillStyle = armor.accent;
    polyPath(ctx, [-5, 6.6, 5, 6.6, 4, 19, 0, 15, -4, 19]);
    ctx.fill();
    ctx.fillStyle = lighten(armor.accent, 0.5);
    starPath(ctx, 0, -4, 4.4, 1.9, 4);
    ctx.fill();
  } else {
    if (armor.kind !== "shirt") {
      ctx.fillStyle = armor.trim;
      ctx.fillRect(-20, 13.2, 40, 8);
    }
    ctx.fillStyle = armor.kind === "shirt" ? darken(main, 0.1) : armor.trim;
    ctx.fillRect(-2.4, -16, 4.8, 40);
    if (armor.kind === "tunic") {
      ctx.strokeStyle = darken(armor.trim, 0.35);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < 2; i++) {
        const y = -9 + i * 4.4;
        ctx.moveTo(-2, y);
        ctx.lineTo(2, y + 2.6);
        ctx.moveTo(2, y);
        ctx.lineTo(-2, y + 2.6);
      }
      ctx.stroke();
    } else if (armor.kind === "coat" || armor.kind === "robe") {
      ctx.strokeStyle = armor.accent;
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let i = 0; i < 2; i++) {
        ctx.moveTo(-5, -8 + i * 6);
        ctx.lineTo(5, -8 + i * 6);
      }
      ctx.stroke();
    }
    if (armor.kind !== "shirt") {
      ctx.fillStyle = armor.kind === "robe" ? armor.accent : "#8a5a3c";
      ctx.fillRect(-20, 4, 40, 4);
      roundRectPath(ctx, -3, 2.8, 6, 6.4, 1.6);
      ink(ctx, "#f2c14e", 1.2);
    }
  }
  ctx.restore();
  body();
  ink(ctx, null, 2.4);
  // cổ áo
  ctx.beginPath();
  ctx.moveTo(-7, -15.5);
  ctx.quadraticCurveTo(0, -9, 7, -15.5);
  ctx.quadraticCurveTo(0, -19, -7, -15.5);
  ink(ctx, armor.cape ? lighten(armor.cape, 0.12) : darken(main, 0.22), 1.8);
  ctx.restore();
}

/** Nhân vật đứng yên nhìn về một hướng, dùng cho UI xem trước. */
export function chibiHeightPx(scale = 1) {
  return 86 * scale;
}
