'use strict';
const router = require('express').Router();
const { one, all, run, tx, now, getSetting, setSetting, notify, moveBalance, UserError } = require('../db');
const { requireAuth, requireStaff, requireAdmin, listThemes, themeExists } = require('../middleware');
const { int, paginate, parseMoney, money } = require('../util');
const escrow = require('../services/escrow');
const { METHODS } = require('./wallet');

router.use('/admin', requireAuth, requireStaff);

const iconNames = Object.keys(require('../glyphs')).sort((a,b) =>
  Number(b.includes(':')) - Number(a.includes(':')) || a.localeCompare(b));
function iconName(v) {
  const n = String(v || '').trim().toLowerCase();
  return /^(si:|x:)?[a-z0-9-]{2,40}$/.test(n) && require('../icons').exists(n) ? n : 'messages-square';
}

router.get('/admin', (req, res) => {
  const day = now() - 86400;
  const stats = one(`SELECT
    (SELECT COUNT(*) FROM users) users,
    (SELECT COUNT(*) FROM users WHERE created_at > ?) users_day,
    (SELECT COUNT(*) FROM posts) posts,
    (SELECT COUNT(*) FROM listings WHERE status = 'active') listings,
    (SELECT COUNT(*) FROM orders) orders,
    (SELECT COALESCE(SUM(price),0) FROM orders WHERE status = 'completed') turnover,
    (SELECT COALESCE(SUM(commission),0) FROM orders WHERE status = 'completed') income,
    (SELECT COALESCE(SUM(price),0) FROM orders WHERE status IN ('paid','disputed')) in_escrow,
    (SELECT COALESCE(SUM(balance),0) FROM users) balances,
    (SELECT COUNT(*) FROM disputes WHERE status = 'open') disputes,
    (SELECT COUNT(*) FROM withdrawals WHERE status = 'pending') withdrawals`, day);
  const recentOrders = all(`SELECT o.*, l.title, b.username buyer, s.username seller FROM orders o JOIN listings l ON l.id = o.listing_id
    JOIN users b ON b.id = o.buyer_id JOIN users s ON s.id = o.seller_id ORDER BY o.id DESC LIMIT 10`);
  res.render('admin/index', { title: 'Админ-панель', stats, recentOrders });
});

