"use client";

/** Màn hình ở Trại: túi đồ & rèn, chọn vũ khí / vào Rift, nhân vật. */

import { type CSSProperties, useEffect, useMemo, useState } from "react";
import { formatNumber, formatTime } from "../core/math";
import { EYE_COLORS, HAIR_COLORS, INVENTORY_CAP, MAX_MASTERY, masteryLevel, SKIN_COLORS, xpForLevel } from "../core/save";
import { type Item, RARITIES, RARITY_INFO, type Rarity, type Slot, SLOT_NAME, SLOTS } from "../data/equipment";
import { DIFFICULTIES, MONSTERS } from "../data/monsters";
import { WAVE_KIND_LABEL, WAVES } from "../data/waves";
import { type AbilitySlot, WEAPONS } from "../data/weapons";
import type { Game, UiState } from "../game/game";
import {
  baseOf, canEnhance, canUseOffhand, enhanceCost, equippedItems, findFusionFodder, fusionCost, itemPower,
  MAX_STAR, outfitOf, salvageValue, setCounts,
} from "../game/items";
import { computeStats, powerScore } from "../game/stats";
import type { WeaponKind } from "../render/chibi";
import type { AnimName } from "../render/chibiAnim";
import { Btn, ChibiPreview, Icon, ItemDetail, ItemTile, Key, Meter } from "./parts";
import { PotionCarry } from "./HavenScreens";
import { MatIcon } from "./MiniScreens";

const KINDS: WeaponKind[] = ["sword", "greatsword", "bow", "staff"];
const SLOT_LABEL: Record<AbilitySlot, string> = { rmb: "Chuột phải", q: "Q", e: "E", r: "R" };

function StatSheet({ game }: { game: Game }) {
  const st = computeStats(game.save, game.world.run?.mods ?? null);
  const rows: [string, string][] = [
    ["Sát thương", String(Math.round(st.atk * st.dmgMult))],
    ["Máu tối đa", String(st.maxHp)],
    ["Giáp", String(Math.round(st.def))],
    ["Chí mạng", `${Math.round(st.crit * 100)}%`],
    ["ST chí mạng", `${Math.round(st.critDmg * 100)}%`],
    ["Tốc đánh", `${Math.round(st.atkSpeed * 100)}%`],
    ["Tốc chạy", String(Math.round(st.moveSpeed))],
    ["Hồi chiêu", `-${Math.round(st.cdr * 100)}%`],
    ["Hút máu", `${(st.lifesteal * 100).toFixed(1)}%`],
    ["Né tránh", `${Math.round(st.dodge * 100)}%`],
  ];
  return (
    <div className="rift-statgrid">
      {rows.map(([k, v]) => (
        <div key={k}><span>{k}</span><b>{v}</b></div>
      ))}
      <div className="is-wide"><span>Lực chiến</span><b className="rift-gold">{formatNumber(powerScore(st))}</b></div>
    </div>
  );
}

/* --------------------------------- túi đồ -------------------------------- */

