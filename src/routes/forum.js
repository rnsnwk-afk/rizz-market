'use strict';
const router = require('express').Router();
const { one, all, run, tx, now, notify, UserError } = require('../db');
const { requireAuth, requireStaff, rateLimit } = require('../middleware');
const { paginate, int, excerpt, firstImage, prefixAllowed, PREFIXES } = require('../util');
const { recentActivity } = require('../services/activity');
const gw = require('../services/giveaways');

const THREADS_PER_PAGE = 25;
const FEED_SORTS = {
  last: { label: 'По последнему ответу', sql: 't.last_post_at DESC' },
  new: { label: 'По дате создания', sql: 't.created_at DESC' },
  views: { label: 'По просмотрам', sql: 't.views DESC' },
  replies: { label: 'По числу ответов', sql: 't.replies DESC, t.last_post_at DESC' },
};
const POSTS_PER_PAGE = 20;
const userCols = `u.username, u.role, u.title AS user_title, u.likes AS user_likes, u.created_at AS user_created, u.banned AS user_banned,
  (SELECT COUNT(*) FROM posts WHERE user_id = u.id) AS user_posts`;

// ===== feed helpers =====
const FEED_SQL = `SELECT t.*, f.title AS forum_title, f.icon AS forum_icon, u.username, u.role, lu.username AS last_user,
    fp.id AS first_post_id, fp.body AS first_body, fp.likes AS first_likes,
    g.prize AS gw_prize, g.status AS gw_status, g.ends_at AS gw_ends
  FROM threads t JOIN forums f ON f.id = t.forum_id JOIN users u ON u.id = t.user_id LEFT JOIN users lu ON lu.id = t.last_post_user_id
  LEFT JOIN giveaways g ON g.thread_id = t.id
  LEFT JOIN posts fp ON fp.id = (SELECT MIN(id) FROM posts WHERE thread_id = t.id)`;

// Feed cards: last reply preview, the viewer's like on the opening post, first image.
function decorate(threads, meId) {
  if (!threads.length) return threads;
  const ids = threads.map((t) => t.id);
  const marks = ids.map(() => '?').join(',');
  const rows = all(`SELECT p.id, p.thread_id, p.body, p.created_at, u.username FROM posts p JOIN users u ON u.id = p.user_id
    WHERE p.id IN (SELECT MAX(id) FROM posts WHERE thread_id IN (${marks}) GROUP BY thread_id)`, ...ids);
  const last = new Map(rows.map((r) => [r.thread_id, r]));
  const liked = meId ? new Set(all(`SELECT post_id FROM post_likes WHERE user_id = ? AND post_id IN (${threads.map(() => '?').join(',')})`,
    meId, ...threads.map((t) => t.first_post_id || 0)).map((r) => r.post_id)) : new Set();
  const t0 = now();
  return threads.map((t) => {
    const lp = last.get(t.id);
    const reply = lp && lp.id !== t.first_post_id ? { id: lp.id, username: lp.username, at: lp.created_at, text: excerpt(lp.body, 160) } : null;
    return { ...t, last_post_id: lp && lp.id, reply, liked: liked.has(t.first_post_id),
      excerpt: excerpt(t.first_body, 420), image: firstImage(t.first_body),
      hot: !t.pinned && t.replies >= 3 && t0 - t.last_post_at < 7 * 86400 };
  });
}

function boardList() {
  const cats = all('SELECT * FROM forum_categories ORDER BY position, id');
  const forums = all(`SELECT f.*,
      (SELECT COUNT(*) FROM threads t WHERE t.forum_id = f.id) AS thread_count,
      (SELECT COALESCE(SUM(t.replies + 1), 0) FROM threads t WHERE t.forum_id = f.id) AS post_count,
      lt.id AS last_thread_id, lt.title AS last_thread_title, lt.last_post_at, lu.username AS last_user
    FROM forums f
    LEFT JOIN threads lt ON lt.id = (SELECT id FROM threads WHERE forum_id = f.id ORDER BY last_post_at DESC LIMIT 1)
    LEFT JOIN users lu ON lu.id = lt.last_post_user_id
    ORDER BY f.position, f.id`);
  for (const c of cats) c.forums = forums.filter((f) => f.category_id === c.id);
  return cats;
}

