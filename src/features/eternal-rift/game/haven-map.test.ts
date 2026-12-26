import { describe, expect, it } from "vitest";
import { emptyInput } from "../core/input";
import { newSave } from "../core/save";
import { MINI_IDS } from "../mini/types";
import { NPCS } from "../render/npcs";
import { STATION_ART } from "../render/stations";
import { createHubMap, DUMMY_POS, insideMap, pointBlocked, type Prop, STATION_KINDS } from "./map";
import { PLAYER_RADIUS } from "./player";
import { World } from "./world";

const map = createHubMap();
const stations = map.props.filter((p) => p.interact);

describe("Rift Haven", () => {
  it("có trạm cho cả 12 mini game và mọi bảng mới, không trạm nào trùng việc", () => {
    const kinds = stations.map((p) => p.interact as string);
    for (const id of MINI_IDS) expect(kinds).toContain(`mini:${id}`);
    for (const k of ["portal", "bag", "weapons", "character", "board", "ranch", "expedition", "journal", "runes"]) expect(kinds).toContain(k);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const p of stations) expect((p.label ?? "").length).toBeGreaterThan(2);
  });

  it("mọi trạm nằm trong sảnh và có hình vẽ", () => {
    for (const p of stations) expect(insideMap(map, p.x, p.y, 60)).toBe(true);
    for (const p of map.props.filter((q) => q.kind === "station")) {
      expect(p.station).toBeTruthy();
      expect(STATION_ART[p.station as keyof typeof STATION_ART]).toBeTruthy();
      expect(STATION_KINDS[p.variant]).toBe(p.station);
    }
    for (const p of map.props.filter((q) => q.kind === "npc")) expect(NPCS[p.npc ?? ""]).toBeTruthy();
  });

  it("các trạm không chồng lên nhau và không chặn điểm xuất phát hay hình nộm", () => {
    const solid = map.obstacles;
    for (let i = 0; i < solid.length; i++) {
      for (let j = i + 1; j < solid.length; j++) {
        const d = Math.hypot(solid[i].x - solid[j].x, solid[i].y - solid[j].y);
        expect(d, `vật cản ${i} và ${j}`).toBeGreaterThan(solid[i].r + solid[j].r - 4);
      }
    }
    expect(pointBlocked(map, map.start.x, map.start.y, PLAYER_RADIUS)).toBe(false);
    expect(pointBlocked(map, DUMMY_POS.x, DUMMY_POS.y, 40)).toBe(false);
    expect(pointBlocked(map, DUMMY_POS.x - 90, DUMMY_POS.y, PLAYER_RADIUS)).toBe(false);
  });

  it("đứng cạnh trạm nào thì bấm F mở đúng trạm đó", () => {
    const world = new World(map, newSave(), null);
    const got: string[] = [];
    world.emit = (ev) => {
      if (ev.type === "interact") got.push(ev.kind);
    };
    const input = emptyInput();
    input.interact = true;
    for (const p of stations) {
      // tìm một chỗ đứng trống quanh trạm, trong tầm với
      const reach = p.reach ?? 130;
      let spot: { x: number; y: number } | null = null;
      for (let a = 0; a < 16 && !spot; a++) {
        for (const k of [0.92, 0.8, 0.68]) {
          const ang = Math.PI / 2 + (a * Math.PI) / 8;
          const x = p.x + Math.cos(ang) * reach * k;
          const y = p.y + Math.sin(ang) * reach * k;
          if (pointBlocked(map, x, y, PLAYER_RADIUS)) continue;
          const others = stations.filter((q: Prop) => q !== p && Math.hypot(q.x - x, q.y - y) / (q.reach ?? 130) < Math.hypot(p.x - x, p.y - y) / reach);
          if (!others.length) {
            spot = { x, y };
            break;
          }
        }
      }
      expect(spot, `không có chỗ đứng để mở ${p.label}`).not.toBeNull();
      if (!spot) continue;
      world.player.x = spot.x;
      world.player.y = spot.y;
      got.length = 0;
      world.update(input, 1 / 60);
      expect(got[0], p.label).toBe(p.interact);
    }
  });

  it("từ điểm xuất phát đi bộ tới được mọi trạm (không trạm nào bị vây kín)", () => {
    // loang trên lưới 24 đơn vị
    const step = 24;
    const key = (x: number, y: number) => `${Math.round(x / step)},${Math.round(y / step)}`;
    const seen = new Set<string>([key(map.start.x, map.start.y)]);
    const queue = [{ x: Math.round(map.start.x / step) * step, y: Math.round(map.start.y / step) * step }];
    while (queue.length) {
      const c = queue.pop() as { x: number; y: number };
      for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const x = c.x + dx;
        const y = c.y + dy;
        const k = key(x, y);
        if (seen.has(k) || pointBlocked(map, x, y, PLAYER_RADIUS + 2)) continue;
        seen.add(k);
        queue.push({ x, y });
      }
    }
    for (const p of stations) {
      const reach = p.reach ?? 130;
      let ok = false;
      for (const k of seen) {
        const [gx, gy] = k.split(",").map(Number);
        if (Math.hypot(gx * step - p.x, gy * step - p.y) < reach * 0.9) {
          ok = true;
          break;
        }
      }
      expect(ok, `không đi tới được ${p.label}`).toBe(true);
    }
  });

  it("thú đang dẫn theo lon ton theo sau người chơi", () => {
    const world = new World(createHubMap(), newSave(), null);
    const input = emptyInput();
    world.update(input, 1 / 60);
    expect(world.pet.id).toBe("honey");
    world.player.x += 300;
    for (let i = 0; i < 240; i++) world.update(input, 1 / 60);
    expect(Math.hypot(world.pet.x - world.player.x, world.pet.y - world.player.y)).toBeLessThan(90);
    world.save.haven.pets.active = null;
    world.update(input, 1 / 60);
    expect(world.pet.id).toBeNull();
  });
});
