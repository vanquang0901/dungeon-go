"use client";

/** Bảng giới thiệu, tạm dừng và tổng kết của mini game ở Rift Haven. */

import { type CSSProperties, type ReactNode } from "react";
import { formatNumber } from "../core/math";
import { WEAPON_TYPE_NAME } from "../data/equipment";
import type { Game, MiniUi, UiState } from "../game/game";
import { BAITS, FISH_BY_ID, RELIC_BY_ID, RODS } from "../meta/collections";
import {
  BREW_INGREDIENTS, BREW_RECIPES, brewCost, craftLevel, FORGE_RECIPES, FORGE_TIERS, type ForgeRecipe, POTION_INFO,
} from "../meta/crafting";
import { MAT_BY_ID, MAT_RARITY, type MatBag, type MatId } from "../meta/materials";
import { FULL_PLAYS_PER_DAY, GROUP_INFO, MINI_DEFS, REPEAT_REWARD, tierName } from "../meta/minigames";
import { PET_BY_ID, type PetId, petPower, TRACKS } from "../meta/pets";
import type { PotionId } from "../meta/progress";
import type { Reward } from "../meta/rewards";
import { RANK_COLORS, RANK_NAMES } from "../mini/kit";
import { matIconUrl, potionIconUrl, relicIconUrl } from "../render/matIcons";
import { Btn, Icon, ItemTile, Key, Meter } from "./parts";

/* ------------------------------ mảnh dùng chung ---------------------------- */

