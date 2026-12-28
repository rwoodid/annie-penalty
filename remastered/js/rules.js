import { RUDE } from './rude.js';

export const GX = 110, GY = 60, GW = 260, GH = 110, GROUND = 170, T0 = 26;
export const CFG = { compEnd: '2026-11-20T12:00:00+00:00' };
export const SB = {
  url: 'https://huuhvadkavsxkqtdvups.supabase.co',
  key: 'sb_publishable_y5d1Y3Zkqcw_uj7T42OMRw_2VmZjGPb'
};

export const KEEPERS = {
  chloe: { name: 'CHLOE', col: '#f3d27a', mid: .2, dx: .2, sideReach: 1, midReach: 1, top: 1, react: 1, start: 0, honest: .7, fake: 1, learn: 1, blurb: 'BALANCED', kit: '#1f8a4c' },
  hannah: { name: 'HANNAH', col: '#7CF0A0', mid: .14, dx: .14, sideReach: 1.3, midReach: .92, top: 1.05, react: .5, start: -3, honest: .85, fake: .6, learn: .9, blurb: 'DIVES EARLY + FAR', kit: '#d6a017' },
  mia: { name: 'MIA', col: '#ff6ab4', mid: .3, dx: .22, sideReach: .92, midReach: 1.06, top: .66, react: 1.2, start: 3, honest: .55, fake: 1.3, learn: 1.35, blurb: 'WAITS + READS YOU', kit: '#3b6cff' }
};
export const KIDS = Object.keys(KEEPERS);
export const COND = {
  wind: { n: 'WIND', d: 'The ball will drift. Aim into it.' },
  rain: { n: 'RAIN', d: 'Slippy power bar. Low shots skid.' },
  crowd: { n: 'CROWD NOISE', d: 'Hostile crowd. Steady your aim.' },
  night: { n: 'NIGHT GAME', d: 'Under the lights. Keep your nerve.' },
  sudden: { n: 'SUDDEN DEATH', d: 'Goal pays x3, but a miss costs 2 lives.' }
};
export const PRESS = { reach: 1.27, react: 1.27, read: .14 };
export const JW1 = 100, JW2 = 150, JW3 = 190, JEND = 205;
export const RIVAL_NEED = [2500, 9000], RIVAL_BONUS = [1000, 2500];

const PREFIX = 'annieRM_';
export function lsGet(k, d) {
  try { const v = JSON.parse(localStorage.getItem(PREFIX + k)); return v == null ? d : v; }
  catch (e) { return d; }
}
export function lsSet(k, v) {
  try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch (e) {}
}

export function nickClean(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }
export function nickProblem(v) {
  const n = nickClean(v);
  if (n.length < 2) return 'At least 2 characters, please.';
  if (!/^[A-Za-z0-9 ]{2,12}$/.test(n)) return 'Letters, numbers and spaces only.';
  const raw = n.toLowerCase(), tr = raw.replace(/[0134578]/g, c => 'oieastb'['0134578'.indexOf(c)]), sq = tr.replace(/ /g, ''), rsq = raw.replace(/ /g, '');
  if (RUDE.anywhere.some(w => sq.includes(w)) || RUDE.words.some(w => sq === w || rsq === w || (' ' + tr + ' ').includes(' ' + w + ' ') || (' ' + raw + ' ').includes(' ' + w + ' ')))
    return "Sorry, that nickname isn't allowed. Try another!";
  return '';
}
export function emailOk(v) {
  return /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(String(v || '').trim().toLowerCase()) && String(v).trim().length <= 254;
}
export function compLeft() { return new Date(CFG.compEnd).getTime() - Date.now(); }
export function compOpen() { return compLeft() > 0; }
export function compText() {
  const ms = compLeft();
  if (!(ms > 0)) return 'Competition closed';
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24, mm = m % 60;
  return 'Competition ends in ' + d + 'd ' + String(h).padStart(2, '0') + 'h ' + String(mm).padStart(2, '0') + 'm';
}

