'use strict';
// Who is behind a username: group (for the coloured nickname), avatar version
// and the counters shown next to posts. Cached briefly so a page with thirty
// nicknames costs at most thirty indexed lookups once a minute.
const { one } = require('../db');

const TTL = 60_000;
const MAX = 5000;
const SELLER_SALES = 3;
const cache = new Map();

const GROUPS = {
  admin: 'Администратор',
  moderator: 'Модератор',
  seller: 'Проверенный продавец',
  member: 'Участник',
  newbie: 'Новичок',
  banned: 'Заблокирован',
};

function groupOf(r) {
  if (r.banned) return 'banned';
  if (r.role === 'admin' || r.role === 'moderator') return r.role;
  if (r.sales >= SELLER_SALES) return 'seller';
  if (r.posts < 5 && Date.now() / 1000 - r.created_at < 14 * 86400) return 'newbie';
  return 'member';
}

function person(name) {
  const key = String(name ?? '');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.p;
  const r = one(`SELECT u.id, u.username, u.role, u.title, u.banned, u.avatar_v, u.likes, u.created_at,
      (SELECT COUNT(*) FROM posts WHERE user_id = u.id) AS posts,
      (SELECT COUNT(*) FROM orders WHERE seller_id = u.id AND status = 'completed') AS sales
    FROM users u WHERE u.username = ?`, key);
  const p = r ? { ...r, group: groupOf(r) } : { username: key, id: 0, avatar_v: 0, posts: 0, likes: 0, sales: 0, group: 'member', missing: true };
  p.groupLabel = GROUPS[p.group];
  cache.delete(key);
  cache.set(key, { at: Date.now(), p });
  if (cache.size > MAX) cache.delete(cache.keys().next().value);
  return p;
}

const forget = (name) => cache.delete(String(name ?? ''));
const clear = () => cache.clear();

module.exports = { person, forget, clear, GROUPS };
