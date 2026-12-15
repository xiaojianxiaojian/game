let state, addresses, audio, previousTotal = 0;
let musicBus, musicElement, musicTheme=null, musicSound=null, musicConnected=false, musicStopTimer=null;
let sound = localStorage.muted !== 'yes';
function ensureMusic() {
  if(!audio) return false;
  if(!musicElement){
    musicElement=new Audio('/racing-music.mp3');
    musicElement.loop=true;
    musicElement.preload='auto';
    musicElement.preservesPitch=true;
  }
  musicBus??=audio.createGain();
  if(!musicConnected){
    musicBus.gain.value=0;
    audio.createMediaElementSource(musicElement).connect(musicBus).connect(audio.destination);
    musicConnected=true;
  }
  return true;
}
function syncMusic() {
  if(!ensureMusic()) return;
  const theme=!state||state.phase==='lobby'||state.phase==='ready'?'lobby':state.phase==='end'?'off':state.passed>=3?'sprint':'level'+(state.passed+1);
  const speed={lobby:1,level1:1.1,level2:1.2,level3:1.3,sprint:1.4,off:1}[theme];
  const changed=theme!==musicTheme, soundChanged=sound!==musicSound;
  if(changed){
    if(theme==='lobby'&&musicTheme==='off') musicElement.currentTime=0;
    musicTheme=theme;
    musicElement.playbackRate=speed;
  }
  if(changed||soundChanged){
    musicBus.gain.cancelScheduledValues(audio.currentTime);
    musicBus.gain.setTargetAtTime(sound&&theme!=='off'?0.42:0,audio.currentTime,theme==='off'?0.12:0.32);
    musicSound=sound;
  }
  if(theme==='off'){
    if(!musicStopTimer) musicStopTimer=setTimeout(()=>{musicElement.pause();musicStopTimer=null;},700);
    return;
  }
  clearTimeout(musicStopTimer);musicStopTimer=null;
  musicElement.playbackRate=speed;
  if(sound) musicElement.play().catch(()=>{});
}
function soundIcon() {
  $('sound').innerHTML = icon(sound ? 'sound' : 'mute');
  $('sound').setAttribute('aria-pressed', sound);
}
function beep(freq, duration=.08, offset=0) {
  if (!sound || !audio) return;
  const wave = audio.createOscillator(), gain = audio.createGain();
  const t = audio.currentTime + offset;
  wave.type = 'square';
  wave.frequency.value = freq;
  gain.gain.setValueAtTime(.045,t);
  gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
  wave.connect(gain).connect(audio.destination);
  wave.start(t);
  wave.stop(t+duration);
}
soundIcon();
document.addEventListener('pointerdown',() => {
  if (window.AudioContext) {
    audio ??= new AudioContext();
    ensureMusic();
    if(sound&&state?.phase!=='end') musicElement.play().catch(()=>{});
    audio.resume().then(syncMusic).catch(()=>{});
  }
});
$('sound').onclick = () => {
  sound = !sound;
  localStorage.muted = sound ? 'no' : 'yes';
  soundIcon();
  syncMusic();
  beep(740);
};
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {toast('请按 F11 切换全屏');}
};
function displayQR(index) {
  const {url,name} = addresses[index];
  $('qr').src = $('big').src = '/qr/' + index;
  $('address').href = url;
  label('address',url.replace(/\/$/,''));
  label('bigurl',url);
  label('hint',name==='仅本机' ? '请连接局域网后重启服务' : '手机与电脑连接同一局域网');
}
function openPanel(id,title) {
  for (const name of ['config','qrlarge','list','stop','apple']) show(name,id===name);
  label('dialogtitle',title);
  $('dialog').showModal();
}
$('settings').onclick = () => {
  if (!state || state.phase !== 'lobby') return;
  $('seconds').value = state.settings.seconds;
  editLimits(state.settings.limits);
  $('network').value = String(Math.max(0,addresses.findIndex(a => a.url===localStorage.address)));
  openPanel('config','游戏设置');
};
$('save').onclick = () => {
  const seconds=+$('seconds').value;
  const limits=Array.from($('thresholds').querySelectorAll('input'),el=>el.valueAsNumber);
  const invalid=limits.some((n,i)=>!Number.isInteger(n)||n<=(limits[i-1]||0)||n>seconds*3*(i+1));
  show('invalid',invalid);
  if(invalid) return label('invalid','请输入递增的正整数，不超过每秒 12 次的上限。');
  const index = +$('network').value;
  localStorage.address = addresses[index].url;
  displayQR(index);
  send('settings',{config:{seconds,limits}});
  $('dialog').close();
};
$('close').onclick = () => $('dialog').close();
$('zoom').onclick = () => openPanel('qrlarge','扫码加入');
$('players').onclick = () => openPanel('list','已加入玩家');
$('all').onclick = () => openPanel('list','完整排名');
$('abort').onclick = () => openPanel('stop','确定结束本局？');
$('reset').onclick = $('again').onclick = () => send('reset');
$('start').onclick = () => {
  if (!state?.count) return toast('等待玩家扫码加入后再开始');
  send('start');
};

