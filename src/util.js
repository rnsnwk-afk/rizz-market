'use strict';

const escapeHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Safe BBCode: input is escaped first, then a small whitelist of tags is turned into HTML.
function bbcode(src) {
  let s = escapeHtml(src).replace(/\r\n/g, '\n');

  // [code] blocks are extracted so nothing inside them gets formatted
  const codes = [];
  s = s.replace(/\[code\]([\s\S]*?)\[\/code\]/gi, (_, c) => {
    codes.push(c.replace(/^\n/, ''));
    return `\u0000${codes.length - 1}\u0000`;
  });

  const simple = { b: 'strong', i: 'em', u: 'u', s: 's' };
  for (const [tag, html] of Object.entries(simple)) {
    const re = new RegExp(`\\[${tag}\\]([\\s\\S]*?)\\[\\/${tag}\\]`, 'gi');
    s = s.replace(re, `<${html}>$1</${html}>`);
  }

  const safeUrl = (u) => /^https?:\/\//i.test(u) ? u : null;
  s = s.replace(/\[url=([^\]\s]+?)\]([\s\S]*?)\[\/url\]/gi, (m, u, t) =>
    safeUrl(u) ? `<a href="${u}" target="_blank" rel="nofollow noopener noreferrer">${t}</a>` : m);
  s = s.replace(/\[url\]([^\s[]+?)\[\/url\]/gi, (m, u) =>
    safeUrl(u) ? `<a href="${u}" target="_blank" rel="nofollow noopener noreferrer">${u}</a>` : m);
  s = s.replace(/\[img\](https?:\/\/[^\s[]+?)\[\/img\]/gi,
    '<img src="$1" alt="" loading="lazy" referrerpolicy="no-referrer">');

  // nested quotes/spoilers: repeat until stable
  for (let i = 0; i < 5; i++) {
    const before = s;
    s = s.replace(/\[quote=([^\]]{1,40})\]([\s\S]*?)\[\/quote\]/i,
      '<blockquote><div class="q-author">$1 писал(а):</div>$2</blockquote>');
    s = s.replace(/\[quote\]([\s\S]*?)\[\/quote\]/i, '<blockquote>$1</blockquote>');
    s = s.replace(/\[spoiler=([^\]]{1,60})\]([\s\S]*?)\[\/spoiler\]/i,
      '<details class="spoiler"><summary>$1</summary><div>$2</div></details>');
    s = s.replace(/\[spoiler\]([\s\S]*?)\[\/spoiler\]/i,
      '<details class="spoiler"><summary>Спойлер</summary><div>$1</div></details>');
    if (s === before) break;
  }

  // block elements carry their own spacing: drop the line break right after them
  s = s.replace(/(\u0000\d+\u0000|<\/blockquote>|<\/details>)\n/g, '$1');
  s = s.replace(/\n/g, '<br>');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<pre class="code">${codes[+i]}</pre>`);
  return s;
}

const stripBB = (s) => String(s ?? '').replace(/\[\/?[a-z]+(=[^\]]*)?\]/gi, '');

function money(kop) {
  const v = (Number(kop) || 0) / 100;
  return v.toLocaleString('ru-RU', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' ₽';
}

// "123.45" / "123,45" -> 12345 kopecks; returns NaN on garbage
function parseMoney(str) {
  const s = String(str ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(parseFloat(s) * 100);
}

function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

function timeAgo(ts, compact = false) {
  if (!ts) return '';
  const d = Math.floor(Date.now() / 1000) - ts;
  if (d < 60) return 'только что';
  if (compact) {
    if (d < 3600) return Math.floor(d / 60) + ' мин';
    if (d < 86400) return Math.floor(d / 3600) + ' ч';
    if (d < 604800) return Math.floor(d / 86400) + ' дн.';
    return dateFmt(ts).split(',')[0];
  }
  if (d < 3600) { const m = Math.floor(d / 60); return `${m} ${plural(m, 'минуту', 'минуты', 'минут')} назад`; }
  if (d < 86400) { const h = Math.floor(d / 3600); return `${h} ${plural(h, 'час', 'часа', 'часов')} назад`; }
  if (d < 86400 * 7) { const dd = Math.floor(d / 86400); return `${dd} ${plural(dd, 'день', 'дня', 'дней')} назад`; }
  return dateFmt(ts);
}

function dateFmt(ts) {
  return new Date(ts * 1000).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function timeLeft(ts) {
  const d = ts - Math.floor(Date.now() / 1000);
  if (d <= 0) return 'истекла';
  const h = Math.floor(d / 3600), m = Math.floor((d % 3600) / 60);
  return h ? `${h} ч ${m} мин` : `${m} мин`;
}

const AVATAR_COLORS = ['#e2564b', '#e08a2c', '#c9a227', '#3fa35b', '#18a999', '#3b82c4', '#6a5acd', '#b54fa8'];
function avatarColor(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

function paginate(total, page, perPage) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const cur = Math.min(Math.max(1, parseInt(page, 10) || 1), pages);
  return { page: cur, pages, perPage, offset: (cur - 1) * perPage, total };
}

const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };

module.exports = { escapeHtml, bbcode, stripBB, money, parseMoney, plural, timeAgo, dateFmt, timeLeft, avatarColor, paginate, int };

// ===== Design helpers =====
const icons = require('./icons');
const icon = (name, cls) => icons.render(icons.DEFAULT_SET, name, cls);

// muted, earthy category hues (no neon)
const CAT_COLORS = {
  // platforms: brand hues, softened where the brand colour is black or too dark for a dark UI
  steam: 'var(--brand-neutral)', epicgames: 'var(--brand-neutral)', playstation: '#3D86E6', xbox: '#5DB246', battlenet: '#3AA9F0', riot: '#E5484D',
  fortnite: '#A48BF0', roblox: 'var(--brand-neutral)', minecraft: '#6DB46F', telegram: '#2AABEE', discord: '#7984F5', vk: '#4C8DF6',
  instagram: '#E4567A', tiktok: 'var(--brand-neutral)', youtube: '#F0544C', twitch: '#A970FF', spotify: '#1DB954', netflix: '#E5484D',
  chatgpt: 'var(--brand-neutral)', microsoft: '#3BA4F0',
  // generic sections: muted earth tones
  games: '#A88BBE', keys: '#D9A441', services: '#93B57F', other: '#A39A8A' };
const PALETTE = ['#7C9CC0', '#A88BBE', '#6FAAB0', '#8C90C4', '#D9A441', '#93B57F', '#C98468', '#B5A06A'];
function hash(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; }
const catColor = (slug) => CAT_COLORS[slug] || PALETTE[hash(slug) % PALETTE.length];

// flat earthy avatar fills with dark initials
const AVA = ['#D9A441', '#93B57F', '#C98468', '#7C9CC0', '#A88BBE', '#6FAAB0', '#C9B48A', '#B07F9E'];
// avatars and boards take their colour from the active palette (CSS variables)
const avatarBg = (name) => `var(--ava-${(hash(name) % 6) + 1}, ${AVA[hash(name) % AVA.length]})`;
const boardColor = (id) => `var(--c${(Number(id) % 5) + 1})`;

const num = (n) => Number(n || 0).toLocaleString('ru-RU');

module.exports.icon = icon;
module.exports.catColor = catColor;
module.exports.avatarBg = avatarBg;
module.exports.boardColor = boardColor;
module.exports.num = num;

// Plain-text preview of a post: code and quotes collapsed, BBCode stripped
function excerpt(body, n = 180) {
  let s = String(body || '').replace(/\[code\][\s\S]*?\[\/code\]/gi, ' ‹код› ').replace(/\[quote[^\]]*\][\s\S]*?\[\/quote\]/gi, ' ');
  s = stripBB(s).replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s;
}
module.exports.excerpt = excerpt;

// Stable local illustrations. No member names are sent to an external avatar service.
const portraits = ['fox', 'lynx', 'robot', 'ninja', 'ghost', 'frog', 'wizard', 'knight'];
module.exports.portrait = (name) => {
  const id = hash(name);
  return portraits[((id ^ (id >>> 10)) >>> 0) % portraits.length];
};

// Letter avatars: one of eight muted fills, white initial
module.exports.avaTone = (name) => (hash(name) % 8) + 1;
module.exports.initial = (name) => {
  const m = String(name || '?').match(/[\p{L}\p{N}]/u);
  return (m ? m[0] : '?').toUpperCase();
};

// Thread prefixes. staff: only moderators can set it; solved: the author can mark it too
const PREFIXES = {
  important: { label: 'Важно', staff: true },
  news: { label: 'Новость' },
  guide: { label: 'Гайд' },
  question: { label: 'Вопрос' },
  solved: { label: 'Решено' },
  discussion: { label: 'Обсуждение' },
  sell: { label: 'Продажа' },
  buy: { label: 'Покупка' },
  review: { label: 'Отзыв' },
  scam: { label: 'Мошенник', staff: true },
};
module.exports.PREFIXES = PREFIXES;
module.exports.prefixLabel = (k) => (PREFIXES[k] ? PREFIXES[k].label : '');
module.exports.prefixAllowed = (k, staff) => k === '' || (Object.hasOwn(PREFIXES, k) && (staff || !PREFIXES[k].staff));

// First [img] of a post, for the image strip in feed cards
module.exports.firstImage = (body) => {
  const m = /\[img\](https:\/\/[^\s[\]"'<>]+?)\[\/img\]/i.exec(String(body || ''));
  return m ? m[1] : '';
};
