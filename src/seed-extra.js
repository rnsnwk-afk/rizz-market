'use strict';
// Adds lively demo discussions. Idempotent: skips threads whose title already exists,
// never deletes anything. Run: node --no-warnings src/seed-extra.js
const { one, run, tx, now } = require('./db');

const uid = (name) => (one('SELECT id FROM users WHERE username = ?', name) || {}).id;
const forumId = (re) => {
  const f = require('./db').all('SELECT id, title FROM forums').find((x) => re.test(x.title));
  return f && f.id;
};

// minutes ago -> unix time
const ago = (min) => now() - Math.round(min * 60);

const THREADS = [
  {
    forum: /флейм/i, author: 'Alice', at: 420, title: 'Ваш самый нелепый скам до того, как узнали про гарант?',
    body: 'Давайте честно. У меня было: перевела 500 ₽ «за ключ» прямо в личку, человек пропал через минуту.\n\nРасскажите свои истории — пусть новички учатся на наших ошибках.',
    replies: [
      ['buyer', 400, 'Покупал «аккаунт с инвентарём», получил пустой аккаунт и бан в личке. С тех пор только через кнопку «Купить».'],
      ['Bob_dev', 300, 'Классика: «давай без гаранта, сэкономим комиссию». Экономия вышла на всю сумму.'],
      ['KeyMaster', 160, 'У продавцов обратная беда: покупатель получил ключ и сделал возврат через банк. С холдом такое не прокатывает.'],
      ['seller', 35, '[quote=Bob_dev]давай без гаранта, сэкономим комиссию[/quote]\nЛучшая фраза-маркер скамера, сразу в чёрный список.'],
    ],
  },
  {
    forum: /игр/i, author: 'Nord_store', at: 600, title: 'Silksong — делимся впечатлениями (без спойлеров!)',
    body: 'Прошёл первые 10 часов. Сложность выше, чем в Hollow Knight, но боёвка ощущается намного живее.\n\nКто как? Спойлеры — только под [b]спойлер[/b].',
    replies: [
      ['Alice', 540, 'Музыка — отдельный восторг. Первый босс убил меня раз двадцать.'],
      ['pixel_shop', 380, 'Кому нужен ключ — в маркете есть дешевле, чем в Steam, ставлю на гарант.'],
      ['buyer', 210, '[spoiler=Про второй акт]Не ожидал, что карту будет так сложно найти. Ищите торговца у озера.[/spoiler]'],
      ['Bob_dev', 50, 'Играю на Steam Deck — 60 fps стабильно, рекомендую.'],
    ],
  },
  {
    forum: /гарант|арбитр/i, author: 'moder', at: 1500, title: 'Как открыть спор, чтобы его решили за час',
    body: '[b]Коротко:[/b] чем больше фактов — тем быстрее решение.\n\n1. Открывайте спор [b]до конца гарантии[/b] — кнопка на странице заказа.\n2. Опишите, что именно не так: ошибка при входе, неверные данные, не тот регион.\n3. Приложите скриншот (ссылкой).\n4. Не меняйте данные аккаунта до решения.\n\nПродавцам: отвечайте в чате заказа сразу — молчание мы считаем аргументом покупателя.',
    pinned: true,
    replies: [
      ['buyer', 1300, 'Сохранил, спасибо. А если продавец сам предложил вернуть деньги?'],
      ['moder', 1250, '[quote=buyer]А если продавец сам предложил вернуть деньги?[/quote]\nТогда продавец жмёт «Оформить возврат» — деньги вернутся сразу, спор закроется автоматически.'],
      ['KeyMaster', 700, 'Как продавец подтверждаю: на вопрос в чате лучше ответить сразу, споры почти не доходят до модераторов.'],
    ],
  },
  {
    forum: /помощ|вопрос/i, author: 'buyer', at: 95, title: 'Не вижу данные после покупки — что делать?',
    body: 'Купил ключ, деньги списались, а где сам ключ — не понимаю. Подскажите, куда смотреть?',
    replies: [
      ['moder', 80, 'Откройте меню (три полоски) → «Мои сделки» → нужный заказ. Данные лежат в блоке «Товар», там же кнопка «Скопировать».'],
      ['buyer', 70, 'Нашёл, всё работает. Спасибо за быстрый ответ!'],
    ],
  },
  {
    forum: /програм|код/i, author: 'Bob_dev', at: 260, title: 'Парсер цен Steam на Python — выкладываю скрипт',
    body: 'Собрал небольшой скрипт: следит за ценой игры и пишет в Telegram, когда она падает.\n[code]import requests\n\nAPP_ID = 1030300\nurl = f"https://store.steampowered.com/api/appdetails?appids={APP_ID}&cc=ru"\nprice = requests.get(url).json()[str(APP_ID)]["data"]["price_overview"]["final"] / 100\nprint(f"Сейчас: {price} ₽")[/code]\nДальше — cron раз в час и бот.',
    replies: [
      ['Nord_store', 230, 'Добавь задержки между запросами, иначе быстро получишь 429.'],
      ['Bob_dev', 120, 'Добавил паузы и кеш, обновлю шаблон в первом посте.'],
    ],
  },
  {
    forum: /фриланс/i, author: 'seller', at: 840, title: 'Ищу дизайнера: обложка и аватар для Telegram-канала',
    body: 'Канал про IT, 4 000+ подписчиков. Нужны обложка, аватар и шаблон для постов. Бюджет — обсуждаем, оплата через гарант (лот на маркете).',
    replies: [['Alice', 780, 'Делаю такое, примеры в профиле. Написала в ЛС.']],
  },
  {
    forum: /поиск/i, author: 'buyer', at: 180, title: 'Куплю Game Pass Ultimate на 12 месяцев',
    body: 'Ищу код или активацию на мой аккаунт, регион любой. Только через гарант.',
    replies: [['KeyMaster', 140, 'Сделаю лот под тебя сегодня вечером, загляни в маркет.']],
  },
  {
    forum: /отзыв/i, author: 'Alice', at: 55, title: 'KeyMaster — уже третья покупка, всё быстро',
    body: 'Брала Spotify, YouTube Premium и Netflix. Всё подключено за 10–15 минут, на вопросы отвечает сразу. Рекомендую.',
    replies: [['KeyMaster', 40, 'Спасибо за отзыв! Рад, что всё понравилось.']],
  },
];

