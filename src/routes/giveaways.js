'use strict';
const router = require('express').Router();
const { UserError } = require('../db');
const { requireAuth, rateLimit } = require('../middleware');
const { int, parseMoney } = require('../util');
const gw = require('../services/giveaways');

router.get('/giveaways', (req, res) => {
  res.render('giveaways/index', { title: 'Розыгрыши', active: gw.active(40), finished: gw.finished(20) });
});

router.get('/giveaways/new', requireAuth, (req, res) => {
  res.render('giveaways/new', { title: 'Новый розыгрыш', form: { winners: 1, hours: 24, minLikes: 0 }, durations: gw.DURATIONS });
});

router.post('/giveaways/new', requireAuth, rateLimit('giveaway', 5, 3600), (req, res) => {
  const form = {
    title: String(req.body.title || '').trim(),
    body: String(req.body.body || '').trim(),
    prizeRaw: req.body.prize,
    prize: parseMoney(req.body.prize),
    winners: int(req.body.winners),
    hours: int(req.body.hours),
    minLikes: int(req.body.min_likes),
  };
  try {
    const threadId = gw.create(req.me, form);
    req.flash('success', 'Розыгрыш запущен — призовой фонд заморожен до подведения итогов');
    res.redirect('/threads/' + threadId);
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    res.locals.flash = [{ type: 'error', text: e.message }];
    res.render('giveaways/new', { title: 'Новый розыгрыш', form: { ...form, prize: form.prizeRaw }, durations: gw.DURATIONS });
  }
});

router.post('/giveaways/:id(\\d+)/join', requireAuth, rateLimit('gwjoin', 30, 60), (req, res) => {
  const back = req.get('referer') && req.get('referer').startsWith(`${req.protocol}://${req.get('host')}/`) ? req.get('referer') : '/giveaways';
  try {
    gw.join(int(req.params.id), req.me);
    req.flash('success', 'Вы участвуете! Итоги — автоматически по таймеру');
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    req.flash('error', e.message);
  }
  res.redirect(back);
});

module.exports = router;
