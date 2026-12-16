# Подключение каталога

Делается один раз. Всё бесплатно. Входите везде под почтой, на которую должны приходить заявки.
Пароли и секреты никому не отправляйте, в том числе в чат.

## 1. Supabase (база, вход, фото)
1. https://supabase.com → **Start your project** → создайте проект (регион Frankfurt).
2. **SQL Editor** → вставьте весь `supabase/schema.sql` → **Run**.
3. **Authentication → URL Configuration**
   - Site URL: `https://yusuf-bunyodkor.github.io/catalog/`
   - Redirect URLs: `https://yusuf-bunyodkor.github.io/catalog/**`
4. **Authentication → Sign In / Providers → Email**: «Confirm email» должно быть **включено**, минимальная длина пароля 8.

## 2. Вход через Google
1. https://console.cloud.google.com → новый проект → **Google Auth Platform**: название, почта, тип **External**, затем **Publish app**.
2. **Clients → Create client → Web application**
   - Authorized JavaScript origins: `https://yusuf-bunyodkor.github.io`
   - Authorized redirect URIs: адрес из Supabase (**Providers → Google → Callback URL**).
3. Client ID и Client Secret вставьте в Supabase → **Providers → Google** → включить → Save.

## 3. Письма (заявки и регистрация)
Паролей и секретов здесь нет: база передаёт скрипту одноразовый номер, скрипт забирает по нему письмо.
1. **SQL Editor** → выполните `supabase/mail.sql`.
2. https://script.google.com → новый проект → вставьте `docs/mail-script.gs` → сохраните.
3. Выберите функцию `test` → **Выполнить** → разрешите доступ. Должно прийти письмо «Каталог: проверка».
4. **Начать развертывание → Новое → Веб-приложение**: запуск от **моего имени**, доступ **Все** → скопируйте адрес `…/exec`.
5. Заполните `supabase/setup.sql` (почта админа и адрес) и выполните в **SQL Editor**.
6. **Authentication → Auth Hooks → Add hook → Send Email**: Postgres, схема `public`, функция `send_auth_email`. Без этого регистрация по почте не работает.

## 4. Ключи в сайт
Supabase → **Project Settings → API Keys**: Project URL и **publishable** key → в `catalog/js/config.js`.
Эти два значения публичные. Ключ `secret` / `service_role` в сайт вставлять нельзя.

## Как пользоваться
- Админ входит **только через Google** под почтой из `setup.sql`: в меню появится «Управление».
- Заявка → письмо → ссылка в письме → «Дать доступ» или «Отклонить». Ответ человеку уходит сам.
- «Забанить» сразу скрывает все объекты продавца и закрывает ему публикацию.

## Ограничения бесплатных тарифов
- Supabase: 1 ГБ фото (примерно 3 000–4 000 снимков); проект засыпает после недели без посещений, будится кнопкой в панели.
- Письма через Apps Script: около 100 в день.
