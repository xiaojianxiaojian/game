import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../game.js';

function start(names=['甲','乙'],settings) {
  const g=new Game();
  const players=names.map(name=>g.join(name,null,{}));
  if(settings) g.control('settings',settings,0);
  g.control('start',null,0);
  return {g,players};
}

test('lobby validates names, settings and late arrivals',()=>{
  const g=new Game();
  assert.deepEqual(g.settings,{seconds:60,limits:[30,60,90]});
  g.control('start',null,0);
  assert.equal(g.phase,'lobby');
  for (const limits of [[10,5,15],[1,2],[1,1,2],[0,2,3],[10,20,3000],[1,5.5,6]])
    g.control('settings',{seconds:20,limits},0);
  assert.deepEqual(g.settings,{seconds:60,limits:[30,60,90]});
  assert.throws(()=>g.join('    ',null,{}));
  const a=g.join('Ada',null,{});
  assert.throws(()=>g.join(' ada ',null,{}));
  const b=g.join('B',null,{});
  b.socket=null;
  g.control('start',null,0);
  assert.deepEqual(g.present(),[a]);
  assert.throws(()=>g.join('B',b.token,{}));
  g.control('settings',{seconds:20,limits:[1,2,3]},100);
  assert.equal(g.settings.seconds,60);
});

test('configured two minutes, three strict cutoffs, no extra points after finish',()=>{
  const {g,players:[a,b,c,d]}=start(['甲','乙','丙','丁'],{seconds:120,limits:[60,120,180]});
  assert.equal(g.hit(a,2999),false);
  for(let i=0;i<240;i++){
    const t=3000+i*500;
    assert.ok(g.hit(d,t));
    if(i<59) g.hit(a,t);
    if(i<119) g.hit(b,t);
    if(i<179) g.hit(c,t);
    if(i===60) assert.equal(g.hit(a,t),false);
    if(i===120) assert.equal(g.hit(b,t),false);
    if(i===180) assert.equal(g.hit(c,t),false);
  }
  assert.equal(g.hit(d,123000),false);
  const {board,shared}=g.snapshot(123001);
  assert.equal(shared.phase,'end');
  assert.equal(shared.alive,1);
  assert.deepEqual(board.map(p=>[p.name,p.score,p.out,p.rank]),[
    ['丁',240,0,1],['丙',179,3,null],['乙',119,2,null],['甲',59,1,null]
  ]);
  g.control('reset',null,123010);
  assert.equal(g.phase,'lobby');
  assert.ok(g.present().every(p=>!p.score&&!p.out));
});

test('elimination cannot be undone by reconnecting or hitting on the boundary',()=>{
  const {g,players:[a,b]}=start(['甲','乙'],{seconds:20,limits:[1,2,3]});
  g.hit(b,3300);
  assert.equal(g.hit(a,8000),false);
  assert.equal(a.out,1);
  a.socket=null;
  assert.equal(g.join('丙',a.token,{}),a);
  assert.equal(g.hit(a,8100),false);
  assert.equal(g.snapshot(13000).shared.phase,'end');
  assert.equal(g.snapshot(13000).shared.alive,0);
  assert.ok(g.snapshot(13000).board.every(p=>p.rank===null));
});

test('ties, bursts, safe public data, elapsed checkpoints after a stall',()=>{
  const {g,players:[a,b]}=start(['甲','乙'],{seconds:60,limits:[1,2,3]});
  for(let i=0;i<1000;i++){
    g.hit(b,3000+i);
    g.hit(a,3000+i);
  }
  assert.ok(a.score>=12 && a.score<=14);
  b.socket=null;
  const {board,shared}=g.snapshot(63000);
  assert.equal(board[0].name,'乙');
  assert.equal(board[0].online,false);
  assert.equal(shared.passed,3);
  assert.equal(shared.alive,2);
  assert.ok(!JSON.stringify({board,shared}).includes(b.token));
});
