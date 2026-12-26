"use client";

/** Các bảng của Rift Haven: Bảng Phiêu Lưu, Chuồng Thú, Trại Thám Hiểm và Sổ Tay. */

import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { formatNumber } from "../core/math";
import type { Game, JournalTab, UiState } from "../game/game";
import { FISH, FISH_RARITY, RELIC_GOLD_PCT, RELICS, RUNE_MAX, runeCost, RUNES, totalFish } from "../meta/collections";
import { POTION_INFO } from "../meta/crafting";
import {
  canStartExpedition, expeditionDuration, expeditionProgress, type ExpeditionReport, formatDuration, RISK_NAME, ZONE_BY_ID, ZONES,
} from "../meta/expedition";
import { MAT_BY_ID, MAT_RARITY, MATERIALS, type MatId } from "../meta/materials";
import { GROUP_INFO, MINI_LIST, tierName } from "../meta/minigames";
import {
  canAdopt, EVOLVE_COST, EVOLVE_LEVEL, isPetId, PET_BY_ID, PET_MAX_LEVEL, type PetId, petPower, PETS, petXpFor, TRACKS,
} from "../meta/pets";
import { POTION_IDS, type QuestState } from "../meta/progress";
import {
  ADV_MAX_LEVEL, ADV_XP_PER_LEVEL, advLevel, CATEGORY_NAME, MAX_REROLLS, QUEST_BY_ID, questProgress, questStatus, rerollCost,
  trackReward,
} from "../meta/quests";
import type { Reward } from "../meta/rewards";
import { fishIconUrl } from "../render/fishArt";
import { potionIconUrl, relicIconUrl } from "../render/matIcons";
import { drawPet, type PetAnim } from "../render/pets";
import { Btn, Icon, Meter } from "./parts";
import { CostList, MatIcon, RankMedal, RewardList } from "./MiniScreens";

/* ------------------------------ mảnh dùng chung ---------------------------- */

/** Đồng hồ thật, cập nhật mỗi `ms` để các bộ đếm ngược tự chạy. */
function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

function Head({ game, title, children }: { game: Game; title: string; children?: ReactNode }) {
  return (
    <header className="rift-inv-head">
      <h2>{title}</h2>
      {children}
      <div className="rift-wallet">
        <span><Icon name="coin" color="#f2c14e" size={24} />{formatNumber(game.save.gold)}</span>
      </div>
      <Btn kind="plain" small onClick={() => game.close()} hotkey="Esc">Đóng</Btn>
    </header>
  );
}

/** Phần thưởng dạng hàng chip nhỏ cho dòng nhiệm vụ và mốc thưởng. */
function RewardChips({ reward }: { reward: Reward }) {
  const mats = Object.keys(reward.mats ?? {}) as MatId[];
  return (
    <span className="hv-chips">
      {reward.gold ? <span className="hv-mini" title="Vàng"><Icon name="coin" color="#f2c14e" size={20} />{formatNumber(reward.gold)}</span> : null}
      {reward.shards ? <span className="hv-mini" title="Mảnh Rift"><Icon name="shard" color="#c9a0ff" size={20} />{reward.shards}</span> : null}
      {reward.advXp ? <span className="hv-mini" title="Điểm Phiêu Lưu"><Icon name="rift" color="#6fc46a" size={20} />{reward.advXp}</span> : null}
      {mats.map((m) => (
        <span className="hv-mini" key={m} title={MAT_BY_ID[m].name}><MatIcon id={m} size={20} />{reward.mats?.[m]}</span>
      ))}
    </span>
  );
}

function Bar({ value, max, color = "#8fd67a", label }: { value: number; max: number; color?: string; label?: string }) {
  const k = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <span className="hv-bar">
      <i style={{ width: `${k * 100}%`, background: color }} />
      {label ? <b>{label}</b> : null}
    </span>
  );
}

