"use client";

import dynamic from "next/dynamic";
import "@/features/eternal-rift/ui/rift.css";

// Game chỉ chạy ở trình duyệt (canvas, Web Audio, localStorage) nên bỏ qua SSR.
const GameRoot = dynamic(() => import("@/features/eternal-rift/ui/GameRoot"), {
  ssr: false,
  loading: () => (
    <div className="rift-loading">
      <div className="rift-loading-orb" />
      <p>Đang mở cổng Rift…</p>
    </div>
  ),
});

export function PlayClient({ fontFamily }: { fontFamily: string }) {
  return <GameRoot fontFamily={fontFamily} />;
}
