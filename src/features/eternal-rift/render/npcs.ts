/**
 * Dân cư Rift Haven: mỗi trạm có một người trông coi đứng cạnh. Họ dùng chung bộ
 * vẽ chibi với nhân vật chính, chỉ khác ngoại hình và trang phục.
 */

import type { Appearance, Outfit } from "./chibi";

export interface NpcDef {
  name: string;
  look: Appearance;
  outfit: Outfit;
  /** Câu chào hiện trên đầu khi người chơi lại gần. */
  hello: string;
}

const m = (skin: string, hair: string, eyes: string): Appearance => ({ gender: "male", skin, hair, eyes });
const f = (skin: string, hair: string, eyes: string): Appearance => ({ gender: "female", skin, hair, eyes });

export const NPCS: Record<string, NpcDef> = {
  fishing: {
    name: "Ông Lão Bến Hồ", hello: "Hôm nay cá cắn lắm đấy!", look: m("#f0c9a0", "#eeeeee", "#5a6b7a"),
    outfit: {
      head: { kind: "leaf_cap", main: "#e6cf8a", trim: "#b98a4a", accent: "#7fc65c" },
      armor: { kind: "tunic", main: "#5b8fb6", trim: "#e6f0f7", accent: "#f2c14e" },
      pants: { kind: "shorts", main: "#8a6a4a", trim: "#5a4030" }, boots: { main: "#8a5a3c", trim: "#5a3a26" },
    },
  },
  mining: {
    name: "Thợ Mỏ Gôm", hello: "Mạch quặng mới lộ ra kìa!", look: m("#e8b890", "#5a3a26", "#3a2a22"),
    outfit: {
      head: { kind: "iron_helm", main: "#9aa3b5", trim: "#5c6475", accent: "#ffd76a" },
      armor: { kind: "shirt", main: "#7a6a5a", trim: "#4a3f36", accent: "#f2c14e" },
      pants: { kind: "long", main: "#4b4654", trim: "#2f2b36" }, gloves: { main: "#8a6a4a", trim: "#5a4030" }, boots: { main: "#3a2a22", trim: "#221814" },
    },
  },
  dig: {
    name: "Nhà Khảo Cổ Mira", hello: "Máy dò vừa kêu ở bãi cát…", look: f("#fde0c4", "#c96a4a", "#3f8f6a"),
    outfit: {
      head: { kind: "feather_cap", main: "#d9c08a", trim: "#8a6a4a", accent: "#ff8a7a" },
      armor: { kind: "coat", main: "#c9a878", trim: "#8a6a4a", accent: "#fff3d6" },
      pants: { kind: "long", main: "#7a8a6a", trim: "#566246" }, boots: { main: "#8a5a3c", trim: "#5a3a26" },
    },
  },
  woodcut: {
    name: "Tiều Phu Bách", hello: "Chặt đúng nhịp mới ngọt tay.", look: m("#f0c9a0", "#a8542c", "#4a6a3a"),
    outfit: {
      armor: { kind: "shirt", main: "#d9584a", trim: "#8a2e26", accent: "#fff3d6" },
      pants: { kind: "long", main: "#5a6a8a", trim: "#3a4660" }, gloves: { main: "#c98a4a", trim: "#8a5a2c" }, boots: { main: "#6a4630", trim: "#3f2a1c" },
    },
  },
  slime: {
    name: "Cô Chăn Slime Pom", hello: "Tụi nhỏ hôm nay quậy lắm!", look: f("#fde0c4", "#7fc65c", "#3f8f4a"),
    outfit: {
      head: { kind: "leaf_cap", main: "#8fe08a", trim: "#4f9f4a", accent: "#fff3d6" },
      armor: { kind: "tunic", main: "#bfe8a0", trim: "#6fae5a", accent: "#ff9db5" },
      pants: { kind: "shorts", main: "#fff3d6", trim: "#d9c8a0" }, boots: { main: "#6fae5a", trim: "#3f7a36" },
    },
  },
  archery: {
    name: "Xạ Thủ Lia", hello: "Nín thở rồi hãy buông dây.", look: f("#fde0c4", "#f2d06b", "#2fa7b5"),
    outfit: {
      head: { kind: "feather_cap", main: "#4f9f6a", trim: "#2f6a44", accent: "#ff6b7d" },
      armor: { kind: "tunic", main: "#5fae7a", trim: "#2f6a44", accent: "#f2c14e", cape: "#3f7a56" },
      pants: { kind: "long", main: "#8a6a4a", trim: "#5a4030" }, gloves: { main: "#8a5a3c", trim: "#5a3a26" }, boots: { main: "#6a4630", trim: "#3f2a1c" },
      weapon: { kind: "bow", tier: 1, blade: "#c98a4a", trim: "#f2c14e", gem: "#7ee0ff" },
    },
  },
  sword: {
    name: "Thầy Kiếm Ron", hello: "Đọc đòn trước, ra đòn sau.", look: m("#e8b890", "#9a9aa8", "#5a4a8a"),
    outfit: {
      armor: { kind: "plate", main: "#b8c0d0", trim: "#6a7286", accent: "#ff8a7a", pauldrons: true },
      pants: { kind: "greaves", main: "#8a92a6", trim: "#565e72" }, gloves: { main: "#8a92a6", trim: "#565e72" }, boots: { main: "#565e72", trim: "#3a4052" },
      weapon: { kind: "sword", tier: 1, blade: "#e6edf7", trim: "#f2c14e", gem: "#ff6b7d" },
    },
  },
  dodge: {
    name: "Trọng Tài Zip", hello: "Chân nhanh hơn mắt, nhớ nhé!", look: m("#d9a878", "#2f2b36", "#f2c14e"),
    outfit: {
      armor: { kind: "shirt", main: "#ffd76a", trim: "#3a2a33", accent: "#3a2a33" },
      pants: { kind: "shorts", main: "#3a2a33", trim: "#201820" }, boots: { main: "#fff3d6", trim: "#d9584a", wings: true },
    },
  },
  forge: {
    name: "Thợ Rèn Bram", hello: "Lửa đang đẹp, rèn thôi!", look: m("#e8b890", "#e07a3a", "#6a4a2a"),
    outfit: {
      armor: { kind: "coat", main: "#8a5a3c", trim: "#4a2f20", accent: "#ff9a4a" },
      pants: { kind: "long", main: "#4b4654", trim: "#2f2b36" }, gloves: { main: "#5a4030", trim: "#3a281c" }, boots: { main: "#3a2a22", trim: "#221814" },
    },
  },
  alchemy: {
    name: "Giả Kim Sư Luna", hello: "Thả đúng thứ tự, đừng vội khuấy.", look: f("#fde0c4", "#b48cff", "#8a5ae0"),
    outfit: {
      head: { kind: "witch_hat", main: "#6a4ab0", trim: "#f2c14e", accent: "#7ee0ff" },
      armor: { kind: "robe", main: "#8a6ad0", trim: "#4a3290", accent: "#f2c14e" },
      boots: { main: "#4a3290", trim: "#2f2060" },
      weapon: { kind: "staff", tier: 1, blade: "#8a5a3c", trim: "#f2c14e", gem: "#7ee0ff" },
    },
  },
  rune: {
    name: "Học Giả Odo", hello: "Mỗi phiến đá là một câu đố.", look: m("#f0c9a0", "#f4f0e6", "#5a7ab0"),
    outfit: {
      armor: { kind: "robe", main: "#5a7ab0", trim: "#32487a", accent: "#e8f0ff" },
      boots: { main: "#32487a", trim: "#1f2e52" },
    },
  },
  petrace: {
    name: "Chủ Chuồng Nana", hello: "Bọn nhỏ đang đòi chạy đua kìa!", look: f("#fde0c4", "#ff9db5", "#c2557a"),
    outfit: {
      armor: { kind: "tunic", main: "#ffb347", trim: "#c9762a", accent: "#fff3d6" },
      pants: { kind: "shorts", main: "#fff3d6", trim: "#d9c8a0" }, boots: { main: "#c9762a", trim: "#8a4e1a" },
    },
  },
  board: {
    name: "Thư Ký Hội Pim", hello: "Có nhiệm vụ mới cho bạn đây!", look: f("#f0c9a0", "#5a3a26", "#3f8f6a"),
    outfit: {
      head: { kind: "feather_cap", main: "#d9584a", trim: "#8a2e26", accent: "#f2c14e" },
      armor: { kind: "coat", main: "#d9584a", trim: "#8a2e26", accent: "#f2c14e" },
      pants: { kind: "long", main: "#4b4654", trim: "#2f2b36" }, boots: { main: "#3a2a22", trim: "#221814" },
    },
  },
  expedition: {
    name: "Trưởng Đoàn Rook", hello: "Đoàn sẵn sàng lên đường.", look: m("#d9a878", "#3a2a22", "#4a6a3a"),
    outfit: {
      head: { kind: "leaf_cap", main: "#6a8a4a", trim: "#46602e", accent: "#f2c14e" },
      armor: { kind: "coat", main: "#6a8a4a", trim: "#46602e", accent: "#fff3d6", cape: "#8a6a4a" },
      pants: { kind: "long", main: "#8a6a4a", trim: "#5a4030" }, gloves: { main: "#8a5a3c", trim: "#5a3a26" }, boots: { main: "#5a4030", trim: "#3a281c" },
    },
  },
};
