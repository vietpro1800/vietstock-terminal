-- =====================================================================
-- ThảoChi Stock — Cấu trúc dữ liệu đăng nhập & phân quyền
-- Chạy toàn bộ file này trong Supabase → SQL Editor → New query → Run.
-- File có thể chạy lại nhiều lần mà không mất dữ liệu.
-- =====================================================================

-- 1. Bảng hồ sơ người dùng --------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  role        text not null default 'user'    check (role   in ('admin', 'user')),
  status      text not null default 'pending' check (status in ('pending', 'active', 'locked')),
  created_at  timestamptz not null default now()
);

comment on table public.profiles is 'Hồ sơ người dùng ThảoChi Stock: quyền (role) và trạng thái duyệt (status).';

-- 2. Hàm kiểm tra admin ----------------------------------------------
-- security definer: chạy với quyền chủ sở hữu nên đọc được profiles mà không
-- bị RLS gọi đệ quy. Chỉ admin còn "active" mới được tính là admin.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
      and status = 'active'
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant  execute on function public.is_admin() to authenticated;

-- 3. Tự tạo hồ sơ khi có người đăng ký mới ----------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Đồng bộ email khi người dùng đổi email.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end;
$$;

revoke execute on function public.handle_user_email_change() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- Tạo hồ sơ cho các tài khoản đã đăng ký trước khi chạy file này.
insert into public.profiles (id, email)
select id, coalesce(email, '') from auth.users
on conflict (id) do nothing;

-- 4. Chặn sửa sai qua API --------------------------------------------
-- Không cho đổi id/email/created_at qua API, và không cho admin tự đổi
-- quyền/trạng thái của chính mình (tránh tự khóa mất quyền quản trị).
-- Khi chạy trong SQL Editor, auth.uid() rỗng nên vẫn sửa được bình thường.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new; -- SQL Editor / hệ thống
  end if;
  if new.id <> old.id or new.email <> old.email or new.created_at <> old.created_at then
    raise exception 'Không được sửa id, email hoặc ngày tạo.';
  end if;
  if old.id = (select auth.uid())
     and (new.role <> old.role or new.status <> old.status) then
    raise exception 'Không thể tự đổi quyền hoặc trạng thái của chính mình.';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_update on public.profiles;
create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- 5. Row Level Security ----------------------------------------------
alter table public.profiles enable row level security;

-- Quyền cấp bảng: khách (anon) không được gì; người đã đăng nhập chỉ được
-- đọc, và chỉ được sửa 2 cột role/status (RLS bên dưới giới hạn tiếp: chỉ admin).
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (role, status) on public.profiles to authenticated;

drop policy if exists "Đọc hồ sơ của mình hoặc admin đọc tất cả" on public.profiles;
create policy "Đọc hồ sơ của mình hoặc admin đọc tất cả"
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "Chỉ admin được sửa hồ sơ" on public.profiles;
create policy "Chỉ admin được sửa hồ sơ"
  on public.profiles
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Không có policy INSERT/DELETE: hồ sơ chỉ được tạo bởi trigger ở trên và
-- tự xóa khi xóa người dùng trong Authentication → Users.

-- 6. Tên hiển thị trong phần thảo luận --------------------------------
-- Để trống thì dùng phần trước @ của email. Admin đặt bằng SQL:
--   update public.profiles set display_name = 'Tên' where email = '...';
alter table public.profiles add column if not exists display_name text
  check (display_name is null or char_length(display_name) between 1 and 40);

-- Tài khoản đang hoạt động (dùng trong RLS của các bảng khác).
create or replace function public.is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and status = 'active'
  );
$$;

revoke execute on function public.is_active() from public, anon;
grant  execute on function public.is_active() to authenticated;

-- 6b. Quyền từng mục chức năng ------------------------------------------
-- profiles.pages = các mục (id trang trong PAGES của js/auth.js) tài khoản được mở; admin luôn mở được mọi mục.
-- Tài khoản mới nhận danh sách mặc định trong page_defaults (admin chọn ở trang Quản trị).
-- Thêm trang mới vào PAGES: tài khoản thường chỉ thấy khi admin tích cấp ở trang Quản trị.
alter table public.profiles add column if not exists pages text[];

-- Lần đầu thêm cột: tài khoản đang có giữ nguyên quyền cũ (mọi mục).
update public.profiles
set pages = array['overview','dashboard','priceboard','heatmap','powerrank','rrg',
                  'quant','paper','reader','macro','forex','crypto','us','temple']
where pages is null;

alter table public.profiles alter column pages set not null;
alter table public.profiles drop constraint if exists profiles_pages_check;
alter table public.profiles add constraint profiles_pages_check
  check (cardinality(pages) <= 50 and array_to_string(pages, ',') ~ '^([a-z0-9-]{2,30}(,|$))*$');

-- Quyền mặc định cho tài khoản mới (một dòng duy nhất).
create table if not exists public.page_defaults (
  id     boolean primary key default true check (id),
  pages  text[] not null default '{}'
         check (cardinality(pages) <= 50 and array_to_string(pages, ',') ~ '^([a-z0-9-]{2,30}(,|$))*$')
);

comment on table public.page_defaults is 'Các mục chức năng tài khoản mới được mở (admin chọn ở trang Quản trị).';

insert into public.page_defaults (id, pages)
values (true, array['overview','dashboard','priceboard','heatmap','powerrank','rrg',
                    'quant','paper','reader','macro','forex','crypto','us','temple'])
on conflict (id) do nothing;

-- 18/12/2026: trang Backtest, Cảnh báo, Hôm nay và Lọc mã gộp vào Quant (tab Xếp hạng chiến lược, Cảnh báo, Hôm nay, Lọc mã).
-- Tài khoản và quyền mặc định đang có 'backtest', 'signals', 'daily' hoặc 'scan' được thêm 'quant' (giữ nguyên mục cũ;
-- js/auth.js cũng coi mục cũ là quyền mở Quant).
update public.profiles
set pages = array_append(pages, 'quant')
where pages && array['backtest','signals','daily','scan'] and not ('quant' = any(pages));

update public.page_defaults
set pages = array_append(pages, 'quant')
where pages && array['backtest','signals','daily','scan'] and not ('quant' = any(pages));

alter table public.page_defaults enable row level security;
revoke all on public.page_defaults from anon, authenticated;
grant select on public.page_defaults to authenticated;
grant update (pages) on public.page_defaults to authenticated;

drop policy if exists "Admin xem quyền mặc định" on public.page_defaults;
create policy "Admin xem quyền mặc định"
  on public.page_defaults
  for select
  to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admin sửa quyền mặc định" on public.page_defaults;
create policy "Admin sửa quyền mặc định"
  on public.page_defaults
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Xem số liệu có sẵn của trang Xếp hạng cơ bản (27/12/2026): bật thì mở trang là có bảng xếp hạng từ bộ file admin đã nạp, tắt thì
-- vẫn mở được trang (mục 'powerrank') nhưng phải tự nạp file. Dùng trong RLS của Storage, mục 12. Lần đầu: bật cho mọi tài khoản.
alter table public.profiles add column if not exists powerrank_data boolean;
update public.profiles set powerrank_data = true where powerrank_data is null;
alter table public.profiles alter column powerrank_data set not null;
alter table public.page_defaults add column if not exists powerrank_data boolean not null default true;
grant update (powerrank_data) on public.page_defaults to authenticated;

-- Hồ sơ mới (trigger handle_new_user) nhận quyền mặc định.
create or replace function public.profile_default_pages()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.pages is null then
    new.pages := coalesce((select d.pages from public.page_defaults d where d.id), '{}');
  end if;
  if new.powerrank_data is null then
    new.powerrank_data := coalesce((select d.powerrank_data from public.page_defaults d where d.id), false);
  end if;
  return new;
end;
$$;

revoke execute on function public.profile_default_pages() from public, anon, authenticated;

drop trigger if exists profiles_default_pages on public.profiles;
create trigger profiles_default_pages
  before insert on public.profiles
  for each row execute function public.profile_default_pages();

-- Admin sửa được cột pages, powerrank_data (RLS "Chỉ admin được sửa hồ sơ" ở mục 5).
grant update (role, status, pages, powerrank_data) on public.profiles to authenticated;

-- Tài khoản đang hoạt động và được mở mục p (admin: mọi mục). Dùng trong RLS các bảng dữ liệu của từng mục.
create or replace function public.has_page(p text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and status = 'active'
      and (role = 'admin' or p = any (pages))
  );
$$;

revoke execute on function public.has_page(text) from public, anon;
grant  execute on function public.has_page(text) to authenticated;

-- 7. Thảo luận theo mã chứng khoán ------------------------------------
create table if not exists public.stock_comments (
  id           bigint generated always as identity primary key,
  symbol       text not null check (symbol ~ '^[A-Z0-9]{2,10}$'),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_name  text not null default '',
  body         text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at   timestamptz not null default now()
);

comment on table public.stock_comments is 'Bình luận của người dùng theo từng mã chứng khoán.';

create index if not exists stock_comments_symbol_created_idx
  on public.stock_comments (symbol, created_at desc);

-- Điền tên tác giả, giờ gửi do máy chủ quyết định, và chống spam (tối đa 5 tin / 30 giây).
create or replace function public.prepare_stock_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent int;
begin
  new.user_id := (select auth.uid());
  new.created_at := now();
  new.body := btrim(new.body);
  select coalesce(nullif(btrim(p.display_name), ''), split_part(p.email, '@', 1))
    into new.author_name
    from public.profiles p where p.id = new.user_id;
  new.author_name := coalesce(new.author_name, '');
  select count(*) into recent from public.stock_comments
    where user_id = new.user_id and created_at > now() - interval '30 seconds';
  if recent >= 5 then
    raise exception 'Bạn gửi quá nhanh, vui lòng đợi một lát.';
  end if;
  return new;
end;
$$;

revoke execute on function public.prepare_stock_comment() from public, anon, authenticated;

drop trigger if exists stock_comments_prepare on public.stock_comments;
create trigger stock_comments_prepare
  before insert on public.stock_comments
  for each row execute function public.prepare_stock_comment();

alter table public.stock_comments enable row level security;

revoke all on public.stock_comments from anon, authenticated;
grant select, delete on public.stock_comments to authenticated;
grant insert (symbol, body) on public.stock_comments to authenticated;

drop policy if exists "Tài khoản hoạt động được đọc bình luận" on public.stock_comments;
create policy "Tài khoản hoạt động được đọc bình luận"
  on public.stock_comments
  for select
  to authenticated
  using ((select public.has_page('dashboard')));

drop policy if exists "Tài khoản hoạt động được viết bình luận" on public.stock_comments;
create policy "Tài khoản hoạt động được viết bình luận"
  on public.stock_comments
  for insert
  to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_page('dashboard')));

drop policy if exists "Xóa bình luận của mình hoặc admin xóa" on public.stock_comments;
create policy "Xóa bình luận của mình hoặc admin xóa"
  on public.stock_comments
  for delete
  to authenticated
  using ((user_id = (select auth.uid()) and (select public.has_page('dashboard'))) or (select public.is_admin()));

-- Không có policy UPDATE: bình luận không sửa được sau khi gửi.

-- Bật realtime cho bảng bình luận (bỏ qua nếu đã bật).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'stock_comments'
     ) then
    alter publication supabase_realtime add table public.stock_comments;
  end if;
end;
$$;

-- 8. Danh mục giả lập (paper trading) --------------------------------
-- Mỗi danh mục chỉ lưu cấu hình (chiến lược, tham số, mã, vốn, ngày bắt đầu) trong cột config;
-- giao dịch và lãi/lỗ được trình duyệt tính lại từ dữ liệu giá (js/paper.js).
create table if not exists public.paper_portfolios (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  config      jsonb not null check (jsonb_typeof(config) = 'object' and pg_column_size(config) <= 8000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.paper_portfolios is 'Danh mục giả lập theo chiến lược của từng người dùng.';

create index if not exists paper_portfolios_user_idx
  on public.paper_portfolios (user_id, created_at);

-- Chủ sở hữu và thời gian do máy chủ quyết định; tối đa 20 danh mục mỗi tài khoản.
create or replace function public.prepare_paper_portfolio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  total int;
begin
  if tg_op = 'INSERT' then
    new.user_id := coalesce((select auth.uid()), new.user_id);
    new.created_at := now();
    select count(*) into total from public.paper_portfolios where user_id = new.user_id;
    if total >= 20 then
      raise exception 'Mỗi tài khoản tối đa 20 danh mục giả lập.';
    end if;
  else
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.name := btrim(new.name);
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.prepare_paper_portfolio() from public, anon, authenticated;

drop trigger if exists paper_portfolios_prepare on public.paper_portfolios;
create trigger paper_portfolios_prepare
  before insert or update on public.paper_portfolios
  for each row execute function public.prepare_paper_portfolio();

alter table public.paper_portfolios enable row level security;

revoke all on public.paper_portfolios from anon, authenticated;
grant select, delete on public.paper_portfolios to authenticated;
grant insert (name, config), update (name, config) on public.paper_portfolios to authenticated;

drop policy if exists "Đọc danh mục giả lập của mình" on public.paper_portfolios;
create policy "Đọc danh mục giả lập của mình"
  on public.paper_portfolios
  for select
  to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('paper')));

drop policy if exists "Tạo danh mục giả lập của mình" on public.paper_portfolios;
create policy "Tạo danh mục giả lập của mình"
  on public.paper_portfolios
  for insert
  to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_page('paper')));

drop policy if exists "Sửa danh mục giả lập của mình" on public.paper_portfolios;
create policy "Sửa danh mục giả lập của mình"
  on public.paper_portfolios
  for update
  to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('paper')))
  with check (user_id = (select auth.uid()) and (select public.has_page('paper')));

drop policy if exists "Xóa danh mục giả lập của mình" on public.paper_portfolios;
create policy "Xóa danh mục giả lập của mình"
  on public.paper_portfolios
  for delete
  to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('paper')));