function sbFetch(path, body) {
  const c = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const tm = setTimeout(() => { if (c) c.abort(); }, 6000);
  return fetch(SB.url + '/rest/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { apikey: SB.key, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: c ? c.signal : undefined
  }).then(r => r.json().catch(() => null).then(j => {
    clearTimeout(tm);
    if (!r.ok) throw new Error((j && j.message) || ('HTTP ' + r.status));
    return j;
  }), e => { clearTimeout(tm); throw e; });
}

export function createGame(hooks = {}) {
  const SFX = hooks.sfx || {};
  const beep = (n) => { try { SFX[n] && SFX[n](); } catch (e) {} };

  let hs = lsGet('hs', []); if (!Array.isArray(hs)) hs = [];
  const gb = { rows: [], state: 'idle', at: -1e9, sub: '', mine: null };
  let board = 'world';
  let career = Math.max(+lsGet('career', 0) || 0, hs.reduce((a, h) => a + (+h.s || 0), 0));
  let loadout = Object.assign({ ball: 'classic', kit: 'home', stadium: 'day', boots: 'original' }, lsGet('locker', {}));
  let muted = !!lsGet('mute', false);

  let ksave = lsGet('keeper', null);
  if (ksave && (ksave.start === 'hanna' || (ksave.beaten && ksave.beaten.hanna))) {
    if (ksave.start === 'hanna') ksave.start = 'hannah';
    if (ksave.beaten && ksave.beaten.hanna) { ksave.beaten.hannah = true; delete ksave.beaten.hanna; }
    lsSet('keeper', ksave);
  }
  if (loadout.keeper === 'hanna') { loadout.keeper = 'hannah'; lsSet('locker', loadout); }
  if (!ksave || !KEEPERS[ksave.start]) {
    ksave = { start: KIDS[Math.random() * KIDS.length | 0], beaten: {} };
    lsSet('keeper', ksave);
  }
  ksave.beaten = ksave.beaten || {};
  let RIVALS = KIDS.filter(k => k !== ksave.start);

  function keeperNeed(k) { return k === ksave.start ? 0 : RIVAL_NEED[RIVALS.indexOf(k)]; }
  const ITEMS = [
    { id: 'classic', type: 'ball', name: 'Classic', need: 0 },
    { id: 'gold', type: 'ball', name: 'Gold Ball', need: 1000 },
    { id: 'retro', type: 'ball', name: 'Retro Stripe', need: 3000 },
    { id: 'aerow', type: 'ball', name: 'T90 Aerow', need: 5000 },
    { id: 'hivis', type: 'ball', name: 'T90 Hi-Vis', need: 8000 },
    { id: 'fire', type: 'ball', name: 'Fire Ball', need: 10000 },
    { id: 'home', type: 'kit', name: 'Home Kit', need: 0 },
    { id: 'away', type: 'kit', name: 'Away Kit', need: 6000 },
    { id: 'original', type: 'boots', name: 'Original Boots', need: 0 },
    { id: 'lime', type: 'boots', name: 'Lime Boots', need: 500 },
    { id: 't90gold', type: 'boots', name: 'T90 Gold', need: 2000 },
    { id: 'pink', type: 'boots', name: 'Pink Strikers', need: 4000 },
    { id: 'olivia', type: 'mascot', name: 'Mascot Olivia', need: 7000 },
    { id: 'day', type: 'stadium', name: 'Day', need: 0 },
    { id: 'night', type: 'stadium', name: 'Night Stadium', need: 15000 },
    ...KIDS.map(k => ({ id: k, type: 'keeper', name: 'Keeper ' + KEEPERS[k].name, need: keeperNeed(k) }))
  ];
  function unlocked(it) { return career >= it.need; }
  if (!KEEPERS[loadout.keeper] || !unlocked(ITEMS.find(i => i.id === loadout.keeper))) loadout.keeper = ksave.start;
  function hasOlivia() { return !!dbg.olivia || career >= 7000; }
  let pops = [];
  function addCareer(p) {
    const before = career; career += p; lsSet('career', career);
    ITEMS.forEach(it => { if (it.need > before && it.need <= career) pops.push({ it, t: 0 }); });
  }

  function refreshGlobal(force) {
    if (gb.state === 'loading' || (!force && performance.now() - gb.at < 15000 && gb.state === 'ok')) return;
    gb.state = 'loading'; gb.at = performance.now();
    try {
      sbFetch('rpc/get_competition_top', { p_limit: 10 }).then(j => {
        if (!Array.isArray(j)) throw 0;
        gb.rows = j.map(r => ({ n: nickClean(r.nickname).slice(0, 12), s: r.score | 0, l: r.level | 0 }));
        gb.state = 'ok';
      }, () => { gb.state = 'off'; });
    } catch (e) { gb.state = 'off'; }
  }
  function sendEntry(n, email, sc, lv) {
    gb.sub = 'sending'; gb.mine = { n, s: sc };
    try {
      sbFetch('rpc/submit_entry', { p_nickname: n, p_email: email, p_consent: true, p_score: sc, p_level: lv }).then(() => {
        gb.sub = 'sent'; refreshGlobal(true);
      }, e => {
        const m = (e && e.message) || '';
        gb.sub = /allowed|nickname/.test(m) ? 'rude' : /closed/.test(m) ? 'closed' : /too fast|busy/.test(m) ? 'fast' : /email/.test(m) ? 'email' : 'fail';
        refreshGlobal(true);
      });
    } catch (e) { gb.sub = 'fail'; }
  }
  refreshGlobal();

  function KP() { return KEEPERS[loadout.keeper] || KEEPERS[ksave.start]; }
  function KN() { return KP().name; }

  let st = 'title', level = 1, score = 0, lives = 3, pow = 0, pdir = 1, t = 0;
  let msg = '', msg2 = '', msg3 = '', res = '';
  let aim = { x: 240, y: 115, tx: 240, ty: 115, lx: 240, ly: 115 };
  let kp = { x: GX + GW / 2, y: GROUND, tx: 0, ty: 0, tell: 0, plan: { c: 1, r: 0 } };
  let ball = { x: 240, y: 300, sx: 240, sy: 300, tx: 0, ty: 0, p: 0, s: 1 };
  let joker = false, jokerUsed = false, jbonus = 0, rivalBonus = 0;
  let streak = 0, hist = [], cond = null, wind = 0, rain = [];
  let dbg = {};
  let flash = 0, shake = 0;

  function sweet() { return Math.max(.1, .3 - level * .018); }
  function mult(s = streak) { return s >= 8 ? 4 : s >= 5 ? 3 : s >= 3 ? 2 : 1; }
  function isNight() { return loadout.stadium === 'night' || cond === 'night'; }

  function planKeeper() {
    let plan = null;
    if (hist.length >= 3) {
      const cnt = [0, 0, 0]; hist.forEach(h => cnt[h.c]++);
      const fav = cnt.indexOf(Math.max(...cnt)), n = cnt[fav];
      if (n >= (cond ? 2 : 3) && Math.random() < Math.min(.9, (.3 + level * .07) * (cond ? 1.4 : 1) * KP().learn) * (n / hist.length)) {
        const rows = hist.filter(h => h.c === fav), hi = rows.filter(h => h.r === 0).length;
        plan = { c: fav, r: hi * 2 >= rows.length ? 0 : 1, learned: true };
      }
    }
    if (!plan) {
      const q = Math.random(), K = KP(), sd = (1 - K.mid) / 2;
      plan = { c: q < sd ? 0 : q < sd + K.mid ? 1 : 2, r: Math.random() < .5 ? 0 : 1, learned: false };
    }
    kp.plan = plan;
    const dir = plan.c === 0 ? -1 : plan.c === 2 ? 1 : 0;
    const fake = (level >= 5 ? Math.min(.4, (level - 4) * .08) : 0) * KP().fake, q = Math.random();
    if (q < fake) { kp.tell = dir ? -dir : (Math.random() < .5 ? -1 : 1); kp.fake = true; }
    else if (q < fake + KP().honest) { kp.tell = dir; kp.fake = false; }
    else { kp.tell = 0; kp.fake = false; }
  }

  function nextKick(newLvl) {
    joker = false; jbonus = 0; rivalBonus = 0; pow = 0;
    kp.x = GX + GW / 2; kp.y = GROUND; kp.mode = 'ready'; kp.rot = 0; kp.vy = 0; kp.fy = undefined;
    ball.x = ball.sx = 240; ball.y = ball.sy = 300; ball.s = 1; ball.p = 0; ball.ang = 0; ball.hit = false;
    msg = msg2 = msg3 = '';
    aim.tx = aim.x = 240; aim.ty = aim.y = GY + GH / 2;
    if (newLvl) {
      cond = null;
      if (level >= 3 && (level % 3 === 0 || (level >= 7 && Math.random() < .25))) {
        const L = ['wind', 'rain', 'crowd', 'night', 'sudden'];
        cond = L[Math.random() * L.length | 0];
      }
      wind = (Math.random() < .5 ? -1 : 1) * (1 + (Math.random() * Math.min(3, 1 + level / 5) | 0));
    } else if (cond === 'sudden') cond = null;
    if (cond === 'rain' && !rain.length) for (let i = 0; i < 140; i++) rain.push({ x: Math.random() * 520, y: Math.random() * 360, v: 6 + Math.random() * 4 });
    if (cond !== 'rain') rain = [];
    planKeeper();
    if (newLvl && cond) { st = 'announce'; t = 0; beep('alarm'); }
    else { st = 'aim'; t = 0; }
  }

  function newGame() {
    refreshGlobal(); level = 1; score = 0; lives = 3; streak = 0; hist = []; cond = null;
    joker = false; jokerUsed = false; nextKick(true); beep('whistle');
  }

  function jokerAvail() { return hasOlivia() && !jokerUsed && !joker && !!cond && (st === 'announce' || st === 'aim'); }
  function playJoker() { if (!jokerAvail()) return; jokerUsed = true; joker = true; st = 'joker'; t = 0; beep('joker'); }
  function endJoker() { st = 'aim'; t = 0; beep('whistle'); }
  function startAim() { if (st === 'announce') { st = 'aim'; t = 0; beep('whistle'); } }
  function lockAim() { if (st !== 'aim') return; aim.lx = aim.x; aim.ly = aim.y; st = 'power'; pow = 0; pdir = 1; beep('select'); }
  function zoneOf(x, y) { return { c: x < GX + GW / 3 ? 0 : x > GX + GW * 2 / 3 ? 2 : 1, r: y < GY + GH * .5 ? 0 : 1 }; }

  function shoot() {
    st = 'run'; t = 0;
    const sw = sweet(), top = .95, lo = top - sw, inGreen = pow >= lo && pow <= top, tooHard = pow > top, weak = pow < .35;
    let sc = 4 + level * .9;
    if (inGreen) sc *= .35; else if (tooHard) sc += 16 + (pow - top) * 300; else sc *= 1 + (lo - pow) * 1.2;
    if (cond === 'crowd') sc *= 1.25; if (dbg.noScatter) sc = 0;
    const an = Math.random() * Math.PI * 2, rr = sc * Math.sqrt(Math.random());
    let tx = aim.lx + Math.cos(an) * rr, ty = aim.ly + Math.sin(an) * rr * .8;
    if (tooHard && !dbg.noScatter) ty -= 8 + (pow - top) * 200;
    ball.drift = 0; if (cond === 'wind') { ball.drift = wind * 14; tx += ball.drift; }
    if (cond === 'rain' && ty > GY + GH * .55 && !dbg.noScatter) { tx += (Math.random() - .5) * 22; ty += 6; }
    ty = Math.min(GROUND - 3, ty);
    const L = GX, R = GX + GW, br = 3.5; let kind = 'in'; ball.postIn = false; ball.side = 0;
    if (ty < GY - 6 - br) kind = 'over'; else if (tx < L - 6 - br || tx > R + 6 + br) kind = 'wide';
    else if (tx <= L + br || tx >= R - br) { kind = 'post'; ball.side = tx < 240 ? -1 : 1; if ((tx > L && tx < R) && ty > GY && Math.random() < .5) ball.postIn = true; }
    else if (ty <= GY + br) { kind = 'bar'; if (ty > GY && Math.random() < .5) ball.postIn = true; }
    if (ball.postIn) kind = 'in';
    const z = zoneOf(aim.lx, aim.ly), FU = !!cond && !joker;
    if (FU && Math.random() < PRESS.read) kp.plan = { c: z.c, r: z.r, read: true };
    if (joker && Math.random() < .7) kp.plan = { c: z.c === 1 ? (aim.lx < 240 ? 2 : 0) : 2 - z.c, r: Math.random() < .5 ? 0 : 1, learned: false };
    const pl = kp.plan, KX = KP().dx;
    let hx = GX + GW * [KX, .5, 1 - KX][pl.c], hy = pl.r === 0 ? GY + 32 : GROUND - 22;
    const K = KP();
    const Rr = Math.min(52, 34 + level * 2) * (FU ? PRESS.reach : 1) * (pl.c === 1 ? K.midReach : K.sideReach) * (z.r === 0 && z.c !== 1 ? K.top : 1);
    let react = (Math.min(20, level * 2.5) * (FU ? PRESS.react : 1) + (weak ? 30 : 0)) * K.react;
    if (cond === 'rain') react *= .7; if (joker) react *= .45;
    const vx = tx - hx, vy = ty - hy, vl = Math.hypot(vx, vy) || 1, mv = Math.min(react, vl);
    hx += vx / vl * mv; hy += vy / vl * mv;
    const dd = pl.c === 1 ? Math.hypot((tx - hx) / (Rr * .9), (ty - hy) / (Rr * 1.1)) : Math.hypot((tx - hx) / Rr, (ty - hy) / (Rr * .8));
    ball.saved = kind === 'in' && !ball.postIn && dd < 1;
    if (dbg.force === 'save') ball.saved = kind === 'in';
    if (dbg.force === 'goal') ball.saved = false;
    if (ball.saved) { hx = tx; hy = ty; }
    kp.sx = kp.x; kp.cx = kp.x; kp.cy = GROUND - 42; kp.landed = false; kp.high = hy < GY + GH * .5;
    // A save has to meet the ball. A centre shot stays a jump even if the
    // keeper guessed a side; tx === kp.x used to fall through to a right dive.
    const saveCentre = ball.saved && Math.abs(tx - (GX + GW / 2)) < GW / 6;
    if (saveCentre || (!ball.saved && pl.c === 1)) {
      kp.mode = 'jump'; kp.dir = 0; kp.tx = ball.saved ? tx : GX + GW / 2;
      kp.high = pl.r === 0 || (ball.saved && ty < GY + 50);
    } else {
      kp.mode = 'dive'; kp.dir = pl.c === 0 ? -1 : 1;
      if (ball.saved) kp.dir = tx < kp.x ? -1 : 1;
      if (!kp.dir) kp.dir = tx < kp.x ? -1 : 1;
      kp.tx = hx - kp.dir * 42; kp.ty = Math.min(GROUND - 30, hy + 12);
      if (ball.saved) kp.high = ty < GY + GH * .5;
    }
    ball.tx = tx; ball.ty = ty; ball.kind = kind; ball.green = inGreen; ball.weak = weak;
    ball.fire = streak >= 5 || loadout.ball === 'fire';
    const pf = pow < .6 ? 1 + (.6 - pow) / .6 * .45 : 1 - (Math.min(1, pow) - .6) / .4 * .45;
    ball.D = Math.max(6, Math.max(11, 19 - level * .6) * pf + (weak ? 3 : 0) - (inGreen ? 1 : 0));
    ball.arc = 1.35 - .55 * Math.min(1, pow);
    kp.KD = Math.max(9, (16 - level * .5) * (FU ? .85 : 1));
    if (ball.saved) kp.KD = Math.min(kp.KD, Math.max(5, Math.round(ball.D * .85)));
    kp.start = ball.saved ? Math.round(T0 + ball.D * .85 - kp.KD + 1) : Math.max(T0 - 6, T0 + Math.max(1, 8 - level) - (FU ? 3 : 0) + (joker ? 6 : 0) + K.start);
    kp.readYou = (pl.learned || pl.read) && pl.c === z.c;
    kp.wrongWay = pl.c !== 1 && z.c !== 1 && pl.c !== z.c;
    hist.push(z); if (hist.length > 6) hist.shift();
  }

  function resolve() {
    const k = ball.kind, sd = cond === 'sudden';
    ball.vx = 0; ball.vy = 0; msg2 = msg3 = '';
    if (k !== 'in' || ball.saved) {
      lives -= sd ? 2 : 1; streak = 0;
      if (k === 'over' || k === 'wide') {
        res = 'miss'; msg = k === 'over' ? 'OVER THE BAR!' : 'WIDE!'; beep('miss');
        ball.vx = (ball.tx < 240 ? -1 : 1) * (k === 'wide' ? 1.5 : .3); ball.vy = -1.5;
      } else if (k === 'post' || k === 'bar') {
        res = 'post'; msg = 'CLANG!'; msg2 = k === 'bar' ? 'OFF THE BAR!' : 'OFF THE POST!';
        beep('clang'); setTimeout(() => beep('miss'), 350); shake = 6;
        ball.vx = k === 'bar' ? (Math.random() - .5) * 1.5 : ball.side * 1.5;
        ball.vy = k === 'bar' ? -3.2 : -1.6;
      } else {
        res = 'save'; msg = ['SAVED!', 'WHAT A SAVE!', 'DENIED!'][Math.random() * 3 | 0];
        if (kp.readYou) msg3 = 'SHE READ YOU!';
      }
      if (joker && !msg3) msg3 = 'OLIVIA SAYS: UNLUCKY!';
      if (sd) msg2 = (msg2 ? msg2 + '  ' : '') + '-2 LIVES!';
    } else {
      res = 'goal'; streak++; const m = mult();
      const cs = [[GX, GY, 1.5], [GX + GW, GY, 1.5], [GX, GROUND, 1.2], [GX + GW, GROUND, 1.2]];
      let place = 1, top = false;
      cs.forEach(([cx, cy, w]) => {
        const c = Math.max(0, 1 - Math.hypot(ball.tx - cx, ball.ty - cy) / 90);
        if (1 + c * w > place) { place = 1 + c * w; top = cy === GY && c > .7; }
      });
      let pts = 100 * level * place + (ball.green ? 50 * level : 0) + (cond ? 100 * level : 0);
      pts *= m * (sd ? 3 : 1);
      if (joker) { pts *= 2; jbonus = Math.max(500, 250 * level); pts += jbonus; }
      pts = Math.round(pts / 10) * 10;
      const ri = RIVALS.indexOf(loadout.keeper);
      if (ri >= 0 && !ksave.beaten[loadout.keeper]) {
        ksave.beaten[loadout.keeper] = true; lsSet('keeper', ksave);
        rivalBonus = RIVAL_BONUS[ri]; setTimeout(() => beep('fanfare'), 600);
      }
      score += pts + rivalBonus; addCareer(pts + rivalBonus);
      msg = ball.postIn ? 'IN OFF THE POST!' : 'GOAL!'; msg2 = '+' + pts;
      const tags = [];
      if (top) tags.push('TOP BINS!'); else if (place > 1.6) tags.push('CORNER!');
      if (kp.wrongWay) tags.push('WRONG WAY!');
      if (cond) tags.push('PRESSURE BONUS');
      if (sd) tags.push('x3');
      if (m > 1) tags.push('STREAK x' + m);
      if (joker) tags.push('JOKER x2');
      if (streak === 5) tags.push('ON FIRE!');
      msg3 = tags.join('  ');
      if (ball.postIn) beep('clang');
      beep('goal'); flash = 20; shake = 6;
    }
    st = 'result'; t = 0;
  }

  function after() {
    if (res === 'goal') { level++; nextKick(true); beep('whistle'); return; }
    if (lives <= 0) {
      lives = 0; cond = null; rain = [];
      if (score > 0) { st = 'enter'; beep('hi'); }
      else { st = 'over'; beep('over'); }
      t = 0;
    } else nextKick(false);
  }

  function saveLocal(n) {
    hs.push({ n, s: score, l: level }); hs.sort((a, b) => b.s - a.s); hs = hs.slice(0, 10); lsSet('hs', hs);
  }

  function updateBall() {
    if (st === 'run') {
      if (t === T0) { beep('kick'); shake = 3; }
      if (t >= T0 && !ball.hit) {
        const p = Math.min(1, (t - T0) / ball.D), e = 1 - Math.pow(1 - p, 1.6);
        if (ball.saved && p >= .85) {
          ball.hit = true;
          ball.tx = ball.x + (ball.x < 240 ? -1 : 1) * (60 + Math.random() * 60);
          ball.ty = GY - 30 - Math.random() * 20;
          resolve(); beep('save');
        } else {
          ball.x = ball.sx + (ball.tx - ball.sx) * e - (ball.drift || 0) * (e - e * e) * 1.6;
          ball.y = ball.sy + (ball.ty - ball.sy) * e - Math.sin(p * Math.PI) * (ball.ty < GY + 40 ? 40 : 18) * (ball.arc || 1);
          ball.s = 1 - e * .5; ball.ang += .5;
          if (p >= 1) resolve();
        }
      }
    }
    if (st === 'result') {
      if (res === 'save') { ball.x += (ball.tx - ball.x) * .07; ball.y += (ball.ty - ball.y) * .07; ball.ang += .3; ball.s = Math.max(.35, ball.s - .004); }
      else if (res === 'goal') { ball.vy = (ball.vy || 0) + .25; ball.y = Math.min(GROUND - 4, ball.y + ball.vy); ball.ang += .05; }
      else if (res === 'post') {
        ball.vy += .18; ball.x += ball.vx; ball.y += ball.vy; ball.s = Math.min(1, ball.s + .008); ball.ang -= .4;
        const fl = GROUND + 70 + ball.s * 40; if (ball.y > fl) { ball.y = fl; ball.vy *= -.5; }
      } else { ball.x += ball.vx; ball.y += ball.vy; ball.s = Math.max(.3, ball.s - .006); ball.ang += .3; }
    }
  }

  function tickAim(held) {
    if (st !== 'aim') return;
    const sp = 3;
    if (held.l) aim.tx -= sp; if (held.r) aim.tx += sp; if (held.u) aim.ty -= sp; if (held.d) aim.ty += sp;
    clampAim();
    let A1 = Math.min(14, 1.5 + level * .9); if (cond === 'crowd') A1 *= 1.8;
    aim.x = aim.tx + Math.sin(t * .045) * A1 + Math.sin(t * .13 + 1) * A1 * .35;
    aim.y = aim.ty + Math.cos(t * .037) * A1 * .7 + Math.sin(t * .11) * A1 * .25;
    if (cond === 'crowd') { aim.x += (Math.random() - .5) * 3; aim.y += (Math.random() - .5) * 3; }
  }
  function tickPower() {
    if (st !== 'power') return;
    let sp = Math.min(.06, .025 + level * .004); if (cond === 'rain') sp *= 1.35;
    pow += pdir * sp + (cond === 'rain' ? (Math.random() - .5) * .02 : 0);
    if (pow > 1) { pow = 1; pdir = -1; } if (pow < 0) { pow = 0; pdir = 1; }
  }
  function clampAim() {
    aim.tx = Math.max(GX - 40, Math.min(GX + GW + 40, aim.tx));
    aim.ty = Math.max(GY - 35, Math.min(GROUND - 4, aim.ty));
  }
  function setAim(x, y, touch) { aim.tx = x; aim.ty = y - (touch ? 28 : 0); clampAim(); }

  function tick(held) {
    t++;
    if (flash > 0) flash--;
    if (shake > 0) { shake *= .85; if (shake < .3) shake = 0; }
    if (st === 'title' && t > 480 && !pops.length) { st = 'table'; t = 0; }
    if (st === 'table' && t > 600) { st = 'title'; t = 0; }
    if (st === 'announce' && t > 220) startAim();
    if (st === 'joker' && t >= JEND) endJoker();
    if (st === 'result' && t > 170) after();
    tickAim(held || {});
    tickPower();
    updateBall();
    if (pops.length) { pops[0].t++; if (pops[0].t > 170) pops.shift(); }
    if (cond === 'rain') rain.forEach(r => { r.y += r.v; r.x -= r.v * .3; if (r.y > 360) { r.y = -10; r.x = Math.random() * 520; } });
  }

  function equip(it) {
    if (!unlocked(it)) return { ok: false, msg: 'Locked. Score ' + it.need + ' career pts.' };
    if (it.type === 'mascot') return { ok: true, msg: 'Olivia: joker at a pressure kick.' };
    if (it.type === 'keeper') {
      loadout.keeper = it.id; lsSet('locker', loadout);
      return { ok: true, msg: 'You face ' + KEEPERS[it.id].name + ': ' + KEEPERS[it.id].blurb };
    }
    loadout[it.type] = it.id; lsSet('locker', loadout);
    return { ok: true, msg: it.name + ' equipped.' };
  }

  function toggleMute() { muted = !muted; lsSet('mute', muted); return muted; }

  return {
    get state() {
      return {
        st, level, score, lives, pow, pdir, t, msg, msg2, msg3, res, aim, kp, ball,
        joker, jokerUsed, jbonus, rivalBonus, streak, cond, wind, rain, loadout, career,
        muted, hs, gb, board, pops, flash, shake, ksave, ITEMS, sweet: sweet(),
        night: isNight(), keeper: KP(), keeperName: KN(), olivia: hasOlivia()
      };
    },
    dbg,
    tick, newGame, lockAim, shoot, startAim, playJoker, endJoker, after, setAim, clampAim,
    jokerAvail, hasOlivia, unlocked, equip, toggleMute, saveLocal, sendEntry, refreshGlobal,
    setBoard(b) { board = b; if (b === 'world') refreshGlobal(); },
    setState(s) { st = s; t = 0; },
    skipJoker() { if (st === 'joker' && t > 30 && t < JW3) t = JW3; },
    continueResult() { if (st === 'result' && t > 40) after(); },
    continueOver() { if (st === 'over') { st = 'table'; t = 0; } },
    finishLocal(n) { gb.sub = 'local'; gb.mine = { n, s: score }; board = 'mine'; saveLocal(n); st = 'table'; t = 0; },
    finishEntry(n, email) { sendEntry(n, email, score, level); board = 'world'; saveLocal(n); st = 'table'; t = 0; },
    sweet, mult, isNight, KN, KP
  };
}