// ===== Users =====
router.get('/admin/users', (req, res) => {
  const q = String(req.query.q || '').trim();
  const where = q ? "WHERE username LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\'" : '';
  const like = '%' + q.replace(/[%_\\]/g, (c) => '\\' + c) + '%';
  const params = q ? [like, like] : [];
  const total = one(`SELECT COUNT(*) c FROM users ${where}`, ...params).c;
  const pg = paginate(total, req.query.page, 50);
  const users = all(`SELECT * FROM users ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...params, pg.perPage, pg.offset);
  res.render('admin/users', { title: 'Пользователи', users, pg, q });
});

router.get('/admin/users/:id(\\d+)', (req, res, next) => {
  const user = one('SELECT * FROM users WHERE id = ?', int(req.params.id));
  if (!user) return next();
  const txs = all('SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50', user.id);
  res.render('admin/user', { title: user.username, user, txs });
});

router.post('/admin/users/:id(\\d+)', (req, res, next) => {
  const user = one('SELECT * FROM users WHERE id = ?', int(req.params.id));
  if (!user) return next();
  const back = '/admin/users/' + user.id;
  require('../services/people').clear(); // role, ban or balance changes show up in nicknames right away
  const a = req.body.action;
  const canTouch = req.me.isAdmin || user.role === 'user';
  if (!canTouch) { req.flash('error', 'Модератор не может менять администрацию'); return res.redirect(back); }
  try {
    if (a === 'ban') {
      run('UPDATE users SET banned = 1, ban_reason = ? WHERE id = ?', String(req.body.reason || '').slice(0, 200) || null, user.id);
      run("UPDATE listings SET status = 'closed' WHERE seller_id = ? AND status = 'active'", user.id);
      run("DELETE FROM sessions WHERE json_extract(data, '$.userId') = ?", user.id);
      req.flash('success', 'Пользователь заблокирован');
    } else if (a === 'unban') {
      run('UPDATE users SET banned = 0, ban_reason = NULL WHERE id = ?', user.id);
      req.flash('success', 'Блокировка снята');
    } else if (a === 'role' && req.me.isAdmin) {
      if (user.id === req.me.id) throw new UserError('Нельзя менять свою роль');
      const role = ['user', 'moderator', 'admin'].includes(req.body.role) ? req.body.role : 'user';
      run('UPDATE users SET role = ? WHERE id = ?', role, user.id);
      req.flash('success', 'Роль изменена');
    } else if (a === 'balance' && req.me.isAdmin) {
      const sign = req.body.sign === '-' ? -1 : 1;
      const amount = parseMoney(req.body.amount);
      if (!(amount > 0)) throw new UserError('Некорректная сумма');
      const comment = String(req.body.comment || '').trim().slice(0, 200) || 'Корректировка администрацией';
      tx(() => moveBalance(user.id, sign * amount, 'admin', comment));
      notify(user.id, `Баланс изменён администрацией: ${sign > 0 ? '+' : '−'}${money(amount)}`, '/wallet');
      req.flash('success', 'Баланс изменён');
    } else if (a === 'title' && req.me.isAdmin) {
      run('UPDATE users SET title = ? WHERE id = ?', String(req.body.title || '').trim().slice(0, 60) || null, user.id);
      req.flash('success', 'Статус обновлён');
    }
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    req.flash('error', e.message);
  }
  res.redirect(back);
});

// ===== Disputes =====
router.get('/admin/disputes', (req, res) => {
  const status = req.query.status === 'resolved' ? 'resolved' : 'open';
  const disputes = all(`SELECT d.*, o.price, o.id AS order_id, l.title, b.username buyer, s.username seller, r.username resolver
    FROM disputes d JOIN orders o ON o.id = d.order_id JOIN listings l ON l.id = o.listing_id
    JOIN users b ON b.id = o.buyer_id JOIN users s ON s.id = o.seller_id LEFT JOIN users r ON r.id = d.resolved_by
    WHERE d.status = ? ORDER BY d.id ${status === 'open' ? 'ASC' : 'DESC'} LIMIT 100`, status);
  res.render('admin/disputes', { title: 'Споры', disputes, status });
});

router.post('/admin/orders/:id(\\d+)/resolve', (req, res) => {
  try {
    escrow.resolveDispute(int(req.params.id), req.me.id, req.body.decision, String(req.body.note || '').trim().slice(0, 1000));
    req.flash('success', 'Спор закрыт');
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    req.flash('error', e.message);
  }
  res.redirect('/market/orders/' + int(req.params.id));
});

// ===== Withdrawals (admin only) =====
router.get('/admin/withdrawals', requireAdmin, (req, res) => {
  const status = ['pending', 'done', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const items = all(`SELECT w.*, u.username FROM withdrawals w JOIN users u ON u.id = w.user_id WHERE w.status = ? ORDER BY w.id DESC LIMIT 200`, status);
  res.render('admin/withdrawals', { title: 'Выводы', items, status, METHODS });
});

router.post('/admin/withdrawals/:id(\\d+)', requireAdmin, (req, res) => {
  const w = one('SELECT * FROM withdrawals WHERE id = ?', int(req.params.id));
  if (w && w.status === 'pending') {
    tx(() => {
      if (req.body.action === 'done') {
        run("UPDATE withdrawals SET status = 'done', processed_at = ?, processed_by = ? WHERE id = ?", now(), req.me.id, w.id);
        notify(w.user_id, `Вывод ${money(w.amount)} выполнен`, '/wallet?tab=withdraw');
      } else {
        run("UPDATE withdrawals SET status = 'rejected', processed_at = ?, processed_by = ? WHERE id = ?", now(), req.me.id, w.id);
        moveBalance(w.user_id, w.amount, 'withdraw_cancel', `Заявка на вывод #${w.id} отклонена`);
        notify(w.user_id, `Заявка на вывод ${money(w.amount)} отклонена, деньги возвращены`, '/wallet?tab=withdraw');
      }
    });
  }
  res.redirect('/admin/withdrawals');
});

// ===== Forum structure (admin only) =====
router.get('/admin/forums', requireAdmin, (req, res) => {
  const cats = all('SELECT * FROM forum_categories ORDER BY position, id');
  const forums = all('SELECT f.*, (SELECT COUNT(*) FROM threads WHERE forum_id = f.id) threads FROM forums f ORDER BY position, id');
  for (const c of cats) c.forums = forums.filter((f) => f.category_id === c.id);
  res.render('admin/forums', { title: 'Структура форума', cats, iconNames });
});

router.post('/admin/forums', requireAdmin, (req, res) => {
  const b = req.body;
  const title = String(b.title || '').trim().slice(0, 100);
  const pos = int(b.position);
  try {
    switch (b.action) {
      case 'add_cat':
        if (!title) throw new UserError('Название обязательно');
        run('INSERT INTO forum_categories (title, position) VALUES (?, ?)', title, pos); break;
      case 'edit_cat':
        run('UPDATE forum_categories SET title = ?, position = ? WHERE id = ?', title, pos, int(b.id)); break;
      case 'del_cat':
        if (one('SELECT 1 FROM forums WHERE category_id = ?', int(b.id))) throw new UserError('Сначала удалите разделы категории');
        run('DELETE FROM forum_categories WHERE id = ?', int(b.id)); break;
      case 'add_forum':
        if (!title) throw new UserError('Название обязательно');
        run('INSERT INTO forums (category_id, title, description, position, staff_only, icon) VALUES (?, ?, ?, ?, ?, ?)',
          int(b.category_id), title, String(b.description || '').slice(0, 300), pos, b.staff_only ? 1 : 0, iconName(b.icon)); break;
      case 'edit_forum':
        run('UPDATE forums SET title = ?, description = ?, position = ?, staff_only = ?, category_id = ?, icon = ? WHERE id = ?',
          title, String(b.description || '').slice(0, 300), pos, b.staff_only ? 1 : 0, int(b.category_id), iconName(b.icon), int(b.id)); break;
      case 'del_forum':
        if (one('SELECT 1 FROM threads WHERE forum_id = ?', int(b.id))) throw new UserError('В разделе есть темы — перенесите или удалите их');
        run('DELETE FROM forums WHERE id = ?', int(b.id)); break;
    }
    req.flash('success', 'Сохранено');
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    req.flash('error', e.message);
  }
  res.redirect('/admin/forums');
});

