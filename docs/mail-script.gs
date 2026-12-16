// Google Apps Script: отправляет письма каталога с почты, под которой он создан.
// Секретов здесь нет: скрипт получает одноразовый номер и забирает по нему письмо из базы.
const API = 'https://xtobucqljkrnrzpyzauy.supabase.co/rest/v1/rpc/take_mail';
const KEY = 'sb_publishable_8eS3Rvc5Naog6JI1AD6N9w_Sv5mDwxu'; // публичный ключ, он же на сайте

function doPost(e) {
  const id = String(JSON.parse(e.postData.contents).id);
  if (!/^[0-9a-f-]{36}$/.test(id)) return ContentService.createTextOutput('no');
  const r = UrlFetchApp.fetch(API, { method: 'post', contentType: 'application/json', headers: { apikey: KEY }, payload: JSON.stringify({ p_id: id }) });
  const m = JSON.parse(r.getContentText());
  if (!m) return ContentService.createTextOutput('no');
  MailApp.sendEmail({ to: m.to, subject: m.subject, body: m.body, name: 'Каталог недвижимости' });
  return ContentService.createTextOutput('ok');
}

// Запустите один раз вручную: Google попросит разрешение, и вам придёт тестовое письмо.
function test() {
  UrlFetchApp.fetch(API, { method: 'post', contentType: 'application/json', headers: { apikey: KEY }, payload: JSON.stringify({ p_id: Utilities.getUuid() }) });
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Каталог: проверка', 'Письма работают.');
}
