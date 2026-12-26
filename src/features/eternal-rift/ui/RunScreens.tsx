"use client";

/** Màn hình trong / quanh một run: tiêu đề, hướng dẫn, tạm dừng, nâng cấp, Victory Boon, kết quả, bản đồ wave. */

import { type CSSProperties, useState } from "react";
import { formatNumber, formatTime } from "../core/math";
import { hasSave } from "../core/save";
import { WEAPON_TYPE_NAME } from "../data/equipment";
import { DIFFICULTIES, MONSTERS } from "../data/monsters";
import { TIER_INFO, UPGRADES } from "../data/upgrades";
import { TOTAL_WAVES, WAVE_KIND_LABEL, WAVES } from "../data/waves";
import { WEAPONS } from "../data/weapons";
import type { Game, UiState } from "../game/game";
import { stacksOf } from "../game/run";
import { Btn, Icon, ItemDetail, ItemTile, Key } from "./parts";

const UP_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

/* -------------------------------- tiêu đề -------------------------------- */

export function TitleScreen({ game }: { game: Game }) {
  const [confirm, setConfirm] = useState(false);
  const returning = hasSave() && (game.save.records.runs > 0 || game.save.level > 1);
  return (
    <div className="rift-title">
      <div className="rift-title-logo">
        <div className="rift-logo-top">ETERNAL</div>
        <div className="rift-logo-main">RIFT</div>
        <div className="rift-logo-sub">Khu Rừng Phép Thuật · 15 wave · Roguelite</div>
      </div>
      <div className="rift-title-menu">
        <Btn onClick={() => game.closeTitle()} hotkey="Enter">
          {returning ? "Tiếp tục phiêu lưu" : "Bắt đầu phiêu lưu"}
        </Btn>
        {returning ? (
          <div className="rift-title-save">
            {game.save.name} · Cấp {game.save.level} · {game.save.records.wins} lần khép Rift · Wave cao nhất {game.save.records.bestWave}
          </div>
        ) : (
          <div className="rift-title-save">Tiến trình được lưu tự động trên máy này</div>
        )}
        {returning ? (
          confirm ? (
            <div className="rift-row">
              <Btn kind="red" small onClick={() => { game.resetSave(); setConfirm(false); }}>Xoá hết, chơi lại từ đầu</Btn>
              <Btn kind="plain" small onClick={() => setConfirm(false)}>Thôi</Btn>
            </div>
          ) : (
            <Btn kind="plain" small onClick={() => setConfirm(true)}>Xoá dữ liệu lưu</Btn>
          )
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------- hướng dẫn ------------------------------- */

const CONTROLS: [string, string][] = [
  ["W A S D", "Di chuyển"],
  ["Chuột trái", "Đánh thường (giữ để đánh liên tục)"],
  ["Chuột phải", "Kỹ năng chính"],
  ["Q · E", "Kỹ năng 1 · Kỹ năng 2"],
  ["R", "Ultimate (khi thanh nộ đầy)"],
  ["Space", "Lướt – bất tử trong lúc lướt"],
  ["1", "Uống bình máu"],
  ["F", "Tương tác ở Rift Haven"],
  ["I · C", "Túi đồ · Nhân vật"],
  ["B · N", "Bảng Phiêu Lưu · Sổ tay (ở Rift Haven)"],
  ["Tab", "Bản đồ wave & build hiện tại"],
  ["Esc · P", "Tạm dừng / Cài đặt"],
  ["M", "Tắt / bật âm thanh"],
];

export function HelpScreen({ game }: { game: Game }) {
  return (
    <div className="rift-modal">
      <div className="rift-panel rift-help">
        <h2>Cách chơi</h2>
        <div className="rift-help-grid">
          <div>
            <h3>Điều khiển</h3>
            <table className="rift-keys">
              <tbody>
                {CONTROLS.map(([k, d]) => (
                  <tr key={k}>
                    <td><Key>{k}</Key></td>
                    <td>{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <h3>Luật chơi</h3>
            <ul className="rift-tips">
              <li>Mỗi run gồm <b>15 wave</b>. Boss xuất hiện ở wave 5, 10 và 15.</li>
              <li>Sau mỗi wave, chọn <b>1 trong 3 nâng cấp</b>: Đồng → Bạc → Vàng → Kim cương. Nâng cấp chỉ tồn tại trong run.</li>
              <li><b>Vùng đỏ</b> trên mặt đất là đòn sắp giáng xuống — bước ra hoặc lướt qua.</li>
              <li>Trang bị, vàng, Mảnh Rift và kinh nghiệm nhặt được <b>giữ lại vĩnh viễn</b>, kể cả khi gục ngã.</li>
              <li>Ở <b>Rift Haven</b>: đổi vũ khí tại <b>giá vũ khí</b>, cường hoá trong <b>rương</b>, tuỳ biến nhân vật ở <b>lều</b>, rồi bước vào <b>cổng Rift</b> phía bắc.</li>
              <li>Quanh sảnh có <b>12 mini game</b>: khu Thu Thập (tây), Thao Trường (đông), xưởng Chế Tác (đông nam), khu Thú Cưng (tây nam). Nguyên liệu kiếm được dùng để <b>rèn đồ, pha thuốc, khắc cổ ngữ</b>.</li>
              <li><b>Bảng Phiêu Lưu</b> giao nhiệm vụ ngày và tuần; <b>Trại Thám Hiểm</b> cử đoàn đi lấy nguyên liệu theo thời gian thật.</li>
              <li>Mỗi vũ khí có bộ kỹ năng riêng — hãy thử trên hình nộm trước khi vào trận.</li>
            </ul>
          </div>
        </div>
        <div className="rift-row rift-center">
          <Btn onClick={() => game.close()} hotkey="Esc">Đã hiểu!</Btn>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- tạm dừng ------------------------------- */

export function PauseScreen({ game, ui }: { game: Game; ui: UiState }) {
  const s = game.save.settings;
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="rift-modal">
      <div className="rift-panel rift-pause">
        <h2>{ui.scene === "run" ? "Tạm dừng" : "Cài đặt"}</h2>
        <label className="rift-slider">
          <span>Nhạc nền</span>
          <input type="range" min={0} max={1} step={0.05} value={s.music} onChange={(e) => game.setSettings({ music: Number(e.target.value) })} />
          <b>{Math.round(s.music * 100)}</b>
        </label>
        <label className="rift-slider">
          <span>Hiệu ứng</span>
          <input type="range" min={0} max={1} step={0.05} value={s.sfx} onChange={(e) => game.setSettings({ sfx: Number(e.target.value) })} />
          <b>{Math.round(s.sfx * 100)}</b>
        </label>
        <label className="rift-check">
          <input type="checkbox" checked={s.shake} onChange={(e) => game.setSettings({ shake: e.target.checked })} />
          <span>Rung màn hình</span>
        </label>
        <label className="rift-check">
          <input type="checkbox" checked={s.damageNumbers} onChange={(e) => game.setSettings({ damageNumbers: e.target.checked })} />
          <span>Hiện số sát thương</span>
        </label>
        <label className="rift-check">
          <input type="checkbox" checked={ui.muted} onChange={() => game.toggleMute()} />
          <span>Tắt toàn bộ âm thanh (M)</span>
        </label>
        <div className="rift-col">
          <Btn onClick={() => game.close()} hotkey="Esc">Tiếp tục</Btn>
          <Btn kind="plain" onClick={() => game.open("help")}>Hướng dẫn</Btn>
          {ui.scene === "run" ? (
            confirm ? (
              <div className="rift-row">
                <Btn kind="red" small onClick={() => game.abandonRun()}>Rời Rift (giữ đồ đã nhặt)</Btn>
                <Btn kind="plain" small onClick={() => setConfirm(false)}>Ở lại</Btn>
              </div>
            ) : (
              <Btn kind="red" onClick={() => setConfirm(true)}>Bỏ cuộc về Trại</Btn>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- nâng cấp ------------------------------- */

export function UpgradeScreen({ game, ui }: { game: Game; ui: UiState }) {
  const run = game.world.run;
  const choices = ui.choices ?? [];
  if (!run) return null;
  return (
    <div className="rift-modal rift-modal-soft">
      <div className="rift-upgrade">
        <h2 className="rift-banner-title">{ui.bossReward ? "Phần thưởng Boss!" : "Chọn một nâng cấp"}</h2>
        <p className="rift-banner-sub">
          Wave {run.wavesCleared}/{TOTAL_WAVES} đã xong · nâng cấp chỉ có tác dụng trong run này
        </p>
        <div className="rift-cards">
          {choices.map((u, i) => {
            const t = TIER_INFO[u.tier];
            const have = stacksOf(run, u.id);
            const style = { "--tier": t.color, "--tier-dark": t.dark, "--tier-light": t.light, "--tier-glow": t.glow, animationDelay: `${i * 90}ms` } as CSSProperties;
            return (
              <button type="button" key={u.id} className={`rift-card rift-card-t${u.tier}`} style={style} onClick={() => game.chooseUpgrade(i)}>
                <span className="rift-card-tier">{t.name}</span>
                <span className="rift-card-icon"><Icon name={u.icon} color={u.color} size={84} /></span>
                <span className="rift-card-name">{u.name}</span>
                <span className="rift-card-tags">{u.tags.join(" · ")}</span>
                <span className="rift-card-desc">{u.desc}</span>
                <span className="rift-card-foot">
                  {have > 0 ? `Đang có ×${have} → ×${have + 1}` : u.max > 1 ? `Cộng dồn tối đa ×${u.max}` : "Độc nhất"}
                </span>
                <kbd className="rift-key rift-card-key">{i + 1}</kbd>
              </button>
            );
          })}
        </div>
        <div className="rift-row rift-center">
          <Btn kind="violet" small disabled={ui.rerolls <= 0} onClick={() => game.reroll()}>
            Đổi lựa chọn ({ui.rerolls})
          </Btn>
        </div>
        {run.picks.length ? (
          <div className="rift-build">
            {run.picks.map((p) => {
              const u = UP_BY_ID[p.id];
              if (!u) return null;
              return (
                <span key={p.id} className="rift-build-chip" title={`${u.name}: ${u.desc}`} style={{ "--tier": TIER_INFO[u.tier].color } as CSSProperties}>
                  <Icon name={u.icon} color={u.color} size={26} />
                  {p.stacks > 1 ? <b>×{p.stacks}</b> : null}
                </span>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------ Victory Boon ----------------------------- */

export function BoonScreen({ game, ui }: { game: Game; ui: UiState }) {
  const boons = ui.boons ?? [];
  return (
    <div className="rift-modal rift-modal-soft">
      <div className="rift-upgrade">
        <h2 className="rift-banner-title rift-gold">Victory Boon</h2>
        <p className="rift-banner-sub">Rift đã khép lại. Chọn một phần thưởng mang về Trại.</p>
        <div className="rift-cards">
          {boons.map((b, i) => (
            <button
              type="button" key={b.id} className="rift-card rift-card-t3"
              style={{ "--tier": "#f2c14e", "--tier-dark": "#b9831c", "--tier-light": "#fff0bf", "--tier-glow": "#ffe58a", animationDelay: `${i * 90}ms` } as CSSProperties}
              onClick={() => game.chooseBoon(i)}
            >
              <span className="rift-card-tier">Chiến thắng</span>
              <span className="rift-card-icon"><Icon name={b.icon} color={b.color} size={84} /></span>
              <span className="rift-card-name">{b.name}</span>
              <span className="rift-card-desc">{b.desc}</span>
              <kbd className="rift-key rift-card-key">{i + 1}</kbd>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------- kết quả ------------------------------- */

export function ResultScreen({ game, ui }: { game: Game; ui: UiState }) {
  const r = ui.result;
  const [sel, setSel] = useState<string | null>(null);
  if (!r) return null;
  const diff = DIFFICULTIES[r.difficulty];
  const picked = r.loot.find((i) => i.uid === sel) ?? null;
  const stats: [string, string][] = [
    ["Wave đã vượt", `${r.wave} / ${TOTAL_WAVES}`],
    ["Thời gian", formatTime(r.time)],
    ["Quái hạ gục", String(r.kills)],
    ["Elite · Boss", `${r.eliteKills} · ${r.bossKills}`],
    ["Sát thương gây ra", formatNumber(r.damageDealt)],
    ["Đòn mạnh nhất", formatNumber(r.bestHit)],
    ["Sát thương nhận", formatNumber(r.damageTaken)],
  ];
  return (
    <div className={`rift-modal rift-result-bg ${r.victory ? "is-win" : "is-lose"}`}>
      <div className="rift-panel rift-result">
        <h2 className={`rift-result-title ${r.victory ? "rift-gold" : ""}`}>{r.victory ? "RIFT ĐÃ KHÉP LẠI!" : r.abandoned ? "RỜI RIFT" : "GỤC NGÃ…"}</h2>
        <p className="rift-result-sub">
          {WEAPON_TYPE_NAME[r.weapon]} · Độ khó <b style={{ color: diff.color }}>{diff.name}</b>
          {r.record ? <span className="rift-badge">Kỷ lục mới!</span> : null}
          {r.boon ? <span className="rift-badge rift-badge-gold">{r.boon.name}</span> : null}
        </p>
        <div className="rift-result-grid">
          <div className="rift-result-stats">
            {stats.map(([k, v]) => (
              <div key={k}><span>{k}</span><b>{v}</b></div>
            ))}
          </div>
          <div className="rift-result-rewards">
            <div className="rift-reward"><Icon name="coin" color="#f2c14e" size={34} /><b>+{formatNumber(r.gold)}</b><span>Vàng</span></div>
            <div className="rift-reward"><Icon name="shard" color="#c9a0ff" size={34} /><b>+{formatNumber(r.shards)}</b><span>Mảnh Rift</span></div>
            <div className="rift-reward"><Icon name="ult" color="#7ee0ff" size={34} /><b>+{formatNumber(r.xp)}</b><span>Kinh nghiệm</span></div>
            <div className="rift-reward"><Icon name="sword" color="#ff8a7a" size={34} /><b>+{formatNumber(r.masteryXp)}</b><span>Thuần thục</span></div>
            {r.levelAfter > r.levelBefore ? <div className="rift-levelup">Lên cấp {r.levelBefore} → {r.levelAfter}!</div> : null}
            {r.masteryAfter > r.masteryBefore ? <div className="rift-levelup">Thuần thục {WEAPON_TYPE_NAME[r.weapon]} lên bậc {r.masteryAfter}!</div> : null}
            {r.unlocked !== null ? <div className="rift-levelup rift-unlock">Mở khoá độ khó {DIFFICULTIES[r.unlocked].name}!</div> : null}
          </div>
        </div>
        <h3>Chiến lợi phẩm ({r.loot.length}){r.salvaged ? <small> · túi đầy, đã tự phân giải {r.salvaged} món yếu nhất</small> : null}</h3>
        {r.loot.length ? (
          <div className="rift-result-loot">
            <div className="rift-loot">
              {r.loot.map((it) => (
                <ItemTile key={it.uid} item={{ ...it, isNew: false }} size={56} selected={sel === it.uid} onClick={() => setSel(it.uid)} onHover={() => setSel(it.uid)} />
              ))}
            </div>
            {/* chỗ xem chi tiết có sẵn kích thước nên rê chuột qua các món không làm bảng nhảy */}
            <div className="rift-result-detail">
              {picked ? <ItemDetail item={picked} /> : <p className="rift-inspect-empty">Rê chuột lên một món để xem chi tiết.</p>}
            </div>
          </div>
        ) : (
          <p className="rift-empty">Chưa nhặt được trang bị nào. Elite và Boss luôn rơi đồ!</p>
        )}
        {r.quests?.length ? (
          <div className="hv-found is-quest">
            <b>Nhiệm vụ hoàn thành:</b> {r.quests.join(" · ")} <small>(nhận thưởng ở Bảng Phiêu Lưu)</small>
          </div>
        ) : null}
        <div className="rift-row rift-center">
          <Btn onClick={() => game.enterHub()} hotkey="Enter">Về Trại</Btn>
          <Btn kind="green" onClick={() => game.startRun()}>Vào Rift lần nữa</Btn>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Tab: bản đồ ------------------------------ */

export function TabScreen({ game }: { game: Game }) {
  const run = game.world.run;
  if (!run) return null;
  const st = game.world.player.stats;
  const w = WEAPONS[run.weapon];
  return (
    <div className="rift-modal">
      <div className="rift-panel rift-tab">
        <h2>Hành trình trong Rift</h2>
        <div className="rift-tab-grid">
          <ol className="rift-waves">
            {WAVES.map((wd) => {
              const state = wd.n <= run.wavesCleared ? "is-done" : wd.n === run.wave ? "is-now" : "";
              return (
                <li key={wd.n} className={`${state}${wd.boss ? " is-boss" : ""}`}>
                  <b>{wd.n}</b>
                  <span>{wd.boss ? MONSTERS[wd.boss].name : wd.title}</span>
                  <i>{WAVE_KIND_LABEL[wd.kind]}</i>
                </li>
              );
            })}
          </ol>
          <div>
            <h3>{w.name} · {DIFFICULTIES[run.difficulty].name}</h3>
            <div className="rift-statgrid">
              <div><span>Sát thương</span><b>{Math.round(st.atk * st.dmgMult)}</b></div>
              <div><span>Máu tối đa</span><b>{st.maxHp}</b></div>
              <div><span>Giáp</span><b>{Math.round(st.def)}</b></div>
              <div><span>Chí mạng</span><b>{Math.round(st.crit * 100)}%</b></div>
              <div><span>Tốc đánh</span><b>{Math.round(st.atkSpeed * 100)}%</b></div>
              <div><span>Giảm hồi chiêu</span><b>{Math.round(st.cdr * 100)}%</b></div>
              <div><span>Hạ gục</span><b>{run.kills}</b></div>
              <div><span>Thời gian</span><b>{formatTime(run.time)}</b></div>
            </div>
            <h3>Nâng cấp đã chọn ({run.picks.length})</h3>
            {run.picks.length ? (
              <ul className="rift-picklist">
                {run.picks.map((p) => {
                  const u = UP_BY_ID[p.id];
                  if (!u) return null;
                  return (
                    <li key={p.id} style={{ "--tier": TIER_INFO[u.tier].color } as CSSProperties}>
                      <Icon name={u.icon} color={u.color} size={30} />
                      <div><b>{u.name}{p.stacks > 1 ? ` ×${p.stacks}` : ""}</b><span>{u.desc}</span></div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="rift-empty">Chưa có nâng cấp nào — vượt wave đầu tiên để nhận.</p>
            )}
          </div>
        </div>
        <div className="rift-row rift-center">
          <Btn onClick={() => game.close()} hotkey="Tab">Quay lại trận</Btn>
        </div>
      </div>
    </div>
  );
}
