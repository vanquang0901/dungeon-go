/**
 * Dữ liệu của 12 mini game ở Rift Haven: tên, luật, điều khiển, ngưỡng hạng và
 * bảng thưởng. Tất cả là số cấu hình; logic chơi nằm ở `mini/<id>.ts`, logic cấp
 * thưởng ở `meta/rewards.ts`.
 */

import type { WeaponKind } from "../render/chibi";
import type { MiniId } from "../mini/types";
import type { MatBag } from "./materials";

export type MiniGroup = "gather" | "skill" | "craft" | "pet";

export const GROUP_INFO: Record<MiniGroup, { name: string; color: string; blurb: string }> = {
  gather: { name: "Thu Thập", color: "#6fc46a", blurb: "Thư giãn kiếm nguyên liệu cho rèn và pha chế." },
  skill: { name: "Thử Thách", color: "#ff8a7a", blurb: "Phản xạ, độ chính xác và đọc tín hiệu." },
  craft: { name: "Chế Tác", color: "#f2c14e", blurb: "Biến nguyên liệu thành trang bị, thuốc và cổ ngữ." },
  pet: { name: "Thú Cưng", color: "#ffb347", blurb: "Đua, nuôi và dẫn bạn đồng hành theo." },
};

export const TIER_NAMES = ["Dễ", "Thường", "Khó"];
/** Hệ số thưởng theo độ khó và theo hạng (0 = chưa có hạng … 4 = Kim Cương). */
export const TIER_REWARD = [1, 1.45, 2];
export const RANK_REWARD = [0.35, 0.7, 1, 1.4, 1.9];
/** Số lượt mỗi ngày được thưởng đầy đủ cho từng mini game; sau đó còn `REPEAT_REWARD`. */
export const FULL_PLAYS_PER_DAY = 3;
export const REPEAT_REWARD = 0.35;

export interface MiniDef {
  id: MiniId;
  name: string;
  /** Nhãn ngắn trên trạm ở sảnh. */
  short: string;
  group: MiniGroup;
  /** Người trông coi trạm. */
  npc: string;
  color: string;
  icon: string;
  tagline: string;
  rules: string[];
  controls: [string, string][];
  /** Tên riêng của ba độ khó (nếu khác Dễ/Thường/Khó). */
  tiers?: string[];
  /** Ngưỡng điểm Đồng / Bạc / Vàng / Kim Cương cho từng độ khó. */
  ranks: [number, number, number, number][];
  /** Thưởng nền ở hạng Bạc, độ khó Dễ. */
  base: { gold: number; xp: number; advXp: number; mats?: MatBag; mastery?: number; masteryKind?: WeaponKind };
  /** Thưởng thêm chỉ có từ một hạng trở lên. */
  bonus?: { minRank: number; mats: MatBag }[];
  /** Thoát giữa chừng vẫn giữ những gì đã thu được (thu thập, chế tác). */
  keepOnQuit: boolean;
  duration: string;
  /** Có màn đếm 3-2-1 trước khi bắt đầu. */
  countdown: boolean;
}

