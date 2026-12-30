/* 鳩特棋類：真人錄音台詞（鳩特老師親錄）。
   用 WebAudio 播放：第一次點畫面解鎖音效後就預先載入，之後在動畫中途（非點擊當下）也能出聲；
   還沒載好或裝置不支援時回傳 false，由呼叫端退回裝置內建語音。 */
window.JutorVoice=function(getCtx,map){
  const bufs={},loading={};let cur=null,endT=0;
  function load(){const c=getCtx();if(!c)return;for(const k in map){if(bufs[k]||loading[k])continue;
    loading[k]=fetch(map[k]).then(r=>{if(!r.ok)throw 0;return r.arrayBuffer()}).then(a=>new Promise((res,rej)=>c.decodeAudioData(a,res,rej))).then(b=>{bufs[k]=b}).catch(()=>{loading[k]=null})}}
  const wake=c=>{if(window.JutorAudioGuard)JutorAudioGuard.wake(c);else if(c.state!=='running')Promise.resolve(c.resume()).catch(e=>console.warn('語音喚醒失敗：',e))};
  /* queue：排在上一句後面；否則打斷上一句 */
  function play(k,o){o=o||{};const c=getCtx(),b=bufs[k];if(!c||!b||c.state!=='running'){if(c)wake(c);load();return false} /* 沒醒：這句交給裝置語音，同時叫醒，下一句就播得出來 */
    const now=c.currentTime;let t=now;
    if(o.queue)t=Math.max(now,endT+.08);else{if(cur){try{cur.stop()}catch(e){}}try{window.speechSynthesis&&speechSynthesis.cancel()}catch(e){}}
    const s=c.createBufferSource(),g=c.createGain();g.gain.value=o.vol==null?1:o.vol;s.buffer=b;s.connect(g).connect(c.destination);s.start(t);cur=s;endT=t+b.duration;return true}
  return {load,play,ready:k=>!!bufs[k],busy:()=>{const c=getCtx();return !!c&&c.state==='running'&&c.currentTime<endT} /* 被系統中斷時時間停住，不算還在播，免得遊戲一直等 */}};
