'use strict';
const path = require('path');
const express = require('express');
const { run } = require('./db');
const { sessionMiddleware, locals, csrf } = require('./middleware');
const escrow = require('./services/escrow');

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.set('trust proxy', process.env.TRUST_PROXY === '1');
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; form-action 'self'",
  });
  next();
});
app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));
app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use(sessionMiddleware());
app.use(locals);
app.use(csrf);

app.use(require('./routes/auth'));
app.use(require('./routes/forum'));
app.use(require('./routes/market'));
app.use(require('./routes/wallet'));
app.use(require('./routes/users'));
app.use(require('./routes/admin'));
app.use(require('./routes/giveaways'));

// dark/light switch stored in a cookie
app.get('/theme/:name(dark|light)', (req, res) => {
  res.cookie('theme', req.params.name, { maxAge: 365 * 86400000, sameSite: 'lax', httpOnly: false });
  const back = req.get('referer');
  res.redirect(back && back.startsWith(`${req.protocol}://${req.get('host')}/`) ? back : '/');
});

app.use(require('./routes/home'));
app.get('/rules', (req, res) => res.render('rules', { title: 'Правила' }));
app.get('/about', (req, res) => {
  const { all, one, getSetting } = require('./db');
  const team = all("SELECT username, role, title FROM users WHERE role IN ('admin', 'moderator') AND banned = 0 ORDER BY role = 'admin' DESC, id");
  const stats = one(`SELECT (SELECT COUNT(*) FROM users) users, (SELECT COUNT(*) FROM threads) threads, (SELECT COUNT(*) FROM posts) posts,
    (SELECT COUNT(*) FROM orders WHERE status = 'completed') deals, (SELECT MIN(created_at) FROM users) since`);
  res.render('about', { title: 'О проекте', team, stats, commission: getSetting('commission_percent'), contact: getSetting('contact_email') || '' });
});

app.use((req, res) => res.status(404).render('error', { title: 'Не найдено', code: 404, message: 'Страница не найдена или у вас нет к ней доступа' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('error', { title: 'Ошибка', code: 500, message: 'Что-то пошло не так. Попробуйте ещё раз.' });
});

// background jobs: finish orders whose guarantee expired, drop stale sessions
function jobs() {
  try {
    const n = escrow.autoRelease();
    if (n) console.log(`[escrow] auto-completed ${n} order(s)`);
    const g = require('./services/giveaways').finishDue();
    if (g) console.log(`[giveaways] finished ${g}`);
    run('DELETE FROM sessions WHERE expires < ?', Date.now());
  } catch (e) { console.error('[jobs]', e); }
}
jobs();
setInterval(jobs, 60 * 1000).unref();

const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
app.listen(PORT, HOST, () => console.log(`Listening on http://localhost:${PORT}`));
