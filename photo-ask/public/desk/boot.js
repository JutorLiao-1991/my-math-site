// 在第一次繪製之前執行（<head> 內的一般 script，不是 module）：決定這次進站要看到什麼，並讓拍照鈕在 app.js 載入前就能用。
(function () {
  "use strict";
  var root = document.documentElement, KEY = { day: "jutor_desk_last_door_date", mounted: "jutor_desk_mounted", home: "jutor_desk_home" };
  function get(area, k) { try { return window[area].getItem(k); } catch (e) { return null; } }
  function set(area, k, v) { try { window[area].setItem(k, v); } catch (e) { /* 私密瀏覽 */ } }
  function reduced() { return matchMedia("(prefers-reduced-motion: reduce)").matches; }
  function today(now) { return new Date((now || Date.now()) + 8 * 3600e3).toISOString().slice(0, 10); } // 台灣日期

  // 深連結與同分頁換頁 0 秒；減少動態只淡入；每天第一次完整開門；當日回訪暖燈快入
  function choose(o) {
    if (o.deep || o.mounted) return "none";
    if (o.reduced) return o.last === o.today ? "none" : "fade";
    return o.last === o.today ? "warm" : "door";
  }
  // 起播當下就記下日期，看到一半離開，下次也不用重看
  function begin(deep) {
    var kind = choose({ deep: deep, mounted: get("sessionStorage", KEY.mounted) === "1", reduced: reduced(), last: get("localStorage", KEY.day), today: today() });
    if (!deep) set("localStorage", KEY.day, today());
    set("sessionStorage", KEY.mounted, "1");
    return kind;
  }

  var hash = location.hash, home = hash === "" || hash === "#" || hash === "#/", api = { t0: performance.now(), choose: choose, begin: begin, today: today, reduced: reduced, kind: null, get: get, set: set };
  // 用過書桌的人（已看過說明、認得身分）一開頁就先畫靜態門或書桌，不等 app.js，也不會白屏
  if (home && get("localStorage", KEY.home) === "1") {
    api.kind = begin(false);
    root.setAttribute("data-layer", "desk"); root.setAttribute("data-enter", api.kind);
  }
  window.deskBoot = api;
  // 拍照與相簿按鈕：不依賴 app.js。app.js 晚到的話，會自己去檢查已經選好的照片
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-pick]");
    if (b && !b.disabled) document.getElementById(b.getAttribute("data-pick")).click();
  });
})();
