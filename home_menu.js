/* 頁尾「最近更新」：格式不對、晚於今天或超過 60 天就不顯示，免得舊日期讓人以為網站沒在維護。
 * value 是 data.js 的 lastUpdated（YYYY-MM-DD），一律用當地日期計算。 */
function jutorUpdatedText(value, now) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!m) return '';
  const year = +m[1], month = +m[2], day = +m[3], date = new Date(year, month - 1, day);
  if (date.getMonth() !== month - 1 || date.getDate() !== day) return '';
  const age = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - date) / 86400000);
  return age < 0 || age > 60 ? '' : `最近更新：${year} 年 ${month} 月 ${day} 日`;
}
(function () {
  'use strict';
  const menus = {
    elementary: { label: '國小區・選擇年級', groups: [{ key: 'lower', label: '低年級', grades: [1, 2] }, { key: 'middle', label: '中年級', grades: [3, 4] }, { key: 'upper', label: '高年級', grades: [5, 6] }] },
    junior: { label: '國中區・選擇年級', groups: [{ key: '7', label: '國一', grades: [7] }, { key: '8', label: '國二', grades: [8] }, { key: '9', label: '國三', grades: [9] }] },
    senior: { label: '高中區・選擇年級', groups: [{ key: '10', label: '高一', grades: [10] }, { key: '11', label: '高二', grades: [11] }, { key: '12', label: '高三', grades: [12] }] }
  };
  const $ = id => document.getElementById(id);
  let selected = { category: 'all', grade: 'all' };
  /* 「遊戲」分類的圖示大小：large 一列 3 個、small 一列 5 個；記在這台裝置，無法儲存時只在這次開啟有效 */
  const ICON_SIZE_KEY = 'jutor-game-icon-size';
  let iconSize = 'large';
  try { if (localStorage.getItem(ICON_SIZE_KEY) === 'small') iconSize = 'small'; } catch (_) { /* 讀不到就用大圖示 */ }
  const today = new Date();
  const updated = jutorUpdatedText(typeof siteConfig === 'undefined' ? '' : siteConfig.lastUpdated, today);
  $('last-updated').textContent = updated; $('last-updated').hidden = !updated;
  $('copyright-year').textContent = today.getFullYear();
  const lessons = typeof lessonData === 'undefined' ? [] : lessonData;
  lessons.forEach(lesson => {
    const a = document.createElement('a'); a.href = lesson.url; a.className = 'card'; a.dataset.category = lesson.category;
    const main = `<div class="tags"><span class="tag ${lesson.tagClass}">${lesson.tagName}</span></div><h3 class="card-title">${lesson.title}</h3><p class="card-desc">${lesson.desc}</p><div class="card-footer">開始互動 <span class="arrow">→</span><span class="views" data-views-key="${window.JutorViews ? JutorViews.keyOf(lesson.url) : ''}" hidden></span></div>`;
    a.innerHTML = lesson.thumb ? `<div class="card-body has-thumb"><div class="card-main">${main}</div><img class="card-thumb" src="${lesson.thumb}" alt="${lesson.title}示意圖" loading="lazy" width="104" height="104"></div>` : `<div class="card-body">${main}</div>`;
    if (lesson.category === 'games') {
      /* 沒有圖示或圖示載入失敗時，圖示網格改用這個佔位 */
      const fallback = document.createElement('span'), img = a.querySelector('.card-thumb');
      fallback.className = 'thumb-fallback'; fallback.textContent = '🎮'; fallback.setAttribute('aria-hidden', 'true');
      a.firstElementChild.append(fallback); a.classList.toggle('no-thumb', !img);
      if (img) img.addEventListener('error', () => a.classList.add('no-thumb'));
    }
    $('card-container').append(a);
  });
  /* 分類列可以左右滑時，把目前的分類捲進畫面 */
  function showActiveCategory() {
    const nav = $('filter-nav'), button = nav.querySelector(`[data-category="${selected.category}"]`);
    nav.scrollLeft = button.offsetLeft - nav.offsetLeft - (nav.clientWidth - button.offsetWidth) / 2;
  }
  /* 往下看到一半才換分類：回到清單開頭，年級列與第一張卡片剛好在分類列下面 */
  function showGradeRow() {
    const top = $('topbar').offsetHeight;
    if (window.scrollY <= top) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top, behavior: calm ? 'auto' : 'smooth' });
  }
  function applyIconSize() {
    const games = selected.category === 'games', grid = $('card-container');
    $('icon-size').hidden = !games;
    grid.classList.add('no-anim'); // 換版面時直接到位，不播卡片的過場
    grid.classList.toggle('icon-grid', games); grid.classList.toggle('small', games && iconSize === 'small');
    void grid.offsetWidth; grid.classList.remove('no-anim');
    $('icon-size').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.iconSize === iconSize)));
    [...grid.children].forEach((card, i) => { if (games) card.setAttribute('aria-label', lessons[i].title); else card.removeAttribute('aria-label'); });
  }
  function apply() {
    const menu = menus[selected.category], group = menu && menu.groups.find(g => g.key === selected.grade);
    let count = 0;
    [...$('card-container').children].forEach((card, i) => {
      const lesson = lessons[i], visible = (selected.category === 'all' || lesson.category === selected.category) && (!group || (lesson.grades || []).some(grade => group.grades.includes(grade)));
      card.classList.toggle('hidden', !visible); if (visible) count++;
    });
    $('empty-state').hidden = count > 0;
    applyIconSize();
    document.querySelectorAll('.filter-btn').forEach(button => {
      const active = button.dataset.category === selected.category; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
      if (menus[button.dataset.category]) button.setAttribute('aria-expanded', String(active));
    });
    showActiveCategory();
    $('grade-menu').hidden = !menu;
    $('grade-nav').replaceChildren();
    if (menu) {
      $('grade-menu-label').textContent = menu.label;
      [{ key: 'all', label: '全部年級' }, ...menu.groups].forEach(g => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'grade-btn'; b.textContent = g.label; b.dataset.grade = g.key;
        b.classList.toggle('active', g.key === selected.grade); b.setAttribute('aria-pressed', String(g.key === selected.grade));
        b.addEventListener('click', () => { selected.grade = g.key; apply(); $('grade-nav').querySelector(`[data-grade="${g.key}"]`).focus(); }); $('grade-nav').append(b);
      });
    }
    try { sessionStorage.setItem('jutor-lesson-filter', JSON.stringify(selected)); } catch (_) { /* Storage is optional. */ }
  }
  document.querySelectorAll('.filter-btn').forEach(button => button.addEventListener('click', () => { selected = { category: button.dataset.category, grade: 'all' }; apply(); showGradeRow(); }));
  $('icon-size').querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
    iconSize = button.dataset.iconSize; applyIconSize();
    try { localStorage.setItem(ICON_SIZE_KEY, iconSize); } catch (_) { /* 無法儲存時這次仍有效 */ }
  }));
  try {
    const saved = JSON.parse(sessionStorage.getItem('jutor-lesson-filter'));
    if (saved && ['all', 'language', 'games', ...Object.keys(menus)].includes(saved.category)) {
      selected.category = saved.category;
      if (saved.grade === 'all' || (menus[saved.category] && menus[saved.category].groups.some(g => g.key === saved.grade))) selected.grade = saved.grade;
    }
  } catch (_) { /* Start at all when saved state is unavailable. */ }
  apply();
  /* iPad 的桌面 App 和 Safari 各有自己的儲存空間，教室 iPad 要在 App 裡重新註冊；App 沒有網址列，所以這裡給入口 */
  const app = window.JutorInstall;
  if (app && app.isInstalled(window) && app.platformOf(app.envOf(window)).ipad) $('ipad-register').hidden = false;
  /* 瀏覽次數：讀一次全部頁面的計數，填在各卡片右下角 */
  if (window.JutorViews) JutorViews.all().then(counts => {
    if (!counts) return;
    const eye = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>';
    document.querySelectorAll('[data-views-key]').forEach(el => {
      const n = Number(counts[el.dataset.viewsKey]) || 0;
      el.innerHTML = `${eye}${n.toLocaleString('zh-TW')}`; el.title = `瀏覽 ${n.toLocaleString('zh-TW')} 次（同一台裝置一天算一次）`;
      el.setAttribute('aria-label', el.title); el.hidden = false;
    });
    const home = Number(counts.index) || 0, total = $('site-views');
    if (total && home) { total.textContent = `首頁累計 ${home.toLocaleString('zh-TW')} 人次造訪`; total.hidden = false; }
  });
})();
