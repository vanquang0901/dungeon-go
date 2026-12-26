/** Tên các hiệu ứng âm thanh tổng hợp. Tách riêng để mini game dùng mà không kéo theo World. */
export type SfxName =
  | "step" | "swing" | "swingHeavy" | "hit" | "hitHeavy" | "crit" | "shoot" | "cast" | "dash"
  | "hurt" | "coin" | "heal" | "pickup" | "loot" | "explode" | "freeze" | "zap" | "kill"
  | "waveStart" | "waveClear" | "bossRoar" | "bossDie" | "telegraph" | "ult" | "shield"
  | "potion" | "death" | "victory" | "ui" | "upgrade" | "thud" | "spawn" | "poison" | "block"
  // mini game
  | "splash" | "chop" | "clink" | "pop" | "fanfare" | "fail" | "tick" | "reel" | "whoosh";
