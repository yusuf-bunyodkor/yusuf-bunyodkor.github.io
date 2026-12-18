-- ============================================================
-- Письма без паролей и секретов. Выполнить после schema.sql, повторный запуск безопасен.
--
-- База кладёт письмо в private.outbox под случайным одноразовым номером и сообщает скрипту
-- (docs/mail-script.gs) только этот номер. Скрипт забирает письмо через take_mail, и оно сразу
-- удаляется. Чужой человек номер угадать не может, поэтому отправить или прочитать ничего не выйдет.
-- ============================================================
create table if not exists private.outbox (
  id         uuid primary key default gen_random_uuid(),
  recipient  text not null,
  subject    text not null,
  body       text not null,
  created_at timestamptz not null default now()
);
alter table private.outbox enable row level security;

-- Журнал отправленного (outbox очищается при отправке, поэтому счёт ведётся здесь).
create table if not exists private.mail_log (
  id         bigint generated always as identity primary key,
  to_addr    text not null,
  created_at timestamptz not null default now()
);
alter table private.mail_log enable row level security;
create index if not exists mail_log_time on private.mail_log(created_at);

-- Раньше notify ничего не возвращала; теперь возвращает true/false (отправлено или нет)
do $$ begin
  if exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.notify(text,text,text)') and p.prorettype = 'void'::regtype) then
    drop function private.notify(text, text, text);
  end if;
end $$;
create or replace function private.notify(recipient text, subject text, body text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare url text; mail_id uuid; addr text := lower(btrim(recipient));
begin
  select s.value into url from private.settings s where s.key = 'mail_url';
  if url is null or recipient is null then return null; end if;   -- null: почта не настроена или сбой; false: слишком часто
  delete from private.outbox o where o.created_at < now() - interval '1 day';
  delete from private.mail_log g where g.created_at < now() - interval '2 days';
  -- защита от рассылки: не больше 60 писем в час всего и 5 в час на один адрес (лимит Apps Script ~100 в день).
  -- Письма администраторам (новые заявки) не ограничиваются, чтобы поток регистраций их не вытеснил.
  if not exists (select 1 from private.admins a where a.email = addr)
     and ((select count(*) from private.mail_log g where g.created_at > now() - interval '1 hour') >= 60
       or (select count(*) from private.mail_log g where g.created_at > now() - interval '1 hour' and g.to_addr = addr) >= 5) then
    return false;
  end if;
  insert into private.mail_log(to_addr) values (addr);
  insert into private.outbox(recipient, subject, body) values (notify.recipient, notify.subject, notify.body) returning id into mail_id;
  perform net.http_post(url := url, body := jsonb_build_object('id', mail_id));
  return true;
exception when others then
  raise warning 'notify failed: %', sqlerrm;   -- письмо не должно ломать заявку
  return null;
end $$;
revoke all on function private.notify(text, text, text) from public;

create or replace function public.take_mail(p_id uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$
  with m as (delete from private.outbox where id = p_id and created_at > now() - interval '1 hour' returning *)
  select jsonb_build_object('to', recipient, 'subject', subject, 'body', body) from m
$$;
revoke all on function public.take_mail(uuid) from public;
grant execute on function public.take_mail(uuid) to anon;

-- Письма входа (подтверждение почты, новый пароль): Supabase вызывает эту функцию вместо своей почты.
-- Включается в Authentication → Auth Hooks → Send Email → Postgres → public.send_auth_email
create or replace function public.send_auth_email(event jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  d jsonb := event -> 'email_data';
  act text := d ->> 'email_action_type';
  base text; link text; sent boolean;
begin
  -- сайт отправляет только два вида писем; остальные (смена почты, вход по ссылке…) не нужны
  if act is null or act not in ('signup','recovery') then
    return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'not supported'));
  end if;
  select value into base from private.settings where key = 'api_url';
  if base is null or not exists (select 1 from private.settings where key = 'mail_url') then
    return jsonb_build_object('error', jsonb_build_object('http_code', 500, 'message', 'mail not configured'));
  end if;
  link := base || '/auth/v1/verify?token=' || (d ->> 'token_hash') || '&type=' || act
       || '&redirect_to=' || replace(replace(replace(coalesce(d ->> 'redirect_to', ''), '%', '%25'), '&', '%26'), '#', '%23');
  if act = 'recovery' then
    sent := private.notify(event -> 'user' ->> 'email', 'Новый пароль / Рамзи нав',
      E'Чтобы задать новый пароль, откройте ссылку:\nБарои гузоштани рамзи нав истинодро кушоед:\n\n' || link ||
      E'\n\nЕсли вы этого не просили, ничего не делайте.\nАгар шумо инро нахоста бошед, ҳеҷ коре накунед.');
  else
    sent := private.notify(event -> 'user' ->> 'email', 'Подтвердите почту / Почтаро тасдиқ кунед',
      E'Чтобы завершить регистрацию в каталоге недвижимости, откройте ссылку:\nБарои анҷоми бақайдгирӣ истинодро кушоед:\n\n' || link ||
      E'\n\nЕсли вы не регистрировались, ничего не делайте.\nАгар шумо бақайд нагирифта бошед, ҳеҷ коре накунед.');
  end if;
  -- письмо не ушло (слишком часто) — сайт покажет «повторите чуть позже»
  if sent is null then
    return jsonb_build_object('error', jsonb_build_object('http_code', 500, 'message', 'mail failed'));
  elsif not sent then
    return jsonb_build_object('error', jsonb_build_object('http_code', 429, 'message', 'rate limited, try again later'));
  end if;
  return '{}'::jsonb;
end $$;
revoke all on function public.send_auth_email(jsonb) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.send_auth_email(jsonb) to supabase_auth_admin;
  end if;
end $$;
delete from private.settings where key = 'mail_secret';