export function InventoryScreen({ game, ui }: { game: Game; ui: UiState }) {
  const save = game.save;
  const [filter, setFilter] = useState<Slot | "all">("all");
  const [sel, setSel] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);
  const worn = equippedItems(save.inventory, save.equipped);
  // chỉ đánh dấu món đang thật sự có tác dụng: tay phụ bị vũ khí hai tay khoá thì không tính
  const wornUids = new Set((Object.values(worn) as Item[]).map((i) => i.uid));
  const outfit = useMemo(() => outfitOf(equippedItems(save.inventory, save.equipped)), [save.inventory, save.equipped, ui.rev]); // eslint-disable-line react-hooks/exhaustive-deps -- rev báo save đã đổi tại chỗ
  const items = useMemo(() => {
    const list = save.inventory.filter((i) => filter === "all" || baseOf(i).slot === filter);
    return list.sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity) || itemPower(b) - itemPower(a));
  }, [save.inventory, filter, ui.rev]); // eslint-disable-line react-hooks/exhaustive-deps -- rev báo save đã đổi tại chỗ
  const item = save.inventory.find((i) => i.uid === sel) ?? null;
  const inRun = ui.scene === "run";
  useEffect(() => () => game.markSeen(), [game]);

  const isWorn = item ? wornUids.has(item.uid) : false;
  const slot = item ? baseOf(item).slot : null;
  const current = slot ? worn[slot] ?? null : null;
  const cost = item && canEnhance(item) ? enhanceCost(item) : null;
  const fodder = item ? findFusionFodder(item, save.inventory, save.equipped) : null;
  const sv = item ? salvageValue(item) : null;

  return (
    <div className="rift-modal">
      <div className="rift-panel rift-inv">
        <header className="rift-inv-head">
          <h2>Túi đồ & Rèn</h2>
          <div className="rift-wallet">
            <span><Icon name="coin" color="#f2c14e" size={24} />{formatNumber(save.gold)}</span>
            <span><Icon name="shard" color="#c9a0ff" size={24} />{formatNumber(save.shards)}</span>
          </div>
          <Btn kind="plain" small onClick={() => game.close()} hotkey="Esc">Đóng</Btn>
        </header>
        {inRun ? <p className="rift-note">Đang ở trong Rift: chỉ xem được. Đồ nhặt trong run sẽ vào túi khi kết thúc.</p> : null}
        <div className="rift-inv-body">
          <section className="rift-doll">
            <ChibiPreview look={save.character} outfit={outfit} size={196} scale={1.75} />
            <div className="rift-doll-slots">
              {SLOTS.map((s) => {
                const it = worn[s];
                const blocked = s === "offHand" && !canUseOffhand(worn);
                return (
                  <div key={s} className={`rift-slot${blocked ? " is-blocked" : ""}`}>
                    {it && !blocked ? (
                      <ItemTile item={it} size={52} selected={sel === it.uid} onClick={() => setSel(it.uid)} />
                    ) : (
                      <span className="rift-slot-empty">{blocked ? "✕" : ""}</span>
                    )}
                    <small>{blocked ? "Bị khoá (hai tay)" : SLOT_NAME[s]}</small>
                  </div>
                );
              })}
            </div>
            <StatSheet game={game} />
          </section>

          <section className="rift-bag">
            <div className="rift-tabs">
              <button type="button" className={filter === "all" ? "is-on" : ""} onClick={() => setFilter("all")}>Tất cả</button>
              {SLOTS.map((s) => (
                <button type="button" key={s} className={filter === s ? "is-on" : ""} onClick={() => setFilter(s)}>{SLOT_NAME[s]}</button>
              ))}
              <span className="rift-bag-count">{save.inventory.length}/{INVENTORY_CAP}</span>
            </div>
            <div className="rift-grid">
              {items.map((it) => (
                <ItemTile key={it.uid} item={it} size={56} selected={sel === it.uid} equipped={wornUids.has(it.uid)} onClick={() => setSel(it.uid)} />
              ))}
              {items.length === 0 ? <p className="rift-empty">Không có món nào thuộc loại này.</p> : null}
            </div>
            {!inRun ? (
              <div className="rift-row">
                {bulk ? (
                  <>
                    {(["common", "uncommon", "rare"] as Rarity[]).map((r) => (
                      <Btn key={r} kind="red" small onClick={() => { game.salvageAll(r); setBulk(false); setSel(null); }}>
                        Đến {RARITY_INFO[r].name}
                      </Btn>
                    ))}
                    <Btn kind="plain" small onClick={() => setBulk(false)}>Thôi</Btn>
                  </>
                ) : (
                  <>
                    <Btn kind="green" small onClick={() => game.autoEquip()}>Tự động trang bị</Btn>
                    <Btn kind="plain" small onClick={() => setBulk(true)}>Phân giải hàng loạt…</Btn>
                  </>
                )}
              </div>
            ) : null}
          </section>

          <section className="rift-inspect">
            {item ? (
              <>
                <ItemDetail item={item} compare={isWorn ? null : current} wornSet={setCounts(worn)} />
                {!inRun ? (
                  <div className="rift-actions">
                    {isWorn ? (
                      slot !== "mainHand" ? <Btn kind="plain" small onClick={() => game.unequip(slot as Slot)}>Tháo ra</Btn> : null
                    ) : (
                      <Btn kind="green" small onClick={() => game.equip(item.uid)}>Trang bị</Btn>
                    )}
                    <Btn
                      small disabled={!cost || save.gold < cost.gold || save.shards < cost.shards}
                      onClick={() => game.enhance(item.uid)}
                      title="Cường hoá: tăng 7% chỉ số chính mỗi cấp"
                    >
                      {cost ? <>Cường hoá · {cost.gold}<Icon name="coin" color="#f2c14e" size={18} /> {cost.shards}<Icon name="shard" color="#c9a0ff" size={18} /></> : "Đã cường hoá tối đa"}
                    </Btn>
                    {cost ? (
                      <Btn
                        kind="green" small disabled={(save.haven.mats.enh_stone ?? 0) < game.haven.stoneCost(item)}
                        onClick={() => game.haven.enhanceWithStone(item.uid)}
                        title="Dùng Đá Cường Hoá (rèn ở Lò Rèn hoặc thưởng mini game) thay cho vàng và Mảnh Rift"
                      >
                        Cường hoá bằng đá · {game.haven.stoneCost(item)}<MatIcon id="enh_stone" size={18} /> <small>(có {save.haven.mats.enh_stone ?? 0})</small>
                      </Btn>
                    ) : null}
                    <Btn
                      kind="violet" small disabled={item.star >= MAX_STAR || !fodder || save.gold < fusionCost(item)}
                      onClick={() => game.fuse(item.uid)}
                      title="Hợp nhất: tiêu hao một món cùng mẫu để tăng 1 sao (+10% chỉ số)"
                    >
                      {item.star >= MAX_STAR ? "Đã đạt 5 sao" : fodder ? <>Hợp nhất lên {item.star + 1}★ · {fusionCost(item)}<Icon name="coin" color="#f2c14e" size={18} /></> : "Hợp nhất: cần món trùng"}
                    </Btn>
                    {!isWorn && sv ? (
                      <Btn kind="red" small onClick={() => { game.salvage(item.uid); setSel(null); }}>
                        Phân giải · +{sv.shards}<Icon name="shard" color="#c9a0ff" size={18} />
                      </Btn>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : (
              <div className="rift-empty rift-inspect-empty">
                <p>Chọn một món để xem chi tiết.</p>
                <p><b>Rarity</b> (độ hiếm) quyết định chỉ số gốc và số dòng phụ. <b>Sao</b> là bậc phát triển riêng, tăng bằng cách hợp nhất món trùng.</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* --------------------------- vũ khí & vào Rift --------------------------- */

export function LoadoutScreen({ game, ui }: { game: Game; ui: UiState }) {
  const save = game.save;
  const st = computeStats(save, null);
  const kind = st.weapon;
  const def = WEAPONS[kind];
  const ms = masteryLevel(save.mastery[kind] ?? 0);
  const portal = ui.loadoutMode === "portal";
  const diff = DIFFICULTIES[save.difficulty];
  const [anim, setAnim] = useState<AnimName>("idle");
  const outfit = useMemo(() => outfitOf(equippedItems(save.inventory, save.equipped)), [save.inventory, save.equipped, ui.rev]); // eslint-disable-line react-hooks/exhaustive-deps -- rev báo save đã đổi tại chỗ
  const demo: Record<WeaponKind, AnimName> = { sword: "slash1", greatsword: "chop", bow: "shoot", staff: "cast" };
  return (
    <div className="rift-modal">
      <div className="rift-panel rift-loadout">
        <header className="rift-inv-head">
          <h2>{portal ? "Chuẩn bị vào Rift" : "Giá vũ khí"}</h2>
          <Btn kind="plain" small onClick={() => game.close()} hotkey="Esc">Đóng</Btn>
        </header>
        <div className="rift-weapons">
          {KINDS.map((k) => {
            const w = WEAPONS[k];
            const m = masteryLevel(save.mastery[k] ?? 0);
            return (
              <button
                type="button" key={k} className={`rift-weapon${k === kind ? " is-on" : ""}`}
                style={{ "--wc": w.color } as CSSProperties}
                onClick={() => { game.equipWeaponKind(k); setAnim(demo[k]); }}
              >
                <Icon name={w.abilities.r.icon} color={w.abilities.r.color} size={44} />
                <b>{w.name}</b>
                <span>{w.role} · {w.range}</span>
                <i>Thuần thục {m.level}/{MAX_MASTERY}</i>
              </button>
            );
          })}
        </div>
        <div className="rift-loadout-body">
          <div className="rift-loadout-preview" onMouseEnter={() => setAnim(demo[kind])} onMouseLeave={() => setAnim("idle")}>
            <ChibiPreview look={save.character} outfit={outfit} anim={anim} size={190} scale={1.7} />
            <div className="rift-ratings">
              <div><span>Sát thương</span><Meter value={def.ratings.dmg} color="#ff8a7a" /></div>
              <div><span>Tốc độ</span><Meter value={def.ratings.speed} color="#ffd75e" /></div>
              <div><span>Tầm đánh</span><Meter value={def.ratings.reach} color="#7ee0ff" /></div>
              <div><span>Dễ chơi</span><Meter value={def.ratings.ease} color="#9fe3a8" /></div>
            </div>
          </div>
          <div className="rift-loadout-info">
            <h3 style={{ color: def.color }}>{def.name}</h3>
            <p className="rift-tagline">{def.tagline} · {def.damageType}</p>
            <ul className="rift-abilities">
              {(Object.keys(def.abilities) as AbilitySlot[]).map((s) => {
                const a = def.abilities[s];
                return (
                  <li key={s}>
                    <Icon name={a.icon} color={a.color} size={46} />
                    <div>
                      <b>{a.name} <Key>{SLOT_LABEL[s]}</Key> <small>{s === "r" ? "Ultimate" : `Hồi ${a.cd}s`}</small></b>
                      <span>{a.desc}</span>
                    </div>
                  </li>
                );
              })}
              <li className="is-passive">
                <Icon name="star" color="#f2c14e" size={46} />
                <div>
                  <b>Nội tại: {def.passive.name}</b>
                  <span>{def.passive.desc}</span>
                </div>
              </li>
            </ul>
            <div className="rift-mastery">
              <span>Thuần thục bậc {ms.level} (+{ms.level * 3}% sát thương)</span>
              <i><b style={{ width: `${ms.level >= MAX_MASTERY ? 100 : (ms.rest / ms.need) * 100}%` }} /></i>
            </div>
          </div>
        </div>
        {portal ? (
          <footer className="rift-portal-foot">
            <div className="rift-portal-left">
            <div className="rift-diffs">
              {DIFFICULTIES.map((d) => {
                const locked = d.id > save.difficultyUnlocked;
                return (
                  <button
                    type="button" key={d.id} disabled={locked}
                    className={`rift-diff${d.id === save.difficulty ? " is-on" : ""}`}
                    style={{ "--dc": d.color } as CSSProperties}
                    onClick={() => game.setDifficulty(d.id)}
                    title={locked ? "Khép Rift ở độ khó trước để mở khoá" : d.desc}
                  >
                    <b>{locked ? <Icon name="lock" color="#d9c7a8" size={18} /> : null}{d.name}</b>
                    <span>{locked ? "Chưa mở" : d.desc}</span>
                  </button>
                );
              })}
            </div>
            <PotionCarry game={game} />
            <div className="rift-wavestrip" title="15 wave của Khu Rừng Phép Thuật">
              {WAVES.map((w) => (
                <span key={w.n} className={w.boss ? "is-boss" : w.kind !== "normal" ? "is-special" : ""} title={`Wave ${w.n}: ${w.boss ? MONSTERS[w.boss].name : w.title} (${WAVE_KIND_LABEL[w.kind]})`}>
                  {w.boss ? "★" : w.n}
                </span>
              ))}
            </div>
            </div>
            <Btn kind="green" onClick={() => game.startRun()}>
              Vào Rift · {diff.name}
            </Btn>
          </footer>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------- nhân vật ------------------------------- */

function Swatches({ colors, value, onPick }: { colors: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <div className="rift-swatches">
      {colors.map((c) => (
        <button type="button" key={c} className={c === value ? "is-on" : ""} style={{ background: c }} onClick={() => onPick(c)} aria-label={`Màu ${c}`} />
      ))}
    </div>
  );
}

export function CharacterScreen({ game, ui }: { game: Game; ui: UiState }) {
  const save = game.save;
  const ch = save.character;
  const [dir, setDir] = useState(2);
  const [anim, setAnim] = useState<AnimName>("idle");
  const outfit = useMemo(() => outfitOf(equippedItems(save.inventory, save.equipped)), [save.inventory, save.equipped, ui.rev]); // eslint-disable-line react-hooks/exhaustive-deps -- rev báo save đã đổi tại chỗ
  const rec = save.records;
  const inRun = ui.scene === "run";
  const ANIMS: [AnimName, string][] = [["idle", "Đứng"], ["run", "Chạy"], ["slash1", "Đánh"], ["dash", "Lướt"], ["victory", "Ăn mừng"]];
  return (
    <div className="rift-modal">
      <div className="rift-panel rift-char">
        <header className="rift-inv-head">
          <h2>Nhân vật</h2>
          <Btn kind="plain" small onClick={() => game.close()} hotkey="Esc">Đóng</Btn>
        </header>
        <div className="rift-char-body">
          <section className="rift-char-view">
            <ChibiPreview look={ch} outfit={outfit} dir={dir} anim={anim} size={270} scale={2.35} />
            <div className="rift-row rift-center">
              <Btn kind="plain" small onClick={() => setDir((d) => (d + 7) % 8)}>◀ Xoay</Btn>
              <span className="rift-dir">Hướng {dir + 1}/8</span>
              <Btn kind="plain" small onClick={() => setDir((d) => (d + 1) % 8)}>Xoay ▶</Btn>
            </div>
            <div className="rift-tabs rift-center">
              {ANIMS.map(([a, label]) => (
                <button type="button" key={a} className={anim === a ? "is-on" : ""} onClick={() => setAnim(a)}>{label}</button>
              ))}
            </div>
          </section>
          <section className="rift-char-edit">
            <label className="rift-field">
              <span>Tên</span>
              <input type="text" maxLength={16} defaultValue={save.name} disabled={inRun} onBlur={(e) => game.setName(e.target.value)} />
            </label>
            <div className="rift-field">
              <span>Dáng</span>
              <div className="rift-tabs">
                <button type="button" className={ch.gender === "male" ? "is-on" : ""} onClick={() => game.setCharacter({ gender: "male" })}>Nam</button>
                <button type="button" className={ch.gender === "female" ? "is-on" : ""} onClick={() => game.setCharacter({ gender: "female" })}>Nữ</button>
              </div>
            </div>
            <div className="rift-field"><span>Tóc</span><Swatches colors={HAIR_COLORS} value={ch.hair} onPick={(c) => game.setCharacter({ hair: c })} /></div>
            <div className="rift-field"><span>Mắt</span><Swatches colors={EYE_COLORS} value={ch.eyes} onPick={(c) => game.setCharacter({ eyes: c })} /></div>
            <div className="rift-field"><span>Da</span><Swatches colors={SKIN_COLORS} value={ch.skin} onPick={(c) => game.setCharacter({ skin: c })} /></div>
            <div className="rift-mastery">
              <span>Cấp {save.level} · {save.xp}/{xpForLevel(save.level)} kinh nghiệm</span>
              <i><b style={{ width: `${Math.min(100, (save.xp / xpForLevel(save.level)) * 100)}%` }} /></i>
            </div>
          </section>
          <section className="rift-char-stats">
            <h3>Chỉ số</h3>
            <StatSheet game={game} />
            <h3>Thành tích</h3>
            <div className="rift-statgrid">
              <div><span>Số run</span><b>{rec.runs}</b></div>
              <div><span>Khép Rift</span><b>{rec.wins}</b></div>
              <div><span>Wave cao nhất</span><b>{rec.bestWave}</b></div>
              <div><span>Hạ gục</span><b>{formatNumber(rec.kills)}</b></div>
              <div><span>Boss hạ gục</span><b>{rec.bossKills}</b></div>
              <div><span>Thắng nhanh nhất</span><b>{rec.fastestWin > 0 ? formatTime(rec.fastestWin) : "—"}</b></div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
