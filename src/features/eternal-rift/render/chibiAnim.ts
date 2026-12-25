/**
 * Animation thủ tục cho rig chibi (GDD 3.3): mỗi animation là một hàm
 * (tiến độ u, thời gian) → Pose. Có anticipation và follow-through hơi phóng
 * đại để ra chất hoạt hình, nhưng thời điểm ra đòn luôn rõ.
 */

import { clamp01, ease, lerp, TAU } from "../core/math";
import { type Pose, restPose, type Vec3, type WeaponKind } from "./chibi";

export type AnimName =
  | "idle"
  | "run"
  | "slash1"
  | "slash2"
  | "thrust"
  | "chop"
  | "spin"
  | "cast"
  | "castUp"
  | "shoot"
  | "leap"
  | "bash"
  | "dash"
  | "hit"
  | "death"
  | "victory"
  | "emote";

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Chia tiến độ thành 3 pha: lấy đà → ra đòn → thu thế. Trả về tiến độ từng pha. */
function phases(u: number, a: number, b: number) {
  return {
    wind: clamp01(u / a),
    strike: clamp01((u - a) / (b - a)),
    rec: clamp01((u - b) / (1 - b)),
  };
}

function applyIdleHold(p: Pose, w: WeaponKind | null, shield: boolean, time: number) {
  const br = Math.sin(time * 2.6);
  p.bob = br * 0.7;
  p.handR[2] += Math.sin(time * 2.6 + 0.7) * 0.5;
  p.handL[2] += Math.sin(time * 2.6 + 0.7) * 0.5;
  if (w === "sword") {
    p.handR = [14, 3.5, 24.5 + br * 0.4];
    p.weaponDir = norm([0.62, 0.2, 0.76]);
  } else if (w === "greatsword") {
    p.handR = [9.5, 5, 30 + br * 0.4];
    p.handL = [3, 8, 27 + br * 0.4];
    p.weaponDir = norm([0.42, -0.5, 0.76]);
  } else if (w === "staff") {
    p.handR = [15.5, 5, 26 + br * 0.5];
    p.weaponDir = norm([0.3, 0.1, 0.95]);
  } else if (w === "bow") {
    p.handL = [-11.5, 7, 27 + br * 0.4];
  }
  if (shield && w !== "bow" && w !== "greatsword") p.handL = [-11.5, 7, 27.5 + br * 0.4];
}