-- 8b. Giải đấu đầu tư giả lập (tab "Giải đấu" của Danh mục giả lập) -----
-- Mỗi mùa = 1 tháng (giờ VN với 'vn', giờ New York với 'us'). Người chơi tham gia mùa hiện tại rồi tự đặt lệnh;
-- máy chủ chỉ ghi mã, chiều, số lượng và GIỜ ĐẶT LỆNH. Giá khớp do trình duyệt tính lại từ nến ngày công khai
-- (js/contest.js: đặt trước giờ chốt thì khớp giá đóng cửa phiên đó, sau đó thì phiên kế tiếp), nên không ai sửa được giá khớp.
-- Mọi tài khoản có mục 'paper' xem được bảng xếp hạng và lịch sử lệnh của mọi người chơi (công khai trong giải).
create table if not exists public.paper_contest_entries (
  id          bigint generated always as identity primary key,
  market      text not null check (market in ('vn', 'us')),
  season      text not null check (season ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nickname    text not null check (char_length(btrim(nickname)) between 2 and 30 and nickname !~ '[<>]'),
  created_at  timestamptz not null default now(),
  constraint paper_contest_entries_once unique (market, season, user_id)
);

comment on table public.paper_contest_entries is 'Người chơi tham gia từng mùa giải đấu đầu tư giả lập.';

create table if not exists public.paper_contest_orders (
  id           bigint generated always as identity primary key,
  entry_id     bigint not null references public.paper_contest_entries (id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol       text not null check (symbol ~ '^[A-Z0-9.]{1,12}$'),
  side         text not null check (side in ('buy', 'sell')),
  qty          bigint not null check (qty > 0 and qty <= 100000000),
  created_at   timestamptz not null default now(),
  canceled_at  timestamptz
);

comment on table public.paper_contest_orders is 'Lệnh mua/bán của người chơi giải đấu; giá khớp tính lại từ giờ đặt lệnh và nến ngày.';

create index if not exists paper_contest_entries_user_idx on public.paper_contest_entries (user_id);
create index if not exists paper_contest_orders_entry_idx on public.paper_contest_orders (entry_id, created_at);
create index if not exists paper_contest_orders_user_idx on public.paper_contest_orders (user_id);

-- Mùa hiện tại của thị trường (giờ VN / New York).
create or replace function public.contest_season(m text)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(now() at time zone (case when m = 'us' then 'America/New_York' else 'Asia/Ho_Chi_Minh' end), 'YYYY-MM');
$$;

grant execute on function public.contest_season(text) to authenticated;

-- Tham gia: chủ sở hữu, giờ do máy chủ ghi; chỉ được vào mùa đang diễn ra. Sửa: chỉ đổi tên hiển thị.
create or replace function public.prepare_contest_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := coalesce((select auth.uid()), new.user_id);
    new.created_at := now();
    if new.season is distinct from public.contest_season(new.market) then
      raise exception 'Chỉ tham gia được mùa giải đang diễn ra.';
    end if;
  else
    new.user_id := old.user_id;
    new.market := old.market;
    new.season := old.season;
    new.created_at := old.created_at;
  end if;
  new.nickname := btrim(regexp_replace(new.nickname, '\s+', ' ', 'g'));
  return new;
end;
$$;

revoke execute on function public.prepare_contest_entry() from public, anon, authenticated;

drop trigger if exists paper_contest_entries_prepare on public.paper_contest_entries;
create trigger paper_contest_entries_prepare
  before insert or update on public.paper_contest_entries
  for each row execute function public.prepare_contest_entry();

-- Lệnh: chủ sở hữu và giờ đặt do máy chủ ghi; chỉ đặt cho lượt tham gia của mình ở mùa đang diễn ra;
-- tối đa 50 lệnh mỗi ngày, 1.000 lệnh mỗi mùa. Sửa: chỉ để hủy (canceled_at = giờ máy chủ, hủy một lần).
create or replace function public.prepare_contest_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  today_count int;
  total int;
begin
  if tg_op = 'INSERT' then
    new.user_id := coalesce((select auth.uid()), new.user_id);
    new.created_at := now();
    new.canceled_at := null;
    new.symbol := upper(btrim(new.symbol));
    select market, season, user_id into e from public.paper_contest_entries where id = new.entry_id;
    if not found or e.user_id is distinct from new.user_id then
      raise exception 'Bạn chưa tham gia mùa giải này.';
    end if;
    if e.season is distinct from public.contest_season(e.market) then
      raise exception 'Mùa giải đã kết thúc, không đặt thêm lệnh được.';
    end if;
    select count(*) into total from public.paper_contest_orders where entry_id = new.entry_id;
    if total >= 1000 then
      raise exception 'Mỗi mùa tối đa 1.000 lệnh.';
    end if;
    select count(*) into today_count from public.paper_contest_orders
      where entry_id = new.entry_id and created_at > now() - interval '24 hours';
    if today_count >= 50 then
      raise exception 'Tối đa 50 lệnh trong 24 giờ.';
    end if;
  else
    new.id := old.id;
    new.entry_id := old.entry_id;
    new.user_id := old.user_id;
    new.symbol := old.symbol;
    new.side := old.side;
    new.qty := old.qty;
    new.created_at := old.created_at;
    new.canceled_at := coalesce(old.canceled_at, case when new.canceled_at is not null then now() end);
  end if;
  return new;
end;
$$;

revoke execute on function public.prepare_contest_order() from public, anon, authenticated;

drop trigger if exists paper_contest_orders_prepare on public.paper_contest_orders;
create trigger paper_contest_orders_prepare
  before insert or update on public.paper_contest_orders
  for each row execute function public.prepare_contest_order();

alter table public.paper_contest_entries enable row level security;
alter table public.paper_contest_orders enable row level security;

revoke all on public.paper_contest_entries from anon, authenticated;
revoke all on public.paper_contest_orders from anon, authenticated;
grant select, delete on public.paper_contest_entries to authenticated;
grant insert (market, season, nickname), update (nickname) on public.paper_contest_entries to authenticated;
grant select, delete on public.paper_contest_orders to authenticated;
grant insert (entry_id, symbol, side, qty), update (canceled_at) on public.paper_contest_orders to authenticated;

drop policy if exists "Xem người chơi giải đấu" on public.paper_contest_entries;
create policy "Xem người chơi giải đấu"
  on public.paper_contest_entries
  for select
  to authenticated
  using ((select public.has_page('paper')));

drop policy if exists "Tham gia giải đấu" on public.paper_contest_entries;
create policy "Tham gia giải đấu"
  on public.paper_contest_entries
  for insert
  to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_page('paper'))
              and (market = 'vn' or (select public.has_page('us'))));

drop policy if exists "Đổi tên hiển thị giải đấu" on public.paper_contest_entries;
create policy "Đổi tên hiển thị giải đấu"
  on public.paper_contest_entries
  for update
  to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('paper')))
  with check (user_id = (select auth.uid()) and (select public.has_page('paper')));

-- Người chơi không tự rút khỏi mùa (tránh xóa kết quả xấu); admin xóa được.
drop policy if exists "Admin xóa người chơi giải đấu" on public.paper_contest_entries;
create policy "Admin xóa người chơi giải đấu"
  on public.paper_contest_entries
  for delete
  to authenticated
  using ((select public.is_admin()));

drop policy if exists "Xem lệnh giải đấu" on public.paper_contest_orders;
create policy "Xem lệnh giải đấu"
  on public.paper_contest_orders
  for select
  to authenticated
  using ((select public.has_page('paper')));

drop policy if exists "Đặt lệnh giải đấu" on public.paper_contest_orders;
create policy "Đặt lệnh giải đấu"
  on public.paper_contest_orders
  for insert
  to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_page('paper')));

drop policy if exists "Hủy lệnh giải đấu của mình" on public.paper_contest_orders;
create policy "Hủy lệnh giải đấu của mình"
  on public.paper_contest_orders
  for update
  to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('paper')))
  with check (user_id = (select auth.uid()) and (select public.has_page('paper')));

drop policy if exists "Admin xóa lệnh giải đấu" on public.paper_contest_orders;
create policy "Admin xóa lệnh giải đấu"
  on public.paper_contest_orders
  for delete
  to authenticated
  using ((select public.is_admin()));

-- 9. Khấn mã (temple.html) --------------------------------------------
-- Lời khấn và lượt thắp nhang theo mã. kind: pray (có lời) | incense (thắp nhang, lời có thể trống).
create table if not exists public.temple_prayers (
  id           bigint generated always as identity primary key,
  symbol       text not null check (symbol ~ '^[A-Z0-9]{2,10}$'),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_name  text not null default '',
  kind         text not null default 'pray' check (kind in ('pray', 'incense')),
  body         text not null default '' check (char_length(body) <= 120),
  created_at   timestamptz not null default now(),
  -- Tên ràng buộc không được trùng "temple_prayers_body_check" (Postgres tự đặt tên đó cho check của cột body ở trên).
  constraint temple_prayers_body_required check (kind = 'incense' or char_length(btrim(body)) >= 1)
);

comment on table public.temple_prayers is 'Lời khấn và lượt thắp nhang theo mã (trang Khấn mã, chỉ để vui).';

create index if not exists temple_prayers_symbol_created_idx
  on public.temple_prayers (symbol, created_at desc);

-- Tên, giờ gửi do máy chủ quyết định; chống spam (tối đa 6 lượt / 30 giây).
create or replace function public.prepare_temple_prayer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent int;
begin
  new.user_id := (select auth.uid());
  new.created_at := now();
  new.body := btrim(coalesce(new.body, ''));
  select coalesce(nullif(btrim(p.display_name), ''), split_part(p.email, '@', 1))
    into new.author_name
    from public.profiles p where p.id = new.user_id;
  new.author_name := coalesce(new.author_name, '');
  select count(*) into recent from public.temple_prayers
    where user_id = new.user_id and created_at > now() - interval '30 seconds';
  if recent >= 6 then
    raise exception 'Bạn gửi quá nhanh, vui lòng đợi một lát.';
  end if;
  return new;
end;
$$;

revoke execute on function public.prepare_temple_prayer() from public, anon, authenticated;

drop trigger if exists temple_prayers_prepare on public.temple_prayers;
create trigger temple_prayers_prepare
  before insert on public.temple_prayers
  for each row execute function public.prepare_temple_prayer();

alter table public.temple_prayers enable row level security;

revoke all on public.temple_prayers from anon, authenticated;
grant select, delete on public.temple_prayers to authenticated;
grant insert (symbol, kind, body) on public.temple_prayers to authenticated;

drop policy if exists "Tài khoản hoạt động được xem lời khấn" on public.temple_prayers;
create policy "Tài khoản hoạt động được xem lời khấn"
  on public.temple_prayers
  for select
  to authenticated
  using ((select public.has_page('temple')));

drop policy if exists "Tài khoản hoạt động được khấn" on public.temple_prayers;
create policy "Tài khoản hoạt động được khấn"
  on public.temple_prayers
  for insert
  to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_page('temple')));

drop policy if exists "Xóa lời khấn của mình hoặc admin xóa" on public.temple_prayers;
create policy "Xóa lời khấn của mình hoặc admin xóa"
  on public.temple_prayers
  for delete
  to authenticated
  using ((user_id = (select auth.uid()) and (select public.has_page('temple'))) or (select public.is_admin()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'temple_prayers'
     ) then
    alter publication supabase_realtime add table public.temple_prayers;
  end if;
end;
$$;

-- 10. Chiến lược Quant đã lưu (quant.html) ---------------------------
create table if not exists public.quant_strategies (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  config      jsonb not null check (jsonb_typeof(config) = 'object' and pg_column_size(config) <= 8000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.quant_strategies is 'Chiến lược Quant (mẫu hoặc quy tắc tự ghép) mỗi người dùng đã lưu.';

create index if not exists quant_strategies_user_idx
  on public.quant_strategies (user_id, created_at);

-- Chủ sở hữu và thời gian do máy chủ quyết định; tối đa 30 chiến lược mỗi tài khoản.
create or replace function public.prepare_quant_strategy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  total int;
begin
  if tg_op = 'INSERT' then
    new.user_id := coalesce((select auth.uid()), new.user_id);
    new.created_at := now();
    select count(*) into total from public.quant_strategies where user_id = new.user_id;
    if total >= 30 then
      raise exception 'Mỗi tài khoản lưu tối đa 30 chiến lược Quant.';
    end if;
  else
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.name := btrim(new.name);
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.prepare_quant_strategy() from public, anon, authenticated;

drop trigger if exists quant_strategies_prepare on public.quant_strategies;
create trigger quant_strategies_prepare
  before insert or update on public.quant_strategies
  for each row execute function public.prepare_quant_strategy();

alter table public.quant_strategies enable row level security;

revoke all on public.quant_strategies from anon, authenticated;
grant select, delete on public.quant_strategies to authenticated;
grant insert (name, config), update (name, config) on public.quant_strategies to authenticated;

drop policy if exists "Đọc chiến lược Quant của mình" on public.quant_strategies;
create policy "Đọc chiến lược Quant của mình"
  on public.quant_strategies
  for select
  to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('quant')));

drop policy if exists "Tạo chiến lược Quant của mình" on public.quant_strategies;
create policy "Tạo chiến lược Quant của mình"
  on public.quant_strategies
  for insert
  to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_page('quant')));

drop policy if exists "Sửa chiến lược Quant của mình" on public.quant_strategies;
create policy "Sửa chiến lược Quant của mình"
  on public.quant_strategies
  for update
  to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('quant')))
  with check (user_id = (select auth.uid()) and (select public.has_page('quant')));

drop policy if exists "Xóa chiến lược Quant của mình" on public.quant_strategies;
create policy "Xóa chiến lược Quant của mình"
  on public.quant_strategies
  for delete
  to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('quant')));


-- 11. Số liệu kinh tế tháng của Việt Nam (macro.html, trang Việt Nam) --
-- Nguồn: file Excel "Biểu số liệu" kèm báo cáo tình hình kinh tế - xã hội hằng tháng của Tổng cục Thống kê (nso.gov.vn).
-- Ghi qua hàm vn_macro_put (chỉ quản trị viên): hàm vst-macro đọc file rồi ghi bằng access token của quản trị viên
-- đang mở trang Vĩ mô (không dùng khóa bí mật). Tài khoản hoạt động được đọc.
create table if not exists public.vn_macro (
  series      text not null check (series ~ '^[a-z0-9_.]{2,60}$'),
  period      date not null,
  value       double precision not null,
  rev         date not null,
  src         text,
  updated_at  timestamptz not null default now(),
  primary key (series, period)
);

comment on table public.vn_macro is 'Số liệu tháng Việt Nam đọc từ biểu số liệu của Tổng cục Thống kê (series, kỳ = ngày 1 của tháng, rev = kỳ của file nguồn).';

create table if not exists public.vn_macro_files (
  url          text primary key check (url like 'https://www.nso.gov.vn/%'),
  period       date,
  uploaded_at  timestamptz,
  processed_at timestamptz not null default now(),
  ok           boolean not null default false,
  rows         int not null default 0,
  note         text
);

