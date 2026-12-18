// Ключи проекта Supabase (Project Settings → API). Оба значения публичные: права проверяет база.
// Сюда НЕЛЬЗЯ вставлять ключ service_role / secret.
export const SUPABASE_URL = 'https://xtobucqljkrnrzpyzauy.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_8eS3Rvc5Naog6JI1AD6N9w_Sv5mDwxu';   // publishable key (sb_publishable_… или anon)

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
// Пока ключей нет: на своём компьютере работает демо (данные только в этом браузере), в интернете — заглушка.
// На своём компьютере всегда демо (база не трогается); ?live в адресе подключает настоящую базу.
const demo = local && !new URLSearchParams(location.search).has('live');
export const mode = configured && !demo ? 'live' : local ? 'demo' : 'off';
