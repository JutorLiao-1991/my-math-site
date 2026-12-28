// 牌價集中在這裡（美元／每百萬 token，付費層 Standard）。
// 來源：https://ai.google.dev/gemini-api/docs/pricing ，2026-12-27 查。
// 2026-12-31 以前其實有優惠價（0.75／3.75），這裡一律用 2027-01-01 起的正式牌價估，寧可高估。
// 日後漲價時加一筆新的 from，不要改舊的：歷史成本是用呼叫當下的牌價算好存起來的。
export const PRICES = {
  "gemini-3.6-flash": [{ from: "2026-01-01", input: 1.50, output: 7.50 }],
};

export const DEFAULT_USD_TWD = 32; // 只影響後台顯示，可在後台調整

export function priceOf(model, at = Date.now(), prices = PRICES) {
  const day = new Date(at).toISOString().slice(0, 10);
  return (prices[model] || []).filter((p) => p.from <= day).at(-1) || null;
}

// Gemini 的 usageMetadata：candidatesTokenCount 不含思考，思考另計但同樣收輸出價。
// 快取命中的 token 也用原價算，估出來只會偏高、不會偏低。
export function readUsage(meta = {}) {
  return {
    input: (meta.promptTokenCount || 0) + (meta.toolUsePromptTokenCount || 0),
    output: meta.candidatesTokenCount || 0,
    think: meta.thoughtsTokenCount || 0,
  };
}

export function costUsd(model, usage, at = Date.now()) {
  const p = priceOf(model, at);
  if (!p) {
    console.error(`沒有 ${model} 的牌價，成本會算成 0；請補 src/pricing.js`);
    return 0;
  }
  return (usage.input * p.input + (usage.output + usage.think) * p.output) / 1e6;
}
