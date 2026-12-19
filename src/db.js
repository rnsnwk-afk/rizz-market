'use strict';
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'app.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user',      -- user | moderator | admin
  title         TEXT,                              -- custom status line
  about         TEXT,
  balance       INTEGER NOT NULL DEFAULT 0,        -- kopecks
  hold          INTEGER NOT NULL DEFAULT 0,        -- seller money frozen by escrow
  likes         INTEGER NOT NULL DEFAULT 0,
  banned        INTEGER NOT NULL DEFAULT 0,
  ban_reason    TEXT,
  created_at    INTEGER NOT NULL,
  last_seen     INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  sid     TEXT PRIMARY KEY,
  data    TEXT NOT NULL,
  expires INTEGER NOT NULL
);

-- ===== Forum =====
CREATE TABLE IF NOT EXISTS forum_categories (
  id       INTEGER PRIMARY KEY,
  title    TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS forums (
  id          INTEGER PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES forum_categories(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT,
  position    INTEGER NOT NULL DEFAULT 0,
  staff_only  INTEGER NOT NULL DEFAULT 0          -- only staff can create threads
);
CREATE TABLE IF NOT EXISTS threads (
  id                INTEGER PRIMARY KEY,
  forum_id          INTEGER NOT NULL REFERENCES forums(id) ON DELETE CASCADE,
  user_id           INTEGER NOT NULL REFERENCES users(id),
  title             TEXT NOT NULL,
  pinned            INTEGER NOT NULL DEFAULT 0,
  closed            INTEGER NOT NULL DEFAULT 0,
  views             INTEGER NOT NULL DEFAULT 0,
  replies           INTEGER NOT NULL DEFAULT 0,
  last_post_at      INTEGER NOT NULL,
  last_post_user_id INTEGER REFERENCES users(id),
  created_at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_threads_forum ON threads(forum_id, pinned DESC, last_post_at DESC);
CREATE TABLE IF NOT EXISTS posts (
  id         INTEGER PRIMARY KEY,
  thread_id  INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,
  likes      INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  edited_at  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_posts_thread ON posts(thread_id, id);
CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id);
CREATE TABLE IF NOT EXISTS post_likes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (post_id, user_id)
);

-- ===== Market =====
CREATE TABLE IF NOT EXISTS market_categories (
  id       INTEGER PRIMARY KEY,
  slug     TEXT NOT NULL UNIQUE,
  title    TEXT NOT NULL,
  icon     TEXT,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS listings (
  id              INTEGER PRIMARY KEY,
  seller_id       INTEGER NOT NULL REFERENCES users(id),
  category_id     INTEGER NOT NULL REFERENCES market_categories(id),
  title           TEXT NOT NULL,
  description     TEXT,
  price           INTEGER NOT NULL,
  secret          TEXT NOT NULL,                  -- delivered to buyer after payment
  guarantee_hours INTEGER NOT NULL DEFAULT 24,
  status          TEXT NOT NULL DEFAULT 'active', -- active | sold | closed | blocked
  views           INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL,
  bumped_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listings_cat ON listings(status, category_id, bumped_at DESC);
CREATE INDEX IF NOT EXISTS idx_listings_seller ON listings(seller_id);
CREATE TABLE IF NOT EXISTS orders (
  id              INTEGER PRIMARY KEY,
  listing_id      INTEGER NOT NULL REFERENCES listings(id),
  buyer_id        INTEGER NOT NULL REFERENCES users(id),
  seller_id       INTEGER NOT NULL REFERENCES users(id),
  price           INTEGER NOT NULL,
  commission      INTEGER NOT NULL,
  status          TEXT NOT NULL,                  -- paid | disputed | completed | refunded
  guarantee_until INTEGER NOT NULL,
  created_at      INTEGER NOT NULL,
  closed_at       INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_buyer ON orders(buyer_id);
CREATE INDEX IF NOT EXISTS idx_orders_seller ON orders(seller_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, guarantee_until);
CREATE TABLE IF NOT EXISTS order_messages (
  id         INTEGER PRIMARY KEY,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS disputes (
  id          INTEGER PRIMARY KEY,
  order_id    INTEGER NOT NULL UNIQUE REFERENCES orders(id),
  opened_by   INTEGER NOT NULL REFERENCES users(id),
  reason      TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open',       -- open | resolved
  decision    TEXT,                               -- refund | release
  note        TEXT,
  resolved_by INTEGER REFERENCES users(id),
  created_at  INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE TABLE IF NOT EXISTS reviews (
  id         INTEGER PRIMARY KEY,
  order_id   INTEGER NOT NULL UNIQUE REFERENCES orders(id),
  author_id  INTEGER NOT NULL REFERENCES users(id),
  target_id  INTEGER NOT NULL REFERENCES users(id),
  positive   INTEGER NOT NULL,
  text       TEXT,
  created_at INTEGER NOT NULL
);

-- ===== Wallet =====
CREATE TABLE IF NOT EXISTS transactions (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  amount     INTEGER NOT NULL,                    -- signed
  type       TEXT NOT NULL,
  comment    TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id, id DESC);
CREATE TABLE IF NOT EXISTS withdrawals (
  id           INTEGER PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id),
  amount       INTEGER NOT NULL,
  method       TEXT NOT NULL,
  details      TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending',   -- pending | done | rejected
  created_at   INTEGER NOT NULL,
  processed_at INTEGER,
  processed_by INTEGER REFERENCES users(id)
);

-- ===== Messages & notifications =====
CREATE TABLE IF NOT EXISTS conversations (
  id         INTEGER PRIMARY KEY,
  user1_id   INTEGER NOT NULL REFERENCES users(id),
  user2_id   INTEGER NOT NULL REFERENCES users(id),
  last_at    INTEGER NOT NULL,
  UNIQUE (user1_id, user2_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id              INTEGER PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       INTEGER NOT NULL REFERENCES users(id),
  body            TEXT NOT NULL,
  is_read         INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, id);
CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  text       TEXT NOT NULL,
  link       TEXT,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read, id DESC);
`);

// ===== Migrations =====
const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
if (!cols('forums').includes('icon')) db.exec('ALTER TABLE forums ADD COLUMN icon TEXT');
if (!cols('market_categories').includes('section')) db.exec("ALTER TABLE market_categories ADD COLUMN section TEXT NOT NULL DEFAULT 'Другое'");
// avatar_v: unix time of the last uploaded avatar, 0 = letter avatar
if (!cols('users').includes('avatar_v')) db.exec('ALTER TABLE users ADD COLUMN avatar_v INTEGER NOT NULL DEFAULT 0');
// prefix: key from util.PREFIXES ('' = none)
if (!cols('threads').includes('prefix')) db.exec("ALTER TABLE threads ADD COLUMN prefix TEXT NOT NULL DEFAULT ''");
{
  const FORUM_ICONS = [[/новост/i, 'megaphone'], [/помощ|вопрос/i, 'life-buoy'], [/флейм|общен/i, 'messages-square'], [/игр/i, 'gamepad-2'],
    [/гарант|арбитр/i, 'scale'], [/отзыв/i, 'star'], [/поиск/i, 'search'], [/програм|код/i, 'code-xml'], [/фриланс|работ/i, 'briefcase']];
  for (const f of db.prepare('SELECT id, title FROM forums WHERE icon IS NULL').all()) {
    const m = FORUM_ICONS.find(([re]) => re.test(f.title));
    db.prepare('UPDATE forums SET icon = ? WHERE id = ?').run(m ? m[1] : 'messages-square', f.id);
  }
  const CAT_ICONS = { steam: 'gamepad-2', games: 'joystick', telegram: 'send', discord: 'message-circle', keys: 'key-round', services: 'wrench', other: 'package' };
  for (const c of db.prepare('SELECT id, slug, icon FROM market_categories').all()) {
    if (!/^(si:|x:)?[a-z0-9-]+$/.test(c.icon || '')) db.prepare('UPDATE market_categories SET icon = ? WHERE id = ?').run(CAT_ICONS[c.slug] || 'package', c.id);
  }
  // platform categories get the platform's own logo
  const BRANDS = { steam: ['gamepad-2', 'si:steam'], telegram: ['send', 'si:telegram'], discord: ['message-circle', 'si:discord'] };
  for (const [slug, [old, brand]] of Object.entries(BRANDS)) {
    db.prepare('UPDATE market_categories SET icon = ? WHERE slug = ? AND icon = ?').run(brand, slug, old);
  }
}

// ===== Community features: bookmarks, watched threads, market favourites, giveaways =====
db.exec(`
CREATE TABLE IF NOT EXISTS bookmarks (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  thread_id  INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, thread_id)
);
CREATE TABLE IF NOT EXISTS watches (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  thread_id  INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, thread_id)
);
CREATE INDEX IF NOT EXISTS idx_watches_thread ON watches(thread_id);
CREATE TABLE IF NOT EXISTS favorites (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, listing_id)
);
CREATE TABLE IF NOT EXISTS giveaways (
  id          INTEGER PRIMARY KEY,
  thread_id   INTEGER NOT NULL UNIQUE REFERENCES threads(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  prize       INTEGER NOT NULL,                 -- total prize fund, kopecks (already taken from the creator)
  winners     INTEGER NOT NULL DEFAULT 1,
  min_likes   INTEGER NOT NULL DEFAULT 0,
  ends_at     INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open',     -- open | finished
  created_at  INTEGER NOT NULL,
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_giveaways_status ON giveaways(status, ends_at);
CREATE TABLE IF NOT EXISTS giveaway_entries (
  giveaway_id INTEGER NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (giveaway_id, user_id)
);
CREATE TABLE IF NOT EXISTS giveaway_winners (
  giveaway_id INTEGER NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  amount      INTEGER NOT NULL,
  PRIMARY KEY (giveaway_id, user_id)
);
`);

const DEFAULT_SETTINGS = {
  site_name: 'Rizz',
  commission_percent: '5',        // market commission
  min_withdraw: '50000',          // 500 ₽ in kopecks
  test_payments: '1',             // instant fake deposits for development
  registration_open: '1',
  palette: 'c1',
  font_set: 'f4',
  icon_set: 'rizz',
};
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run(k, v);
}

const now = () => Math.floor(Date.now() / 1000);

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

const one = (sql, ...p) => db.prepare(sql).get(...p);
const all = (sql, ...p) => db.prepare(sql).all(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);

function getSetting(key) {
  const r = one('SELECT value FROM settings WHERE key = ?', key);
  return r ? r.value : undefined;
}
function setSetting(key, value) {
  run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, String(value));
}

function notify(userId, text, link) {
  run('INSERT INTO notifications (user_id, text, link, created_at) VALUES (?, ?, ?, ?)', userId, text, link || null, now());
}

// Changes balance and writes a ledger row. Throws if it would go negative.
function moveBalance(userId, amount, type, comment) {
  const u = one('SELECT balance FROM users WHERE id = ?', userId);
  if (!u) throw new Error('Пользователь не найден');
  if (u.balance + amount < 0) throw new UserError('Недостаточно средств на балансе');
  run('UPDATE users SET balance = balance + ? WHERE id = ?', amount, userId);
  run('INSERT INTO transactions (user_id, amount, type, comment, created_at) VALUES (?, ?, ?, ?, ?)',
    userId, amount, type, comment || null, now());
}

class UserError extends Error {}

module.exports = { db, one, all, run, tx, now, getSetting, setSetting, notify, moveBalance, UserError };