comment on table public.vn_macro_files is 'Các file biểu số liệu tháng của Tổng cục Thống kê đã đọc (để không đọc lại).';

create or replace function public.vn_macro_put(p_file jsonb, p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int := 0;
begin
  if not public.is_admin() then
    raise exception 'Chỉ quản trị viên được nạp số liệu.';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 3000
     or coalesce(p_file->>'url', '') not like 'https://www.nso.gov.vn/%' then
    raise exception 'Dữ liệu không hợp lệ.';
  end if;
  insert into public.vn_macro (series, period, value, rev, src)
  select r->>'s', (r->>'p')::date, (r->>'v')::double precision, (r->>'r')::date, p_file->>'url'
  from jsonb_array_elements(p_rows) r
  where r->>'v' is not null
  on conflict (series, period) do update
    set value = excluded.value, rev = excluded.rev, src = excluded.src, updated_at = now()
    where excluded.rev >= public.vn_macro.rev;
  get diagnostics n = row_count;
  insert into public.vn_macro_files (url, period, uploaded_at, ok, rows, note)
  values (p_file->>'url', (p_file->>'period')::date, (p_file->>'uploaded_at')::timestamptz,
          coalesce((p_file->>'ok')::boolean, false), jsonb_array_length(p_rows), left(p_file->>'note', 500))
  on conflict (url) do update
    set period = excluded.period, uploaded_at = excluded.uploaded_at, ok = excluded.ok,
        rows = excluded.rows, note = excluded.note, processed_at = now();
  return n;
end;
$$;

revoke execute on function public.vn_macro_put(jsonb, jsonb) from public, anon;
grant execute on function public.vn_macro_put(jsonb, jsonb) to authenticated;

alter table public.vn_macro enable row level security;
alter table public.vn_macro_files enable row level security;

revoke all on public.vn_macro from anon, authenticated;
revoke all on public.vn_macro_files from anon, authenticated;
grant select on public.vn_macro to authenticated;
grant select on public.vn_macro_files to anon, authenticated;

drop policy if exists "Tài khoản hoạt động được đọc số liệu vĩ mô" on public.vn_macro;
drop policy if exists "Tài khoản hoạt động được đọc số liệu vĩ mô Việt Nam" on public.vn_macro;
create policy "Tài khoản hoạt động được đọc số liệu vĩ mô Việt Nam"
  on public.vn_macro
  for select
  to authenticated
  using ((select public.has_page('macro')));

-- Danh sách file nguồn là thông tin công khai (địa chỉ file của Tổng cục Thống kê): hàm vst-macro đọc bằng khóa công khai.
drop policy if exists "Ai cũng xem được danh sách file nguồn" on public.vn_macro_files;
create policy "Ai cũng xem được danh sách file nguồn"
  on public.vn_macro_files
  for select
  to anon, authenticated
  using (true);

-- 11b. Kho số liệu Vĩ mô dùng chung, tự lấy theo lịch -------------------
-- macro_store: mỗi dòng là bản mới nhất của một nguồn (lịch kinh tế, FRED, BIS, IMF, World Bank, ECB, Vietcombank, RSS). Trang mở là đọc
-- được ngay, không phải chờ nguồn; pg_cron gọi hàm vst-macro 5 phút/lần, hàm chỉ lấy lại dòng tới hạn (tin 5 phút … IMF, World Bank 1 ngày).
-- Nguồn lỗi hoặc trả rỗng thì giữ bản cũ. Mã của lịch do cơ sở dữ liệu tự sinh, nằm trong Vault, chỉ mở được các hàm ở mục này.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table if not exists public.macro_store (
  key         text primary key check (length(key) between 3 and 600),
  src         text not null check (src in ('ff', 'fred', 'bis', 'imf', 'wb', 'vcb', 'ecb', 'rss', 'vn', 'pink', 'usda')),
  params      jsonb not null default '{}',
  body        text check (length(body) <= 1500000),
  type        text,
  points      int not null default 0,
  fetched_at  timestamptz,                         -- lần gần nhất nguồn trả lời tốt
  changed_at  timestamptz,                         -- lần gần nhất nội dung đổi
  next_at     timestamptz not null default now(),  -- tới giờ này thì lấy lại
  fails       int not null default 0,              -- số lần lỗi liên tiếp
  error       text,
  seed        boolean not null default false,      -- dòng trang luôn cần; dòng khác thôi lấy sau 60 ngày không ai mở
  wanted_at   timestamptz not null default now()
);

-- Bảng tạo trước 26/12/2026 chưa có nguồn giá hàng hóa ('pink' World Bank, 'usda' cước tàu hàng rời) → thay điều kiện cũ.
alter table public.macro_store drop constraint if exists macro_store_src_check;
alter table public.macro_store add constraint macro_store_src_check
  check (src in ('ff', 'fred', 'bis', 'imf', 'wb', 'vcb', 'ecb', 'rss', 'vn', 'pink', 'usda'));

comment on table public.macro_store is 'Bản mới nhất của từng nguồn số liệu Vĩ mô, hàm vst-macro tự cập nhật theo lịch (nguồn công khai).';

alter table public.macro_store enable row level security;
revoke all on public.macro_store from anon, authenticated;
grant select on public.macro_store to authenticated;

drop policy if exists "Tài khoản hoạt động được đọc kho số liệu vĩ mô" on public.macro_store;
create policy "Tài khoản hoạt động được đọc kho số liệu vĩ mô"
  on public.macro_store
  for select
  to authenticated
  using ((select public.has_page('macro')));

-- Khóa của một dòng: nguồn + tham số theo thứ tự chữ cái (giống storeKey trong store.ts và MacroSource.plan trong js/data.js).
create or replace function public.macro_key(p_src text, p_params jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select p_src || '?' || coalesce(string_agg(e.key || '=' || e.value, '&' order by e.key collate "C"), '')
  from jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e
  where e.key <> 'from';
$$;

-- Trang gọi một lần là đủ: p_have = { khóa: changed_at (mili giây) đang có trên máy } → mọi dòng, chỉ kèm nội dung khi khác bản trên máy.
create or replace function public.macro_pull(p_have jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'k', q.key, 'f', q.f, 'c', q.c, 'e', q.error is not null,
      'b', case when (p_have ->> q.key) is distinct from q.c::text then q.body end)), '[]'::jsonb)
  from (
    select s.key, s.body, s.error,
           floor(extract(epoch from s.fetched_at) * 1000)::bigint as f,
           floor(extract(epoch from s.changed_at) * 1000)::bigint as c
    from public.macro_store s
    where s.body is not null
  ) q;
$$;

-- Ghi tên một chuỗi chưa có trong kho để lịch tự lấy từ nay về sau (nội dung luôn do hàm vst-macro lấy từ nguồn, không nhận từ người gọi).
create or replace function public.macro_want(p_src text, p_params jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_page('macro') then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  if p_src not in ('ff', 'fred', 'bis', 'imf', 'wb', 'vcb', 'ecb', 'rss', 'pink', 'usda') or jsonb_typeof(p_params) <> 'object'
     or length(p_params::text) > 800 then
    raise exception 'Dữ liệu không hợp lệ.' using errcode = '22023';
  end if;
  update public.macro_store set wanted_at = now() where key = public.macro_key(p_src, p_params);
  if found or (select count(*) from public.macro_store) >= 300 then
    return;
  end if;
  insert into public.macro_store (key, src, params)
  values (public.macro_key(p_src, p_params), p_src, p_params - 'from')
  on conflict (key) do nothing;
end;
$$;

-- Mã của lịch: 64 ký tự ngẫu nhiên, sinh một lần ngay trong cơ sở dữ liệu.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'macro_job_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'macro_job_token', 'Mã để lịch pg_cron gọi hàm vst-macro (kho Vĩ mô)');
  end if;
end;
$$;

create or replace function public.macro_job_check(p_token text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_token is null or not exists (select 1 from vault.decrypted_secrets where name = 'macro_job_token' and decrypted_secret = p_token) then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
end;
$$;

-- Nhận các dòng tới hạn (giữ chỗ 4 phút để hai lượt chạy không lấy trùng). Mỗi lượt ít nhất 24 dòng: riêng tin đã 10 dòng / 5 phút.
create or replace function public.macro_due(p_token text, p_limit int default 12)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
begin
  perform public.macro_job_check(p_token);
  with d as (
    select key from public.macro_store
    where next_at <= now() and (seed or (wanted_at > now() - interval '60 days' and (body is not null or fails < 30)))
    order by next_at
    limit least(greatest(coalesce(p_limit, 0), 24), 40)
    for update skip locked
  ), u as (
    update public.macro_store s set next_at = now() + interval '4 minutes'
    from d where s.key = d.key
    returning s.key, s.src, s.params, s.points, s.fetched_at, s.fails
  )
  select coalesce(jsonb_agg(to_jsonb(u)), '[]'::jsonb) into r from u;
  return r;
end;
$$;

-- Ghi kết quả một dòng. p_error khác null hoặc nội dung rỗng → giữ nguyên bản cũ, chỉ ghi lỗi và giờ thử lại.
create or replace function public.macro_put(p_token text, p_key text, p_body text, p_type text, p_points int, p_error text, p_next int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  nxt timestamptz := now() + make_interval(secs => least(greatest(coalesce(p_next, 3600), 60), 172800));
begin
  perform public.macro_job_check(p_token);
  if p_error is not null or coalesce(p_points, 0) <= 0 or coalesce(p_body, '') = '' then
    update public.macro_store
    set fails = fails + 1, error = left(coalesce(p_error, 'noi_dung_rong'), 300), next_at = nxt
    where key = p_key;
  else
    update public.macro_store
    set changed_at = case when body is distinct from p_body then now() else changed_at end,
        body = p_body, type = p_type, points = p_points, fetched_at = now(), fails = 0, error = null, next_at = nxt
    where key = p_key;
  end if;
end;
$$;

-- Như vn_macro_put (mục 11) nhưng cho lịch: kiểm mã thay cho tài khoản quản trị; số không đổi thì giữ updated_at để trang chỉ tải phần mới.
create or replace function public.vn_macro_put_job(p_token text, p_file jsonb, p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int := 0;
begin
  perform public.macro_job_check(p_token);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 3000
     or coalesce(p_file->>'url', '') not like 'https://www.nso.gov.vn/%' then
    raise exception 'Dữ liệu không hợp lệ.' using errcode = '22023';
  end if;
  insert into public.vn_macro as t (series, period, value, rev, src)
  select r->>'s', (r->>'p')::date, (r->>'v')::double precision, (r->>'r')::date, p_file->>'url'
  from jsonb_array_elements(p_rows) r
  where r->>'v' is not null
  on conflict (series, period) do update
    set updated_at = case when t.value is distinct from excluded.value then now() else t.updated_at end,
        value = excluded.value, rev = excluded.rev, src = excluded.src
    where excluded.rev >= t.rev;
  get diagnostics n = row_count;
  insert into public.vn_macro_files (url, period, uploaded_at, ok, rows, note)
  values (p_file->>'url', (p_file->>'period')::date, (p_file->>'uploaded_at')::timestamptz,
          coalesce((p_file->>'ok')::boolean, false), jsonb_array_length(p_rows), left(p_file->>'note', 500))
  on conflict (url) do update
    set period = excluded.period, uploaded_at = excluded.uploaded_at, ok = excluded.ok,
        rows = excluded.rows, note = excluded.note, processed_at = now();
  return n;
end;
$$;

-- Cả bảng vn_macro trong một lượt gọi (thay 10 lượt tải trang 1.000 dòng); p_since = chỉ phần đổi sau lần tải trước.
create or replace function public.vn_macro_pack(p_since timestamptz default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object('at', max(q.mx), 's', coalesce(jsonb_object_agg(q.series, q.vals), '{}'::jsonb))
  from (
    select series, max(updated_at) as mx, jsonb_object_agg(to_char(period, 'YYYY-MM'), value) as vals
    from public.vn_macro
    where p_since is null or updated_at > p_since
    group by series
  ) q;
$$;

-- Lịch gọi hàm này 5 phút/lần; không có dòng nào tới hạn thì thôi. Chạy ở Seoul như các lượt gọi từ Việt Nam: Google Tin tức (tin Reuters)
-- từ chối máy chủ Singapore (503).
create or replace function public.macro_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.macro_store where next_at <= now()) then
    perform net.http_post(
      url := 'https://vrotlzkbcedsodbvhbqn.supabase.co/functions/v1/vst-macro?job=refresh',
      body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'ap-northeast-2',
        'x-macro-job', (select decrypted_secret from vault.decrypted_secrets where name = 'macro_job_token')),
      timeout_milliseconds := 15000);
  end if;
end;
$$;

revoke execute on function public.macro_key(text, jsonb) from public, anon, authenticated;
revoke execute on function public.macro_job_check(text) from public, anon, authenticated;
revoke execute on function public.macro_tick() from public, anon, authenticated;
revoke execute on function public.macro_pull(jsonb) from public, anon;
revoke execute on function public.macro_want(text, jsonb) from public, anon;
revoke execute on function public.vn_macro_pack(timestamptz) from public, anon;
grant execute on function public.macro_pull(jsonb) to authenticated;
grant execute on function public.macro_want(text, jsonb) to authenticated;
grant execute on function public.vn_macro_pack(timestamptz) to authenticated;
-- Ba hàm của lịch: ai gọi cũng phải có mã trong Vault, sai mã là bị từ chối.
revoke execute on function public.macro_due(text, int) from public, authenticated;
revoke execute on function public.macro_put(text, text, text, text, int, text, int) from public, authenticated;
revoke execute on function public.vn_macro_put_job(text, jsonb, jsonb) from public, authenticated;
grant execute on function public.macro_due(text, int) to anon;
grant execute on function public.macro_put(text, text, text, text, int, text, int) to anon;
grant execute on function public.vn_macro_put_job(text, jsonb, jsonb) to anon;

-- Các dòng trang Vĩ mô luôn cần (kiểm thử so với js/macro.js storeSeeds): chuỗi khác tự vào kho khi có người mở.
insert into public.macro_store (key, src, params, seed)
select public.macro_key(v.src, v.params), v.src, v.params, true
from (values
  ('ff', '{"week":"this"}'::jsonb),
  ('vcb', '{}'::jsonb),
  ('ecb', '{}'::jsonb),
  ('vn', '{}'::jsonb),
  ('pink', '{}'::jsonb),
  ('usda', '{}'::jsonb),
  ('fred', '{"id":"DGS10"}'::jsonb),
  ('fred', '{"id":"DCOILBRENTEU"}'::jsonb),
  ('fred', '{"id":"CPIAUCNS"}'::jsonb),
  ('fred', '{"id":"CPIAUCSL"}'::jsonb),
  ('fred', '{"id":"CPILFESL"}'::jsonb),
  ('fred', '{"id":"CPILFENS"}'::jsonb),
  ('fred', '{"id":"PPIFIS"}'::jsonb),
  ('fred', '{"id":"PCEPILFE"}'::jsonb),
  ('fred', '{"id":"UNRATE"}'::jsonb),
  ('fred', '{"id":"PAYEMS"}'::jsonb),
  ('fred', '{"id":"RSAFS"}'::jsonb),
  ('fred', '{"id":"A191RL1Q225SBEA"}'::jsonb),
  ('fred', '{"id":"ICSA"}'::jsonb),
  ('fred', '{"id":"DFEDTARU"}'::jsonb),
  ('fred', '{"id":"DCOILWTICO"}'::jsonb),
  ('fred', '{"id":"DJFUELUSGULF"}'::jsonb),
  ('fred', '{"id":"DDFUELUSGULF"}'::jsonb),
  ('fred', '{"id":"DHHNGSP"}'::jsonb),
  ('fred', '{"id":"PCU483111483111"}'::jsonb),
  ('bis', '{"areas":"US CN XM JP KR GB IN AU CA CH NZ"}'::jsonb),
  ('imf', '{"ind":"NGDP_RPCH","c":"USA,CHN,EURO,JPN,KOR,GBR,IND,VNM,AUS,CAN,CHE,NZL"}'::jsonb),
  ('imf', '{"ind":"PCPIPCH","c":"USA,CHN,EURO,JPN,KOR,GBR,IND,VNM,AUS,CAN,CHE,NZL"}'::jsonb),
  ('imf', '{"ind":"LUR","c":"USA,CHN,EURO,JPN,KOR,GBR,IND,VNM,AUS,CAN,CHE,NZL"}'::jsonb),
  ('wb', '{"ind":"NE.RSB.GNFS.ZS","c":"USA;CHN;EMU;JPN;KOR;GBR;IND;VNM","n":"15"}'::jsonb),
  ('imf', '{"ind":"GGXWDG_NGDP","c":"USA,CHN,EURO,JPN,KOR,GBR,IND,VNM,AUS,CAN,CHE,NZL"}'::jsonb),
  ('wb', '{"ind":"NE.EXP.GNFS.CD","c":"VNM","n":"15"}'::jsonb),
  ('wb', '{"ind":"NE.IMP.GNFS.CD","c":"VNM","n":"15"}'::jsonb),
  ('wb', '{"ind":"BX.KLT.DINV.CD.WD","c":"VNM","n":"15"}'::jsonb),
  ('wb', '{"ind":"FS.AST.PRVT.GD.ZS","c":"VNM","n":"15"}'::jsonb),
  ('wb', '{"ind":"NY.GDP.MKTP.KD.ZG","c":"VNM","n":"15"}'::jsonb),
  ('wb', '{"ind":"PA.NUS.FCRF","c":"VNM","n":"15"}'::jsonb),
  ('wb', '{"ind":"FR.INR.LEND","c":"VNM","n":"20"}'::jsonb),
  ('wb', '{"ind":"FR.INR.DPST","c":"VNM","n":"20"}'::jsonb),
  ('wb', '{"ind":"FR.INR.LNDP","c":"VNM","n":"20"}'::jsonb),
  ('wb', '{"ind":"FR.INR.RINR","c":"VNM","n":"20"}'::jsonb),
  ('rss', '{"u":"https://feeds.bloomberg.com/economics/news.rss"}'::jsonb),
  ('rss', '{"u":"https://news.google.com/rss/search?q=when:2d+site:reuters.com+economy&hl=en-US&gl=US&ceid=US:en"}'::jsonb),
  ('rss', '{"u":"https://www.cnbc.com/id/20910258/device/rss/rss.html"}'::jsonb),
  ('rss', '{"u":"https://www.investing.com/rss/news_14.rss"}'::jsonb),
  ('rss', '{"u":"https://www.federalreserve.gov/feeds/press_all.xml"}'::jsonb),
  ('rss', '{"u":"https://www.ecb.europa.eu/rss/press.html"}'::jsonb),
  ('rss', '{"u":"https://cafef.vn/vi-mo-dau-tu.rss"}'::jsonb),
  ('rss', '{"u":"https://cafef.vn/tai-chinh-quoc-te.rss"}'::jsonb),
  ('rss', '{"u":"https://vietstock.vn/761/kinh-te/vi-mo.rss"}'::jsonb),
  ('rss', '{"u":"https://vneconomy.vn/the-gioi.rss"}'::jsonb)
) v(src, params)
on conflict (key) do update set seed = true;

select cron.schedule('macro-refresh', '*/5 * * * *', 'select public.macro_tick()');
select cron.schedule('macro-refresh-log', '17 20 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);

-- 12. File FiinPro của trang Xếp hạng cơ bản (powerrank.html) ---------
-- Bucket Storage riêng tư "powerrank": chỉ admin đọc/ghi (trừ shared/, xem dưới). Trang lưu bộ file nạp gần nhất
-- (files/<thời điểm>-<số>.<đuôi>) + manifest.json (tên file gốc, thời điểm lưu) để lần sau tự nạp lại,
-- và snowflake.json (số liệu bông tuyết điểm cơ bản theo mã) để Đồ thị kỹ thuật / Tổng quan mã của admin dùng bản đầy đủ.
-- shared/<thời điểm>-v<số>.json.gz = bản xem đã xử lý, trang của admin tự ghi: tài khoản thường được bật profiles.powerrank_data
-- chỉ đọc được phần này (không đọc được file gốc, manifest, snowflake; không ghi được gì).
insert into storage.buckets (id, name, public, file_size_limit)
values ('powerrank', 'powerrank', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "powerrank admin select" on storage.objects;
create policy "powerrank admin select"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'powerrank' and (select public.is_admin()));

-- Đang hoạt động + được mở mục Xếp hạng cơ bản + được bật xem số liệu có sẵn (admin: luôn được).
create or replace function public.can_view_powerrank_data()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and status = 'active'
      and (role = 'admin' or (powerrank_data and 'powerrank' = any (pages)))
  );
$$;

revoke execute on function public.can_view_powerrank_data() from public, anon;
grant  execute on function public.can_view_powerrank_data() to authenticated;

drop policy if exists "powerrank shared select" on storage.objects;
create policy "powerrank shared select"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'powerrank' and name like 'shared/%' and (select public.can_view_powerrank_data()));

drop policy if exists "powerrank admin insert" on storage.objects;
create policy "powerrank admin insert"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'powerrank' and (select public.is_admin()));

drop policy if exists "powerrank admin update" on storage.objects;
create policy "powerrank admin update"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'powerrank' and (select public.is_admin()))
  with check (bucket_id = 'powerrank' and (select public.is_admin()));

