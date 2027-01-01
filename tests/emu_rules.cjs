/* 端對端測試共用：把 firebase/ 底下幾份規則合成一份，載入本機 Firebase 模擬器（不會碰到正式資料庫）。 */
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const read = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, '../firebase', n + '.database.rules.json'), 'utf8')).rules;
module.exports = async function load(names, ns = 'element-uno-default-rtdb', host = '127.0.0.1:9000') {
  const r = await fetch(`http://${host}/.settings/rules.json?ns=${ns}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ rules: Object.assign({}, ...names.map(read)) }) });
  assert.equal(r.status, 200, '載入規則');
};