export function poseFor(
  anim: AnimName,
  u: number,
  time: number,
  w: WeaponKind | null,
  shield: boolean,
): Pose {
  const p = restPose();
  const twoHand = w === "greatsword";

  switch (anim) {
    case "idle": {
      applyIdleHold(p, w, shield, time);
      break;
    }
    case "run": {
      applyIdleHold(p, w, shield, time);
      const ph = time * 13.5;
      const s = Math.sin(ph);
      p.footR = [s * 7.5, Math.max(0, Math.cos(ph)) * 5];
      p.footL = [-s * 7.5, Math.max(0, -Math.cos(ph)) * 5];
      p.bob = Math.abs(Math.cos(ph)) * 2.4 - 0.6;
      p.lean = 3.2;
      p.flow = 0.85;
      if (w === "sword") {
        p.handR = [12.5, -s * 5, 25];
        p.weaponDir = norm([0.5, -0.42, 0.76]);
        if (!shield) p.handL = [-12.5, s * 6, 25];
      } else if (w === "staff") {
        p.handR = [15, 4 - s * 2, 27];
        p.weaponDir = norm([0.34, -0.1, 0.94]);
        p.handL = [-12.5, s * 6, 25];
      } else if (w === "bow") {
        p.handR = [12.5, -s * 6, 25];
        p.handL = [-11.5, 7 + s * 2, 27];
      } else if (w === null) {
        p.handR = [12.5, -s * 6, 25];
        p.handL = [-12.5, s * 6, 25];
      }
      break;
    }
    case "slash1":
    case "slash2": {
      const { wind, strike, rec } = phases(u, 0.2, 0.52);
      const mirror = anim === "slash2";
      const d2r = Math.PI / 180;
      let th: number;
      if (!mirror) {
        th = u < 0.2 ? lerp(-15, -60, ease.outQuad(wind)) : lerp(-60, 205, ease.outCubic(strike)) - rec * 25;
      } else {
        th = u < 0.2 ? lerp(190, 235, ease.outQuad(wind)) : lerp(235, -25, ease.outCubic(strike)) + rec * 25;
      }
      th *= d2r;
      const reach = twoHand ? 12 : 11;
      p.weaponDir = norm([Math.cos(th), Math.sin(th), 0.16 + (1 - strike) * 0.25]);
      p.handR = [3 + Math.cos(th) * reach, 4 + Math.sin(th) * 9, 31 - strike * 3 + rec * 2];
      if (twoHand) p.handL = [p.handR[0] - p.weaponDir[0] * 6, p.handR[1] - p.weaponDir[1] * 6, p.handR[2] - 2];
      else if (!shield) p.handL = [-12, -3 - strike * 3, 26];
      else p.handL = [-11.5, 5, 27];
      p.lean = u < 0.2 ? -2 * wind : lerp(6, 1.5, rec);
      p.squashX = u < 0.2 ? 1 + 0.04 * wind : 1 - 0.03 * (1 - rec);
      p.squashY = u < 0.2 ? 1 - 0.04 * wind : 1 + 0.035 * (1 - rec);
      p.footR = [u < 0.2 ? -1 : lerp(6, 2, rec), 0];
      p.footL = [-3, 0];
      p.face = u < 0.2 ? "angry" : rec < 0.5 ? "shout" : "angry";
      p.flow = 0.6;
      break;
    }
    case "thrust": {
      const { wind, strike, rec } = phases(u, 0.26, 0.5);
      const ext = u < 0.26 ? -6 * ease.outQuad(wind) : lerp(-6, 18, ease.outCubic(strike)) - rec * 8;
      p.weaponDir = norm([0.06, 1, 0.1]);
      p.handR = [7, 3 + ext, 29];
      if (twoHand) p.handL = [2, ext - 3, 28];
      else if (!shield) p.handL = [-12, -5, 26];
      else p.handL = [-11.5, 4, 27];
      p.lean = u < 0.26 ? -3 * wind : lerp(8, 2, rec);
      p.footR = [u < 0.26 ? -2 : lerp(8, 3, rec), 0];
      p.footL = [-5, 0];
      p.squashX = 1 - 0.03 * strike * (1 - rec);
      p.face = "shout";
      p.flow = 0.8;
      break;
    }
    case "chop": {
      const { wind, strike, rec } = phases(u, 0.3, 0.55);
      const d2r = Math.PI / 180;
      const phi = (u < 0.3 ? lerp(10, -42, ease.outQuad(wind)) : lerp(-42, 112, ease.outCubic(strike)) - rec * 10) * d2r;
      p.weaponDir = norm([0.02, Math.sin(phi), Math.cos(phi)]);
      p.handR = [5, 5 + Math.sin(phi) * 8, 35 + Math.cos(phi) * 9];
      p.handL = twoHand || !shield ? [0, 3 + Math.sin(phi) * 8, 33 + Math.cos(phi) * 9] : [-11.5, 4, 27];
      p.lift = u < 0.3 ? 4 * wind : 4 * (1 - strike);
      p.lean = u < 0.3 ? -3 * wind : lerp(8, 2, rec);
      p.squashY = u < 0.3 ? 1 + 0.05 * wind : 1 - 0.07 * strike * (1 - rec);
      p.squashX = u < 0.3 ? 1 - 0.03 * wind : 1 + 0.06 * strike * (1 - rec);
      p.footR = [3, 0];
      p.footL = [-3, 0];
      p.face = "shout";
      p.flow = 0.7;
      break;
    }
    case "spin": {
      const e = ease.inOutQuad(clamp01(u * 1.05));
      p.spin = e * TAU * 2;
      p.weaponDir = norm([1, 0.2, 0.06]);
      p.handR = [16, 3, 30];
      p.handL = twoHand ? [10, 2, 29] : [-14, -2, 30];
      p.lean = 0;
      p.bob = -1.5;
      p.footR = [3, 0];
      p.footL = [-3, 0];
      p.face = "shout";
      p.flow = 1;
      break;
    }
    case "cast": {
      const { wind, strike, rec } = phases(u, 0.3, 0.5);
      const k = u < 0.3 ? -ease.outQuad(wind) * 0.4 : lerp(-0.4, 1, ease.outBack(strike)) - rec * 0.7;
      if (w === "staff") {
        p.handR = [8, 8 + k * 7, 33 + k * 2];
        p.weaponDir = norm([0.02, 0.35 + k * 0.5, 0.9 - k * 0.3]);
        p.handL = [-10, 6 + k * 4, 30];
      } else {
        p.handR = [8, 8 + k * 8, 32];
        p.weaponDir = norm([0.1, 0.6 + k * 0.4, 0.6]);
        p.handL = shield ? [-11.5, 5, 27] : [-10, 6 + k * 6, 31];
      }
      p.lean = 1 + k * 3;
      p.face = "focus";
      p.footR = [2, 0];
      p.footL = [-3, 0];
      p.flow = 0.5 + strike * 0.4;
      break;
    }
    case "castUp": {
      const { wind, strike, rec } = phases(u, 0.3, 0.55);
      const up = u < 0.3 ? ease.outCubic(wind) : 1 - rec * 0.5;
      p.handR = [8, 3, 30 + up * 17];
      p.weaponDir = norm([0.05, 0.08, 1]);
      p.handL = twoHand ? [3, 3, 28 + up * 17] : shield ? [-11.5, 5, 28] : [-10, 3, 28 + up * 16];
      p.lift = strike > 0 && rec === 0 ? ease.arc(strike) * 5 : 0;
      p.squashY = u < 0.3 ? 1 - 0.05 * wind : 1 + 0.05 * (1 - rec);
      p.squashX = u < 0.3 ? 1 + 0.04 * wind : 1 - 0.03 * (1 - rec);
      p.face = "shout";
      p.flow = 0.9;
      break;
    }
    case "shoot": {
      const { wind, strike, rec } = phases(u, 0.45, 0.58);
      const draw = u < 0.45 ? ease.outCubic(wind) : 1 - ease.outCubic(strike);
      p.draw = draw;
      p.handL = [-3, 13.5 - (strike > 0 ? (1 - rec) * 1.5 : 0), 33];
      p.handR = [3.5, 13 - draw * 11, 33];
      p.lean = 1 - draw * 1.5;
      p.face = "focus";
      p.footR = [-3, 0];
      p.footL = [4, 0];
      p.flow = 0.4 + strike * 0.5;
      break;
    }
    case "leap": {
      // nhảy lên rồi bổ xuống
      const air = ease.arc(clamp01(u / 0.72));
      const land = clamp01((u - 0.72) / 0.28);
      p.lift = u < 0.72 ? air * 46 : 0;
      const d2r = Math.PI / 180;
      const phi = (u < 0.62 ? lerp(-20, -50, clamp01(u / 0.3)) : lerp(-50, 115, ease.outCubic(clamp01((u - 0.62) / 0.14)))) * d2r;
      p.weaponDir = norm([0.02, Math.sin(phi), Math.cos(phi)]);
      p.handR = [5, 5 + Math.sin(phi) * 8, 36 + Math.cos(phi) * 9];
      p.handL = [0, 3 + Math.sin(phi) * 8, 34 + Math.cos(phi) * 9];
      p.squashY = u < 0.72 ? 1 + 0.08 * air : 1 - 0.14 * (1 - land);
      p.squashX = u < 0.72 ? 1 - 0.05 * air : 1 + 0.1 * (1 - land);
      p.lean = u < 0.72 ? 2 : 7 * (1 - land);
      p.footR = [u < 0.72 ? 4 : 3, u < 0.72 ? 4 : 0];
      p.footL = [u < 0.72 ? -4 : -3, u < 0.72 ? 6 : 0];
      p.face = "shout";
      p.flow = 1;
      break;
    }
    case "bash": {
      const { wind, strike, rec } = phases(u, 0.2, 0.5);
      const k = u < 0.2 ? -ease.outQuad(wind) * 0.4 : lerp(-0.4, 1, ease.outCubic(strike)) - rec * 0.6;
      p.handL = [-4, 8 + k * 9, 31];
      p.handR = [12.5, -4, 25];
      p.weaponDir = norm([0.5, -0.5, 0.7]);
      p.lean = 2 + k * 6;
      p.footR = [-4, 0];
      p.footL = [5 + k * 3, 0];
      p.squashX = 1 + 0.04 * Math.max(0, k) * (1 - rec);
      p.face = "shout";
      p.flow = 1;
      break;
    }
    case "dash": {
      const k = ease.arc(u);
      applyIdleHold(p, w, shield, time);
      p.lean = 6 + k * 6;
      p.bob = -2 - k * 3;
      p.squashX = 1 + 0.1 * k;
      p.squashY = 1 - 0.1 * k;
      p.handR = [11.5, -9, 27];
      p.handL = shield && w !== "bow" ? [-11.5, 6, 27] : [-11.5, -9, 27];
      if (w === "sword" || w === "greatsword") p.weaponDir = norm([0.4, -0.85, 0.3]);
      p.footR = [8, 3];
      p.footL = [-9, 1];
      p.face = "focus";
      p.flow = 1;
      break;
    }
    case "hit": {
      const k = ease.arc(u);
      applyIdleHold(p, w, shield, time);
      p.lean = -5 * k;
      p.tilt = -0.14 * k;
      p.bob = -1.5 * k;
      p.handR[2] += 7 * k;
      p.handL[2] += 7 * k;
      p.squashX = 1 + 0.06 * k;
      p.squashY = 1 - 0.06 * k;
      p.face = "hurt";
      break;
    }
    case "death": {
      const fall = ease.outBack(clamp01(u / 0.55));
      p.tilt = -1.5 * Math.min(1.04, fall);
      p.lift = ease.arc(clamp01(u / 0.4)) * 10;
      p.handR = [13, -2, 30];
      p.handL = [-13, -2, 30];
      p.weaponDir = norm([0.8, -0.3, 0.3]);
      p.face = "dead";
      p.squashY = 1 - 0.05 * clamp01((u - 0.5) * 4);
      break;
    }
    case "victory": {
      const hop = Math.abs(Math.sin(time * 5.4));
      p.lift = hop * 11;
      p.squashY = 1 + hop * 0.05 - (1 - hop) * 0.05;
      p.squashX = 1 - hop * 0.03 + (1 - hop) * 0.04;
      p.handR = [10, 2, 48 + hop * 2];
      p.handL = shield && w !== "bow" && !twoHand ? [-12, 5, 30] : [-11, 2, 46 + hop * 2];
      p.weaponDir = norm([0.1, 0, 1]);
      if (w === "bow") p.handL = [-10, 3, 46 + hop * 2];
      p.footR = [0, hop * 2];
      p.footL = [0, hop * 2];
      p.face = "happy";
      p.flow = 0.5 + hop * 0.4;
      break;
    }
    case "emote": {
      applyIdleHold(p, w, shield, time);
      const wv = Math.sin(time * 9);
      if (w === "bow" || w === null || !shield) {
        p.handL = [-14 - wv * 3, 3, 46];
      } else {
        p.handR = [14 + wv * 3, 3, 46];
        p.weaponDir = norm([0.2 + wv * 0.2, 0, 1]);
      }
      p.headDip = Math.sin(time * 4.5) * 0.8;
      p.headTurn = wv * 0.04;
      p.bob = Math.abs(Math.sin(time * 4.5)) * 1.6;
      p.face = "happy";
      break;
    }
  }
  return p;
}
