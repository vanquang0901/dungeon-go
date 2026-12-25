"use client";

/** Các mảnh giao diện dùng chung cho mọi màn hình (storybook, viền nâu, bo tròn). */

import { type CSSProperties, type ReactNode, useEffect, useRef, useSyncExternalStore } from "react";
import { dirAngle } from "../core/math";
import { formatStat, type Item, RARITY_INFO, SETS, SLOT_NAME, WEAPON_TYPE_NAME } from "../data/equipment";
import type { Game } from "../game/game";
import { baseOf, itemName, itemPower, itemStats, mainStatValue, secondStatValue } from "../game/items";
import { type Appearance, drawChibi, type Outfit } from "../render/chibi";
import { type AnimName, poseFor } from "../render/chibiAnim";
import { iconUrl, itemArtUrl } from "../render/icons";

export function useUi(game: Game) {
  return useSyncExternalStore(game.subscribe, game.getState, game.getState);
}

export function Btn({
  children, onClick, kind = "gold", disabled, small, title, hotkey,
}: {
  children: ReactNode;
  onClick?: () => void;
  kind?: "gold" | "green" | "red" | "plain" | "violet";
  disabled?: boolean;
  small?: boolean;
  title?: string;
  hotkey?: string;
}) {
  return (
    <button
      type="button"
      className={`rift-btn rift-btn-${kind}${small ? " rift-btn-sm" : ""}`}
      onClick={onClick}
      disabled={disabled}
      title={title}
    >
      {children}
      {hotkey ? <kbd className="rift-key">{hotkey}</kbd> : null}
    </button>
  );
}

export function Key({ children }: { children: ReactNode }) {
  return <kbd className="rift-key">{children}</kbd>;
}

