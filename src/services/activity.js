'use strict';
// Recent public activity for the live ticker. Sales never name the buyer.
const { all } = require('../db');

function recentActivity(limit = 16) {
  const sales = all(`SELECT o.created_at AS t, 'sale' AS kind, l.id AS listing_id, l.title, o.price, c.icon, c.slug
    FROM orders o JOIN listings l ON l.id = o.listing_id JOIN market_categories c ON c.id = l.category_id
    ORDER BY o.id DESC LIMIT ?`, limit);
  const posts = all(`SELECT p.created_at AS t, p.id AS post_id, t.id AS thread_id, t.title, u.username,
      CASE WHEN p.id = (SELECT MIN(id) FROM posts WHERE thread_id = p.thread_id) THEN 'thread' ELSE 'reply' END AS kind
    FROM posts p JOIN threads t ON t.id = p.thread_id JOIN users u ON u.id = p.user_id
    ORDER BY p.id DESC LIMIT ?`, limit);
  const lots = all(`SELECT l.created_at AS t, 'listing' AS kind, l.id AS listing_id, l.title, l.price, c.icon, c.slug, u.username
    FROM listings l JOIN users u ON u.id = l.seller_id JOIN market_categories c ON c.id = l.category_id
    WHERE l.status = 'active' ORDER BY l.id DESC LIMIT 6`);
  const gws = all(`SELECT g.created_at AS t, 'giveaway' AS kind, g.thread_id, t.title, g.prize, u.username
    FROM giveaways g JOIN threads t ON t.id = g.thread_id JOIN users u ON u.id = g.user_id ORDER BY g.id DESC LIMIT 4`);
  const wins = all(`SELECT g.finished_at AS t, 'win' AS kind, g.thread_id, t.title, w.amount AS prize, u.username
    FROM giveaway_winners w JOIN giveaways g ON g.id = w.giveaway_id JOIN threads t ON t.id = g.thread_id JOIN users u ON u.id = w.user_id
    ORDER BY g.finished_at DESC LIMIT 4`);
  return [...sales, ...posts, ...lots, ...gws, ...wins].sort((a, b) => b.t - a.t).slice(0, limit);
}

module.exports = { recentActivity };
