import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import { localTLS } from './local-https.js';
import { readFileSync } from 'node:fs';
import { WebSocketServer, WebSocket } from 'ws';
import qrcode from 'qrcode-generator';
import { Game } from './game.js';
import { execFile } from 'node:child_process';

const port = Number(process.env.PORT || 8787);
const securePort = port + 1;

const loopback = addr => ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(addr);
const interfaces = Object.entries(os.networkInterfaces()).flatMap(([name,list]) =>
  list.filter(n => n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'))
    .map(n => ({ name, ip:n.address, weight:
      (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address) ? 0 : 5) +
      (/virtual|vmware|vEthernet|WSL|docker|tun|Meta|vpn/i.test(name) ? 2 : 0) })))
  .sort((a,b) => a.weight - b.weight);
const privateIPs = interfaces.filter(i=>i.weight<5).map(i=>i.ip);
const tls = process.argv.includes('--stop') ? null : localTLS(privateIPs);
const urls = interfaces.map(({ip,name}) => ({name, url:'http://' + ip + ':' + port + '/'}));
if (tls) for (const {ip,name} of interfaces) if (!tls.root || privateIPs.includes(ip)) urls.push({name, url:'https://' + ip + ':' + securePort + '/'});
if (process.env.PUBLIC_URL && !process.argv.includes('--stop')) {
  const url = new URL(process.env.PUBLIC_URL);
  if (url.protocol !== 'https:' || !tls || tls.root) throw Error('PUBLIC_URL requires HTTPS with cert.pem and key.pem');
  urls.unshift({ name:'HTTPS',url:url.origin + '/' });
}
if (!urls.length) urls.push({name:'仅本机',url:'http://127.0.0.1:' + port + '/play'});
const local = 'http://127.0.0.1:' + port;
function openDisplay() {
  if (process.platform === 'win32')
    execFile('rundll32.exe',['url.dll,FileProtocolHandler',local+'/'],{windowsHide:true});
}
if (process.argv.includes('--stop') || process.argv.includes('--open')) {
  const running = await fetch(local + '/status', {signal: AbortSignal.timeout(1500), redirect:'error'})
    .then(r => r.text()).catch(()=>'');
  if (process.argv.includes('--stop')) {
    if (running !== 'reviewer-party') {
      console.log('游戏服务未运行。');
    } else {
      const client = new WebSocket('ws://127.0.0.1:'+port+'/host', {origin:local});
      client.on('open', () => client.send(JSON.stringify({type:'shutdown'})));
      client.on('close', () => process.exit(0));
      client.on('error', () => process.exit(1));
    }
    if (running !== 'reviewer-party') process.exit(0);
    await new Promise(resolve => setTimeout(resolve,3000));
    process.exit(1);
  }
  if (running === 'reviewer-party') {
    openDisplay();
    process.exit(0);
  }
}
const game = new Game();
const assets = new Map();
for (const [file, mime] of Object.entries({
  'host.html':'text/html','play.html':'text/html','style.css':'text/css',
  'common.js':'text/javascript','host.js':'text/javascript','play.js':'text/javascript',
  'reviewer.png':'image/png','icon.svg':'image/svg+xml','racing-music.mp3':'audio/mpeg'
})) assets.set('/'+file, {body:readFileSync(new URL('public/' + file, import.meta.url)),mime});
const root = tls?.root;
if (root) assets.set('/reviewer.cer',{body:root.raw,mime:'application/x-x509-ca-cert'});
const qrURLs = urls.map(a => a.url);
if (root) for (const entry of urls) {
  const addr=new URL(entry.url);
  if (addr.protocol==='https:') {
    entry.rootQR=qrURLs.length;
    qrURLs.push('http://'+addr.hostname+':'+port+'/reviewer.cer');
  }
}
qrURLs.forEach((url, i) => {
  const code = qrcode(0,'M');
  code.addData(url);
  code.make();
  assets.set('/qr/'+i, {body:code.createSvgTag(8,32),mime:'image/svg+xml'});
});