/** Thú cưng động trên canvas nhỏ. */
function PetCanvas({ id, evolved, size = 150, anim = "idle" }: { id: PetId; evolved: boolean; size?: number; anim?: PetAnim }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size * dpr;
    c.height = size * dpr;
    let raf = 0;
    const t0 = performance.now();
    const draw = (ts: number) => {
      raf = requestAnimationFrame(draw);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.beginPath();
      ctx.ellipse(size / 2, size * 0.82, size * 0.36, size * 0.1, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(143,207,160,0.9)";
      ctx.fill();
      ctx.strokeStyle = "#4a2b29";
      ctx.lineWidth = 3;
      ctx.stroke();
      // dáng ăn mừng nhảy cao: vẽ nhỏ lại một chút để tai, sừng không bị cắt ở mép canvas
      const k = anim === "win" ? 0.8 : 1;
      drawPet(ctx, id, size / 2, size * 0.82, { scale: (size / (evolved ? 82 : 70)) * k, anim, time: (ts - t0) / 1000, evolved, shadow: false });
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [id, evolved, size, anim]);
  return <canvas ref={ref} className="hv-petcanvas" style={{ width: size, height: size }} />;
}

/* ------------------------------ Bảng Phiêu Lưu ----------------------------- */

type BoardTab = "daily" | "weekly" | "milestone";

function leftText(ms: number) {
  const day = 86_400_000;
  if (ms >= day) return `${Math.floor(ms / day)} ngày ${Math.floor((ms % day) / 3_600_000)} giờ`;
  return formatDuration(ms);
}

function QuestRow({ game, st, canReroll }: { game: Game; st: QuestState; canReroll?: boolean }) {
  const def = QUEST_BY_ID[st.id];
  if (!def) return null;
  const save = game.save;
  const status = questStatus(save, st);
  const prog = questProgress(save, st);
  const cost = rerollCost(save);
  const left = MAX_REROLLS - save.haven.board.rerolls;
  return (
    <div className={`hv-quest is-${status}`}>
      <span className="hv-quest-cat">{CATEGORY_NAME[def.category]}</span>
      <div className="hv-quest-main">
        <b>{def.text}</b>
        <Bar value={prog} max={def.target} color={status === "active" ? "#f2c14e" : "#8fd67a"} label={`${formatNumber(prog)} / ${formatNumber(def.target)}`} />
      </div>
      <RewardChips reward={def.reward} />
      <div className="hv-quest-act">
        {status === "completed" ? (
          <Btn kind="green" small onClick={() => game.haven.claimQuest(st.id)}>Nhận</Btn>
        ) : status === "claimed" ? (
          <span className="hv-done">✓ Đã nhận</span>
        ) : canReroll ? (
          <button
            type="button" className="hv-reroll" disabled={left <= 0 || save.gold < cost}
            title={left <= 0 ? "Hôm nay đã đổi đủ 3 lần" : `Đổi lấy nhiệm vụ khác. Còn ${left} lần hôm nay.`}
            onClick={() => game.haven.rerollQuest(st.id)}
          >
            Đổi · {cost === 0 ? "miễn phí" : `${cost} vàng`}
          </button>
        ) : (
          <span className="hv-todo">Đang làm</span>
        )}
      </div>
    </div>
  );
}

export function BoardScreen({ game }: { game: Game }) {
  const save = game.save;
  const b = save.haven.board;
  const now = useNow(1000);
  const [tab, setTab] = useState<BoardTab>("daily");
  const lv = advLevel(b.advXp);
  const into = lv >= ADV_MAX_LEVEL ? ADV_XP_PER_LEVEL : b.advXp - lv * ADV_XP_PER_LEVEL;
  const d = new Date(now);
  const dayLeft = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - now;
  const weekLeft = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 - ((d.getDay() + 6) % 7)).getTime() - now;
  const first = Math.max(1, Math.min(ADV_MAX_LEVEL - 6, b.trackClaimed));
  const nodes = Array.from({ length: 7 }, (_, i) => first + i);
  const canClaim = b.trackClaimed < lv;
  const order = { completed: 0, active: 1, claimed: 2 } as const;
  const miles = Object.values(b.milestones)
    .filter((st) => QUEST_BY_ID[st.id])
    .sort((x, y) => order[questStatus(save, x)] - order[questStatus(save, y)]
      || questProgress(save, y) / QUEST_BY_ID[y.id].target - questProgress(save, x) / QUEST_BY_ID[x.id].target);
  const count = (list: QuestState[]) => list.filter((q) => questStatus(save, q) === "completed").length;
  const tabs: [BoardTab, string, number][] = [
    ["daily", "Hôm nay", count(b.daily)], ["weekly", "Tuần này", count(b.weekly)], ["milestone", "Cột mốc", count(miles)],
  ];
  return (
    <div className="rift-modal">
      <div className="rift-panel hv-board">
        <Head game={game} title="Bảng Phiêu Lưu" />
        <section className="hv-track">
          <div className="hv-track-lv">
            <small>Cấp Phiêu Lưu</small>
            <b>{lv}</b>
            <Bar value={into} max={ADV_XP_PER_LEVEL} color="#6fc46a" label={lv >= ADV_MAX_LEVEL ? "Tối đa" : `${into} / ${ADV_XP_PER_LEVEL}`} />
          </div>
          <div className="hv-track-nodes">
            {nodes.map((n) => (
              <div key={n} className={`hv-node${n <= b.trackClaimed ? " is-got" : n <= lv ? " is-ready" : ""}`}>
                <i>{n <= b.trackClaimed ? "✓" : n}</i>
                <RewardChips reward={trackReward(n)} />
              </div>
            ))}
          </div>
          <Btn kind="green" small disabled={!canClaim} onClick={() => game.haven.claimTrack()}>
            {canClaim ? `Nhận mốc ${b.trackClaimed + 1}` : lv >= ADV_MAX_LEVEL ? "Đã nhận hết" : "Chưa đủ cấp"}
          </Btn>
        </section>
        <div className="hv-board-tabs">
          <div className="rift-tabs">
            {tabs.map(([id, name, n]) => (
              <button type="button" key={id} className={tab === id ? "is-on" : ""} onClick={() => setTab(id)}>
                {name}{n ? <em className="hv-dot">{n}</em> : null}
              </button>
            ))}
          </div>
          <span className="hv-fine">
            {tab === "daily" ? `Làm mới sau ${leftText(dayLeft)} · còn ${Math.max(0, MAX_REROLLS - b.rerolls)} lần đổi`
              : tab === "weekly" ? `Làm mới sau ${leftText(weekLeft)}`
                : "Cột mốc không hết hạn. Tiến độ đo từ chính hành trình của bạn."}
          </span>
        </div>
        <div className="hv-quests">
          {tab === "daily" ? b.daily.map((q) => <QuestRow key={q.id} game={game} st={q} canReroll />) : null}
          {tab === "weekly" ? b.weekly.map((q) => <QuestRow key={q.id} game={game} st={q} />) : null}
          {tab === "milestone" ? miles.map((q) => <QuestRow key={q.id} game={game} st={q} />) : null}
          {tab !== "milestone" && !(tab === "daily" ? b.daily : b.weekly).length ? <p className="rift-empty">Chưa có nhiệm vụ. Quay lại sảnh một lát nhé.</p> : null}
        </div>
        <p className="hv-fine">Tiến độ chỉ tăng khi bạn thật sự chơi: câu cá, bổ quặng, hạ quái trong Rift… Phần thưởng mỗi nhiệm vụ chỉ nhận được một lần.</p>
      </div>
    </div>
  );
}

