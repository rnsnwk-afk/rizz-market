'use strict';

const paths = require('./glyphs');
const SETS = {
  'rizz': { title: 'Rizz · Два тона', stroke: 1.7, tint: .12 },
  'rizz-line': { title: 'Rizz · Контур', stroke: 1.6 },
  'rizz-bold': { title: 'Rizz · Жирный', stroke: 2.35, tint: .25 },
};
const DEFAULT_SET = 'rizz';
const exists = name => Object.hasOwn(paths, name);
const cache = new Map();

function render(setId, name, cls = '') {
  const set = Object.hasOwn(SETS, setId) ? SETS[setId] : SETS[DEFAULT_SET];
  if (!exists(name)) name = 'package';
  const classes = String(cls).replace(/[^\w -]/g, '');
  const key = [set.stroke, name, classes].join('|');
  if (cache.has(key)) return cache.get(key);
  if (paths[name].body) {
    const logo = `<svg class="i i-brand ${classes}" viewBox="0 0 24 24" aria-hidden="true">${paths[name].body}</svg>`;
    cache.set(key, logo);
    return logo;
  }
  const [outline, shade] = paths[name];
  const tint = shade && set.tint ? `<path fill="currentColor" stroke="none" opacity="${set.tint}" d="${shade}"/>` : '';
  const svg = `<svg class="i${classes ? ' ' + classes : ''}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="${set.stroke}" stroke-linecap="round" stroke-linejoin="round">${tint}<path d="${outline}"/></svg>`;
  cache.set(key, svg);
  return svg;
}

module.exports = { SETS, DEFAULT_SET, render, exists };
