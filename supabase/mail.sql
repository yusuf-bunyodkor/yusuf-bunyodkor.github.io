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

create or replace function private.notify(recipient text, subject text, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare url text; mail_id uuid;
begin
  select s.value into url from private.settings s where s.key = 'mail_url';
  if url is null or recipient is null then return; end if;
  delete from private.outbox o where o.created_at < now() - interval '1 day';
  insert into private.outbox(recipient, subject, body) values (notify.recipient, notify.subject, notify.body) returning id into mail_id;
  perform net.http_post(url := url, body := jsonb_build_object('id', mail_id));
exception when others then
  raise warning 'notify failed: %', sqlerrm;   -- письмо не должно ломать заявку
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
  base text; link text;
begin
  select value into base from private.settings where key = 'api_url';
  link := base || '/auth/v1/verify?token=' || (d ->> 'token_hash') || '&type=' || act
       || '&redirect_to=' || replace(replace(replace(coalesce(d ->> 'redirect_to', ''), '%', '%25'), '&', '%26'), '#', '%23');
  if act = 'recovery' then
    perform private.notify(event -> 'user' ->> 'email', 'Новый пароль / Рамзи нав',
      E'Чтобы задать новый пароль, откройте ссылку:\nБарои гузоштани рамзи нав истинодро кушоед:\n\n' || link ||
      E'\n\nЕсли вы этого не просили, ничего не делайте.\nАгар шумо инро нахоста бошед, ҳеҷ коре накунед.');
  else
    perform private.notify(event -> 'user' ->> 'email', 'Подтвердите почту / Почтаро тасдиқ кунед',
      E'Чтобы завершить регистрацию в каталоге недвижимости, откройте ссылку:\nБарои анҷоми бақайдгирӣ истинодро кушоед:\n\n' || link ||
      E'\n\nЕсли вы не регистрировались, ничего не делайте.\nАгар шумо бақайд нагирифта бошед, ҳеҷ коре накунед.');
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
