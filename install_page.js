/* 鳩特數位教具・安裝引導頁（install.html）：依裝置畫出對應的步驟。判斷邏輯在 install_gate.js。 */
(function () {
  'use strict';
  const J = window.JutorInstall, $ = id => document.getElementById(id), P = J.platformOf(J.envOf(window));
  const next = J.safeNext(new URLSearchParams(location.search).get('next'), location.origin), target = new URL(next, location.origin);
  const WAIT = 3000;                                                              /* 等這麼久還沒收到一鍵安裝的事件，就改給手動步驟 */
  let state = P.os === 'desktop' || J.prompt ? 'ready' : 'waiting';

  const enter = () => location.replace(next);
  const check = () => { if (J.canEnter(window)) { enter(); return true; } return false; };
  if (check()) return;                                                            /* 從桌面圖示打開（或電腦已選過）就直接進站 */
  ['standalone', 'minimal-ui', 'window-controls-overlay'].forEach(m => { try { matchMedia(`(display-mode: ${m})`).addEventListener('change', check); } catch (_) { /* 舊瀏覽器 */ } });

  const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const PIC = {
    share: svg('<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M7 11H5.5A1.5 1.5 0 0 0 4 12.5v7A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H17"/>'),
    add: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>'),
    dots: svg('<path d="M12 5h.01M12 12h.01M12 19h.01" stroke-width="4"/>'), more: svg('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="4"/>'),
    down: svg('<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14"/>'), copy: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
    web: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'), ok: '加入', put: '安裝', icon: '<img src="/icons/icon-192.png" alt="">'
  };
  const steps = list => `<ol>${list.map(([pic, text, small]) => `<li><span>${text}${small ? `<small>${small}</small>` : ''}</span><span class="pic">${PIC[pic]}</span></li>`).join('')}</ol>`;
  const card = (title, body) => `<section class="card"><h2>${title}</h2>${body}</section>`;
  const OPEN = ['icon', '回到桌面，點<b>「鳩特教具」</b>圖示打開', '以後都從這個圖示進來。'];
  const copyBox = '<input class="url" id="url" readonly aria-label="本頁網址"><button type="button" class="btn" data-act="copy">複製網址</button>';
  const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

  const lineUrl = () => { const u = new URL(target); u.searchParams.set('openExternalBrowser', '1'); return u.href; };
  /* 安卓各家 App 內建瀏覽器叫出 Chrome 的標準寫法；井字號在 intent 網址裡另有用途，所以不帶 */
  const chromeUrl = () => `intent://${target.host}${target.pathname}${target.search}#Intent;scheme=${target.protocol.slice(0, -1)};package=com.android.chrome;end`;

  function inApp() {
    const to = P.os === 'ios' ? 'Safari' : 'Chrome', name = { line: 'LINE', facebook: 'Facebook', instagram: 'Instagram' }[P.app] || '這個 App';
    const go = P.app === 'line' ? `<a class="btn pri" href="${esc(lineUrl())}">用手機的瀏覽器打開</a>` : P.os === 'android' ? `<a class="btn pri" href="${esc(chromeUrl())}">用 Chrome 打開</a>` : '';
    return card(`請改用 ${to} 打開`, `<p>${name} 裡面不能安裝。</p>${go}` + steps([
      ['more', `點畫面角落的<b>「⋯」</b>或<b>「⋮」</b>`, go ? '上面的按鈕沒有反應時，改用這個方法。' : ''],
      ['web', '點<b>「用瀏覽器開啟」</b>', `也可能寫「在 ${to} 中打開」「用預設瀏覽器開啟」。`],
      ['copy', `都找不到，就複製網址，貼到 ${to}`]]) + copyBox);
  }
  function ios() {
    if (P.browser !== 'safari') return card('請改用 Safari 打開', steps([['copy', '按下面的<b>「複製網址」</b>'], ['web', '打開 <b>Safari</b>，貼到網址列'], ['add', '照 Safari 裡的步驟安裝']]) + copyBox);
    return card(`安裝到 ${P.ipad ? 'iPad' : 'iPhone'}`, steps([
      ['share', '點 Safari 的<b>「分享」</b>', P.ipad ? '在畫面右上角。' : '在畫面最下面。沒看到的話，先點「⋯」再點「分享」。'],
      ['add', '往下滑，點<b>「加入主畫面」</b>', '沒看到的話，先點「更多」。'],
      ['ok', '點右上角的<b>「加入」</b>', '如果有「網頁 App」的開關，請保持開啟。'], OPEN]));
  }
  function android() {
    if (state === 'installed') return card('正在安裝到桌面', `<p>裝好後，這一頁就可以關掉了。</p>${steps([OPEN])}`);
    if (J.prompt) return card('安裝到手機', `<button type="button" class="btn pri" data-act="install">安裝鳩特數位教具</button>${steps([['put', '按上面的按鈕，再按<b>「安裝」</b>'], OPEN])}`);
    if (state === 'waiting') return card('安裝到手機', '<p>正在準備安裝…</p>');
    const chrome = P.browser === 'chrome' ? '' : `<a class="btn" href="${esc(chromeUrl())}">改用 Chrome 打開</a>`;
    return card('安裝到手機', steps([
      ['dots', `點瀏覽器的選單<b>「⋮」</b>${P.browser === 'chrome' ? '' : '或<b>「☰」</b>'}`, P.browser === 'chrome' ? '在 Chrome 右上角。' : ''],
      ['down', '點<b>「安裝應用程式」</b>或<b>「加到主畫面」</b>', '如果看到「開啟鳩特教具」，代表已經裝過了。'],
      ['put', '再按<b>「安裝」</b>', '請選「安裝」，不要選「建立捷徑」。'], OPEN]) + chrome);
  }
  function desktop() {
    if (state === 'installed') return card('已安裝到這台電腦', '<p>請從桌面或應用程式選單打開「鳩特數位教具」。</p>');
    const how = J.prompt ? '<button type="button" class="btn pri" data-act="install">安裝到這台電腦</button>'
      : P.browser === 'safari' ? steps([['share', '點 Safari 上方選單的<b>「檔案」</b>', '或工具列的「分享」。'], ['add', '點<b>「加入 Dock」</b>', '需要 macOS Sonoma（14）以上。'], ['icon', '從 Dock 打開<b>「鳩特教具」</b>']])
      : P.browser === 'firefox' || P.browser === 'other' ? '<p>這個瀏覽器可能不能安裝，請改用 Chrome 或 Edge 打開。</p>' + copyBox
      : steps([['down', '點網址列右邊的<b>安裝圖示</b>', '沒看到的話，打開右上角選單，找「安裝」或「應用程式」。'], ['put', '再按<b>「安裝」</b>'], ['icon', '從桌面打開<b>「鳩特教具」</b>']]);
    return card('安裝到電腦', how) + (J.DESKTOP_POLICY === 'ask' ? '<section class="card desk"><h2>這台電腦不方便安裝？</h2><p>學校、電腦教室或投影用的電腦，可以先在瀏覽器使用。關掉分頁後，下次會再提醒。</p><button type="button" class="btn" data-act="once">這次先在瀏覽器使用</button></section>' : '');
  }
  const help = () => P.app || (P.os === 'ios' && P.browser !== 'safari') || P.os === 'desktop' ? '' : `<details><summary>裝好了還是看到這個畫面？</summary><ul>
      <li>請關掉這一頁，<b>從桌面的圖示打開</b>。在瀏覽器裡打開，一定會看到這個畫面。</li>
      ${P.os === 'ios' ? '<li>從圖示打開還是這樣：長按圖示刪除，再裝一次，並讓「網頁 App」的開關保持開啟。</li>'
        : '<li>從圖示打開還是這樣：代表裝成了捷徑。長按圖示移除，改用 Chrome 再裝一次，選「安裝」。</li><li>無痕模式不能安裝，請改用一般分頁。</li>'}</ul></details>`;

  function draw() {
    $('guide').innerHTML = P.app ? inApp() : P.os === 'ios' ? ios() : P.os === 'android' ? android() : desktop();
    $('more').innerHTML = help(); if ($('url')) $('url').value = target.href;
  }
  const say = t => { $('msg').textContent = t; };

  J.onchange = what => { if (what === 'installed') { state = 'installed'; say(''); } else if (state !== 'installed') state = 'ready'; draw(); check(); };
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b) return; const act = b.dataset.act;
    if (act === 'once') { if (J.session.set(window, J.DESKTOP_KEY)) enter(); else say('瀏覽器封鎖了網站資料，無法繼續。請允許本站儲存資料，或改用安裝。'); }
    if (act === 'copy') {
      try { await navigator.clipboard.writeText(target.href); say('已複製網址。'); }
      catch (_) { const i = $('url'); i.focus(); i.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (err) { /* 改請使用者自己複製 */ } say(ok ? '已複製網址。' : '無法自動複製，請長按上面的網址複製。'); }
    }
    if (act === 'install' && J.prompt) {
      const ev = J.prompt; J.prompt = null; let choice = null;                     /* 每個事件只能用一次 */
      try { ev.prompt(); choice = await ev.userChoice; } catch (_) { /* 當作沒裝 */ }
      if (choice && choice.outcome === 'accepted') { state = 'installed'; say(''); }
      else if (state !== 'installed') { state = 'manual'; say('還沒有安裝。要安裝才能使用，請再試一次。'); }
      draw();
    }
  });
  if (P.os === 'android' && !P.app && state === 'waiting') setTimeout(() => { if (state === 'waiting') { state = 'manual'; draw(); } }, WAIT);
  draw();
})();
