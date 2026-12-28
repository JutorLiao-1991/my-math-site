// 模型輸出用「===題目===」這種標記分段，邊收邊切，讓前端可以先顯示辨識與破題點。
export const SECTIONS = { 題目: "recognized", 破題: "hint", 解答: "solution", 答案: "answer", 資料: "meta" };
const MARK = /===\s*(題目|破題|解答|答案|資料)\s*===/;
const PARTIAL = /={1,3}\s*[^=\s]{0,2}\s*={0,2}$/; // 尾巴可能是還沒收完的標記，先扣著

export class SectionParser {
  // start：還沒遇到標記前的文字算哪一段。追問只有回答加資料，直接從 reply 開始
  constructor(emit, start = "") {
    this.emit = emit; // (section, text) => void
    this.buf = "";
    this.current = start;
    this.out = { recognized: "", hint: "", solution: "", answer: "", reply: "", meta: "" };
    this.preamble = "";
  }
  push(text) {
    this.buf += text;
    for (let m; (m = MARK.exec(this.buf)); ) {
      this.#flush(this.buf.slice(0, m.index));
      this.buf = this.buf.slice(m.index + m[0].length);
      this.current = SECTIONS[m[1]];
    }
    const p = PARTIAL.exec(this.buf);
    const cut = p ? p.index : this.buf.length;
    this.#flush(this.buf.slice(0, cut));
    this.buf = this.buf.slice(cut);
  }
  #flush(text) {
    if (!text) return;
    if (!this.current) { this.preamble += text; return; }
    if (!this.out[this.current]) text = text.trimStart(); // 標記後面的換行不要
    if (!text) return;
    this.out[this.current] += text;
    if (this.current !== "meta") this.emit(this.current, text);
  }
  end() {
    this.#flush(this.buf);
    this.buf = "";
    const o = {};
    for (const k in this.out) o[k] = this.out[k].trim();
    // 模型完全沒照格式：整段當解答，不丟掉內容
    if (!o.solution && !o.recognized && !o.reply && this.preamble.trim()) {
      o.solution = this.preamble.trim();
      this.emit("solution", o.solution);
    }
    o.meta = parseMeta(o.meta);
    return o;
  }
}

function parseMeta(text) {
  const m = /\{[\s\S]*\}/.exec(text);
  try { return m ? JSON.parse(m[0]) : {}; } catch { return {}; }
}