export const MINI_DEFS: Record<MiniId, MiniDef> = {
  fishing: {
    id: "fishing", name: "Câu Cá Hồ Trăng", short: "Câu cá", group: "gather", npc: "Ông Lão Bến Hồ", color: "#5bb6d6", icon: "wave",
    tagline: "Quăng cần, chờ phao chìm rồi giữ cá trong vùng xanh cho tới khi kéo lên.",
    rules: [
      "Mỗi lượt có 5 mồi. Giữ rồi thả để quăng cần: quăng càng xa, cá càng hiếm và càng khoẻ.",
      "Phao chỉ nhấp nháy là cá rỉa mồi, đừng giật. Phao chìm hẳn kèm dấu ! mới là cắn câu.",
      "Khi kéo, giữ để nâng khung xanh, thả để hạ. Cá nằm trong khung thì thanh tiến độ đầy dần; cá thoát nếu thanh cạn.",
      "Giật đúng lúc và không để cá ra khỏi khung là Bắt Hoàn Hảo: thêm điểm và thêm vảy.",
    ],
    controls: [["Space / Chuột", "Giữ để lấy lực, thả để quăng"], ["Space / Chuột", "Giật khi phao chìm"], ["Giữ / Thả", "Nâng, hạ khung khi kéo cá"]],
    tiers: ["Ban Ngày", "Hoàng Hôn", "Đêm Trăng"],
    ranks: [[110, 300, 470, 590], [120, 290, 440, 600], [110, 300, 480, 660]],
    base: { gold: 40, xp: 22, advXp: 14, mats: { fish_meat: 2 } },
    bonus: [{ minRank: 3, mats: { fish_scale: 2 } }, { minRank: 4, mats: { pearl: 1 } }],
    keepOnQuit: true, duration: "≈ 2 phút", countdown: false,
  },
  mining: {
    id: "mining", name: "Mỏ Tinh Thạch", short: "Khai khoáng", group: "gather", npc: "Thợ Mỏ Gôm", color: "#9aa3b5", icon: "smash",
    tagline: "Chọn mạch quặng, canh kim chạy qua điểm yếu rồi bổ cuốc thật chuẩn.",
    rules: [
      "Bạn có 30 nhát cuốc. Mỗi mạch có ba lớp: đá, quặng, lõi; lớp trong cứng hơn nhưng quý hơn.",
      "Kim chạy qua lại trên cung nhịp. Bổ khi kim ở vùng vàng là Tốt, đúng vạch trắng là Hoàn Hảo.",
      "Chuỗi nhát chuẩn liên tiếp làm tăng cơ hội Bổ Chí Mạng, rơi gấp đôi quặng. Bổ trượt mất chuỗi và mòn thêm một nhát (tốn 2 nhát).",
      "Mạch hiếm quý hơn nhưng kim nhanh và vùng hẹp hơn. Đứng yên 30 giây thì mỏ đóng cửa.",
    ],
    controls: [["Chuột / 1 2 3", "Chọn mạch quặng"], ["Space / Chuột", "Bổ cuốc"]],
    ranks: [[700, 2000, 3300, 4400], [800, 2000, 3600, 5800], [900, 1900, 3600, 6200]],
    base: { gold: 30, xp: 22, advXp: 14, mats: { stone: 2, coal: 2 } },
    bonus: [{ minRank: 3, mats: { silver_ore: 1 } }, { minRank: 4, mats: { diamond_shard: 1 } }],
    keepOnQuit: true, duration: "≈ 1 phút", countdown: false,
  },
  dig: {
    id: "dig", name: "Đào Kho Báu", short: "Đào kho báu", group: "gather", npc: "Nhà Khảo Cổ Mira", color: "#e0b266", icon: "prism",
    tagline: "Đọc tín hiệu khoảng cách, tránh bẫy và tìm rương cổ trước khi hết lượt đào.",
    rules: [
      "Mỗi ô đã đào hiện số bước (đi chéo cũng là 1 bước) tới kho báu chưa tìm gần nhất. Tìm được kho báu thì các số tự cập nhật.",
      "Ô nứt có dấu đầu lâu báo số bẫy còn ẩn ở tám ô xung quanh. Chuột phải để cắm cờ; ô có cờ không đào được.",
      "Trúng bẫy mất thêm 2 lượt và bị trừ điểm. Lượt đào đầu không bao giờ trúng bẫy. Máy dò (3 lần, không tốn lượt) đếm kho báu chưa tìm trong vùng 3×3.",
      "Tìm thấy rương chính là thắng. Space để dừng và nhận điểm lượt thừa (chưa thấy rương phải bấm 2 lần), hoặc đào tiếp tìm cổ vật.",
    ],
    controls: [["Chuột trái", "Đào ô"], ["Chuột phải", "Cắm / gỡ cờ"], ["E", "Bật / tắt máy dò"], ["Space", "Dừng và nhận thưởng"]],
    tiers: ["Bãi Cát 5×5", "Phế Tích 6×6", "Lăng Mộ 7×7"],
    ranks: [[150, 480, 700, 800], [200, 650, 980, 1100], [200, 700, 1250, 1520]],
    base: { gold: 55, xp: 22, advXp: 14, mats: { herb: 1 } },
    bonus: [{ minRank: 2, mats: { rune_fragment: 1 } }, { minRank: 4, mats: { enh_stone: 1 } }],
    keepOnQuit: true, duration: "≈ 2 phút", countdown: false,
  },
  woodcut: {
    id: "woodcut", name: "Đốn Gỗ Rừng Sồi", short: "Đốn gỗ", group: "gather", npc: "Tiều Phu Bách", color: "#c98a4a", icon: "axe",
    tagline: "Chặt theo nhịp, đổi bên để né cành rơi và giữ chuỗi Hoàn Hảo.",
    rules: [
      "Bấm trái hoặc phải để chặt từ bên đó. Cành cây sắp rơi xuống bên nào thì đừng đứng bên đó.",
      "Vòng nhịp trên gốc cây co lại đều đặn: chặt đúng lúc vòng chạm viền là Nhát Hoàn Hảo. Mỗi nhịp chỉ chặt được một nhát; chặt lệch nhịp không tăng chuỗi.",
      "Thanh thể lực cạn dần, mỗi nhát chặt hồi lại một ít. Trúng cành mất một tim và đứt chuỗi.",
      "Vết chặt phát sáng vàng là Thu Hoạch Chí Mạng: chặt đúng nhịp lúc đó được gấp đôi gỗ. Chuỗi 30 nhát gọi ra cây cổ thụ cho gỗ quý; nhát kết liễu Hoàn Hảo lên cây có hoa linh cho Tinh Chất Thiên Nhiên.",
    ],
    controls: [["A / ←", "Chặt bên trái"], ["D / →", "Chặt bên phải"]],
    ranks: [[1000, 4200, 6800, 9400], [1000, 4400, 8400, 11800], [1000, 4600, 9800, 14600]],
    base: { gold: 28, xp: 22, advXp: 14, mats: { wood: 4, herb: 1 } },
    bonus: [{ minRank: 3, mats: { magic_bark: 1 } }, { minRank: 4, mats: { ancient_wood: 1 } }],
    keepOnQuit: true, duration: "≈ 75 giây", countdown: true,
  },
  slime: {
    id: "slime", name: "Đập Slime", short: "Đập slime", group: "skill", npc: "Cô Chăn Slime Pom", color: "#8fe08a", icon: "smash",
    tagline: "Slime chui lên từ chín cái hang. Đập thật nhanh, nhưng đừng đụng vào slime gai đỏ.",
    rules: [
      "Slime xanh +10 điểm, slime vàng chạy nhanh +50, slime đội mũ cần hai nhát.",
      "Slime gai đỏ là bẫy: đập nhầm bị trừ 30 điểm và mất chuỗi.",
      "Đập trúng liên tiếp tăng hệ số nhân tới x5. Đập hụt vào hang trống làm mất chuỗi.",
      "15 giây cuối Vua Slime xuất hiện: đập liên tục để hạ nó lấy thưởng lớn.",
    ],
    controls: [["Chuột trái", "Đập"], ["Q W E / A S D / Z X C", "Đập theo vị trí hang"]],
    ranks: [[1200, 2400, 4000, 5800], [1600, 3200, 5400, 7600], [1800, 3800, 6400, 9200]],
    base: { gold: 45, xp: 24, advXp: 14, mats: { slime_essence: 3 } },
    bonus: [{ minRank: 3, mats: { refine_dust: 1 } }, { minRank: 4, mats: { refine_dust: 2 } }],
    keepOnQuit: false, duration: "60 giây", countdown: true,
  },
  archery: {
    id: "archery", name: "Trường Bắn Cung", short: "Bắn cung", group: "skill", npc: "Xạ Thủ Lia", color: "#7ee0ff", icon: "arrow",
    tagline: "Kéo dây cho vững tay, ngắm trước đường bay và bắn trúng hồng tâm.",
    rules: [
      "Giữ chuột để kéo dây: tâm ngắm co lại khi lực vừa đủ, rồi run dần nếu giữ quá lâu.",
      "Mũi tên cần thời gian bay, bia càng xa càng phải ngắm đón đầu.",
      "Hồng tâm 100 điểm, các vòng ngoài 60 / 30 / 10; bia càng xa càng được cộng thêm. Bia vàng nhân 3, bia giáp chỉ vỡ khi kéo căng dây.",
      "Trúng liên tiếp để nhân điểm tới ×3. Bắn nhầm bù nhìn dân làng bị trừ 100 điểm và mất chuỗi. Bạn có 24 mũi tên và 60 giây.",
      "Ở độ Khó có gió: nhìn lá cờ để ngắm bù.",
    ],
    controls: [["Chuột", "Ngắm"], ["Giữ chuột trái", "Kéo dây"], ["Thả chuột", "Bắn"]],
    ranks: [[300, 1100, 2800, 5200], [250, 950, 2500, 4800], [150, 650, 2000, 4300]],
    base: { gold: 38, xp: 24, advXp: 14, mats: { combat_token: 1 }, mastery: 60, masteryKind: "bow" },
    bonus: [{ minRank: 3, mats: { combat_token: 1 } }, { minRank: 4, mats: { combat_token: 2 } }],
    keepOnQuit: false, duration: "60 giây", countdown: true,
  },
  sword: {
    id: "sword", name: "Luyện Kiếm", short: "Luyện kiếm", group: "skill", npc: "Thầy Kiếm Ron", color: "#ff8a7a", icon: "sword",
    tagline: "Đọc tín hiệu của hình nhân tập luyện: đỡ, né, rồi phản công.",
    rules: [
      "Ba bài nối tiếp: đỡ 5 đòn chém, lướt né 5 đòn đâm, rồi đấu tập cho tới khi hình nhân cạn thể lực. Qua mỗi bài hồi 1 tim.",
      "Đòn chém có vệt đỏ: bấm đỡ khi vệt sắp chạm người. Đỡ đúng lúc vệt tới mấu vàng là Đỡ Hoàn Hảo, làm hình nhân choáng.",
      "Đòn đâm có vệt vàng không đỡ được: phải lướt né. Độ khó cao có chuỗi 2–3 đòn và đòn nhử (vệt khựng lại rồi mới tới).",
      "Chỉ chém khi hình nhân sơ hở hoặc choáng; chém lúc nó ra đòn sẽ bị phản. Bạn có 3 tim và 80 giây.",
    ],
    controls: [["Chuột trái / J", "Chém"], ["Chuột phải / K", "Đỡ"], ["Space", "Lướt né"]],
    ranks: [[500, 1800, 3700, 4450], [500, 1500, 3800, 5100], [200, 900, 3800, 6200]],
    base: { gold: 38, xp: 24, advXp: 14, mats: { combat_token: 1 }, mastery: 60, masteryKind: "sword" },
    bonus: [{ minRank: 3, mats: { combat_token: 1 } }, { minRank: 4, mats: { combat_token: 2 } }],
    keepOnQuit: false, duration: "≈ 60 giây", countdown: true,
  },
  dodge: {
    id: "dodge", name: "Đấu Trường Né Tránh", short: "Né tránh", group: "skill", npc: "Trọng Tài Zip", color: "#9fe3a8", icon: "dash",
    tagline: "Tám đợt đạn và bẫy. Không có vũ khí, chỉ có đôi chân của bạn.",
    rules: [
      "Mọi vùng nguy hiểm đều hiện cảnh báo trước khi kích hoạt. Vùng xanh là chỗ an toàn.",
      "Lướt có một nhịp bất tử ngắn, hồi trong hơn một giây.",
      "Để đạn sượt qua người, hoặc lướt xuyên tia quét và vòng sóng mà không trúng, là Né Hoàn Hảo: +25 điểm.",
      "Bạn có 3 tim (4 tim ở độ Dễ). Vượt đủ 8 đợt để hoàn thành; đợt không trúng đòn và tim còn lại đều được thưởng.",
    ],
    controls: [["W A S D / Mũi tên", "Di chuyển"], ["Space", "Lướt"]],
    ranks: [[300, 1100, 2500, 3200], [200, 1000, 2400, 3400], [250, 1100, 2400, 3550]],
    base: { gold: 36, xp: 24, advXp: 14, mats: { defense_crystal: 1 } },
    bonus: [{ minRank: 3, mats: { move_stone: 1 } }, { minRank: 4, mats: { move_stone: 1, defense_crystal: 1 } }],
    keepOnQuit: false, duration: "≈ 90 giây", countdown: true,
  },
  forge: {
    id: "forge", name: "Rèn Theo Nhịp", short: "Lò rèn", group: "craft", npc: "Thợ Rèn Bram", color: "#ff9a4a", icon: "fire",
    tagline: "Thổi lửa cho đủ nóng, quai búa đúng nhịp, rồi tôi thép đúng lúc.",
    rules: [
      "Chọn công thức và xem nguyên liệu trước. Chỉ khi bấm Bắt đầu rèn nguyên liệu mới bị trừ.",
      "Ba công đoạn: giữ nhiệt trong vùng vàng, quai búa theo nốt nhịp, và nhúng nước đúng thời điểm. Nung quá tay vào vùng đỏ hoặc gõ thừa ngoài nốt đều bị trừ điểm.",
      "Độ chuẩn quyết định chất lượng: Thường, Tốt, Tuyệt Hảo, Hoàn Mỹ. Chất lượng cao cộng thêm cấp đồ, không đổi độ hiếm.",
      "Bỏ dở giữa chừng: món đồ vẫn được hoàn thành với phần còn lại tính là trượt.",
    ],
    controls: [["Giữ Space", "Thổi bễ giữ nhiệt"], ["Space / Chuột", "Quai búa đúng nhịp"], ["Space / Chuột", "Nhúng nước"]],
    ranks: [[40, 60, 80, 95], [40, 60, 80, 95], [40, 60, 80, 95]],
    base: { gold: 0, xp: 26, advXp: 16 },
    bonus: [{ minRank: 3, mats: { refine_dust: 1 } }, { minRank: 4, mats: { refine_dust: 2 } }],
    keepOnQuit: true, duration: "≈ 35 giây", countdown: true,
  },
  alchemy: {
    id: "alchemy", name: "Vạc Giả Kim", short: "Pha chế", group: "craft", npc: "Giả Kim Sư Luna", color: "#b48cff", icon: "potion",
    tagline: "Thả nguyên liệu đúng thứ tự, giữ lửa vừa tầm và khuấy theo tín hiệu.",
    rules: [
      "Chọn công thức đã biết, hoặc Thử Nghiệm ba nguyên liệu bất kỳ để tìm công thức mới.",
      "Thử nghiệm sai vẫn tiêu hao nguyên liệu. Game sẽ nhắc trước khi bạn xác nhận.",
      "Thả từng nguyên liệu khi bong bóng vạc chuyển xanh (thả sai bị trừ điểm nhưng được thả lại, để quá 7 giây tính trượt), giữ nhiệt trong vạch, rồi khuấy theo mũi tên.",
      "Chất lượng: Hỏng (mất mẻ), Cơ Bản ×1 bình, Tốt ×2, Xuất Sắc ×3.",
    ],
    controls: [["1 2 3 / Chuột", "Thả nguyên liệu"], ["Giữ Space", "Quạt lửa"], ["← ↑ → ↓ / W A S D", "Khuấy theo mũi tên"]],
    ranks: [[40, 60, 80, 95], [40, 60, 80, 95], [40, 60, 80, 95]],
    base: { gold: 0, xp: 26, advXp: 16 },
    keepOnQuit: true, duration: "≈ 45 giây", countdown: true,
  },
  rune: {
    id: "rune", name: "Giải Cổ Ngữ", short: "Cổ ngữ", group: "craft", npc: "Học Giả Odo", color: "#9db4e8", icon: "rift",
    tagline: "Xoay các phiến đá để dòng năng lượng nối nguồn sáng tới mọi ấn cổ.",
    rules: [
      "Chuột trái xoay phải 90°, chuột phải xoay trái. Năng lượng chỉ chảy qua hai phiến có đường khắc khớp nhau ở cả hai phía.",
      "Thắp sáng tất cả ấn cổ để giải bảng. Mỗi bảng đều có lời giải.",
      "Số lượt xoay có hạn và có giới hạn 3 phút. Thừa lượt và giải nhanh thì điểm cao hơn; thắp nhiều ấn bằng một lượt xoay được thưởng dây chuyền.",
      "Phiến khoá vàng không xoay được và đã đúng hướng. Phiến chữ thập xoay không tốn lượt. Gợi ý (E, tối đa 3) xoay đúng một phiến rồi khoá nó, trừ điểm thưởng.",
    ],
    controls: [["Chuột trái", "Xoay phải"], ["Chuột phải", "Xoay trái"], ["E", "Gợi ý (trừ điểm)"]],
    tiers: ["Bảng 4×4", "Bảng 5×5", "Bảng 6×6"],
    ranks: [[200, 650, 900, 1040], [150, 600, 1050, 1400], [200, 750, 1300, 1750]],
    base: { gold: 34, xp: 24, advXp: 14, mats: { rune_fragment: 2 } },
    bonus: [{ minRank: 3, mats: { rune_fragment: 1 } }, { minRank: 4, mats: { enh_stone: 1 } }],
    keepOnQuit: false, duration: "≈ 2 phút", countdown: false,
  },
  petrace: {
    id: "petrace", name: "Đua Thú Cưng", short: "Đua thú", group: "pet", npc: "Chủ Chuồng Nana", color: "#ffb347", icon: "speed",
    tagline: "Đổi làn né chướng ngại, giữ sức cho đoạn nước rút và dùng tuyệt chiêu đúng lúc.",
    rules: [
      "Bốn thú đua trên ba làn. Va chướng ngại sẽ khựng lại; ô tăng tốc cho một cú bứt ngắn.",
      "Giữ nước rút để chạy nhanh hơn nhưng tốn thể lực. Hết thể lực thú sẽ thở dốc.",
      "Mỗi thú có một tuyệt chiêu riêng, hồi sau khi dùng. Bóng đỏ là đá sắp rơi, biển vàng là đường sắp hẹp, vệt SÓNG là làn dưới sắp ngập.",
      "Về đích hạng càng cao, điểm càng cao thì càng nhiều Vé Đua và Bánh Thú Cưng. Thú cưng nhận kinh nghiệm sau mỗi cuộc đua.",
    ],
    controls: [["W / S hoặc ↑ / ↓", "Đổi làn"], ["Giữ Space", "Nước rút"], ["E", "Tuyệt chiêu"]],
    tiers: ["Đường Rừng", "Hẻm Pha Lê", "Bãi Trăng"],
    ranks: [[450, 1300, 1800, 1900], [300, 1000, 1400, 1700], [350, 900, 1300, 1750]],
    base: { gold: 40, xp: 22, advXp: 14, mats: { pet_food: 1, race_token: 1 } },
    bonus: [{ minRank: 3, mats: { race_token: 1 } }, { minRank: 4, mats: { race_token: 2, move_stone: 1 } }],
    keepOnQuit: false, duration: "≈ 55–80 giây", countdown: true,
  },
};

export const MINI_LIST: MiniDef[] = Object.values(MINI_DEFS);

/** Hạng (0..4) của một điểm số ở độ khó `tier`. */
export function rankOf(id: MiniId, tier: number, score: number) {
  const th = MINI_DEFS[id].ranks[Math.max(0, Math.min(2, tier))];
  let r = 0;
  for (let i = 0; i < 4; i++) if (score >= th[i]) r = i + 1;
  return r;
}

export const tierName = (id: MiniId, tier: number) => (MINI_DEFS[id].tiers ?? TIER_NAMES)[tier] ?? TIER_NAMES[tier];
