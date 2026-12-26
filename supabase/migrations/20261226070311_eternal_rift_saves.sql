-- Save của game Eternal Rift: mỗi tài khoản một dòng, toàn bộ tiến trình nằm trong cột `data`.
-- Client (trình duyệt) đọc và ghi trực tiếp qua Data API, nên bảng phải có đủ grant lẫn RLS.

create table public.eternal_rift_saves (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- Nguyên khối SaveData của game (src/features/eternal-rift/core/save.ts).
  data jsonb not null,
  -- Tăng 1 sau mỗi lần ghi. Client gửi kèm revision nó đang giữ, nhờ vậy một thiết bị
  -- đang cầm dữ liệu cũ không ghi đè lên tiến trình mới hơn từ thiết bị khác.
  revision bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint eternal_rift_saves_data_is_object check (jsonb_typeof(data) = 'object'),
  -- Save thật chỉ vài chục KB; chặn trên để một client lỗi không nhét dữ liệu vô hạn.
  constraint eternal_rift_saves_data_size check (octet_length(data::text) <= 524288)
);

comment on table public.eternal_rift_saves is 'Tiến trình game Eternal Rift, mỗi tài khoản một dòng.';

-- revision và mốc thời gian do máy chủ quyết định, client không tự đặt được.
create function public.eternal_rift_saves_stamp()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.revision := 1;
    new.created_at := now();
  else
    new.user_id := old.user_id;
    new.revision := old.revision + 1;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Hàm chỉ để trigger gọi, không phải API.
revoke execute on function public.eternal_rift_saves_stamp() from public, anon, authenticated;

create trigger eternal_rift_saves_stamp
before insert or update on public.eternal_rift_saves
for each row execute function public.eternal_rift_saves_stamp();

-- Grant quyết định role nào chạm được vào bảng; RLS quyết định chạm được dòng nào.
grant select, insert, update, delete on table public.eternal_rift_saves to authenticated;
grant select, insert, update, delete on table public.eternal_rift_saves to service_role;

alter table public.eternal_rift_saves enable row level security;

create policy "Players read their own save"
on public.eternal_rift_saves for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Players create their own save"
on public.eternal_rift_saves for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Players update their own save"
on public.eternal_rift_saves for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Players delete their own save"
on public.eternal_rift_saves for delete
to authenticated
using ((select auth.uid()) = user_id);
