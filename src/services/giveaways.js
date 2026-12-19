'use strict';
// Giveaways ("розыгрыши"): the prize fund is taken from the creator when the giveaway is
// created, then split between randomly drawn participants when it ends. With no
// participants the fund goes back to the creator. Every money move goes through
// moveBalance, so balances always match the transaction ledger.
const crypto = require('crypto');
const { one, all, run, tx, now, notify, moveBalance, UserError } = require('../db');
const { money } = require('../util');

const DURATIONS = { 1: '1 час', 6: '6 часов', 24: '24 часа', 72: '3 дня' };
const MIN_PRIZE = 1000; // 10 ₽

function giveawayBoard() {
  return one("SELECT id FROM forums WHERE title = 'Розыгрыши'") || null;
}

function create(me, { title, body, prize, winners, hours, minLikes }) {
  const board = giveawayBoard();
  if (!board) throw new UserError('Раздел розыгрышей не настроен');
  if (title.length < 3 || title.length > 150) throw new UserError('Название: 3–150 символов');
  if (body.length > 20000) throw new UserError('Описание слишком длинное');
  if (!(prize >= MIN_PRIZE) || prize > 100000000) throw new UserError('Призовой фонд — от 10 ₽');
  if (!(winners >= 1 && winners <= 10)) throw new UserError('Победителей — от 1 до 10');
  if (prize < winners * 100) throw new UserError('На каждого победителя должно приходиться хотя бы 1 ₽');
  if (!DURATIONS[hours]) throw new UserError('Выберите длительность');
  if (![0, 5, 10, 30].includes(minLikes)) throw new UserError('Некорректное условие');
  return tx(() => {
    const t = now();
    moveBalance(me.id, -prize, 'giveaway', `Призовой фонд розыгрыша «${title}»`);
    const r = run('INSERT INTO threads (forum_id, user_id, title, last_post_at, last_post_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      board.id, me.id, title, t, me.id, t);
    const threadId = Number(r.lastInsertRowid);
    run('INSERT INTO posts (thread_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', threadId, me.id, body || 'Удачи всем участникам!', t);
    run('INSERT INTO giveaways (thread_id, user_id, prize, winners, min_likes, ends_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      threadId, me.id, prize, winners, minLikes, t + hours * 3600, t);
    run('INSERT OR IGNORE INTO watches (user_id, thread_id, created_at) VALUES (?, ?, ?)', me.id, threadId, t);
    return threadId;
  });
}

function join(giveawayId, me) {
  tx(() => {
    const g = one('SELECT * FROM giveaways WHERE id = ?', giveawayId);
    if (!g) throw new UserError('Розыгрыш не найден');
    if (g.status !== 'open' || g.ends_at <= now()) throw new UserError('Розыгрыш уже завершён');
    if (g.user_id === me.id) throw new UserError('Нельзя участвовать в своём розыгрыше');
    if (me.likes < g.min_likes) throw new UserError(`Нужно минимум ${g.min_likes} симпатий — у вас ${me.likes}`);
    if (one('SELECT 1 FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?', g.id, me.id)) throw new UserError('Вы уже участвуете');
    run('INSERT INTO giveaway_entries (giveaway_id, user_id, created_at) VALUES (?, ?, ?)', g.id, me.id, now());
  });
}

// Draws winners for every giveaway whose time is up. Called from the background job.
function finishDue() {
  const due = all("SELECT id FROM giveaways WHERE status = 'open' AND ends_at <= ?", now());
  for (const { id } of due) {
    try {
      tx(() => {
        const g = one('SELECT g.*, t.title FROM giveaways g JOIN threads t ON t.id = g.thread_id WHERE g.id = ?', id);
        if (!g || g.status !== 'open') return;
        const pool = all(`SELECT e.user_id FROM giveaway_entries e JOIN users u ON u.id = e.user_id
          WHERE e.giveaway_id = ? AND u.banned = 0`, g.id).map((r) => r.user_id);
        const link = `/threads/${g.thread_id}`;
        if (!pool.length) {
          moveBalance(g.user_id, g.prize, 'giveaway_refund', `Возврат фонда: в розыгрыше «${g.title}» не было участников`);
          notify(g.user_id, `В розыгрыше «${g.title}» никто не участвовал — ${money(g.prize)} вернулись на баланс`, link);
        } else {
          // unbiased shuffle with crypto randomness
          for (let i = pool.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
          const picked = pool.slice(0, Math.min(g.winners, pool.length));
          const share = Math.floor(g.prize / picked.length);
          picked.forEach((uid, i) => {
            const amount = share + (i === 0 ? g.prize - share * picked.length : 0);
            run('INSERT INTO giveaway_winners (giveaway_id, user_id, amount) VALUES (?, ?, ?)', g.id, uid, amount);
            moveBalance(uid, amount, 'giveaway_win', `Выигрыш в розыгрыше «${g.title}»`);
            notify(uid, `Вы выиграли ${money(amount)} в розыгрыше «${g.title}»!`, link);
          });
          notify(g.user_id, `Розыгрыш «${g.title}» завершён, победителей: ${picked.length}`, link);
        }
        run("UPDATE giveaways SET status = 'finished', finished_at = ? WHERE id = ?", now(), g.id);
      });
    } catch (e) { console.error('[giveaways]', id, e.message); }
  }
  return due.length;
}

function forThread(threadId, meId) {
  const g = one('SELECT g.*, u.username AS host FROM giveaways g JOIN users u ON u.id = g.user_id WHERE g.thread_id = ?', threadId);
  if (!g) return null;
  g.entries = one('SELECT COUNT(*) c FROM giveaway_entries WHERE giveaway_id = ?', g.id).c;
  g.faces = all(`SELECT u.username FROM giveaway_entries e JOIN users u ON u.id = e.user_id WHERE e.giveaway_id = ? ORDER BY e.created_at DESC LIMIT 12`, g.id).map((r) => r.username);
  g.joined = meId ? !!one('SELECT 1 FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?', g.id, meId) : false;
  g.winnerList = all(`SELECT u.username, w.amount FROM giveaway_winners w JOIN users u ON u.id = w.user_id WHERE w.giveaway_id = ? ORDER BY w.amount DESC`, g.id);
  return g;
}

const LIST_SQL = `SELECT g.*, t.title, u.username AS host,
    (SELECT COUNT(*) FROM giveaway_entries e WHERE e.giveaway_id = g.id) AS entries
  FROM giveaways g JOIN threads t ON t.id = g.thread_id JOIN users u ON u.id = g.user_id`;

function active(limit = 20) {
  return all(`${LIST_SQL} WHERE g.status = 'open' AND g.ends_at > ? ORDER BY g.prize DESC, g.ends_at ASC LIMIT ?`, now(), limit);
}
function finished(limit = 20) {
  return all(`${LIST_SQL} WHERE g.status = 'finished' ORDER BY g.finished_at DESC LIMIT ?`, limit).map((g) => ({
    ...g, winnerList: all('SELECT u.username, w.amount FROM giveaway_winners w JOIN users u ON u.id = w.user_id WHERE w.giveaway_id = ?', g.id),
  }));
}

module.exports = { create, join, finishDue, forThread, active, finished, DURATIONS, giveawayBoard };
