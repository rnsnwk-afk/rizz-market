'use strict';
// Escrow ("гарант") flow:
//   buy      -> buyer pays, money sits in seller's `hold`, buyer sees the goods immediately
//   confirm  -> buyer accepts (or guarantee period expires): hold -> seller balance, commission kept
//   dispute  -> buyer opens a claim during the guarantee period; a moderator decides
//   resolve  -> refund to buyer or release to seller
const { one, all, run, tx, now, getSetting, notify, moveBalance, UserError } = require('../db');
const { money } = require('../util');

function commissionFor(price) {
  const pct = parseFloat(getSetting('commission_percent')) || 0;
  return Math.round(price * pct / 100);
}

function buy(listingId, buyerId) {
  return tx(() => {
    const l = one('SELECT * FROM listings WHERE id = ?', listingId);
    if (!l || l.status !== 'active') throw new UserError('Товар уже продан или снят с продажи');
    if (l.seller_id === buyerId) throw new UserError('Нельзя купить свой товар');
    const seller = one('SELECT banned FROM users WHERE id = ?', l.seller_id);
    if (seller.banned) throw new UserError('Продавец заблокирован');

    const commission = commissionFor(l.price);
    const t = now();
    moveBalance(buyerId, -l.price, 'purchase', `Покупка «${l.title}»`);
    run("UPDATE listings SET status = 'sold' WHERE id = ?", l.id);
    run('UPDATE users SET hold = hold + ? WHERE id = ?', l.price - commission, l.seller_id);
    const r = run(`INSERT INTO orders (listing_id, buyer_id, seller_id, price, commission, status, guarantee_until, created_at)
      VALUES (?, ?, ?, ?, ?, 'paid', ?, ?)`, l.id, buyerId, l.seller_id, l.price, commission, t + l.guarantee_hours * 3600, t);
    const orderId = Number(r.lastInsertRowid);
    notify(l.seller_id, `Ваш товар «${l.title}» куплен за ${money(l.price)}. Деньги в холде до конца гарантии.`, `/market/orders/${orderId}`);
    return orderId;
  });
}

// Moves the held money to the seller. Must be called inside tx().
function releaseToSeller(o, reason) {
  const net = o.price - o.commission;
  run('UPDATE users SET hold = hold - ? WHERE id = ?', net, o.seller_id);
  const l = one('SELECT title FROM listings WHERE id = ?', o.listing_id);
  moveBalance(o.seller_id, net, 'sale', `Продажа «${l.title}» (заказ #${o.id}, комиссия ${money(o.commission)})`);
  run("UPDATE orders SET status = 'completed', closed_at = ? WHERE id = ?", now(), o.id);
  notify(o.seller_id, `Заказ #${o.id}: ${reason}. Зачислено ${money(net)}.`, `/market/orders/${o.id}`);
}

function refundToBuyer(o, reason) {
  const net = o.price - o.commission;
  run('UPDATE users SET hold = hold - ? WHERE id = ?', net, o.seller_id);
  moveBalance(o.buyer_id, o.price, 'refund', `Возврат по заказу #${o.id}`);
  run("UPDATE orders SET status = 'refunded', closed_at = ? WHERE id = ?", now(), o.id);
  notify(o.buyer_id, `Заказ #${o.id}: ${reason}. Возвращено ${money(o.price)}.`, `/market/orders/${o.id}`);
  notify(o.seller_id, `Заказ #${o.id}: ${reason}.`, `/market/orders/${o.id}`);
}

function confirm(orderId, buyerId) {
  tx(() => {
    const o = one('SELECT * FROM orders WHERE id = ?', orderId);
    if (!o || o.buyer_id !== buyerId) throw new UserError('Заказ не найден');
    if (o.status !== 'paid') throw new UserError('Заказ уже закрыт или по нему открыт спор');
    releaseToSeller(o, 'покупатель подтвердил получение');
  });
}

function sellerRefund(orderId, sellerId) {
  tx(() => {
    const o = one('SELECT * FROM orders WHERE id = ?', orderId);
    if (!o || o.seller_id !== sellerId) throw new UserError('Заказ не найден');
    if (!['paid', 'disputed'].includes(o.status)) throw new UserError('Заказ уже закрыт');
    refundToBuyer(o, 'продавец оформил возврат');
    run("UPDATE disputes SET status = 'resolved', decision = 'refund', note = 'Возврат продавцом', resolved_at = ? WHERE order_id = ? AND status = 'open'", now(), o.id);
  });
}

function openDispute(orderId, buyerId, reason) {
  tx(() => {
    const o = one('SELECT * FROM orders WHERE id = ?', orderId);
    if (!o || o.buyer_id !== buyerId) throw new UserError('Заказ не найден');
    if (o.status !== 'paid') throw new UserError('По этому заказу нельзя открыть спор');
    if (o.guarantee_until < now()) throw new UserError('Срок гарантии истёк');
    run("UPDATE orders SET status = 'disputed' WHERE id = ?", o.id);
    run('INSERT INTO disputes (order_id, opened_by, reason, created_at) VALUES (?, ?, ?, ?)', o.id, buyerId, reason, now());
    notify(o.seller_id, `По заказу #${o.id} открыт спор. Ответьте в чате заказа.`, `/market/orders/${o.id}`);
    for (const s of all("SELECT id FROM users WHERE role IN ('moderator','admin')")) {
      notify(s.id, `Новый спор по заказу #${o.id}`, `/admin/disputes`);
    }
  });
}

function resolveDispute(orderId, staffId, decision, note) {
  tx(() => {
    const o = one('SELECT * FROM orders WHERE id = ?', orderId);
    if (!o || o.status !== 'disputed') throw new UserError('Спор уже закрыт');
    if (decision === 'refund') refundToBuyer(o, 'спор решён в пользу покупателя');
    else if (decision === 'release') {
      releaseToSeller(o, 'спор решён в пользу продавца');
      notify(o.buyer_id, `Спор по заказу #${o.id} решён в пользу продавца.`, `/market/orders/${o.id}`);
    } else throw new UserError('Неизвестное решение');
    run("UPDATE disputes SET status = 'resolved', decision = ?, note = ?, resolved_by = ?, resolved_at = ? WHERE order_id = ?",
      decision, note || null, staffId, now(), o.id);
  });
}

// Orders whose guarantee period ended without a claim are completed automatically
function autoRelease() {
  const due = all("SELECT * FROM orders WHERE status = 'paid' AND guarantee_until <= ?", now());
  for (const o of due) {
    try {
      tx(() => {
        const fresh = one('SELECT * FROM orders WHERE id = ?', o.id);
        if (fresh.status === 'paid') releaseToSeller(fresh, 'гарантия истекла');
      });
    } catch (e) { console.error('autoRelease', o.id, e.message); }
  }
  return due.length;
}

module.exports = { buy, confirm, sellerRefund, openDispute, resolveDispute, autoRelease, commissionFor };
