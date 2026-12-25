export function createAudio(isMuted) {
  let ac = null, master = null, crowd = null, musicTimer = null, step = 0, next = 0, mood = 'menu';

  function au() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      master = ac.createGain();
      master.gain.value = isMuted() ? 0 : 0.85;
      master.connect(ac.destination);
    }
    if (ac.state !== 'running') ac.resume();
  }
  ['touchend', 'pointerup', 'click'].forEach(ev => addEventListener(ev, () => au(), { passive: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ac && ac.state !== 'running') ac.resume(); });

  function envGain(t, a, d, v) {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    g.connect(master);
    return g;
  }
  function tone(f, d, type = 'sine', v = 0.12, t0 = 0, slide = 0) {
    if (!ac) return;
    const t = ac.currentTime + t0, o = ac.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + d);
    o.connect(envGain(t, 0.01, d, v));
    o.start(t); o.stop(t + d + 0.03);
  }
  function noise(d, v = 0.12, t0 = 0, hp = 800, type = 'bandpass') {
    if (!ac) return;
    const t = ac.currentTime + t0;
    const buf = ac.createBuffer(1, ac.sampleRate * d, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = hp;
    src.connect(f); f.connect(envGain(t, 0.005, d, v));
    src.start(t); src.stop(t + d + 0.02);
  }

  function crowdLoop(on) {
    if (!ac) return;
    if (on && !crowd) {
      const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 650; f.Q.value = 0.5;
      const g = ac.createGain(); g.gain.value = 0.07;
      src.connect(f); f.connect(g); g.connect(master); src.start();
      crowd = { src, g };
    } else if (!on && crowd) { try { crowd.src.stop(); } catch (e) {} crowd = null; }
  }

  function scheduleMusic() {
    if (!ac || isMuted()) return;
    if (next < ac.currentTime) next = ac.currentTime + 0.02;
    const bpm = mood === 'play' ? 92 : 78;
    const dt = 60 / bpm / 2;
    while (next < ac.currentTime + 0.18) {
      const i = step % 8;
      if (i === 0 || i === 4) tone(mood === 'play' ? 55 : 49, 0.28, 'sine', 0.05, next - ac.currentTime);
      if (i === 2 || i === 6) tone(mood === 'play' ? 82 : 73, 0.18, 'triangle', 0.03, next - ac.currentTime);
      if (mood === 'play' && (i === 0 || i === 3 || i === 6)) noise(0.04, 0.03, next - ac.currentTime, 4000, 'highpass');
      next += dt; step++;
    }
  }

  const sfx = {
    blip: () => { au(); tone(720, 0.06, 'sine', 0.06); },
    select: () => { au(); tone(520, 0.07, 'sine', 0.07); tone(780, 0.08, 'sine', 0.05, 0.05); },
    whistle: () => { au(); tone(2100, 0.12, 'square', 0.04); tone(2100, 0.28, 'square', 0.035, 0.16); },
    kick: () => { au(); tone(140, 0.14, 'sine', 0.28, 0, 50); noise(0.08, 0.22, 0, 280); },
    goal: () => {
      au();
      [392, 494, 587, 784].forEach((f, i) => tone(f, 0.16, 'triangle', 0.08, i * 0.07));
      noise(1.1, 0.16, 0.05, 900);
      if (crowd) crowd.g.gain.setTargetAtTime(0.16, ac.currentTime, 0.05);
      setTimeout(() => { if (crowd) crowd.g.gain.setTargetAtTime(0.07, ac.currentTime, 0.4); }, 900);
    },
    save: () => { au(); noise(0.12, 0.2, 0, 500); tone(180, 0.2, 'sine', 0.1, 0, 80); },
    miss: () => { au(); [330, 294, 262].forEach((f, i) => tone(f, 0.18, 'sine', 0.07, i * 0.14)); },
    clang: () => { au(); tone(1480, 0.28, 'triangle', 0.08); tone(2230, 0.22, 'sine', 0.05); noise(0.12, 0.1, 0, 2800); },
    over: () => { au(); [330, 294, 247, 196].forEach((f, i) => tone(f, 0.28, 'sine', 0.07, i * 0.18)); },
    hi: () => { au(); [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'triangle', 0.07, i * 0.08)); },
    alarm: () => { au(); tone(660, 0.12, 'square', 0.04); tone(520, 0.12, 'square', 0.04, 0.16); },
    joker: () => { au(); [523, 659, 784, 988].forEach((f, i) => tone(f, 0.12, 'triangle', 0.07, i * 0.08)); },
    fanfare: () => { au(); [392, 494, 587, 784, 988].forEach((f, i) => tone(f, 0.14, 'triangle', 0.07, i * 0.08)); }
  };

  return {
    unlock: au,
    sfx,
    setMuted(m) { if (master && ac) master.gain.setValueAtTime(m ? 0 : 0.85, ac.currentTime); },
    setMood(m) { mood = m; },
    tick(playCrowd) {
      if (!ac) return;
      crowdLoop(!!playCrowd);
      if (!musicTimer) { next = ac.currentTime + 0.05; musicTimer = 1; }
      scheduleMusic();
    }
  };
}

export function haptic(kind) {
  try {
    if (!navigator.vibrate) return;
    if (kind === 'kick') navigator.vibrate(18);
    else if (kind === 'goal') navigator.vibrate([20, 40, 30]);
    else if (kind === 'save' || kind === 'miss') navigator.vibrate(28);
    else navigator.vibrate(10);
  } catch (e) {}
}