function hostRequest(req) {
  return loopback(req.socket.remoteAddress) && ['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host);
}
function serve(req,res) {
  const host = hostRequest(req);
  let path = req.url.split('?')[0];
  if (host && path === '/status') return res.writeHead(200,{'Content-Type':'text/plain'}).end('reviewer-party');
  if (path === '/') path = host ? '/host.html' : '/play.html';
  if (path === '/play') path = '/play.html';
  const asset = assets.get(path);
  if (!asset || (!host && /^\/(host\.|qr\/)/.test(path))) return res.writeHead(404).end();
  res.writeHead(200,{
    'Content-Type':asset.mime + (asset.mime.startsWith('text/') ? '; charset=utf-8' : ''),
    'Cache-Control':path.endsWith('.png') ? 'public, max-age=86400' : 'no-store',
    'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'"
  });
  res.end(asset.body);
}

const wss = new WebSocketServer({noServer:true,maxPayload:1024});
const send = (ws,data) => {
  if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 65536) ws.send(JSON.stringify(data));
};
let dirty = true;
function broadcast() {
  dirty = false;
  const {board,shared,ranked} = game.snapshot(performance.now());
  const ranks = new Map(ranked.map((p,i) => [p,board[i]]));
  for (const ws of wss.clients) {
    if (ws.host) send(ws,{...shared,board});
    else if (ws.player) send(ws,{...shared,me:ranks.get(ws.player)});
    else send(ws,{type:'room',phase:game.phase,count:board.length});
  }
}

wss.on('connection',(ws,req) => {
  ws.host = req.url === '/host';
  ws.alive = true;
  if (ws.host) send(ws,{type:'urls',urls,issuer:root?.subject.slice(3),fingerprint:root?.fingerprint256});
  dirty = true;
  ws.on('error', () => ws.terminate());
  ws.on('pong', () => ws.alive = true);
  ws.on('close', () => {
    if (ws.player?.socket === ws) {
      ws.player.socket = null;
      ws.player.left = Date.now();
      dirty = true;
    }
  });
  ws.on('message', data => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (typeof msg?.type !== 'string') return;
    const now = performance.now();
    if (ws.host) {
      if (msg.type === 'shutdown') {
        for (const client of wss.clients) client.close(4002,'shutdown');
        setTimeout(() => process.exit(0),200);
        return;
      }
      game.control(msg.type, msg.config, now);
      dirty = true;
    } else if (msg.type === 'join' && !ws.player) {
      try {
        ws.player = game.join(msg.name,msg.token,ws);
        send(ws,{type:'joined',token:ws.player.token,name:ws.player.name});
        dirty = true;
      } catch (err) { send(ws,{type:'error',message:err.message}); }
    } else if (ws.player?.socket === ws && msg.type === 'hit') {
      if (game.hit(ws.player,now) || game.phase === 'end') dirty = true;
    } else if (msg.type === 'leave' && game.phase === 'lobby' && ws.player?.socket === ws) {
      game.players.delete(ws.player.token);
      ws.player = null;
      send(ws,{type:'left'});
      dirty = true;
    }
  });
});
setInterval(() => {

  if (dirty || game.deadline) broadcast();
},100);
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) ws.terminate();
    else { ws.alive = false; ws.ping(); }
  }
  if (game.phase === 'lobby') {
    for (const [key,p] of game.players) if (!p.socket && Date.now()-p.left > 600000) game.players.delete(key);
  }
},10000);

function start(server, bindPort) {
  server.on('upgrade',(req,socket,head) => {
    const origin = (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host;
    const valid = req.url === '/player' || (req.url === '/host' && hostRequest(req));
    if (!valid || origin !== req.headers.origin) return socket.destroy();
    wss.handleUpgrade(req,socket,head, ws => wss.emit('connection',ws,req));
  });
  server.on('error',err => {
    console.error(err.code === 'EADDRINUSE' ? '端口已占用，请关闭之前的服务或更改 PORT。' : err.message);
    process.exit(1);
  });
  server.listen(bindPort,'0.0.0.0',() => {
    if (bindPort !== port) return;
    console.log('电脑投屏：' + local + '/');
    for (const {name,url} of urls) console.log('手机加入：' + url + '  (' + name + ')');
    console.log('保留此窗口，按 Ctrl+C 结束游戏服务。');
    if (process.argv.includes('--open')) openDisplay();
  });
}
if (tls) start(https.createServer({key:tls.key,cert:tls.cert},serve),securePort);
start(http.createServer(serve),port);