function board(id,rows,waiting=false) {
  const box=$(id);
  const signature = JSON.stringify(rows);
  if (box.dataset.current === signature) return;
  box.dataset.current=signature;
  box.replaceChildren();
  if (!rows.length) box.textContent = '等待第一位玩家扫码加入…';
  for (const row of rows) {
    const line = document.createElement('div');
    line.className = 'rank';
    const n = document.createElement('b'), name = document.createElement('span'), score = document.createElement('strong');
    n.textContent = row.out?'出局':String(row.rank).padStart(2,'0');
    name.textContent = row.name + (row.online || state.phase === 'end' ? '' : '（离线）');
    score.textContent = waiting ? '在线' : row.score+' 次';
    line.append(n,name,score);
    box.append(line);
  }
}
function impact(delta) {
  const big = state.total % 10 < delta;
  const fx = document.createElement('strong');
  fx.className = 'hit' + (big ? ' crit' : '');
  fx.textContent = (big ? '暴击 ' : '') + '+' + delta;
  fx.style.left = (Math.random() < .5 ? 3 : 57) + Math.random()*7 + '%';
  fx.style.top = 25 + Math.random()*50 + '%';
  $('effects').append(fx);
  setTimeout(() => fx.remove(),720);
  $('target').querySelector('img').animate([
    {transform:'translateX(-4px) rotate(-1deg)',filter:'brightness(1.3)'},
    {transform:'translateX(4px)'},{transform:'none'}
  ],{duration:120});
  if (big) beep(180,.12);
}
function celebrate(){
  for (let i=0;i<80;i++){
    const bit = document.createElement('i');
    bit.className = 'confetti';
    bit.style.left = Math.random()*100+'%';
    bit.style.background = ['#ffd44b','#fd6191','#99ffff','#8c70fc'][i%4];
    document.body.append(bit);
    const a=bit.animate([{transform:'translateY(-10vh)'},{transform:'translateY(110vh) rotate(960deg)'}],
      {delay:Math.random()*1100,duration:2100+Math.random()*2100});
    a.finished.then(()=>bit.remove());
  }
}

function editLimits(values) {
  const seconds=+$('seconds').value;
  show('invalid',false);
  $('thresholds').replaceChildren(...[1,2,3].map((n,i)=>{
    const label=document.createElement('label');
    const input=document.createElement('input');
    const at=seconds*n/4;
    input.type='number';
    input.min=1;
    input.max=at*12;
    input.value=values?.[i] ?? at*2;
    label.append('第 '+at+' 秒 · 至少',input,'次');
    return label;
  }));
}
$('seconds').onchange=()=>editLimits();
$('ios').onclick=()=>{
  const current=new URL($('address').href);
  const findSecure = a=>a.url.startsWith('https:');
  let i=addresses.findIndex(a=>findSecure(a)&&new URL(a.url).hostname===current.hostname);
  if(i<0) i=addresses.findIndex(findSecure);
  const entry=addresses[i];
  const install=entry?.rootQR!==undefined;
  show('install',install);
  show('trusted',!!entry&&!install);
  if(entry){
    if(install) $('rootQR').src='/qr/'+entry.rootQR;
    $(install?'secureQR':'trustedQR').src='/qr/'+i;
  }
  label('secureUrl',entry?.url||'当前没有可用的 HTTPS 入口');
  label('appleNote',entry?'用 Safari 打开上方 HTTPS 地址，点「摇一摇加入」并允许动作访问。出现证书警告请停止，改用点按。':'请检查 OpenSSL 或配置受信任的证书，重启服务后再试。');
  openPanel('apple','iPhone 摇一摇');
};

