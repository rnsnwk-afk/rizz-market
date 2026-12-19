'use strict';
// Avatar upload, cookie notice, feed sort. Loaded after app.js.

// ----- avatar: crop to a 256×256 square in the browser, post the bytes -----
(function () {
  var input = document.querySelector('[data-avatar-input]');
  if (!input) return;
  var status = document.querySelector('[data-avatar-status]');
  function say(text, bad) { if (status) { status.textContent = text; status.classList.toggle('bad', !!bad); } }
  input.addEventListener('change', function () {
    var file = input.files && input.files[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { say('Нужна картинка JPG, PNG или WebP', true); return; }
    if (file.size > 15 * 1024 * 1024) { say('Файл больше 15 МБ', true); return; }
    say('Загружаем…');
    createImageBitmap(file).then(function (bmp) {
      var side = Math.min(bmp.width, bmp.height), size = 256;
      var canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      var ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
      return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/webp', 0.88); })
        .then(function (blob) { return blob && blob.type === 'image/webp' ? blob : new Promise(function (r) { canvas.toBlob(r, 'image/jpeg', 0.9); }); });
    }).then(function (blob) {
      if (!blob) throw new Error('encode');
      return fetch('/account/avatar', {
        method: 'POST', credentials: 'same-origin', body: blob,
        headers: { 'Content-Type': blob.type, 'X-CSRF-Token': input.getAttribute('data-csrf') },
      });
    }).then(function (r) {
      var json = (r.headers.get('content-type') || '').indexOf('json') !== -1;
      return (json ? r.json() : Promise.resolve({})).then(function (data) {
        if (!r.ok || !data.ok) throw new Error(data.error || 'Не получилось загрузить. Попробуйте другой файл');
        location.reload();
      });
    }).catch(function (e) {
      say(e && e.message && e.message !== 'encode' ? e.message : 'Не получилось обработать картинку', true);
    });
  });
})();

// ----- cookie notice -----
(function () {
  var bar = document.querySelector('[data-cookie]');
  if (!bar) return;
  bar.querySelector('button').addEventListener('click', function () {
    document.cookie = 'cookie_ok=1; path=/; max-age=31536000; samesite=lax';
    bar.remove();
  });
})();

// ----- feed sort: submit on change -----
document.querySelectorAll('[data-autosubmit]').forEach(function (el) {
  el.addEventListener('change', function () { el.form.submit(); });
});
