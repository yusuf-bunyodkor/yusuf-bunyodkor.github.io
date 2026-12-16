// Ключи проекта Supabase (Project Settings → API). Оба значения публичные: права проверяет база.
// Сюда НЕЛЬЗЯ вставлять ключ service_role / secret.
export const SUPABASE_URL = '';
export const SUPABASE_KEY = '';   // publishable key (sb_publishable_… или anon)

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
// Пока ключей нет: на своём компьютере работает демо (данные только в этом браузере), в интернете — заглушка.
export const mode = configured ? 'live' : local ? 'demo' : 'off';