// ===== Market categories (admin only) =====
router.get('/admin/market', requireAdmin, (req, res) => {
  const cats = all("SELECT c.*, (SELECT COUNT(*) FROM listings WHERE category_id = c.id) cnt FROM market_categories c ORDER BY CASE section WHEN 'Игры' THEN 1 WHEN 'Соцсети' THEN 2 WHEN 'Подписки и ключи' THEN 3 ELSE 4 END, position, id");
  const blocked = all(`SELECT l.id, l.title, l.price, u.username FROM listings l JOIN users u ON u.id = l.seller_id WHERE l.status = 'blocked' ORDER BY l.id DESC LIMIT 50`);
  res.render('admin/market', { title: 'Категории маркета', cats, blocked, iconNames });
});

router.post('/admin/market', requireAdmin, (req, res) => {
  const b = req.body;
  const title = String(b.title || '').trim().slice(0, 60);
  const slug = String(b.slug || '').trim().toLowerCase();
  const icon = iconName(b.icon) || 'package';
  const section = String(b.section || '').trim().slice(0, 40) || 'Другое';
  try {
    if (b.action === 'add' || b.action === 'edit') {
      if (!title || !/^[a-z0-9-]{2,30}$/.test(slug)) throw new UserError('Нужны название и slug (латиница, цифры, дефис)');
      const dup = one('SELECT id FROM market_categories WHERE slug = ?', slug);
      if (dup && dup.id !== int(b.id)) throw new UserError('Такой slug уже есть');
      if (b.action === 'add') run('INSERT INTO market_categories (slug, title, icon, section, position) VALUES (?, ?, ?, ?, ?)', slug, title, icon, section, int(b.position));
      else run('UPDATE market_categories SET slug = ?, title = ?, icon = ?, section = ?, position = ? WHERE id = ?', slug, title, icon, section, int(b.position), int(b.id));
    } else if (b.action === 'del') {
      if (one('SELECT 1 FROM listings WHERE category_id = ?', int(b.id))) throw new UserError('В категории есть объявления');
      run('DELETE FROM market_categories WHERE id = ?', int(b.id));
    }
    req.flash('success', 'Сохранено');
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    req.flash('error', e.message);
  }
  res.redirect('/admin/market');
});

// ===== Site settings (admin only) =====
router.get('/admin/settings', requireAdmin, (req, res) => {
  res.render('admin/settings', {
    title: 'Настройки сайта',
    s: {
      site_name: getSetting('site_name'),
      commission_percent: getSetting('commission_percent'),
      contact_email: getSetting('contact_email') || '',
      min_withdraw: (+getSetting('min_withdraw') / 100).toString(),
      test_payments: getSetting('test_payments'),
      registration_open: getSetting('registration_open'),
      theme: getSetting('theme') || '',
      icon_set: getSetting('icon_set') || require('../icons').DEFAULT_SET,
      font_set: getSetting('font_set') || 'f1',
      palette: getSetting('palette') || 'c1',
    },
    themes: listThemes(),
    iconSets: require('../icons').SETS,
  });
});

router.post('/admin/settings', requireAdmin, (req, res) => {
  const b = req.body;
  const pct = parseFloat(b.commission_percent);
  const minW = parseMoney(b.min_withdraw);
  if (!(pct >= 0 && pct <= 50) || !(minW >= 0)) {
    req.flash('error', 'Комиссия 0–50%, минимальный вывод — число');
    return res.redirect('/admin/settings');
  }
  setSetting('site_name', String(b.site_name || 'Rizz').trim().slice(0, 40) || 'Rizz');
  setSetting('commission_percent', pct);
  const email = String(b.contact_email || '').trim().slice(0, 120);
  setSetting('contact_email', /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) ? email : '');
  setSetting('min_withdraw', minW);
  setSetting('test_payments', b.test_payments ? '1' : '0');
  setSetting('registration_open', b.registration_open ? '1' : '0');
  setSetting('theme', themeExists(b.theme) ? b.theme : '');
  if (Object.hasOwn(require('../icons').SETS, b.icon_set)) setSetting('icon_set', b.icon_set);
  if (/^f[1-6]$/.test(b.font_set || '')) setSetting('font_set', b.font_set);
  if (/^(p[1-6]|c[1-8])$/.test(b.palette || '')) setSetting('palette', b.palette);
  req.flash('success', 'Настройки сохранены');
  res.redirect('/admin/settings');
});

module.exports = router;
