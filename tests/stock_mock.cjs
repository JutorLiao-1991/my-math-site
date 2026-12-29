/* 測試用：假裝成證交所和 Firebase，讓 tools/stock_data.cjs 可以離線跑完一輪。
   用法：node -r ./tests/stock_mock.cjs tools/stock_data.cjs --out 資料夾
   環境變數：FAKE_NOW（毫秒）、MOCK_DB（Firebase 初始資料 JSON 檔，跑完會寫回同一個檔） */
'use strict';
const fs = require('fs');
const NOW = +process.env.FAKE_NOW;
if (NOW) Date.now = () => NOW;

const PRICES = {
  '20261208': { '0050': [90, 92, 89, 91], '2330': [2100, 2120, 2090, 2110], '00679B': [30, 30, 30, 30] },
  '20261209': { '0050': [92, 94, 91, 93], '2330': [2120, 2140, 2110, 2130], '00679B': [30, 31, 30, 31] },
  '20261210': { '0050': [94, 96, 93, 95], '2330': [2140, 2160, 2130, 2150], '00679B': [31, 31, 31, 31] },
  '20261211': { '0050': [96, 97, 95, 96.5], '2330': [2160, 2180, 2150, 2170], '00679B': [32, 32, 31, 31.5] },
  /* 20261214（一）當作國定假日：沒有資料 */
  '20261215': { '0050': [97, 98, 96, 97], '2330': [2175, 2190, 2160, 2180], '00679B': [31, 31, 31, 31] }
};
const NAMES = { '0050': '元大台灣50', '2330': '台積電', '00679B': '元大美債20年' };
const IDX = { '20261208': 38000, '20261209': 38100, '20261210': 38500, '20261211': 38600, '20261215': 38700 };
const n = v => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function daily(date) {
  const p = PRICES[date];
  if (!p) return { stat: '很抱歉，沒有符合條件的資料!' };
  return {
    tables: [
      { title: '價格指數', fields: ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數', '漲跌百分比(%)', '特殊處理註記'], data: [['寶島股價指數', '42,000.00', '', '1', '0', ''], ['發行量加權股價指數', n(IDX[date]), '', '1', '0', '']] },
      { title: '每日收盤行情', fields: ['證券代號', '證券名稱', '成交股數', '成交筆數', '成交金額', '開盤價', '最高價', '最低價', '收盤價', '漲跌(+/-)', '漲跌價差', '最後揭示買價', '最後揭示買量', '最後揭示賣價', '最後揭示賣量', '本益比'],
        data: Object.entries(p).map(([c, [o, h, l, k]]) => [c, NAMES[c], '1,234,000', '100', '999', n(o), n(h), n(l), n(k), '<p> </p>', '0.00', '0', '0', '0', '0', '0.00']).concat([['020038', '元大ESG配息N', '0', '0', '0', '--', '--', '--', '--', '', '0', '0', '0', '0', '0', '0']]) }
    ],
    stat: 'OK', date
  };
}
function t86(date) {
  if (!PRICES[date] || (process.env.MOCK_NO_T86 || '').split(',').includes(date)) return { stat: '很抱歉' };
  return { stat: 'OK', date, fields: ['證券代號', '證券名稱', '外陸資買進股數(不含外資自營商)', '外陸資賣出股數(不含外資自營商)', '外陸資買賣超股數(不含外資自營商)', '外資自營商買進股數', '外資自營商賣出股數', '外資自營商買賣超股數', '投信買進股數', '投信賣出股數', '投信買賣超股數', '自營商買賣超股數', '自營商買進股數(自行買賣)', '自營商賣出股數(自行買賣)', '自營商買賣超股數(自行買賣)', '自營商買進股數(避險)', '自營商賣出股數(避險)', '自營商買賣超股數(避險)', '三大法人買賣超股數'],
    data: [['2330', '台積電 ', '0', '0', '1,500,000', '0', '0', '0', '0', '0', '-2,000', '30,000', '0', '0', '0', '0', '0', '0', '1,528,000']] };
}
const DB = process.env.MOCK_DB ? JSON.parse(fs.readFileSync(process.env.MOCK_DB, 'utf8')) : {};
const at = (p, create) => { let o = DB; for (const k of p.split('/').filter(Boolean)) { if (o[k] == null) { if (!create) return undefined; o[k] = {}; } o = o[k]; } return o; };
function setPath(p, v) {
  if (v && v['.sv'] && v['.sv'].increment) v = (+at(p) || 0) + v['.sv'].increment;
  const ks = p.split('/').filter(Boolean), last = ks.pop();
  let o = DB; for (const k of ks) { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
  if (v === null || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)) delete o[last]; else o[last] = JSON.parse(JSON.stringify(v));
}
const reply = (obj, status, hdr) => ({ ok: (status || 200) < 400, status: status || 200, headers: { get: k => (hdr || {})[k.toLowerCase()] || null }, json: async () => obj, text: async () => JSON.stringify(obj) });
const etagOf = v => require('crypto').createHash('md5').update(JSON.stringify(v == null ? null : v)).digest('hex');

const MIS_CALLS = [];
global.fetch = async (url, opt) => {
  url = String(url); opt = opt || {};
  const u = new URL(url);
  if (u.hostname === 'www.twse.com.tw') {
    const date = u.searchParams.get('date');
    if (u.pathname.includes('MI_INDEX')) return reply(daily(date));
    if (u.pathname.includes('T86')) return reply(t86(date));
    if (u.pathname.includes('BWIBBU_d')) return reply({ stat: 'OK', fields: ['證券代號', '證券名稱', '收盤價', '殖利率(%)', '股利年度', '本益比', '股價淨值比', '財報年/季'], data: [['2330', '台積電', '2,150.00', '1.04', 114, '21.58', '7.86', '115/3']] });
  }
  if (u.hostname === 'openapi.twse.com.tw') {
    if (u.pathname.endsWith('t187ap05_L')) return reply([{ '資料年月': '11511', '公司代號': '2330', '公司名稱': '台積電', '產業別': '半導體業', '營業收入-當月營收': '586890319', '營業收入-上月營收': '511857399', '營業收入-去年當月營收': '367473051', '營業收入-上月比較增減(%)': '14.6', '營業收入-去年同月增減(%)': '59.7', '累計營業收入-當月累計營收': '4485617293', '累計營業收入-前期比較增減(%)': '43.2', '備註': '-' }]);
    if (u.pathname.endsWith('t187ap03_L')) return reply([{ '公司代號': '2330', '公司名稱': '台灣積體電路製造股份有限公司', '產業別': '24', '董事長': '魏哲家', '成立日期': '19870221', '上市日期': '19940905', '實收資本額': '259327332420', '已發行普通股數或TDR原股發行股數': '25932733242' }]);
  }
  /* 盤中報價：MOCK_MIS = 'off'（連不上）或 JSON {"YYYYMMDD": {"t00": 指數開盤, "2330": 開盤價, ...}}；查不到當天就回前一天的日期（像休市） */
  if (u.hostname === 'mis.twse.com.tw') {
    MIS_CALLS.push(url);
    if (process.env.MOCK_MIS === 'off') return reply({ error: 'down' }, 503);
    const all = JSON.parse(process.env.MOCK_MIS || '{}'), today = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10).replace(/-/g, '');
    const day = all[today], codes = (u.searchParams.get('ex_ch') || '').split('|').map(x => x.replace(/^tse_/, '').replace(/\.tw$/, ''));
    return reply({ rtcode: '0000', msgArray: codes.map(c => day ? { c, d: today, o: day[c] != null ? String(day[c]) : '-' } : { c, d: '20261211', o: '100.0000' }) });
  }
  if (u.hostname === 'element-uno-default-rtdb.firebaseio.com') {
    if (!u.searchParams.get('auth') && !u.searchParams.get('access_token')) return reply({ error: 'Permission denied' }, 401);
    const p = decodeURIComponent(u.pathname).replace(/^\/stk\/?/, '').replace(/\.json$/, '');
    const m = (opt.method || 'GET').toUpperCase();
    const h = Object.fromEntries(Object.entries((opt && opt.headers) || {}).map(([k, v]) => [k.toLowerCase(), v]));
    if (h['if-match'] && h['if-match'] !== etagOf(at(p))) return reply({ error: 'ETag mismatch' }, 412, { etag: etagOf(at(p)) });
    if (process.env.MOCK_LOCK_RACE && p === 'meta/lock' && m === 'PUT') { setPath(p, { id: 'other', until: Date.now() + 6e5 }); return reply({ error: 'ETag mismatch' }, 412); }
    /* MOCK_GIFT_RACE=uid：結算剛讀完所有帳戶，這個學生就領了登入贈禮 */
    if (m === 'GET' && p === 'u' && process.env.MOCK_GIFT_RACE) {
      const seen = JSON.parse(JSON.stringify(at('u'))), id = process.env.MOCK_GIFT_RACE;
      setPath(`u/${id}/cash`, { '.sv': { increment: 50000 } }); setPath(`u/${id}/gifts/christmas2026Late`, { claimedAt: Date.now(), amount: 50000 });
      return reply(seen);
    }
    if (m === 'GET') return reply(at(p) == null ? null : at(p), 200, h['x-firebase-etag'] ? { etag: etagOf(at(p)) } : {});
    if (m === 'PUT') { setPath(p, JSON.parse(opt.body)); return reply(JSON.parse(opt.body), 200, { etag: etagOf(at(p)) }); }
    if (m === 'DELETE') { setPath(p, null); return reply(null); }
    if (m === 'PATCH') { const body = JSON.parse(opt.body); for (const [k, v] of Object.entries(body)) setPath((p ? p + '/' : '') + k, v); return reply(body); }
  }
  return reply({ error: 'unexpected ' + url }, 404);
};
process.on('exit', () => { if (process.env.MOCK_DB) fs.writeFileSync(process.env.MOCK_DB, JSON.stringify(DB)); if (process.env.MOCK_MIS_LOG) fs.writeFileSync(process.env.MOCK_MIS_LOG, JSON.stringify(MIS_CALLS)); });
