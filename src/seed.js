'use strict';
// Fills an empty database with structure and demo content.
//   npm run seed            — only if the DB has no users
//   npm run seed -- --force — wipe the DB file first
const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'app.db');
if (process.argv.includes('--force')) {
  for (const f of [DB_PATH, DB_PATH + '-wal', DB_PATH + '-shm']) fs.rmSync(f, { force: true });
}

const bcrypt = require('bcryptjs');
const { one, run, tx, now, moveBalance } = require('./db');
const escrow = require('./services/escrow');

if (one('SELECT 1 FROM users LIMIT 1')) {
  console.log('База уже заполнена. Для пересоздания: npm run seed -- --force');
  process.exit(0);
}

const ago = (h) => now() - h * 3600;

const ids = tx(() => {
  // ---- users ----
  const mk = (username, role, pw, title, daysAgo) => Number(run(
    'INSERT INTO users (username, email, password_hash, role, title, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)',
    username, `${username.toLowerCase()}@example.com`, bcrypt.hashSync(pw, 10), role, title, now() - daysAgo * 86400, ago(Math.random() * 5),
  ).lastInsertRowid);
  const admin = mk('admin', 'admin', 'admin12345', 'Администрация', 30);
  const mod = mk('moder', 'moderator', 'password123', 'Гарант', 28);
  const seller = mk('seller', 'user', 'password123', 'Честный продавец', 20);
  const buyer = mk('buyer', 'user', 'password123', null, 10);
  const alice = mk('Alice', 'user', 'password123', 'Люблю инди-игры', 15);
  const bob = mk('Bob_dev', 'user', 'password123', 'Node.js / Go', 12);

  for (const id of [seller, buyer, alice, bob]) moveBalance(id, 2000000, 'deposit', 'Стартовый баланс (демо)');

  // ---- forum ----
  const cat = (title, pos) => Number(run('INSERT INTO forum_categories (title, position) VALUES (?, ?)', title, pos).lastInsertRowid);
  const forum = (c, title, desc, pos, staff = 0) => Number(run('INSERT INTO forums (category_id, title, description, position, staff_only) VALUES (?, ?, ?, ?, ?)', c, title, desc, pos, staff).lastInsertRowid);
  const c1 = cat('Главное', 1), c2 = cat('Общение', 2), c3 = cat('Маркет и сделки', 3), c4 = cat('Заработок и разработка', 4);
  const fNews = forum(c1, 'Новости площадки', 'Обновления, анонсы и важные объявления', 1, 1);
  const fHelp = forum(c1, 'Помощь и вопросы', 'Как пользоваться форумом и маркетом', 2);
  const fFlame = forum(c2, 'Флейм', 'Общение на любые темы', 1);
  const fGames = forum(c2, 'Игры', 'Обсуждение игр, патчей и киберспорта', 2);
  const fGarant = forum(c3, 'Гарант и арбитраж', 'Вопросы по сделкам и спорам', 1);
  const fReviews = forum(c3, 'Отзывы о продавцах', 'Делитесь опытом сделок', 2);
  forum(c3, 'Поиск товаров и услуг', 'Ищу / куплю', 3);
  const fDev = forum(c4, 'Программирование', 'Код, боты, автоматизация', 1);
  forum(c4, 'Фриланс', 'Заказы и исполнители', 2);

  const thread = (f, uid, title, body, hoursAgo, replies = [], pinned = 0) => {
    const ts = ago(hoursAgo);
    const tid = Number(run('INSERT INTO threads (forum_id, user_id, title, pinned, views, last_post_at, last_post_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      f, uid, title, pinned, Math.floor(Math.random() * 400) + 10, ts, uid, ts).lastInsertRowid);
    run('INSERT INTO posts (thread_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', tid, uid, body, ts);
    let last = ts, lastU = uid;
    replies.forEach(([ru, rb], i) => {
      last = ts + (i + 1) * 1800; lastU = ru;
      run('INSERT INTO posts (thread_id, user_id, body, likes, created_at) VALUES (?, ?, ?, ?, ?)', tid, ru, rb, Math.floor(Math.random() * 4), last);
    });
    run('UPDATE threads SET replies = ?, last_post_at = ?, last_post_user_id = ? WHERE id = ?', replies.length, last, lastU, tid);
    return tid;
  };

  thread(fNews, admin, 'Добро пожаловать на площадку!',
    '[b]Привет![/b]\n\nЗдесь есть форум и маркет цифровых товаров с гарантом.\n\n[quote]Деньги покупателя замораживаются до окончания гарантийного срока — продавец получает их только после подтверждения или по истечении гарантии.[/quote]\n\nОбязательно прочитайте [url=/rules]правила[/url].',
    200, [[alice, 'Наконец-то! Удачи проекту'], [bob, 'Тёмная тема — топ 👍']], 1);
  thread(fHelp, admin, 'Как работает гарант — FAQ',
    '[spoiler=Как купить]1. Пополните баланс\n2. Нажмите «Купить» на странице товара\n3. Проверьте данные и подтвердите сделку[/spoiler]\n[spoiler=Что если товар не работает?]Откройте спор на странице заказа до окончания гарантии. Модератор разберётся.[/spoiler]',
    190, [[buyer, 'А если продавец не отвечает?'], [mod, '@buyer открывайте спор — решение примем по фактам, ответ продавца не обязателен.']], 1);
  thread(fFlame, alice, 'Во что играете на выходных?', 'Я вот залипла в Hollow Knight заново. А вы?', 30,
    [[bob, 'Factorio, конечно. Завод сам себя не построит'], [buyer, 'CS2 с друзьями'], [seller, 'Baldur\'s Gate 3, второе прохождение']]);
  thread(fGames, bob, 'Лучшие инди-игры 2026', 'Давайте соберём список. Начну:\n— Hades II\n— Hollow Knight: Silksong', 50,
    [[alice, 'Плюс к Silksong!']]);
  thread(fGarant, buyer, 'Сколько длится гарантия?', 'Видел товары с гарантией 12 часов и 7 дней — от чего зависит?', 20,
    [[mod, 'Срок выбирает продавец при создании объявления. Для аккаунтов советуем брать от 24 часов.']]);
  thread(fReviews, buyer, 'Отзыв: seller — всё чётко', 'Купил ключ, всё пришло моментально. Рекомендую.', 8);
  thread(fDev, bob, 'Пишу Telegram-бота на aiogram 3 — делюсь шаблоном',
    'Минимальный пример:\n[code]from aiogram import Bot, Dispatcher\nfrom aiogram.filters import CommandStart\n\ndp = Dispatcher()\n\n@dp.message(CommandStart())\nasync def start(m):\n    await m.answer("Привет!")[/code]\nВопросы — в тему.', 70,
    [[alice, 'Спасибо, пригодится'], [seller, 'А webhook или polling используешь?'], [bob, 'Для начала polling, в проде — webhook за nginx']]);

  // ---- market: categories by platform, grouped into sections ----
  const C = {};
  const mcat = (slug, title, icon, section, pos) => { C[slug] = Number(run('INSERT INTO market_categories (slug, title, icon, section, position) VALUES (?, ?, ?, ?, ?)', slug, title, icon, section, pos).lastInsertRowid); };
  [['steam', 'Steam', 'si:steam'], ['epicgames', 'Epic Games', 'si:epicgames'], ['playstation', 'PlayStation', 'si:playstation'], ['xbox', 'Xbox', 'si:xbox'],
    ['battlenet', 'Battle.net', 'si:battledotnet'], ['riot', 'Riot Games', 'si:riotgames'], ['fortnite', 'Fortnite', 'si:fortnite'], ['roblox', 'Roblox', 'si:roblox'],
    ['minecraft', 'Minecraft', 'x:grass-block'], ['games', 'Другие игры', 'gamepad-2']].forEach(([s, t, i], n) => mcat(s, t, i, 'Игры', n + 1));
  [['telegram', 'Telegram', 'si:telegram'], ['discord', 'Discord', 'si:discord'], ['vk', 'ВКонтакте', 'si:vk'], ['youtube', 'YouTube', 'si:youtube'],
    ['twitch', 'Twitch', 'si:twitch'], ['tiktok', 'TikTok', 'si:tiktok']].forEach(([s, t, i], n) => mcat(s, t, i, 'Соцсети', n + 1));
  [['spotify', 'Spotify', 'si:spotify'], ['netflix', 'Netflix', 'si:netflix'], ['chatgpt', 'ChatGPT', 'si:openai'], ['microsoft', 'Windows и Office', 'si:windows'],
    ['keys', 'Другие ключи', 'key-round']].forEach(([s, t, i], n) => mcat(s, t, i, 'Подписки и ключи', n + 1));
  mcat('services', 'Услуги', 'wrench', 'Другое', 1);
  mcat('other', 'Разное', 'package', 'Другое', 2);

  const listing = (sid, slug, title, desc, rub, secret, g = 24, hoursAgo = 5) => {
    const ts = ago(hoursAgo);
    return Number(run(`INSERT INTO listings (seller_id, category_id, title, description, price, secret, guarantee_hours, views, created_at, bumped_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, sid, C[slug], title, desc, rub * 100, secret, g, 40 + Math.floor(Math.random() * 400), ts, ts).lastInsertRowid);
  };
  const keys = mk('KeyMaster', 'user', 'password123', 'Ключи и подписки 24/7', 40);
  const nord = mk('Nord_store', 'user', 'password123', 'Игровые аккаунты', 60);
  const pix = mk('pixel_shop', 'user', 'password123', 'Донат в игры', 25);

  const L1 = listing(seller, 'steam', 'Steam аккаунт: 140 игр, 9 лет, родная почта', 'Личный аккаунт, все игры куплены. [b]Родная почта в комплекте.[/b]\nПосле покупки смените пароль и включите Steam Guard.', 4500, 'login: demo_steam_01\npassword: Xx-DEMO-xX\nemail: demo@example.com / Pa55word', 72, 3);
  listing(seller, 'steam', 'Steam: CS2 Prime, 2000+ часов, инвентарь ~3000 ₽', 'Prime статус, без VAC и игровых банов.', 2900, 'login: demo_cs2\npassword: DEMO-PASS', 24, 7);
  listing(alice, 'steam', 'Ключ Hollow Knight: Silksong (Steam, RU/CIS)', 'Официальный ключ, активация в Steam.', 790, 'XXXXX-DEMO1-XXXXX', 12, 2);
  listing(nord, 'epicgames', 'Epic Games: 47 игр из раздач, родная почта', 'Все игры получены в бесплатных раздачах. Почта в комплекте.', 1900, 'login: demo_epic\npassword: DEMO', 72, 6);
  listing(keys, 'playstation', 'PS Plus Essential — 12 месяцев на ваш аккаунт', 'Активация на ваш аккаунт PSN (Турция/Индия). Нужен логин, пароль не нужен.', 4200, 'Напишите в чат заказа логин PSN — активируем в течение часа.', 168, 1);
  listing(keys, 'xbox', 'Xbox Game Pass Ultimate — 1 месяц, код', 'Код активации для новых и действующих подписчиков.', 990, 'XXXXX-XGPU-DEMO-XXXXX', 24, 4);
  listing(nord, 'battlenet', 'Battle.net: Diablo IV + Overwatch 2, привязка к почте', 'Аккаунт с Diablo IV (стандарт) и Overwatch 2. Регион Европа.', 3500, 'login: demo_bnet@example.com\npassword: DEMO', 72, 9);
  listing(pix, 'riot', 'Valorant: 1000 VP — пополнение по логину', 'Пополнение Valorant Points на ваш аккаунт, регион EU.', 690, 'Пришлите Riot ID в чат заказа.', 24, 2);
  listing(pix, 'fortnite', 'Fortnite: 2800 V-Bucks — пополнение', 'Пополнение на ваш аккаунт Epic Games. Занимает до 30 минут.', 1490, 'Пришлите ник Epic Games в чат заказа.', 24, 3);
  listing(pix, 'roblox', 'Roblox: 800 Robux — подарочная карта', 'Цифровая подарочная карта, активация на roblox.com/redeem.', 750, 'DEMO-ROBLOX-CARD-0000', 12, 5);
  listing(nord, 'minecraft', 'Minecraft Java & Bedrock — лицензия, смена ника', 'Полный доступ, можно сменить ник и скин.', 1290, 'email: demo_mc@example.com\npassword: DEMO', 72, 11);
  listing(alice, 'games', 'Genshin Impact: AR 58, 9 пятизвёздочных персонажей', 'Сервер Europe. Привязка к почте, почта в комплекте.', 3200, 'email: demo_genshin@example.com\npassword: DEMO', 24, 30);
  listing(seller, 'telegram', 'Telegram-канал, тематика IT, 4 200 подписчиков', 'Живая аудитория, охваты ~900. Передача прав владельца.', 12000, 'Передача прав: после покупки напишите в чат заказа свой @username.', 72, 20);
  listing(keys, 'telegram', 'Telegram Premium — 3 месяца подарком', 'Подарок на ваш аккаунт, без входа в аккаунт.', 1150, 'Пришлите @username в чат заказа.', 24, 1);
  listing(bob, 'discord', 'Discord Nitro Basic — 1 месяц (подарочная ссылка)', 'Ссылка-подарок, активация на любой аккаунт без Nitro.', 290, 'https://discord.gift/DEMO-DEMO-DEMO', 12, 1);
  listing(bob, 'discord', 'Discord-сервер под ключ: роли, боты, модерация', 'Настрою сервер с нуля: каналы, роли, приветствие, модерация, музыкальный бот.', 2500, 'Спасибо! Опишите задачу в чате заказа.', 168, 14);
  listing(alice, 'vk', 'Оформление сообщества ВКонтакте: обложка, меню, аватар', 'Три варианта на выбор, исходники в PSD/Figma.', 1500, 'Опишите тематику сообщества в чате заказа.', 168, 26);
  listing(keys, 'youtube', 'YouTube Premium — 1 месяц на ваш аккаунт', 'Подключение через семейную подписку.', 299, 'Пришлите Gmail в чат заказа.', 72, 8);
  listing(alice, 'twitch', 'Оформление Twitch-канала: оверлеи, алерты, панели', 'Анимированные алерты и сцены для OBS.', 1800, 'Опишите стиль в чате заказа.', 168, 40);
  listing(keys, 'spotify', 'Spotify Premium — 3 месяца на ваш аккаунт', 'Подключение на ваш аккаунт, нужен только логин.', 450, 'Напишите в чат заказа логин — подключу в течение 30 минут.', 72, 10);
  listing(keys, 'netflix', 'Netflix Premium — 1 месяц, отдельный профиль', 'Отдельный профиль с PIN-кодом, качество 4K.', 490, 'email: demo_nf@example.com\nprofile: 3, PIN 0000', 24, 12);
  listing(keys, 'chatgpt', 'ChatGPT Plus — 1 месяц на ваш аккаунт', 'Оплата подписки на ваш аккаунт OpenAI.', 1990, 'Пришлите почту аккаунта в чат заказа.', 72, 6);
  listing(seller, 'microsoft', 'Windows 11 Pro — ключ активации', 'Розничный ключ, привязка к учётной записи Microsoft.', 690, 'XXXXX-XXXXX-DEMO2-XXXXX-XXXXX', 24, 4);
  listing(bob, 'services', 'Напишу Telegram-бота под ключ (aiogram 3)', 'Боты любой сложности: магазины, рассылки, оплата, админка.\nСроки — от 2 дней.', 5000, 'Спасибо за заказ! Напишите ТЗ в чат заказа.', 168, 15);

  // closed deals in the past, so sellers have history and ratings
  const past = [[keys, 'spotify', 450, 'Spotify Premium — 3 месяца'], [keys, 'xbox', 990, 'Xbox Game Pass Ultimate — 1 месяц'], [keys, 'netflix', 490, 'Netflix Premium — 1 месяц'],
    [keys, 'youtube', 299, 'YouTube Premium — 1 месяц'], [nord, 'steam', 2100, 'Steam: 60 игр, 6 лет'], [nord, 'minecraft', 1290, 'Minecraft Java & Bedrock'],
    [pix, 'fortnite', 1490, 'Fortnite: 2800 V-Bucks'], [pix, 'roblox', 750, 'Roblox: 800 Robux'], [pix, 'riot', 690, 'Valorant: 1000 VP'],
    [seller, 'microsoft', 690, 'Office 2021 — ключ'], [alice, 'vk', 1500, 'Оформление сообщества ВК'], [bob, 'discord', 290, 'Discord Nitro Basic — 1 месяц']];
  const history = past.map(([sid, slug, rub, title], n) => listing(sid, slug, title, '', rub, 'demo', 24, 200 + n * 10));
  return { L1, buyer, seller, alice, bob, history };
});

// demo deals (escrow functions run their own transactions)
const uid = (n) => one('SELECT id FROM users WHERE username = ?', n).id;
const deal = (listingId, buyerId, positive, text) => {
  const o = escrow.buy(listingId, buyerId);
  escrow.confirm(o, buyerId);
  const sellerId = one('SELECT seller_id FROM orders WHERE id = ?', o).seller_id;
  if (text !== null) run('INSERT INTO reviews (order_id, author_id, target_id, positive, text, created_at) VALUES (?, ?, ?, ?, ?, ?)', o, buyerId, sellerId, positive ? 1 : 0, text, now() - Math.floor(Math.random() * 86400 * 20));
  return o;
};
const REVIEWS = ['Всё быстро, рекомендую', 'Код рабочий, спасибо', 'Продавец на связи, помог с активацией', 'Чётко и по делу', 'Отлично, буду брать ещё', 'Всё пришло за 5 минут'];
const buyers = [ids.buyer, ids.alice, ids.bob];
ids.history.forEach((lid, n) => {
  const b = buyers[n % 3];
  const sellerOf = one('SELECT seller_id FROM listings WHERE id = ?', lid).seller_id;
  const who = b === sellerOf ? buyers[(n + 1) % 3] : b;
  deal(lid, who, n !== 7, n % 4 === 3 ? null : (n === 7 ? 'Долго отвечал, но в итоге всё выдал' : REVIEWS[n % REVIEWS.length]));
});
deal(ids.L1, ids.buyer, true, 'Всё работает, продавец на связи');
escrow.buy(one("SELECT id FROM listings WHERE title LIKE 'Windows 11%'").id, uid('buyer'));

require('./seed-extra');

console.log(`Готово. Демо-аккаунты:
  admin  / admin12345   (администратор)
  moder  / password123  (модератор)
  seller / password123
  buyer  / password123
  Alice, Bob_dev, KeyMaster, Nord_store, pixel_shop / password123`);
