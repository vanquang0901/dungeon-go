"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ROUTES } from "@/config/routes";
import { currentCloud } from "../cloud/runtime";
import type { BootResult, CloudStatus, CloudSync, SaveSummary } from "../cloud/sync";
import { Btn } from "./parts";

const GUEST: CloudStatus = { mode: "guest", state: "idle", email: null, detail: null, lastSyncAt: null };
const noop = () => () => {};
const LOGIN_HREF = `${ROUTES.login}?next=${encodeURIComponent(ROUTES.play)}`;

/** Trạng thái đồng bộ của phiên chơi hiện tại. */
export function useCloudStatus(): CloudStatus {
  const sync = currentCloud();
  return useSyncExternalStore(sync ? sync.subscribe : noop, () => (sync ? sync.status : GUEST), () => GUEST);
}

function when(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
}

function SaveCard({ title, note, s }: { title: string; note: string | null; s: SaveSummary }) {
  return (
    <div className="rift-cloud-card">
      <h3>{title}</h3>
      <p className="rift-cloud-name">{s.name} · Cấp {s.level}</p>
      <ul>
        <li><b>{s.gold.toLocaleString("vi-VN")}</b> vàng</li>
        <li><b>{s.runs}</b> chuyến vào Rift, <b>{s.wins}</b> lần khép Rift</li>
        <li>Wave cao nhất <b>{s.bestWave}</b></li>
        <li><b>{s.minis}</b>/12 mini game đã chơi</li>
      </ul>
      {note ? <p className="hv-fine">{note}</p> : null}
    </div>
  );
}

/** Trước khi vào game: máy này và tài khoản đang giữ hai tiến trình khác nhau. */
export function CloudConflictScreen({
  sync, conflict, onDone,
}: {
  sync: CloudSync;
  conflict: Extract<BootResult, { kind: "conflict" }>;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const email = sync.status.email;
  const choose = (choice: "local" | "cloud") => {
    setBusy(true);
    setError(null);
    sync.resolve(choice).then(onDone, (e: unknown) => {
      setBusy(false);
      setError(e instanceof Error && e.message ? e.message : "Chưa ghi được lên tài khoản, hãy thử lại.");
    });
  };
  const savedAt = when(conflict.cloud.updatedAt);
  return (
    <div className="rift-loading rift-cloud-gate">
      <div className="rift-panel rift-cloud-panel">
        <h2>Chọn tiến trình để chơi tiếp</h2>
        <p>
          {conflict.reason === "guest"
            ? `Máy này có tiến trình chơi lúc chưa đăng nhập, còn tài khoản ${email ?? "của bạn"} đã có tiến trình riêng.`
            : "Tiến trình trên máy này và trên tài khoản đã đi theo hai hướng khác nhau (bạn đã chơi trên thiết bị khác)."}
          {" "}Mỗi tài khoản chỉ giữ một tiến trình.
        </p>
        <div className="rift-cloud-cards">
          <SaveCard title="Trên máy này" note="Chưa được lưu lên tài khoản" s={conflict.local} />
          <SaveCard title="Trên tài khoản" note={savedAt ? `Lưu lúc ${savedAt}` : null} s={conflict.cloud} />
        </div>
        {error ? <p className="rift-cloud-error" role="alert">{error}</p> : null}
        <div className="rift-row rift-center">
          <Btn kind="plain" disabled={busy} onClick={() => choose("local")}>Dùng bản trên máy này</Btn>
          <Btn kind="green" disabled={busy} onClick={() => choose("cloud")}>Dùng bản trên tài khoản</Btn>
        </div>
        <p className="hv-fine">
          Bản được chọn sẽ thay cho bản kia. Nếu chọn bản tài khoản, bản trên máy vẫn được giữ lại một bản dự phòng trong trình duyệt này.
        </p>
      </div>
    </div>
  );
}

/** Giữa lúc chơi: thiết bị khác vừa lưu đè lên tài khoản. */
export function CloudLiveConflict({ sync }: { sync: CloudSync }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fail = () => {
    setBusy(false);
    setError("Chưa kết nối được máy chủ, hãy thử lại.");
  };
  return (
    <div className="rift-modal rift-cloud-live">
      <div className="rift-panel rift-cloud-panel">
        <h2>Tài khoản vừa được lưu từ thiết bị khác</h2>
        <p>
          Tiến trình trên tài khoản đã thay đổi kể từ lúc bạn mở game ở đây, nên game tạm ngừng lưu lên tài khoản để không ghi đè nhầm.
          Tiến trình hiện tại vẫn an toàn trên máy này.
        </p>
        {error ? <p className="rift-cloud-error" role="alert">{error}</p> : null}
        <div className="rift-row rift-center">
          <Btn
            kind="plain" disabled={busy}
            onClick={() => { setBusy(true); setError(null); sync.resolveLive("local").then(() => setBusy(false), fail); }}
          >
            Giữ bản đang chơi
          </Btn>
          <Btn
            kind="green" disabled={busy}
            onClick={() => { setBusy(true); setError(null); sync.resolveLive("cloud").then(() => window.location.reload(), fail); }}
          >
            Tải bản trên tài khoản
          </Btn>
        </div>
        <p className="hv-fine">“Giữ bản đang chơi” sẽ ghi đè lên tài khoản. “Tải bản trên tài khoản” sẽ tải lại trang.</p>
      </div>
    </div>
  );
}

function statusText(st: CloudStatus) {
  if (st.mode === "guest") return "Đang lưu trên máy này";
  if (st.mode === "unavailable") return "Chỉ lưu được trên máy";
  if (st.state === "saving") return "Đang lưu…";
  if (st.state === "error") return "Mất kết nối, sẽ thử lại";
  if (st.state === "conflict") return "Tạm ngừng lưu";
  return "Đã lưu lên tài khoản";
}

/** Nhãn nhỏ ở sảnh cho biết tiến trình đang được lưu ở đâu. */
export function CloudChip() {
  const st = useCloudStatus();
  const tone = st.mode === "cloud" ? (st.state === "idle" || st.state === "saving" ? "ok" : "warn") : st.mode === "unavailable" ? "warn" : "guest";
  const title = st.detail ?? (st.mode === "cloud" ? `Tài khoản ${st.email ?? ""}`.trim() : "Đăng nhập để tiến trình đi theo tài khoản của bạn");
  return (
    <div className={`rift-cloud-chip is-${tone}`} title={title}>
      <span className="rift-cloud-dot" />
      {statusText(st)}
      {st.mode === "guest" ? <Link href={LOGIN_HREF} prefetch={false}>Đăng nhập</Link> : null}
    </div>
  );
}

/** Dòng trạng thái dưới nút bắt đầu ở màn hình tiêu đề. */
export function CloudTitleLine() {
  const st = useCloudStatus();
  if (st.mode === "cloud") {
    return <div className="rift-title-save">Tiến trình được lưu vào tài khoản {st.email ?? "của bạn"}</div>;
  }
  if (st.mode === "unavailable") {
    return (
      <div className="rift-title-save is-warn">
        Chưa lưu được lên tài khoản{st.email ? ` ${st.email}` : ""}: {st.detail ?? "máy chủ không phản hồi."} Tiến trình tạm lưu trên máy này.
      </div>
    );
  }
  return (
    <div className="rift-title-save">
      Tiến trình đang lưu trên máy này · <Link href={LOGIN_HREF} prefetch={false}>Đăng nhập để lưu vào tài khoản</Link>
    </div>
  );
}