let added = 0;
tx(() => {
  for (const th of THREADS) {
    if (one('SELECT 1 FROM threads WHERE title = ?', th.title)) continue;
    const fid = forumId(th.forum), author = uid(th.author);
    if (!fid || !author) continue;
    const created = ago(th.at);
    const r = run('INSERT INTO threads (forum_id, user_id, title, pinned, views, last_post_at, last_post_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      fid, author, th.title, th.pinned ? 1 : 0, 40 + Math.floor(Math.random() * 600), created, author, created);
    const tid = Number(r.lastInsertRowid);
    run('INSERT INTO posts (thread_id, user_id, body, likes, created_at) VALUES (?, ?, ?, ?, ?)', tid, author, th.body, Math.floor(Math.random() * 9), created);
    let last = created, lastU = author;
    for (const [name, at, body] of th.replies) {
      const u = uid(name);
      if (!u) continue;
      last = ago(at); lastU = u;
      run('INSERT INTO posts (thread_id, user_id, body, likes, created_at) VALUES (?, ?, ?, ?, ?)', tid, u, body, Math.floor(Math.random() * 6), last);
    }
    const n = one('SELECT COUNT(*) c FROM posts WHERE thread_id = ?', tid).c - 1;
    run('UPDATE threads SET replies = ?, last_post_at = ?, last_post_user_id = ? WHERE id = ?', n, last, lastU, tid);
    added++;
  }
  // keep user like counters consistent with post likes
  run('UPDATE users SET likes = (SELECT COALESCE(SUM(likes), 0) FROM posts WHERE user_id = users.id)');
});
console.log(`Добавлено обсуждений: ${added}`);

// ===== structure: giveaways board, AI board, games category =====
const { all, moveBalance } = require('./db');
const catId = (re) => (all('SELECT id, title FROM forum_categories').find((c) => re.test(c.title)) || {}).id;
const ensureBoard = (cat, title, icon, desc, pos, staffOnly = 0) => {
  const ex = one('SELECT id FROM forums WHERE title = ?', title);
  if (ex) return ex.id;
  return Number(run('INSERT INTO forums (category_id, title, description, position, staff_only, icon) VALUES (?, ?, ?, ?, ?, ?)', cat, title, desc, pos, staffOnly, icon).lastInsertRowid);
};
let gamesCat = catId(/^Игры$/);
tx(() => {
  const main = catId(/главн/i), earn = catId(/заработ|разработ/i), talk = catId(/общени/i);
  if (main) ensureBoard(main, 'Розыгрыши', 'gift', 'Деньги на баланс от участников — участвуй в один клик', 2, 1);
  if (earn) ensureBoard(earn, 'Нейросети', 'bot', 'ChatGPT, Claude, Midjourney: промпты, сервисы, подписки', 3);
  if (!gamesCat && talk) {
    const tp = one('SELECT position FROM forum_categories WHERE id = ?', talk).position;
    run('UPDATE forum_categories SET position = position + 1 WHERE position > ?', tp);
    gamesCat = Number(run('INSERT INTO forum_categories (title, position) VALUES (?, ?)', 'Игры', tp + 1).lastInsertRowid);
  }
  if (gamesCat) {
    [['Counter-Strike 2', 'si:counterstrike', 'Настройки, конфиги, обсуждение матчей'], ['Dota 2', 'si:dota2', 'Патчи, герои, тактики'],
      ['Valorant', 'si:valorant', 'Агенты, ранкед, поиск тиммейтов'], ['Fortnite', 'si:fortnite', 'Сезоны, скины, V-Bucks'],
      ['Minecraft', 'x:grass-block', 'Сервера, моды, постройки'], ['Roblox', 'si:roblox', 'Плейсы, Robux, разработка']]
      .forEach(([t, ic, d], i) => ensureBoard(gamesCat, t, ic, d, i + 1));
  }
});

const GAME_THREADS = [
  { forum: /^Counter-Strike 2$/, author: 'Nord_store', at: 130, title: 'Настройки графики CS2 для слабого ПК — мой конфиг',
    body: 'Выжал 200+ fps на GTX 1650: всё на низких, MSAA выкл., FidelityFX вкл., тени — средние (иначе не видно противников).\n[code]fps_max 0\ncl_showfps 1\nr_dynamic 0[/code]',
    replies: [['buyer', 110, 'Плюс к теням — на низких реально проигрываешь дуэли.'], ['pixel_shop', 60, 'Сохранил, спасибо!']] },
  { forum: /^Valorant$/, author: 'pixel_shop', at: 75, title: 'Ищу тиммейтов на ранкед (Gold–Plat), вечер МСК',
    body: 'Играю дуэлянтами и Омен. Есть микрофон, не токсичу. Кидайте ник в ЛС или сюда.', replies: [['Alice', 50, 'Я на сапорте, Platinum 1 — напишу вечером.']] },
  { forum: /^Dota 2$/, author: 'Bob_dev', at: 300, title: 'Кто на каком герое поднимал MMR в этом патче?',
    body: 'Сам поднял ~600 на Lion в саппорте. Делитесь пиками и билдами.', replies: [['Nord_store', 240, 'Mid Puck — если руки есть, патч ему зашёл.']] },
];
let gAdded = 0;
tx(() => {
  for (const th of GAME_THREADS) {
    if (one('SELECT 1 FROM threads WHERE title = ?', th.title)) continue;
    const fid = forumId(th.forum), author = uid(th.author);
    if (!fid || !author) continue;
    const created = ago(th.at);
    const tid = Number(run('INSERT INTO threads (forum_id, user_id, title, views, last_post_at, last_post_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      fid, author, th.title, 30 + Math.floor(Math.random() * 300), created, author, created).lastInsertRowid);
    run('INSERT INTO posts (thread_id, user_id, body, likes, created_at) VALUES (?, ?, ?, ?, ?)', tid, author, th.body, Math.floor(Math.random() * 5), created);
    let last = created, lastU = author;
    for (const [name, at, body] of th.replies) { const u = uid(name); last = ago(at); lastU = u; run('INSERT INTO posts (thread_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', tid, u, body, last); }
    run('UPDATE threads SET replies = ?, last_post_at = ?, last_post_user_id = ? WHERE id = ?', th.replies.length, last, lastU, tid);
    gAdded++;
  }
});

// ===== demo giveaways (money goes through the ledger like real ones) =====
const gwBoard = (one("SELECT id FROM forums WHERE title = 'Розыгрыши'") || {}).id;
function demoGiveaway({ host, title, body, prize, winners, startedMin, endsMin, entrants, winner }) {
  if (!gwBoard || one('SELECT 1 FROM threads WHERE title = ?', title)) return false;
  const hostId = uid(host);
  if (!hostId || one('SELECT balance FROM users WHERE id = ?', hostId).balance < prize) return false;
  tx(() => {
    const started = ago(startedMin);
    moveBalance(hostId, -prize, 'giveaway', `Призовой фонд розыгрыша «${title}»`);
    const tid = Number(run('INSERT INTO threads (forum_id, user_id, title, views, last_post_at, last_post_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      gwBoard, hostId, title, 120 + Math.floor(Math.random() * 400), started, hostId, started).lastInsertRowid);
    run('INSERT INTO posts (thread_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', tid, hostId, body, started);
    const gid = Number(run('INSERT INTO giveaways (thread_id, user_id, prize, winners, ends_at, status, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      tid, hostId, prize, winners, now() + endsMin * 60, winner ? 'finished' : 'open', started, winner ? now() + endsMin * 60 : null).lastInsertRowid);
    entrants.forEach((n, i) => { const u = uid(n); if (u) run('INSERT OR IGNORE INTO giveaway_entries (giveaway_id, user_id, created_at) VALUES (?, ?, ?)', gid, u, started + 60 * (i + 1)); });
    if (winner) {
      const w = uid(winner);
      run('INSERT INTO giveaway_winners (giveaway_id, user_id, amount) VALUES (?, ?, ?)', gid, w, prize);
      moveBalance(w, prize, 'giveaway_win', `Выигрыш в розыгрыше «${title}»`);
    }
  });
  return true;
}
const g1 = demoGiveaway({ host: 'KeyMaster', title: 'Разыгрываю 1 000 ₽ на баланс — двум участникам', prize: 100000, winners: 2, startedMin: 180, endsMin: 300,
  body: 'Спасибо за первые продажи! Два победителя получат по 500 ₽ на баланс. Итоги — автоматически по таймеру.', entrants: ['buyer', 'Alice', 'Bob_dev', 'Nord_store', 'pixel_shop'] });
const g2 = demoGiveaway({ host: 'seller', title: 'Розыгрыш 300 ₽ в честь открытия площадки', prize: 30000, winners: 1, startedMin: 2900, endsMin: -1500,
  body: 'Один победитель забирает 300 ₽. Удачи!', entrants: ['Alice', 'buyer', 'Bob_dev'], winner: 'Alice' });
run('UPDATE users SET likes = (SELECT COALESCE(SUM(likes), 0) FROM posts WHERE user_id = users.id)');
console.log(`Игровых тем: ${gAdded}, розыгрышей: ${[g1, g2].filter(Boolean).length}`);

// Demo prefixes (only threads that have none yet)
{
  const PX = [[/^Добро пожаловать/, 'news'], [/^Как работает гарант/, 'guide'], [/^Сколько длится гарантия/, 'question'], [/^Отзыв: /, 'review'],
    [/aiogram|Парсер цен/, 'guide'], [/нелепый скам|Во что играете|на каком герое|Silksong|инди-игры/, 'discussion'], [/^Как открыть спор/, 'guide'],
    [/^Не вижу данные/, 'solved'], [/^Ищу дизайнера/, 'buy'], [/^Куплю /, 'buy'], [/^KeyMaster —/, 'review'], [/Настройки графики/, 'guide'],
    [/^Ищу тиммейтов/, 'discussion']];
  let n = 0;
  for (const t of all("SELECT id, title FROM threads WHERE prefix = ''")) {
    const m = PX.find(([re]) => re.test(t.title));
    if (m) { run('UPDATE threads SET prefix = ? WHERE id = ?', m[1], t.id); n++; }
  }
  console.log(`Префиксов проставлено: ${n}`);
}
