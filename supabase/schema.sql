-- ============================================================
-- Каталог недвижимости: схема базы для Supabase.
-- Выполнить один раз: Supabase → SQL Editor → вставить файл целиком → Run.
-- Повторный запуск безопасен. После него выполнить mail.sql (письма) и setup.sql (почта админа).
--
-- Кто что может:
--   гость     — смотреть каталог, фильтровать, видеть номер продавца, звонить
--   вошедший  — то же + отправить заявку на доступ продавца
--   продавец  — (после одобрения) публиковать и править только СВОИ объекты
--   админ     — одобрять, отклонять, банить, скрывать и удалять объекты
-- Все права проверяет база, а не страница: обойти их через браузер нельзя.
-- ============================================================

create schema if not exists private;
revoke all on schema private from public;
create extension if not exists pg_net;

-- ---------- служебные таблицы (через сайт недоступны) ----------
create table if not exists private.admins   (email text primary key check (email = lower(email)));
create table if not exists private.settings (key text primary key, value text not null);

-- ---------- профили ----------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text not null default '' check (char_length(full_name) <= 80),
  phone         text check (phone ~ '^\+[0-9]{9,15}$'),
  seller_status text not null default 'none' check (seller_status in ('none','pending','approved','rejected','banned')),
  seller_note   text check (char_length(seller_note) <= 500),
  created_at    timestamptz not null default now()
);
-- профиль у каждого, кто уже зарегистрирован (на случай, если кто-то пришёл до появления триггера)
insert into public.profiles(id) select id from auth.users on conflict do nothing;

-- ---------- заявки на доступ продавца ----------
create table if not exists public.seller_requests (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  city       text not null check (char_length(city) between 2 and 60),
  about      text not null check (char_length(about) between 10 and 1000),
  status     text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index if not exists one_pending_request on public.seller_requests(user_id) where status = 'pending';

-- ---------- объекты ----------
create table if not exists public.listings (
  id           uuid primary key default gen_random_uuid(),
  seller_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  deal         text not null check (deal in ('sale','rent')),
  kind         text not null check (kind in ('apartment','house','commercial','land','garage')),
  title        text not null check (char_length(title) between 5 and 90),
  description  text not null check (char_length(description) between 20 and 4000),
  title_ru     text check (char_length(title_ru) between 5 and 90),             -- русская версия автотекста
  description_ru text check (char_length(description_ru) between 20 and 4000),
  city        text not null check (char_length(city) between 2 and 60),
  address      text check (char_length(address) <= 160),
  price        numeric(14,2) not null check (price > 0),
  currency     text not null check (currency in ('TJS','USD')),
  price_period text check (price_period in ('month','day')),
  rooms        smallint check (rooms between 1 and 50),
  area         numeric(10,2) not null check (area > 0),
  floor        smallint check (floor between -3 and 200),
  floors_total smallint check (floors_total between 1 and 200),
  condition    text check (condition in ('new','renovated','normal','shell')),
  photos       text[] not null constraint photos_count check (cardinality(photos) between 1 and 20),
  status       text not null default 'active' check (status in ('active','archived','blocked')),
  price_tjs    numeric(16,2) not null default 0,
  search       text generated always as (translate(lower(title || ' ' || coalesce(title_ru,'') || ' ' || description || ' ' || coalesce(description_ru,'') || ' ' || city || ' ' || coalesce(address,'')), 'ҳҷӣӯқғё', 'хчиукге')) stored,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint rent_has_period check ((deal = 'rent') = (price_period is not null)),
  constraint floor_in_house  check (floor is null or floors_total is null or floor <= floors_total)
);
-- удобства: только из этого списка, подписи на двух языках лежат в catalog/js/i18n.js
alter table public.listings add column if not exists features text[] not null default '{}';
alter table public.listings drop constraint if exists known_features;
alter table public.listings add constraint known_features check (cardinality(features) <= 40 and features <@ array[
  'balcony','lift','parking','security','furniture','appliances','heating','ac','internet','hotwater','gas','water','power','bath2','view','yard','garden','entrance','showcase','road','fence',
  'school','kinder','market','clinic','park','transport','docs','installment','bargain','exchange','longterm','family']);

-- обновление базы, созданной прошлой версией файла (на новой базе ничего не меняет)
alter table public.listings add column if not exists title_ru text check (char_length(title_ru) between 5 and 90);
alter table public.listings add column if not exists description_ru text check (char_length(description_ru) between 20 and 4000);
drop view if exists public.catalog;   -- зависит от поля search; создаётся заново ниже
do $$
declare c record;
begin
  -- поиск: русский текст + без учёта регистра и таджикских букв (ҳ=х, ҷ=ч, ӣ=и, ӯ=у, қ=к, ғ=г, ё=е)
  if not exists (select 1 from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                 where a.attrelid = 'public.listings'::regclass and a.attname = 'search'
                   and pg_get_expr(d.adbin, d.adrelid) like '%title_ru%') then
    alter table public.listings drop column if exists search;
    alter table public.listings add column search text generated always as (translate(lower(title || ' ' || coalesce(title_ru,'') || ' ' || description || ' ' || coalesce(description_ru,'') || ' ' || city || ' ' || coalesce(address,'')), 'ҳҷӣӯқғё', 'хчиукге')) stored;
  end if;
  -- фото: не больше 20 на объект (старое правило без имени заменяется на photos_count)
  for c in select conname from pg_constraint
           where conrelid = 'public.listings'::regclass and contype = 'c' and conname <> 'photos_count'
             and pg_get_constraintdef(oid) like '%cardinality(photos)%' loop
    execute format('alter table public.listings drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.listings'::regclass and conname = 'photos_count') then
    -- not valid: старые объекты с 21–30 фото не ломаются, правило действует для новых записей и правок
    alter table public.listings add constraint photos_count check (cardinality(photos) between 1 and 20) not valid;
    begin
      alter table public.listings validate constraint photos_count;
    exception when check_violation then null;
    end;
  end if;
end $$;
create index if not exists listings_feed   on public.listings(status, created_at desc);
create index if not exists listings_seller on public.listings(seller_id);

-- ---------- функции-проверки ----------
-- Админ = почта из private.admins И вход именно через Google (пароль для админа не подходит).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join private.admins a on a.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  ) and coalesce(auth.jwt() -> 'amr' @> '[{"method":"oauth"}]'::jsonb, false)
$$;

