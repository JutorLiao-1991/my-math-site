/* 鳩特遊戲共用：emoji 互動（單檔自帶樣式，任何遊戲頁引入這一支就能用）。
   用法：
     const emo = JutorEmoji.create({
       onSend(emoji, playerId) {},   // 本機玩家送出時呼叫；連線版在這裡寫進房間
       muted: () => false,           // 跟隨遊戲的音效開關
       audio: () => audioContext,    // 選填：共用遊戲的 AudioContext；沒給就自己開一個
       tr                            // 選填：翻譯讀屏文字的函式（十字戲的日本語介面用）；切換語言後呼叫 emo.relabel()
     });
     emo.setPlayers([{ id, name, anchor, tip, canSend }]);   // 可重複呼叫，只更新有變的部分
       id：玩家編號；name：念給讀屏聽的名字；anchor：名牌元素，按鈕會加在它裡面最後；
       tip：選填，泡泡尾巴指向的元素（預設 anchor）；canSend：是否為這台裝置可操作的真人（才有按鈕）
     emo.showReaction(playerId, emoji);   // 外部觸發（例如收到房間同步）；只顯示、不會再呼叫 onSend
     emo.send(playerId, emoji);           // 等同玩家從選單選了一個
     emo.close(); emo.clear(); emo.destroy();   // 關選單／清掉泡泡與冷卻／整個移除
   showReaction 與 send 回傳是否有顯示；不在清單內的內容、不認識的玩家一律忽略。
   冷卻（預設 2 秒）以玩家為單位：冷卻中再送只換掉目前泡泡的圖，不重播動畫與音效、不延長時間。
   冷卻中換圖仍會呼叫 onSend，連線版請用「覆寫同一欄位」的方式同步，不要一直新增。 */
