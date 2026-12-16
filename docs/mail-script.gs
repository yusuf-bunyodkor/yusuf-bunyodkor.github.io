// Google Apps Script: отправляет письма каталога с почты, под которой он создан.
// Придумайте длинный секрет и впишите его и сюда, и в supabase/setup.sql (mail_secret).
const SECRET = 'ВСТАВЬТЕ_СЕКРЕТ';

function doPost(e) {
  const m = JSON.parse(e.postData.contents);
  if (SECRET.length < 20 || m.secret !== SECRET) return ContentService.createTextOutput('no');
  MailApp.sendEmail({ to: String(m.to), subject: String(m.subject).slice(0, 200), body: String(m.body).slice(0, 5000), name: 'Каталог недвижимости' });
  return ContentService.createTextOutput('ok');
}

// Запустите один раз вручную: Google попросит разрешение на отправку, и вам придёт тестовое письмо.
function test() {
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Каталог: проверка', 'Письма работают.');
}