create or replace function public.can_sell() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.seller_status = 'approved' and p.phone is not null)
$$;

-- Не больше 800 файлов фото у одного продавца (вместе с уменьшенными копиями).
create or replace function public.photo_room() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 800 from storage.objects o
  where o.bucket_id = 'listings' and left(o.name, 37) = auth.uid()::text || '/'
$$;

-- Курс для сравнения цен в разных валютах (меняется здесь, в одном месте).
create or replace function public.usd_rate() returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select value::numeric from private.settings where key = 'usd_rate'), 9.3)
$$;

-- Письма: private.notify создаётся в mail.sql. Его нужно выполнить сразу после этого файла.

-- ---------- триггеры ----------
create or replace function private.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ph text := regexp_replace(coalesce(new.raw_user_meta_data ->> 'phone', ''), '[^0-9+]', '', 'g');
begin
  insert into public.profiles(id, full_name, phone) values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 80),
    case when ph ~ '^\+[0-9]{9,15}$' then ph end
  ) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_new_user on auth.users;
create trigger on_new_user after insert on auth.users for each row execute function private.on_new_user();

create or replace function private.listing_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p text;
begin
  if tg_op = 'UPDATE' then
    new.seller_id := old.seller_id;
    new.created_at := old.created_at;
    if new.status is distinct from old.status and 'blocked' in (new.status, old.status) and not public.is_admin() then
      raise exception 'only_admin_can_block';
    end if;
  else
    if new.status = 'blocked' then raise exception 'only_admin_can_block'; end if;
    if not public.is_admin() then           -- защита от спама: не больше 50 объектов и 10 в сутки
      if (select count(*) from public.listings where seller_id = new.seller_id) >= 50 then
        raise exception 'too_many_listings';
      end if;
      if (select count(*) from public.listings where seller_id = new.seller_id and created_at > now() - interval '24 hours') >= 10 then
        raise exception 'too_fast';
      end if;
    end if;
  end if;
  foreach p in array new.photos loop        -- фото только из папки этого продавца
    if tg_op = 'UPDATE' and p = any(old.photos) then continue; end if;   -- уже проверенные не трогаем
    if p !~ ('^' || new.seller_id::text || '/[A-Za-z0-9_-]+\.(webp|jpg|jpeg)$') then
      raise exception 'bad_photo_path';
    end if;
  end loop;
  new.updated_at := now();
  new.price_tjs := case new.currency when 'USD' then new.price * public.usd_rate() else new.price end;
  return new;