drop policy if exists "powerrank admin delete" on storage.objects;
create policy "powerrank admin delete"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'powerrank' and (select public.is_admin()));

-- =====================================================================
-- SAU KHI CHẠY FILE: đăng ký tài khoản trên web, xác nhận email, rồi chạy
-- câu lệnh sau (thay email của bạn) để đặt làm admin đầu tiên:
--
--   update public.profiles
--   set role = 'admin', status = 'active'
--   where email = 'email-cua-ban@example.com';
-- =====================================================================

-- 13. Hình vẽ Đồ thị kỹ thuật theo tài khoản (dashboard.html, js/chart-sync.js) --
-- Mỗi tài khoản một dòng cho mỗi mã: danh sách hình vẽ (jsonb, như localStorage 'vst.drawings.v1'). Chỉ đọc / ghi dòng của mình.
-- Giới hạn: mỗi mã tối đa 100 KB, mỗi tài khoản tối đa 300 mã. updated_at do máy chủ đặt (máy khách dùng để biết máy khác đã sửa).
create table if not exists public.chart_drawings (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol      text not null check (symbol ~ '^[A-Z0-9.^=_-]{1,16}$'),
  items       jsonb not null check (jsonb_typeof(items) = 'array' and pg_column_size(items) <= 100000),
  updated_at  timestamptz not null default now(),
  primary key (user_id, symbol)
);

comment on table public.chart_drawings is 'Hình vẽ trên Đồ thị kỹ thuật của từng người dùng, theo mã.';

create or replace function public.prepare_chart_drawing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  total int;
begin
  if tg_op = 'INSERT' then
    new.user_id := coalesce((select auth.uid()), new.user_id);
    select count(*) into total from public.chart_drawings where user_id = new.user_id;
    if total >= 300 then
      raise exception 'Mỗi tài khoản lưu hình vẽ cho tối đa 300 mã.';
    end if;
  else
    new.user_id := old.user_id;
    new.symbol := old.symbol;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

revoke execute on function public.prepare_chart_drawing() from public, anon, authenticated;

drop trigger if exists chart_drawings_prepare on public.chart_drawings;
create trigger chart_drawings_prepare
  before insert or update on public.chart_drawings
  for each row execute function public.prepare_chart_drawing();

alter table public.chart_drawings enable row level security;

revoke all on public.chart_drawings from anon, authenticated;
grant select, delete on public.chart_drawings to authenticated;
grant insert (symbol, items), update (items) on public.chart_drawings to authenticated;

drop policy if exists "Đọc hình vẽ của mình" on public.chart_drawings;
create policy "Đọc hình vẽ của mình"
  on public.chart_drawings for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('dashboard')));

drop policy if exists "Tạo hình vẽ của mình" on public.chart_drawings;
create policy "Tạo hình vẽ của mình"
  on public.chart_drawings for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_page('dashboard')));

drop policy if exists "Sửa hình vẽ của mình" on public.chart_drawings;
create policy "Sửa hình vẽ của mình"
  on public.chart_drawings for update to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('dashboard')))
  with check (user_id = (select auth.uid()) and (select public.has_page('dashboard')));

drop policy if exists "Xóa hình vẽ của mình" on public.chart_drawings;
create policy "Xóa hình vẽ của mình"
  on public.chart_drawings for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('dashboard')));

