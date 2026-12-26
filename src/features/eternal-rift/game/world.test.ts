import { describe, expect, it } from "vitest";
import { emptyInput } from "../core/input";
import { dist } from "../core/math";
import { newSave } from "../core/save";
import { MONSTERS } from "../data/monsters";
import { createDungeonMap, createHubMap, DUMMY_POS, insideMap } from "./map";
import { PLAYER_RADIUS } from "./player";
import { newRun } from "./run";
import { isSolid, World } from "./world";

const DT = 1 / 60;

function step(world: World, input = emptyInput(), seconds = 1) {
  for (let i = 0; i < Math.round(seconds / DT); i++) world.update(input, DT);
}

/** Hub có sẵn hình nộm đã hiện hình xong, người chơi đứng bên trái nó. */
function hubWithDummy(gap: number) {
  const world = new World(createHubMap(), newSave(), null);
  const dummy = world.spawnEnemy("dummy", DUMMY_POS.x, DUMMY_POS.y);
  step(world, emptyInput(), 1.5);
  world.player.x = dummy.x - gap;
  world.player.y = dummy.y;
  return { world, dummy };
}

describe("thân quái chặn người chơi", () => {
  it("giữ chuột đánh thường không lao xuyên qua hình nộm", () => {
    const { world, dummy } = hubWithDummy(90);
    const p = world.player;
    const input = emptyInput();
    // con trỏ đứng yên ở phía bên kia hình nộm, giữ chuột trái suốt 4 giây
    input.aimOverride = true;
    input.aimX = dummy.x + 300;
    input.aimY = dummy.y;
    input.attack = true;
    let closest = Infinity;
    for (let i = 0; i < 4 / DT; i++) {
      input.attackPressed = i === 0;
      world.update(input, DT);
      closest = Math.min(closest, dist(p.x, p.y, dummy.x, dummy.y));
    }
    expect(p.x).toBeLessThan(dummy.x);
    expect(closest).toBeGreaterThanOrEqual(PLAYER_RADIUS + dummy.radius - 0.5);
    // vẫn đứng trong tầm chém và đánh trúng đều tay
    expect(dist(p.x, p.y, dummy.x, dummy.y)).toBeLessThan(100);
    expect(world.dummy.dps).toBeGreaterThan(0);
  });

  it("đi bộ thẳng vào hình nộm thì dừng ở mép thân", () => {
    const { world, dummy } = hubWithDummy(120);
    const p = world.player;
    const input = emptyInput();
    input.moveX = 1;
    step(world, input, 2);
    expect(p.x).toBeLessThan(dummy.x);
    expect(dist(p.x, p.y, dummy.x, dummy.y)).toBeGreaterThanOrEqual(PLAYER_RADIUS + dummy.radius * 0.9 - 0.5);
  });

  it("lướt xuyên qua được, dừng bên trong thì bị đẩy ra ngoài", () => {
    const { world, dummy } = hubWithDummy(0);
    const p = world.player;
    step(world, emptyInput(), 0.5);
    expect(dist(p.x, p.y, dummy.x, dummy.y)).toBeGreaterThanOrEqual(PLAYER_RADIUS + dummy.radius * 0.9 - 0.5);
  });

  it("boss, hình nộm, quái đỡ đòn và Elite là vật cản; quái nhỏ thì không", () => {
    const world = new World(createDungeonMap(7), newSave(), newRun(7, 0, "sword"));
    const solid = (key: keyof typeof MONSTERS) => isSolid(world.spawnEnemy(key, 0, 0));
    expect(solid("king_slime")).toBe(true);
    expect(solid("treant")).toBe(true);
    expect(solid("nyx")).toBe(true);
    expect(solid("dummy")).toBe(true);
    expect(solid("brute")).toBe(true);
    expect(solid("thorn_knight")).toBe(true);
    expect(solid("slime")).toBe(false);
    expect(solid("wisp")).toBe(false);
  });
});

describe("vùng hiệu ứng", () => {
  it("boss chết vì đòn dạng vùng không làm hỏng vòng lặp cập nhật", () => {
    const world = new World(createDungeonMap(7), newSave(), newRun(7, 0, "sword"));
    const boss = world.spawnEnemy("king_slime", 0, -200);
    step(world, emptyInput(), 3);
    boss.hp = 1;
    boss.phase = 1; // đã qua màn chuyển phase (lúc đó boss bất tử)
    // nhiều vùng của quái đứng trước trong danh sách, vùng của người chơi kích hoạt sau cùng
    for (let i = 0; i < 4; i++) world.addZone({ x: 600, y: 300 + i, r: 40, delay: 9, owner: "enemy", dmg: 1 });
    world.addZone({ x: boss.x, y: boss.y, r: 200, delay: 0.05, owner: "player", dmg: 5 });
    expect(() => step(world, emptyInput(), 0.5)).not.toThrow();
    expect(boss.dead).toBe(true);
    expect(world.zones.every((z) => z.owner === "player")).toBe(true);
  });
});

describe("người chơi gục ngã", () => {
  it("xác bị hất văng ở sát rìa vẫn nằm trong arena", () => {
    const world = new World(createDungeonMap(11), newSave(), newRun(11, 0, "sword"));
    world.startWave(1);
    step(world, emptyInput(), 2);
    const p = world.player;
    const { ax } = world.map;
    // đứng sát mép phải rồi nhận đòn kết liễu đẩy thẳng ra ngoài
    p.x = ax - PLAYER_RADIUS - 30;
    p.y = 0;
    p.invuln = 0;
    p.shield = 0;
    p.stats.dodge = 0;
    p.hp = 1;
    world.damagePlayer(9999, p.x - 60, p.y, { knock: 600, pierceIframe: true });
    expect(p.dead).toBe(true);
    step(world, emptyInput(), 2);
    expect(insideMap(world.map, p.x, p.y, PLAYER_RADIUS)).toBe(true);
  });
});
