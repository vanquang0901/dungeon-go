"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type CloudSession, openCloudSession } from "../cloud/runtime";
import { Game } from "../game/game";
import { CloudChip, CloudConflictScreen, CloudLiveConflict, useCloudStatus } from "./CloudUi";
import { CharacterScreen, InventoryScreen, LoadoutScreen } from "./HubScreens";
import { boardPending } from "../meta/quests";
import { BoardScreen, ExpeditionScreen, JournalScreen, RanchScreen } from "./HavenScreens";
import { MiniCorner, MiniScreen } from "./MiniScreens";
import { Icon, useUi } from "./parts";
import { BoonScreen, HelpScreen, PauseScreen, ResultScreen, TabScreen, TitleScreen, UpgradeScreen } from "./RunScreens";

declare global {
  interface Window {
    /** Hook kiểm thử: điều khiển và đọc trạng thái game từ console. */
    __rift?: Game;
  }
}

/** Trang soi asset khi phát triển: /play?gallery=0..8 */
function GalleryView({ fontFamily, page }: { fontFamily: string; page: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let raf = 0;
    let alive = true;
    void import("../render/gallery").then(({ drawGallery }) => {
      const frame = (t: number) => {
        if (!alive) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawGallery(ctx, w, h, t / 1000, fontFamily, page);
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [fontFamily, page]);
  return <canvas ref={ref} className="rift-canvas" />;
}

function Overlay({ game, cloud }: { game: Game; cloud: CloudSession }) {
  const ui = useUi(game);
  const sync = useCloudStatus();
  const s = ui.screen;
  const pending = ui.scene === "hub" && s === "none" ? boardPending(game.save) : 0;
  return (
    <div className="rift-ui">
      {s === "title" ? <TitleScreen game={game} /> : null}
      {s === "help" ? <HelpScreen game={game} /> : null}
      {s === "pause" ? <PauseScreen game={game} ui={ui} /> : null}
      {s === "upgrade" ? <UpgradeScreen game={game} ui={ui} /> : null}
      {s === "boon" ? <BoonScreen game={game} ui={ui} /> : null}
      {s === "result" ? <ResultScreen game={game} ui={ui} /> : null}
      {s === "tab" ? <TabScreen game={game} /> : null}
      {s === "inventory" ? <InventoryScreen game={game} ui={ui} /> : null}
      {s === "loadout" ? <LoadoutScreen game={game} ui={ui} /> : null}
      {s === "character" ? <CharacterScreen game={game} ui={ui} /> : null}
      {s === "mini" ? <MiniScreen game={game} ui={ui} /> : null}
      {s === "board" ? <BoardScreen game={game} /> : null}
      {s === "ranch" ? <RanchScreen game={game} /> : null}
      {s === "expedition" ? <ExpeditionScreen game={game} /> : null}
      {s === "journal" ? <JournalScreen game={game} ui={ui} /> : null}
      {s === "none" && ui.scene === "mini" ? <MiniCorner game={game} ui={ui} /> : null}
      {s === "none" && ui.scene === "hub" ? <CloudChip /> : null}
      {s === "none" && ui.scene !== "mini" ? (
        <div className="rift-corner">
          {ui.scene === "hub" ? (
            <>
              <button type="button" onClick={() => game.open("board")} title="Bảng Phiêu Lưu (B)">
                Nhiệm vụ{pending ? <em className="hv-dot">{pending}</em> : null}
              </button>
              <button type="button" onClick={() => game.openJournal("mats")} title="Sổ Tay Rift Haven (N)">Sổ tay</button>
              <button type="button" onClick={() => game.open("inventory")} title="Túi đồ (I)">Túi đồ</button>
              <button type="button" onClick={() => game.open("character")} title="Nhân vật (C)">Nhân vật</button>
            </>
          ) : (
            <button type="button" onClick={() => game.open("tab")} title="Bản đồ wave (Tab)">Wave</button>
          )}
          <button type="button" className="is-icon" onClick={() => game.open("help")} title="Hướng dẫn"><Icon name="help" color="#f2c14e" size={22} /></button>
          <button type="button" className="is-icon" onClick={() => game.toggleMute()} title="Âm thanh (M)"><Icon name={ui.muted ? "mute" : "sound"} color="#f2c14e" size={22} /></button>
          <button type="button" className="is-icon" onClick={() => game.open("pause")} title="Tạm dừng (Esc)"><Icon name="menu" color="#f2c14e" size={22} /></button>
        </div>
      ) : null}
      {ui.notice && (s !== "none" || ui.scene === "mini") && s !== "title" ? <div className="rift-notice" key={ui.notice.id}>{ui.notice.text}</div> : null}
      {/* Chỉ chen vào khi đang ở sảnh hoặc trong bảng, không cắt ngang một trận đang đánh. */}
      {sync.state === "conflict" && (ui.scene === "hub" || s !== "none") ? <CloudLiveConflict sync={cloud.sync} /> : null}
    </div>
  );
}

/** Chọn xong bản save (trên máy hay trên tài khoản) rồi mới dựng game. */
function GameView({ fontFamily }: { fontFamily: string }) {
  const [cloud, setCloud] = useState<CloudSession | null>(null);
  const [resolved, setResolved] = useState(false);
  useEffect(() => {
    let alive = true;
    let session: CloudSession | null = null;
    void openCloudSession().then((opened) => {
      if (!alive) {
        opened.dispose();
        return;
      }
      session = opened;
      setCloud(opened);
    });
    return () => {
      alive = false;
      session?.dispose();
    };
  }, []);

  if (!cloud) {
    return (
      <div className="rift-loading">
        <div className="rift-loading-orb" />
        <p>Đang tải tiến trình…</p>
      </div>
    );
  }
  if (cloud.result.kind === "conflict" && !resolved) {
    return <CloudConflictScreen sync={cloud.sync} conflict={cloud.result} onDone={() => setResolved(true)} />;
  }
  return <GameCanvas fontFamily={fontFamily} cloud={cloud} />;
}

function GameCanvas({ fontFamily, cloud }: { fontFamily: string; cloud: CloudSession }) {
  const [game, setGame] = useState<Game | null>(null);
  const attach = useCallback(
    (el: HTMLCanvasElement | null) => {
      if (!el) return;
      const g = new Game(el, fontFamily);
      const q = new URLSearchParams(window.location.search);
      if (q.get("bot")) {
        g.botOn = true;
        g.speed = Math.max(1, Math.min(8, Number(q.get("speed")) || 1));
        g.bot.opts.skill = Math.max(0, Math.min(1, Number(q.get("skill") ?? 0.7)));
      }
      window.__rift = g;
      // Canvas chỉ dùng được font khi trình duyệt đã tải xong.
      void document.fonts?.load(`800 16px ${fontFamily}`);
      void document.fonts?.load(`700 16px ${fontFamily}`);
      g.start();
      setGame(g);
      return () => {
        g.destroy();
        if (window.__rift === g) delete window.__rift;
        setGame(null);
      };
    },
    [fontFamily],
  );
  return (
    <>
      <canvas ref={attach} className="rift-canvas" />
      {game ? <Overlay game={game} cloud={cloud} /> : null}
    </>
  );
}

export default function GameRoot({ fontFamily }: { fontFamily: string }) {
  const gallery = new URLSearchParams(window.location.search).get("gallery");
  if (gallery !== null) return <GalleryView fontFamily={fontFamily} page={Number(gallery) || 0} />;
  return <GameView fontFamily={fontFamily} />;
}
