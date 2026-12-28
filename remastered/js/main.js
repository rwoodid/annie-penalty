import { createGame, nickClean, nickProblem, emailOk, compOpen, compText, lsGet, lsSet, COND } from './rules.js';
import { createAudio, haptic } from './audio.js';
import { createWorld } from './world.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');

function qualityGuess() {
  const forced = new URLSearchParams(location.search).get('q');
  if (forced === 'low' || forced === 'mid' || forced === 'high') return forced;
  const mem = navigator.deviceMemory || 4;
  const mobile = matchMedia('(pointer:coarse)').matches;
  if (mem <= 2) return 'low';
  if (mobile || mem <= 4) return 'mid';
  return 'high';
}

const audio = createAudio(() => game.state.muted);
const game = createGame({ sfx: new Proxy({}, { get: (_, k) => () => audio.sfx[k] && audio.sfx[k]() }) });
window.__annie = game;

let world = null;
let drag = false;
const held = {};
let lastLook = '';
let fpsN = 0, fpsT = performance.now(), quality = qualityGuess();

function show(id, on) { $(id).classList.toggle('on', !!on); }
function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('on'), 1800);
}

function fillKit() {
  const s = game.state;
  $('kitCareer').textContent = String(s.career);
  $('kitLook').textContent = (s.loadout.kit === 'away' ? 'Away' : 'Home') + ' · ' + s.loadout.ball;
  const groups = [
    ['Ball', s.ITEMS.filter(i => i.type === 'ball')],
    ['Kit / mascot', s.ITEMS.filter(i => i.type === 'kit' || i.type === 'mascot')],
    ['Boots', s.ITEMS.filter(i => i.type === 'boots')],
    ['Stadium', s.ITEMS.filter(i => i.type === 'stadium')],
    ['Keeper', s.ITEMS.filter(i => i.type === 'keeper')]
  ];
  $('kitGrid').innerHTML = groups.map(([name, items]) =>
    `<div class="kitrow"><h3>${name}</h3><div class="items">${items.map(it => {
      const un = game.unlocked(it);
      const on = it.type === 'mascot' ? un : s.loadout[it.type] === it.id;
      return `<button type="button" class="item${on ? ' on' : ''}${un ? '' : ' lock'}" data-id="${it.id}">${un ? it.name : it.need + ' pts'}</button>`;
    }).join('')}</div></div>`
  ).join('');
}

function fillBoard() {
  const s = game.state;
  const W = s.board === 'world';
  $('tabWorld').classList.toggle('on', W);
  $('tabMine').classList.toggle('on', !W);
  const live = W && s.gb.state === 'ok';
  const list = live ? s.gb.rows : s.hs;
  const note = W
    ? (s.gb.state === 'loading' ? (s.gb.rows.length ? 'Updating…' : 'Loading competition…')
      : s.gb.state === 'off' ? 'Competition table offline. Showing your scores.' : 'Competition top ten')
    : 'Your best on this device';
  const sub = {
    sending: 'Sending your entry…', fail: 'Could not send. Saved on this device.',
    rude: 'Nickname not allowed online. Saved on this device.',
    closed: 'Competition closed. Saved on this device.',
    fast: 'Too fast. Saved on this device.',
    email: 'Email not accepted. Saved on this device.',
    local: W ? '' : 'Saved on this device only (not entered).'
  }[s.gb.sub] || '';
  $('boardNote').textContent = sub || note;
  $('boardTable').innerHTML = list.length
    ? list.map((h, i) => `<tr><td>${i + 1}.</td><td>${String(h.n).slice(0, 12)}</td><td class="r">${h.s}</td><td class="r">Lv ${h.l}</td></tr>`).join('')
    : '<tr><td>No scores yet. Be the first.</td></tr>';
  $('compBoard').textContent = compText();
}

