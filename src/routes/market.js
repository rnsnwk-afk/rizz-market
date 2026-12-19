'use strict';
const router = require('express').Router();
const { one, all, run, now, notify, UserError } = require('../db');
const { requireAuth, rateLimit } = require('../middleware');
const { paginate, int, parseMoney } = require('../util');
const escrow = require('../services/escrow');
const { CARD_SQL } = require('./home');

const PER_PAGE = 24;
const SORTS = {
  new: 'l.bumped_at DESC',
  cheap: 'l.price ASC',
  expensive: 'l.price DESC',
  popular: 'l.views DESC',
};

function sellerStats(userId) {
  return one(`SELECT
    (SELECT COUNT(*) FROM orders WHERE seller_id = ? AND status = 'completed') AS sales,
    (SELECT COUNT(*) FROM reviews WHERE target_id = ? AND positive = 1) AS pos,
    (SELECT COUNT(*) FROM reviews WHERE target_id = ? AND positive = 0) AS neg`, userId, userId, userId);
}

router.get('/market', (req, res) => {
  const cats = all(`SELECT c.*, (SELECT COUNT(*) FROM listings l WHERE l.category_id = c.id AND l.status = 'active') AS cnt
    FROM market_categories c ORDER BY CASE section WHEN 'Игры' THEN 1 WHEN 'Соцсети' THEN 2 WHEN 'Подписки и ключи' THEN 3 ELSE 4 END, position, id`);
  const cat = req.query.cat ? cats.find((c) => c.slug === req.query.cat) : null;
  const where = ["l.status = 'active'"];
  const params = [];
  if (cat) { where.push('l.category_id = ?'); params.push(cat.id); }
  const q = String(req.query.q || '').trim();
  if (q) { where.push("(l.title LIKE ? ESCAPE '\\' OR l.description LIKE ? ESCAPE '\\')"); const lk = '%' + q.replace(/[%_\\]/g, (c) => '\\' + c) + '%'; params.push(lk, lk); }
  const pmin = parseMoney(req.query.pmin); if (pmin >= 0) { where.push('l.price >= ?'); params.push(pmin); }
  const pmax = parseMoney(req.query.pmax); if (pmax >= 0) { where.push('l.price <= ?'); params.push(pmax); }
  if (req.query.seller) { where.push('u.username = ?'); params.push(String(req.query.seller)); }
  const sort = SORTS[req.query.sort] ? req.query.sort : 'new';
  const w = where.join(' AND ');
  const total = one(`SELECT COUNT(*) c FROM listings l JOIN users u ON u.id = l.seller_id WHERE ${w}`, ...params).c;
  const pg = paginate(total, req.query.page, PER_PAGE);
  const listings = all(`${CARD_SQL} WHERE ${w} ORDER BY ${SORTS[sort]} LIMIT ? OFFSET ?`, ...params, pg.perPage, pg.offset);
  res.render('market/index', { title: cat ? cat.title + ' — Маркет' : 'Маркет', cats, cat, listings, pg, sort, q, ticker: require('../services/activity').recentActivity() });
});

router.get('/market/new', requireAuth, (req, res) => {
  const cats = all('SELECT * FROM market_categories ORDER BY position, id');
  res.render('market/form', { title: 'Новое объявление', cats, l: { guarantee_hours: 24, category_id: int(req.query.cat) } });
});

function readListingForm(body) {
  const l = {
    title: String(body.title || '').trim(),
    description: String(body.description || '').trim(),
    secret: String(body.secret || '').trim(),
    category_id: int(body.category_id),
    guarantee_hours: int(body.guarantee_hours),
    priceRaw: body.price,
    price: parseMoney(body.price),
  };
  const errors = [];
  if (l.title.length < 5 || l.title.length > 120) errors.push('Название: 5–120 символов');
  if (l.description.length > 10000) errors.push('Описание слишком длинное');
  if (!l.secret) errors.push('Укажите данные, которые получит покупатель');
  if (l.secret.length > 5000) errors.push('Данные для покупателя слишком длинные');
  if (!(l.price >= 100) || l.price > 100000000) errors.push('Цена от 1 до 1 000 000 ₽');
  if (![12, 24, 72, 168].includes(l.guarantee_hours)) errors.push('Некорректный срок гарантии');
  if (!one('SELECT 1 FROM market_categories WHERE id = ?', l.category_id)) errors.push('Выберите категорию');
  return { l, errors };
}