end $$;
drop trigger if exists listing_guard on public.listings;
create trigger listing_guard before insert or update on public.listings for each row execute function private.listing_guard();

-- Одобренный продавец не может стереть телефон: по нему покупатели звонят.
-- (Админ при этом может забанить или отклонить такого продавца.)
create or replace function private.profile_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.seller_status = 'approved' and new.seller_status = 'approved' and new.phone is null then
    raise exception 'phone_required';
  end if;
  return new;
end $$;
drop trigger if exists profile_guard on public.profiles;
create trigger profile_guard before update on public.profiles for each row execute function private.profile_guard();

-- ---------- действия ----------
create or replace function public.request_seller(p_city text, p_about text) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles; mail text; adm text; site text;
begin
  select * into me from public.profiles where id = auth.uid() for update;
  if me.id is null then raise exception 'not_signed_in'; end if;
  if me.seller_status in ('pending','approved','banned') then raise exception 'request_not_allowed'; end if;
  if me.phone is null or char_length(btrim(me.full_name)) < 2 then raise exception 'profile_incomplete'; end if;
  if exists (select 1 from public.seller_requests where user_id = me.id and created_at > now() - interval '24 hours') then
    raise exception 'request_too_soon';
  end if;
  insert into public.seller_requests(user_id, city, about) values (me.id, btrim(p_city), btrim(p_about));
  update public.profiles set seller_status = 'pending', seller_note = null where id = me.id;

  select email into mail from auth.users where id = me.id;
  select value into site from private.settings where key = 'site_url';
  for adm in select email from private.admins loop
    perform private.notify(adm, 'Новая заявка продавца: ' || regexp_replace(me.full_name, '[\r\n]+', ' ', 'g'),
      E'Новый человек просит доступ продавца.\n\nИмя: ' || me.full_name || E'\nТелефон: ' || me.phone ||
      E'\nПочта: ' || coalesce(mail, '-') || E'\nГород: ' || btrim(p_city) || E'\n\nЧто планирует публиковать:\n' || btrim(p_about) ||
      E'\n\nОдобрить или отклонить: ' || coalesce(site, '') || '#/admin');
  end loop;
end $$;

