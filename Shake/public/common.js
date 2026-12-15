const $ = id => document.getElementById(id);
const show = (id, on) => $(id).hidden = !on;
const label = (id, value) => {
  if ($(id).textContent !== String(value)) $(id).textContent = value;
};
const icons = {
  sound:'M2 8h5l6-5v18l-6-5H2z M16 8q4 4 0 8 M19 4q7 8 0 16',
  mute:'M2 8h5l6-5v18l-6-5H2z M16 9l6 6m0-6-6 6',
  full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  settings:'M10 2h4l.6 3 2 .9 2.7-1.4 2.2 3.6-2.3 2v3.8l2.3 2-2.2 3.6-2.7-1.4-2 .9-.6 3h-4l-.6-3-2-.9-2.7 1.4-2.2-3.6 2.3-2v-3.8l-2.3-2 2.2-3.6 2.7 1.4 2-.9z M15.2 12a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0',
  users:'M14 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4q6 3 0 7m1 4q5 0 5 6',
  scan:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6 M2 12h20',
  play:'M6 3l14 9-14 9z',
  close:'M5 5l14 14M19 5 5 19',
  arrow:'M8 5l7 7-7 7',
  shake:'M7 3h10v18H7zM11 18h2M3 6l-2 5 2 5m18-10 2 5-2 5',
  back:'M9 4l-7 7 7 7M2 11h14q6 0 6 8'
};
function icon(key) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" fill="'+(key==='play'?'currentColor':'none')+'"><path d="'+icons[key]+'"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));

let socket, connected = false, stopped = false, notification;
function toast(message) {
  label('toast',message);
  show('toast',true);
  clearTimeout(notification);
  notification = setTimeout(() => show('toast',false),2800);
}
function send(type, fields = {}) {
  if (!connected) return false;
  socket.send(JSON.stringify({type,...fields}));
  return true;
}
function connect(path, handler, open = () => {}) {
  socket = new WebSocket((location.protocol === 'https:'?'wss://':'ws://')+location.host+'/'+path);
  socket.onopen = () => {
    connected = true;
    show('offline',false);
    open();
  };
  socket.onmessage = e => handler(JSON.parse(e.data));
  socket.onclose = e => {
    connected = false;
    show('offline',true);
    if (e.code === 4001) {
      stopped = true;
      label('offline','已在其他页面加入');
    }
    if (e.code === 4002) {
      stopped = true;
      label('offline','游戏服务已关闭，重启后请刷新页面');
    }
    if (!stopped) setTimeout(() => connect(path,handler,open),1200);
  };
}

function skyline() {
  const canvas = $('sky');
  const ctx = canvas.getContext('2d');
  const h = canvas.height = 360;
  const w = canvas.width = Math.ceil(innerWidth/innerHeight*h);
  let seed = 719;
  function rand(n) {
    seed = (seed * 16807) % 2147483647;
    return Math.floor(seed/2147483647 * n);
  }
  function rect(x,y,width,height,color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x),Math.round(y),width,height);
  }
  const grad = ctx.createLinearGradient(0,0,0,h);
  ['#100d31','#1d1449','#33206c','#713391','#fa659b'].forEach((color,i) => grad.addColorStop([0,.38,.63,.84,1][i],color));
  rect(0,0,w,h,grad);
  for (let i=0; i<w*.42; i++) {
    let x=rand(w),y=rand(310);
    rect(x,y,1,1,['#6855a7','#9579d5','#dbbbfa','#574482'][rand(4)]);
    if (!rand(11)) {
      const color = ['#e7d7ff','#ffcc75','#8671da'][rand(3)];
      rect(x-1,y,3,1,color);
      rect(x,y-2,1,5,color);
    }
  }
  for (const [fx,fy,n] of [[.09,.25,20],[.54,.16,13],[.93,.39,19],[.46,.63,8]]) {
    for (let i=0; i<n; i++) {
      ctx.globalAlpha = 1-i/n;
      rect(fx*w+i*2,fy*h-i,3,1,'#beaaff');
    }
    ctx.globalAlpha = 1;
  }
  // Horizontal layers of backlit pixel clouds.
  for (let i=0; i<26; i++) {
    const x = rand(w+80)-40, y = 232+rand(98);
    for (let j=0;j<10;j++) {
      const wide=10+rand(50);
      rect(x-wide/2+rand(14),y+j*2,wide,2, i%2 ? '#c164c433':'#b97aff21');
    }
  }
  const paint = ['#633596','#422677','#251958','#110e33'];
  for(let layer=0;layer<4;layer++){
    for(let x=-8;x<w;){
      const bw=9+rand(19)+layer*4;
      const height=12+rand(54-layer*8)+(3-layer)*7+Math.round(Math.pow(Math.abs(x/w-.5)*2,4)*32);
      const top=h-height;
      const color=paint[layer];
      rect(x,top,bw,height,color);
      rect(x+2,top-3,bw-5,4,color);
      if(!rand(3)) {
        rect(x+4,top-7,5,5,color);
        rect(x+5,top-18,1,14,color);
        rect(x+5,top-19,1,2,'#ff699a');
      }
      rect(x,top,1,height,'#9769fc42');
      for(let a=x+3;a<x+bw-2;a+=4){
        for(let b=top+3;b<h;b+=6){
          if(!rand(3)) rect(a,b,2,3,rand(5)?['#9853bb','#8652b6','#523487','#342263'][layer]:['#f698b1','#ffbe81','#e064a2','#9e508c'][layer]);
        }
      }
      x+=bw+rand(3);
    }
  }
}
skyline();
window.addEventListener('resize',skyline);

