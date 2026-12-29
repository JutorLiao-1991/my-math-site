/* 鳩特立直麻將：成年、大師電腦的 Web Worker。主執行緒送 {id, v, level}（v 是 viewOf 的單一座位視角），這裡算完回 {id, a}。 */
importScripts('riichi_majiang.js', 'riichi_core.js', 'riichi_pro.js', 'riichi_ai.js');
self.onmessage = (e) => {
  const { id, v, level } = e.data; let a = null;
  try { a = self.RiichiAI.decide(v, level); } catch (err) { console.warn('電腦出錯', err); }
  self.postMessage({ id, a });
};
