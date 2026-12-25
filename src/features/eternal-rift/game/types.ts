/** Kiểu dữ liệu của các thực thể gameplay. Không chứa thông tin hiển thị. */

import type { Item } from "../data/equipment";
import type { EliteAffix, MonsterDef, MonsterKey } from "../data/monsters";

export type Element =
  | "physical"
  | "fire"
  | "ice"
  | "lightning"
  | "poison"
  | "arcane"
  | "light";

export type DamageSource = "basic" | "skill" | "ult" | "proc" | "dot" | "summon";

export interface HitOpts {
  element?: Element;
  source?: DamageSource;
  knock?: number;
  /** Hướng đẩy lùi; mặc định là hướng từ người chơi tới quái. */
  knockAngle?: number;
  stun?: number;
  /** Không kích hoạt hiệu ứng on-hit (tránh proc dây chuyền vô hạn). */
  noProc?: boolean;
  hitstop?: number;
  forceCrit?: boolean;
  noCrit?: boolean;
  /** Gây Lạnh / Đóng băng trực tiếp (giây). */
  freeze?: number;
  burn?: boolean;
  slow?: number;
}

export interface EnemyStatus {
  burn: number;
  burnDps: number;
  poison: number;
  poisonStacks: number;
  poisonDps: number;
  chill: number;
  chillStacks: number;
  frozen: number;
  stun: number;
  slow: number;
  slowAmt: number;
  dotT: number;
}

export type EnemyAnim =
  | "idle"
  | "move"
  | "windup"
  | "attack"
  | "cast"
  | "stun"
  | "air"
  | "rest";

export interface Enemy {
  id: number;
  def: MonsterDef;
  key: MonsterKey;
  x: number;
  y: number;
  z: number;
  /** Vận tốc bị đẩy lùi. */
  kx: number;
  ky: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  dmg: number;
  speed: number;
  radius: number;
  facing: 1 | -1;
  angle: number;
  state: string;
  stateT: number;
  anim: EnemyAnim;
  animT: number;
  cd: number;
  cd2: number;
  tx: number;
  ty: number;
  hitFlash: number;
  status: EnemyStatus;
  affix: EliteAffix | null;
  elite: boolean;
  boss: boolean;
  spawnT: number;
  dead: boolean;
  deathT: number;
  phase: number;
  /** Bộ nhớ tạm cho AI. */
  mem: Record<string, number>;
  seed: number;
  invuln: boolean;
  didHit: boolean;
  /** Thời gian còn lại trước khi Linh Kiếm / Vòng Gai chạm lại được. */
  auraCd: number;
  summoned: boolean;
  scale: number;
}

export type ProjKind =
  | "arrow"
  | "bigarrow"
  | "star"
  | "bolt"
  | "orb"
  | "wave"
  | "spore"
  | "slimeball"
  | "petal"
  | "thorn"
  | "seed"
  | "fairybolt"
  | "moon";

export interface Projectile {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  age: number;
  owner: "player" | "enemy";
  /** Người chơi: hệ số theo ATK. Quái: sát thương tuyệt đối. */
  dmg: number;
  element: Element;
  source: DamageSource;
  pierce: number;
  hit: Set<number>;
  kind: ProjKind;
  homing: number;
  target: Enemy | null;
  explodeR: number;
  knock: number;
  color: string;
  size: number;
  /** Tăng tốc theo thời gian (đạn boss). */
  accel: number;
  /** Đạn đi vòng: vận tốc góc. */
  curve: number;
}

export type ZoneStyle =
  | "warn"
  | "fire"
  | "poison"
  | "arrows"
  | "rift"
  | "thorn"
  | "light"
  | "lightning"
  | "slime"
  | "root"
  | "frost"
  | "bramble"
  | "moon"
  | "beam"
  | "meteor"
  | "slam"
  | "shadow"
  | "seed"
  | "heal";

export interface Zone {
  id: number;
  x: number;
  y: number;
  shape: "circle" | "line";
  r: number;
  angle: number;
  len: number;
  width: number;
  /** Thời gian cảnh báo trước khi kích hoạt. */
  delay: number;
  t: number;
  /** Thời gian tồn tại sau khi kích hoạt (gây sát thương theo nhịp tick). */
  linger: number;
  tick: number;
  tickT: number;
  owner: "player" | "enemy";
  dmg: number;
  /** Hệ số sát thương mỗi nhịp tick (mặc định bằng dmg). */
  tickDmg: number;
  element: Element;
  source: DamageSource;
  style: ZoneStyle;
  slow: number;
  pull: number;
  stun: number;
  knock: number;
  triggered: boolean;
  onTrigger: ((z: Zone) => void) | null;
  onEnd: ((z: Zone) => void) | null;
  /** Đi theo một thực thể (ví dụ vòng cảnh báo bám theo quái). */
  follow: Enemy | null;
  color: string;
  burn: boolean;
  freeze: number;
}

export type PickupKind = "gold" | "heal" | "shard" | "loot";

export interface Pickup {
  kind: PickupKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  value: number;
  item: Item | null;
  t: number;
  magnet: boolean;
  seed: number;
}

export interface SpawnMarker {
  x: number;
  y: number;
  t: number;
  dur: number;
  key: MonsterKey;
  affix: EliteAffix | null;
  summoned: boolean;
  big: boolean;
}