// Pixel lettering on a shared 2D canvas keeps the title identical offline.
function logo(canvas) {
  const c=canvas.getContext('2d');
  const chars={
    R:['1111110','1100011','1100011','1100011','1111110','1111000','1101100','1100110','1100011'],
    E:['111111','110000','110000','110000','111110','110000','110000','110000','111111'],
    V:['1100011','1100011','1100011','1100011','1100011','1100011','0110110','0111110','0011100'],
    I:['1111','0110','0110','0110','0110','0110','0110','0110','1111'],
    W:['110000011','110000011','110000011','110000011','110010011','110111011','111101111','111000111','110000011']
  };
  const blocks=[];
  let x=4;
  for (const letter of 'REVIEWER'){
    const glyph=chars[letter];
    glyph.forEach((line,i)=>[...line].forEach((b,j)=>{if(b==='1')blocks.push([x+j*5,41+i*5])}));
    x+=(glyph[0].length+1)*5;
  }
  canvas.width=(x+3)*4;
  canvas.height=98*4; c.scale(4,4);
  function draw(pad,dy,color) {
    c.fillStyle=color;
    for(const [x,y] of blocks) c.fillRect(x-pad,y-pad+dy,5+pad*2,5+pad*2);
  }
  draw(4,7,'#0b0926');draw(4,3,'#0b0926');draw(3,0,'#0b0926');
  draw(0,5,'#c73b38');draw(0,3,'#fb701c');
  const grad=c.createLinearGradient(0,41,0,86);
  ['#ffffc5','#ffe951','#ffdc34','#ffb520','#ff9118'].forEach((color,i)=>grad.addColorStop([0,.1,.55,.56,1][i],color));
  draw(0,0,grad);
  c.textAlign='center';
  c.lineJoin='round';
  c.font='bold 32px "Microsoft YaHei",sans-serif';
  c.lineWidth=7;
  c.strokeStyle='#0b0823';
  c.strokeText('疯 狂 的',canvas.width/8,31);
  c.strokeText('疯 狂 的',canvas.width/8,34);
  c.lineWidth=.35;
  for(const [dy,color] of [[1.6,'#8766ed'],[0,'#fff9ff']]){
    c.fillStyle=c.strokeStyle=color;
    c.strokeText('疯 狂 的',canvas.width/8,31+dy);
    c.fillText('疯 狂 的',canvas.width/8,31+dy);
  }
  for(const side of [1,-1]){
    c.save();
    c.translate(canvas.width/8-79*side,20);
    c.scale(side,1);
    const bolt=new Path2D('M-14 -14H-3L3 -3H-2L6 12L-11 -3H-6Z');
    c.lineWidth=4;
    c.strokeStyle='#110927'; c.stroke(bolt);
    c.fillStyle='#ffce31';c.fill(bolt);
    c.restore();
  }
}
logo($('logo'));

function clockText(seconds) {
  return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
}
function raceRules({seconds,limits}) {
  return limits.map((n,i)=>seconds*(i+1)/4+' 秒 ≥ '+n+' 次');
}