-- 14. Trò chơi (games.html, js/games/*, edge function vst-games) --------
-- game_rooms = phần công khai của phòng (chỗ ngồi, bàn chơi, diễn biến); game_state = trạng thái ván có bài của mọi người: không tài khoản nào
-- đọc được, chỉ hàm vst-games (service_role). game_scores = thành tích cộng dồn. Mỗi phòng một dòng, chỉ giữ ván hiện tại; phòng để không 12 giờ
-- thì xóa. Trình duyệt chỉ được đọc; mọi thay đổi đi qua hàm vst-games. game là chữ tự do để thêm game mới không phải đổi bảng.
create table if not exists public.game_rooms (
  id          uuid primary key,
  code        text not null unique check (code ~ '^[A-Z0-9]{5}$'),
  game        text not null check (game ~ '^[a-z0-9]{2,12}$'),
  status      text not null default 'wait' check (status in ('wait', 'play', 'done')),
  host        uuid not null references auth.users (id) on delete cascade,
  opts        jsonb not null default '{}',
  seats       jsonb not null default '[]' check (jsonb_typeof(seats) = 'array' and jsonb_array_length(seats) <= 8),
  view        jsonb not null default '{}' check (pg_column_size(view) <= 200000),
  version     int not null default 0,
  deadline    timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.game_rooms is 'Phòng trò chơi: phần công khai (chỗ ngồi, bàn chơi). Chỉ hàm vst-games ghi.';

create table if not exists public.game_state (
  room_id     uuid primary key references public.game_rooms (id) on delete cascade,
  state       jsonb not null check (pg_column_size(state) <= 400000)
);

comment on table public.game_state is 'Trạng thái ván chơi có bài của mọi người: chỉ hàm vst-games đọc, ghi; không tài khoản nào đọc được.';

create table if not exists public.game_scores (
  user_id     uuid not null references auth.users (id) on delete cascade,
  game        text not null check (game ~ '^[a-z0-9]{2,12}$'),
  name        text not null default '',
  plays       int not null default 0,
  wins        int not null default 0,
  points      int not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (user_id, game)
);

comment on table public.game_scores is 'Thành tích trò chơi theo tài khoản (điểm cho vui, chỉ tính ván có từ 2 người thật).';

create index if not exists game_rooms_updated_idx on public.game_rooms (updated_at desc);
create index if not exists game_rooms_host_idx on public.game_rooms (host);

alter table public.game_rooms enable row level security;
alter table public.game_state enable row level security;
alter table public.game_scores enable row level security;

revoke all on public.game_rooms from anon, authenticated;
revoke all on public.game_state from anon, authenticated;
revoke all on public.game_scores from anon, authenticated;
grant select on public.game_rooms to authenticated;
grant select on public.game_scores to authenticated;
grant select, insert, update, delete on public.game_rooms, public.game_state, public.game_scores to service_role;

drop policy if exists "Tài khoản có mục Trò chơi xem phòng" on public.game_rooms;
create policy "Tài khoản có mục Trò chơi xem phòng"
  on public.game_rooms for select to authenticated
  using ((select public.has_page('games')));

drop policy if exists "Tài khoản có mục Trò chơi xem thành tích" on public.game_scores;
create policy "Tài khoản có mục Trò chơi xem thành tích"
  on public.game_scores for select to authenticated
  using ((select public.has_page('games')));

-- game_state cố ý không có policy nào: bật RLS mà không có policy = không ai đọc được qua API.

-- Các hàm dưới chỉ service_role (hàm vst-games) gọi được.
create or replace function public.game_player(p_user uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', p.status = 'active' and (p.role = 'admin' or 'games' = any (p.pages)),
    'name', left(coalesce(nullif(btrim(p.display_name), ''), split_part(p.email, '@', 1)), 24))
  from public.profiles p where p.id = p_user;
$$;

create or replace function public.game_load(p_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('room', to_jsonb(r), 'state', s.state)
  from public.game_rooms r left join public.game_state s on s.room_id = r.id
  where r.id = p_id;
$$;

create or replace function public.game_create(p_room jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  insert into public.game_rooms (id, code, game, status, host, opts, seats, view, version)
  values ((p_room->>'id')::uuid, p_room->>'code', p_room->>'game', p_room->>'status', (p_room->>'host')::uuid,
          coalesce(p_room->'opts', '{}'), p_room->'seats', p_room->'view', (p_room->>'version')::int)
  on conflict (code) do nothing;
  return found;
end;
$$;

-- Ghi khi chưa ai ghi trước (version còn đúng): phòng, trạng thái và thành tích trong cùng một giao dịch.
create or replace function public.game_save(p_room jsonb, p_state jsonb, p_version int, p_scores jsonb default '[]')
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.game_rooms
  set status = p_room->>'status', host = (p_room->>'host')::uuid, opts = coalesce(p_room->'opts', '{}'), seats = p_room->'seats', view = p_room->'view',
      version = (p_room->>'version')::int, updated_at = now(),
      deadline = case when p_room->>'deadline' is null then null else to_timestamp((p_room->>'deadline')::double precision / 1000) end
  where id = (p_room->>'id')::uuid and version = p_version;
  if not found then
    return false;
  end if;
  if p_state is not null and jsonb_typeof(p_state) = 'object' then
    insert into public.game_state (room_id, state) values ((p_room->>'id')::uuid, p_state)
    on conflict (room_id) do update set state = excluded.state;
  end if;
  insert into public.game_scores as g (user_id, game, name, plays, wins, points)
  select (s->>'user_id')::uuid, s->>'game', s->>'name', 1, (s->>'win')::int, (s->>'points')::int
  from jsonb_array_elements(coalesce(p_scores, '[]')) s
  on conflict (user_id, game) do update
    set name = excluded.name, plays = g.plays + 1, wins = g.wins + excluded.wins, points = g.points + excluded.points, updated_at = now();
  return true;
end;
$$;

-- Dọn trước khi tạo phòng mới: phòng để không 12 giờ, phòng chờ một mình của chính người tạo; tối đa 40 phòng cùng lúc.
create or replace function public.game_tidy(p_user uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  delete from public.game_rooms
  where updated_at < now() - interval '12 hours'
     or (host = p_user and status = 'wait' and jsonb_array_length(seats) <= 1);
  return (select count(*) from public.game_rooms) < 40;
end;
$$;

revoke execute on function public.game_player(uuid) from public, anon, authenticated;
revoke execute on function public.game_load(uuid) from public, anon, authenticated;
revoke execute on function public.game_create(jsonb) from public, anon, authenticated;
revoke execute on function public.game_save(jsonb, jsonb, int, jsonb) from public, anon, authenticated;
revoke execute on function public.game_tidy(uuid) from public, anon, authenticated;
grant execute on function public.game_player(uuid) to service_role;
grant execute on function public.game_load(uuid) to service_role;
grant execute on function public.game_create(jsonb) to service_role;
grant execute on function public.game_save(jsonb, jsonb, int, jsonb) to service_role;
grant execute on function public.game_tidy(uuid) to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_rooms'
     ) then
    alter publication supabase_realtime add table public.game_rooms;
  end if;
end;
$$;

-- 15. Lần online gần nhất (trang Quản trị, js/seen.js) ------------------
-- Mỗi tài khoản một dòng: trang đang xem và giờ máy chủ của lần ghi cuối. Không lưu lịch sử, địa chỉ mạng hay thiết bị.
-- Tài khoản không ghi thẳng vào bảng được, chỉ qua hàm touch_seen (luôn là dòng của chính mình, giờ do máy chủ đặt). Chỉ admin đọc.
create table if not exists public.user_seen (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  page        text check (page ~ '^[a-z0-9-]{1,24}$'),
  seen_at     timestamptz not null default now()
);

comment on table public.user_seen is 'Lần online gần nhất của từng tài khoản. Chỉ admin đọc; ghi qua hàm touch_seen.';

alter table public.user_seen enable row level security;

revoke all on public.user_seen from anon, authenticated;
grant select on public.user_seen to authenticated;

drop policy if exists "Chỉ admin xem lần online" on public.user_seen;
create policy "Chỉ admin xem lần online"
  on public.user_seen for select to authenticated
  using ((select public.is_admin()));

-- Ghi dày hơn 15 giây mà trang không đổi thì bỏ qua. Tài khoản chưa duyệt / đã khóa: không ghi.
create or replace function public.touch_seen(p_page text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  pg text := case when p_page ~ '^[a-z0-9-]{1,24}$' then p_page end;
begin
  if me is null or not public.is_active() then
    return;
  end if;
  insert into public.user_seen as s (user_id, page, seen_at)
  values (me, pg, now())
  on conflict (user_id) do update
    set page = excluded.page, seen_at = excluded.seen_at
    where s.page is distinct from excluded.page or s.seen_at < now() - interval '15 seconds';
end;
$$;

revoke execute on function public.touch_seen(text) from public, anon;
grant  execute on function public.touch_seen(text) to authenticated;

-- 16. Lần đăng nhập gần nhất (trang Quản trị) ---------------------------
-- Lấy từ Supabase Auth, có cả thời gian trước khi có bảng user_seen. Chỉ trả về id và hai mốc giờ, và chỉ khi người gọi là admin
-- (tài khoản khác nhận danh sách rỗng). active_at = lần phiên đăng nhập tự gia hạn gần nhất, tức web còn mở lúc đó.
create or replace function public.account_logins()
returns table (user_id uuid, signed_in_at timestamptz, active_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.last_sign_in_at,
    (select max(s.refreshed_at at time zone 'utc') from auth.sessions s where s.user_id = u.id)
  from auth.users u
  where (select public.is_admin());
$$;

revoke execute on function public.account_logins() from public, anon;
grant  execute on function public.account_logins() to authenticated;

-- 17. Mã của máy chủ MCP riêng (edge function vst-mcp, trang Quản trị) --
-- Một dòng duy nhất: bản băm SHA-256 của mã, không bao giờ lưu mã thật; kèm bộ đếm lượt gọi để mã có lộ cũng không dùng cạn gói Supabase.
-- Không tài khoản nào đọc, ghi thẳng được bảng (bật RLS, cố ý không có policy); admin tạo / đổi / tắt qua ba hàm dưới, máy chủ kiểm mã qua mcp_check.
create table if not exists public.mcp_keys (
  id          int primary key default 1 check (id = 1),
  hash        text not null check (hash ~ '^[0-9a-f]{64}$'),
  created_at  timestamptz not null default now(),
  last_at     timestamptz,
  minute      timestamptz,
  minute_n    int not null default 0,
  day         date,
  day_n       int not null default 0
);

comment on table public.mcp_keys is 'Mã của máy chủ MCP riêng: chỉ lưu bản băm. Đổi, tắt qua mcp_new_key / mcp_key_off.';

alter table public.mcp_keys enable row level security;
revoke all on public.mcp_keys from anon, authenticated;

-- Sinh mã mới (192 bit ngẫu nhiên) và trả về đúng một lần; mã cũ hết hiệu lực ngay.
create or replace function public.mcp_new_key()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  k text;
begin
  if not public.is_admin() then
    raise exception 'Chỉ admin tạo được mã' using errcode = '42501';
  end if;
  k := 'tc' || substr(encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'utf8')), 'hex'), 1, 48);
  insert into public.mcp_keys as m (id, hash, created_at)
  values (1, encode(sha256(convert_to(k, 'utf8')), 'hex'), now())
  on conflict (id) do update
    set hash = excluded.hash, created_at = excluded.created_at, last_at = null; -- giữ bộ đếm của ngày
  return k;
end;
$$;

create or replace function public.mcp_key_off()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Chỉ admin tắt được mã' using errcode = '42501';
  end if;
  delete from public.mcp_keys where id = 1;
end;
$$;

-- Trạng thái cho trang Quản trị; không trả bản băm. Người không phải admin nhận danh sách rỗng.
create or replace function public.mcp_key_info()
returns table (created_at timestamptz, last_at timestamptz, today_n int)
language sql
stable
security definer
set search_path = ''
as $$
  select m.created_at, m.last_at,
    case when m.day = (now() at time zone 'Asia/Ho_Chi_Minh')::date then m.day_n else 0 end
  from public.mcp_keys m
  where (select public.is_admin());
$$;

-- Chỉ hàm vst-mcp (service_role) gọi: 'ok' = đúng mã và tính một lượt, 'no' = sai mã, 'slow' = quá 40 lượt / phút hoặc 1.500 lượt / ngày (giờ VN).
create or replace function public.mcp_check(p_hash text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.mcp_keys;
  mi timestamptz := date_trunc('minute', now());
  da date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  mn int;
  dn int;
begin
  select * into r from public.mcp_keys where id = 1 and hash = p_hash for update;
  if not found then
    return 'no';
  end if;
  mn := case when r.minute = mi then r.minute_n else 0 end;
  dn := case when r.day = da then r.day_n else 0 end;
  if mn >= 40 or dn >= 1500 then
    return 'slow';
  end if;
  update public.mcp_keys
    set minute = mi, minute_n = mn + 1, day = da, day_n = dn + 1, last_at = now()
    where id = 1;
  return 'ok';
end;
$$;

revoke execute on function public.mcp_new_key()     from public, anon;
revoke execute on function public.mcp_key_off()     from public, anon;
revoke execute on function public.mcp_key_info()    from public, anon;
revoke execute on function public.mcp_check(text)   from public, anon, authenticated;
grant  execute on function public.mcp_new_key()     to authenticated;
grant  execute on function public.mcp_key_off()     to authenticated;
grant  execute on function public.mcp_key_info()    to authenticated;
grant  execute on function public.mcp_check(text)   to service_role;

-- 18. Kết quả tính sẵn cả thị trường mỗi phiên (edge function vst-daily ghi, vst-mcp đọc) --
-- Lọc mã, điểm mua Quant, mẫu hình của mọi cổ phiếu, tính một lần sau giờ đóng cửa từ số liệu công khai; giữ 30 ngày, mỗi phiên khoảng 1 MB.
-- Mỗi phiên nhiều phần (ds, c0…, m0…, quant, xong; xem supabase/functions/vst-daily/job.js). Không tài khoản nào đọc, ghi thẳng: RLS bật và cố ý không có policy.
create table if not exists public.daily_scan (
  day  date not null,
  part text not null check (part ~ '^[a-z]+[0-9]{0,2}$'),
  at   timestamptz not null default now(),
  body text not null check (length(body) <= 2000000),
  primary key (day, part)
);
alter table public.daily_scan enable row level security;
revoke all on public.daily_scan from anon, authenticated;
grant select on public.daily_scan to service_role;

-- Mã riêng của lịch này, sinh một lần trong cơ sở dữ liệu.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'daily_job_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'daily_job_token', 'Mã để lịch pg_cron gọi hàm vst-daily (tính sẵn mỗi phiên)');
  end if;
end;
$$;

create or replace function public.daily_job_check(p_token text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_token is null or not exists (select 1 from vault.decrypted_secrets where name = 'daily_job_token' and decrypted_secret = p_token) then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
end;
$$;

-- Phiên p_day đã có những phần nào, kèm hai phần mà lượt tính sau cần.
create or replace function public.daily_state(p_token text, p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.daily_job_check(p_token);
  return (select jsonb_build_object('parts', coalesce(jsonb_agg(part), '[]'::jsonb), 'ds', max(body) filter (where part = 'ds'), 'tam', max(body) filter (where part = 'tam'))
    from public.daily_scan where day = p_day);
end;
$$;

-- Ghi các phần { phần: chữ } của một phiên. Đủ phiên ('xong') thì bỏ phần tạm và các phiên quá 30 ngày.
create or replace function public.daily_put(p_token text, p_day date, p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  perform public.daily_job_check(p_token);
  if p_day is null or p_day > (now() at time zone 'Asia/Ho_Chi_Minh')::date or p_day < (now() at time zone 'Asia/Ho_Chi_Minh')::date - 7 then
    raise exception 'Ngày không hợp lệ.' using errcode = '22023';
  end if;
  insert into public.daily_scan (day, part, body)
    select p_day, key, value from jsonb_each_text(p_rows)
    on conflict (day, part) do update set body = excluded.body, at = now();
  get diagnostics n = row_count;
  if p_rows ? 'xong' then
    delete from public.daily_scan where (day = p_day and part = 'tam') or day < p_day - 30;
  end if;
  return n;
end;
$$;

-- 1 phút một lượt từ 16:10; phiên đã đủ thì chỉ là một câu hỏi nhẹ. Sau 17:30 mà vẫn thiếu (ngày nghỉ lễ, nguồn chậm) thì 10 phút một lượt, tới 22:59.
create or replace function public.daily_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t timestamp := now() at time zone 'Asia/Ho_Chi_Minh';
begin
  if t::time < time '16:10' or extract(isodow from t) > 5 then return; end if;
  if t::time > time '17:30' and extract(minute from t)::int % 10 <> 0
    and not exists (select 1 from public.daily_scan where day = t::date) then return; end if;
  if exists (select 1 from public.daily_scan where day = t::date and part = 'xong') then return; end if;
  perform net.http_post(
    url := 'https://vrotlzkbcedsodbvhbqn.supabase.co/functions/v1/vst-daily',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-daily-job', (select decrypted_secret from vault.decrypted_secrets where name = 'daily_job_token')),
    timeout_milliseconds := 15000);
end;
$$;

revoke execute on function public.daily_job_check(text) from public, anon, authenticated;
revoke execute on function public.daily_tick() from public, anon, authenticated;
-- Hai hàm này ai gọi cũng phải có mã trong Vault, sai mã là bị từ chối (như macro_due, macro_put).
revoke execute on function public.daily_state(text, date) from public, authenticated;
revoke execute on function public.daily_put(text, date, jsonb) from public, authenticated;
grant execute on function public.daily_state(text, date) to anon;
grant execute on function public.daily_put(text, date, jsonb) to anon;

select cron.schedule('daily-scan', '* 9-15 * * 1-5', 'select public.daily_tick()');

-- 19. Lớp hình của Jarvis trên Đồ thị kỹ thuật (edge function vst-mcp ghi, dashboard.html đọc: js/jarvis-layer.js) --
-- Claude của chủ web vẽ qua máy chủ MCP. Mỗi mã một dòng, chỉ của tài khoản quản trị:
--   layer = bản vẽ Jarvis vừa gửi { v, at, items, studies, note, view (ý kiến đi kèm)… }, chỉ máy chủ ghi (jarvis_draw);
--   state = lựa chọn của người dùng trên web { hidden, off: [id nét đã xóa], studies, back: [id lần xóa đã khôi phục],
--     on: { at, ds: [tên chỉ báo người dùng đang bật] } }, chủ dòng tự ghi; vẽ mới thì làm lại từ đầu, giữ `back`, `on`;
--   trash = nét đã xóa, khôi phục được trên web: nét của người dùng mà Jarvis xóa sau khi được đồng ý (jarvis_drop, giữ 20 lần gần nhất),
--     và nét Jarvis bản cũ bị bản vẽ mới thay (kind = 'cu', giữ 5 lần gần nhất).
-- Nét Jarvis người dùng đã chạm, khóa hay sửa nằm ở chart_drawings với dấu extendData.src = 'jv:<bản vẽ>-<số>'. Jarvis vẽ lại thì bản vẽ trước ghi vào layer.gone,
-- trigger chart_drawings_sweep chuyển mọi nét mang dấu các bản đó sang trash (cả khi máy nào đó đưa nét cũ lên muộn). Nét người dùng tự vẽ không có dấu này nên không bao giờ bị đụng.
-- jarvis_drop là đường duy nhất xóa nét người dùng tự vẽ và luôn chép nét bị xóa vào trash trong cùng một giao dịch.
create table if not exists public.jarvis_layers (
  user_id     uuid not null references auth.users (id) on delete cascade,
  symbol      text not null check (symbol ~ '^[A-Z0-9.^=_-]{1,16}$'),
  layer       jsonb not null default '{}'::jsonb check (jsonb_typeof(layer) = 'object' and length(layer::text) <= 120000),
  state       jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object' and length(state::text) <= 20000),
  trash       jsonb not null default '[]'::jsonb check (jsonb_typeof(trash) = 'array'),
  updated_at  timestamptz not null default now(),
  primary key (user_id, symbol)
);

comment on table public.jarvis_layers is 'Lớp hình Jarvis (Claude qua MCP) vẽ trên Đồ thị kỹ thuật của tài khoản quản trị, theo mã.';

create or replace function public.stamp_jarvis_layer()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.user_id := old.user_id;
  new.symbol := old.symbol;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

revoke execute on function public.stamp_jarvis_layer() from public, anon, authenticated;

drop trigger if exists jarvis_layers_stamp on public.jarvis_layers;
create trigger jarvis_layers_stamp
  before update on public.jarvis_layers
  for each row execute function public.stamp_jarvis_layer();

alter table public.jarvis_layers enable row level security;
revoke all on public.jarvis_layers from anon, authenticated;
grant select on public.jarvis_layers to authenticated;
grant update (state) on public.jarvis_layers to authenticated;

drop policy if exists "Đọc lớp hình Jarvis của mình" on public.jarvis_layers;
create policy "Đọc lớp hình Jarvis của mình"
  on public.jarvis_layers for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('dashboard')));

drop policy if exists "Ẩn hiện lớp hình Jarvis của mình" on public.jarvis_layers;
create policy "Ẩn hiện lớp hình Jarvis của mình"
  on public.jarvis_layers for update to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('dashboard')))
  with check (user_id = (select auth.uid()) and (select public.has_page('dashboard')));

-- Tài khoản nhận hình: đúng một quản trị đang hoạt động; không có hoặc có từ hai thì từ chối, không đoán.
create or replace function public.jarvis_owner()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ids uuid[];
begin
  select array_agg(id) into ids from public.profiles where role = 'admin' and status = 'active';
  if coalesce(array_length(ids, 1), 0) <> 1 then
    raise exception 'Cần đúng một tài khoản quản trị đang hoạt động.' using errcode = 'P0001';
  end if;
  return ids[1];
end;
$$;

-- Mọi thứ đang có trên đồ thị một mã: nét người dùng vẽ (kèm mốc sửa gần nhất), lớp Jarvis, nét đã xóa.
create or replace function public.jarvis_read(p_symbol text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'items', coalesce(d.items, '[]'::jsonb), 'items_at', d.updated_at,
    'layer', coalesce(j.layer, '{}'::jsonb), 'state', coalesce(j.state, '{}'::jsonb), 'trash', coalesce(j.trash, '[]'::jsonb),
    -- Chỉ báo người dùng đang bật: của chính mã này, chưa có thì lần ghi gần nhất ở mã khác (thường dùng chung một bộ).
    'on', coalesce(j.state -> 'on', (select l.state -> 'on' from public.jarvis_layers l where l.user_id = o.id and l.state ? 'on' order by l.state -> 'on' ->> 'at' desc limit 1)))
  from (select public.jarvis_owner() as id) o
  left join public.chart_drawings d on d.user_id = o.id and d.symbol = p_symbol
  left join public.jarvis_layers j on j.user_id = o.id and j.symbol = p_symbol;
$$;

-- Bản vẽ của một nét: 'jv:tqranx-3' hoặc 'tqranx-3' → 'tqranx'; không phải nét Jarvis thì null.
create or replace function public.jarvis_tag(p_src text)
returns text
language sql
immutable
set search_path = ''
as $$
  select substring(p_src from '^(?:jv:)?([0-9a-z]{4,12})-[0-9]+$');
$$;

-- Thêm một lần xóa vào trash: giữ 20 lần xóa nét của người dùng và 5 lần thay nét Jarvis cũ, mới ở cuối.
create or replace function public.jarvis_bin(p_trash jsonb, p_add jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(e order by k), '[]'::jsonb)
  from (
    select e, k, row_number() over (partition by coalesce(e ->> 'kind', '') = 'cu' order by k desc) as n, coalesce(e ->> 'kind', '') = 'cu' as cu
    from jsonb_array_elements(p_trash || jsonb_build_array(p_add)) with ordinality as x(e, k)
  ) q
  where n <= case when cu then 5 else 20 end;
$$;

-- Hình vẽ của người dùng sắp lưu: rút các nét Jarvis thuộc bản vẽ đã bị thay ra, chép vào trash (nét đã chép rồi thì thôi).
create or replace function public.sweep_jarvis_strokes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.jarvis_layers;
  old_ones jsonb;
  kept jsonb;
  fresh jsonb;
begin
  if new.items::text not like '%"jv:%' then
    return new;
  end if;
  select * into j from public.jarvis_layers where user_id = new.user_id and symbol = new.symbol for update;
  if not found or jsonb_typeof(j.layer -> 'gone') is distinct from 'array' then
    return new;
  end if;
  select coalesce(jsonb_agg(e order by k) filter (where g), '[]'::jsonb), coalesce(jsonb_agg(e order by k) filter (where not g), '[]'::jsonb)
    into old_ones, kept
    from (
      select e, k, coalesce(e -> 'extendData' ->> 'src' like 'jv:%' and (j.layer -> 'gone') ? public.jarvis_tag(e -> 'extendData' ->> 'src'), false) as g
      from jsonb_array_elements(new.items) with ordinality as x(e, k)
    ) q;
  if jsonb_array_length(old_ones) = 0 then
    return new;
  end if;
  select coalesce(jsonb_agg(o), '[]'::jsonb) into fresh
    from jsonb_array_elements(old_ones) as o
    where not exists (select 1 from jsonb_array_elements(j.trash) as t, jsonb_array_elements(t -> 'items') as i where t ->> 'kind' = 'cu' and i = o);
  if jsonb_array_length(fresh) > 0 then
    update public.jarvis_layers
      set trash = public.jarvis_bin(j.trash, jsonb_build_object('id', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), 'at', clock_timestamp(), 'kind', 'cu', 'why', 'Jarvis vẽ lại nên nét của bản cũ được thay', 'items', fresh))
      where user_id = new.user_id and symbol = new.symbol;
  end if;
  new.items := kept;
  return new;
end;
$$;

revoke execute on function public.jarvis_tag(text) from public, anon, authenticated;
revoke execute on function public.jarvis_bin(jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.sweep_jarvis_strokes() from public, anon, authenticated;

-- Tên xếp sau chart_drawings_prepare (trigger chạy theo thứ tự tên): user_id đã được đặt xong.
drop trigger if exists chart_drawings_sweep on public.chart_drawings;
create trigger chart_drawings_sweep
  before insert or update on public.chart_drawings
  for each row execute function public.sweep_jarvis_strokes();

-- Thay bản vẽ của Jarvis cho một mã, kể cả nét Jarvis người dùng đã chạm hay khóa (chuyển sang trash). Không đụng nét người dùng tự vẽ.
-- layer.gone = các bản vẽ đã bị thay (40 bản gần nhất).
create or replace function public.jarvis_draw(p_symbol text, p_layer jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.jarvis_owner();
  t timestamptz;
  mine jsonb;
  tags jsonb;
begin
  if not exists (select 1 from public.jarvis_layers where user_id = u and symbol = p_symbol)
     and (select count(*) from public.jarvis_layers where user_id = u) >= 300 then
    raise exception 'Jarvis đã vẽ 300 mã, chưa vẽ thêm mã mới được.' using errcode = 'P0001';
  end if;
  select items into mine from public.chart_drawings where user_id = u and symbol = p_symbol for update;
  select coalesce(jsonb_agg(g order by k), '[]'::jsonb) into tags
    from (
      select g, max(k) as k, row_number() over (order by max(k) desc) as n
      from (
        select e as g, o - 1000 as k from public.jarvis_layers l, jsonb_array_elements_text(case when jsonb_typeof(l.layer -> 'gone') = 'array' then l.layer -> 'gone' else '[]'::jsonb end) with ordinality as x(e, o) where l.user_id = u and l.symbol = p_symbol
        union all
        select public.jarvis_tag(e -> 'extendData' ->> 'src'), 1 from jsonb_array_elements(coalesce(mine, '[]'::jsonb)) as e where e -> 'extendData' ->> 'src' like 'jv:%'
        union all
        select public.jarvis_tag(e ->> 'id'), 2 from public.jarvis_layers l, jsonb_array_elements(case when jsonb_typeof(l.layer -> 'items') = 'array' then l.layer -> 'items' else '[]'::jsonb end) as e where l.user_id = u and l.symbol = p_symbol
      ) a
      where g is not null and g not in (select public.jarvis_tag(e ->> 'id') from jsonb_array_elements(coalesce(p_layer -> 'items', '[]'::jsonb)) as e where public.jarvis_tag(e ->> 'id') is not null)
      group by g
    ) b
    where n <= 40;
  insert into public.jarvis_layers as j (user_id, symbol, layer)
  values (u, p_symbol, p_layer || jsonb_build_object('gone', tags))
  on conflict (user_id, symbol) do update
    set layer = excluded.layer,
        state = coalesce((select jsonb_object_agg(k, v) from jsonb_each(j.state) as x(k, v) where k in ('back', 'on')), '{}'::jsonb)
  returning updated_at into t;
  if mine::text like '%"jv:%' then
    update public.chart_drawings set items = items where user_id = u and symbol = p_symbol; -- chart_drawings_sweep rút nét cũ ra
    select updated_at into t from public.jarvis_layers where user_id = u and symbol = p_symbol;
  end if;
  return t;
end;
$$;

-- Xóa vài nét người dùng tự vẽ (vị trí trong danh sách, từ 0) sau khi người dùng đồng ý với Jarvis; chép vào trash rồi mới xóa.
-- Trả 'ok', hoặc 'changed' khi hình vẽ đã đổi từ lúc Jarvis đọc (không xóa gì).
create or replace function public.jarvis_drop(p_symbol text, p_idx int[], p_base timestamptz, p_why text, p_yes text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.jarvis_owner();
  r public.chart_drawings;
  gone jsonb;
  kept jsonb;
  bin jsonb;
  n int := coalesce(array_length(p_idx, 1), 0);
begin
  if n < 1 or n > 10 or coalesce(length(btrim(p_yes)), 0) < 1 or coalesce(length(btrim(p_why)), 0) < 1 then
    raise exception 'Thiếu nét, lý do hoặc lời đồng ý.' using errcode = 'P0001';
  end if;
  select * into r from public.chart_drawings where user_id = u and symbol = p_symbol for update;
  if not found or r.updated_at is distinct from p_base then
    return 'changed';
  end if;
  select coalesce(jsonb_agg(e order by k) filter (where (k - 1)::int = any (p_idx)), '[]'::jsonb),
         coalesce(jsonb_agg(e order by k) filter (where not ((k - 1)::int = any (p_idx))), '[]'::jsonb)
    into gone, kept
    from jsonb_array_elements(r.items) with ordinality as x(e, k);
  if jsonb_array_length(gone) <> n then
    return 'changed';
  end if;
  insert into public.jarvis_layers (user_id, symbol) values (u, p_symbol) on conflict (user_id, symbol) do nothing;
  select trash into bin from public.jarvis_layers where user_id = u and symbol = p_symbol for update;
  update public.jarvis_layers
    set trash = public.jarvis_bin(bin, jsonb_build_object('id', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), 'at', clock_timestamp(), 'why', left(p_why, 300), 'yes', left(p_yes, 200), 'items', gone))
    where user_id = u and symbol = p_symbol;
  update public.chart_drawings set items = kept where user_id = u and symbol = p_symbol;
  return 'ok';
end;
$$;

revoke execute on function public.jarvis_owner() from public, anon, authenticated;
revoke execute on function public.jarvis_read(text) from public, anon, authenticated;
revoke execute on function public.jarvis_draw(text, jsonb) from public, anon, authenticated;
revoke execute on function public.jarvis_drop(text, int[], timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.jarvis_read(text) to service_role;
grant execute on function public.jarvis_draw(text, jsonb) to service_role;
grant execute on function public.jarvis_drop(text, int[], timestamptz, text, text) to service_role;

-- 20. Bài ý kiến của Jarvis theo mã, giữ nhiều bài như dòng bình luận (edge function vst-mcp ghi, dashboard.html đọc: js/jarvis-layer.js, js/jarvis-view.js) --
--   kind = 've' (viết kèm bản vẽ) hoặc 'chat' (câu trả lời trong chat, chủ web bảo lưu lên web); view = nội dung bài, chỉ máy chủ ghi (jarvis_note).
-- Giới hạn 100 bài mỗi mã, 3.000 bài tổng cộng (khoảng 20 MB). Đầy thì từ chối bài mới và nói rõ, KHÔNG tự bỏ bài cũ; chủ web xóa từng bài ở tab Jarvis.
-- Bài viết trước khi có bảng này (nằm ở jarvis_layers.layer.view) đã chép sang một lần ngày 28/12/2026.
create table if not exists public.jarvis_notes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  symbol      text not null check (symbol ~ '^[A-Z0-9.^=_-]{1,16}$'),
  at          timestamptz not null default clock_timestamp(),
  kind        text not null check (kind in ('ve', 'chat')),
  view        jsonb not null check (jsonb_typeof(view) = 'object' and length(view::text) <= 24000),
  updated_at  timestamptz not null default clock_timestamp(),
  unique (user_id, symbol, at)
);

create index if not exists jarvis_notes_new on public.jarvis_notes (user_id, updated_at desc);

comment on table public.jarvis_notes is 'Bài ý kiến Jarvis (Claude qua MCP) viết cho từng mã, hiện ở tab Jarvis của Đồ thị kỹ thuật, chỉ tài khoản quản trị.';

alter table public.jarvis_notes enable row level security;
revoke all on public.jarvis_notes from anon, authenticated;
grant select, delete on public.jarvis_notes to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'jarvis_notes' and policyname = 'Đọc bài Jarvis của mình') then
    create policy "Đọc bài Jarvis của mình" on public.jarvis_notes for select to authenticated
      using (user_id = (select auth.uid()) and (select public.is_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'jarvis_notes' and policyname = 'Xóa bài Jarvis của mình') then
    create policy "Xóa bài Jarvis của mình" on public.jarvis_notes for delete to authenticated
      using (user_id = (select auth.uid()) and (select public.is_admin()));
  end if;
end;
$$;

-- Lưu một bài. p_fix: thay bài mới nhất của mã nếu bài đó chưa quá 2 giờ (sửa bài vừa đăng). Trả { saved: 'moi' | 'sua' | 'day_ma' | 'day', n: số bài của mã }.
create or replace function public.jarvis_note(p_symbol text, p_kind text, p_view jsonb, p_fix boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.jarvis_owner();
  t timestamptz := (p_view ->> 'at')::timestamptz;
  k uuid;
  n int;
begin
  perform pg_advisory_xact_lock(hashtextextended('jarvis_notes|' || u::text, 0));
  select count(*) into n from public.jarvis_notes where user_id = u and symbol = p_symbol;
  if p_fix then
    select id into k from public.jarvis_notes where user_id = u and symbol = p_symbol and at > clock_timestamp() - interval '2 hours' order by at desc limit 1;
    if k is not null then
      update public.jarvis_notes set at = t, kind = p_kind, view = p_view, updated_at = clock_timestamp() where id = k;
      return jsonb_build_object('saved', 'sua', 'n', n);
    end if;
  end if;
  if n >= 100 then
    return jsonb_build_object('saved', 'day_ma', 'n', n);
  end if;
  if (select count(*) from public.jarvis_notes where user_id = u) >= 3000 then
    return jsonb_build_object('saved', 'day', 'n', n);
  end if;
  insert into public.jarvis_notes (user_id, symbol, at, kind, view) values (u, p_symbol, t, p_kind, p_view);
  return jsonb_build_object('saved', 'moi', 'n', n + 1);
end;
$$;

-- Các bài mới nhất của một mã, mới trước.
create or replace function public.jarvis_notes(p_symbol text, p_limit int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with o as (select public.jarvis_owner() as id)
  select jsonb_build_object(
    'total', (select count(*) from public.jarvis_notes n, o where n.user_id = o.id and n.symbol = p_symbol),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'at', x.at, 'kind', x.kind, 'view', x.view) order by x.at desc)
      from (select n.* from public.jarvis_notes n, o where n.user_id = o.id and n.symbol = p_symbol order by n.at desc limit least(greatest(p_limit, 1), 20)) x), '[]'::jsonb));
$$;

revoke execute on function public.jarvis_note(text, text, jsonb, boolean) from public, anon, authenticated;
revoke execute on function public.jarvis_notes(text, int) from public, anon, authenticated;
grant execute on function public.jarvis_note(text, text, jsonb, boolean) to service_role;
grant execute on function public.jarvis_notes(text, int) to service_role;


-- 21. Danh mục theo dõi, ghi chú, cảnh báo, chiến lược và bộ lọc của tài khoản quản trị (js/my-sync.js → công cụ MCP cua_toi) --
-- Bản chép một chiều từ localStorage của từng máy (device = mã ngẫu nhiên của trình duyệt). Chỉ tài khoản quản trị ghi (qua prefs_put) và đọc;
-- máy chủ MCP chỉ đọc. Không chứa Nhật ký lệnh. Mỗi phần tối đa 200 KB, tối đa 12 phần mỗi máy, giữ 6 máy dùng gần nhất.
create table if not exists public.user_prefs (
  user_id     uuid not null references auth.users (id) on delete cascade,
  device      text not null check (device ~ '^[a-z0-9]{12}$'),
  key         text not null check (key ~ '^[a-z_]{2,20}$'),
  label       text not null default '' check (char_length(label) <= 40),
  body        jsonb not null check (pg_column_size(body) <= 200000),
  updated_at  timestamptz not null default now(),
  primary key (user_id, device, key)
);

comment on table public.user_prefs is 'Danh mục theo dõi, ghi chú, cảnh báo, chiến lược, bộ lọc của quản trị, chép từ từng máy để Jarvis đọc.';

alter table public.user_prefs enable row level security;
revoke all on public.user_prefs from anon, authenticated;
grant select, delete on public.user_prefs to authenticated;
grant select on public.user_prefs to service_role;

drop policy if exists "Quản trị đọc phần của mình" on public.user_prefs;
create policy "Quản trị đọc phần của mình"
  on public.user_prefs for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_admin()));

drop policy if exists "Quản trị xóa phần của mình" on public.user_prefs;
create policy "Quản trị xóa phần của mình"
  on public.user_prefs for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_admin()));

-- p_rows = { phần: nội dung } ; nội dung null = xóa phần đó của máy này.
create or replace function public.prefs_put(p_device text, p_label text, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := (select auth.uid());
  k text;
  v jsonb;
begin
  if u is null or not public.is_admin() then
    raise exception 'Chỉ dành cho tài khoản quản trị.' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'object' then
    raise exception 'Dữ liệu không hợp lệ.';
  end if;
  for k, v in select * from jsonb_each(p_rows) loop
    if v = 'null'::jsonb then
      delete from public.user_prefs where user_id = u and device = p_device and key = k;
    else
      insert into public.user_prefs (user_id, device, key, label, body, updated_at)
      values (u, p_device, k, coalesce(p_label, ''), v, clock_timestamp())
      on conflict (user_id, device, key) do update set label = excluded.label, body = excluded.body, updated_at = excluded.updated_at;
    end if;
  end loop;
  if (select count(*) from public.user_prefs where user_id = u and device = p_device) > 12 then
    raise exception 'Quá nhiều phần.';
  end if;
  delete from public.user_prefs where user_id = u and device not in (
    select x.device from public.user_prefs x where x.user_id = u group by x.device order by max(x.updated_at) desc limit 6);
end;
$$;

revoke execute on function public.prefs_put(text, text, jsonb) from public, anon;
grant execute on function public.prefs_put(text, text, jsonb) to authenticated;

-- 22. Chỉ báo và giao diện Đồ thị kỹ thuật theo tài khoản (dashboard.html, js/chart-prefs.js) --
-- Mỗi tài khoản một dòng: { v, parts: { c0…c3 (chỉ báo, kiểu biểu đồ, thang giá, cài đặt của từng ô), tpl (mẫu chỉ báo), look (giao diện mặc định) }, at: { phần: ms sửa gần nhất } }.
-- Chỉ đọc / ghi dòng của mình, tối đa 300 KB. updated_at do máy chủ đặt: máy khách ghi có điều kiện updated_at khớp bản mình đang giữ, lệch thì tải lại rồi mới ghi.
create table if not exists public.chart_prefs (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data        jsonb not null check (jsonb_typeof(data) = 'object' and jsonb_typeof(data -> 'parts') = 'object' and pg_column_size(data) <= 300000),
  updated_at  timestamptz not null default now()
);

comment on table public.chart_prefs is 'Chỉ báo, mẫu chỉ báo và giao diện Đồ thị kỹ thuật của từng người dùng, dùng chung mọi máy.';

create or replace function public.prepare_chart_prefs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := coalesce((select auth.uid()), new.user_id);
  else
    new.user_id := old.user_id;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

revoke execute on function public.prepare_chart_prefs() from public, anon, authenticated;

drop trigger if exists chart_prefs_prepare on public.chart_prefs;
create trigger chart_prefs_prepare
  before insert or update on public.chart_prefs
  for each row execute function public.prepare_chart_prefs();

alter table public.chart_prefs enable row level security;

revoke all on public.chart_prefs from anon, authenticated;
grant select on public.chart_prefs to authenticated;
grant insert (data), update (data) on public.chart_prefs to authenticated;

drop policy if exists "Đọc cài đặt đồ thị của mình" on public.chart_prefs;
create policy "Đọc cài đặt đồ thị của mình"
  on public.chart_prefs for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('dashboard')));

drop policy if exists "Tạo cài đặt đồ thị của mình" on public.chart_prefs;
create policy "Tạo cài đặt đồ thị của mình"
  on public.chart_prefs for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_page('dashboard')));

drop policy if exists "Sửa cài đặt đồ thị của mình" on public.chart_prefs;
create policy "Sửa cài đặt đồ thị của mình"
  on public.chart_prefs for update to authenticated
  using (user_id = (select auth.uid()) and (select public.has_page('dashboard')))
  with check (user_id = (select auth.uid()) and (select public.has_page('dashboard')));

-- 23. Khối ngoại từng phiên theo sàn, lịch sử dài (thẻ Khối ngoại ở Tổng quan: js/foreign-card.js; công cụ MCP thi_truong; tải về ở trang Quản trị: js/foreign-export.js) --
-- Mỗi dòng = một phiên, một sàn, một nguồn: 'fiin' = file FiinProX do quản trị nạp, 'vnd' = VNDirect, máy chủ tự lấy sau mỗi phiên (pg_cron + pg_net, không cần ai mở web).
-- Hai nguồn nằm riêng nên nạp lại file không bao giờ đụng dòng tự thêm. Giá trị đồng, khối lượng cổ phiếu, gồm cả khớp lệnh lẫn thỏa thuận, mọi mã của sàn (cả quỹ ETF, chứng quyền).
-- Sàn ghi đúng như nguồn (HOSE, HNX, UPCOM); gộp HNX vào HSX chỉ làm lúc hiển thị. Không có số thì không có dòng, không bao giờ ghi 0.
create table if not exists public.foreign_flow (
  day date not null check (day >= date '2000-07-28'),
  ex  text not null check (ex in ('HOSE', 'HNX', 'UPCOM')),
  src text not null check (src in ('fiin', 'vnd')),
  bv  bigint not null check (bv >= 0),
  sv  bigint not null check (sv >= 0),
  bq  bigint check (bq >= 0),
  sq  bigint check (sq >= 0),
  at  timestamptz not null default now(),
  primary key (day, ex, src),
  check (bv + sv > 0)
);
create index if not exists foreign_flow_at on public.foreign_flow (at);
alter table public.foreign_flow enable row level security;
revoke all on public.foreign_flow from anon, authenticated;
grant select on public.foreign_flow to authenticated, service_role;
drop policy if exists "Tài khoản được mở Tổng quan đọc khối ngoại" on public.foreign_flow;
create policy "Tài khoản được mở Tổng quan đọc khối ngoại"
  on public.foreign_flow for select to authenticated
  using ((select public.has_page('overview')));

-- Tỷ lệ nước ngoài nắm của cả sàn, web tự cộng từ từng cổ phiếu (đường % ở nút HSX của thẻ Khối ngoại; cách cộng và các bẫy của nguồn: supabase/functions/vst-own/own.js). Không phải số của sở, của FiinPro.
-- held = số cổ phiếu nước ngoài nắm, shares = số cổ phiếu niêm yết, n = số mã cộng được. Có từ 30/08/2018 (nguồn VNDirect chỉ có từ đó). HNX ngừng giao dịch sau 23/12/2026, mã sang HOSE nên hai sàn luôn cộng chung lúc hiển thị.
create table if not exists public.foreign_own (
  day    date not null check (day >= date '2018-08-30'),
  ex     text not null check (ex in ('HOSE', 'HNX')),
  held   bigint not null check (held >= 0),
  shares bigint not null check (shares > 0),
  n      int not null,
  at     timestamptz not null default now(),
  primary key (day, ex),
  check (held <= shares)
);
create index if not exists foreign_own_at on public.foreign_own (at);
alter table public.foreign_own enable row level security;
revoke all on public.foreign_own from anon, authenticated;
grant select on public.foreign_own to authenticated, service_role;
drop policy if exists "Tài khoản được mở Tổng quan đọc tỷ lệ nước ngoài nắm" on public.foreign_own;
create policy "Tài khoản được mở Tổng quan đọc tỷ lệ nước ngoài nắm"
  on public.foreign_own for select to authenticated
  using ((select public.has_page('overview')));

-- Các phiên có dòng đổi sau p_after (null = tất cả), cũ → mới: { at, rows: [[ngày, HOSE mua, bán, HNX mua, bán, UPCOM mua, bán, nguồn]] }, triệu đồng, thiếu thì null;
-- nguồn = 3 chữ theo thứ tự sàn, f Fiin, v VNDirect, - thiếu; ô thứ chín = % nước ngoài nắm của HSX gồm HNX (bảng foreign_own bên dưới), null khi chưa có. Trình duyệt giữ bản cũ và chỉ xin phần mới.
-- Chọn nguồn: giữ Fiin cho thống nhất; chỉ lấy VNDirect khi Fiin không có số hoặc tổng mua + bán của Fiin dưới 75% VNDirect
-- (đối chiếu 2018–2026: đó đều là phiên Fiin thiếu hẳn một phần, chủ yếu UPCoM 2–6/2022 và phiên 15/09/2022; ngày thường hai nguồn khớp nhau).
create or replace function public.foreign_history(p_after timestamptz default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with d as (
    select day, ex,
      max(bv) filter (where src = 'fiin') fb, max(sv) filter (where src = 'fiin') fs,
      max(bv) filter (where src = 'vnd') vb, max(sv) filter (where src = 'vnd') vs, max(at) at
    from public.foreign_flow
    where p_after is null or day in (select f.day from public.foreign_flow f where f.at > p_after union select o.day from public.foreign_own o where o.at > p_after)
    group by day, ex
  ), p as (
    select day, ex, at, vb, vs, fb, fs, (fb is not null and (vb is null or (fb + fs) * 4 >= (vb + vs) * 3)) f from d
  ), q as (
    select day, ex, at, round((case when f then fb else vb end) / 1e6) b, round((case when f then fs else vs end) / 1e6) s, case when f then 'f' else 'v' end k from p
  ), w as (
    select day, max(at) at, round(sum(held) * 100 / nullif(sum(shares), 0), 3) own from public.foreign_own where ex in ('HOSE', 'HNX') group by day
  ), r as (
    select q.day, greatest(max(q.at), max(w.at)) at, jsonb_build_array(q.day,
      max(b) filter (where ex = 'HOSE'), max(s) filter (where ex = 'HOSE'),
      max(b) filter (where ex = 'HNX'), max(s) filter (where ex = 'HNX'),
      max(b) filter (where ex = 'UPCOM'), max(s) filter (where ex = 'UPCOM'),
      coalesce(max(k) filter (where ex = 'HOSE'), '-') || coalesce(max(k) filter (where ex = 'HNX'), '-') || coalesce(max(k) filter (where ex = 'UPCOM'), '-'), max(w.own)) j
    from q left join w on w.day = q.day group by q.day
  )
  select jsonb_build_object('at', max(at), 'rows', coalesce(jsonb_agg(j order by day), '[]'::jsonb)) from r;
$$;
revoke execute on function public.foreign_history(timestamptz) from public, anon;
grant execute on function public.foreign_history(timestamptz) to authenticated, service_role;

-- Nạp số từ file Fiin (đã nạp xong 30/12/2026, web không còn nút nạp; hàm giữ lại phòng khi cần): p_rows = [[ngày, sàn, mua, bán, KL mua, KL bán], …] (đồng, cổ phiếu), tối đa 6.000 dòng một lượt. Trùng ngày với lần trước thì chỉ dòng khác số mới được ghi lại;
-- dòng không có số, ngày chưa hết phiên thì bỏ. Trả { added, changed, same, skipped }.
create or replace function public.foreign_import(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t timestamp := now() at time zone 'Asia/Ho_Chi_Minh';
  last_day date;
  n_in int; n_ok int; n_add int; n_chg int;
begin
  if not public.is_admin() then raise exception 'Chỉ quản trị viên được nạp số liệu.' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 6000 then
    raise exception 'Số liệu gửi lên không đúng dạng.' using errcode = '22023';
  end if;
  last_day := case when t::time >= time '16:00' then t::date else t::date - 1 end;
  n_in := jsonb_array_length(p_rows);
  with r as (
    select distinct on (day, ex) day, ex, bv, sv, bq, sq from (
      select (x ->> 0)::date as day, x ->> 1 as ex, round((x ->> 2)::numeric)::bigint as bv, round((x ->> 3)::numeric)::bigint as sv,
        round((x ->> 4)::numeric)::bigint as bq, round((x ->> 5)::numeric)::bigint as sq
      from jsonb_array_elements(p_rows) x) a
    where day <= last_day and bv >= 0 and sv >= 0 and bv + sv > 0
    order by day, ex
  ), w as (
    insert into public.foreign_flow as f (day, ex, src, bv, sv, bq, sq, at)
      select day, ex, 'fiin', bv, sv, bq, sq, clock_timestamp() from r
      on conflict (day, ex, src) do update set bv = excluded.bv, sv = excluded.sv, bq = excluded.bq, sq = excluded.sq, at = excluded.at
        where (f.bv, f.sv, f.bq, f.sq) is distinct from (excluded.bv, excluded.sv, excluded.bq, excluded.sq)
      returning (xmax = 0) as fresh
  )
  select (select count(*) from r), count(*) filter (where fresh), count(*) filter (where not fresh) into n_ok, n_add, n_chg from w;
  return jsonb_build_object('added', n_add, 'changed', n_chg, 'same', n_ok - n_add - n_chg, 'skipped', n_in - n_ok);
end;
$$;
revoke execute on function public.foreign_import(jsonb) from public, anon;
grant execute on function public.foreign_import(jsonb) to authenticated;

-- Lịch tự lấy VNDirect: một dòng trạng thái. req = lệnh đang chờ trả lời (pg_net chạy nền, trả lời đọc ở lượt sau).
create table if not exists public.foreign_job (
  id    int primary key default 1 check (id = 1),
  req   bigint,
  sent  timestamptz,
  ok_at timestamptz,
  fails int not null default 0,
  note  text
);
insert into public.foreign_job (id) values (1) on conflict do nothing;
alter table public.foreign_job enable row level security;
revoke all on public.foreign_job from anon, authenticated;

-- Đọc một trả lời của VNDirect ({ data: [{ code, tradingDate, buyVal, sellVal, buyVol, sellVol }] }) vào bảng, trả số dòng mới hoặc đổi. VNINDEX = cả sàn HOSE.
-- Dòng toàn 0 là nguồn chưa có số nên bỏ; số hôm nay chỉ nhận từ 16:00 vì trước đó còn chạy; nguồn sửa số cũ thì ghi đè.
create or replace function public.foreign_take(p_body jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  t timestamp := now() at time zone 'Asia/Ho_Chi_Minh';
  n int;
begin
  if jsonb_typeof(p_body -> 'data') is distinct from 'array' then raise exception 'VNDirect trả về không đúng dạng'; end if;
  insert into public.foreign_flow as f (day, ex, src, bv, sv, bq, sq, at)
    select distinct on (day, ex) day, ex, 'vnd', bv, sv, bq, sq, clock_timestamp() from (
      select (x ->> 'tradingDate')::date as day, case x ->> 'code' when 'VNINDEX' then 'HOSE' when 'HNX' then 'HNX' when 'UPCOM' then 'UPCOM' end as ex,
        round((x ->> 'buyVal')::numeric)::bigint as bv, round((x ->> 'sellVal')::numeric)::bigint as sv,
        round((x ->> 'buyVol')::numeric)::bigint as bq, round((x ->> 'sellVol')::numeric)::bigint as sq
      from jsonb_array_elements(p_body -> 'data') x) a
    where ex is not null and bv >= 0 and sv >= 0 and bv + sv > 0 and extract(isodow from day) < 6
      and day <= case when t::time >= time '16:00' then t::date else t::date - 1 end
    order by day, ex
    on conflict (day, ex, src) do update set bv = excluded.bv, sv = excluded.sv, bq = excluded.bq, sq = excluded.sq, at = excluded.at
      where (f.bv, f.sv, f.bq, f.sq) is distinct from (excluded.bv, excluded.sv, excluded.bq, excluded.sq);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Chạy 5 phút một lượt 16:00–22:55 ngày thường: đọc trả lời của lượt trước, rồi hỏi tiếp nếu tới hạn (chưa có phiên hôm nay: 10 phút, sau 19:00 30 phút vì có thể là ngày nghỉ; đã có: 60 phút, vì nguồn còn chốt lại).
-- Mỗi lần xin lại 45 ngày gần nhất, hoặc từ phiên cuối đang có nếu nghỉ lâu hơn, nên lỡ bao nhiêu phiên cũng tự bù; bảng còn trống thì lấy từ đầu (VNDirect có từ 30/08/2018).
create or replace function public.foreign_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t timestamp := now() at time zone 'Asia/Ho_Chi_Minh';
  j public.foreign_job;
  r record;
  n int;
  from_day date;
  have boolean;
begin
  select * into j from public.foreign_job where id = 1 for update skip locked;
  if not found then return; end if;
  if j.req is not null then
    select status_code, content, error_msg, timed_out into r from net._http_response where id = j.req;
    if found then
      begin
        if r.status_code is distinct from 200 then raise exception 'VNDirect trả lời %', coalesce(r.status_code::text, r.error_msg, 'quá giờ'); end if;
        n := public.foreign_take(r.content::jsonb);
        update public.foreign_job set req = null, ok_at = now(), fails = 0, note = n || ' dòng mới hoặc đổi' where id = 1 returning * into j;
      exception when others then
        update public.foreign_job set req = null, fails = fails + 1, note = left(sqlerrm, 200) where id = 1 returning * into j;
      end;
    elsif j.sent < now() - interval '4 minutes' then
      update public.foreign_job set req = null, fails = fails + 1, note = 'Không thấy trả lời' where id = 1 returning * into j;
    else
      return;
    end if;
  end if;
  have := exists (select 1 from public.foreign_flow where day = t::date and ex = 'HOSE' and src = 'vnd');
  if j.sent is not null and j.fails = 0 and j.sent > now() - (case when have then 58 when t::time >= time '19:00' then 28 else 8 end) * interval '1 minute' then return; end if;
  select max(day) into from_day from public.foreign_flow where src = 'vnd' and ex = 'HOSE';
  from_day := least(coalesce(from_day, date '2018-08-30'), t::date - 45);
  update public.foreign_job set sent = now(), req = net.http_get(
    url := (case when j.fails % 2 = 0 then 'https://api-finfo.vndirect.com.vn' else 'https://finfo-api.vndirect.com.vn' end)
      || '/v4/foreigns?q=code:VNINDEX,HNX,UPCOM~tradingDate:gte:' || from_day || '&sort=tradingDate&size=' || ((t::date - from_day) * 3 + 30)
      || '&fields=code,tradingDate,buyVol,sellVol,buyVal,sellVal',
    headers := '{"Accept":"application/json","User-Agent":"Mozilla/5.0"}'::jsonb,
    timeout_milliseconds := 60000) where id = 1;
end;
$$;

-- Tình trạng cho khối nạp file ở trang Quản trị: mỗi sàn có số từ ngày nào tới ngày nào theo từng nguồn, lần lấy gần nhất.
create or replace function public.foreign_info()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Không có quyền.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'src', (select coalesce(jsonb_agg(to_jsonb(a) order by a.ex, a.src), '[]'::jsonb) from (select ex, src, min(day) lo, max(day) hi, count(*) n from public.foreign_flow group by ex, src) a),
    'job', (select jsonb_build_object('ok_at', ok_at, 'sent', sent, 'fails', fails, 'note', note) from public.foreign_job where id = 1));
end;
$$;

revoke execute on function public.foreign_take(jsonb) from public, anon, authenticated;
revoke execute on function public.foreign_tick() from public, anon, authenticated;
revoke execute on function public.foreign_info() from public, anon;
grant execute on function public.foreign_info() to authenticated;

select cron.schedule('foreign-daily', '*/5 9-15 * * 1-5', 'select public.foreign_tick()');

-- 24. Lịch thêm mỗi phiên một dòng vào foreign_own --
-- day, state = phiên cuối đã cộng và số của từng mã ở phiên đó { mã: [room tối đa, nắm, niêm yết] }; phiên sau cộng tiếp từ đây (mã nguồn ngừng ghi thì giữ tỷ lệ cũ). Bảng trống thì không tự chạy: phải nạp lịch sử trước.
create table if not exists public.foreign_own_job (
  id    int primary key default 1 check (id = 1),
  day   date,
  state jsonb,
  req   bigint,
  ask   date,
  sent  timestamptz,
  ok_at timestamptz,
  fails int not null default 0,
  note  text
);
insert into public.foreign_own_job (id) values (1) on conflict do nothing;
alter table public.foreign_own_job enable row level security;
revoke all on public.foreign_own_job from anon, authenticated;

-- 5 phút một lượt 18:00–22:55 ngày thường: đọc trả lời lượt trước rồi hỏi phiên kế tiếp (theo các phiên foreign_flow đã có) → mỗi lượt một phiên, lỡ bao nhiêu phiên cũng tự bù.
-- Phép tính ở edge function vst-own (gọi bằng mã daily_job_token trong Vault). Tổng lệch bất thường (tỷ lệ đổi quá 1 điểm, số mã hụt quá 5%) thì không ghi.
create or replace function public.foreign_own_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.foreign_own_job;
  r record;
  b jsonb;
  was numeric; now_pct numeric; was_n int; now_n int;
  nxt date;
begin
  select * into j from public.foreign_own_job where id = 1 for update skip locked;
  if not found or j.day is null or j.state is null then return; end if;
  if j.req is not null then
    select status_code, content, error_msg into r from net._http_response where id = j.req;
    if found then
      begin
        if r.status_code is distinct from 200 then raise exception 'vst-own trả lời %', coalesce(r.status_code::text, r.error_msg, 'quá giờ'); end if;
        b := r.content::jsonb;
        if b ? 'wait' then raise exception '%', b ->> 'wait'; end if;
        select sum(held)::numeric / sum(shares) * 100, sum(n) into was, was_n from public.foreign_own where day = j.day;
        now_pct := ((b #>> '{r,HOSE,0}')::numeric + (b #>> '{r,HNX,0}')::numeric) / nullif((b #>> '{r,HOSE,1}')::numeric + (b #>> '{r,HNX,1}')::numeric, 0) * 100;
        now_n := (b #>> '{r,HOSE,2}')::int + (b #>> '{r,HNX,2}')::int;
        if now_pct is null or abs(now_pct - was) > 1 or now_n < was_n * 0.95 then raise exception 'số phiên % lệch bất thường: % (% mã) so với % (% mã)', j.ask, round(now_pct, 2), now_n, round(was, 2), was_n; end if;
        insert into public.foreign_own as f (day, ex, held, shares, n)
          select j.ask, e.key, (e.value ->> 0)::bigint, (e.value ->> 1)::bigint, (e.value ->> 2)::int from jsonb_each(b -> 'r') e where (e.value ->> 1)::bigint > 0
          on conflict (day, ex) do update set held = excluded.held, shares = excluded.shares, n = excluded.n, at = now();
        update public.foreign_own_job set req = null, day = j.ask, state = b -> 's', ok_at = now(), fails = 0, note = 'phiên ' || j.ask || ': ' || round(now_pct, 3) || '%, ' || now_n || ' mã' where id = 1 returning * into j;
      exception when others then
        update public.foreign_own_job set req = null, fails = fails + 1, note = left(sqlerrm, 200) where id = 1 returning * into j;
      end;
    elsif j.sent < now() - interval '4 minutes' then
      update public.foreign_own_job set req = null, fails = fails + 1, note = 'Không thấy trả lời' where id = 1 returning * into j;
    else
      return;
    end if;
  end if;
  select min(day) into nxt from public.foreign_flow where ex = 'HOSE' and src = 'vnd' and day > j.day;
  if nxt is null or (j.fails > 3 and j.sent > now() - interval '28 minutes') then return; end if;
  update public.foreign_own_job set sent = now(), ask = nxt, req = net.http_post(
    url := 'https://vrotlzkbcedsodbvhbqn.supabase.co/functions/v1/vst-own',
    body := jsonb_build_object('day', nxt, 'state', j.state),
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-daily-job', (select decrypted_secret from vault.decrypted_secrets where name = 'daily_job_token')),
    timeout_milliseconds := 60000) where id = 1;
end;
$$;
revoke execute on function public.foreign_own_tick() from public, anon, authenticated;

select cron.schedule('foreign-own', '*/5 11-15 * * 1-5', 'select public.foreign_own_tick()');
