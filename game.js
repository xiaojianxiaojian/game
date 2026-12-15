import { randomUUID } from 'node:crypto';

const reviews = ['创新性不足！','实验数据太少！','英语语法有问题！','最后一次大修！'];

export function validRace(config) {
  const {seconds,limits} = config || {};
  return [20,60,120,180].includes(seconds) && Array.isArray(limits) && limits.length === 3 &&
    limits.every((n,i) => Number.isInteger(n) && n > (limits[i-1] || 0) && n <= seconds/4*(i+1)*12);
}

export class Game {
  players = new Map();
  phase = 'lobby';
  deadline = 0;
  total = 0;
  passed = 0;
  settings = { seconds:120, limits:[60,120,180] };

  join(name, token, socket) {
    let p = this.players.get(token);
    if (!p) {
      if (this.phase !== 'lobby') throw Error('本局已开始，请等主持人返回大厅后加入');
      name = typeof name === 'string' ? name.normalize('NFKC').replace(/[\p{C}]/gu, '').trim() : '';
      if (!name || [...name].length > 10) throw Error('请填写 1 到 10 个字的昵称');
      for (const [key, other] of this.players) {
        if (other.name.toLowerCase() === name.toLowerCase()) {
          if (other.socket || Date.now() - other.left < 15000) throw Error('昵称已被占用，换一个试试');
          this.players.delete(key);
        }
      }
      p = { token: randomUUID(), name, score: 0, order: 0, out: 0 };
      this.players.set(p.token, p);
    }
    if (p.socket && p.socket !== socket) p.socket.close(4001, 'replaced');
    p.socket = socket;
    return p;
  }

  present() {
    return [...this.players.values()].filter(p => p.socket || this.phase !== 'lobby');
  }

  control(action, config, now) {
    if (action === 'reset') {
      this.phase = 'lobby';
      this.deadline = this.total = this.passed = 0;
      for (const p of this.players.values()) p.score = p.order = p.out = 0;
      return;
    }
    if (this.phase !== 'lobby') return;
    if (action === 'settings' && validRace(config))
      this.settings = {seconds:config.seconds, limits:[...config.limits]};
    if (action !== 'start' || !this.present().length) return;
    for (const [token,p] of this.players) if (!p.socket) this.players.delete(token);
    this.phase = 'ready';
    this.deadline = now + 3000;
  }

  tick(now) {
    if (this.phase === 'ready' && now >= this.deadline) {
      this.phase = 'play';
      this.start = this.deadline;
      this.deadline = this.start + this.settings.seconds * 1000;
      for (const p of this.players.values()) {
        p.last = this.start;
        p.credit = 2;
      }
    }
    if (this.phase !== 'play') return;
    const {seconds,limits} = this.settings;
    // Resolve every crossed checkpoint before accepting a hit, including between broadcasts.
    while (this.passed < 3 && now >= this.start + (this.passed+1)*seconds*250) {
      const min = limits[this.passed++];
      let survivors = 0;
      for (const p of this.players.values()) {
        if (!p.out && p.score < min) p.out = this.passed;
        if (!p.out) survivors++;
      }
      if (!survivors) {
        this.phase = 'end';
        this.deadline = 0;
        return;
      }
    }
    if (now >= this.deadline) {
      this.phase = 'end';
      this.deadline = 0;
    }
  }

  hit(p, now) {
    this.tick(now);
    if (this.phase !== 'play' || p.out || !p.socket) return false;
    p.credit = Math.min(3, p.credit + (now - p.last) * 0.012);
    p.last = now;
    if (p.credit < 1) return false;
    p.credit--;
    p.score++;
    p.order = ++this.total;
    return true;
  }

  snapshot(now) {
    this.tick(now);
    const ranked = this.present().sort((a,b) => b.score - a.score || a.order - b.order);
    const board = ranked.map(({name,score,socket,out}, i) => ({name,score,online:!!socket,out,rank:out?null:i+1}));
    const {phase,total,settings,passed} = this;
    const remaining = Math.max(0,this.deadline-now);
    const until = phase==='play' && passed<3 ? this.start+(passed+1)*settings.seconds*250-now : 0;
    const shared = {type:'state',phase,total,settings,passed,remaining,until,
      question:reviews[passed],count:board.length,alive:board.filter(p=>!p.out).length};
    return {board,shared,ranked};
  }
}