let page=0, flipAt=0;
const pageSize=10;
$('page').onclick=()=>{page++;flipAt=performance.now()+6000;lanes(state);};
const rowNodes=new Map();
function lanes(s) {
  const pinned=Math.min(3,s.alive);
  const rotating=pageSize-pinned;
  const pages=Math.max(1,Math.ceil((s.count-pinned)/rotating));
  if(performance.now()>=flipAt) {page++;flipAt=performance.now()+6000;}
  page%=pages;
  show('page',pages>1);
  label('page','第 '+(page+1)+' / '+pages+' 页 · 自动翻页 ›');
  const rows=s.board.slice(0,pinned).concat(s.board.slice(pinned+page*rotating,pinned+(page+1)*rotating));
  $('leaders').classList.toggle('multi',pages>1);
  const limit=s.settings.limits[s.passed]||0;
  const leader=s.board.find(row=>row.rank===1);
  const leaderScore=leader?.score||0;
  const finalLimit=s.settings.limits.at(-1)||1;
  const visibleEnd=82;
  const visibleStart=12;
  const leaderProgress=Math.min(visibleEnd,visibleStart+(visibleEnd-visibleStart)*leaderScore/finalLimit);
  const visible=new Set(rows.map(row=>row.name));
  for(const [name,el] of rowNodes){
    if(!visible.has(name)) {el.remove();rowNodes.delete(name);}
  }
  rows.forEach((row,i)=>{
    let el=rowNodes.get(row.name);
    if(!el){
      el=document.createElement('div');
      el.className='lane';
      el.innerHTML='<b></b><span></span><div class="rail"><i></i><span class="scribe" aria-hidden="true"><svg viewBox="0 0 48 52" role="presentation"><path d="M7 43h35v4H7z" fill="#33264d"/><path d="M10 38h29v5H10z" fill="#fff0c8"/><path d="M13 35h23v3H13z" fill="#e5d4a8"/><path d="M7 33h12v7H7z" fill="#f8f2dc"/><path d="M13 15h18v18H13z" fill="#f1bb91"/><path d="M10 15h4V8h17v4h4v11h-4v-4h-4v-5H17v5h-3v4h-4z" fill="#30204d"/><path d="M16 18h6v5h-6zM25 18h6v5h-6z" fill="#fff6df"/><path d="M21 20h5v2h-5zM18 20h3v2h-3zM26 20h3v2h-3z" fill="#30294d"/><path d="M20 26h6v2h-6z" fill="#a45069"/><path d="M10 28h22v9H10z" fill="#7868a9"/><g class="arm"><path d="M27 28h5v4h-5zM31 30h5v3h-5z" fill="#f1bb91"/><path d="M35 31l8-9 2 2-8 10z" fill="#ffda45"/><path d="M43 22l2-3 1 4-2 2z" fill="#d8d5ec"/></g><path d="M3 45h42v3H3z" fill="#22183d"/><path d="M8 49h32v2H8z" fill="#8d6fd1"/></svg></span><em></em></div><strong></strong><small></small>';
      rowNodes.set(row.name,el);
    }
    if($('leaders').children[i]!==el) $('leaders').insertBefore(el,$('leaders').children[i]||null);
    const [rank,name,rail,score,badge]=el.children;
    rank.textContent=row.out?'×':String(row.rank).padStart(2,'0');
    name.textContent=row.name;
    name.dataset.initial=[...row.name][0]||'·';
    name.title=row.name;
    const progress=(leaderScore?Math.min(100,row.score/leaderScore*leaderProgress):0)+'%';
    rail.firstChild.style.width=progress;
    rail.style.setProperty('--progress',progress);
    rail.lastChild.hidden=!limit;
    rail.lastChild.style.left=(leaderScore?Math.min(100,limit/leaderScore*leaderProgress):visibleStart)+'%';
    score.textContent=row.score;
    badge.textContent=row.out?'淘汰':!row.online?'离线':!limit?'冲刺':row.score>=limit?'达标':'差 '+(limit-row.score);
    el.dataset.status=row.out?'out':!row.online?'offline':!limit?'sprint':row.score>=limit?'pass':'chase';
    el.dataset.place=row.rank;
    el.classList.toggle('gap',page>0 && i===pinned);
  });
}
function renderFinish(s) {
  const winner=s.alive>0 ? s.board[0] : null;
  $('finish').classList.toggle('no-winner',!winner);
  show('eliminated',!winner);
  for(const id of ['winner','reviewerNote','paper','podium']) show(id,!!winner);
  label('finalCount',s.count);
  label('finalAlive',s.alive);
  label('finalTotal',s.total);
  board('list',s.board);
  if(!winner) return;
  label('outcome',winner.name);
  label('winnerScore',winner.score);
  label('paperAuthor',winner.name);
  label('reviewTime',clockText(s.settings.seconds));
  board('podium',s.board.slice(0,Math.min(s.alive,3)));
}
function render(s) {
  if(s.type==='urls'){
    addresses=s.urls;
    label('issuer',s.issuer||'');
    label('fingerprint',s.fingerprint||'');
    $('network').replaceChildren(...addresses.map(({name,url},i)=>new Option(name+' · '+url,i)));
    displayQR(Math.max(0,addresses.findIndex(a=>a.url===localStorage.address)));
    return;
  }
  const prev=state;
  state=s;
  const lobby=s.phase==='lobby',end=s.phase==='end',ready=s.phase==='ready';
  const changed=prev?.phase!==s.phase;
  if(changed){
    $('dialog').close();
    show('lobby',lobby);
    show('battle',!lobby&&!end);
    show('finish',end);
    show('settings',lobby);
    show('ios',lobby);
  }
  if(lobby) {
    label('count',s.count);
    if(prev && s.count>prev.count) beep(880,.12);
    board('list',s.board,true);
  } else if(end) {
    renderFinish(s);
    if(changed) {
      if(s.alive) celebrate();
      (s.alive?[523,659,784,1047]:[440,370,294]).forEach((freq,i)=>beep(freq,.35,i*.14));
    }
  } else {
    const t=Math.ceil(s.remaining/1000),until=Math.ceil(s.until/1000);
    if(changed){
      page=0;
      flipAt=performance.now()+6000;
      show('ready',ready);
      if(!ready) beep(988,.25);
    }
    if(changed || prev.passed!==s.passed) {
      if(!changed) {
        const lost=prev.alive-s.alive;
        toast('第 '+s.passed+' 关结束 · '+lost+' 人淘汰');
        beep(784,.25);
      }
      label('review',s.question);
      label('round',ready?'准备开赛':s.passed===3?'最后冲刺':'剩余时间');
      $('cuts').replaceChildren(...raceRules(s.settings).map((rule,i)=>{
        const item=document.createElement('div');
        item.className=i<s.passed?'done':i===s.passed?'current':'';
        item.textContent=(i<s.passed?'✓ ':i===s.passed?'▶ ':'')+rule;
        return item;
      }));
    }
    if(ready && (changed || Math.ceil(prev.remaining/1000)!==t)) beep(494,.16);
    label('ready',t);
    label('time',clockText(ready?s.settings.seconds:t));
    $('time').classList.toggle('urgent',!ready && t<=10);
    label('alive',s.alive+' / '+s.count+' 人在赛');
    label('aim',s.passed===3?'三关通过 · 拼手速！':'第 '+(s.passed+1)+' 关 · 累计 '+s.settings.limits[s.passed]+' 次');
    label('next',ready?'即将开始':s.passed===3?'次数最高者获胜':until+' 秒后淘汰');
    $('next').classList.toggle('warning',!ready && until>0 && until<=5);
    if(s.total>previousTotal) impact(s.total-previousTotal);
    lanes(s);
  }
  previousTotal=s.total;
  syncMusic();
}
connect('host',render);