function syncUI() {
  const s = game.state;
  const playing = ['announce', 'aim', 'power', 'run', 'result', 'joker'].includes(s.st);
  $('hud').hidden = !playing;
  show('title', s.st === 'title');
  show('kit', s.st === 'locker');
  show('board', s.st === 'table');
  show('over', s.st === 'over');
  show('entry', s.st === 'enter');
  $('hudScore').textContent = String(s.score);
  $('hudLevel').textContent = 'LEVEL ' + s.level;
  $('hudVs').textContent = 'VS ' + s.keeperName;
  $('hudLives').textContent = '♥'.repeat(Math.max(0, s.lives));
  $('compTitle').textContent = compText();
  $('careerTitle').textContent = 'Career ' + s.career;
  $('mute').textContent = s.muted ? '×' : '♪';
  $('joker').classList.toggle('on', game.jokerAvail());
  $('powerWrap').classList.toggle('on', s.st === 'power');
  if (s.st === 'power') {
    $('powerFill').style.height = (s.pow * 100) + '%';
    const sw = s.sweet, top = 0.95, lo = top - sw;
    $('powerSweet').style.bottom = (lo * 100) + '%';
    $('powerSweet').style.height = (sw * 100) + '%';
  }
  const cross = $('cross');
  if ((s.st === 'aim' || s.st === 'power') && world) {
    const p = world.projectAim(s.st === 'power' ? s.aim.lx : s.aim.x, s.st === 'power' ? s.aim.ly : s.aim.y);
    cross.classList.add('on'); cross.classList.toggle('lock', s.st === 'power');
    cross.style.left = p.x + 'px'; cross.style.top = p.y + 'px';
  } else cross.classList.remove('on');

  const prompt = $('prompt');
  if (s.st === 'aim') { prompt.textContent = 'Drag to aim, lift to lock'; prompt.classList.add('on'); }
  else if (s.st === 'power') { prompt.textContent = 'Tap in the green'; prompt.classList.add('on'); }
  else if (s.st === 'announce') { prompt.textContent = s.t > 20 ? 'Tap when ready' : 'Get ready…'; prompt.classList.add('on'); }
  else if (s.st === 'result' && s.t > 40) { prompt.textContent = s.res === 'goal' ? 'Tap for the next level' : (s.lives > 0 ? 'Tap to try again' : 'Tap to continue'); prompt.classList.add('on'); }
  else prompt.classList.remove('on');

  const ban = $('banner');
  if (s.st === 'announce' && s.cond) {
    $('banK').textContent = 'PRESSURE MOMENT';
    $('banB').textContent = COND[s.cond].n;
    $('banS').textContent = COND[s.cond].d + (s.cond === 'wind' ? ' Strength ' + Math.abs(s.wind) + '.' : '');
    ban.classList.add('show');
  } else if (s.st === 'result') {
    $('banK').textContent = s.msg3 || '';
    $('banB').textContent = s.msg;
    $('banS').textContent = [s.msg2, s.rivalBonus ? 'Rival beaten +' + s.rivalBonus : '', s.jbonus ? 'Joker bonus +' + s.jbonus : ''].filter(Boolean).join(' · ');
    ban.classList.add('show');
  } else if (s.st === 'joker') {
    $('banK').textContent = 'JOKER PLAYED';
    $('banB').textContent = 'Olivia';
    $('banS').textContent = s.keeperName + ' is rattled. Goal pays x2.';
    ban.classList.add('show');
  } else ban.classList.remove('show');

  if (s.st === 'locker') fillKit();
  if (s.st === 'table') {
    if (!s.gb.inT) { s.gb.inT = 1; game.refreshGlobal(); }
    fillBoard();
  }
  if (s.st === 'over') $('overText').textContent = 'Final score ' + s.score + '. Reached level ' + s.level + '. Career pts ' + s.career + '.';
  if (s.st === 'enter' && $('entry').dataset.opened !== '1') {
    $('entry').dataset.opened = '1';
    $('entScore').textContent = 'You scored ' + s.score + ' (level ' + s.level + ')';
    $('nick').value = lsGet('nick', '') || '';
    $('s1').hidden = false; $('s2').hidden = true;
  }
  if (s.st !== 'enter') $('entry').dataset.opened = '0';

  const look = JSON.stringify([s.loadout, s.keeperName]);
  if (world && look !== lastLook) { lastLook = look; world.refreshLooks(s.loadout, s.loadout.keeper); }

  audio.setMuted(s.muted);
  audio.setMood(playing ? 'play' : 'menu');
  audio.tick(s.cond === 'crowd' && playing);
}

function pointerAim(e, touch) {
  if (!world) return;
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
  // map screen to v1 aim space via a simple goal-plane approximation
  const nx = (x / rect.width - 0.5) * 2;
  const ny = y / rect.height;
  const ax = 240 + nx * 150;
  const ay = 60 + ny * 130;
  game.setAim(ax, ay, touch);
}

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  const s = game.state;
  if (s.st === 'aim') {
    drag = e.pointerType !== 'mouse';
    pointerAim(e, e.pointerType !== 'mouse');
    if (e.pointerType === 'mouse') game.lockAim();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  } else if (s.st === 'power') game.shoot();
  else if (s.st === 'announce' && s.t > 20) game.startAim();
  else if (s.st === 'joker') game.skipJoker();
  else if (s.st === 'result') game.continueResult();
});
canvas.addEventListener('pointermove', (e) => {
  if (game.state.st === 'aim' && (e.pointerType === 'mouse' || drag)) pointerAim(e, e.pointerType !== 'mouse');
});
canvas.addEventListener('pointerup', () => {
  if (game.state.st === 'aim' && drag) { drag = false; game.lockAim(); }
});

