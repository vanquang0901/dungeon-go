/**
 * Rift Expedition: gửi một chuyến thám hiểm tới khu vực đã mở khoá rồi quay lại
 * nhận báo cáo sau một khoảng thời gian thật. Game chơi đơn nên tiến độ tính bằng
 * mốc thời gian trong save. Kết quả được quyết định bởi `seed` lưu lúc xuất phát,
 * nên tải lại trang không đổi được phần thưởng.
 *
 * Chống chỉnh giờ (trong khả năng của một game offline): nếu đồng hồ hệ thống lùi
 * lại so với lần cuối game nhìn thấy, chuyến đi được neo lại để không lời thêm
 * giây nào và bộ đếm `tamper` tăng lên. Chỉnh giờ tiến thì không phân biệt được
 * với việc người chơi vắng mặt thật, nên không bị chặn.
 */

import { Rng } from "../core/rng";
import type { SaveData } from "../core/save";
import { hasMats, type MatBag, type MatId, takeMats } from "./materials";
import { activePerk, isPetId, PET_BY_ID } from "./pets";
import type { Reward } from "./rewards";

export interface ZoneLoot {
  mat: MatId;
  min: number;
  max: number;
  /** Xác suất xuất hiện (1 = luôn có). */
  chance: number;
}

export interface ZoneDef {
  id: string;
  name: string;
  desc: string;
  color: string;
  minutes: number;
  risk: 0 | 1 | 2;
  supplies: MatBag;
  gold: [number, number];
  xp: number;
  shards?: [number, number];
  loot: ZoneLoot[];
  unlockText: string;
  unlocked: (s: SaveData) => boolean;
  /** Mẩu chuyện có thể xảy ra trên đường. */
  events: string[];
}

export const RISK_NAME = ["Thấp", "Vừa", "Cao"];

export const ZONES: ZoneDef[] = [
  {
    id: "forest", name: "Rừng Phép Thuật", color: "#7fc65c", minutes: 10, risk: 0, supplies: {}, gold: [40, 80], xp: 30,
    desc: "Lối mòn quen thuộc ngay sau trại. Nhiều gỗ và thảo dược.",
    loot: [{ mat: "wood", min: 4, max: 8, chance: 1 }, { mat: "herb", min: 3, max: 6, chance: 1 }, { mat: "magic_bark", min: 1, max: 2, chance: 0.5 }, { mat: "nature_essence", min: 1, max: 1, chance: 0.15 }],
    unlockText: "Có sẵn", unlocked: () => true,
    events: ["Đoàn gặp một bầy đom đóm dẫn tới bụi thảo dược hiếm.", "Một chú sóc tinh nghịch cuỗm mất túi hạt.", "Tìm thấy gốc cây rỗng đầy nấm thơm."],
  },
  {
    id: "ruins", name: "Phế Tích Lãng Quên", color: "#c9b48a", minutes: 30, risk: 1, supplies: { stone: 2 }, gold: [90, 160], xp: 55,
    desc: "Những cột đá phủ rêu còn khắc cổ ngữ. Cẩn thận sàn sụt.",
    loot: [{ mat: "stone", min: 3, max: 6, chance: 1 }, { mat: "copper_ore", min: 3, max: 6, chance: 1 }, { mat: "rune_fragment", min: 1, max: 3, chance: 0.9 }, { mat: "enh_stone", min: 1, max: 1, chance: 0.2 }],
    unlockText: "Vượt wave 5 trong Rift", unlocked: (s) => s.records.bestWave >= 5,
    events: ["Một phiến đá sụp xuống, lộ ra căn phòng bí mật.", "Tiếng vọng lạ dẫn đoàn đi vòng mất nửa buổi.", "Chép được một dòng cổ ngữ còn nguyên vẹn."],
  },
  {
    id: "volcano", name: "Vực Núi Lửa", color: "#ff8a4a", minutes: 60, risk: 2, supplies: { stone: 4 }, gold: [150, 260], xp: 85,
    desc: "Nóng tới mức đế giày chảy ra, nhưng quặng tốt đều nằm ở đây.",
    loot: [{ mat: "coal", min: 5, max: 9, chance: 1 }, { mat: "iron_ore", min: 4, max: 8, chance: 1 }, { mat: "gold_ore", min: 1, max: 2, chance: 0.4 }, { mat: "forging_core", min: 1, max: 1, chance: 0.08 }],
    unlockText: "Vượt wave 10 trong Rift", unlocked: (s) => s.records.bestWave >= 10,
    events: ["Dòng dung nham đổi hướng, mở ra một mạch quặng mới.", "Khói độc buộc đoàn phải rút sớm một đoạn.", "Nhặt được vảy của sinh vật sống trong lửa."],
  },
  {
    id: "frozen", name: "Vương Quốc Băng Giá", color: "#9fe8ff", minutes: 120, risk: 1, supplies: { stone: 6, coal: 2 }, gold: [240, 400], xp: 130,
    desc: "Cung điện đóng băng giữa trời. Pha lê mọc như cỏ.",
    loot: [{ mat: "silver_ore", min: 3, max: 6, chance: 1 }, { mat: "magic_crystal", min: 1, max: 3, chance: 1 }, { mat: "defense_crystal", min: 1, max: 2, chance: 0.8 }, { mat: "diamond_shard", min: 1, max: 1, chance: 0.35 }],
    unlockText: "Khép Rift một lần", unlocked: (s) => s.records.wins >= 1,
    events: ["Bão tuyết tạnh đúng lúc, lộ ra hang pha lê.", "Cả đoàn trượt băng một quãng dài… ngoài kế hoạch.", "Gặp một người tuyết biết chỉ đường."],
  },
  {
    id: "graveyard", name: "Nghĩa Địa Nguyền Rủa", color: "#b07be6", minutes: 240, risk: 2, supplies: { stone: 8, herb: 2 }, gold: [400, 700], xp: 200, shards: [10, 20],
    desc: "Sương tím không bao giờ tan. Thứ quý nhất luôn nằm dưới bia mộ cũ nhất.",
    loot: [{ mat: "rune_fragment", min: 3, max: 6, chance: 1 }, { mat: "pearl", min: 1, max: 2, chance: 0.7 }, { mat: "enh_stone", min: 1, max: 2, chance: 0.8 }, { mat: "elemental_essence", min: 1, max: 1, chance: 0.3 }],
    unlockText: "Mở khoá độ khó Ác Mộng", unlocked: (s) => s.difficultyUnlocked >= 2,
    events: ["Một hồn ma lịch sự chỉ chỗ chôn kho báu của chính mình.", "Lời nguyền làm rơi mất vài món trên đường về.", "Chuông mộ tự đổ đúng nửa đêm, cả đoàn nín thở."],
  },
];

