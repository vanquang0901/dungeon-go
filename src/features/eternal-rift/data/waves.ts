/**
 * Cấu trúc 15 wave của Dungeon 01 – Enchanted Forest (GDD mục 7.1).
 * Mỗi wave gồm các nhóm spawn; nhóm kế tiếp ra khi tới giờ hoặc khi nhóm
 * trước đã bị dọn sạch (không bắt người chơi đứng chờ).
 */

import type { EliteAffix, MonsterKey } from "./monsters";

export type WaveKind =
  | "normal"
  | "elite"
  | "miniboss"
  | "guardian"
  | "hazard"
  | "event"
  | "final";

export interface SpawnEntry {
  key: MonsterKey;
  count: number;
  affix?: EliteAffix;
}

export interface SpawnGroup {
  /** Giây kể từ đầu wave. */
  at: number;
  spawns: SpawnEntry[];
}

export interface WaveDef {
  n: number;
  kind: WaveKind;
  title: string;
  hint: string;
  groups: SpawnGroup[];
  boss?: MonsterKey;
  /** Hazard môi trường trong wave. */
  hazard?: "brambles" | "riftstorm";
  /** Wave sống sót theo thời gian (giây). */
  surviveFor?: number;
}

export const WAVES: WaveDef[] = [
  {
    n: 1, kind: "normal", title: "Bước chân đầu tiên", hint: "Slime Rừng nhún tới rồi húc. Chém chúng trước khi chúng áp sát.",
    groups: [
      { at: 0, spawns: [{ key: "slime", count: 4 }] },
      { at: 9, spawns: [{ key: "slime", count: 5 }] },
      { at: 19, spawns: [{ key: "slime", count: 6 }] },
    ],
  },
  {
    n: 2, kind: "normal", title: "Bầy đàn kéo tới", hint: "Nấm Bào Tử bắn từ xa. Lướt (Space) để né đạn.",
    groups: [
      { at: 0, spawns: [{ key: "slime", count: 6 }, { key: "spore", count: 2 }] },
      { at: 11, spawns: [{ key: "slime", count: 6 }, { key: "spore", count: 3 }] },
      { at: 23, spawns: [{ key: "slime", count: 7 }, { key: "spore", count: 3 }] },
    ],
  },
  {
    n: 3, kind: "normal", title: "Tiếng móng cào đất", hint: "Heo Gai lấy đà rồi húc thẳng. Né sang ngang khi thấy vệt đỏ.",
    groups: [
      { at: 0, spawns: [{ key: "boar", count: 2 }, { key: "slime", count: 5 }] },
      { at: 12, spawns: [{ key: "boar", count: 2 }, { key: "spore", count: 3 }, { key: "slime", count: 4 }] },
      { at: 25, spawns: [{ key: "boar", count: 3 }, { key: "slime", count: 7 }] },
    ],
  },
  {
    n: 4, kind: "elite", title: "Kẻ tinh nhuệ", hint: "Elite có thanh máu vàng. Kỵ Sĩ Gai đâm thương rất xa.",
    groups: [
      { at: 0, spawns: [{ key: "thorn_knight", count: 1 }, { key: "slime", count: 5 }] },
      { at: 14, spawns: [{ key: "spore", count: 3 }, { key: "boar", count: 2 }] },
      { at: 28, spawns: [{ key: "slime", count: 7 }, { key: "spore", count: 3 }, { key: "boar", count: 1, affix: "swift" }] },
    ],
  },
  {
    n: 5, kind: "miniboss", title: "Vua Slime", hint: "Tránh khỏi bóng đổ khi nó nhảy lên.",
    boss: "king_slime",
    groups: [{ at: 0, spawns: [{ key: "king_slime", count: 1 }] }],
  },
  {
    n: 6, kind: "normal", title: "Phối hợp tác chiến", hint: "Ma Trơi lượn vòng rồi xẹt qua người. Đừng đứng yên.",
    groups: [
      { at: 0, spawns: [{ key: "wisp", count: 4 }, { key: "slime", count: 7 }, { key: "spore", count: 3 }] },
      { at: 10, spawns: [{ key: "boar", count: 3 }, { key: "wisp", count: 5 }, { key: "spore", count: 3 }] },
      { at: 21, spawns: [{ key: "slime", count: 9 }, { key: "wisp", count: 5 }, { key: "brute", count: 1 }] },
      { at: 32, spawns: [{ key: "boar", count: 2, affix: "swift" }, { key: "spore", count: 4 }, { key: "slime", count: 6 }] },
    ],
  },
  {
    n: 7, kind: "hazard", title: "Rừng gai trỗi dậy", hint: "Bụi gai độc trồi lên từ mặt đất. Rời khỏi vòng tím ngay!",
    hazard: "brambles",
    groups: [
      { at: 0, spawns: [{ key: "brute", count: 1 }, { key: "slime", count: 8 }, { key: "spore", count: 2 }] },
      { at: 11, spawns: [{ key: "brute", count: 1 }, { key: "wisp", count: 6 }, { key: "spore", count: 4 }] },
      { at: 23, spawns: [{ key: "boar", count: 4 }, { key: "slime", count: 8 }, { key: "spore", count: 3 }] },
      { at: 35, spawns: [{ key: "brute", count: 1, affix: "bulwark" }, { key: "wisp", count: 5 }, { key: "slime", count: 6 }] },
    ],
  },
  {
    n: 8, kind: "normal", title: "Những kẻ chữa lành", hint: "Tiên Hoa Dại hồi máu cho cả bầy. Hạ chúng trước tiên.",
    groups: [
      { at: 0, spawns: [{ key: "fairy", count: 2 }, { key: "brute", count: 1 }, { key: "slime", count: 8 }, { key: "boar", count: 2 }] },
      { at: 12, spawns: [{ key: "fairy", count: 2 }, { key: "brute", count: 1 }, { key: "spore", count: 5 }, { key: "wisp", count: 5 }] },
      { at: 25, spawns: [{ key: "fairy", count: 2 }, { key: "boar", count: 4 }, { key: "slime", count: 9 }] },
      { at: 38, spawns: [{ key: "brute", count: 2 }, { key: "spore", count: 4 }, { key: "wisp", count: 5 }] },
    ],
  },
  {
    n: 9, kind: "elite", title: "Song sát tinh nhuệ", hint: "Hai Elite cùng lúc. Pháp Sư Nấm Cổ gọi mưa bào tử.",
    groups: [
      { at: 0, spawns: [{ key: "thorn_knight", count: 1 }, { key: "sporecaster", count: 1 }, { key: "slime", count: 8 }] },
      { at: 14, spawns: [{ key: "wisp", count: 6 }, { key: "boar", count: 4 }, { key: "fairy", count: 1 }] },
      { at: 28, spawns: [{ key: "brute", count: 2 }, { key: "spore", count: 5 }, { key: "slime", count: 8, affix: "volatile" }] },
      { at: 42, spawns: [{ key: "boar", count: 3, affix: "swift" }, { key: "wisp", count: 6 }, { key: "spore", count: 3 }] },
    ],
  },
  {
    n: 10, kind: "guardian", title: "Hộ Vệ Cổ Thụ", hint: "Rễ cây trồi lên theo vệt đỏ. Đánh khi nó nghỉ lấy sức.",
    boss: "treant",
    groups: [{ at: 0, spawns: [{ key: "treant", count: 1 }] }],
  },
  {
    n: 11, kind: "normal", title: "Cơn lũ quái vật", hint: "Mật độ quái tăng mạnh. Dùng kỹ năng diện rộng.",
    groups: [
      { at: 0, spawns: [{ key: "slime", count: 11 }, { key: "wisp", count: 6 }, { key: "boar", count: 3 }] },
      { at: 10, spawns: [{ key: "spore", count: 6 }, { key: "brute", count: 2 }, { key: "fairy", count: 2 }, { key: "slime", count: 5 }] },
      { at: 20, spawns: [{ key: "slime", count: 10 }, { key: "wisp", count: 7 }, { key: "boar", count: 4 }] },
      { at: 31, spawns: [{ key: "brute", count: 2, affix: "bulwark" }, { key: "spore", count: 6 }, { key: "slime", count: 8, affix: "volatile" }] },
    ],
  },
  {
    n: 12, kind: "normal", title: "Kho báu biết chạy", hint: "Slime Hoàng Kim chỉ biết trốn. Hạ kịp để nhận núi vàng!",
    groups: [
      { at: 0, spawns: [{ key: "gold_slime", count: 2 }, { key: "boar", count: 2, affix: "swift" }, { key: "slime", count: 10 }] },
      { at: 11, spawns: [{ key: "brute", count: 1, affix: "bulwark" }, { key: "slime", count: 6, affix: "volatile" }, { key: "spore", count: 5 }, { key: "wisp", count: 5 }] },
      { at: 22, spawns: [{ key: "gold_slime", count: 1 }, { key: "wisp", count: 7 }, { key: "fairy", count: 2 }, { key: "boar", count: 3 }] },
      { at: 34, spawns: [{ key: "slime", count: 10 }, { key: "spore", count: 5 }, { key: "brute", count: 1 }] },
    ],
  },
  {
    n: 13, kind: "event", title: "Bão Rift", hint: "Sống sót 50 giây. Sét Rift đánh xuống những vòng tím.",
    hazard: "riftstorm", surviveFor: 50,
    groups: [
      { at: 0, spawns: [{ key: "slime", count: 10 }, { key: "wisp", count: 5 }] },
      { at: 12, spawns: [{ key: "boar", count: 4 }, { key: "spore", count: 5 }] },
      { at: 24, spawns: [{ key: "wisp", count: 9 }, { key: "brute", count: 2 }] },
      { at: 36, spawns: [{ key: "slime", count: 12 }, { key: "boar", count: 4, affix: "swift" }] },
    ],
  },
  {
    n: 14, kind: "elite", title: "Cận vệ của Nữ Hoàng", hint: "Đội cận vệ tinh nhuệ chặn trước cổng Rift.",
    groups: [
      { at: 0, spawns: [{ key: "thorn_knight", count: 2 }, { key: "fairy", count: 2 }, { key: "slime", count: 8 }] },
      { at: 16, spawns: [{ key: "sporecaster", count: 1 }, { key: "brute", count: 2, affix: "bulwark" }, { key: "wisp", count: 7 }, { key: "spore", count: 3 }] },
      { at: 32, spawns: [{ key: "boar", count: 4, affix: "swift" }, { key: "spore", count: 5 }, { key: "fairy", count: 1 }, { key: "slime", count: 8, affix: "volatile" }] },
      { at: 48, spawns: [{ key: "thorn_knight", count: 1 }, { key: "wisp", count: 6 }, { key: "slime", count: 6 }] },
    ],
  },
  {
    n: 15, kind: "final", title: "Nyx, Nữ Hoàng Bướm Vực Thẳm", hint: "Né chuỗi bổ nhào, rồi phản công lúc Nyx kiệt sức đáp xuống đất.",
    boss: "nyx",
    groups: [{ at: 0, spawns: [{ key: "nyx", count: 1 }] }],
  },
];

export const WAVE_KIND_LABEL: Record<WaveKind, string> = {
  normal: "Quái thường",
  elite: "Elite",
  miniboss: "Mini Boss",
  guardian: "Hộ Vệ",
  hazard: "Hiểm họa",
  event: "Sự kiện",
  final: "Boss cuối",
};

export const TOTAL_WAVES = WAVES.length;
