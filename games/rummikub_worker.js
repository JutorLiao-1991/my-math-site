/* 鳩特拉密：困難 AI 的 Web Worker。主執行緒送 {id, view, opts}，這裡算完回 {id, mv, stats}。 */
importScripts('rummikub_core.js', 'rummikub_hard.js');
self.onmessage = (e) => {
  const { id, view, opts } = e.data;
  let stats = null, mv;
  try { mv = self.RummikubHard.aiChooseMoveHard(view, { ...opts, onStats: (s) => { stats = s; } }); }
  catch (err) { mv = null; stats = { error: String(err) }; }
  self.postMessage({ id, mv, stats });
};
