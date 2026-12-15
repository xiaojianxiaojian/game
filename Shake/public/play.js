let state, token=localStorage.reviewerToken, playerName=localStorage.reviewerName;
let active=false, entered=false, lastHit=-Infinity;
let wakeLock, acquiring=false;
async function keepAwake() {
  if(!active || !connected || document.hidden) {
    await wakeLock?.release().catch(()=>{});
    wakeLock=null;
    return;
  }
  if(!navigator.wakeLock || acquiring || (wakeLock && !wakeLock.released)) return;
  acquiring=true;
  try {
    wakeLock=await navigator.wakeLock.request('screen');
    if(!active || !connected || document.hidden) await wakeLock.release();
  } catch {
    if(motionOn) toast('请保持页面亮屏，锁屏后无法计分');
  } finally { acquiring=false; }
}
document.addEventListener('visibilitychange',keepAwake);
window.addEventListener('pagehide',()=>wakeLock?.release().catch(()=>{}));
const motionAvailable=window.isSecureContext && !!window.DeviceMotionEvent;
let motionOn=false, samples=false, previous=null, timeout, pending=false, practice=0;
const tip=motionAvailable?'点击摇一摇按钮，按系统提示允许动作访问。':!window.isSecureContext?
  '想用摇一摇？请先让主持人打开「iPhone 摇一摇」，用 Safari 扫 HTTPS 参赛码。':'未找到动作接口，请用手机系统浏览器或点按参赛。';
show('shakeJoin',motionAvailable);
label('motionIntro',tip);
label('motionNote',tip);
$('name').value=playerName||'';
function updateRunway(score,limits,passed) {
  const track=$('scoreTrack'),runway=$('scoreRunway'),width=track.clientWidth;
  if(!width) return;
  const finalLimit=limits.at(-1)||1;
  const start=Math.max(36,width*.12),end=width*.82,perPoint=(end-start)/finalLimit;
  const walker=start+score*perPoint,reserve=width-end;
  const runwayWidth=Math.max(width*.44,walker+reserve);
  runway.style.width=runwayWidth+'px';
  runway.style.setProperty('--walker-x',walker+'px');
  runway.style.setProperty('--filled-width',walker+'px');
  runway.querySelectorAll('.checkpoint-mark').forEach((mark,index)=>{
    mark.style.left=(start+limits[index]*perPoint)+'px';
    mark.classList.toggle('is-next',index===passed);
    mark.classList.toggle('is-passed',index<passed);
  });
  track.scrollLeft=Math.max(0,walker-end);
  track.setAttribute('aria-valuenow',score);
  track.setAttribute('aria-valuemax',Math.max(finalLimit,score+Math.ceil(finalLimit*.1)));
  track.setAttribute('aria-valuetext',score+' 次累计进度'+(limits[passed]?'，本关目标 '+limits[passed]+' 次':'，三关目标已完成'));
}
function disableJoin(value) {
  $('enter').disabled=$('shakeJoin').disabled=value;
}
$('join').onsubmit=e=>{
  e.preventDefault();
  if(!connected || !$('name').value.trim()) return label('message','请先填写昵称并连接游戏');
  // Safari checks user activation synchronously. Request before waiting for a server reply.
  if(e.submitter===$('shakeJoin')) enableMotion();
  if(send('join',{name:$('name').value})) disableJoin(true);
};
$('leave').onclick=()=>send('leave');
function render(s) {
  if(s.type==='room'){
    const open=s.phase==='lobby';
    disableJoin(!open);
    label('message',open?s.count+' 人已加入 · 次数最高者获胜':'本局已开始，等待下一局开放');
    return;
  }
  if(s.type==='left'||s.type==='error'){
    localStorage.removeItem('reviewerToken');
    token=null;
    entered=active=false;
    state=null;
    disableMotion(tip);
    show('pad',false);show('welcome',true);
    label('message',s.message||'换个昵称再加入');
    disableJoin(false);
    return;
  }
  if(s.type==='joined'){
    localStorage.reviewerToken=token=s.token;
    localStorage.reviewerName=playerName=s.name;
    label('myName',s.name);
    entered=true;
    show('welcome',false);show('pad',true);
    return;
  }
  if(!s.me) return;
  const lobby=s.phase==='lobby',end=s.phase==='end',ready=s.phase==='ready';
  const t=Math.ceil(s.remaining/1000);
  const {out,score,rank}=s.me;
  const limit=s.settings.limits[s.passed]||0;
  const playing=s.phase==='play'&&!out;
  if(active!==playing) {
    active=playing;
    keepAwake();
  }
  const finished=!!out||end;
  if(finished && (motionOn||pending)) disableMotion(tip);
  show('standby',lobby||finished);
  show('leave',lobby);
  show('myCuts',lobby);
  show('round',!lobby);
  show('playing',!lobby&&!finished);
  show('motion',!finished && motionAvailable);
  show('motionNote',lobby||(!finished&&motionAvailable));
  label('round',end?'本局结束':out?'观战 '+clockText(t):s.passed===3?'冲刺阶段':'第 '+(s.passed+1)+' 关');
  if(lobby) {
    label('status','等待主持人开始');
    label('rules',s.count+' 人参赛 · '+clockText(s.settings.seconds)+' 竞速 · 累计达标');
    $('myCuts').replaceChildren(...raceRules(s.settings).map(text=>{
      const item=document.createElement('div'); item.textContent=text; return item;
    }));
  } else if(out){
    label('status','第 '+out+' 关被淘汰');
    label('rules','累计 '+score+' 次，最低要求 '+s.settings.limits[out-1]+' 次。'+(end?'等待下一局。':'场上还剩 '+s.alive+' 人。'));
  } else if(end){
    label('status',rank===1?'你是科研达人！':'成功完赛！');
    label('rules','累计 '+score+' 次 · 第 '+rank+' 名 · 共 '+s.count+' 人参赛');
  } else {
    const gap=limit?Math.max(0,limit-score):0;
    label('score',score);
    label('rank',score?'#'+rank:'–');
    label('timer',ready?'准备':clockText(t));
    label('scoreTarget',limit?'/ '+limit+' 次':'全关达标');
    label('scoreCaption',limit?'本关目标':'三关已通');
    label('scoreGap',limit?(gap?'还差 '+gap+' 次':'已达标 · 继续冲榜'):'最终目标达成 · 冲刺争第一');
    updateRunway(score,s.settings.limits,s.passed);
    $('scorePanel').classList.toggle('is-ready',ready);
    label('question',s.question);
    label('cutHint',ready?'首关目标 '+s.settings.limits[0]+' 次':s.passed===3?'最后冲刺，争夺第一！':
      Math.ceil(s.until/1000)+' 秒后检查 · '+(gap>0?'还差 '+gap+' 次':'已达标，继续冲榜！'));
    label('tap',ready?t:'疯狂改稿');
    label('help',ready?'听倒计时，准备开工！':motionOn&&samples?'正在摇一摇 · 轻触按钮切换为点按':'快速连点按钮，每次 +1');
    $('tap').disabled=!active;
    if(active && state?.phase!=='play') {
      navigator.vibrate?.(90);
      if(samples) label('motionNote','动作感应已开启，请握稳手机。');
    }
  }
  state=s;
}
function hit() {
  const now=performance.now();
  if(!active||!entered||!connected||now-lastHit<80) return;
  lastHit=now;
  send('hit');
  $('tap').animate([{transform:'translateY(5px) scale(.97)',filter:'brightness(1.35)'},{transform:'none'}],{duration:95});
  if(!motionOn) navigator.vibrate?.(12);
}
function tap(){
  if(motionOn||pending) disableMotion('已切换为点按模式');
  hit();
}
$('tap').onpointerdown=e=>{e.preventDefault();tap();};
$('tap').oncontextmenu=e=>e.preventDefault();
$('tap').onclick=e=>{if(!e.detail) tap();};

