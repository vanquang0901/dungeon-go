import type { Metadata, Viewport } from "next";
import { Baloo_2 } from "next/font/google";
import { ROUTES } from "@/config/routes";
import { PlayClient } from "./play-client";

// Font bo tròn kiểu storybook, có đủ dấu tiếng Việt.
const baloo = Baloo_2({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-rift",
});

export const metadata: Metadata = {
  title: "Chơi ngay",
  description:
    "Vượt 15 wave trong Khu Rừng Phép Thuật, chọn nâng cấp sau mỗi wave và săn trang bị.",
  alternates: { canonical: ROUTES.play },
};

export const viewport: Viewport = {
  themeColor: "#1d2b3a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function PlayPage() {
  return (
    <div className={`${baloo.variable} rift-root`}>
      <PlayClient fontFamily={baloo.style.fontFamily} />
    </div>
  );
}
