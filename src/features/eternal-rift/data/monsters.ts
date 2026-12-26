/**
 * Định nghĩa quái (GDD mục 11). MVP: 6 quái thường, 1 quái đặc biệt, 2 Elite,
 * 3 Boss/Mini Boss. Chỉ số ở đây là chỉ số gốc tại wave 1, độ khó Thường.
 */

export type MonsterKey =
  | "slime"
  | "spore"
  | "boar"
  | "wisp"
  | "fairy"
  | "brute"
  | "gold_slime"
  | "thorn_knight"
  | "sporecaster"
  | "king_slime"
  | "treant"
  | "nyx"
  | "dummy";

export type MonsterRole =
  | "Cận chiến"
  | "Tầm xa"
  | "Xung phong"
  | "Sát thủ"
  | "Hỗ trợ"
  | "Đỡ đòn"
  | "Kho báu"
  | "Elite"
  | "Mini Boss"
  | "Hộ Vệ"
  | "Boss cuối"
  | "Hình nộm";

export interface MonsterDef {
  id: string;
  key: MonsterKey;
  name: string;
  title?: string;
  role: MonsterRole;
  tier: "normal" | "special" | "elite" | "boss";
  hp: number;
  dmg: number;
  speed: number;
  /** Bán kính va chạm trên mặt đất. */
  radius: number;
  /** Chiều cao sprite (px) để đặt thanh máu, số sát thương. */
  height: number;
  attackRange: number;
  xp: number;
  gold: [number, number];
  /** 0..1: mức kháng đẩy lùi. */
  knockResist: number;
  desc: string;
}

export const MONSTERS: Record<MonsterKey, MonsterDef> = {
  slime: {
    id: "monster_forest_slime", key: "slime", name: "Slime Rừng", role: "Cận chiến", tier: "normal",
    hp: 30, dmg: 8, speed: 96, radius: 19, height: 34, attackRange: 46, xp: 2, gold: [1, 3], knockResist: 0,
    desc: "Nhún nhảy tới gần rồi lao vào húc.",
  },
  spore: {
    id: "monster_spore_cap", key: "spore", name: "Nấm Bào Tử", role: "Tầm xa", tier: "normal",
    hp: 26, dmg: 9, speed: 72, radius: 18, height: 44, attackRange: 400, xp: 3, gold: [1, 3], knockResist: 0,
    desc: "Giữ khoảng cách và phun bào tử độc.",
  },
  boar: {
    id: "monster_bramble_boar", key: "boar", name: "Heo Gai", role: "Xung phong", tier: "normal",
    hp: 58, dmg: 15, speed: 88, radius: 24, height: 42, attackRange: 330, xp: 4, gold: [2, 4], knockResist: 0.3,
    desc: "Cào đất lấy đà rồi húc thẳng một đường.",
  },
  wisp: {
    id: "monster_glow_wisp", key: "wisp", name: "Ma Trơi", role: "Sát thủ", tier: "normal",
    hp: 18, dmg: 10, speed: 178, radius: 14, height: 50, attackRange: 210, xp: 3, gold: [1, 3], knockResist: 0,
    desc: "Lượn vòng rất nhanh rồi xẹt xuyên qua người.",
  },
  fairy: {
    id: "monster_bloom_fairy", key: "fairy", name: "Tiên Hoa Dại", role: "Hỗ trợ", tier: "normal",
    hp: 42, dmg: 0, speed: 118, radius: 16, height: 56, attackRange: 260, xp: 5, gold: [2, 5], knockResist: 0,
    desc: "Né xa người chơi và hồi máu cho đồng bọn. Nên hạ trước.",
  },
  brute: {
    id: "monster_bark_brute", key: "brute", name: "Gỗ Mục Khổng Lồ", role: "Đỡ đòn", tier: "normal",
    hp: 160, dmg: 22, speed: 58, radius: 31, height: 74, attackRange: 96, xp: 8, gold: [4, 8], knockResist: 0.75,
    desc: "Chậm chạp, lì đòn, nện đất gây sát thương diện rộng.",
  },
  gold_slime: {
    id: "monster_golden_slime", key: "gold_slime", name: "Slime Hoàng Kim", role: "Kho báu", tier: "special",
    hp: 150, dmg: 0, speed: 176, radius: 20, height: 36, attackRange: 0, xp: 12, gold: [40, 60], knockResist: 0.2,
    desc: "Không tấn công, chỉ chạy trốn. Hạ kịp sẽ rơi cả núi vàng.",
  },
  thorn_knight: {
    id: "elite_thorn_knight", key: "thorn_knight", name: "Kỵ Sĩ Gai", title: "Elite", role: "Elite", tier: "elite",
    hp: 480, dmg: 19, speed: 112, radius: 27, height: 70, attackRange: 150, xp: 30, gold: [18, 28], knockResist: 0.6,
    desc: "Đâm thương một đường thẳng và xoay giáo quét vòng.",
  },
  sporecaster: {
    id: "elite_elder_sporecaster", key: "sporecaster", name: "Pháp Sư Nấm Cổ", title: "Elite", role: "Elite", tier: "elite",
    hp: 400, dmg: 16, speed: 76, radius: 27, height: 82, attackRange: 460, xp: 30, gold: [18, 28], knockResist: 0.5,
    desc: "Gọi mưa bào tử và triệu hồi nấm con.",
  },
  king_slime: {
    id: "boss_king_slime", key: "king_slime", name: "Vua Slime", title: "Chúa Tể Nhầy Nhụa", role: "Mini Boss", tier: "boss",
    hp: 1900, dmg: 18, speed: 120, radius: 58, height: 104, attackRange: 0, xp: 120, gold: [60, 80], knockResist: 1,
    desc: "Nhảy đè và bắn slime con.",
  },
  treant: {
    id: "boss_elderwood_guardian", key: "treant", name: "Hộ Vệ Cổ Thụ", title: "Người Gác Rừng Ngàn Năm", role: "Hộ Vệ", tier: "boss",
    hp: 5200, dmg: 24, speed: 46, radius: 78, height: 190, attackRange: 0, xp: 260, gold: [120, 150], knockResist: 1,
    desc: "Rễ cây trồi lên theo đường thẳng, nện tay và ném hạt nổ.",
  },
  nyx: {
    id: "boss_nyx_rift_moth", key: "nyx", name: "Nyx", title: "Nữ Hoàng Bướm Vực Thẳm", role: "Boss cuối", tier: "boss",
    hp: 5800, dmg: 26, speed: 150, radius: 46, height: 150, attackRange: 0, xp: 600, gold: [260, 320], knockResist: 1,
    desc: "Kẻ canh giữ vết nứt. Vũ điệu cánh bướm phủ kín bầu trời.",
  },
  dummy: {
    id: "monster_training_dummy", key: "dummy", name: "Hình Nộm Rơm", role: "Hình nộm", tier: "normal",
    hp: 999999, dmg: 0, speed: 0, radius: 22, height: 70, attackRange: 0, xp: 0, gold: [0, 0], knockResist: 1,
    desc: "Đánh thoải mái, nó không giận đâu.",
  },
};

