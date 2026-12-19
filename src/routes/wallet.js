'use strict';
const router = require('express').Router();
const { one, all, run, tx, now, getSetting, notify, moveBalance, UserError } = require('../db');
const { requireAuth, rateLimit } = require('../middleware');
const { paginate, parseMoney, money } = require('../util');

const TX_TYPES = {
  deposit: 'Пополнение', purchase: 'Покупка', sale: 'Продажа', refund: 'Возврат',
  transfer_in: 'Перевод получен', transfer_out: 'Перевод отправлен',
  withdraw: 'Вывод', withdraw_cancel: 'Отмена вывода', admin: 'Корректировка',
  giveaway: 'Розыгрыш: фонд', giveaway_win: 'Выигрыш в розыгрыше', giveaway_refund: 'Розыгрыш: возврат фонда',
};
const METHODS = { card: 'Банковская карта', sbp: 'СБП', crypto: 'USDT (TRC-20)' };

router.use('/wallet', requireAuth);

router.get('/wallet', (req, res) => {
  const total = one('SELECT COUNT(*) c FROM transactions WHERE user_id = ?', req.me.id).c;
  const pg = paginate(total, req.query.page, 30);
  const txs = all('SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?', req.me.id, pg.perPage, pg.offset);
  const withdrawals = all('SELECT * FROM withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 10', req.me.id);
  const pending = one("SELECT COALESCE(SUM(amount),0) s FROM withdrawals WHERE user_id = ? AND status = 'pending'", req.me.id).s;
  res.render('wallet', {
    title: 'Кошелёк', txs, pg, withdrawals, pending, TX_TYPES, METHODS,
    testPayments: getSetting('test_payments') === '1',
    minWithdraw: +getSetting('min_withdraw'),
    tab: req.query.tab || 'history',
  });
});

// Test-mode deposit. Plug a real payment provider here: create an invoice,
// redirect the user to it, and credit the balance from the provider's webhook.
router.post('/wallet/deposit', rateLimit('deposit', 10, 60), (req, res) => {
  if (getSetting('test_payments') !== '1') {
    req.flash('error', 'Пополнение временно недоступно');
    return res.redirect('/wallet?tab=deposit');
  }
  const amount = parseMoney(req.body.amount);
  if (!(amount >= 100) || amount > 10000000) {
    req.flash('error', 'Сумма от 1 до 100 000 ₽');
    return res.redirect('/wallet?tab=deposit');
  }
  tx(() => moveBalance(req.me.id, amount, 'deposit', 'Тестовое пополнение'));
  req.flash('success', `Баланс пополнен на ${money(amount)}`);
  res.redirect('/wallet');
});

router.post('/wallet/transfer', rateLimit('transfer', 10, 300), (req, res) => {
  const amount = parseMoney(req.body.amount);
  const to = one('SELECT id, username, banned FROM users WHERE username = ?', String(req.body.to || '').trim());
  const comment = String(req.body.comment || '').trim().slice(0, 200);
  try {
    if (!to) throw new UserError('Получатель не найден');
    if (to.id === req.me.id) throw new UserError('Нельзя перевести самому себе');
    if (to.banned) throw new UserError('Получатель заблокирован');
    if (!(amount >= 100)) throw new UserError('Минимальная сумма перевода — 1 ₽');
    tx(() => {
      moveBalance(req.me.id, -amount, 'transfer_out', `Перевод ${to.username}${comment ? ': ' + comment : ''}`);
      moveBalance(to.id, amount, 'transfer_in', `Перевод от ${req.me.username}${comment ? ': ' + comment : ''}`);
      notify(to.id, `${req.me.username} перевёл вам ${money(amount)}${comment ? ' — ' + comment : ''}`, '/wallet');
    });
    req.flash('success', `Переведено ${money(amount)} пользователю ${to.username}`);
    res.redirect('/wallet');
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    req.flash('error', e.message);
    res.redirect('/wallet?tab=transfer');
  }
});

router.post('/wallet/withdraw', rateLimit('withdraw', 5, 3600), (req, res) => {
  const amount = parseMoney(req.body.amount);
  const method = req.body.method;
  const details = String(req.body.details || '').trim().slice(0, 200);
  try {
    if (!METHODS[method]) throw new UserError('Выберите способ вывода');
    if (details.length < 6) throw new UserError('Укажите реквизиты');
    const min = +getSetting('min_withdraw');
    if (!(amount >= min)) throw new UserError(`Минимальная сумма вывода — ${money(min)}`);
    tx(() => {
      moveBalance(req.me.id, -amount, 'withdraw', `Заявка на вывод (${METHODS[method]})`);
      run('INSERT INTO withdrawals (user_id, amount, method, details, created_at) VALUES (?, ?, ?, ?, ?)', req.me.id, amount, method, details, now());
    });
    for (const a of all("SELECT id FROM users WHERE role = 'admin'")) notify(a.id, `Новая заявка на вывод ${money(amount)} от ${req.me.username}`, '/admin/withdrawals');
    req.flash('success', 'Заявка на вывод создана');
    res.redirect('/wallet?tab=withdraw');
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    req.flash('error', e.message);
    res.redirect('/wallet?tab=withdraw');
  }
});

module.exports = router;
module.exports.TX_TYPES = TX_TYPES;
module.exports.METHODS = METHODS;