export const ZONE_BY_ID = Object.fromEntries(ZONES.map((z) => [z.id, z])) as Record<string, ZoneDef>;

/** Thời lượng thật (ms) của một chuyến, đã tính đặc quyền của thú đang dẫn theo. */
export function expeditionDuration(save: SaveData, zone: ZoneDef) {
  const k = 1 - activePerk(save.haven, "expedition") / 100;
  return Math.max(60_000, Math.round(zone.minutes * 60_000 * k));
}

export function canStartExpedition(save: SaveData, zoneId: string): { ok: boolean; reason?: string } {
  const z = ZONE_BY_ID[zoneId];
  if (!z) return { ok: false, reason: "Khu vực không tồn tại" };
  if (save.haven.expedition.active) return { ok: false, reason: "Đang có một chuyến thám hiểm" };
  if (!z.unlocked(save)) return { ok: false, reason: z.unlockText };
  if (!hasMats(save.haven.mats, z.supplies)) return { ok: false, reason: "Thiếu đồ tiếp tế" };
  return { ok: true };
}

export function startExpedition(save: SaveData, zoneId: string, petId: string | null, now: number, seed: number) {
  const chk = canStartExpedition(save, zoneId);
  if (!chk.ok) return chk;
  const z = ZONE_BY_ID[zoneId];
  if (!takeMats(save.haven.mats, z.supplies)) return { ok: false, reason: "Thiếu đồ tiếp tế" };
  const pet = petId && isPetId(petId) && save.haven.pets.owned[petId] ? petId : null;
  save.haven.expedition.active = { zone: zoneId, pet, startedAt: now, duration: expeditionDuration(save, z), seed: seed >>> 0 || 1 };
  save.haven.expedition.lastSeen = now;
  return { ok: true };
}

/** Gọi định kỳ: cập nhật mốc thời gian và xử lý đồng hồ bị chỉnh lùi. Trả true nếu phát hiện chỉnh giờ. */
export function tickExpedition(save: SaveData, now: number) {
  const e = save.haven.expedition;
  let tampered = false;
  if (e.lastSeen > 0 && now < e.lastSeen - 120_000) {
    // đồng hồ lùi: dời mốc xuất phát đúng bằng quãng lùi để thời gian đã trôi giữ nguyên
    if (e.active) e.active.startedAt -= e.lastSeen - now;
    e.tamper += 1;
    tampered = true;
  }
  if (e.active) {
    const z = ZONE_BY_ID[e.active.zone];
    if (!z) {
      // dữ liệu hỏng (khu vực không còn tồn tại): bỏ chuyến đi thay vì kẹt vĩnh viễn
      e.active = null;
    } else {
      if (e.active.startedAt > now) e.active.startedAt = now;
      // thời lượng không bao giờ dài hơn thời lượng gốc của khu vực
      e.active.duration = Math.max(60_000, Math.min(e.active.duration, z.minutes * 60_000));
    }
  }
  e.lastSeen = now;
  return tampered;
}