router.post('/market/new', requireAuth, rateLimit('listing', 20, 3600), (req, res) => {
  const { l, errors } = readListingForm(req.body);
  if (errors.length) {
    res.locals.flash = errors.map((text) => ({ type: 'error', text }));
    return res.render('market/form', { title: 'Новое объявление', cats: all('SELECT * FROM market_categories ORDER BY position, id'), l: { ...l, price: l.priceRaw } });
  }
  const t = now();
  const r = run(`INSERT INTO listings (seller_id, category_id, title, description, price, secret, guarantee_hours, created_at, bumped_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, req.me.id, l.category_id, l.title, l.description, l.price, l.secret, l.guarantee_hours, t, t);
  req.flash('success', 'Объявление опубликовано');
  res.redirect('/market/' + r.lastInsertRowid);
});

router.get('/market/:id(\\d+)', (req, res, next) => {
  const l = one(`SELECT l.*, u.username AS seller, u.created_at AS seller_since, u.last_seen AS seller_seen, u.banned AS seller_banned,
      c.title AS cat_title, c.slug AS cat_slug, c.icon AS cat_icon
    FROM listings l JOIN users u ON u.id = l.seller_id JOIN market_categories c ON c.id = l.category_id WHERE l.id = ?`, int(req.params.id));
  if (!l) return next();
  const isOwner = req.me && req.me.id === l.seller_id;
  if (l.status === 'blocked' && !isOwner && !(req.me && req.me.isStaff)) return next();
  if (!isOwner) run('UPDATE listings SET views = views + 1 WHERE id = ?', l.id);
  const stats = sellerStats(l.seller_id);
  const reviews = all(`SELECT r.*, a.username AS author FROM reviews r JOIN users a ON a.id = r.author_id
    WHERE r.target_id = ? ORDER BY r.id DESC LIMIT 5`, l.seller_id);
  const myOrder = req.me ? one('SELECT id FROM orders WHERE listing_id = ? AND buyer_id = ?', l.id, req.me.id) : null;
  const faved = req.me ? !!one('SELECT 1 FROM favorites WHERE user_id = ? AND listing_id = ?', req.me.id, l.id) : false;
  const other = all(`SELECT id, title, price FROM listings WHERE seller_id = ? AND status = 'active' AND id != ? ORDER BY bumped_at DESC LIMIT 5`, l.seller_id, l.id);
  res.render('market/listing', { title: l.title, l, isOwner, stats, reviews, myOrder, other, faved, commission: escrow.commissionFor(l.price) });
});

function ownListing(req) {
  const l = one('SELECT * FROM listings WHERE id = ?', int(req.params.id));
  if (!l) return null;
  if (l.seller_id !== req.me.id && !req.me.isStaff) return null;
  return l;
}

router.get('/market/:id(\\d+)/edit', requireAuth, (req, res, next) => {
  const l = ownListing(req);
  if (!l || l.status === 'sold') return next();
  res.render('market/form', { title: 'Редактирование', cats: all('SELECT * FROM market_categories ORDER BY position, id'), l: { ...l, price: (l.price / 100).toString() } });
});

router.post('/market/:id(\\d+)/edit', requireAuth, (req, res, next) => {
  const old = ownListing(req);
  if (!old || old.status === 'sold') return next();
  const { l, errors } = readListingForm(req.body);
  if (errors.length) {
    res.locals.flash = errors.map((text) => ({ type: 'error', text }));
    return res.render('market/form', { title: 'Редактирование', cats: all('SELECT * FROM market_categories ORDER BY position, id'), l: { ...l, id: old.id, price: l.priceRaw } });
  }
  run('UPDATE listings SET category_id = ?, title = ?, description = ?, price = ?, secret = ?, guarantee_hours = ? WHERE id = ?',
    l.category_id, l.title, l.description, l.price, l.secret, l.guarantee_hours, old.id);
  req.flash('success', 'Сохранено');
  res.redirect('/market/' + old.id);
});

router.post('/market/:id(\\d+)/action', requireAuth, (req, res, next) => {
  const l = ownListing(req);
  if (!l) return next();
  const a = req.body.action;
  if (a === 'close' && l.status === 'active') run("UPDATE listings SET status = 'closed' WHERE id = ?", l.id);
  else if (a === 'open' && l.status === 'closed') run("UPDATE listings SET status = 'active', bumped_at = ? WHERE id = ?", now(), l.id);
  else if (a === 'bump' && l.status === 'active') {
    if (now() - l.bumped_at < 3600 * 6) req.flash('error', 'Поднимать объявление можно раз в 6 часов');
    else { run('UPDATE listings SET bumped_at = ? WHERE id = ?', now(), l.id); req.flash('success', 'Объявление поднято'); }
  } else if (a === 'block' && req.me.isStaff) {
    run("UPDATE listings SET status = CASE status WHEN 'blocked' THEN 'closed' ELSE 'blocked' END WHERE id = ? AND status != 'sold'", l.id);
    if (l.seller_id !== req.me.id) notify(l.seller_id, `Модератор изменил статус объявления «${l.title}»`, `/market/${l.id}`);
  } else if (a === 'delete' && l.status !== 'sold' && !one('SELECT 1 FROM orders WHERE listing_id = ?', l.id)) {
    run('DELETE FROM listings WHERE id = ?', l.id);
    req.flash('success', 'Объявление удалено');
    return res.redirect('/market/my');
  }
  res.redirect('/market/' + l.id);
});

router.post('/market/:id(\\d+)/buy', requireAuth, rateLimit('buy', 10, 60), (req, res) => {
  try {
    const orderId = escrow.buy(int(req.params.id), req.me.id);
    req.flash('success', 'Покупка оформлена! Проверьте товар до окончания гарантии.');
    res.redirect('/market/orders/' + orderId);
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    req.flash('error', e.message);
    res.redirect('/market/' + int(req.params.id));
  }
});

router.post('/market/:id(\\d+)/favorite', requireAuth, (req, res, next) => {
  const l = one('SELECT id FROM listings WHERE id = ?', int(req.params.id));
  if (!l) return next();
  const has = one('SELECT 1 FROM favorites WHERE user_id = ? AND listing_id = ?', req.me.id, l.id);
  if (has) run('DELETE FROM favorites WHERE user_id = ? AND listing_id = ?', req.me.id, l.id);
  else run('INSERT INTO favorites (user_id, listing_id, created_at) VALUES (?, ?, ?)', req.me.id, l.id, now());
  if (req.get('accept')?.includes('application/json')) return res.json({ on: !has });
  req.flash('success', has ? 'Убрано из избранного' : 'Добавлено в избранное');
  res.redirect('/market/' + l.id);
});

router.get('/market/favorites', requireAuth, (req, res) => {
  const listings = all(`${CARD_SQL} JOIN favorites fv ON fv.listing_id = l.id AND fv.user_id = ? ORDER BY fv.created_at DESC LIMIT 200`, req.me.id);
  res.render('market/favorites', { title: 'Избранное', listings });
});

router.get('/market/my', requireAuth, (req, res) => {
  const tab = ['listings', 'purchases', 'sales'].includes(req.query.tab) ? req.query.tab : 'purchases';
  let rows;
  if (tab === 'listings') {
    rows = all(`SELECT l.*, c.title AS cat_title FROM listings l JOIN market_categories c ON c.id = l.category_id
      WHERE l.seller_id = ? ORDER BY l.id DESC LIMIT 200`, req.me.id);
  } else {
    const col = tab === 'purchases' ? 'buyer_id' : 'seller_id';
    rows = all(`SELECT o.*, l.title, b.username AS buyer, s.username AS seller FROM orders o
      JOIN listings l ON l.id = o.listing_id JOIN users b ON b.id = o.buyer_id JOIN users s ON s.id = o.seller_id
      WHERE o.${col} = ? ORDER BY o.id DESC LIMIT 200`, req.me.id);
  }
  res.render('market/my', { title: 'Мои сделки', tab, rows });
});

function loadOrder(req) {
  const o = one(`SELECT o.*, l.title, l.secret, l.description, b.username AS buyer, s.username AS seller
    FROM orders o JOIN listings l ON l.id = o.listing_id JOIN users b ON b.id = o.buyer_id JOIN users s ON s.id = o.seller_id
    WHERE o.id = ?`, int(req.params.id));
  if (!o) return null;
  if (o.buyer_id !== req.me.id && o.seller_id !== req.me.id && !req.me.isStaff) return null;
  return o;
}

router.get('/market/orders/:id(\\d+)', requireAuth, (req, res, next) => {
  const o = loadOrder(req);
  if (!o) return next();
  const messages = all(`SELECT m.*, u.username, u.role FROM order_messages m JOIN users u ON u.id = m.user_id WHERE m.order_id = ? ORDER BY m.id`, o.id);
  const dispute = one('SELECT d.*, r.username AS resolver FROM disputes d LEFT JOIN users r ON r.id = d.resolved_by WHERE d.order_id = ?', o.id);
  const review = one('SELECT * FROM reviews WHERE order_id = ?', o.id);
  res.render('market/order', { title: `Заказ #${o.id}`, o, messages, dispute, review, now: now() });
});

router.post('/market/orders/:id(\\d+)/:action(confirm|dispute|refund|message|review)', requireAuth, rateLimit('order', 20, 60), (req, res, next) => {
  const o = loadOrder(req);
  if (!o) return next();
  const back = '/market/orders/' + o.id;
  try {
    switch (req.params.action) {
      case 'confirm':
        escrow.confirm(o.id, req.me.id);
        req.flash('success', 'Сделка завершена. Не забудьте оставить отзыв!');
        break;
      case 'dispute': {
        const reason = String(req.body.reason || '').trim();
        if (reason.length < 10) throw new UserError('Опишите проблему подробнее (от 10 символов)');
        escrow.openDispute(o.id, req.me.id, reason.slice(0, 3000));
        req.flash('success', 'Спор открыт. Модератор подключится в ближайшее время.');
        break;
      }
      case 'refund':
        escrow.sellerRefund(o.id, req.me.id);
        req.flash('success', 'Деньги возвращены покупателю');
        break;
      case 'message': {
        const body = String(req.body.body || '').trim();
        if (!body || body.length > 3000) throw new UserError('Пустое или слишком длинное сообщение');
        run('INSERT INTO order_messages (order_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', o.id, req.me.id, body, now());
        for (const uid of [o.buyer_id, o.seller_id]) {
          if (uid !== req.me.id) notify(uid, `Новое сообщение в заказе #${o.id}`, back);
        }
        break;
      }
      case 'review': {
        if (o.buyer_id !== req.me.id || o.status !== 'completed') throw new UserError('Отзыв можно оставить после завершения сделки');
        if (one('SELECT 1 FROM reviews WHERE order_id = ?', o.id)) throw new UserError('Отзыв уже оставлен');
        const text = String(req.body.text || '').trim().slice(0, 1000);
        run('INSERT INTO reviews (order_id, author_id, target_id, positive, text, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          o.id, req.me.id, o.seller_id, req.body.positive === '1' ? 1 : 0, text, now());
        notify(o.seller_id, `${req.me.username} оставил отзыв о сделке #${o.id}`, `/users/${encodeURIComponent(o.seller)}#reviews`);
        req.flash('success', 'Спасибо за отзыв');
        break;
      }
    }
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    req.flash('error', e.message);
  }
  res.redirect(back);
});

module.exports = router;
