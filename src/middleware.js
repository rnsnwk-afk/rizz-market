'use strict';
const crypto = require('crypto');
const session = require('express-session');
const { one, run, now, getSetting } = require('./db');
const util = require('./util');
const icons = require('./icons');
const people = require('./services/people');

class SqliteStore extends session.Store {
  get(sid, cb) {
    try {
      const r = one('SELECT data, expires FROM sessions WHERE sid = ?', sid);
      if (!r || r.expires < Date.now()) return cb(null, null);
      cb(null, JSON.parse(r.data));
    } catch (e) { cb(e); }
  }
  set(sid, sess, cb) {
    try {
      const exp = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 86400000;
      run('INSERT INTO sessions (sid, data, expires) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires = excluded.expires',
        sid, JSON.stringify(sess), exp);
      cb && cb(null);
    } catch (e) { cb && cb(e); }
  }
  destroy(sid, cb) {
    try { run('DELETE FROM sessions WHERE sid = ?', sid); cb && cb(null); } catch (e) { cb && cb(e); }
  }
  touch(sid, sess, cb) { this.set(sid, sess, cb); }
}

function sessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  let s = getSetting('session_secret');
  if (!s) {
    s = crypto.randomBytes(32).toString('hex');
    run('INSERT INTO settings (key, value) VALUES (?, ?)', 'session_secret', s);
  }
  return s;
}

const sessionMiddleware = () => session({
  store: new SqliteStore(),
  secret: sessionSecret(),
  name: 'sid',
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === '1', maxAge: 30 * 86400000 },
});

