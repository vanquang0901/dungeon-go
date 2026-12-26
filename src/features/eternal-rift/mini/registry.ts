/** Bảng tra MiniId → hàm tạo. Mỗi mini game sống trong một file riêng và export `create`. */

import { create as alchemy } from "./alchemy";
import { create as archery } from "./archery";
import { create as dig } from "./dig";
import { create as dodge } from "./dodge";
import { create as fishing } from "./fishing";
import { create as forge } from "./forge";
import { create as mining } from "./mining";
import { create as petrace } from "./petrace";
import { create as rune } from "./rune";
import { create as slime } from "./slime";
import { create as sword } from "./sword";
import type { MiniFactory, MiniId } from "./types";
import { create as woodcut } from "./woodcut";

export const MINI_FACTORY: Record<MiniId, MiniFactory> = {
  fishing, mining, dig, woodcut, slime, archery, sword, dodge, forge, alchemy, rune, petrace,
};
