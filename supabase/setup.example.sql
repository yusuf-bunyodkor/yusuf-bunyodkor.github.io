-- Выполнить ПОСЛЕ schema.sql и mail.sql. Скопируйте в setup.sql (он не попадает в git) и впишите свои значения.
insert into private.admins(email) values ('АДМИН@gmail.com') on conflict do nothing;
insert into private.settings(key, value) values
  ('site_url',    'https://yusuf-bunyodkor.github.io/catalog/'),
  ('usd_rate',    '9.3'),
  ('mail_url',    'https://script.google.com/macros/s/…/exec'),
  ('api_url',     'https://xtobucqljkrnrzpyzauy.supabase.co')
on conflict (key) do update set value = excluded.value;
