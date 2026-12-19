'use strict';
const router = require('express').Router();

// columns shared by every listing card
const CARD_SQL = `SELECT l.id, l.title, l.price, l.guarantee_hours, l.bumped_at, u.username AS seller, u.role AS seller_role,
    c.title AS cat_title, c.icon AS cat_icon, c.slug AS cat_slug,
    (SELECT COUNT(*) FROM orders o WHERE o.seller_id = u.id AND o.status = 'completed') AS seller_sales,
    (SELECT COUNT(*) FROM reviews r WHERE r.target_id = u.id AND r.positive = 1) AS seller_pos,
    (SELECT COUNT(*) FROM reviews r WHERE r.target_id = u.id AND r.positive = 0) AS seller_neg
  FROM listings l JOIN users u ON u.id = l.seller_id JOIN market_categories c ON c.id = l.category_id`;

// the forum is the front page; /forum stays as an alias
router.get('/forum', (req, res) => res.redirect(301, '/'));

module.exports = router;
module.exports.CARD_SQL = CARD_SQL;