$('playBtn').onclick = () => { audio.unlock(); game.newGame(); haptic('kick'); };
$('kitBtn').onclick = () => game.setState('locker');
$('kitBack').onclick = () => game.setState('title');
$('boardPlay').onclick = () => game.newGame();
$('boardKit').onclick = () => game.setState('locker');
$('overBtn').onclick = () => game.continueOver();
$('mute').onclick = () => { game.toggleMute(); audio.setMuted(game.state.muted); };
$('joker').onclick = () => game.playJoker();
$('tabWorld').onclick = () => game.setBoard('world');
$('tabMine').onclick = () => game.setBoard('mine');
$('kitGrid').onclick = (e) => {
  const btn = e.target.closest('.item'); if (!btn) return;
  const it = game.state.ITEMS.find(i => i.id === btn.dataset.id);
  const r = game.equip(it); toast(r.msg); fillKit();
};
$('s1').onsubmit = (e) => {
  e.preventDefault();
  const n = nickClean($('nick').value), pr = nickProblem(n);
  if (pr) { $('err1').textContent = pr; return; }
  $('nick').value = n; lsSet('nick', n);
  const open = compOpen();
  $('s1').hidden = true; $('s2').hidden = false;
  $('s2h').textContent = open ? 'ENTER THE COMPETITION?' : 'COMPETITION CLOSED';
  $('s2sc').textContent = n + ' · ' + game.state.score + ' pts';
  $('s2open').hidden = !open; $('s2closed').hidden = open;
  $('enterBtn').hidden = !open;
  $('skip').textContent = open ? 'No thanks, just save' : 'Save my score';
};
$('s2').onsubmit = (e) => {
  e.preventDefault();
  const n = nickClean($('nick').value);
  const em = $('email').value.trim().toLowerCase();
  if (!compOpen()) { $('err2').textContent = 'Sorry, the competition has closed.'; return; }
  if (!emailOk(em)) { $('err2').textContent = 'Please check the email address.'; return; }
  if (!$('consent').checked) { $('err2').textContent = 'Please tick the box to agree.'; return; }
  game.finishEntry(n, em);
};
$('skip').onclick = () => game.finishLocal(nickClean($('nick').value));
$('nick').oninput = () => { $('err1').textContent = ''; };
function openRules(e) { e.preventDefault(); show('rules', true); }
$('rulesLink').onclick = openRules; $('rulesLink2').onclick = openRules;
$('rulesClose').onclick = () => show('rules', false);

addEventListener('keydown', (e) => {
  audio.unlock();
  const k = e.key.toLowerCase();
  if (game.state.st === 'enter') return;
  if (k === 'm') { game.toggleMute(); return; }
  if (k === 'l' && (game.state.st === 'title' || game.state.st === 'table' || game.state.st === 'locker')) {
    game.setState(game.state.st === 'locker' ? 'title' : 'locker'); return;
  }
  if (game.state.st === 'table' && (k === 'g' || k === 'tab')) { e.preventDefault(); game.setBoard(game.state.board === 'world' ? 'mine' : 'world'); return; }
  if (k === 'j' && game.jokerAvail()) { game.playJoker(); return; }
  const dir = { arrowleft: 'l', a: 'l', arrowright: 'r', d: 'r', arrowup: 'u', w: 'u', arrowdown: 'd', s: 'd' }[k];
  if (dir) { held[dir] = true; e.preventDefault(); }
  if (k === ' ' || k === 'enter') {
    e.preventDefault();
    const st = game.state.st;
    if (st === 'title' || st === 'table') game.newGame();
    else if (st === 'over') game.continueOver();
    else if (st === 'announce' && game.state.t > 20) game.startAim();
    else if (st === 'aim') game.lockAim();
    else if (st === 'power') game.shoot();
    else if (st === 'result') game.continueResult();
    else if (st === 'joker') game.skipJoker();
  }
});
addEventListener('keyup', (e) => {
  const dir = { arrowleft: 'l', a: 'l', arrowright: 'r', d: 'r', arrowup: 'u', w: 'u', arrowdown: 'd', s: 'd' }[e.key.toLowerCase()];
  if (dir) held[dir] = false;
});

async function boot() {
  $('bar').firstElementChild.style.width = '20%';
  try {
    world = await createWorld(canvas, { quality, loadout: game.state.loadout, keeper: game.state.loadout.keeper });
    window.__world = world;
  } catch (err) {
    console.error(err);
    if (quality !== 'low') {
      quality = 'low';
      world = await createWorld(canvas, { quality, loadout: game.state.loadout, keeper: game.state.loadout.keeper });
      window.__world = world;
    } else {
      $('load').querySelector('p').textContent = 'Could not start the 3D stadium on this device.';
      return;
    }
  }
  $('bar').firstElementChild.style.width = '100%';
  $('load').style.display = 'none';
  addEventListener('resize', () => world.resize());

  let acc = 0, last = performance.now();
  function frame() {
    const stamp = performance.now();
    const dt = Math.min(0.05, Math.max(0, (stamp - last) / 1000));
    last = stamp;
    acc += dt;
    const slow = game.state.st === 'result' && game.state.res === 'goal' && game.state.t < 70;
    const step = slow ? 1 / 28 : 1 / 60;
    while (acc >= step) { game.tick(held); acc -= step; }
    world.render(game.state);
    syncUI();
    fpsN++;
    if (stamp - fpsT > 2000) {
      const fps = fpsN * 1000 / (stamp - fpsT);
      if (fps < 40 && quality !== 'low') { quality = 'low'; }
      fpsN = 0; fpsT = stamp;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
boot();
