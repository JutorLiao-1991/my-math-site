(function () {
  'use strict';
  const Q = window.AlgebraExpr, $ = id => document.getElementById(id);
  const MODE_DESC = {
    simplify: '把式子化到最簡：去括號、分配律、通分、合併同類項。加減題先拖曳項卡片，把同類項排在一起。',
    value: '把數字代入算式求值，也有公式代入與「先化簡再代入」。答案填整數、小數或最簡分數都可以。'
  };
  let mode = 'simplify', level = 2, selected = new Set(['like']);   // 預設：化簡、基礎2、同類項合併（拖曳卡片題）
  let session = null, lastConfig = null, buffer = '', locked = false, transition = null, soundOn = true, audio = null;
  let order = [], pickedCard = null, drag = null;

  // ───────── 設定畫面 ─────────
  function availableTypes() { return Q.typesAt(mode, level); }
  function renderSettings() {
    const avail = new Set(availableTypes().map(t => t.id));
    selected = new Set([...selected].filter(id => avail.has(id)));
    document.querySelectorAll('[data-mode]').forEach(b => { const on = b.dataset.mode === mode; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
    $('mode-description').textContent = MODE_DESC[mode];
    $('level-grid').replaceChildren();
    [{ id: 0, label: '綜合', hint: '四級混合出題', wide: true }, ...Q.LEVELS].forEach(l => {
      const b = document.createElement('button'); b.type = 'button'; b.className = `choice${l.wide ? ' wide' : ''}${level === l.id ? ' active' : ''}`; b.dataset.level = l.id;
      b.setAttribute('aria-pressed', String(level === l.id)); b.append(document.createTextNode(l.label));
      const s = document.createElement('small'); s.textContent = l.hint; b.append(s);
      b.addEventListener('click', () => { level = l.id; selected = new Set(Q.typesAt(mode, level).map(t => t.id)); renderSettings(); });
      $('level-grid').append(b);
    });
    $('type-grid').replaceChildren();
    Q.TYPES[mode].forEach(t => {
      const ok = avail.has(t.id), on = selected.has(t.id);
      const b = document.createElement('button'); b.type = 'button'; b.className = `menu-btn${on ? ' active' : ''}`; b.dataset.type = t.id; b.disabled = !ok;
      b.setAttribute('aria-pressed', String(on)); b.append(document.createTextNode(`${on ? '✓' : '○'} ${t.label}`));
      const s = document.createElement('small'); s.textContent = ok ? t.example + (t.cards && t.cards.includes(level) ? '　🃏可拖曳卡片' : '') : '此難度沒有這個題型'; b.append(s);
      b.addEventListener('click', () => { selected.has(t.id) ? selected.delete(t.id) : selected.add(t.id); renderSettings(); });
      $('type-grid').append(b);
    });
    $('setup-error').hidden = true;
  }
  document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { mode = b.dataset.mode; selected = new Set(Q.typesAt(mode, level).map(t => t.id)); renderSettings(); }));
  document.querySelectorAll('[data-select]').forEach(b => b.addEventListener('click', () => { selected = b.dataset.select === 'all' ? new Set(availableTypes().map(t => t.id)) : new Set(); renderSettings(); }));

  // ───────── 鍵盤 ─────────
  const KEYS = ['7', '8', '9', '(', ')', '4', '5', '6', '+', '-', '1', '2', '3', '/', '.', '0', 'var', 'delete'];
  function buildKeypad(vn) {
    const pad = $('numpad'); pad.replaceChildren();
    KEYS.forEach(k => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.key = k;
      b.className = 'num-btn' + (k === 'var' ? ' var' : /[()+\-/.]/.test(k) ? ' op' : '');
      b.textContent = k === 'var' ? vn : k === 'delete' ? '⌫' : k === '-' ? '−' : k === '/' ? '÷' : k;
      if (k === 'delete') { b.style.gridColumn = 'span 3'; b.setAttribute('aria-label', '刪除一個字'); }
      if (k === 'var') b.setAttribute('aria-label', `字母 ${vn}`);
      b.disabled = k === 'var' && session && session.current.q.kind === 'value';
      pad.append(b);
    });
  }
  function updateKeys() {
    const inactive = !session || session.ended || locked;
    document.querySelectorAll('#numpad button').forEach(b => { b.disabled = inactive || (b.dataset.key === 'var' && session.current.q.kind === 'value'); });
    $('clear-answer').disabled = inactive; $('submit-answer').disabled = inactive;
  }
  function feedback(text, status = '') { $('feedback').textContent = text; $('feedback').dataset.status = status; $('answer').dataset.status = status === 'info' ? '' : status; if (text && $('feedback').scrollIntoView) $('feedback').scrollIntoView({ block: 'nearest' }); }
  function showBuffer() {
    $('answer').value = Q.displayInput(buffer);
    const q = session && session.current.q;
    $('preview').innerHTML = q && q.kind === 'simplify' ? Q.previewHtml(buffer, q.vn) : (q && /\//.test(buffer) ? Q.previewHtml(buffer, '\u0000') : '');
  }
  function key(k) {
    if (!session || session.ended || locked) return;
    const q = session.current.q;
    const ch = k === 'var' ? q.vn : k;
    buffer = Q.editBuffer(buffer, k === 'delete' || k === 'clear' ? k : ch);
    $('answer').dataset.status = ''; showBuffer();
  }

  // ───────── 項卡片：拖曳重排／點兩張交換（符號跟著卡片走） ─────────
  function cardsOf(q) { return q.cards || []; }
  function renderCards() {
    const q = session.current.q, terms = cardsOf(q), tray = $('tray'); tray.replaceChildren();
    const grouped = Q.isGrouped(order, terms);
    let gapPlaced = false;
    order.forEach((idx, pos) => {
      const t = terms[idx], b = document.createElement('div');
      b.className = 'card'; b.dataset.i = idx; b.setAttribute('role', 'listitem'); b.tabIndex = 0;
      const grip = document.createElement('span'); grip.className = 'grip'; grip.setAttribute('aria-hidden', 'true'); grip.textContent = '⋮⋮';
      const lab = document.createElement('span'); lab.className = 'lab'; lab.textContent = Q.cardLabel(t, q.vn); b.append(grip, lab);
      b.setAttribute('aria-label', `第 ${pos + 1} 張：${Q.cardLabel(t, q.vn)}`);
      if (pickedCard === idx) b.classList.add('selected');
      if (grouped) {
        b.classList.add(t.v ? 'xcls' : 'ccls');
        if (pos > 0 && !gapPlaced && !!terms[order[pos - 1]].v !== !!t.v) { b.classList.add('gapbefore'); gapPlaced = true; }
      }
      tray.append(b);
    });
    $('arranged').textContent = Q.arrangedText(order, terms, q.vn);
    const justGrouped = grouped && $('card-status').dataset.ok !== 'true';
    $('card-status').dataset.ok = String(grouped);
    $('card-status').textContent = grouped ? '✓ 同類項已排在一起，接著合併，輸入結果。' : `還沒排好：把${q.vn} 項放在一起、常數項放在一起。`;
    if (justGrouped && $('answer').scrollIntoView) $('answer').scrollIntoView({ block: 'nearest' }); // 手機：排好後把輸入欄捲進畫面
  }
  function syncOrderFromDom() { order = [...$('tray').children].filter(c => c.classList.contains('card') && !c.classList.contains('card-ghost')).map(c => Number(c.dataset.i)); }
  function swapPick(idx) {
    if (locked) return;
    if (pickedCard === null) pickedCard = idx;
    else if (pickedCard === idx) pickedCard = null;
    else { const a = order.indexOf(pickedCard), b = order.indexOf(idx); [order[a], order[b]] = [order[b], order[a]]; pickedCard = null; }
    renderCards();
  }
  function moveCard(idx, delta) {
    const a = order.indexOf(idx), b = a + delta; if (b < 0 || b >= order.length) return;
    [order[a], order[b]] = [order[b], order[a]]; pickedCard = null; renderCards();
    const el = $('tray').querySelector(`[data-i="${idx}"]`); if (el) el.focus();
  }
  function startGhost(e) {
    const g = drag.card.cloneNode(true); g.classList.add('card-ghost'); g.classList.remove('placeholder', 'gapbefore', 'selected'); g.removeAttribute('tabindex'); g.removeAttribute('role');
    g.style.width = drag.card.offsetWidth + 'px'; document.body.append(g); drag.ghost = g; drag.card.classList.add('placeholder'); moveGhost(e);
  }
  function moveGhost(e) { if (drag && drag.ghost) { drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px'; } }
  function endDrag(e, cancelled) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag; drag = null;
    if (d.ghost) d.ghost.remove();
    if (d.moved) { syncOrderFromDom(); pickedCard = null; renderCards(); }
    else if (!cancelled) swapPick(Number(d.card.dataset.i));
  }
  const tray = $('tray');
  tray.addEventListener('pointerdown', e => {
    const card = e.target.closest && e.target.closest('.card');
    if (!card || locked || drag) return;
    drag = { card, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, ghost: null };
    try { card.setPointerCapture(e.pointerId); } catch (_) { /* 沒有也能拖 */ }
  });
  tray.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return; drag.moved = true; startGhost(e); }
    moveGhost(e);
    const el = document.elementFromPoint(e.clientX, e.clientY), over = el && el.closest && el.closest('.card');
    if (over && over !== drag.card && tray.contains(over) && !over.classList.contains('card-ghost')) {
      const cards = [...tray.children], i = cards.indexOf(drag.card), j = cards.indexOf(over);
      if (i < j) over.after(drag.card); else over.before(drag.card);
      syncOrderFromDom();
    }
  });
  tray.addEventListener('pointerup', e => endDrag(e, false));
  tray.addEventListener('pointercancel', e => endDrag(e, true));
  tray.addEventListener('keydown', e => {
    const card = e.target.closest && e.target.closest('.card'); if (!card || locked) return;
    const idx = Number(card.dataset.i);
    if (e.key === 'ArrowLeft') { e.preventDefault(); moveCard(idx, -1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); moveCard(idx, 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); swapPick(idx); const el = tray.querySelector(`[data-i="${idx}"]`); if (el) el.focus(); }
  });

  // ───────── 作答流程 ─────────
  function updateStats() {
    const s = session;
    $('mode-label').textContent = `${Q.MODES.find(m => m.id === s.config.mode).label}・${s.config.level ? Q.LEVELS[s.config.level - 1].label : '綜合'}`;
    $('question-number').textContent = `已完成 ${s.completed} 題｜連對 ${s.streak}`;
    $('live-stats').textContent = `首次答對 ${s.firstCorrect} / ${s.attempted} 題｜最佳連對 ${s.bestStreak} 題｜用過提示 ${s.hintCount} 次`;
  }
  const HINT_LABELS = ['💡 提示 1：提醒觀念', '💡 提示 2：算式架構', '💡 提示 3：完整鳩解（會看到答案）', '已顯示完整鳩解'];
  function renderHints() {
    const c = session.current, q = c.q, box = $('hint-box'); box.replaceChildren();
    const add = (title, bodyHtml) => { const d = document.createElement('div'); d.className = 'hint-card'; d.innerHTML = `<h4>${title}</h4>${bodyHtml}`; box.append(d); };
    if (c.hintLevel >= 1) add('提示 1：提醒觀念', q.hints.h1);
    if (c.hintLevel >= 2) add('提示 2：算式架構', q.hints.h2);
    if (c.hintLevel >= 3) add('提示 3：完整鳩解', q.hints.h3.map(s => `<div class="step"><b>${s.label}</b><div>${s.html}</div></div>`).join(''));
    $('hint-btn').textContent = HINT_LABELS[Math.min(3, c.hintLevel)]; $('hint-btn').disabled = c.hintLevel >= 3 || locked;
    if (box.lastChild && box.lastChild.scrollIntoView) box.lastChild.scrollIntoView({ block: 'nearest' });
  }
  function doHint() {
    if (!session || session.ended || locked) return;
    session.hint(); renderHints(); updateStats();
    if (session.current.hintLevel === 3) feedback('看完完整鳩解後，請自己把答案輸入一次，才算訂正完成。', 'info');
  }
  function loadQuestion() {
    const q = session.current.q;
    buffer = ''; locked = false; $('answer').value = ''; $('preview').innerHTML = ''; feedback(''); $('hint-box').replaceChildren();
    $('type-label').textContent = `${Q.LEVELS[q.level - 1].label}・${q.typeLabel}`;
    const qe = $('question-text'); qe.innerHTML = q.html; qe.classList.toggle('stmt', q.kind === 'value');
    $('key-hint').textContent = q.kind === 'value' ? '輸入整數、小數或分數（分數用 ÷）' : '輸入化簡後的式子（分數用 ÷、括號可用）';
    $('answer').placeholder = q.kind === 'value' ? '輸入答案' : `例如 3${q.vn} − 2`;
    pickedCard = null;
    if (q.cards) { order = q.cards.map((_, i) => i); $('cards-area').hidden = false; renderCards(); const area = $('cards-area'); area.classList.remove('cards-wiggle'); void area.offsetWidth; if (session.completed === 0) area.classList.add('cards-wiggle'); } else { order = []; $('cards-area').hidden = true; }
    buildKeypad(q.vn); updateStats(); updateKeys(); renderHints();
    $('workspace').parentElement.scrollTop = 0;
  }
  function start(config) {
    clearTimeout(transition); lastConfig = Q.validate(config); session = new Q.Session(lastConfig);
    $('welcome').hidden = true; $('results').hidden = true; $('settings').hidden = true;
    $('controls-panel').hidden = false; $('workspace').hidden = false; $('keypad-panel').hidden = false;
    document.body.classList.remove('results-view'); document.body.classList.add('playing'); $('end-session').textContent = '結束練習';
    loadQuestion();
  }
  $('settings').addEventListener('submit', event => {
    event.preventDefault();
    try { start({ mode, level, types: [...selected] }); } catch (error) { $('setup-error').textContent = error.message; $('setup-error').hidden = false; }
  });
  function playSound(correct) {
    if (!soundOn) return;
    if (window.JutorSound) { window.JutorSound.play(correct ? 'correct' : 'wrong'); return; }
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      if (window.JutorAudioGuard) { if (JutorAudioGuard.defer(audio, () => playSound(correct))) return; } else if (audio.state !== 'running') audio.resume(); // 沒醒就先叫醒，醒了才播
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.connect(g); g.connect(audio.destination); o.type = correct ? 'sine' : 'triangle';
      o.frequency.setValueAtTime(correct ? 620 : 240, t); o.frequency.linearRampToValueAtTime(correct ? 820 : 150, t + .18);
      g.gain.setValueAtTime(.001, t); g.gain.exponentialRampToValueAtTime(.13, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .22);
      o.start(t); o.stop(t + .23);
    } catch (_) { /* 音效是選配 */ }
  }
  function submit() {
    if (!session || session.ended || locked) return;
    const res = session.submit(buffer, order);
    if (res.kind === 'ignored') return;
    if (res.kind === 'arrange') { feedback(res.msg, 'info'); $('card-status').scrollIntoView && $('card-status').scrollIntoView({ block: 'nearest' }); return; }
    if (res.kind === 'invalid') { feedback(res.msg, 'error'); return; }
    if (res.kind === 'unsimplified') { feedback(res.msg, 'info'); return; }
    if (res.kind === 'wrong') {
      playSound(false); feedback(res.msg, 'error'); buffer = ''; showBuffer(); updateStats();
      if (res.autoHint && session.current.hintLevel < 2) { session.hint(); renderHints(); }
      return;
    }
    locked = true; updateKeys(); playSound(true); updateStats(); renderHints();
    if (window.JutorLog) JutorLog.practice(res.kind === 'correct', mode === 'simplify' ? '化簡' : '代入');
    feedback(res.kind === 'corrected' ? '訂正完成！下一題用新的數字再試試。' : '答對了！', 'success');
    transition = setTimeout(() => { if (session.ended) showResults(); else { session.next(); loadQuestion(); } }, res.kind === 'corrected' ? 900 : 550);
  }
  function showResults() {
    clearTimeout(transition); locked = true; updateKeys();
    const s = session.summary(), clock = ms => { const t = Math.ceil(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
    document.body.classList.remove('playing'); document.body.classList.add('results-view'); $('workspace').hidden = true; $('keypad-panel').hidden = true; $('controls-panel').hidden = true; $('results').hidden = false;
    $('result-heading').textContent = '練習完成'; $('result-score').textContent = `首次答對 ${s.firstCorrect} 題`; $('result-note').textContent = `最佳連對 ${s.bestStreak} 題。換個難度或題型，題目會用新的數字出現。`;
    $('elapsed').textContent = clock(s.elapsedMs); $('average').textContent = s.averageMs === null ? '—' : `${(s.averageMs / 1000).toFixed(1)} 秒`;
    $('accuracy').textContent = s.accuracy === null ? '—' : `${s.accuracy.toFixed(0)}%（${s.firstCorrect}/${s.attempted}）`; $('completed').textContent = `${s.completed} 題／${s.hintCount} 次`;
    $('review').replaceChildren(); const h = document.createElement('h3'); h.textContent = '錯題回顧'; $('review').append(h);
    const wrong = s.records.filter(r => r.errors || !r.solved || r.hintLevel >= 3);
    if (!wrong.length) { const p = document.createElement('p'); p.textContent = s.attempted ? '本次作答沒有錯題。' : '尚未作答，準備好再開始！'; $('review').append(p); }
    else {
      const ul = document.createElement('ul');
      wrong.slice(-100).forEach(r => { const li = document.createElement('li'); li.innerHTML = `${r.html}${r.html.includes('求') ? '' : ' ＝ '}<strong>${r.answerHtml}</strong>　${r.firstAnswer === null ? '尚未作答' : `第一次填 ${Q.displayInput(r.firstAnswer)}`}；${r.hintLevel >= 3 ? '看過完整鳩解' : r.solved ? `已訂正（答錯 ${r.errors} 次）` : '未完成'}`; ul.append(li); });
      $('review').append(ul);
    }
    $('results').focus();
  }
  $('numpad').addEventListener('click', e => { const b = e.target.closest('[data-key]'); if (b) key(b.dataset.key); });
  $('clear-answer').addEventListener('click', () => key('clear')); $('submit-answer').addEventListener('click', submit); $('hint-btn').addEventListener('click', doHint);
  $('end-session').addEventListener('click', () => { if (!session) return; session.finish(); showResults(); });
  $('back-settings').addEventListener('click', () => {
    clearTimeout(transition); session = null; locked = false; document.body.classList.remove('playing'); $('workspace').hidden = true; $('keypad-panel').hidden = true; $('results').hidden = true;
    $('welcome').hidden = false; $('controls-panel').hidden = false; $('settings').hidden = false; renderSettings(); updateKeys(); $('start').focus();
  });
  $('retry').addEventListener('click', () => start(lastConfig));
  $('change-settings').addEventListener('click', () => {
    clearTimeout(transition); session = null; document.body.classList.remove('results-view'); $('results').hidden = true; $('welcome').hidden = false; $('controls-panel').hidden = false; $('settings').hidden = false; renderSettings(); $('start').focus();
  });
  $('sound').addEventListener('click', () => { soundOn = !soundOn; $('sound').setAttribute('aria-pressed', String(soundOn)); $('sound').textContent = `音效：${soundOn ? '開' : '關'}`; });
  document.addEventListener('keydown', e => {
    if (!session || session.ended || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && e.target.closest && e.target.closest('.card')) return;
    if (e.target && e.target.tagName === 'BUTTON' && ['Enter', ' '].includes(e.key)) return;
    const q = session.current.q;
    if (/^[0-9.()+\-/*]$/.test(e.key)) { e.preventDefault(); key(e.key === '*' ? '*' : e.key); }
    else if (q.kind === 'simplify' && e.key.toLowerCase() === q.vn) { e.preventDefault(); key('var'); }
    else if (e.key === 'Backspace') { e.preventDefault(); key('delete'); }
    else if (e.key === 'Delete' || e.key === 'Escape') { e.preventDefault(); key('clear'); }
    else if (e.key === 'Enter') { e.preventDefault(); submit(); }
  });
  window.addEventListener('pagehide', () => clearTimeout(transition));
  window.addEventListener('pageshow', e => { if (e.persisted && session && session.current.solved) { session.next(); loadQuestion(); } });
  renderSettings(); updateKeys();
  // 進入頁面就直接開始：第一題固定是可拖曳卡片的加減化簡（−5a − 3 + 9a − 7）；想換題型／難度按「⚙」
  const params = new URLSearchParams(location.search);
  if (!params.has('setup')) start({ mode: 'simplify', level: 2, types: ['like'], opening: true });
})();