const STAFF = ['moderator', 'admin'];
const fs = require('fs');
const path = require('path');
const THEMES_DIR = path.join(__dirname, '..', 'public', 'themes');
const themeExists = (t) => /^[a-z0-9-]{1,20}$/.test(t || '') && fs.existsSync(path.join(THEMES_DIR, t + '.css'));
function listThemes() {
  return fs.readdirSync(THEMES_DIR).filter((f) => /^[a-z0-9-]+\.css$/.test(f)).sort().map((f) => {
    const id = f.replace(/\.css$/, '');
    const m = fs.readFileSync(path.join(THEMES_DIR, f), 'utf8').match(/Theme:\s*(.+?)\s*\*\//);
    return { id, name: m ? m[1] : id };
  });
}

// Loads current user, CSRF token, counters and view helpers into res.locals
// cache-busting token for /static assets: newest mtime of css/js/themes
function assetVersion() {
  let v = 0;
  for (const dir of ['css', 'js', 'themes']) {
    const d = path.join(__dirname, '..', 'public', dir);
    for (const f of fs.readdirSync(d)) v = Math.max(v, fs.statSync(path.join(d, f)).mtimeMs);
  }
  return Math.floor(v).toString(36);
}
let assetV = assetVersion(), assetCheckedAt = Date.now();

function locals(req, res, next) {
  if (Date.now() - assetCheckedAt > 5000) { assetV = assetVersion(); assetCheckedAt = Date.now(); }
  res.locals.v = assetV;
  // icon set: ?icons=<id> previews without changing the site setting
  const iconSet = [String(req.query.icons || ''), getSetting('icon_set')].find((s) => Object.hasOwn(icons.SETS, s)) || icons.DEFAULT_SET;
  res.locals.iconSet = iconSet;
  const FONT_SETS = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'];
  const PALETTES = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
  res.locals.palette = [String(req.query.palette || ''), getSetting('palette')].find((x) => PALETTES.includes(x)) || 'c1';
  res.locals.fontSet = [String(req.query.font || ''), getSetting('font_set')].find((f) => FONT_SETS.includes(f)) || 'f4';
  res.locals.u = Object.assign(Object.create(util), { icon: (name, cls) => icons.render(iconSet, name, cls), person: people.person });
  res.locals.siteName = getSetting('site_name');
  // ?theme=d05 previews a theme without changing the site setting
  const preview = String(req.query.theme || '').toLowerCase();
  const cookieTheme = (/(?:^|;\s*)theme=([a-z0-9-]+)/.exec(req.headers.cookie || '') || [])[1];
  res.locals.theme = [preview, cookieTheme, getSetting('theme')].find((t) => t === 'dark' || themeExists(t)) || '';
  if (res.locals.theme === 'dark') res.locals.theme = '';
  res.locals.cookieOk = /(?:^|;\s*)cookie_ok=1/.test(req.headers.cookie || '');
  res.locals.path = req.path;
  res.locals.query = req.query;
  res.locals.me = null;
  res.locals.flash = req.session.flash || [];
  if (req.session.flash) { delete req.session.flash; }

  if (req.session.userId) {
    const me = one('SELECT * FROM users WHERE id = ?', req.session.userId);
    if (!me) {
      delete req.session.userId;
    } else {
      me.isStaff = STAFF.includes(me.role);
      me.isAdmin = me.role === 'admin';
      req.me = me;
      res.locals.me = me;
      if (!me.last_seen || now() - me.last_seen > 60) run('UPDATE users SET last_seen = ? WHERE id = ?', now(), me.id);
      res.locals.unreadNotifs = one('SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND is_read = 0', me.id).c;
      res.locals.unreadMsgs = one(`SELECT COUNT(*) c FROM messages m JOIN conversations c ON c.id = m.conversation_id
        WHERE (c.user1_id = ? OR c.user2_id = ?) AND m.sender_id != ? AND m.is_read = 0`, me.id, me.id, me.id).c;
    }
  }

  if (!req.session.csrf && (req.method === 'GET' || req.session.userId)) {
    req.session.csrf = crypto.randomBytes(24).toString('hex');
  }
  res.locals.csrf = req.session.csrf || '';

  req.flash = (type, text) => { (req.session.flash ||= []).push({ type, text }); };
  next();
}

function csrf(req, res, next) {
  if (req.method !== 'POST') return next();
  const t = (req.body && req.body._csrf) || req.get('x-csrf-token');
  if (!t || !req.session.csrf || t.length !== req.session.csrf.length ||
      !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(req.session.csrf))) {
    return res.status(403).render('error', { title: 'Ошибка', code: 403, message: 'Сессия устарела. Обновите страницу и попробуйте снова.' });
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.me) {
    req.flash('info', 'Войдите, чтобы продолжить');
    return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  }
  if (req.me.banned && req.method === 'POST' && !req.path.startsWith('/logout')) {
    req.flash('error', 'Ваш аккаунт заблокирован' + (req.me.ban_reason ? ': ' + req.me.ban_reason : ''));
    return res.redirect('back');
  }
  next();
}

function requireStaff(req, res, next) {
  if (!req.me || !req.me.isStaff) return res.status(403).render('error', { title: 'Нет доступа', code: 403, message: 'Раздел только для модераторов' });
  next();
}

function requireAdmin(req, res, next) {
  if (!req.me || !req.me.isAdmin) return res.status(403).render('error', { title: 'Нет доступа', code: 403, message: 'Раздел только для администраторов' });
  next();
}

// Very small in-memory rate limiter: max `limit` hits per `windowSec` per key
function rateLimit(name, limit, windowSec) {
  const hits = new Map();
  return (req, res, next) => {
    if (req.method !== 'POST') return next();
    const key = name + ':' + (req.me ? 'u' + req.me.id : req.ip);
    const t = Date.now();
    const arr = (hits.get(key) || []).filter((x) => t - x < windowSec * 1000);
    if (arr.length >= limit) {
      req.flash('error', 'Слишком часто. Подождите немного.');
      return res.redirect('back');
    }
    arr.push(t);
    hits.set(key, arr);
    next();
  };
}

module.exports = { listThemes, themeExists, sessionMiddleware, locals, csrf, requireAuth, requireStaff, requireAdmin, rateLimit, STAFF };
