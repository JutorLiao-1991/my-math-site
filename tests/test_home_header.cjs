'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'home_menu.js'), 'utf8');
const updatedText = new Function(source.slice(0, source.indexOf('(function ()')) + 'return jutorUpdatedText;')();
const now = new Date(2026, 11, 25, 0, 5); // 當地時間剛過午夜

test('近 60 天內的日期照常顯示', () => {
  assert.equal(updatedText('2026-12-25', now), '最近更新：2026 年 12 月 25 日');
  assert.equal(updatedText('2026-12-05', now), '最近更新：2026 年 12 月 5 日');
  assert.notEqual(updatedText('2026-10-26', now), ''); // 剛好 60 天
});

test('太舊、未來、空白或格式不對就不顯示', () => {
  for (const value of ['2026-10-25', '2026-12-26', '', undefined, '2026年12月12日', '2026-02-30', '2026-13-01'])
    assert.equal(updatedText(value, now), '', String(value));
});
