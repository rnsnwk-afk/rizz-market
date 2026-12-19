'use strict';

(() => {
  const hero = document.querySelector('.skyline');
  const canvas = hero?.querySelector('.city canvas');
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;

  const W = canvas.width, H = canvas.height;
  const moonX = 539, moonY = 44;
  const ink = '#081921', fur = '#06161e';
  const round = Math.round;
  const wave = (t, period) => Math.sin(t * 2 * Math.PI / period);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // A fixed seed keeps the skyline identical across visits and window sizes.
  let seed = 132;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const rand = (a, b) => Math.floor(a + random() * (b - a + 1));
  const pick = array => array[rand(0, array.length - 1)];

  function rect(g, x, y, w, h, color) {
    g.fillStyle = color;
    g.fillRect(round(x), round(y), w, h);
  }
  function dot(g, x, y, color) { rect(g, x, y, 1, 1, color); }
  function disc(g, x, y, r, color) {
    for (let i = -r; i <= r; i++) {
      const half = round(Math.sqrt(r * r - i * i));
      rect(g, x - half, y + i, half * 2 + 1, 1, color);
    }
  }
  function gradient(paint, stops) {
    for (const [offset, color] of stops) paint.addColorStop(offset, color);
    return paint;
  }
  // The sky, building silhouettes, railway and roof are rasterized just once.
  function layer(draw, width = W, height = H) {
    const buffer = document.createElement('canvas');
    buffer.width = width;
    buffer.height = height;
    draw(buffer.getContext('2d'));
    return buffer;
  }

  const stars = [];
  const sky = layer(g => {
    rect(g, 0, 0, W, H, gradient(g.createLinearGradient(0, 0, 0, H), [
      [0, '#0e242f'], [.47, '#125263'], [.82, '#32a398'], [1, '#85e3b3']
    ]));
    g.save();
    g.translate(moonX, moonY);
    g.scale(1, .7);
    const halo = g.createRadialGradient(0, 0, 0, 0, 0, 134);
    rect(g, -134, -100, 268, 200, gradient(halo, [
      [0, '#adffcb'], [.32, '#61f9ba99'], [.64, '#30dbac38'], [1, '#21e5a600']
    ]));
    g.restore();
    for (let i = 0; i < 228; i++) {
      const x = rand(100, W), y = rand(0, 66);
      if (Math.hypot(moonX - x, moonY - y) < 34) continue;
      dot(g, x, y, pick(['#498591', '#66b4b4', '#bcead9', '#336673', '#89dabe']));
      if (i % 7 === 0) stars.push({ x, y });
    }
    disc(g, moonX, moonY, 30, '#8eeebd');
    disc(g, moonX, moonY - 1, 29, '#bdffd8');
    for (let i = 0; i < 19; i++) {
      const x = rand(-23, 23), y = rand(-23, 23);
      if (Math.hypot(x, y) > 24) continue;
      rect(g, moonX + x, moonY + y, rand(2, 5), rand(1, 3), '#aaf9cd');
      rect(g, moonX + x - 1, moonY + y + 1, 3, 1, '#aaf9cd');
    }
  });

  const clouds = [
    [244, 35, 68], [375, 24, 53], [445, 45, 71], [560, 35, 42],
    [574, 53, 67], [330, 51, 35], [489, 51, 29], [559, 39, 28]
  ].map(([x, y, length], i) => {
    const base = i < 6 ? '#1d5864' : '#5cb8a2';
    const rim = i < 6 ? '#347c7d' : '#7ed5af';
    const image = layer(g => {
      let k = 0;
      while (k < length) {
        const w = rand(4, 12), h = Math.floor(Math.sin(k / length * Math.PI) * rand(2, 6));
        rect(g, 6 + k, 6 - h, w, 1 + h, base);
        rect(g, 6 + k, 6 - h, w, 1, rim);
        k += w;
      }
      rect(g, 0, 7, length + 12, 1, base);
      rect(g, 14, 9, Math.floor(length * .52), 1, base);
      rect(g, length + 18, 7, 4, 1, rim);
    }, length + 22, 10);
    return { x: x - 6, y: y - 6, image, period: 79 + i * 8 };
  });

  const distantLights = [], nearLights = [], beacons = [];
  function buildings(g, windows, start, base, min, max, wall, side, trim, lights) {
    for (let x = start; x < W;) {
      const width = rand(min, max);
      let top = rand(base - 12, base + 11);
      if (random() < .24) top -= rand(5, 17);
      const depth = rand(2, Math.floor(width / 2));
      rect(g, x, top, width, H - top, wall);
      rect(g, x + width - depth, top, depth, H - top, side);
      rect(g, x, top, width, 1, trim);
      rect(g, x + 1, top - rand(1, 3), Math.max(1, width - 4), 3, wall);
      if (random() < .6) {
        const height = rand(4, 13);
        rect(g, x + depth, top - height, 1, height, side);
        dot(g, x + depth, top - height, pick(['#ffac7b', '#a4ebbc', trim]));
      }
      const w = width > 11 ? 2 : 1;
      for (let y = top + 3; y < H; y += 4) {
        for (let dx = 1; dx < width - 1; dx += w + 1) {
          if (random() >= .53) continue;
          const h = rand(1, 2), color = pick(lights);
          rect(g, x + dx, y, w, h, color);
          if (x > 250 && y < 95 && (x + dx + y) % 5 === 0) {
            windows.push({ x: x + dx, y, w, h });
          }
        }
      }
      x += width + rand(0, 3);
    }
  }
  const blocks = layer(g => {
    for (let i = 0; i < 2; i++) {
      let y = 58 + 12 * i;
      for (let x = 130; x < W; x += 3) {
        y = clamp(y + rand(-2, 2), 48 + 13 * i, 73 + 12 * i);
        rect(g, x, y, 3, H - y, i ? '#266067' : '#338381');
      }
    }
    buildings(g, distantLights, 120, 79, 5, 13, '#1b555e', '#1b6567', '#48aa95',
      ['#60b69f', '#407e80', '#398786', '#89dba4']);
  });
  const apartments = layer(g => {
    buildings(g, nearLights, 205, 93, 7, 18, '#123640', '#10303c', '#235262',
      ['#26717a', '#27af9d', '#268d86', '#fbc579', '#64d9ae']);
  });
  const track = layer(g => {
    for (let x = 238; x < W; x += 37) rect(g, x, 87, 2, 16, '#15343b');
    rect(g, 230, 86, 430, 2, '#0f3039');
    rect(g, 230, 86, 430, 1, '#24505a');
  });

  const towers = layer(g => {
    for (const [x, y, w] of [[372,56,15], [424,67,12], [620,53,14], [280,62,15]]) {
      rect(g, x, y, w, H - y, '#0d2934');
      rect(g, x, y, 4, H - y, '#19434d');
      rect(g, x, y, w, 1, '#40837a');
      rect(g, x + 2, y - 4, w - 4, 4, '#10313c');
      rect(g, x + 3, y - 8, w - 6, 4, '#10313c');
      rect(g, x + 4, y - 10, w - 8, 2, '#164552');
      rect(g, x + 5, y - 16, 1, 11, '#0d2934');
      rect(g, x + w - 4, y - 13, 1, 10, '#0d2934');
      beacons.push([x + 5, y - 17], [x + w - 4, y - 14]);
      for (let j = 2; j < w - 1; j += 3) {
        for (let k = y + 4; k < 99; k += 4) {
          if (random() < .65) rect(g, x + j, k, 1, rand(1, 3),
            pick(['#209283', '#28b596', '#2a7977', '#97eeae', '#ffd17f']));
        }
      }
    }
  });

  const roof = layer(g => {
    function cable(x1, y1, x2, y2, sag) {
      let last = y1;
      for (let x = x1; x <= x2; x++) {
        const t = (x - x1) / (x2 - x1);
        const y = round(y1 + (y2 - y1) * t + 4 * t * (1 - t) * sag);
        rect(g, x, Math.min(last, y), 1, Math.abs(y - last) + 1, '#112f39');
        last = y;
      }
    }
    for (let i = 0; i < 2; i++) {
      cable(286, 21 + i * 7, 459, 39 + i * 6, 33 - i * 6);
      cable(459, 39 + i * 6, 604, 17 + i * 6, 33 + i * 6);
      cable(604, 17 + i * 6, 662, 39, 6);
    }
    for (const [x, y] of [[286,21], [459,39], [604,17]]) {
      rect(g, x - 1, y - 7, 3, H - y + 7, ink);
      rect(g, x - 9, y, 19, 2, ink);
      rect(g, x - 7, y + 6, 15, 2, ink);
      rect(g, x + 2, y - 7, 1, H - y + 7, '#347869');
      for (const k of [-7, -4, 4, 7]) {
        rect(g, x + k, y - 3, 1, 3, ink);
        rect(g, x + k - 1, y - 3, 3, 1, ink);
      }
      for (let i = 0; i <= 7; i++) {
        dot(g, x - 7 + i, y + 6 + i, ink);
        dot(g, x + 7 - i, y + 6 + i, ink);
      }
      rect(g, x - 5, y + 10, 4, 9, ink);
      rect(g, x + 4, y + 9, 2, 6, ink);
    }
    rect(g, 466, 91, 140, 13, ink);
    rect(g, 466, 89, 142, 3, '#154149');
    rect(g, 466, 89, 142, 1, '#4f9381');
    rect(g, 500, 91, 74, 1, '#2e605d');
    rect(g, 476, 94, 112, 1, '#0c2830');
    for (let x = 471; x < 606; x += rand(8, 13)) rect(g, x, 89, 1, 3, ink);
    for (const x of [230,265,305,336,416,449,472,585,612,646,660]) {
      const y = rand(85, 101);
      for (let j = 0; j < 15; j++) {
        const m = x + rand(-21, 21), n = y + rand(-4, 8);
        rect(g, m, n, rand(2, 8), H - n, ink);
        rect(g, m + 1, n - 1, 3, 1, '#112f39');
        dot(g, m, n - 3, '#347869');
      }
    }
  });

  const train = layer(g => {
    rect(g, 1, 4, 99, 3, '#103039');
    for (let i = 0; i < 4; i++) {
      const x = 1 + 25 * i;
      rect(g, x, 1, 24, 6, '#183c48');
      rect(g, x + 1, 0, 22, 1, '#89ceba');
      rect(g, x, 5, 24, 1, '#3f9386');
      rect(g, x + 6, 1, 3, 5, '#0e2c39');
      for (const k of [2, 10, 14, 18]) {
        rect(g, x + k, 2, 3, 2, pick(['#faba75', '#ffd891', '#ffe4a1', '#8bc9b4']));
      }
      rect(g, x + 3, 7, 4, 1, ink);
      rect(g, x + 17, 7, 4, 1, ink);
    }
    rect(g, 0, 4, 2, 2, '#fff1b2');
    rect(g, 99, 4, 2, 1, '#ff8862');
  }, 101, 8);

  const fade = gradient(ctx.createLinearGradient(0, 0, W, 0), [
    [0, '#101f26'], [.18, '#101f26f7'], [.4, '#101f26b3'], [.65, '#101f2600']
  ]);
  function atmosphere(t) {
    ctx.drawImage(sky, 0, 0);
    stars.forEach(({ x, y }, i) => {
      const intensity = wave(t + i * .74, 2.6 + (i % 5) * .68);
      if (intensity < .25) return;
      ctx.globalAlpha = intensity;
      if (intensity > .78 && i % 2 === 0) {
        rect(ctx, x - 1, y, 3, 1, '#a1eecd');
        rect(ctx, x, y - 1, 1, 3, '#a1eecd');
      }
      dot(ctx, x, y, '#f3ffdb');
    });
    ctx.globalAlpha = 1;
    // Different flight paths are visible with both desktop and mobile crops.
    const phase = (t + .3) % 10;
    if (phase < 1.4) {
      const progress = phase / 1.4;
      const right = Math.floor((t + .3) / 10) % 2 === 0;
      const x = (right ? 593 : 477) - 126 * progress;
      const y = 2 + 41 * progress;
      const brightness = Math.sin(Math.PI * progress);
      for (let i = 36; i >= 0; i--) {
        ctx.globalAlpha = brightness * (1 - i / 37) ** 2;
        dot(ctx, x + i, y - i * .325, '#e2ffde');
      }
      ctx.globalAlpha = brightness;
      rect(ctx, x - 1, y, 3, 1, '#ffffdf');
      rect(ctx, x, y - 1, 1, 3, '#d5ffed');
      ctx.globalAlpha = 1;
    }
    for (const cloud of clouds) {
      const x = cloud.x - 24 * wave(t, cloud.period);
      ctx.globalAlpha = .82;
      ctx.drawImage(cloud.image, round(x), cloud.y);
    }
    ctx.globalAlpha = 1;
  }

  function lightWindows(windows, t) {
    windows.forEach((win, i) => {
      const period = 5.6 + (i % 8) * .86;
      const phase = (t + i * 5.13) % period;
      if (phase > 2.4) return;
      ctx.globalAlpha = Math.min(phase * 4, (2.4 - phase) * 4, .92);
      rect(ctx, win.x, win.y, win.w, win.h,
        i % 4 === 0 ? '#ffd794' : i % 4 === 1 ? '#74e6b1' : '#164350');
    });
    ctx.globalAlpha = 1;
  }
  function nightLights(t) {
    ctx.drawImage(blocks, 0, 0);
    lightWindows(distantLights, t);
    ctx.drawImage(apartments, 0, 0);
    lightWindows(nearLights, t + 2.3);
    ctx.drawImage(track, 0, 0);
    const x = 676 - round(((t + .8) % 16) * 44);
    if (x > 116 && x < W) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(230, 78, W - 230, 8);
      ctx.clip();
      ctx.drawImage(train, x, 78);
      for (let i = 1; i <= 9; i++) {
        ctx.globalAlpha = (10 - i) * .05;
        rect(ctx, x - i, 82, 1, 2 + Math.floor(i / 4), '#fff2bf');
      }
      ctx.restore();
    }
    ctx.drawImage(towers, 0, 0);
    beacons.forEach(([x, y], i) => {
      const light = (.5 + .5 * wave(t + i * .29, 3.7)) ** 5;
      ctx.globalAlpha = .22 * light;
      rect(ctx, x - 1, y - 1, 3, 3, '#ff9059');
      ctx.globalAlpha = .4 + .6 * light;
      dot(ctx, x, y, '#ffb074');
    });
    ctx.globalAlpha = 1;
    ctx.drawImage(roof, 0, 0);
  }

  // A chain of short sections curls from the anchored base to the tip.
  function drawTail(t, pleased) {
    let x = 548, y = 85;
    for (let i = 0; i < 36; i++) {
      const u = i / 35;
      const angle = .32 - u * u * (1.38 + .8 * wave(t, 4.8) + pleased * .68)
        + .32 * u * wave(t - u * .85, 2.4);
      x += Math.cos(angle);
      y += Math.sin(angle);
      disc(ctx, round(x), round(y), 2, fur);
      if (i > 30) dot(ctx, x + 1, y - 1, '#173c40');
    }
  }

  let patAt = -10, gaze = 0, following = false;
  function drawCat(t) {
    const elapsed = t - patAt;
    const pleased = elapsed < 1.45 ? Math.sin(Math.PI * elapsed / 1.45) : 0;
    drawTail(t, pleased);
    const breath = round(.72 * wave(t, 3.8));
    const turn = following ? gaze : wave(t + .9, 9.4) > .82 ? 1 : wave(t, 8.3) < -.82 ? -1 : 0;
    const x = 526 + turn, y = 51 + breath - round(2 * pleased);

    // Body and paws stay planted on the roof as the head moves.
    for (let row = 0; row < 24; row++) {
      const width = Math.min(12, 7 + Math.floor(row * .36));
      rect(ctx, 540 - width, 66 + row, width * 2 + 1, 1, fur);
      if (row > 6 && row < 19) dot(ctx, 540 - width, 66 + row, '#245459');
    }
    for (const offset of [534, 543]) rect(ctx, offset, 88, 4, 1, '#1b4145');
    for (let row = 0; row < 14; row++) {
      const width = [7,11,12,13,13,13,14,14,14,13,12,10,8,7][row];
      rect(ctx, x + 14 - width, y + 6 + row, width * 2 + 1, 1, fur);
      if (row > 2 && row < 11) dot(ctx, x + 14 - width, y + 6 + row, '#245459');
    }
    // Separate ear silhouettes leave a sliver of moon between their tips.
    for (const side of [-1, 1]) {
      const flick = (t + (side > 0 ? 1.3 : 0)) % 7.8;
      const twitch = flick < .33 ? Math.sin(flick / .33 * Math.PI) : 0;
      for (let row = 0; row < 10; row++) {
        const tip = 12 + round((twitch * 3 + pleased * 2) * (1 - row / 10));
        const width = 1 + Math.floor(row * .95);
        const start = x + 14 + side * tip;
        rect(ctx, start - (side > 0 ? width - 1 : 0), y + row, width, 1, fur);
        if (row >= 4 && row < 8) dot(ctx, start - side, y + row, '#246052');
      }
    }
    const blink = t % 5.7;
    const shut = (blink > 1.5 && blink < 1.67) || (blink > 1.88 && blink < 2 && t % 11.4 < 3);
    for (const dx of [6, 17]) {
      const eye = x + dx;
      if (pleased > .24) {
        rect(ctx, eye + 1, y + 12, 3, 1, '#8ff9bb');
        dot(ctx, eye, y + 13, '#8ff9bb');
        dot(ctx, eye + 4, y + 13, '#8ff9bb');
      } else if (shut) {
        rect(ctx, eye, y + 13, 5, 1, '#5fc69a');
      } else {
        rect(ctx, eye, y + 12, 5, 2, '#8ff9bb');
        rect(ctx, eye + (dx === 6 ? 1 : 0), y + 14, 4, 1, '#8ff9bb');
        rect(ctx, eye + 2 + turn, y + 12, 1, 2, ink);
      }
    }
    rect(ctx, x + 13, y + 16, 2, 1, '#428377');
    rect(ctx, 532, y + 19, 17, 2, '#298678');
    rect(ctx, 532, y + 19, 8, 1, '#52ce9b');
    rect(ctx, 539 + turn, y + 21, 2, 2, '#ffce73');
    if (elapsed < 1.45) {
      ctx.globalAlpha = Math.min(1, pleased * 3);
      const hx = 538 + round(2 * wave(elapsed, 1.4)), hy = 45 - round(16 * elapsed);
      for (const [i, width] of [7, 9, 9, 7, 5, 3, 1].entries()) {
        rect(ctx, hx - Math.floor(width / 2), hy + i, width, 1, '#ff708d');
      }
      dot(ctx, hx, hy, '#bdffd8');
      dot(ctx, hx - 2, hy + 1, '#ffedf0');
      ctx.globalAlpha = 1;
    }
  }

  const toggle = hero.querySelector('.city-play');
  const cat = hero.querySelector('.city-cat');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pref = 'rizz.cityPaused';
  let paused = reduce.matches;
  try { paused ||= localStorage.getItem(pref) === '1'; } catch { /* Storage is optional. */ }
  let visible = true, frame = 0, previous = 0, time = 0;

  function paint() {
    atmosphere(time);
    nightLights(time);
    drawCat(time);
    rect(ctx, 0, 0, W, H, fade);
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    // A 20 fps pixel-art cadence. Discard any backlog after a slow frame.
    if (!previous) previous = now;
    const delta = now - previous;
    if (delta < 49.9) return;
    time += Math.min(delta, 100) / 1000;
    previous = now;
    paint();
  }
  function sync() {
    const running = !paused && visible && !document.hidden;
    if (running && !frame) frame = requestAnimationFrame(tick);
    if (!running && frame) {
      cancelAnimationFrame(frame);
      previous = frame = 0;
    }
    cat.hidden = paused;
    toggle.classList.toggle('paused', paused);
    const action = paused ? 'Включить анимацию города' : 'Приостановить анимацию города';
    toggle.setAttribute('aria-label', action);
    toggle.title = action;
  }
  toggle.addEventListener('click', () => {
    paused = !paused;
    try { localStorage.setItem(pref, paused ? '1' : '0'); } catch { /* Session only. */ }
    sync();
  });
  cat.addEventListener('click', () => { patAt = time; });
  hero.addEventListener('pointermove', e => {
    if (paused || e.pointerType !== 'mouse') return;
    const bounds = cat.getBoundingClientRect();
    gaze = clamp(round((e.clientX - bounds.left) / bounds.width - .5), -1, 1);
    following = true;
  });
  hero.addEventListener('pointerleave', () => { following = false; });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(hero);
  }
  document.addEventListener('visibilitychange', sync);
  reduce.addEventListener('change', () => {
    if (reduce.matches) { paused = true; sync(); }
  });
  toggle.hidden = false;
  paint();
  sync();
})();
