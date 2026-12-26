import { describe, expect, it } from "vitest";
import { newSave, normalizeSave, type SaveData } from "../core/save";
import {
  cancelExpedition, canStartExpedition, expeditionDuration, expeditionProgress, expeditionReport, finishExpedition, formatDuration,
  startExpedition, tickExpedition, ZONE_BY_ID, ZONES,
} from "./expedition";
import { Haven } from "./haven";
import { MAT_BY_ID } from "./materials";

const T0 = new Date(2026, 11, 26, 10, 0, 0).getTime();
const MIN = 60_000;

const fresh = (): SaveData => newSave();

describe("Rift Expedition", () => {
  it("có 5 khu vực, mỗi khu có phần thưởng hợp lệ và thời lượng tăng dần", () => {
    expect(ZONES).toHaveLength(5);
    for (let i = 0; i < ZONES.length; i++) {
      const z = ZONES[i];
      expect(z.loot.length).toBeGreaterThan(0);
      for (const l of z.loot) {
        expect(MAT_BY_ID[l.mat]).toBeTruthy();
        expect(l.max).toBeGreaterThanOrEqual(l.min);
        expect(l.chance).toBeGreaterThan(0);
      }
      for (const m of Object.keys(z.supplies)) expect(MAT_BY_ID[m as keyof typeof MAT_BY_ID]).toBeTruthy();
      if (i > 0) expect(z.minutes).toBeGreaterThan(ZONES[i - 1].minutes);
    }
    expect(ZONES[0].unlocked(fresh())).toBe(true);
    expect(Object.keys(ZONES[0].supplies)).toHaveLength(0);
  });

  it("khu chưa mở hoặc thiếu tiếp tế thì không xuất phát được và không trừ gì", () => {
    const s = fresh();
    expect(canStartExpedition(s, "ruins").ok).toBe(false);
    s.records.bestWave = 5;
    expect(canStartExpedition(s, "ruins").ok).toBe(false);
    s.haven.mats.stone = 2;
    expect(canStartExpedition(s, "ruins").ok).toBe(true);
    expect(s.haven.mats.stone).toBe(2);
    expect(canStartExpedition(s, "khong_ton_tai").ok).toBe(false);
  });

  it("thời gian tính theo mốc thời gian thật: chưa đủ giờ thì chưa nhận được", () => {
    const s = fresh();
    expect(startExpedition(s, "forest", "honey", T0, 42).ok).toBe(true);
    expect(canStartExpedition(s, "forest").ok).toBe(false);
    expect(expeditionProgress(s, T0 + 4 * MIN)?.done).toBe(false);
    expect(finishExpedition(s, T0 + 9 * MIN)).toBeNull();
    expect(s.haven.expedition.active).not.toBeNull();
    const p = expeditionProgress(s, T0 + 10 * MIN);
    expect(p?.done).toBe(true);
    expect(p?.left).toBe(0);
  });

  it("thoát game rồi quay lại vẫn tính đúng thời gian đã trôi", () => {
    const s = fresh();
    startExpedition(s, "forest", null, T0, 7);
    const reloaded = normalizeSave(JSON.parse(JSON.stringify(s)));
    expect(reloaded.haven.expedition.active?.zone).toBe("forest");
    tickExpedition(reloaded, T0 + 3 * 3600_000);
    expect(expeditionProgress(reloaded, T0 + 3 * 3600_000)?.done).toBe(true);
  });

  it("báo cáo tính từ seed đã lưu nên xem bao nhiêu lần cũng giống nhau", () => {
    const s = fresh();
    startExpedition(s, "forest", "honey", T0, 12345);
    const a = JSON.stringify(expeditionReport(s)?.reward);
    const b = JSON.stringify(expeditionReport(normalizeSave(JSON.parse(JSON.stringify(s))))?.reward);
    expect(a).toBe(b);
    expect(a).toBe(JSON.stringify(expeditionReport(s)?.reward));
  });

  it("phần thưởng chỉ nhận được một lần", () => {
    const save = fresh();
    const haven = new Haven({ save, toast: () => {}, sfx: () => {}, saved: () => {} });
    startExpedition(save, "forest", "honey", Date.now() - 11 * MIN, 99);
    const rep = haven.claimExpedition();
    expect(rep).not.toBeNull();
    expect(save.gold).toBe(rep?.reward.gold);
    expect(save.haven.mats.wood ?? 0).toBeGreaterThanOrEqual(4);
    expect(save.haven.expedition.active).toBeNull();
    expect(save.haven.expedition.done).toBe(1);
    const gold = save.gold;
    const wood = save.haven.mats.wood;
    expect(haven.claimExpedition()).toBeNull();
    expect(save.gold).toBe(gold);
    expect(save.haven.mats.wood).toBe(wood);
    expect(save.haven.expedition.done).toBe(1);
    expect(save.haven.pets.owned.honey.xp + save.haven.pets.owned.honey.lv * 1000).toBeGreaterThan(1000);
  });

  it("chỉnh đồng hồ lùi lại không làm mất hay kéo dài thời gian đã trôi", () => {
    const s = fresh();
    startExpedition(s, "forest", null, T0, 5);
    tickExpedition(s, T0 + 6 * MIN);
    // người chơi lùi đồng hồ 5 tiếng
    const back = T0 + 6 * MIN - 5 * 3600_000;
    expect(tickExpedition(s, back)).toBe(true);
    expect(s.haven.expedition.tamper).toBe(1);
    const p = expeditionProgress(s, back);
    expect(Math.round((p?.left ?? 0) / MIN)).toBe(4);
    expect(expeditionProgress(s, back + 4 * MIN)?.done).toBe(true);
  });

  it("chỉnh đồng hồ tới trước một khoảng nhỏ (múi giờ, đồng bộ) không bị coi là gian lận", () => {
    const s = fresh();
    startExpedition(s, "forest", null, T0, 5);
    tickExpedition(s, T0 + 2 * MIN);
    expect(tickExpedition(s, T0 + 1 * MIN)).toBe(false);
    expect(s.haven.expedition.tamper).toBe(0);
  });

  it("dữ liệu hỏng không làm kẹt: khu vực lạ bị huỷ, mốc tương lai và thời lượng vô lý bị kéo về", () => {
    const s = fresh();
    s.haven.expedition.active = { zone: "khu_la", pet: null, startedAt: T0, duration: 5 * MIN, seed: 1 };
    tickExpedition(s, T0 + MIN);
    expect(s.haven.expedition.active).toBeNull();
    expect(canStartExpedition(s, "forest").ok).toBe(true);

    const raw = JSON.parse(JSON.stringify(fresh()));
    raw.haven.expedition = { active: { zone: "forest", pet: 42, startedAt: "abc", duration: -5, seed: "x" }, lastSeen: "?", done: -3, tamper: null };
    const fixed = normalizeSave(raw);
    expect(fixed.haven.expedition.active?.duration).toBeGreaterThanOrEqual(60_000);
    expect(fixed.haven.expedition.active?.pet).toBeNull();
    expect(fixed.haven.expedition.done).toBe(0);

    const far = fresh();
    far.haven.expedition.active = { zone: "forest", pet: null, startedAt: T0 + 99 * 3600_000, duration: 9e15, seed: 3 };
    tickExpedition(far, T0);
    expect(far.haven.expedition.active?.startedAt).toBe(T0);
    expect(far.haven.expedition.active?.duration).toBe(ZONE_BY_ID.forest.minutes * MIN);
    expect(expeditionProgress(far, T0 + 10 * MIN)?.done).toBe(true);
  });

  it("gọi đoàn về sớm: trả lại đồ tiếp tế, không có thưởng", () => {
    const s = fresh();
    s.records.bestWave = 5;
    s.haven.mats.stone = 3;
    startExpedition(s, "ruins", null, T0, 8);
    expect(s.haven.mats.stone).toBe(1);
    expect(cancelExpedition(s)).toBe(true);
    expect(s.haven.mats.stone).toBe(3);
    expect(s.gold).toBe(0);
    expect(cancelExpedition(s)).toBe(false);
    expect(s.haven.mats.stone).toBe(3);
  });

  it("thú đang dẫn theo có đặc quyền thám hiểm thì chuyến đi ngắn hơn, nhưng không dưới một phút", () => {
    const s = fresh();
    const base = expeditionDuration(s, ZONE_BY_ID.forest);
    expect(base).toBe(10 * MIN);
    expect(formatDuration(base)).toMatch(/10/);
    expect(expeditionDuration(s, { ...ZONE_BY_ID.forest, minutes: 0.2 })).toBe(60_000);
  });
});