function motion(e) {
  const a=[e.accelerationIncludingGravity,e.acceleration].find(v=>v&&[v.x,v.y,v.z].every(Number.isFinite));
  if(!a) return;
  if(!samples) label('motionNote','感应已开启，握稳手机试摇一下。');
  samples=true;
  const now=performance.now();
  if(previous && now-previous.t<40) return;
  if(previous && now-previous.t<250 && Math.hypot(a.x-previous.x,a.y-previous.y,a.z-previous.z)>9){
    if(state?.phase==='lobby') label('motionNote','已识别试摇 '+(++practice)+' 次 · 练习不计分');
    else hit();
  }
  previous={x:a.x,y:a.y,z:a.z,t:now};
}
function disableMotion(reason) {
  clearTimeout(timeout);
  window.removeEventListener('devicemotion',motion);
  motionOn=samples=pending=false;
  label('motionLabel','开启摇一摇');
  label('motionNote',reason);
}
async function enableMotion() {
  if(pending||motionOn||!motionAvailable) return;
  pending=true;
  label('motionNote','请在系统弹窗中允许动作访问');
  try{
    if(typeof DeviceMotionEvent.requestPermission==='function' &&
      await DeviceMotionEvent.requestPermission()!=='granted') throw Error();
    if(!pending) return;
    pending=false;
    previous=null;
    practice=0;
    motionOn=true;
    window.addEventListener('devicemotion',motion);
    label('motionLabel','关闭摇一摇');
    label('motionNote','正在检测动作传感器…');
    timeout=setTimeout(()=>{
      if(!samples) disableMotion('未收到动作数据，请用 Safari 重新授权，或直接点按。');
    },3500);
  }catch{
    disableMotion('动作权限未获准。可用点按，或检查 Safari 网站权限后重试。');
  }
}
$('motion').onclick=()=>{
  if(motionOn||pending) disableMotion('已切换为点按模式');
  else enableMotion();
};
connect('player',render,()=>{
  active=false;
  socket.addEventListener('close',()=>{active=false;keepAwake();});
  if(token) send('join',{token,name:playerName});
});