/** Tiến độ 0..1 và số ms còn lại của chuyến đang đi. */
export function expeditionProgress(save: SaveData, now: number) {
  const a = save.haven.expedition.active;
  if (!a) return null;
  const elapsed = Math.max(0, now - a.startedAt);
  return { k: Math.min(1, elapsed / a.duration), left: Math.max(0, a.duration - elapsed), done: elapsed >= a.duration };
}

export interface ExpeditionReport {
  zone: ZoneDef;
  reward: Reward;
  events: string[];
  /** Hệ số may rủi cuối cùng (1 = bình thường). */
  luck: number;
  pet: string | null;
}

/** Tính báo cáo từ seed đã lưu. Thuần hàm: gọi bao nhiêu lần cũng ra cùng kết quả. */
export function expeditionReport(save: SaveData): ExpeditionReport | null {
  const a = save.haven.expedition.active;
  if (!a) return null;
  const zone = ZONE_BY_ID[a.zone];
  if (!zone) return null;
  const rng = new Rng(a.seed);
  const petSt = a.pet ? save.haven.pets.owned[a.pet] : undefined;
  const petBonus = petSt ? 0.03 * petSt.lv + (petSt.bond / 100) * 0.1 : 0;
  const events: string[] = [];
  let luck = 1 + petBonus;
  // một hoặc hai sự kiện trên đường; rủi ro cao dễ gặp chuyện xấu, thú thân thiết giúp tránh
  const n = 1 + (rng.chance(0.5) ? 1 : 0);
  const pool = [...zone.events];
  for (let i = 0; i < n && pool.length; i++) {
    const idx = Math.floor(rng.next() * pool.length);
    const text = pool.splice(idx, 1)[0];
    const bad = idx === 1;
    if (bad) {
      const avoid = petSt ? 0.25 + (petSt.bond / 100) * 0.5 : 0;
      if (rng.chance(avoid) && a.pet && isPetId(a.pet)) {
        events.push(`${text} May mà ${PET_BY_ID[a.pet].name} đánh hơi thấy trước.`);
      } else {
        events.push(text);
        luck -= 0.08 + zone.risk * 0.06;
      }
    } else {
      events.push(text);
      luck += 0.1;
    }
  }
  const mats: MatBag = {};
  for (const l of zone.loot) {
    if (!rng.chance(Math.min(1, l.chance * (0.9 + petBonus)))) continue;
    const q = Math.max(1, Math.round(rng.range(l.min, l.max + 0.99) * (l.max > 2 ? luck : 1)));
    mats[l.mat] = Math.min(l.max + 3, q);
  }
  const reward: Reward = {
    gold: Math.round(rng.range(zone.gold[0], zone.gold[1]) * luck),
    xp: zone.xp,
    advXp: 20 + zone.risk * 10 + Math.round(zone.minutes / 6),
    mats,
    petXp: a.pet ? 12 + Math.round(zone.minutes / 5) : 0,
  };
  if (zone.shards) reward.shards = Math.round(rng.range(zone.shards[0], zone.shards[1]));
  return { zone, reward, events, luck, pet: a.pet };
}

/**
 * Chốt chuyến đi: trả báo cáo và xoá trạng thái đang đi. Gọi lần hai trả null,
 * nên không thể nhận thưởng hai lần.
 */
export function finishExpedition(save: SaveData, now: number): ExpeditionReport | null {
  const p = expeditionProgress(save, now);
  if (!p || !p.done) return null;
  const rep = expeditionReport(save);
  if (!rep) return null;
  save.haven.expedition.active = null;
  save.haven.expedition.done += 1;
  return rep;
}

/** Huỷ chuyến đang đi: không thưởng, trả lại đồ tiếp tế. */
export function cancelExpedition(save: SaveData) {
  const a = save.haven.expedition.active;
  if (!a) return false;
  const z = ZONE_BY_ID[a.zone];
  if (z) for (const k of Object.keys(z.supplies) as MatId[]) save.haven.mats[k] = (save.haven.mats[k] ?? 0) + (z.supplies[k] ?? 0);
  save.haven.expedition.active = null;
  return true;
}

export function formatDuration(ms: number) {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  if (h > 0) return `${h} giờ ${mm} phút`;
  if (mm > 0) return `${mm} phút ${String(ss).padStart(2, "0")} giây`;
  return `${ss} giây`;
}
