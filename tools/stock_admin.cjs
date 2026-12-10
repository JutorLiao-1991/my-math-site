#!/usr/bin/env node
/* 鳩特模擬股市：老師的管理工具（由 GitHub「Stock admin」手動執行，只有 repo 擁有者能按）
   環境變數：
     STOCK_ACTION  隱藏 / 取消隱藏 / 改名 / 列出全部帳號
     STOCK_NAME    目前的暱稱
     STOCK_NEW     新暱稱（改名才需要）
   - 隱藏：帳號照常交易，只是不出現在排行榜；學生的帳戶頁會提示請找老師換暱稱。
   - 改名：學生之後要用新暱稱登入，流水碼不變。 */
'use strict';
const SC = require('../games/stock_core.js');
const { firebaseAuth, fb } = require('./stock_fb.cjs');

const ACTION = String(process.env.STOCK_ACTION || '').trim();
const NAME = String(process.env.STOCK_NAME || '').trim();
const NEW = String(process.env.STOCK_NEW || '').trim();
const key = n => encodeURIComponent(n);
const fail = m => { console.error('::error::' + m); process.exit(1); };
const tw = ms => new Date(+ms + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

function sortBoard(list) { return list.sort((a, b) => b.r - a.r || a.t0 - b.t0); }

async function findUid(auth, name) {
  if (!name) fail('請填「目前的暱稱」。');
  const uid = await fb('GET', 'names/' + key(name), auth);
  if (!uid) fail(`找不到暱稱「${name}」。可以先用「列出全部帳號」查正確的名字。`);
  return uid;
}

(async () => {
  const auth = await firebaseAuth();
  if (!auth) fail('沒有 Firebase 金鑰（GitHub Secrets 的 FIREBASE_SA）。');

  if (ACTION === '列出全部帳號') {
    const users = (await fb('GET', 'u', auth)) || {};
    const rows = Object.values(users).filter(u => u && u.n).sort((a, b) => (+a.t0 || 0) - (+b.t0 || 0));
    console.log(`共 ${rows.length} 個帳號（依開戶時間）：`);
    for (const u of rows) {
      const s = u.sum || {}, flag = u.hide ? '【已隱藏】' : SC.badWord(u.n) ? '【暱稱有不適合字眼】' : '';
      console.log(`${tw(u.t0)}　${u.n}　總資產 ${s.v != null ? Math.round(s.v).toLocaleString('en-US') : '—'}　成交 ${s.nf || 0} 筆 ${flag}`);
    }
    return;
  }

  const uid = await findUid(auth, NAME);
  const board = (await fb('GET', 'board', auth)) || {};
  const list = Array.isArray(board.list) ? board.list : [];

  if (ACTION === '隱藏') {
    await fb('PATCH', '', auth, { [`u/${uid}/hide`]: true, 'board/list': list.filter(x => x.n !== NAME) });
    console.log(`已隱藏「${NAME}」：不會出現在排行榜，交易照常。`);
  } else if (ACTION === '取消隱藏') {
    const u = (await fb('GET', 'u/' + uid, auth)) || {};
    const rest = list.filter(x => x.n !== NAME);
    if (u.sum) rest.push(Object.assign({ n: u.n, t0: +u.t0 || 0 }, u.sum));
    await fb('PATCH', '', auth, { [`u/${uid}/hide`]: null, 'board/list': sortBoard(rest) });
    console.log(`已恢復「${NAME}」在排行榜上顯示。`);
  } else if (ACTION === '改名') {
    if (!SC.nickOk(NEW)) fail('新暱稱要 1～10 個字，只能用中文、英文、數字或底線。');
    if (SC.badWord(NEW)) fail(`新暱稱含有不適合的字眼「${SC.badWord(NEW)}」。`);
    if (NEW !== NAME && await fb('GET', 'names/' + key(NEW), auth)) fail(`「${NEW}」已經有人用了。`);
    const renamed = list.map(x => x.n === NAME ? Object.assign({}, x, { n: NEW }) : x);
    await fb('PATCH', '', auth, { [`names/${NAME}`]: null, [`old/${NAME}`]: uid, [`names/${NEW}`]: uid, [`u/${uid}/n`]: NEW, [`u/${uid}/rn`]: true, [`u/${uid}/hide`]: null, 'board/list': renamed });
    console.log(`已把「${NAME}」改名為「${NEW}」。學生可以用舊暱稱登入一次，登入後會要求他自己換暱稱；流水碼不變。`);
  } else {
    fail(`不認得的動作「${ACTION}」。`);
  }
})().catch(e => fail(e.message));
