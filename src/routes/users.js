'use strict';
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { one, all, run, tx, now } = require('../db');
const { requireAuth, rateLimit } = require('../middleware');
const { int, paginate } = require('../util');
const fs = require('fs');
const path = require('path');
const express = require('express');
const people = require('../services/people');

// ===== avatars: the browser crops to 256×256 and posts the image bytes =====
const AVA_DIR = process.env.AVATAR_DIR || path.join(__dirname, '..', '..', 'data', 'avatars');
fs.mkdirSync(AVA_DIR, { recursive: true });
function imageType(b) {
  if (b.length > 16 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (b.length > 16 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 16 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
const avatarFile = (id) => path.join(AVA_DIR, Number(id) + '.img');

const rawImage = express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '400kb' });
const readImage = (req, res, next) => rawImage(req, res, (err) => err
  ? res.status(err.status === 413 ? 413 : 400).json({ error: err.status === 413 ? 'Файл больше 400 КБ' : 'Не удалось прочитать файл' })
  : next());

router.post('/account/avatar', requireAuth, rateLimit('avatar', 10, 600), readImage, (req, res) => {
    const buf = Buffer.isBuffer(req.body) ? req.body : null;
    if (!buf || !imageType(buf)) return res.status(400).json({ error: 'Нужна картинка PNG, JPEG или WebP до 400 КБ' });
    fs.writeFileSync(avatarFile(req.me.id), buf);
    run('UPDATE users SET avatar_v = ? WHERE id = ?', now(), req.me.id);
    people.forget(req.me.username);
    res.json({ ok: true });
  });

router.post('/account/avatar/delete', requireAuth, (req, res) => {
  fs.rmSync(avatarFile(req.me.id), { force: true });
  run('UPDATE users SET avatar_v = 0 WHERE id = ?', req.me.id);
  people.forget(req.me.username);
  req.flash('success', 'Фото удалено');
  res.redirect('/account');
});

router.get('/avatars/:id(\\d+)', (req, res, next) => {
  let buf;
  try { buf = fs.readFileSync(avatarFile(req.params.id)); } catch { return next(); }
  const type = imageType(buf);
  if (!type) return next();
  res.set({ 'Content-Type': type, 'Content-Security-Policy': "default-src 'none'",
    'Cache-Control': req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache' });
  res.send(buf);
});

router.get('/users/:name', (req, res, next) => {
  const user = one('SELECT * FROM users WHERE username = ?', req.params.name);
  if (!user) return next();
  const stats = one(`SELECT
    (SELECT COUNT(*) FROM posts WHERE user_id = ?) posts,
    (SELECT COUNT(*) FROM threads WHERE user_id = ?) threads,
    (SELECT COUNT(*) FROM orders WHERE seller_id = ? AND status = 'completed') sales,
    (SELECT COUNT(*) FROM orders WHERE buyer_id = ? AND status = 'completed') purchases,
    (SELECT COUNT(*) FROM reviews WHERE target_id = ? AND positive = 1) pos,
    (SELECT COUNT(*) FROM reviews WHERE target_id = ? AND positive = 0) neg`,
  user.id, user.id, user.id, user.id, user.id, user.id);
  const tab = ['posts', 'threads', 'listings', 'reviews'].includes(req.query.tab) ? req.query.tab : 'posts';
  let rows = [];
  if (tab === 'posts') rows = all(`SELECT p.id, p.body, p.created_at, p.likes, t.title, t.id AS thread_id FROM posts p JOIN threads t ON t.id = p.thread_id
    WHERE p.user_id = ? ORDER BY p.id DESC LIMIT 20`, user.id);
  if (tab === 'threads') rows = all(`SELECT t.*, f.title AS forum_title FROM threads t JOIN forums f ON f.id = t.forum_id WHERE t.user_id = ? ORDER BY t.id DESC LIMIT 30`, user.id);
  if (tab === 'listings') rows = all(`SELECT l.id, l.title, l.price, l.created_at FROM listings l WHERE l.seller_id = ? AND l.status = 'active' ORDER BY l.bumped_at DESC LIMIT 50`, user.id);
  if (tab === 'reviews') rows = all(`SELECT r.*, a.username AS author, l.title FROM reviews r JOIN users a ON a.id = r.author_id
    JOIN orders o ON o.id = r.order_id JOIN listings l ON l.id = o.listing_id WHERE r.target_id = ? ORDER BY r.id DESC LIMIT 50`, user.id);
  res.render('user/profile', { title: user.username, user, stats, tab, rows });
});

// ===== Account settings =====
router.get('/account', requireAuth, (req, res) => {
  const sessions = one("SELECT COUNT(*) c FROM sessions WHERE json_extract(data, '$.userId') = ? AND expires > ?", req.me.id, Date.now()).c;
  res.render('user/account', { title: 'Настройки', sessions });
});

router.post('/account/sessions', requireAuth, (req, res) => {
  const r = run("DELETE FROM sessions WHERE sid != ? AND json_extract(data, '$.userId') = ?", req.sessionID, req.me.id);
  req.flash('success', r.changes ? `Завершено сеансов: ${r.changes}` : 'Других активных сеансов нет');
  res.redirect('/account#security');
});

// ===== members =====
router.get('/members', (req, res) => {
  const tab = ['active', 'sellers', 'new'].includes(req.query.tab) ? req.query.tab : 'active';
  const order = { active: 'posts DESC, u.likes DESC', sellers: 'sales DESC, pos DESC', new: 'u.created_at DESC' }[tab];
  const users = all(`SELECT u.id, u.username, u.role, u.title, u.likes, u.created_at, u.last_seen, u.banned,
      (SELECT COUNT(*) FROM posts WHERE user_id = u.id) AS posts,
      (SELECT COUNT(*) FROM orders WHERE seller_id = u.id AND status = 'completed') AS sales,
      (SELECT COUNT(*) FROM reviews WHERE target_id = u.id AND positive = 1) AS pos
    FROM users u WHERE u.banned = 0 ORDER BY ${order} LIMIT 60`);
  res.render('user/members', { title: 'Участники', users, tab });
});

router.post('/account', requireAuth, (req, res) => {
  const title = String(req.body.title || '').trim().slice(0, 60);
  const about = String(req.body.about || '').trim().slice(0, 2000);
  run('UPDATE users SET title = ?, about = ? WHERE id = ?', title || null, about || null, req.me.id);
  req.flash('success', 'Профиль сохранён');
  res.redirect('/account');
});

router.post('/account/password', requireAuth, rateLimit('pw', 5, 600), (req, res) => {
  const { current = '', password = '', password2 = '' } = req.body;
  if (!bcrypt.compareSync(current, req.me.password_hash)) req.flash('error', 'Текущий пароль неверен');
  else if (password.length < 8) req.flash('error', 'Новый пароль должен быть не короче 8 символов');
  else if (password !== password2) req.flash('error', 'Пароли не совпадают');
  else {
    run('UPDATE users SET password_hash = ? WHERE id = ?', bcrypt.hashSync(password, 10), req.me.id);
    // log out other sessions
    run("DELETE FROM sessions WHERE sid != ? AND json_extract(data, '$.userId') = ?", req.sessionID, req.me.id);
    req.flash('success', 'Пароль изменён');
  }
  res.redirect('/account');
});

// ===== Notifications =====
router.get('/notifications', requireAuth, (req, res) => {
  const items = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100', req.me.id);
  run('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', req.me.id);
  res.render('user/notifications', { title: 'Уведомления', items });
});

// ===== Private messages =====
function convFor(a, b) {
  const [x, y] = a < b ? [a, b] : [b, a];
  let c = one('SELECT * FROM conversations WHERE user1_id = ? AND user2_id = ?', x, y);
  if (!c) {
    const r = run('INSERT INTO conversations (user1_id, user2_id, last_at) VALUES (?, ?, ?)', x, y, now());
    c = one('SELECT * FROM conversations WHERE id = ?', r.lastInsertRowid);
  }
  return c;
}

router.get('/messages', requireAuth, (req, res) => {
  const convs = all(`SELECT c.id, c.last_at, u.username, u.role,
      (SELECT body FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_body,
      (SELECT COUNT(*) FROM messages WHERE conversation_id = c.id AND sender_id != ? AND is_read = 0) AS unread
    FROM conversations c JOIN users u ON u.id = CASE WHEN c.user1_id = ? THEN c.user2_id ELSE c.user1_id END
    WHERE (c.user1_id = ? OR c.user2_id = ?) AND EXISTS (SELECT 1 FROM messages WHERE conversation_id = c.id)
    ORDER BY c.last_at DESC`, req.me.id, req.me.id, req.me.id, req.me.id);
  res.render('user/messages', { title: 'Сообщения', convs });
});

router.get('/messages/to/:name', requireAuth, (req, res, next) => {
  const other = one('SELECT id FROM users WHERE username = ?', req.params.name);
  if (!other || other.id === req.me.id) return next();
  res.redirect('/messages/' + convFor(req.me.id, other.id).id);
});

function loadConv(req) {
  const c = one('SELECT * FROM conversations WHERE id = ?', int(req.params.id));
  if (!c || (c.user1_id !== req.me.id && c.user2_id !== req.me.id)) return null;
  c.other = one('SELECT id, username, role, last_seen, banned FROM users WHERE id = ?', c.user1_id === req.me.id ? c.user2_id : c.user1_id);
  return c;
}

router.get('/messages/:id(\\d+)', requireAuth, (req, res, next) => {
  const c = loadConv(req);
  if (!c) return next();
  const total = one('SELECT COUNT(*) n FROM messages WHERE conversation_id = ?', c.id).n;
  const pg = paginate(total, req.query.page || Math.ceil(total / 50), 50);
  const msgs = all(`SELECT m.*, u.username FROM messages m JOIN users u ON u.id = m.sender_id
    WHERE m.conversation_id = ? ORDER BY m.id LIMIT ? OFFSET ?`, c.id, pg.perPage, pg.offset);
  run('UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ? AND is_read = 0', c.id, req.me.id);
  res.render('user/conversation', { title: 'Диалог с ' + c.other.username, c, msgs, pg });
});

router.post('/messages/:id(\\d+)', requireAuth, rateLimit('pm', 20, 60), (req, res, next) => {
  const c = loadConv(req);
  if (!c) return next();
  const body = String(req.body.body || '').trim();
  if (!body || body.length > 5000) { req.flash('error', 'Пустое или слишком длинное сообщение'); return res.redirect('/messages/' + c.id); }
  tx(() => {
    run('INSERT INTO messages (conversation_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)', c.id, req.me.id, body, now());
    run('UPDATE conversations SET last_at = ? WHERE id = ?', now(), c.id);
  });
  res.redirect('/messages/' + c.id + '#bottom');
});

module.exports = router;
