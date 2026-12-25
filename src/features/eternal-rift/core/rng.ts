/** Bộ sinh số ngẫu nhiên có seed (mulberry32) để loot, wave và map tái lập được. */
export class Rng {
  private s: number;

  constructor(seed = (Math.random() * 0xffffffff) >>> 0) {
    this.s = seed >>> 0 || 1;
  }

  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a: number, b: number) {
    return a + (b - a) * this.next();
  }

  /** Số nguyên trong [a, b]. */
  int(a: number, b: number) {
    return Math.floor(this.range(a, b + 1));
  }

  chance(p: number) {
    return this.next() < p;
  }

  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** Chọn theo trọng số. Trả về phần tử đầu nếu tổng trọng số bằng 0. */
  weighted<T>(items: readonly T[], weight: (item: T) => number): T {
    let total = 0;
    for (const it of items) total += Math.max(0, weight(it));
    if (total <= 0) return items[0];
    let r = this.next() * total;
    for (const it of items) {
      r -= Math.max(0, weight(it));
      if (r <= 0) return it;
    }
    return items[items.length - 1];
  }

  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}

export const rnd = (a = 0, b = 1) => a + (b - a) * Math.random();
export const rndInt = (a: number, b: number) => Math.floor(rnd(a, b + 1));
export const rndPick = <T,>(arr: readonly T[]): T =>
  arr[Math.floor(Math.random() * arr.length)];
