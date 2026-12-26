import { describe, expect, it } from "vitest";
import { newSave, type SaveData } from "../core/save";
import { Haven } from "./haven";
import {
  ADV_XP_PER_LEVEL, advLevel, boardPending, DAILY_COUNT, DAILY_POOL, FREE_REROLLS, MAX_REROLLS, MILESTONES, QUEST_BY_ID, questEvent,
  questProgress, questStatus, refreshBoard, REROLL_COST, rerollCost, rerollQuest, takeQuestReward, takeTrackReward, trackReward,
  WEEKLY_COUNT, WEEKLY_POOL,
} from "./quests";

const NOW = new Date(2026, 11, 26, 10, 0, 0).getTime();
const DAY = 86_400_000;

function setup() {
  const save: SaveData = newSave();
  const haven = new Haven({ save, toast: () => {}, sfx: () => {}, saved: () => {} });
  refreshBoard(save, NOW);
  return { save, haven };
}

describe("Bảng Phiêu Lưu", () => {
  it("mỗi nhiệm vụ có mục tiêu, phần thưởng và id không trùng", () => {
    const all = [...DAILY_POOL, ...WEEKLY_POOL, ...MILESTONES];
    expect(new Set(all.map((q) => q.id)).size).toBe(all.length);
    for (const q of all) {
      expect(q.target).toBeGreaterThan(0);
      expect(q.text.length).toBeGreaterThan(3);
      expect(q.event || q.measure).toBeTruthy();
      const r = q.reward;
      expect((r.gold ?? 0) + (r.shards ?? 0) + (r.advXp ?? 0) + Object.keys(r.mats ?? {}).length).toBeGreaterThan(0);
    }
  });

  it("phát đủ nhiệm vụ ngày và tuần, cùng ngày thì không đổi", () => {
    const { save } = setup();
    const b = save.haven.board;
    expect(b.daily).toHaveLength(DAILY_COUNT);
    expect(b.weekly).toHaveLength(WEEKLY_COUNT);
    expect(new Set(b.daily.map((q) => q.id)).size).toBe(DAILY_COUNT);
    expect(Object.keys(b.milestones)).toHaveLength(MILESTONES.length);
    const ids = b.daily.map((q) => q.id).join();
    expect(refreshBoard(save, NOW + 3600_000)).toBe(false);
    expect(b.daily.map((q) => q.id).join()).toBe(ids);
  });

  it("sang ngày mới: nhiệm vụ ngày làm mới, tiến độ cũ không mang theo, lượt đổi được hồi", () => {
    const { save } = setup();
    const b = save.haven.board;
    b.daily[0].progress = 3;
    b.rerolls = 2;
    expect(refreshBoard(save, NOW + DAY)).toBe(true);
    expect(b.daily.every((q) => q.progress === 0 && !q.claimed)).toBe(true);
    expect(b.rerolls).toBe(0);
  });

  it("nhiệm vụ tuần giữ nguyên suốt tuần và đổi khi sang tuần mới", () => {
    const { save } = setup();
    const ids = save.haven.board.weekly.map((q) => q.id).join();
    // 26/12/2026 là thứ Bảy: Chủ Nhật vẫn cùng tuần, thứ Hai là tuần mới
    refreshBoard(save, NOW + DAY);
    expect(save.haven.board.weekly.map((q) => q.id).join()).toBe(ids);
    const week = save.haven.board.week;
    refreshBoard(save, NOW + 2 * DAY);
    expect(save.haven.board.week).not.toBe(week);
  });

  it("tiến độ chỉ tăng theo sự kiện đúng loại và dừng ở mục tiêu", () => {
    const { save } = setup();
    const st = save.haven.board.daily[0];
    const def = QUEST_BY_ID[st.id];
    expect(def.event).toBeTruthy();
    questEvent(save, "su_kien_khong_ton_tai", 50);
    expect(st.progress).toBe(0);
    const done = questEvent(save, def.event as string, def.target * 3);
    expect(st.progress).toBe(def.target);
    expect(done.map((q) => q.id)).toContain(def.id);
    expect(questStatus(save, st)).toBe("completed");
    // đã xong thì sự kiện tiếp theo không báo hoàn thành lần nữa
    expect(questEvent(save, def.event as string, 1).map((q) => q.id)).not.toContain(def.id);
  });

  it("phần thưởng nhiệm vụ chỉ nhận được một lần", () => {
    const { save, haven } = setup();
    const st = save.haven.board.daily[0];
    const def = QUEST_BY_ID[st.id];
    expect(haven.claimQuest(st.id)).toBeNull();
    questEvent(save, def.event as string, def.target);
    const gold = save.gold;
    const adv = save.haven.board.advXp;
    const got = haven.claimQuest(st.id);
    expect(got).not.toBeNull();
    expect(save.gold).toBe(gold + (def.reward.gold ?? 0));
    expect(save.haven.board.advXp).toBeGreaterThanOrEqual(adv + (def.reward.advXp ?? 0));
    expect(haven.claimQuest(st.id)).toBeNull();
    expect(takeQuestReward(save, st.id)).toBeNull();
    expect(save.gold).toBe(gold + (def.reward.gold ?? 0));
    expect(questStatus(save, st)).toBe("claimed");
  });

  it("đổi nhiệm vụ: lần đầu miễn phí, sau đó tốn vàng, tối đa ba lần mỗi ngày", () => {
    const { save } = setup();
    const b = save.haven.board;
    save.gold = 1000;
    expect(rerollCost(save)).toBe(0);
    for (let i = 0; i < MAX_REROLLS; i++) {
      const before = b.daily.map((q) => q.id);
      const cost = rerollCost(save);
      const gold = save.gold;
      expect(cost).toBe(i < FREE_REROLLS ? 0 : REROLL_COST);
      expect(rerollQuest(save, b.daily[0].id, NOW)).toBe(true);
      expect(save.gold).toBe(gold - cost);
      expect(b.daily).toHaveLength(DAILY_COUNT);
      expect(new Set(b.daily.map((q) => q.id)).size).toBe(DAILY_COUNT);
      expect(before).not.toContain(b.daily[0].id);
    }
    const gold = save.gold;
    expect(rerollQuest(save, b.daily[0].id, NOW)).toBe(false);
    expect(save.gold).toBe(gold);
  });

  it("không đổi được nhiệm vụ đã xong, và không đổi khi thiếu vàng", () => {
    const { save } = setup();
    const b = save.haven.board;
    const st = b.daily[0];
    questEvent(save, QUEST_BY_ID[st.id].event as string, QUEST_BY_ID[st.id].target);
    expect(rerollQuest(save, st.id, NOW)).toBe(false);
    b.rerolls = FREE_REROLLS;
    save.gold = 0;
    expect(rerollQuest(save, b.daily[1].id, NOW)).toBe(false);
    expect(b.rerolls).toBe(FREE_REROLLS);
  });

  it("cột mốc đo từ tiến trình thật trong save", () => {
    const { save } = setup();
    const m = MILESTONES.find((q) => q.measure);
    expect(m).toBeTruthy();
    if (!m) return;
    const st = save.haven.board.milestones[m.id];
    expect(questProgress(save, st)).toBeLessThan(m.target);
    expect(questStatus(save, st)).toBe("active");
  });

  it("Reward Track: mỗi mốc nhận một lần, theo thứ tự, không vượt cấp hiện có", () => {
    const { save, haven } = setup();
    expect(takeTrackReward(save)).toBeNull();
    save.haven.board.advXp = ADV_XP_PER_LEVEL * 2 + 30;
    expect(advLevel(save.haven.board.advXp)).toBe(2);
    expect(boardPending(save)).toBeGreaterThanOrEqual(2);
    const a = haven.claimTrack();
    const b = haven.claimTrack();
    expect(a?.level).toBe(1);
    expect(b?.level).toBe(2);
    expect(haven.claimTrack()).toBeNull();
    expect(save.haven.board.trackClaimed).toBe(2);
    expect(save.gold).toBe((trackReward(1).gold ?? 0) + (trackReward(2).gold ?? 0));
  });

  it("chơi mini game thật sự làm tăng nhiệm vụ liên quan", () => {
    const { save, haven } = setup();
    save.haven.board.daily = [{ id: DAILY_POOL.find((q) => q.event === "mini_play")?.id ?? "", progress: 0, claimed: false }].filter((q) => q.id);
    if (!save.haven.board.daily.length) return;
    haven.settle("slime", 0, {}, { score: 10, success: true, stats: [] }, false, NOW);
    expect(save.haven.board.daily[0].progress).toBe(1);
    expect(save.haven.board.counters.mini_play).toBe(1);
  });
});