/* -------------------------------- Chuồng Thú ------------------------------- */

export function RanchScreen({ game }: { game: Game }) {
  const save = game.save;
  const h = save.haven;
  const [sel, setSel] = useState<PetId>(isPetId(h.pets.active) ? h.pets.active : "honey");
  const def = PET_BY_ID[sel];
  const st = h.pets.owned[sel];
  const power = petPower(st);
  const food = h.mats.pet_food ?? 0;
  const tokens = h.mats.race_token ?? 0;
  const stats: [string, number, string][] = [
    ["Tốc độ", def.speed, "#ff8a7a"], ["Thể lực", def.stamina, "#8fd67a"], ["Khéo léo", def.handling, "#7ee0ff"], ["Tuyệt chiêu", def.skill, "#c9a0ff"],
  ];
  return (
    <div className="rift-modal">
      <div className="rift-panel hv-ranch">
        <Head game={game} title="Chuồng Thú">
          <span className="hv-mini" title="Bánh Thú Cưng"><MatIcon id="pet_food" size={22} />{food}</span>
          <span className="hv-mini" title="Vé Đua"><MatIcon id="race_token" size={22} />{tokens}</span>
        </Head>
        <div className="hv-ranch-body">
          <div className="hv-petlist">
            {PETS.map((p) => {
              const own = h.pets.owned[p.id];
              return (
                <button type="button" key={p.id} className={`hv-petcard${sel === p.id ? " is-on" : ""}${own ? "" : " is-locked"}`} style={{ "--pc": p.color } as CSSProperties} onClick={() => setSel(p.id)}>
                  <PetCanvas id={p.id} evolved={!!own?.evolved} size={68} />
                  <span>
                    <b>{own?.evolved ? p.evolvedName : p.species}</b>
                    <small>{own ? `"${p.name}" · cấp ${own.lv}` : `Chưa nhận nuôi · ${p.cost} vé`}</small>
                  </span>
                  {h.pets.active === p.id ? <em>Đang dẫn theo</em> : null}
                </button>
              );
            })}
          </div>
          <div className="hv-petdetail">
            <div className="hv-pet-top">
              <PetCanvas id={sel} evolved={!!st?.evolved} size={170} />
              <div>
                <h3 style={{ color: "#8a4b12" }}>{st?.evolved ? def.evolvedName : def.species} <small>“{def.name}”</small></h3>
                <p className="hv-fine">{def.desc}</p>
                {st ? (
                  <>
                    <div className="hv-pet-line"><span>Cấp {st.lv}{st.lv >= PET_MAX_LEVEL ? " (tối đa)" : ""}</span><Bar value={st.lv >= PET_MAX_LEVEL ? 1 : st.xp} max={st.lv >= PET_MAX_LEVEL ? 1 : petXpFor(st.lv)} color="#7ee0ff" label={st.lv >= PET_MAX_LEVEL ? "Tối đa" : `${st.xp} / ${petXpFor(st.lv)}`} /></div>
                    <div className="hv-pet-line"><span>Thân thiết</span><Bar value={st.bond} max={100} color="#ff9db5" label={`${st.bond} / 100`} /></div>
                  </>
                ) : (
                  <p className="rift-note">{def.requireText ? `${def.requireText} và ` : ""}{def.cost} Vé Đua để nhận nuôi. Vé Đua nhận từ Đua Thú Cưng.</p>
                )}
              </div>
            </div>
            <div className="hv-pet-grid">
              <div className="hv-box">
                <h3>Chỉ số đua {st ? <small>×{power.toFixed(2)} nhờ cấp và thân thiết</small> : null}</h3>
                <div className="rift-ratings">
                  {stats.map(([name, v, color]) => <div key={name}><span>{name}</span><Meter value={v} color={color} /></div>)}
                </div>
                <p className="hv-fine"><b>{def.skillName}:</b> {def.skillDesc}</p>
              </div>
              <div className="hv-box">
                <h3>Đặc quyền khi dẫn theo</h3>
                <p>{def.perkText}{st?.evolved ? " (đã ×1,5 nhờ tiến hoá)" : ""}</p>
                <p className="hv-fine">Thú cưng chỉ hỗ trợ nhẹ ở Rift Haven, không cộng sức mạnh chiến đấu trong Rift.</p>
              </div>
            </div>
            <div className="hv-pet-actions">
              {st ? (
                <>
                  <Btn kind={h.pets.active === sel ? "plain" : "green"} small onClick={() => game.haven.setActivePet(h.pets.active === sel ? null : sel)}>
                    {h.pets.active === sel ? "Cho nghỉ" : "Dẫn theo"}
                  </Btn>
                  <Btn small disabled={food <= 0 || (st.lv >= PET_MAX_LEVEL && st.bond >= 100)} onClick={() => game.haven.feedPet(sel)} title="Bánh Thú Cưng pha ở Vạc Giả Kim">
                    Cho ăn · <MatIcon id="pet_food" size={20} /> {food}
                  </Btn>
                  {st.evolved ? <span className="hv-done">✓ Đã tiến hoá</span> : (
                    <>
                      <Btn kind="violet" small disabled={st.lv < EVOLVE_LEVEL} onClick={() => game.haven.evolvePet(sel)} title={`Cần cấp ${EVOLVE_LEVEL}`}>
                        Tiến hoá thành {def.evolvedName}
                      </Btn>
                      <CostList mats={EVOLVE_COST} have={h.mats} haveGold={save.gold} />
                      {st.lv < EVOLVE_LEVEL ? <span className="hv-fine">Cần cấp {EVOLVE_LEVEL}</span> : null}
                    </>
                  )}
                </>
              ) : (
                <>
                  <Btn kind="green" small disabled={!canAdopt(h, sel)} onClick={() => game.haven.adoptPet(sel)}>Nhận nuôi</Btn>
                  <CostList mats={{ race_token: def.cost }} have={h.mats} haveGold={save.gold} />
                </>
              )}
            </div>
            <div className="hv-box hv-race">
              <h3>Thành tích đua <small>· {h.pets.raceWins} lần về nhất</small></h3>
              <div className="hv-race-row">
                {TRACKS.map((t) => (
                  <span key={t.id}><b>{t.name}</b>{h.pets.raceBest[t.id] ? `${h.pets.raceBest[t.id].toFixed(1)} giây` : "Chưa có"}</span>
                ))}
                <Btn kind="gold" small onClick={() => game.openMini("petrace")}>Vào đua</Btn>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Trại Thám Hiểm ----------------------------- */

export function ExpeditionScreen({ game }: { game: Game }) {
  const save = game.save;
  const h = save.haven;
  const now = useNow(1000);
  const [zoneId, setZoneId] = useState(ZONES[0].id);
  const [pet, setPet] = useState<string | null>(h.pets.active);
  const [report, setReport] = useState<ExpeditionReport | null>(null);
  const [asking, setAsking] = useState(false);
  const act = h.expedition.active;
  const prog = expeditionProgress(save, now);

  let body: ReactNode;
  if (report) {
    body = (
      <div className="hv-exp-report">
        <h3 style={{ color: "#8a4b12" }}>Đoàn đã trở về từ {report.zone.name}!</h3>
        <ul className="hv-exp-events">{report.events.map((e, i) => <li key={i}>{e}</li>)}</ul>
        <p className="hv-fine">Vận may chuyến này: ×{report.luck.toFixed(2)}{report.pet && isPetId(report.pet) ? ` · ${PET_BY_ID[report.pet].name} đi cùng và nhận ${report.reward.petXp ?? 0} kinh nghiệm` : ""}</p>
        <RewardList reward={{ ...report.reward, petXp: 0 }} />
        <div className="rift-row rift-center"><Btn onClick={() => setReport(null)}>Tuyệt vời</Btn></div>
      </div>
    );
  } else if (act && prog) {
    const z = ZONE_BY_ID[act.zone];
    body = (
      <div className="hv-exp-active" style={{ "--zc": z?.color ?? "#8fd67a" } as CSSProperties}>
        <div className="hv-exp-banner">
          {act.pet && isPetId(act.pet) ? <PetCanvas id={act.pet} evolved={!!h.pets.owned[act.pet]?.evolved} size={120} anim={prog.done ? "win" : "run"} /> : null}
          <div>
            <h3>{prog.done ? "Đoàn đã về tới trại!" : `Đang thám hiểm ${z?.name ?? ""}`}</h3>
            <p className="hv-fine">{z?.desc}</p>
            <Bar value={prog.k} max={1} color={z?.color} label={prog.done ? "Hoàn thành" : `Còn ${formatDuration(prog.left)}`} />
          </div>
        </div>
        <p className="hv-fine">Thời gian tính theo đồng hồ thật, kể cả khi bạn tắt game. Chỉnh lùi đồng hồ không làm chuyến đi nhanh hơn.</p>
        <div className="rift-row rift-center">
          {prog.done ? (
            <Btn kind="green" onClick={() => { const r = game.haven.claimExpedition(); if (r) setReport(r); }}>Nhận chiến lợi phẩm</Btn>
          ) : asking ? (
            <>
              <span>Gọi về bây giờ sẽ không có chiến lợi phẩm, chỉ hoàn đồ tiếp tế.</span>
              <Btn kind="red" small onClick={() => { game.haven.cancelExpedition(); setAsking(false); }}>Gọi về</Btn>
              <Btn kind="plain" small onClick={() => setAsking(false)}>Thôi</Btn>
            </>
          ) : (
            <Btn kind="plain" small onClick={() => setAsking(true)}>Gọi đoàn về sớm…</Btn>
          )}
        </div>
      </div>
    );
  } else {
    const z = ZONE_BY_ID[zoneId] ?? ZONES[0];
    const chk = canStartExpedition(save, z.id);
    const owned = Object.keys(h.pets.owned).filter(isPetId);
    body = (
      <div className="hv-exp-body">
        <div className="hv-zones">
          {ZONES.map((zn) => {
            const open = zn.unlocked(save);
            return (
              <button type="button" key={zn.id} className={`hv-zone${zn.id === z.id ? " is-on" : ""}${open ? "" : " is-locked"}`} style={{ "--zc": zn.color } as CSSProperties} onClick={() => setZoneId(zn.id)}>
                <b>{open ? null : <Icon name="lock" color="#b9a48a" size={16} />}{zn.name}</b>
                <small>{formatDuration(expeditionDuration(save, zn))} · rủi ro {RISK_NAME[zn.risk].toLowerCase()}</small>
              </button>
            );
          })}
        </div>
        <div className="hv-zone-detail" style={{ "--zc": z.color } as CSSProperties}>
          <h3 style={{ color: "#8a4b12" }}>{z.name}</h3>
          <p>{z.desc}</p>
          <div className="hv-zone-facts">
            <span><b>Thời gian</b>{formatDuration(expeditionDuration(save, z))}</span>
            <span><b>Rủi ro</b>{RISK_NAME[z.risk]}</span>
            <span><b>Vàng</b>{z.gold[0]}–{z.gold[1]}</span>
            <span><b>Kinh nghiệm</b>{z.xp}</span>
          </div>
          <h3>Có thể mang về</h3>
          <div className="hv-cost">
            {z.loot.map((l) => (
              <span className="hv-chip" key={l.mat} title={MAT_BY_ID[l.mat].use}>
                <MatIcon id={l.mat} size={22} />{MAT_BY_ID[l.mat].name} <b>{l.min === l.max ? l.min : `${l.min}–${l.max}`}</b>{l.chance < 1 ? <em>{Math.round(l.chance * 100)}%</em> : null}
              </span>
            ))}
          </div>
          <h3>Đồ tiếp tế <small>(trừ khi xuất phát, hoàn lại nếu gọi về sớm)</small></h3>
          <CostList mats={z.supplies} have={h.mats} haveGold={save.gold} />
          <h3>Thú đi cùng <small>(nhận kinh nghiệm khi về)</small></h3>
          <div className="rift-tabs">
            <button type="button" className={pet === null ? "is-on" : ""} onClick={() => setPet(null)}>Không mang thú</button>
            {owned.map((id) => (
              <button type="button" key={id} className={pet === id ? "is-on" : ""} onClick={() => setPet(id)}>{PET_BY_ID[id].name}</button>
            ))}
          </div>
          <div className="hv-intro-foot">
            {!chk.ok ? <span className="hv-warn">{chk.reason}</span> : null}
            <Btn kind="green" disabled={!chk.ok} onClick={() => game.haven.startExpedition(z.id, pet)}>Xuất phát</Btn>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="rift-modal">
      <div className="rift-panel hv-exp">
        <Head game={game} title="Trại Thám Hiểm">
          <span className="hv-fine">Đã hoàn thành {h.expedition.done} chuyến</span>
        </Head>
        {body}
      </div>
    </div>
  );
}

/* ---------------------------------- Sổ Tay --------------------------------- */

const JOURNAL_TABS: [JournalTab, string][] = [
  ["mats", "Nguyên liệu"], ["fish", "Sổ cá"], ["relics", "Cổ vật"], ["runes", "Bia Cổ Ngữ"], ["records", "Kỷ lục"],
];
const ZONE_NAMES = ["Gần bờ", "Giữa hồ", "Vùng sâu"];

function MatsTab({ game }: { game: Game }) {
  const h = game.save.haven;
  return (
    <>
      <div className="hv-potions">
        {POTION_IDS.map((p) => (
          <button type="button" key={p} className={`hv-potion${h.carry[p] ? " is-on" : ""}`} onClick={() => game.haven.toggleCarry(p)} title="Bấm để chọn có mang bình này vào Rift hay không">
            {/* eslint-disable-next-line @next/next/no-img-element -- icon là dataURL vẽ bằng canvas */}
            <img className="rift-icon" src={potionIconUrl(p)} width={40} height={40} alt="" />
            <span><b>{POTION_INFO[p].name} ×{h.potions[p] ?? 0}</b><small>{POTION_INFO[p].short} · {h.carry[p] ? "sẽ uống khi vào Rift" : "để dành"}</small></span>
          </button>
        ))}
      </div>
      <div className="hv-matgrid">
        {MATERIALS.map((m) => {
          const n = h.mats[m.id] ?? 0;
          return (
            <div key={m.id} className={`hv-mat${n ? "" : " is-none"}`} style={{ "--rar": MAT_RARITY[m.rarity].color } as CSSProperties}>
              <MatIcon id={m.id} size={44} />
              <div>
                <b>{m.name} <i>×{formatNumber(n)}</i></b>
                <small>Nguồn: {m.source}</small>
                <small>Dùng: {m.use}</small>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function FishTab({ game }: { game: Game }) {
  const h = game.save.haven;
  const got = FISH.filter((f) => h.fish[f.id]).length;
  return (
    <>
      <p className="hv-fine">Đã gặp {got}/{FISH.length} loài · tổng cộng {totalFish(h)} lần kéo lên. Cá hiếm sống ở vùng nước xa và chỉ xuất hiện vào một số buổi.</p>
      <div className="hv-fishgrid">
        {FISH.map((f) => {
          const rec = h.fish[f.id];
          const rar = FISH_RARITY[f.rarity];
          return (
            <div key={f.id} className={`hv-fish${rec ? "" : " is-none"}`} style={{ "--rar": rar.color } as CSSProperties}>
              {/* eslint-disable-next-line @next/next/no-img-element -- tranh cá là dataURL vẽ bằng canvas */}
              <img src={fishIconUrl(f.id, !rec)} width={104} height={104} alt="" draggable={false} />
              <b>{rec ? f.name : "???"}</b>
              <em>{rar.name}</em>
              {rec ? (
                <>
                  <small>×{rec.n} · lớn nhất {rec.best} cm</small>
                  <p>{f.desc}</p>
                </>
              ) : (
                <p>Vùng: {f.zones.map((z) => ZONE_NAMES[z]).join(", ")}<br />Buổi: {f.tiers.map((t) => tierName("fishing", t)).join(", ")}</p>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function RelicsTab({ game }: { game: Game }) {
  const h = game.save.haven;
  return (
    <>
      <p className="hv-fine">Đã trưng bày {h.relics.length}/{RELICS.length} cổ vật · +{h.relics.length * RELIC_GOLD_PCT}% vàng từ mọi mini game. Cổ vật nằm dưới các bãi Đào Kho Báu.</p>
      <div className="hv-fishgrid">
        {RELICS.map((r) => {
          const own = h.relics.includes(r.id);
          return (
            <div key={r.id} className={`hv-fish${own ? "" : " is-none"}`} style={{ "--rar": r.color } as CSSProperties}>
              {/* eslint-disable-next-line @next/next/no-img-element -- icon là dataURL vẽ bằng canvas */}
              <img src={relicIconUrl(r.id, 96)} width={88} height={88} alt="" draggable={false} style={own ? undefined : { filter: "brightness(0) opacity(0.28)" }} />
              <b>{own ? r.name : "???"}</b>
              <p>{own ? r.desc : "Chưa tìm thấy."}</p>
            </div>
          );
        })}
      </div>
    </>
  );
}

function RunesTab({ game }: { game: Game }) {
  const save = game.save;
  const h = save.haven;
  return (
    <>
      <p className="hv-fine">Khắc ấn lên Bia Cổ Ngữ để nhận sức mạnh vĩnh viễn trong Rift. Mỗi ấn tối đa {RUNE_MAX} cấp; Mảnh Cổ Ngữ đến từ Giải Cổ Ngữ và Đào Kho Báu.</p>
      <div className="hv-runes">
        {RUNES.map((r) => {
          const lv = h.runes[r.id] ?? 0;
          const cost = runeCost(r.id, lv);
          return (
            <div key={r.id} className="hv-rune" style={{ "--rc": r.color } as CSSProperties}>
              <span className={`hv-glyph${lv ? " is-lit" : ""}`}>{r.glyph}</span>
              <div className="hv-rune-main">
                <b>{r.name}</b>
                <span className="hv-pips">{Array.from({ length: RUNE_MAX }, (_, i) => <i key={i} className={i < lv ? "is-on" : ""} />)}</span>
                <small>{lv ? `Đang có: ${r.effect(lv)}` : "Chưa khắc"}{cost ? ` → cấp ${lv + 1}: ${r.effect(lv + 1)}` : " · đã tối đa"}</small>
                {cost ? <CostList mats={cost.mats} gold={cost.gold} have={h.mats} haveGold={save.gold} /> : null}
              </div>
              <Btn kind="violet" small disabled={!cost} onClick={() => game.haven.engrave(r.id)}>{cost ? "Khắc" : "Tối đa"}</Btn>
            </div>
          );
        })}
      </div>
    </>
  );
}

function RecordsTab({ game }: { game: Game }) {
  return (
    <div className="hv-records">
      {MINI_LIST.map((d) => {
        const rec = game.haven.record(d.id);
        const tiers = game.haven.hasTiers(d.id) ? [0, 1, 2] : [0];
        return (
          <div key={d.id} className="hv-record" style={{ "--gc": GROUP_INFO[d.group].color } as CSSProperties}>
            <span className="hv-group">{GROUP_INFO[d.group].name}</span>
            <b>{d.name}<small>{rec.plays} lượt chơi</small></b>
            <div className="hv-record-tiers">
              {tiers.map((t) => (
                <span key={t} className={game.haven.tierUnlocked(d.id, t) ? "" : "is-locked"} title={tierName(d.id, t)}>
                  <RankMedal rank={rec.rank[t] ?? 0} size={30} />
                  <i>{tiers.length > 1 ? tierName(d.id, t) : "Độ chuẩn"}</i>
                  <b>{rec.best[t] ? formatNumber(rec.best[t]) : "–"}</b>
                </span>
              ))}
            </div>
            <Btn kind="green" small onClick={() => game.openMini(d.id)}>Chơi</Btn>
          </div>
        );
      })}
    </div>
  );
}

export function JournalScreen({ game, ui }: { game: Game; ui: UiState }) {
  const tab = ui.journalTab;
  return (
    <div className="rift-modal">
      <div className="rift-panel hv-journal">
        <Head game={game} title="Sổ Tay Rift Haven" />
        <div className="rift-tabs hv-journal-tabs">
          {JOURNAL_TABS.map(([id, name]) => (
            <button type="button" key={id} className={tab === id ? "is-on" : ""} onClick={() => game.openJournal(id)}>{name}</button>
          ))}
        </div>
        <div className="hv-journal-body">
          {tab === "mats" ? <MatsTab game={game} /> : null}
          {tab === "fish" ? <FishTab game={game} /> : null}
          {tab === "relics" ? <RelicsTab game={game} /> : null}
          {tab === "runes" ? <RunesTab game={game} /> : null}
          {tab === "records" ? <RecordsTab game={game} /> : null}
        </div>
      </div>
    </div>
  );
}

/** Bình thuốc mang theo, hiện ở bảng chuẩn bị vào Rift. */
export function PotionCarry({ game }: { game: Game }) {
  const h = game.save.haven;
  const have = POTION_IDS.filter((p) => (h.potions[p] ?? 0) > 0);
  if (!have.length) return null;
  return (
    <div className="hv-carry" title="Thuốc pha ở Vạc Giả Kim. Mỗi lần vào Rift uống một bình của mỗi loại đang bật.">
      <small>Thuốc mang theo</small>
      {have.map((p) => (
        <button type="button" key={p} className={h.carry[p] ? "is-on" : ""} onClick={() => game.haven.toggleCarry(p)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- icon là dataURL vẽ bằng canvas */}
          <img className="rift-icon" src={potionIconUrl(p)} width={26} height={26} alt="" />
          {POTION_INFO[p].short} <b>×{h.potions[p]}</b>
        </button>
      ))}
    </div>
  );
}