export function Icon({ name, color, size = 40 }: { name: string; color: string; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- icon là dataURL vẽ bằng canvas
  return <img className="rift-icon" src={iconUrl(name, color)} width={size} height={size} alt="" draggable={false} />;
}

export function Stars({ n }: { n: number }) {
  return <span className="rift-stars">{"★".repeat(n)}</span>;
}

export function ItemTile({
  item, size = 60, selected, equipped, onClick, onHover, dim,
}: {
  item: Item;
  size?: number;
  selected?: boolean;
  equipped?: boolean;
  onClick?: () => void;
  onHover?: () => void;
  dim?: boolean;
}) {
  const info = RARITY_INFO[item.rarity];
  const style = {
    width: size,
    height: size,
    "--rar": info.color,
    "--rar-dark": info.dark,
    "--rar-light": info.light,
  } as CSSProperties;
  return (
    <button
      type="button"
      className={`rift-tile${selected ? " is-selected" : ""}${dim ? " is-dim" : ""}`}
      style={style}
      onClick={onClick}
      onMouseEnter={onHover}
      title={itemName(item)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- hình trang bị là dataURL vẽ bằng canvas */}
      <img src={itemArtUrl(item)} alt="" draggable={false} />
      {item.star > 1 ? <span className="rift-tile-star">{"★".repeat(item.star)}</span> : null}
      {item.enh > 0 ? <span className="rift-tile-enh">+{item.enh}</span> : null}
      {equipped ? <span className="rift-tile-eq">E</span> : null}
      {item.isNew ? <span className="rift-tile-new">MỚI</span> : null}
    </button>
  );
}

/** Thẻ chi tiết trang bị, có so sánh với món đang mặc. */
export function ItemDetail({ item, compare, wornSet }: { item: Item; compare?: Item | null; wornSet?: Record<string, number> }) {
  const base = baseOf(item);
  const info = RARITY_INFO[item.rarity];
  const stats = itemStats(item);
  const other = compare && compare.uid !== item.uid ? itemStats(compare) : null;
  const diff = compare && compare.uid !== item.uid ? itemPower(item) - itemPower(compare) : 0;
  const set = base.setId ? SETS[base.setId] : null;
  return (
    <div className="rift-detail" style={{ "--rar": info.color, "--rar-dark": info.dark, "--rar-light": info.light } as CSSProperties}>
      <div className="rift-detail-head">
        <ItemTile item={{ ...item, isNew: false }} size={68} />
        <div>
          <div className="rift-detail-name">{itemName(item)}</div>
          <div className="rift-detail-sub">
            <span className="rift-rar">{info.name}</span> · {SLOT_NAME[base.slot]}
            {base.weaponType ? ` · ${WEAPON_TYPE_NAME[base.weaponType]}` : ""}
            {base.twoHanded ? " · Hai tay" : ""}
          </div>
          <div className="rift-detail-sub">
            <Stars n={item.star} /> · Cấp đồ {item.ilvl} · Cường hoá +{item.enh}/{info.maxEnh}
          </div>
        </div>
      </div>
      <div className="rift-detail-power">
        Sức mạnh <b>{itemPower(item)}</b>
        {diff !== 0 ? <span className={diff > 0 ? "is-up" : "is-down"}>{diff > 0 ? `▲ ${diff}` : `▼ ${-diff}`}</span> : null}
      </div>
      <ul className="rift-detail-stats">
        <li className="is-main">{formatStat(base.main.stat, mainStatValue(item))}</li>
        {base.second ? <li className="is-main">{formatStat(base.second.stat, secondStatValue(item))}</li> : null}
        {item.affixes.map((a) => (
          <li key={a.stat} className="is-affix">{formatStat(a.stat, a.value)}</li>
        ))}
      </ul>
      {other ? (
        <div className="rift-detail-cmp">
          {(Object.keys({ ...stats, ...other }) as (keyof typeof stats)[]).map((k) => {
            const d = (stats[k] ?? 0) - (other[k] ?? 0);
            if (Math.abs(d) < 0.05) return null;
            return (
              <span key={k} className={d > 0 ? "is-up" : "is-down"}>
                {d > 0 ? "▲" : "▼"} {formatStat(k, Math.abs(d)).slice(1)}
              </span>
            );
          })}
        </div>
      ) : null}
      {set ? (
        <div className="rift-detail-set">
          <b>Bộ: {set.name}</b> ({wornSet?.[set.id] ?? 0} món đang mặc)
          {set.bonuses.map((b) => (
            <div key={b.pieces} className={(wornSet?.[set.id] ?? 0) >= b.pieces ? "is-on" : ""}>{b.text}</div>
          ))}
        </div>
      ) : null}
      <p className="rift-detail-flavor">“{base.flavor}”</p>
    </div>
  );
}

/** Canvas nhỏ vẽ nhân vật chibi đang chuyển động, dùng trong menu. */
export function ChibiPreview({
  look, outfit, dir = 2, anim = "idle", size = 220, scale = 2.2,
}: {
  look: Appearance;
  outfit: Outfit;
  dir?: number;
  anim?: AnimName;
  size?: number;
  scale?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const h = Math.round(size * HEADROOM);
    const foot = h - size * 0.17;
    c.width = size * dpr;
    c.height = h * dpr;
    let raf = 0;
    const t0 = performance.now();
    const draw = (ts: number) => {
      raf = requestAnimationFrame(draw);
      const t = (ts - t0) / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, h);
      // bệ đứng
      ctx.beginPath();
      ctx.ellipse(size / 2, foot, size * 0.34, size * 0.1, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(143,207,160,0.9)";
      ctx.fill();
      ctx.strokeStyle = "#4a2b29";
      ctx.lineWidth = 3;
      ctx.stroke();
      const dur = anim === "idle" ? 1 : anim === "run" ? 0.62 : 1.1;
      const u = (t % dur) / dur;
      const kind = outfit.weapon?.kind ?? null;
      drawChibi(ctx, {
        x: size / 2, y: foot, scale, angle: dirAngle(dir), look, outfit, time: t,
        pose: poseFor(anim, u, t, kind, !!outfit.offhand),
      });
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [look, outfit, dir, anim, size, scale]);
  return <canvas ref={ref} className="rift-chibi" style={{ width: size, height: Math.round(size * HEADROOM) }} />;
}

/** Khung xem trước cao hơn bề ngang để mũ cao và vũ khí dài không bị cắt. */
const HEADROOM = 1.16;

export function Meter({ value, max = 5, color }: { value: number; max?: number; color: string }) {
  return (
    <span className="rift-meter">
      {Array.from({ length: max }, (_, i) => (
        <i key={i} style={{ background: i < value ? color : undefined }} />
      ))}
    </span>
  );
}
