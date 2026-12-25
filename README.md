# Eternal Rift (dungeon-go)

Action RPG / Roguelite vượt dungeon 15 wave. Thiết kế game nằm ở [ETERNAL_RIFT_GDD/ETERNAL_RIFT_GDD_Master.md](ETERNAL_RIFT_GDD/ETERNAL_RIFT_GDD_Master.md).

Next.js 16.5 (App Router, `src/`), pnpm, Supabase, deploy trên Vercel. Game chơi được tại **`/play`**; phần còn lại là bộ khung đăng nhập, phân quyền trang, API mẫu và SEO.

## Chơi game

```bash
pnpm install
pnpm dev
```

Mở `http://localhost:3000/play`. Trang này không cần Supabase: game chạy hoàn toàn ở trình duyệt và lưu tiến trình bằng `localStorage` (khoá `eternal-rift-save-v1`).

| Phím | Tác dụng |
| --- | --- |
| `W A S D` | Di chuyển |
| Chuột trái (giữ) | Đánh thường về phía con trỏ |
| Chuột phải · `Q` · `E` | Ba kỹ năng của vũ khí |
| `R` | Tuyệt kỹ khi thanh nộ đầy |
| `Space` | Lướt, bất tử trong lúc lướt |
| `1` | Uống bình máu |
| `F` | Tương tác ở Trại (cổng Rift, giá vũ khí, rương, lều) |
| `I` · `C` · `Tab` | Túi đồ · Nhân vật · Hành trình wave và build |
| `Esc` · `M` | Tạm dừng · Tắt tiếng |

Một run gồm 15 wave ở Khu Rừng Phép Thuật, boss ở wave 5, 10 và 15. Sau mỗi wave chọn 1 trong 3 nâng cấp (chỉ có tác dụng trong run). Trang bị, vàng, Mảnh Rift, kinh nghiệm và thuần thục vũ khí giữ lại kể cả khi gục ngã. Thắng một độ khó sẽ mở độ khó kế tiếp.

Toàn bộ hình ảnh vẽ bằng code trên Canvas 2D và âm thanh tổng hợp bằng WebAudio, nên repo không có file ảnh hay nhạc nào.

Công cụ kiểm thử (chỉ dùng khi phát triển):

- `/play?gallery=0..8`: xem từng nhóm asset (nhân vật 8 hướng, trang bị, quái, boss, vật trang trí).
- `/play?bot=1&speed=4&skill=0.6`: bot tự chơi, tự chọn nâng cấp.
- Trong console: `__rift.debug()` trả trạng thái hiện tại, `__rift.simulate(giây)` chạy mô phỏng bước cố định không cần `requestAnimationFrame`, `__rift.debugJump(wave)` vào thẳng một wave.

## Chạy local

Cần Node 24 và pnpm 12.

```bash
pnpm install
# Mở .env.local rồi điền URL và publishable key của Supabase (mẫu ở .env.example)
pnpm dev
```

Khi chưa điền key, mọi trang trừ `/play` đều báo lỗi thiếu `NEXT_PUBLIC_SUPABASE_URL`, vì `proxy.ts` cần Supabase để đọc session. `/play` nằm trong `SESSIONLESS_PAGES` nên `proxy.ts` cho qua mà không gọi Supabase.

App chưa có trang đăng ký. Tạo user trong Supabase Dashboard > Authentication > Users.

| Lệnh | Tác dụng |
| --- | --- |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` | Kiểm tra trước khi push |
| `pnpm db:start` / `pnpm db:stop` | Bật/tắt Supabase local (cần Docker) |
| `pnpm supabase migration new <tên>` | Tạo migration trong `supabase/migrations` |
| `pnpm db:types` | Sinh lại `database.types.ts` từ database local |

Test viết bằng Vitest, đặt cạnh file nguồn với tên `*.test.ts`.

## Cấu trúc

```
src/
  proxy.ts              Refresh session, chuyển hướng public/private
  config/routes.ts      Danh sách trang public và nhánh private
  config/site.ts        Tên, mô tả, domain dùng cho SEO
  app/(public)/         Trang chủ, /login
  app/(private)/        Trang cần đăng nhập
  app/apis/             API, prefix /apis
  lib/api/              publicRoute, privateRoute, ok, ApiError
  lib/auth/             requireUser, signIn, signOut
  lib/supabase/         Supabase client cho browser, server, proxy
supabase/               Cấu hình Supabase local, migration đặt trong supabase/migrations
```

Mã game nằm trong `src/features/eternal-rift/`:

```
core/      Toán, RNG có seed, input, save/load
data/      Bảng dữ liệu: trang bị, vũ khí, quái, wave, Run Upgrade (cân bằng chỉnh ở đây)
game/      Mô phỏng: World (combat), Player, quái, boss, vật phẩm, chỉ số, run, bot tự chơi
render/    Vẽ: nhân vật chibi 8 hướng nhiều lớp trang bị, quái, môi trường, hiệu ứng, HUD, icon
audio/     Hiệu ứng âm thanh và nhạc nền tổng hợp
ui/        Menu React (túi đồ, vũ khí, nhân vật, nâng cấp, kết quả) và rift.css
```

`game/` và `data/` không đụng tới DOM nên test được bằng Vitest (`game/domain.test.ts`).

### Thêm trang

- **Private**: đặt trong `app/(private)/` và gọi `await requireUser()` trong component bọc bởi `<Suspense>`. Nếu là nhánh mới (ví dụ `/inventory`), thêm vào `PRIVATE_PREFIXES` để robots.txt chặn crawler.
- **Public**: đặt trong `app/(public)/` và thêm đường dẫn vào `PUBLIC_PAGES`. Trang sẽ tự có trong sitemap.xml. Nếu quên bước này, trang bị coi là private.
- **Server Action** private phải tự gọi `requireUser()`, vì `proxy.ts` không chặn POST.

### Thêm API

```ts
// src/app/apis/runs/[id]/route.ts  ->  GET /apis/runs/:id
import { privateRoute } from "@/lib/api/handler";
import { ApiError, ok } from "@/lib/api/response";

export const GET = privateRoute<RouteContext<"/apis/runs/[id]">>(
  async (_request, { params, supabase }) => {
    const { id } = await params;
    const { data, error } = await supabase
      .from("runs").select().eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError(404, "not_found", "Không tìm thấy lượt chơi.");
    return ok(data);
  },
);
```

Thành công trả `{ data }`, lỗi trả `{ error: { code, message } }`. API có sẵn: `GET /apis/health` (public) và `GET /apis/me` (private).

Publishable key là key công khai, nên mọi bảng phải bật Row Level Security.

## Agent skills

85 skill cho làm game và Supabase nằm trong `.agents/skills`, còn `.claude/skills` là symlink trỏ sang đó. Hai thư mục này không commit. `skills-lock.json` ghi lại nguồn và phiên bản từng skill, nên trên máy khác chỉ cần chạy:

```bash
npx skills install
```

## Deploy lên Vercel

1. Push repo lên GitHub rồi import vào Vercel.
2. Thêm Environment Variables:

   | Biến | Giá trị |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | URL của project Supabase |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key |
   | `SITE_URL` | Domain chính thức. Bỏ trống thì dùng domain production của Vercel |
   | `ENABLE_EXPERIMENTAL_COREPACK` | `1`, để Vercel dùng đúng pnpm 12 trong `packageManager` |

3. Deploy, rồi mở `/apis/health` để kiểm tra kết nối Supabase.

Biến `NEXT_PUBLIC_*` được gắn vào lúc build, nên đổi giá trị thì phải redeploy.