router.get('/', (req, res) => {
  const tab = ['feed', 'hot', 'boards'].includes(req.query.tab) ? req.query.tab : 'feed';
  const sort = Object.hasOwn(FEED_SORTS, req.query.sort) ? req.query.sort : 'last';
  const meId = req.me && req.me.id;
  let threads = [], pins = [];
  if (tab === 'feed') {
    pins = all(`${FEED_SQL} WHERE t.pinned = 1 ORDER BY t.last_post_at DESC LIMIT 5`);
    threads = decorate(all(`${FEED_SQL} WHERE t.pinned = 0 ORDER BY ${FEED_SORTS[sort].sql} LIMIT 20`), meId);
  }
  if (tab === 'hot') threads = decorate(all(`${FEED_SQL} WHERE t.last_post_at > ? ORDER BY (t.replies * 4 + t.views / 40.0) DESC LIMIT 20`, now() - 14 * 86400), meId);
  const stats = one(`SELECT (SELECT COUNT(*) FROM threads) threads, (SELECT COUNT(*) FROM posts) posts, (SELECT COUNT(*) FROM users) users,
    (SELECT COUNT(*) FROM orders WHERE status = 'completed') deals,
    (SELECT username FROM users ORDER BY id DESC LIMIT 1) newest`);
  const hot = all(`${FEED_SQL} WHERE t.replies > 0 AND t.last_post_at > ? ORDER BY (t.replies * 4 + t.views / 40.0) DESC LIMIT 4`, now() - 14 * 86400);
  const featured = gw.active(1)[0] || null;
  const since = now() - 900;
  stats.online = one('SELECT COUNT(*) total FROM users WHERE last_seen > ?', since).total;
  // guests: sessions without a user that were touched in the last 15 minutes (expiry slides 30 days ahead)
  stats.guests = one("SELECT COUNT(*) c FROM sessions WHERE json_extract(data, '$.userId') IS NULL AND expires > ?", Date.now() + 30 * 86400000 - 900000).c;
  const online = all('SELECT username FROM users WHERE last_seen > ? ORDER BY last_seen DESC LIMIT 30', since);
  const market = all(`${require('./home').CARD_SQL} WHERE l.status = 'active' ORDER BY l.bumped_at DESC LIMIT 5`);
  const top = all(`SELECT u.username, COUNT(o.id) AS deals FROM orders o JOIN users u ON u.id = o.seller_id
    WHERE o.status = 'completed' AND o.closed_at > ? GROUP BY u.id ORDER BY deals DESC, MAX(o.closed_at) DESC LIMIT 5`, now() - 30 * 86400);
  res.render('forum/index', { title: 'Форум', tab, sort, sorts: FEED_SORTS, boards: boardList(), threads, pins, hot, featured, stats, online, market, top });
});

router.get('/forums/:id', (req, res, next) => {
  const forum = one(`SELECT f.*, c.title AS cat_title,
      (SELECT COUNT(*) FROM threads WHERE forum_id = f.id) AS thread_count,
      (SELECT COALESCE(SUM(replies + 1), 0) FROM threads WHERE forum_id = f.id) AS post_count
    FROM forums f JOIN forum_categories c ON c.id = f.category_id WHERE f.id = ?`, int(req.params.id));
  if (!forum) return next();
  const pg = paginate(forum.thread_count, req.query.page, THREADS_PER_PAGE);
  const pins = pg.page === 1 ? all(`${FEED_SQL} WHERE t.forum_id = ? AND t.pinned = 1 ORDER BY t.last_post_at DESC`, forum.id) : [];
  const threads = decorate(all(`${FEED_SQL} WHERE t.forum_id = ? AND t.pinned = 0 ORDER BY t.last_post_at DESC LIMIT ? OFFSET ?`, forum.id, pg.perPage, pg.offset), req.me && req.me.id);
  res.render('forum/forum', { title: forum.title, forum, threads, pins, pg, ticker: recentActivity() });
});

