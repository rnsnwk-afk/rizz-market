'use strict';
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { one, run, now, getSetting } = require('../db');
const { rateLimit } = require('../middleware');

const safeNext = (n) => (typeof n === 'string' && /^\/(?!\/)/.test(n) ? n : '/');

router.get('/login', (req, res) => {
  if (req.me) return res.redirect('/');
  res.render('login', { title: 'Вход', next: safeNext(req.query.next), form: {} });
});

router.post('/login', rateLimit('login', 10, 300), (req, res) => {
  const { login = '', password = '' } = req.body;
  const user = one('SELECT * FROM users WHERE username = ? OR email = ?', login.trim(), login.trim());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    req.flash('error', 'Неверный логин или пароль');
    return res.redirect('/login?next=' + encodeURIComponent(safeNext(req.body.next)));
  }
  req.session.regenerate((err) => {
    if (err) throw err;
    req.session.userId = user.id;
    req.session.flash = [{ type: 'success', text: `С возвращением, ${user.username}!` }];
    res.redirect(safeNext(req.body.next));
  });
});

router.get('/register', (req, res) => {
  if (req.me) return res.redirect('/');
  res.render('register', { title: 'Регистрация', form: {}, open: getSetting('registration_open') === '1' });
});

router.post('/register', rateLimit('register', 5, 3600), (req, res) => {
  if (getSetting('registration_open') !== '1') return res.redirect('/register');
  const username = String(req.body.username || '').trim();
  const email = String(req.body.email || '').trim();
  const password = String(req.body.password || '');
  const errors = [];
  if (!/^[A-Za-z0-9_\-а-яА-ЯёЁ]{3,24}$/.test(username)) errors.push('Логин: 3–24 символа, буквы, цифры, _ и -');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Некорректный email');
  if (password.length < 8) errors.push('Пароль должен быть не короче 8 символов');
  if (password !== req.body.password2) errors.push('Пароли не совпадают');
  if (!errors.length && one('SELECT 1 FROM users WHERE username = ?', username)) errors.push('Этот логин уже занят');
  if (!errors.length && one('SELECT 1 FROM users WHERE email = ?', email)) errors.push('Этот email уже зарегистрирован');
  if (errors.length) {
    res.locals.flash = errors.map((text) => ({ type: 'error', text }));
    return res.render('register', { title: 'Регистрация', form: { username, email }, open: true });
  }
  // the very first account becomes admin
  const isFirst = !one('SELECT 1 FROM users LIMIT 1');
  const r = run('INSERT INTO users (username, email, password_hash, role, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?)',
    username, email, bcrypt.hashSync(password, 10), isFirst ? 'admin' : 'user', now(), now());
  req.session.regenerate((err) => {
    if (err) throw err;
    req.session.userId = Number(r.lastInsertRowid);
    req.session.flash = [{ type: 'success', text: 'Добро пожаловать! Аккаунт создан.' }];
    res.redirect('/');
  });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

module.exports = router;