export function MatIcon({ id, size = 30 }: { id: MatId; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- icon là dataURL vẽ bằng canvas
  return <img className="rift-icon" src={matIconUrl(id)} width={size} height={size} alt="" draggable={false} />;
}

/** Một dòng "cần / đang có" cho từng nguyên liệu của một chi phí. */
export function CostList({ mats, gold, have, haveGold }: { mats?: MatBag; gold?: number; have: MatBag; haveGold: number }) {
  const ids = Object.keys(mats ?? {}) as MatId[];
  if (!ids.length && !gold) return <span className="hv-free">Miễn phí</span>;
  return (
    <span className="hv-cost">
      {ids.map((m) => {
        const need = mats?.[m] ?? 0;
        const own = have[m] ?? 0;
        return (
          <span key={m} className={`hv-chip${own < need ? " is-short" : ""}`} title={`${MAT_BY_ID[m].name}: có ${own}`}>
            <MatIcon id={m} size={22} />{MAT_BY_ID[m].name} <b>{own}/{need}</b>
          </span>
        );
      })}
      {gold ? (
        <span className={`hv-chip${haveGold < gold ? " is-short" : ""}`}><Icon name="coin" color="#f2c14e" size={22} /><b>{formatNumber(gold)}</b> vàng</span>
      ) : null}
    </span>
  );
}

/** Lưới phần thưởng: vàng, kinh nghiệm, nguyên liệu, thuốc, trang bị. */
export function RewardList({ reward, compact }: { reward: Reward; compact?: boolean }) {
  const mats = Object.keys(reward.mats ?? {}) as MatId[];
  const potions = Object.keys(reward.potions ?? {}) as PotionId[];
  const cells: ReactNode[] = [];
  if (reward.gold) cells.push(<div className="hv-rw" key="g"><Icon name="coin" color="#f2c14e" size={28} /><b>+{formatNumber(reward.gold)}</b><span>Vàng</span></div>);
  if (reward.shards) cells.push(<div className="hv-rw" key="s"><Icon name="shard" color="#c9a0ff" size={28} /><b>+{reward.shards}</b><span>Mảnh Rift</span></div>);
  if (reward.xp) cells.push(<div className="hv-rw" key="x"><Icon name="ult" color="#7ee0ff" size={28} /><b>+{reward.xp}</b><span>Kinh nghiệm</span></div>);
  if (reward.advXp) cells.push(<div className="hv-rw" key="a"><Icon name="rift" color="#9fe3a8" size={28} /><b>+{reward.advXp}</b><span>Điểm Phiêu Lưu</span></div>);
  if (reward.mastery) cells.push(<div className="hv-rw" key="m"><Icon name="sword" color="#ff8a7a" size={28} /><b>+{reward.mastery}</b><span>Thuần thục{reward.masteryKind ? ` ${WEAPON_TYPE_NAME[reward.masteryKind]}` : ""}</span></div>);
  if (reward.petXp) cells.push(<div className="hv-rw" key="p"><Icon name="heal" color="#ffb347" size={28} /><b>+{reward.petXp}</b><span>KN thú cưng</span></div>);
  for (const m of mats) {
    const d = MAT_BY_ID[m];
    cells.push(
      <div className="hv-rw" key={m} style={{ "--rar": MAT_RARITY[d.rarity].color } as CSSProperties} title={d.use}>
        <MatIcon id={m} size={28} /><b>+{reward.mats?.[m]}</b><span>{d.name}</span>
      </div>,
    );
  }
  for (const p of potions) {
    cells.push(
      <div className="hv-rw" key={p}>
        {/* eslint-disable-next-line @next/next/no-img-element -- icon là dataURL vẽ bằng canvas */}
        <img className="rift-icon" src={potionIconUrl(p)} width={28} height={28} alt="" /><b>+{reward.potions?.[p]}</b><span>{POTION_INFO[p].name}</span>
      </div>,
    );
  }
  if (!cells.length && !reward.items?.length) return <p className="rift-empty">Không có phần thưởng.</p>;
  return (
    <>
      <div className={`hv-rewards${compact ? " is-compact" : ""}`}>{cells}</div>
      {reward.items?.length ? (
        <div className="rift-loot hv-items">
          {reward.items.map((it) => <ItemTile key={it.uid} item={{ ...it, isNew: false }} size={56} />)}
        </div>
      ) : null}
    </>
  );
}

export function RankMedal({ rank, size = 44 }: { rank: number; size?: number }) {
  return (
    <span className={`hv-medal${rank === 0 ? " is-none" : ""}`} style={{ "--medal": RANK_COLORS[rank], width: size, height: size, fontSize: size * 0.42 } as CSSProperties} title={RANK_NAMES[rank]}>
      {rank === 0 ? "–" : rank === 4 ? "◆" : "★"}
    </span>
  );
}

/* ------------------------------- lựa chọn riêng ---------------------------- */

function FishingOptions({ game, m }: { game: Game; m: MiniUi }) {
  const h = game.save.haven;
  return (
    <div className="hv-opts">
      <h3>Mồi câu <small>(trừ khi bấm Bắt đầu, dùng cho cả lượt 5 lần quăng)</small></h3>
      <div className="hv-picks">
        {BAITS.map((b) => (
          <button type="button" key={b.id} className={`hv-pick${m.options.bait === b.id ? " is-on" : ""}`} onClick={() => game.setMiniOptions({ bait: b.id })}>
            <b>{b.name}</b>
            <span>{b.desc}</span>
            <CostList mats={b.cost} have={h.mats} haveGold={game.save.gold} />
          </button>
        ))}
      </div>
      <h3>Cần câu</h3>
      <div className="hv-picks">
        {RODS.map((r) => {
          const ok = r.unlocked(h);
          return (
            <button type="button" key={r.id} disabled={!ok} className={`hv-pick${m.options.rod === r.id ? " is-on" : ""}`} onClick={() => game.setMiniOptions({ rod: r.id })}>
              <b>{r.name}</b>
              <span>{r.desc}</span>
              {ok ? null : <em>Mở khoá: {r.unlockText}</em>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ForgeOptions({ game, m }: { game: Game; m: MiniUi }) {
  const h = game.save.haven;
  const lv = craftLevel(h.craft.forgeXp);
  const sel = FORGE_RECIPES.find((r) => r.id === m.options.recipe) ?? FORGE_RECIPES[0];
  const groups: { name: string; list: ForgeRecipe[]; level: number }[] = [
    { name: "Luyện đá", list: FORGE_RECIPES.filter((r) => r.kind !== "gear"), level: 1 },
    ...FORGE_TIERS.map((t) => ({ name: `Trang bị ${t.name}`, list: FORGE_RECIPES.filter((r) => r.tier?.id === t.id), level: t.level })),
  ];
  return (
    <div className="hv-opts">
      <h3>Công thức <small>· Tay Nghề Rèn cấp {lv.level} ({lv.rest}/{lv.need})</small></h3>
      <div className="hv-forge">
        <div className="hv-recipes">
          {groups.map((g) => (
            <div key={g.name}>
              <div className="hv-recipes-head">{g.name}{lv.level < g.level ? <em> · cần Tay Nghề cấp {g.level}</em> : null}</div>
              <div className="hv-recipes-row">
                {g.list.map((r) => (
                  <button type="button" key={r.id} className={`hv-recipe${sel.id === r.id ? " is-on" : ""}${lv.level < r.level ? " is-locked" : ""}`} onClick={() => game.setMiniOptions({ recipe: r.id })}>
                    {r.target ? r.target.name : r.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="hv-recipe-detail">
          <b>{sel.name}</b>
          <p>{sel.desc}</p>
          <CostList mats={sel.mats} gold={sel.gold} have={h.mats} haveGold={game.save.gold} />
          <p className="hv-fine">Nhịp búa {sel.bpm} BPM · {sel.notes} nốt. Chỉ khi bấm <b>Bắt đầu rèn</b> nguyên liệu mới bị trừ. Chất lượng chỉ cộng thêm cấp đồ, không đổi độ hiếm.</p>
        </div>
      </div>
    </div>
  );
}

function AlchemyOptions({ game, m }: { game: Game; m: MiniUi }) {
  const h = game.save.haven;
  const exp = Array.isArray(m.options.experiment) ? (m.options.experiment as MatId[]) : null;
  const lv = craftLevel(h.craft.alchemyXp);
  return (
    <div className="hv-opts">
      <div className="rift-tabs">
        <button type="button" className={exp ? "" : "is-on"} onClick={() => game.setMiniOptions({ experiment: false })}>Sổ Công Thức</button>
        <button type="button" className={exp ? "is-on" : ""} onClick={() => game.setMiniOptions({ experiment: [] })}>Thử Nghiệm</button>
        <small className="hv-fine">Tay Nghề Giả Kim cấp {lv.level} ({lv.rest}/{lv.need})</small>
      </div>
      {exp ? (
        <>
          <p className="rift-note">Chọn ba nguyên liệu bất kỳ. <b>Thử nghiệm sai vẫn tiêu hao nguyên liệu</b>; đúng tổ hợp sẽ ghi công thức mới vào sổ.</p>
          <div className="hv-slots">
            {[0, 1, 2].map((i) => (
              <button type="button" key={i} className="hv-slot" onClick={() => game.setMiniOptions({ experiment: exp.filter((_, j) => j !== i) })} title={exp[i] ? "Bỏ ra" : ""}>
                {exp[i] ? <><MatIcon id={exp[i]} size={34} /><span>{MAT_BY_ID[exp[i]].name}</span></> : <span>Ô {i + 1}</span>}
              </button>
            ))}
          </div>
          <div className="hv-ingredients">
            {BREW_INGREDIENTS.map((id) => {
              const used = exp.filter((x) => x === id).length;
              const own = (h.mats[id] ?? 0) - used;
              return (
                <button type="button" key={id} disabled={own <= 0 || exp.length >= 3} className="hv-chip is-btn" onClick={() => game.setMiniOptions({ experiment: [...exp, id] })}>
                  <MatIcon id={id} size={22} />{MAT_BY_ID[id].name} <b>×{Math.max(0, own)}</b>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div className="hv-picks hv-picks-brew">
          {BREW_RECIPES.map((r) => {
            const known = h.recipes.includes(r.id);
            return (
              <button type="button" key={r.id} disabled={!known} className={`hv-pick${m.options.recipe === r.id ? " is-on" : ""}`} style={{ "--rar": r.color } as CSSProperties} onClick={() => game.setMiniOptions({ recipe: r.id, experiment: false })}>
                <b>{known ? r.name : "???"}</b>
                <span>{known ? r.desc : `Gợi ý: ${r.hint}`}</span>
                {known ? <CostList mats={brewCost(r)} have={h.mats} haveGold={game.save.gold} /> : <em>Chưa khám phá. Hãy Thử Nghiệm.</em>}
                {known ? <em>Thứ tự thả: {r.ingredients.map((i) => MAT_BY_ID[i].name).join(" → ")}</em> : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function RaceOptions({ game, m }: { game: Game; m: MiniUi }) {
  const h = game.save.haven;
  const owned = Object.keys(h.pets.owned) as PetId[];
  const track = TRACKS[m.tier];
  return (
    <div className="hv-opts">
      <h3>Đường đua: {track.name} <small>· {track.terrain}{h.pets.raceBest[track.id] ? ` · Kỷ lục ${h.pets.raceBest[track.id].toFixed(1)} giây` : ""}</small></h3>
      <p className="hv-fine">{track.desc}</p>
      <h3>Thú cưng thi đấu</h3>
      <div className="hv-picks">
        {owned.map((id) => {
          const d = PET_BY_ID[id];
          if (!d) return null;
          const st = h.pets.owned[id];
          return (
            <button type="button" key={id} className={`hv-pick${m.options.pet === id ? " is-on" : ""}`} style={{ "--rar": d.color } as CSSProperties} onClick={() => game.setMiniOptions({ pet: id })}>
              <b>{d.name} <small>· {st.evolved ? d.evolvedName : d.species} · Cấp {st.lv}</small></b>
              <span className="hv-stats">
                <i>Tốc độ</i><Meter value={d.speed} color="#ff8a7a" />
                <i>Thể lực</i><Meter value={d.stamina} color="#8fd67a" />
                <i>Điều khiển</i><Meter value={d.handling} color="#7ec8ff" />
                <i>Tuyệt chiêu</i><Meter value={d.skill} color="#c9a0ff" />
              </span>
              <em>{d.skillName}: {d.skillDesc} · Sức mạnh ×{petPower(st).toFixed(2)}</em>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------- intro ---------------------------------- */

function MiniIntro({ game, m }: { game: Game; m: MiniUi }) {
  const def = MINI_DEFS[m.id];
  const hv = game.haven;
  const rec = hv.record(m.id);
  const grp = GROUP_INFO[def.group];
  const chk = hv.checkStart(m.id, m.tier, m.options);
  const left = hv.fullLeft(m.id);
  const th = def.ranks[m.tier];
  const tiers = hv.hasTiers(m.id);
  const craft = m.id === "forge" || m.id === "alchemy";
  const preview = hv.previewReward(m.id, m.tier, 2);
  return (
    <div className="rift-modal rift-modal-soft hv-intro-bg">
      <div className="rift-panel hv-intro" style={{ "--grp": grp.color } as CSSProperties}>
        <div className="hv-intro-head">
          <span className="hv-group">{grp.name}</span>
          <h2>{def.name}</h2>
          <p><b>{def.npc}:</b> “{def.tagline}”</p>
        </div>
        <div className="hv-intro-body">
          <div className="hv-intro-rules">
            <h3>Cách chơi <small>· {def.duration}</small></h3>
            <ol>{def.rules.map((r) => <li key={r}>{r}</li>)}</ol>
            <h3>Điều khiển</h3>
            <div className="hv-keys">
              {def.controls.map(([k, t]) => <div key={k + t}><Key>{k}</Key><span>{t}</span></div>)}
            </div>
          </div>
          <div className="hv-intro-side">
            {tiers ? (
              <>
                <h3>Độ khó</h3>
                <div className="hv-tiers">
                  {[0, 1, 2].map((t) => {
                    const ok = hv.tierUnlocked(m.id, t);
                    return (
                      <button type="button" key={t} disabled={!ok} className={`hv-tier${m.tier === t ? " is-on" : ""}`} onClick={() => game.setMiniTier(t)} title={ok ? "" : `Đạt hạng Bạc ở ${tierName(m.id, t - 1)} để mở`}>
                        <span>{tierName(m.id, t)}</span>
                        {ok ? <RankMedal rank={rec.rank[t] ?? 0} size={26} /> : <em>Khoá</em>}
                        <small>{ok ? (rec.best[t] ? `Kỷ lục ${formatNumber(rec.best[t])}` : "Chưa chơi") : "Cần hạng Bạc"}</small>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}
            <h3>{craft ? "Chất lượng theo độ chuẩn" : "Mốc hạng"}</h3>
            <div className="hv-ranks">
              {[1, 2, 3, 4].map((r) => (
                <div key={r} className={(rec.rank[m.tier] ?? 0) >= r ? "is-got" : ""}>
                  <RankMedal rank={r} size={24} />
                  <span>{RANK_NAMES[r]}</span>
                  <b>{craft ? `${th[r - 1]}%` : formatNumber(th[r - 1])}</b>
                </div>
              ))}
            </div>
            {craft ? null : (
              <>
                <h3>Thưởng ở hạng Bạc <small>· hạng cao hơn thưởng nhiều hơn</small></h3>
                <RewardList reward={preview} compact />
              </>
            )}
            <p className={`hv-plays${left === 0 ? " is-out" : ""}`}>
              Lượt thưởng đầy đủ hôm nay: <b>{left}/{FULL_PLAYS_PER_DAY}</b>
              {left === 0 ? ` · chơi tiếp vẫn nhận ${Math.round(REPEAT_REWARD * 100)}% thưởng` : ""}
            </p>
          </div>
        </div>
        {m.id === "fishing" ? <FishingOptions game={game} m={m} /> : null}
        {m.id === "forge" ? <ForgeOptions game={game} m={m} /> : null}
        {m.id === "alchemy" ? <AlchemyOptions game={game} m={m} /> : null}
        {m.id === "petrace" ? <RaceOptions game={game} m={m} /> : null}
        <div className="hv-intro-foot">
          {!chk.ok ? <span className="hv-warn">{chk.reason}</span> : null}
          <Btn kind="plain" onClick={() => game.leaveMini()} hotkey="Esc">Về sảnh</Btn>
          <Btn kind="green" disabled={!chk.ok} onClick={() => game.startMini()} hotkey="Enter">
            {m.id === "forge" ? "Bắt đầu rèn" : m.id === "alchemy" ? "Bắt đầu pha chế" : "Bắt đầu"}
          </Btn>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- pause ---------------------------------- */

function MiniPause({ game, m }: { game: Game; m: MiniUi }) {
  const def = MINI_DEFS[m.id];
  const started = game.mini.started;
  const keep = def.keepOnQuit && started;
  const craft = m.id === "forge" || m.id === "alchemy";
  return (
    <div className="rift-modal">
      <div className="rift-panel rift-pause hv-pause">
        <h2>Tạm dừng</h2>
        <p className="rift-empty">{def.name} · {tierName(m.id, m.tier)}</p>
        <div className="rift-col">
          <Btn kind="green" onClick={() => game.resumeMini()} hotkey="Esc">Tiếp tục</Btn>
          {def.keepOnQuit ? null : <Btn onClick={() => game.restartMini()}>Chơi lại từ đầu</Btn>}
          <Btn kind={keep ? "gold" : "red"} onClick={() => game.endMiniEarly()}>
            {keep ? (craft ? "Hoàn thành sớm" : "Kết thúc và nhận thưởng") : "Thoát về sảnh"}
          </Btn>
        </div>
        <p className="hv-fine">
          {keep
            ? craft
              ? "Sản phẩm vẫn được hoàn thành; phần còn lại tính là trượt nên chất lượng sẽ thấp hơn."
              : "Bạn giữ lại mọi thứ đã thu được tới lúc này. Lượt chơi được tính vào hôm nay."
            : craft
              ? "Chưa bắt đầu chế tác: nguyên liệu sẽ được trả lại đầy đủ."
              : "Thoát giữa chừng không có thưởng và không tính vào số lượt hôm nay."}
        </p>
      </div>
    </div>
  );
}

/* --------------------------------- kết quả --------------------------------- */

function MiniResultView({ game, m }: { game: Game; m: MiniUi }) {
  const r = m.result;
  if (!r) return null;
  const def = MINI_DEFS[m.id];
  const th = def.ranks[m.tier];
  const craft = m.id === "forge" || m.id === "alchemy";
  const next = r.rank < 4 ? th[r.rank] : null;
  const lo = r.rank > 0 ? th[r.rank - 1] : 0;
  const bar = next ? Math.max(0, Math.min(1, (r.score - lo) / Math.max(1, next - lo))) : 1;
  const title = r.rank >= 4 ? "TUYỆT ĐỈNH!" : r.rank === 3 ? "XUẤT SẮC!" : r.rank === 2 ? "LÀM TỐT LẮM!" : r.rank === 1 ? "HOÀN THÀNH" : "THỬ LẠI NHÉ";
  return (
    <div className="rift-modal rift-modal-soft">
      <div className="rift-panel hv-result" style={{ "--medal": RANK_COLORS[r.rank] } as CSSProperties}>
        <div className="hv-result-top">
          <RankMedal rank={r.rank} size={86} />
          <div>
            <h2 className={r.rank >= 3 ? "rift-gold" : ""}>{title}</h2>
            <p>
              {def.name}{game.haven.hasTiers(m.id) ? ` · ${tierName(m.id, m.tier)}` : ""} · Hạng <b>{RANK_NAMES[r.rank]}</b>
              {r.newRecord ? <span className="rift-badge">Kỷ lục mới!</span> : null}
              {r.early ? <span className="rift-badge rift-badge-gold">Kết thúc sớm</span> : null}
            </p>
            {r.headline ? <p className="hv-headline">{r.headline}</p> : null}
          </div>
          <div className="hv-score">
            <small>{craft ? "ĐỘ CHUẨN" : "ĐIỂM"}</small>
            <b>{formatNumber(r.score)}{craft ? "%" : ""}</b>
            <small>Kỷ lục {formatNumber(r.best)}{craft ? "%" : ""}</small>
          </div>
        </div>
        <div className="hv-rankbar">
          <i style={{ width: `${bar * 100}%` }} />
          <span>{next ? `Còn ${formatNumber(Math.max(0, next - r.score))}${craft ? "%" : " điểm"} nữa tới hạng ${RANK_NAMES[r.rank + 1]}` : "Đã đạt hạng cao nhất"}</span>
        </div>
        <div className="rift-result-grid">
          <div className="rift-result-stats">
            {r.stats.map((s) => <div key={s.label}><span>{s.label}</span><b>{s.value}</b></div>)}
          </div>
          <div>
            <RewardList reward={r.reward} />
            {r.levelUps ? <div className="rift-levelup">Nhân vật lên cấp {game.save.level}!</div> : null}
            {r.petLevelUps ? <div className="rift-levelup">Thú cưng lên cấp!</div> : null}
          </div>
        </div>
        {r.newFish.length ? (
          <div className="hv-found"><b>Loài cá mới trong Sổ Tay:</b> {r.newFish.map((f) => FISH_BY_ID[f]?.name ?? f).join(", ")}</div>
        ) : null}
        {r.newRelics.length ? (
          <div className="hv-found">
            <b>Cổ vật mới:</b>
            {r.newRelics.map((id) => (
              <span key={id} className="hv-chip" title={RELIC_BY_ID[id]?.desc}>
                {/* eslint-disable-next-line @next/next/no-img-element -- icon là dataURL vẽ bằng canvas */}
                <img className="rift-icon" src={relicIconUrl(id)} width={26} height={26} alt="" />{RELIC_BY_ID[id]?.name}
              </span>
            ))}
          </div>
        ) : null}
        {r.questsDone.length ? <div className="hv-found is-quest"><b>Nhiệm vụ hoàn thành:</b> {r.questsDone.join(" · ")} <small>(nhận thưởng ở Bảng Phiêu Lưu)</small></div> : null}
        {r.notes.length ? <ul className="hv-notes">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
        <div className="rift-row rift-center hv-result-foot">
          <Btn onClick={() => game.leaveMini()} hotkey="Enter">Về sảnh</Btn>
          <Btn kind="green" onClick={() => game.replayMini()}>{craft ? "Chế tác tiếp" : "Chơi lại"}</Btn>
        </div>
      </div>
    </div>
  );
}

export function MiniScreen({ game, ui }: { game: Game; ui: UiState }) {
  const m = ui.mini;
  if (!m) return null;
  if (m.phase === "intro") return <MiniIntro game={game} m={m} />;
  if (m.phase === "pause") return <MiniPause game={game} m={m} />;
  if (m.phase === "result") return <MiniResultView game={game} m={m} />;
  return null;
}

/** Nút tạm dừng nhỏ ở góc khi đang chơi mini game. */
export function MiniCorner({ game, ui }: { game: Game; ui: UiState }) {
  return (
    <div className="rift-corner">
      <button type="button" className="is-icon" onClick={() => game.toggleMute()} title="Âm thanh (M)"><Icon name={ui.muted ? "mute" : "sound"} color="#f2c14e" size={22} /></button>
      <button type="button" className="is-icon" onClick={() => game.pauseMini()} title="Tạm dừng (Esc)"><Icon name="menu" color="#f2c14e" size={22} /></button>
    </div>
  );
}