(function (root) {
  'use strict';
  const LIST = [['👍', '讚'], ['😂', '大笑'], ['😢', '難過'], ['🤔', '思考'], ['😴', '想睡'], ['🔥', '火熱'], ['❤️', '愛心'], ['🙏', '拜託'], ['🦔', '刺蝟'], ['❓', '疑問'], ['❗️', '驚嘆'], ['😡', '生氣'], ['😊', '微笑'], ['🤷', '攤手']];
  const bare = s => String(s).replace(/\uFE0F/g, '');
  /* 只接受清單內的表情；回傳標準寫法，否則 null */
  const normalize = e => { const hit = LIST.find(x => bare(x[0]) === bare(e)); return hit ? hit[0] : null; };
  /* 每位玩家各自冷卻：回傳 'new' 新泡泡、'swap' 冷卻中只換圖 */
  function limiter(cooldown) { const last = new Map(); return { hit(id, now) { const t = last.get(id); if (t !== undefined && now - t < cooldown) return 'swap'; last.set(id, now); return 'new'; }, clear() { last.clear(); } }; }
  const CSS = `
.je-btn{display:grid!important;place-items:center;flex:none;width:44px;height:44px;min-width:44px;min-height:44px!important;padding:0!important;border-radius:50%!important;font-size:22px!important;line-height:1!important;cursor:pointer;touch-action:manipulation}
.je-btn[aria-expanded=true]{outline:2px solid #f3d18a;outline-offset:1px}
.je-menu{position:fixed;z-index:28;display:grid;grid-template-columns:repeat(7,46px);gap:4px;padding:8px;border-radius:16px;background:#2a1d13;border:1px solid #8c6c44;box-shadow:0 12px 34px #000c;animation:jeMenu .16s ease-out}
.je-menu[hidden]{display:none}
.je-menu button{width:46px;height:46px;min-height:0;padding:0;border:0;border-radius:12px;background:#ffffff12;box-shadow:none;font-size:27px;line-height:1;cursor:pointer;touch-action:manipulation}
.je-menu button:hover,.je-menu button:focus-visible{background:#ffffff33;outline:2px solid #f3d18a;outline-offset:0}
.je-layer{position:fixed;inset:0;z-index:35;pointer-events:none;overflow:hidden}
.je-bubble{position:absolute;left:0;top:0;width:60px;height:60px;pointer-events:none}
.je-bubble>span{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:#fffdf4;border:2px solid #b88f51;box-shadow:0 5px 14px #0008;font-size:34px;line-height:1;transform-origin:var(--tx,50%) 118%;animation:jePop .45s cubic-bezier(.2,1.7,.4,1) both}
.je-bubble>span:after{content:"";position:absolute;left:var(--tx,50%);bottom:-8px;width:14px;height:14px;margin-left:-7px;background:#fffdf4;border:solid #b88f51;border-width:0 2px 2px 0;transform:rotate(45deg);clip-path:polygon(100% 0,100% 100%,0 100%)}
.je-bubble.below>span{transform-origin:var(--tx,50%) -18%}
.je-bubble.below>span:after{bottom:auto;top:-8px;border-width:2px 0 0 2px;clip-path:polygon(0 0,100% 0,0 100%)}
.je-bubble.bye{opacity:0;transition:opacity .3s}
@keyframes jePop{0%{transform:scale(0)}55%{transform:scale(1.25)}78%{transform:scale(.92)}100%{transform:scale(1)}}
@keyframes jeMenu{from{opacity:0;transform:scale(.9)}}
@media(prefers-reduced-motion:reduce){.je-menu,.je-bubble>span{animation:none}.je-bubble.bye{transition:none}}
/* 14 個排成 7×2；窄手機把間距縮一點，再窄就改成一排 5 個，按鈕都不小於 44px */
@media(max-width:379px){.je-menu{grid-template-columns:repeat(7,44px);gap:3px;padding:6px}.je-menu button{width:44px;height:44px}}
@media(max-width:351px){.je-menu{grid-template-columns:repeat(5,46px);gap:4px;padding:8px}.je-menu button{width:46px;height:46px}}`;

  function create(cfg = {}) {
    const tr = cfg.tr || (s => s);
    const doc = root.document, FADE = 300, duration = cfg.duration || 2500, gate = limiter(cfg.cooldown ?? 2000), players = new Map(), bubbles = new Map();
    if (!doc.getElementById('je-css')) { const st = doc.createElement('style'); st.id = 'je-css'; st.textContent = CSS; doc.head.appendChild(st); }
    const layer = doc.createElement('div'); layer.className = 'je-layer'; layer.setAttribute('aria-live', 'polite');
    const menu = doc.createElement('div'); menu.className = 'je-menu'; menu.hidden = true; menu.setAttribute('role', 'group');
    for (const [e, name] of LIST) { const b = doc.createElement('button'); b.type = 'button'; b.textContent = e; b.dataset.emoji = e; b.setAttribute('aria-label', tr(name)); menu.appendChild(b); }
    doc.body.append(menu, layer);
    let openId = null, raf = 0, own = null;

    function pop() {
      if (cfg.muted && cfg.muted()) return;
      try {
        const AC = root.AudioContext || root.webkitAudioContext, c = (cfg.audio && cfg.audio()) || own || (own = new AC()), G = root.JutorAudioGuard;
        if (G) { if (G.defer(c, pop)) return; } else if (c.state !== 'running') c.resume(); // 醒了才播
        const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + .005; o.frequency.setValueAtTime(380, t); o.frequency.exponentialRampToValueAtTime(920, t + .07);
        g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.16, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + .13); o.connect(g).connect(c.destination); o.start(t); o.stop(t + .15);
      } catch (e) { /* 沒有聲音也照常顯示 */ }
    }
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    /* 泡泡每格畫面跟著名牌走：捲動、轉向、版面改變都不會跑掉 */
    function follow() {
      raf = 0; if (!bubbles.size) return; const W = doc.documentElement.clientWidth;
      for (const [id, b] of bubbles) {
        const p = players.get(id), r = (p.tip || p.anchor).getBoundingClientRect(), x = r.left + r.width / 2, left = clamp(x - 30, 6, W - 66), below = r.top < 74;
        b.el.classList.toggle('below', below); b.el.style.transform = `translate(${left}px,${below ? r.bottom + 10 : r.top - 70}px)`; b.el.style.setProperty('--tx', clamp(x - left, 16, 44) + 'px');
      }
      raf = root.requestAnimationFrame(follow);
    }
    function drop(id) { const b = bubbles.get(id); if (!b) return; clearTimeout(b.t1); clearTimeout(b.t2); b.el.remove(); bubbles.delete(id); }
    function showReaction(id, emoji) {
      const e = normalize(emoji), p = players.get(id); if (!e || !p) return false;
      const mode = gate.hit(id, root.performance.now()), cur = bubbles.get(id);
      if (mode === 'swap') { if (!cur) return false; cur.face.textContent = e; return true; }
      drop(id);
      const el = doc.createElement('div'), face = doc.createElement('span'); el.className = 'je-bubble'; el.dataset.player = id; face.textContent = e; el.setAttribute('aria-label', p.name || ''); el.appendChild(face); layer.appendChild(el);
      bubbles.set(id, { el, face, t1: setTimeout(() => el.classList.add('bye'), duration - FADE), t2: setTimeout(() => drop(id), duration) });
      if (!raf) follow(); pop(); return true;
    }
    function send(id, emoji) { const p = players.get(id), e = normalize(emoji); if (!p || !p.canSend || !showReaction(id, e)) return false; if (cfg.onSend) cfg.onSend(e, id); return true; }

    function close(focus) { if (openId === null) return; const p = players.get(openId); openId = null; menu.hidden = true; if (p && p.btn) { p.btn.setAttribute('aria-expanded', 'false'); if (focus) p.btn.focus(); } }
    function open(id) {
      close(); const p = players.get(id); openId = id; menu.hidden = false; menu.setAttribute('aria-label', (p.name || '') + tr('的表情')); p.btn.setAttribute('aria-expanded', 'true');
      const r = p.btn.getBoundingClientRect(), W = doc.documentElement.clientWidth, H = root.innerHeight, w = menu.offsetWidth, h = menu.offsetHeight;
      menu.style.left = clamp(r.right - w, 6, Math.max(6, W - w - 6)) + 'px'; menu.style.top = clamp(r.top - h - 8 >= 6 ? r.top - h - 8 : r.bottom + 8, 6, Math.max(6, H - h - 6)) + 'px'; menu.firstChild.focus({ preventScroll: true });
    }
    menu.addEventListener('click', ev => { const b = ev.target.closest('[data-emoji]'); if (!b || openId === null) return; const id = openId; close(true); send(id, b.dataset.emoji); });
    /* 選單開著時點別處只關選單，這一下不會誤觸棋盤 */
    let swallow = -1e9; // iPhone 點在非按鈕處不一定有 click，所以在按下時就關，再吞掉同一下的 click
    const outside = ev => {
      const stop = () => { ev.preventDefault(); ev.stopPropagation(); };
      if (ev.type === 'click' && root.performance.now() - swallow < 700) { swallow = -1e9; return stop(); }
      if (openId === null || menu.contains(ev.target) || (ev.target.closest && ev.target.closest('.je-btn'))) return;
      close(); if (ev.type === 'pointerdown') swallow = root.performance.now(); stop();
    };
    const esc = ev => { if (ev.key === 'Escape' && openId !== null) { close(true); ev.stopPropagation(); } }, shut = () => close();
    for (const k of ['pointerdown', 'click']) doc.addEventListener(k, outside, true); doc.addEventListener('keydown', esc, true); root.addEventListener('resize', shut); root.addEventListener('scroll', shut, true);

    function remove(id) { if (openId === id) close(); drop(id); const p = players.get(id); if (p && p.btn) p.btn.remove(); players.delete(id); }
    function setPlayers(list) {
      for (const id of [...players.keys()]) if (!list.some(p => p.id === id)) remove(id);
      for (const n of list) {
        let p = players.get(n.id); if (p && (p.anchor !== n.anchor || !!p.canSend !== !!n.canSend)) { remove(n.id); p = null; }
        if (!p) { p = { btn: null }; players.set(n.id, p); }
        Object.assign(p, { name: n.name, anchor: n.anchor, tip: n.tip, canSend: !!n.canSend });
        if (p.canSend && !p.btn) {
          const b = p.btn = doc.createElement('button'); b.type = 'button'; b.className = 'je-btn'; b.textContent = '😊'; b.dataset.player = n.id; b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
          b.addEventListener('click', () => openId === n.id ? close() : open(n.id)); p.anchor.appendChild(b);
        }
        if (p.btn) p.btn.setAttribute('aria-label', (n.name || '') + tr('送表情'));
      }
    }
    const relabel = () => LIST.forEach(([, name], i) => menu.children[i].setAttribute('aria-label', tr(name)));
    function clear() { close(); for (const id of [...bubbles.keys()]) drop(id); gate.clear(); }
    function destroy() { clear(); setPlayers([]); if (raf) root.cancelAnimationFrame(raf); layer.remove(); menu.remove(); for (const k of ['pointerdown', 'click']) doc.removeEventListener(k, outside, true); doc.removeEventListener('keydown', esc, true); root.removeEventListener('resize', shut); root.removeEventListener('scroll', shut, true); }
    return { setPlayers, showReaction, send, relabel, close: () => close(), clear, destroy };
  }
  const api = { EMOJIS: LIST.map(x => x[0]), normalize, limiter, create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.JutorEmoji = api;
})(typeof self !== 'undefined' ? self : this);