create or replace function public.admin_set_seller(p_user uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare mail text; site text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_status not in ('approved','rejected','banned') then raise exception 'bad_status'; end if;
  if p_user = auth.uid() and p_status = 'banned' then raise exception 'cannot_ban_self'; end if;
  update public.profiles set seller_status = p_status, seller_note = nullif(btrim(p_note), '') where id = p_user;
  if not found then raise exception 'not_found'; end if;
  update public.seller_requests set decided_at = now(),
    status = case when p_status = 'approved' then 'approved' else 'rejected' end
    where user_id = p_user and status = 'pending';

  select email into mail from auth.users where id = p_user;
  select value into site from private.settings where key = 'site_url';
  -- письмо на двух языках: сначала по-русски, потом по-таджикски
  perform private.notify(mail,
    case p_status when 'approved' then 'Доступ продавца открыт / Дастрасии фурӯшанда кушода шуд'
                  when 'rejected' then 'Заявка продавца отклонена / Дархост рад шуд'
                  else 'Доступ продавца закрыт / Дастрасӣ баста шуд' end,
    case p_status
      when 'approved' then E'Здравствуйте! Ваша заявка одобрена, теперь вы можете публиковать недвижимость.\n\nДобавить объект: ' || coalesce(site, '') || E'#/new\n\n'
        || E'Салом! Дархости шумо тасдиқ шуд, акнун метавонед амволи ғайриманқул нашр кунед.\n\nИлова кардани объект: ' || coalesce(site, '') || '#/new'
      when 'rejected' then E'Здравствуйте! К сожалению, заявка на доступ продавца отклонена.\n\n'
        || 'Салом! Мутаассифона, дархости шумо барои дастрасии фурӯшанда рад шуд.'
      else E'Здравствуйте! Доступ продавца закрыт, ваши объекты скрыты из каталога.\n\n'
        || 'Салом! Дастрасии фурӯшанда баста шуд, объектҳои шумо аз каталог пинҳон карда шуданд.' end
    || coalesce(E'\n\nПричина / Сабаб: ' || nullif(btrim(p_note), ''), ''));
end $$;

create or replace function public.admin_people() returns table (
  id uuid, full_name text, phone text, email text, seller_status text, seller_note text,
  city text, about text, requested_at timestamptz, listings bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query
    select p.id, p.full_name, p.phone, u.email::text, p.seller_status, p.seller_note, r.city, r.about, r.created_at,
           (select count(*) from public.listings l where l.seller_id = p.id)
    from public.profiles p join auth.users u on u.id = p.id
    left join lateral (select * from public.seller_requests s where s.user_id = p.id order by s.created_at desc limit 1) r on true
    where p.seller_status <> 'none'
    order by r.created_at desc nulls last;
end $$;

-- ---------- каталог для всех ----------
-- Номера здесь нет: он открывается только внутри объекта (get_listing).
-- Объект без телефона продавца не показывается: покупателю некуда звонить.
drop view if exists public.catalog;
create view public.catalog as
  select l.id, l.deal, l.kind, l.title, l.description, l.title_ru, l.description_ru, l.city, l.address,
         l.price, l.currency, l.price_period, l.price_tjs, l.rooms, l.area, l.floor, l.floors_total, l.condition,
         l.photos, l.search, l.created_at, l.updated_at, p.full_name as seller_name
  from public.listings l join public.profiles p on p.id = l.seller_id
  where l.status = 'active' and p.seller_status = 'approved' and p.phone is not null;

create or replace function public.get_listing(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(l) - 'search' - 'price_tjs' || jsonb_build_object('seller_name', p.full_name, 'seller_phone', p.phone)
  from public.listings l join public.profiles p on p.id = l.seller_id
  where l.id = p_id and ((l.status = 'active' and p.seller_status = 'approved' and p.phone is not null)
                         or l.seller_id = auth.uid() or public.is_admin())
$$;

-- ---------- права ----------
alter table public.profiles        enable row level security;
alter table public.seller_requests enable row level security;
alter table public.listings        enable row level security;

revoke all on public.profiles, public.seller_requests, public.listings, public.catalog from anon, authenticated;
grant select on public.catalog to anon, authenticated;
grant select on public.profiles, public.listings to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
grant insert (deal, kind, title, description, title_ru, description_ru, city, address, price, currency, price_period, rooms, area, floor, floors_total, condition, photos, features, status) on public.listings to authenticated;
grant update (deal, kind, title, description, title_ru, description_ru, city, address, price, currency, price_period, rooms, area, floor, floors_total, condition, photos, features, status) on public.listings to authenticated;
grant delete on public.listings to authenticated;

drop policy if exists own_profile_read on public.profiles;
create policy own_profile_read on public.profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists own_profile_write on public.profiles;
create policy own_profile_write on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists listing_read on public.listings;
create policy listing_read on public.listings for select to authenticated using (seller_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists listing_add on public.listings;
create policy listing_add on public.listings for insert to authenticated with check (seller_id = (select auth.uid()) and (select public.can_sell()));
drop policy if exists listing_edit on public.listings;
create policy listing_edit on public.listings for update to authenticated
  using ((seller_id = (select auth.uid()) and (select public.can_sell())) or (select public.is_admin()))
  with check ((seller_id = (select auth.uid()) and (select public.can_sell())) or (select public.is_admin()));
drop policy if exists listing_delete on public.listings;
create policy listing_delete on public.listings for delete to authenticated using (seller_id = (select auth.uid()) or (select public.is_admin()));

revoke execute on function public.request_seller(text,text), public.admin_set_seller(uuid,text,text), public.admin_people() from public, anon;
grant  execute on function public.request_seller(text,text), public.admin_set_seller(uuid,text,text), public.admin_people() to authenticated;
grant  execute on function public.get_listing(uuid), public.usd_rate(), public.is_admin(), public.can_sell() to anon, authenticated;
revoke execute on function public.photo_room() from public, anon;
grant  execute on function public.photo_room() to authenticated;

-- ---------- хранилище фото ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listings', 'listings', true, 1572864, array['image/webp','image/jpeg'])   -- до 1,5 МБ, только webp и jpeg
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists listing_photos_add on storage.objects;
create policy listing_photos_add on storage.objects for insert to authenticated
  with check (bucket_id = 'listings' and (storage.foldername(name))[1] = (select auth.uid())::text
              and (select public.can_sell()) and (select public.photo_room()));
drop policy if exists listing_photos_read on storage.objects;
create policy listing_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'listings' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
drop policy if exists listing_photos_delete on storage.objects;
create policy listing_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'listings' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