/** Thuộc tính Elite gắn thêm cho quái thường (GDD 11.2: Elite modifier). */
export type EliteAffix = "swift" | "bulwark" | "volatile";

export const ELITE_AFFIX: Record<EliteAffix, { name: string; color: string; desc: string }> = {
  swift: { name: "Thần Tốc", color: "#7ee0ff", desc: "Di chuyển và ra đòn nhanh hơn." },
  bulwark: { name: "Thiết Giáp", color: "#f2c14e", desc: "Có lớp khiên phải phá trước." },
  volatile: { name: "Bùng Nổ", color: "#ff6a3c", desc: "Phát nổ khi bị hạ." },
};

/** Hệ số độ khó (dungeon chơi lại được ở độ khó cao hơn để farm). */
export const DIFFICULTIES = [
  { id: 0, name: "Thường", hp: 1, dmg: 1, loot: 0, color: "#7cc576", desc: "Dành cho lần đầu vượt Rift." },
  { id: 1, name: "Thử Thách", hp: 2.6, dmg: 1.7, loot: 1, color: "#62a8e8", desc: "Quái trâu hơn, đồ rơi tốt hơn." },
  { id: 2, name: "Ác Mộng", hp: 6.4, dmg: 2.9, loot: 2, color: "#b07be6", desc: "Một sai lầm là trả giá." },
  { id: 3, name: "Vực Thẳm", hp: 15, dmg: 4.8, loot: 3, color: "#f0607c", desc: "Chỉ dành cho huyền thoại." },
] as const;

export const waveHpScale = (wave: number) => 1 + 0.15 * (wave - 1);
export const waveDmgScale = (wave: number) => 1 + 0.055 * (wave - 1);
/**
 * Quái thường, Elite và hiểm hoạ đánh đau dần từ wave 6 để nửa sau run còn áp lực.
 * Boss không tính: nhịp của boss do bộ đòn và lượng máu quyết định.
 */
export const mobDmgScale = (wave: number) => waveDmgScale(wave) * (1 + 0.04 * Math.max(0, wave - 5));