// ===== new thread: from a board or from the global "Новая тема" button =====
function writableForums(me) {
  return all(`SELECT f.id, f.title, f.icon, c.title AS cat_title FROM forums f JOIN forum_categories c ON c.id = f.category_id
    ${me.isStaff ? '' : 'WHERE f.staff_only = 0'} ORDER BY c.position, c.id, f.position, f.id`);
}
const threadLimit = rateLimit('thread', 5, 600);

function createThread(req, res, forum, back) {
  if (forum.staff_only && !req.me.isStaff) { req.flash('error', 'В этом разделе темы создаёт только администрация'); return res.redirect(back); }
  const title = String(req.body.title || '').trim();
  const body = String(req.body.body || '').trim();
  if (title.length < 3 || title.length > 150 || body.length < 2 || body.length > 50000) {
    req.flash('error', 'Заголовок: 3–150 символов, текст: до 50 000 символов');
    return res.redirect(back);
  }
  const prefix = String(req.body.prefix || '');
  if (!prefixAllowed(prefix, req.me.isStaff)) { req.flash('error', 'Такой префикс ставит только администрация'); return res.redirect(back); }
  const id = tx(() => {
    const t = now();
    const r = run('INSERT INTO threads (forum_id, user_id, title, prefix, last_post_at, last_post_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      forum.id, req.me.id, title, prefix, t, req.me.id, t);
    const tid = Number(r.lastInsertRowid);
    run('INSERT INTO posts (thread_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', tid, req.me.id, body, t);
    run('INSERT OR IGNORE INTO watches (user_id, thread_id, created_at) VALUES (?, ?, ?)', req.me.id, tid, t);
    return tid;
  });
  res.redirect('/threads/' + id);
}

router.get('/new', requireAuth, (req, res) => {
  res.render('forum/new', { title: 'Новая тема', forum: null, forums: writableForums(req.me), selected: int(req.query.forum) });
});
router.post('/new', requireAuth, threadLimit, (req, res) => {
  const forum = one('SELECT * FROM forums WHERE id = ?', int(req.body.forum_id));
  if (!forum) { req.flash('error', 'Выберите раздел'); return res.redirect('/new'); }
  createThread(req, res, forum, '/new?forum=' + forum.id);
});

router.get('/forums/:id/new', requireAuth, (req, res, next) => {
  const forum = one('SELECT * FROM forums WHERE id = ?', int(req.params.id));
  if (!forum) return next();
  if (forum.staff_only && !req.me.isStaff) { req.flash('error', 'В этом разделе темы создаёт только администрация'); return res.redirect('/forums/' + forum.id); }
  res.render('forum/new', { title: 'Новая тема', forum, forums: writableForums(req.me), selected: forum.id });
});
router.post('/forums/:id/new', requireAuth, threadLimit, (req, res, next) => {
  const forum = one('SELECT * FROM forums WHERE id = ?', int(req.params.id));
  if (!forum) return next();
  createThread(req, res, forum, `/forums/${forum.id}/new`);
});

router.get('/threads/:id', (req, res, next) => {
  const thread = one(`SELECT t.*, f.title AS forum_title, f.icon AS forum_icon, f.id AS forum_id, u.username AS author, u.role AS author_role
    FROM threads t JOIN forums f ON f.id = t.forum_id JOIN users u ON u.id = t.user_id WHERE t.id = ?`, int(req.params.id));
  if (!thread) return next();
  run('UPDATE threads SET views = views + 1 WHERE id = ?', thread.id);
  const total = one('SELECT COUNT(*) c FROM posts WHERE thread_id = ?', thread.id).c;
  const page = req.query.page === 'last' ? Math.ceil(total / POSTS_PER_PAGE) : req.query.page;
  const pg = paginate(total, page, POSTS_PER_PAGE);
  const posts = all(`SELECT p.*, ${userCols} ${req.me ? ', (SELECT 1 FROM post_likes WHERE post_id = p.id AND user_id = ?) AS liked' : ''}
    FROM posts p JOIN users u ON u.id = p.user_id WHERE p.thread_id = ? ORDER BY p.id LIMIT ? OFFSET ?`,
    ...(req.me ? [req.me.id] : []), thread.id, pg.perPage, pg.offset);
  const firstPostId = one('SELECT MIN(id) id FROM posts WHERE thread_id = ?', thread.id).id;
  const mine = req.me ? {
    bookmarked: !!one('SELECT 1 FROM bookmarks WHERE user_id = ? AND thread_id = ?', req.me.id, thread.id),
    watching: !!one('SELECT 1 FROM watches WHERE user_id = ? AND thread_id = ?', req.me.id, thread.id),
  } : {};
  res.render('forum/thread', { title: thread.title, thread, posts, pg, firstPostId, mine, giveaway: gw.forThread(thread.id, req.me && req.me.id) });
});

router.post('/threads/:id/reply', requireAuth, rateLimit('reply', 10, 60), (req, res, next) => {
  const thread = one('SELECT * FROM threads WHERE id = ?', int(req.params.id));
  if (!thread) return next();
  if (thread.closed && !req.me.isStaff) { req.flash('error', 'Тема закрыта'); return res.redirect('/threads/' + thread.id); }
  const body = String(req.body.body || '').trim();
  if (body.length < 2 || body.length > 50000) { req.flash('error', 'Сообщение слишком короткое или длинное'); return res.redirect('/threads/' + thread.id + '?page=last'); }
  tx(() => {
    const t = now();
    const r = run('INSERT INTO posts (thread_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', thread.id, req.me.id, body, t);
    run('UPDATE threads SET replies = replies + 1, last_post_at = ?, last_post_user_id = ? WHERE id = ?', t, req.me.id, thread.id);
    run('INSERT OR IGNORE INTO watches (user_id, thread_id, created_at) VALUES (?, ?, ?)', req.me.id, thread.id, t);
    const link = `/threads/${thread.id}?page=last#post-${r.lastInsertRowid}`;
    const told = new Set([req.me.id]);
    for (const w of all('SELECT user_id FROM watches WHERE thread_id = ?', thread.id)) {
      if (told.has(w.user_id)) continue;
      told.add(w.user_id);
      notify(w.user_id, w.user_id === thread.user_id ? `${req.me.username} ответил в вашей теме «${thread.title}»` : `Новый ответ в отслеживаемой теме «${thread.title}»`, link);
    }
    // mentions: @username
    const mentioned = new Set([...body.matchAll(/@([A-Za-z0-9_\-а-яА-ЯёЁ]{3,24})/g)].map((m) => m[1].toLowerCase()));
    for (const name of mentioned) {
      const mu = one('SELECT id FROM users WHERE username = ?', name);
      if (mu && !told.has(mu.id)) { told.add(mu.id); notify(mu.id, `${req.me.username} упомянул вас в теме «${thread.title}»`, link); }
    }
  });
  res.redirect('/threads/' + thread.id + '?page=last');
});

// ===== bookmarks & watched threads =====
function toggle(table, label) {
  return (req, res, next) => {
    const thread = one('SELECT id, title FROM threads WHERE id = ?', int(req.params.id));
    if (!thread) return next();
    const has = one(`SELECT 1 FROM ${table} WHERE user_id = ? AND thread_id = ?`, req.me.id, thread.id);
    if (has) run(`DELETE FROM ${table} WHERE user_id = ? AND thread_id = ?`, req.me.id, thread.id);
    else run(`INSERT INTO ${table} (user_id, thread_id, created_at) VALUES (?, ?, ?)`, req.me.id, thread.id, now());
    if (req.get('accept')?.includes('application/json')) return res.json({ on: !has });
    req.flash('success', has ? label[1] : label[0]);
    res.redirect('/threads/' + thread.id);
  };
}
router.post('/threads/:id/bookmark', requireAuth, toggle('bookmarks', ['Тема добавлена в закладки', 'Тема убрана из закладок']));
router.post('/threads/:id/watch', requireAuth, toggle('watches', ['Будем присылать уведомления о новых ответах', 'Больше не отслеживаете тему']));

function personalList(table, title, emptyText) {
  return (req, res) => {
    const threads = decorate(all(`${FEED_SQL} JOIN ${table} x ON x.thread_id = t.id AND x.user_id = ? ORDER BY x.created_at DESC LIMIT 100`, req.me.id), req.me.id);
    res.render('forum/list', { title, threads, emptyText });
  };
}
router.get('/bookmarks', requireAuth, personalList('bookmarks', 'Закладки', 'Добавляйте темы в закладки кнопкой на странице темы'));
router.get('/watched', requireAuth, personalList('watches', 'Отслеживаемые темы', 'Темы, где вы пишете, отслеживаются автоматически'));

router.post('/posts/:id/like', requireAuth, (req, res, next) => {
  const p = one('SELECT * FROM posts WHERE id = ?', int(req.params.id));
  if (!p) return next();
  let liked = false;
  if (p.user_id !== req.me.id) {
    tx(() => {
      if (one('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?', p.id, req.me.id)) {
        run('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?', p.id, req.me.id);
        run('UPDATE posts SET likes = likes - 1 WHERE id = ?', p.id);
        run('UPDATE users SET likes = likes - 1 WHERE id = ?', p.user_id);
      } else {
        run('INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)', p.id, req.me.id);
        run('UPDATE posts SET likes = likes + 1 WHERE id = ?', p.id);
        run('UPDATE users SET likes = likes + 1 WHERE id = ?', p.user_id);
        liked = true;
        notify(p.user_id, `${req.me.username} оценил ваше сообщение`, `/posts/${p.id}`);
      }
    });
  }
  if (req.get('accept')?.includes('application/json')) {
    return res.json({ liked, likes: one('SELECT likes FROM posts WHERE id = ?', p.id).likes });
  }
  res.redirect('back');
});

// Permalink: find which page the post is on
router.get('/posts/:id', (req, res, next) => {
  const p = one('SELECT id, thread_id FROM posts WHERE id = ?', int(req.params.id));
  if (!p) return next();
  const pos = one('SELECT COUNT(*) c FROM posts WHERE thread_id = ? AND id <= ?', p.thread_id, p.id).c;
  res.redirect(`/threads/${p.thread_id}?page=${Math.ceil(pos / POSTS_PER_PAGE)}#post-${p.id}`);
});

function canEdit(me, post) {
  return me && (me.isStaff || (me.id === post.user_id && now() - post.created_at < 86400));
}

router.get('/posts/:id/edit', requireAuth, (req, res, next) => {
  const post = one('SELECT p.*, t.title AS thread_title FROM posts p JOIN threads t ON t.id = p.thread_id WHERE p.id = ?', int(req.params.id));
  if (!post) return next();
  if (!canEdit(req.me, post)) { req.flash('error', 'Редактировать можно только свои сообщения в течение суток'); return res.redirect('/posts/' + post.id); }
  res.render('forum/edit', { title: 'Редактирование', post });
});

router.post('/posts/:id/edit', requireAuth, (req, res, next) => {
  const post = one('SELECT * FROM posts WHERE id = ?', int(req.params.id));
  if (!post) return next();
  if (!canEdit(req.me, post)) return res.redirect('/posts/' + post.id);
  const body = String(req.body.body || '').trim();
  if (body.length < 2 || body.length > 50000) { req.flash('error', 'Некорректная длина'); return res.redirect(`/posts/${post.id}/edit`); }
  run('UPDATE posts SET body = ?, edited_at = ? WHERE id = ?', body, now(), post.id);
  res.redirect('/posts/' + post.id);
});

// ===== Moderation =====
router.post('/posts/:id/delete', requireAuth, requireStaff, (req, res, next) => {
  const post = one('SELECT * FROM posts WHERE id = ?', int(req.params.id));
  if (!post) return next();
  const first = one('SELECT MIN(id) id FROM posts WHERE thread_id = ?', post.thread_id).id;
  if (first === post.id) { req.flash('error', 'Это первое сообщение — удалите тему целиком'); return res.redirect('back'); }
  tx(() => {
    run('UPDATE users SET likes = likes - ? WHERE id = ?', post.likes, post.user_id);
    run('DELETE FROM posts WHERE id = ?', post.id);
    const last = one('SELECT user_id, created_at FROM posts WHERE thread_id = ? ORDER BY id DESC LIMIT 1', post.thread_id);
    run('UPDATE threads SET replies = replies - 1, last_post_at = ?, last_post_user_id = ? WHERE id = ?', last.created_at, last.user_id, post.thread_id);
  });
  req.flash('success', 'Сообщение удалено');
  res.redirect('/threads/' + post.thread_id);
});

router.post('/threads/:id/prefix', requireAuth, (req, res, next) => {
  const t = one('SELECT * FROM threads WHERE id = ?', int(req.params.id));
  if (!t) return next();
  const prefix = String(req.body.prefix || '');
  const own = t.user_id === req.me.id;
  // the author may not lift a prefix that only staff can set (e.g. «Мошенник»)
  const locked = PREFIXES[t.prefix] && PREFIXES[t.prefix].staff;
  if (!req.me.isStaff && (!own || locked || !prefixAllowed(prefix, false))) {
    req.flash('error', 'Нельзя изменить префикс этой темы');
    return res.redirect('/threads/' + t.id);
  }
  if (!prefixAllowed(prefix, true)) return res.redirect('/threads/' + t.id);
  run('UPDATE threads SET prefix = ? WHERE id = ?', prefix, t.id);
  req.flash('success', prefix ? 'Префикс изменён' : 'Префикс снят');
  res.redirect('/threads/' + t.id);
});

router.post('/threads/:id/mod', requireAuth, requireStaff, (req, res, next) => {
  const t = one('SELECT * FROM threads WHERE id = ?', int(req.params.id));
  if (!t) return next();
  const action = req.body.action;
  if (action === 'pin') run('UPDATE threads SET pinned = 1 - pinned WHERE id = ?', t.id);
  else if (action === 'close') run('UPDATE threads SET closed = 1 - closed WHERE id = ?', t.id);
  else if (action === 'move') {
    const f = one('SELECT id FROM forums WHERE id = ?', int(req.body.forum_id));
    if (f) run('UPDATE threads SET forum_id = ? WHERE id = ?', f.id, t.id);
  } else if (action === 'delete') {
    tx(() => {
      for (const p of all('SELECT user_id, likes FROM posts WHERE thread_id = ?', t.id)) {
        run('UPDATE users SET likes = likes - ? WHERE id = ?', p.likes, p.user_id);
      }
      run('DELETE FROM threads WHERE id = ?', t.id);
    });
    req.flash('success', 'Тема удалена');
    return res.redirect('/forums/' + t.forum_id);
  }
  res.redirect('/threads/' + t.id);
});

router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  let threads = [], listings = [], users = [];
  if (q.length >= 2) {
    const like = '%' + q.replace(/[%_\\]/g, (c) => '\\' + c) + '%';
    threads = all(`SELECT t.id, t.title, t.replies, t.last_post_at, u.username, f.title AS forum_title FROM threads t
      JOIN users u ON u.id = t.user_id JOIN forums f ON f.id = t.forum_id
      WHERE t.title LIKE ? ESCAPE '\\' OR t.id IN (SELECT thread_id FROM posts WHERE body LIKE ? ESCAPE '\\')
      ORDER BY t.last_post_at DESC LIMIT 30`, like, like);
    listings = all(`SELECT l.id, l.title, l.price, u.username FROM listings l JOIN users u ON u.id = l.seller_id
      WHERE l.status = 'active' AND l.title LIKE ? ESCAPE '\\' ORDER BY l.bumped_at DESC LIMIT 20`, like);
    users = all(`SELECT username, role, likes FROM users WHERE username LIKE ? ESCAPE '\\' LIMIT 20`, like);
  }
  res.render('search', { title: 'Поиск', q, threads, listings, users });
});

module.exports = router;
