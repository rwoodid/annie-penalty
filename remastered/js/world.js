import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GX, GY, GW, GH, GROUND } from './rules.js';
import { loadActors, playAction, updatePerson } from './actors.js';

export function aimToWorld(ax, ay) {
  const x = ((ax - 240) / GW) * 7.32;
  const y = ((GROUND - ay) / GH) * 2.44;
  return new THREE.Vector3(x, Math.max(0.08, y), 0);
}

function visualDiveStart(state) {
  const raw = (state.kp && state.kp.start) || 20;
  // Unsaved dives wait until the ball is already at the goal, then the keeper
  // launches and hangs. Start the visible dive just after the strike instead.
  if (state.ball && state.ball.saved) return raw;
  return Math.min(raw, 28);
}

function ballHasArrived(state, ball) {
  if (!state.ball || state.st !== 'run' || state.t <= 26) return false;
  const flight = Math.max(1, state.ball.D || 12);
  if (state.ball.saved) {
    const jumping = state.kp && (state.kp.mode === 'jump' || !state.kp.dir);
    // A high save was still hanging after the ball reached the gloves.
    if (jumping && ball.position.z <= 1.25) return true;
    return state.t > 26 + flight * 0.85;
  }
  return ball.position.z <= 1.15 || state.t >= 26 + flight - 1;
}

function groundKeeper(keeper, allowAir) {
  keeper.updateMatrixWorld(true);
  if (keeper.userData.root) keeper.userData.root.updateMatrixWorld(true);
  let minY = Infinity;
  const v = new THREE.Vector3();
  keeper.traverse(obj => {
    if (!obj.isSkinnedMesh || !obj.skeleton) return;
    obj.skeleton.update();
    const pos = obj.geometry.attributes.position;
    const step = Math.max(1, Math.floor(pos.count / 2400));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i);
      obj.applyBoneTransform(i, v);
      obj.localToWorld(v);
      if (v.y < minY) minY = v.y;
    }
  });
  if (!Number.isFinite(minY)) return;
  if (minY < 0.012) keeper.position.y += 0.012 - minY;
  else if (allowAir === 'dive') { /* keep the reach in the air until the ball arrives */ }
  else if (!allowAir && minY > 0.020) keeper.position.y -= minY - 0.014;
  else if (allowAir && minY > 0.055) keeper.position.y -= minY - 0.04;
  keeper.updateMatrixWorld(true);
}

function grassTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 1024;
  const x = c.getContext('2d');
  for (let i = 0; i < 32; i++) {
    const y0 = i * 32;
    const g = x.createLinearGradient(0, y0, 0, y0 + 32);
    if (i % 2) {
      g.addColorStop(0, '#1b6e30');
      g.addColorStop(0.5, '#176328');
      g.addColorStop(1, '#1a6a2e');
    } else {
      g.addColorStop(0, '#249644');
      g.addColorStop(0.5, '#1f8a3c');
      g.addColorStop(1, '#228f40');
    }
    x.fillStyle = g;
    x.fillRect(0, y0, 1024, 32);
  }
  for (let i = 0; i < 28000; i++) {
    const n = Math.random();
    x.fillStyle = n > 0.66 ? 'rgba(210,230,140,0.07)' : n > 0.33 ? 'rgba(0,40,10,0.10)' : 'rgba(255,255,220,0.04)';
    x.fillRect(Math.random() * 1024, Math.random() * 1024, 1 + Math.random() * 2, 2 + Math.random() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(8, 12);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function skyTexture(night) {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 512;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 512);
  if (night) {
    g.addColorStop(0, '#03060e');
    g.addColorStop(0.35, '#071226');
    g.addColorStop(0.62, '#0d1d3a');
    g.addColorStop(0.84, '#163056');
    g.addColorStop(1, '#1d3d68');
  } else {
    g.addColorStop(0, '#4f8fd4');
    g.addColorStop(0.45, '#8ebce8');
    g.addColorStop(0.78, '#d5e6f4');
    g.addColorStop(1, '#eef4f8');
  }
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 512);
  if (night) {
    x.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 40; i++) x.fillRect((i * 17) % 32, (i * 29) % 220, 1, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function crowdAtlas() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#121826';
  x.fillRect(0, 0, 512, 256);
  const shirts = ['#d0122d', '#f2f2f4', '#1c2c4c', '#c9a227', '#245c38', '#8b1c2c', '#e8e0d0', '#2a3348'];
  const skins = ['#f0c7a4', '#c68642', '#8d5524', '#e0ac69', '#f1c27d'];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 28; col++) {
      const px = 8 + col * 18 + ((row % 2) * 6);
      const py = 10 + row * 30;
      x.fillStyle = skins[(row + col) % skins.length];
      x.beginPath(); x.arc(px + 6, py + 5, 4.2, 0, 7); x.fill();
      x.fillStyle = shirts[(row * 3 + col) % shirts.length];
      x.fillRect(px + 1, py + 10, 11, 14);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(16, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function personBillboard() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 64, 128);
  x.fillStyle = '#f0c7a4';
  x.beginPath(); x.arc(32, 22, 11, 0, 7); x.fill();
  x.fillStyle = '#ffffff';
  x.fillRect(16, 36, 32, 42);
  x.fillStyle = '#1a1a22';
  x.fillRect(18, 78, 12, 42);
  x.fillRect(34, 78, 12, 42);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function netTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(236,242,250,0.96)';
  x.lineWidth = 3.2;
  const s = 36;
  for (let row = -1; row < 18; row++) {
    for (let col = -1; col < 18; col++) {
      const cx = col * s * 1.5 + ((row & 1) ? s * 0.75 : 0);
      const cy = row * s * 0.86;
      x.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + i * Math.PI / 3;
        const px = cx + Math.cos(a) * s * 0.52;
        const py = cy + Math.sin(a) * s * 0.52;
        if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
      }
      x.closePath();
      x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function ballTexture(style) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  const face = style === 'gold' ? '#f0c94a' : style === 'fire' ? '#ff7a1a' : style === 'hivis' ? '#f5e000' : style === 'aerow' ? '#f4f4f6' : '#f4f6f8';
  x.fillStyle = face; x.fillRect(0, 0, 256, 256);
  x.fillStyle = style === 'retro' ? '#d22' : style === 'gold' ? '#b86e00' : '#151820';
  const pent = (px, py, r) => {
    x.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / 5;
      x.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r);
    }
    x.closePath(); x.fill();
  };
  pent(128, 128, 28);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + i * Math.PI * 2 / 5;
    pent(128 + Math.cos(a) * 78, 128 + Math.sin(a) * 78, 22);
  }
  if (style === 'retro') {
    x.fillStyle = '#24c'; x.fillRect(0, 40, 256, 28); x.fillRect(0, 180, 256, 28);
  }
  if (style === 'aerow' || style === 'hivis') {
    x.strokeStyle = '#2338D6'; x.lineWidth = 16; x.beginPath(); x.arc(128, 128, 70, 0, 7); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ledTexture(img, bg, fallback) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 128);
  if (img && img.complete && img.naturalWidth) {
    const h = 78, w = Math.min(460, h * (img.naturalWidth / img.naturalHeight));
    x.drawImage(img, (512 - w) / 2, (128 - h) / 2, w, h);
  } else {
    x.fillStyle = bg === '#ffffff' ? '#8b1c2c' : '#ffffff';
    x.font = 'bold 54px Arial';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(fallback, 256, 68);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function loadTexSafe(url) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = url;
  });
}

export async function createWorld(canvas, opts) {
  const quality = opts.quality || 'high';
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: quality !== 'low',
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, quality === 'low' ? 1 : quality === 'mid' ? 1.35 : 1.7));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  renderer.shadowMap.enabled = quality !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1d3a);
  scene.fog = new THREE.Fog(0x243e68, 42, 120);

  const skyMat = new THREE.MeshBasicMaterial({ map: skyTexture(true), side: THREE.BackSide, fog: false, depthWrite: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 20), skyMat);
  scene.add(sky);

  const camera = new THREE.PerspectiveCamera(58, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.08, 140);
  camera.position.set(0.55, 1.72, 15.4);
  camera.lookAt(0, 1.15, 1.2);

  const hemi = new THREE.HemisphereLight(0xe7f0ff, 0x2a3a28, 0.95);
  scene.add(hemi);
  const fill = new THREE.DirectionalLight(0xfff1d6, 0.55);
  fill.position.set(2.5, 4.5, 16);
  scene.add(fill);
  const sun = new THREE.DirectionalLight(0xfff4dc, 0.85);
  sun.position.set(-10, 22, 8);
  sun.castShadow = quality !== 'low';
  sun.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 48;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -10;
  sun.shadow.bias = -0.00025;
  sun.target.position.set(0, 0, 6);
  scene.add(sun, sun.target);

  const floods = [];
  const glowHeads = [];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.62, roughness: 0.32 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff1c2, emissiveIntensity: 2.4, roughness: 0.25 });
  [[-5.9, -4.8], [5.9, -4.8], [-6.4, 12.8], [6.4, 12.8]].forEach(([x, z]) => {
    const h = 9.6;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, h, 8), poleMat);
    pole.position.set(x, h / 2, z);
    pole.castShadow = true;
    scene.add(pole);
    const rig = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.34, 0.7), poleMat);
    rig.position.set(x, h, z);
    scene.add(rig);
    for (let row = 0; row < 2; row++) {
      for (let i = -2; i <= 2; i++) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.38, 0.16), headMat);
        lamp.position.set(x + i * 0.58, h - 0.35 - row * 0.48, z + (z < 0 ? 0.32 : -0.32));
        scene.add(lamp);
        glowHeads.push(lamp);
      }
    }
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1.6, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0.18, depthWrite: false })
    );
    halo.position.set(x, h - 0.4, z);
    scene.add(halo);
    glowHeads.push(halo);
    const spot = new THREE.SpotLight(0xfff1d0, 0, 55, 0.55, 0.42, 1.15);
    spot.position.set(x, h - 0.2, z);
    spot.target.position.set(x * 0.15, 0.2, 5.5);
    spot.castShadow = quality === 'high';
    if (spot.shadow) {
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.bias = -0.0002;
    }
    scene.add(spot, spot.target);
    floods.push(spot);
    const glow = new THREE.PointLight(0xffe2a8, 0, 16, 2);
    glow.position.set(x, h - 0.4, z);
    scene.add(glow);
    floods.push(glow);
  });

  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(68, 96),
    new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.94, metalness: 0 })
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  scene.add(pitch);

  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf4f7fb });
  function line(w, d, x, z) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.018, z);
    scene.add(m);
  }
  line(40.3, 0.12, 0, 0);
  line(0.12, 16.5, -20.15, 8.25);
  line(0.12, 16.5, 20.15, 8.25);
  line(40.3, 0.12, 0, 16.5);
  line(18.32, 0.12, 0, 5.5);
  line(0.12, 5.5, -9.16, 2.75);
  line(0.12, 5.5, 9.16, 2.75);
  const spotMark = new THREE.Mesh(new THREE.CircleGeometry(0.11, 18), lineMat);
  spotMark.rotation.x = -Math.PI / 2;
  spotMark.position.set(0, 0.02, 11);
  scene.add(spotMark);

  const postMat = new THREE.MeshStandardMaterial({ color: 0xf7f9fc, metalness: 0.28, roughness: 0.26 });
  const postG = new THREE.CylinderGeometry(0.06, 0.06, 2.44, 14);
  const leftP = new THREE.Mesh(postG, postMat); leftP.position.set(-3.66, 1.22, 0); leftP.castShadow = true;
  const rightP = new THREE.Mesh(postG, postMat); rightP.position.set(3.66, 1.22, 0); rightP.castShadow = true;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.44, 14), postMat);
  bar.rotation.z = Math.PI / 2; bar.position.set(0, 2.44, 0); bar.castShadow = true;
  scene.add(leftP, rightP, bar);
  const backL = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.1, 8), postMat);
  backL.position.set(-3.66, 1.05, -1.85); backL.rotation.x = 0.18;
  const backR = backL.clone(); backR.position.x = 3.66;
  scene.add(backL, backR);

  const net = buildGoalNet();
  scene.add(net.group);
  let ripple = 0, rippleX = 0, rippleY = 1.2;

  buildStands(scene, quality);
  buildDugouts(scene);

  const coe = await loadTexSafe('./assets/coe-capital.png');
  const pd = await loadTexSafe('./assets/prodirect.png');
  const ledMats = [
    new THREE.MeshStandardMaterial({ map: ledTexture(coe, '#ffffff', 'COE CAPITAL'), emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0.22, roughness: 0.35 }),
    new THREE.MeshStandardMaterial({ map: ledTexture(pd, '#070707', 'PRO:DIRECT'), emissive: 0xffffff, emissiveIntensity: 0.16, roughness: 0.35 })
  ];
  ledMats[0].emissiveMap = ledMats[0].map;
  ledMats[1].emissiveMap = ledMats[1].map;
  const boards = [];
  const boardSpots = [];
  boardSpots.push([-6.6, 0.48, -3.3, 0], [6.6, 0.48, -3.3, 0], [0, 0.48, -4.6, 0]);
  for (let i = 0; i < 5; i++) {
    boardSpots.push([-5.5, 0.48, 2.2 + i * 2.6, Math.PI / 2]);
    boardSpots.push([5.5, 0.48, 2.2 + i * 2.6, -Math.PI / 2]);
  }
  boardSpots.forEach((p, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.92, 0.1), ledMats[i % 2]);
    m.position.set(p[0], p[1], p[2]);
    m.rotation.y = p[3];
    scene.add(m);
    boards.push(m);
  });

  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, quality === 'low' ? 18 : 28, quality === 'low' ? 14 : 20),
    new THREE.MeshStandardMaterial({ map: ballTexture('classic'), roughness: 0.42, metalness: 0.04 })
  );
  ball.castShadow = quality !== 'low';
  ball.position.set(0, 0.11, 11);
  scene.add(ball);
  const ballShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.16, 18),
    new THREE.MeshBasicMaterial({ color: 0x081208, transparent: true, opacity: 0.38, depthWrite: false })
  );
  ballShadow.rotation.x = -Math.PI / 2;
  scene.add(ballShadow);

  const actors = await loadActors(quality);
  let annie = actors.makePerson('annie', opts.loadout, null);
  let keeper = actors.makePerson('keeper', opts.loadout, opts.keeper);
  let olivia = actors.makePerson('olivia', opts.loadout, null);
  annie.position.set(-0.55, 0, 12.15);
  keeper.position.set(0, 0, 0.42);
  olivia.position.set(-3.4, 0, 12.4);
    olivia.visible = false;
    scene.add(annie, keeper, olivia);
    keeper.userData.diveDir = 1;
  annie.rotation.y = Math.PI;
  keeper.rotation.y = 0;

  const blobMat = new THREE.MeshBasicMaterial({ color: 0x07140c, transparent: true, opacity: 0.34, depthWrite: false });
  const annieBlob = new THREE.Mesh(new THREE.CircleGeometry(0.38, 18), blobMat);
  const keeperBlob = new THREE.Mesh(new THREE.CircleGeometry(0.4, 18), blobMat);
  annieBlob.rotation.x = keeperBlob.rotation.x = -Math.PI / 2;
  scene.add(annieBlob, keeperBlob);

  let composer = null, bloom = null, bokeh = null;
  if (quality !== 'low') {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    if (quality === 'high') {
      bokeh = new BokehPass(scene, camera, { focus: 4.2, aperture: 0.00012, maxblur: 0.006 });
      composer.addPass(bokeh);
    }
    bloom = new UnrealBloomPass(new THREE.Vector2(canvas.clientWidth, canvas.clientHeight), 0.38, 0.55, 0.62);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }

  const cam = { mode: 'title', t: 0 };
  const clock = new THREE.Clock();
  const look = new THREE.Vector3();
  let nightOn = true;

  function applySky(night) {
    skyMat.map = skyTexture(night);
    skyMat.needsUpdate = true;
    scene.background = new THREE.Color(night ? 0x102044 : 0x8ebce8);
  }

  function setNight(on) {
    if (nightOn !== on) applySky(on);
    nightOn = on;
    scene.fog.color.set(on ? 0x1a3358 : 0xc5d7ea);
    scene.fog.near = on ? 26 : 36;
    scene.fog.far = on ? 88 : 120;
    hemi.intensity = on ? 0.62 : 0.9;
    hemi.color.set(on ? 0xc5dcff : 0xd7ecff);
    fill.intensity = on ? 0.7 : 0.35;
    sun.intensity = on ? 0.95 : 1.35;
    sun.color.set(on ? 0xfff1d2 : 0xfff4dc);
    floods.forEach(l => {
      if (l.isSpotLight) l.intensity = on ? 48 : 0;
      else l.intensity = on ? 1.8 : 0;
    });
    glowHeads.forEach(m => {
      if (m.material.emissive) m.material.emissiveIntensity = on ? 3.2 : 0.15;
      else m.material.opacity = on ? 0.22 : 0.02;
    });
    renderer.toneMappingExposure = on ? 1.12 : 1.0;
    if (bloom) bloom.strength = on ? 0.42 : 0.1;
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    camera.aspect = w / Math.max(1, h);
    camera.fov = camera.aspect < 0.8 ? 58 : 46;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (composer) composer.setSize(w, h);
    if (bokeh && bokeh.setSize) bokeh.setSize(w, h);
  }

  function refreshLooks(loadout, keeperId) {
    scene.remove(annie, keeper, olivia);
    annie = actors.makePerson('annie', loadout, null);
    keeper = actors.makePerson('keeper', loadout, keeperId);
    olivia = actors.makePerson('olivia', loadout, null);
    scene.add(annie, keeper, olivia);
    keeper.userData.diveDir = 1;
    annie.position.set(-0.55, 0, 12.15);
    keeper.position.set(0, 0, 0.42);
    olivia.position.set(-3.4, 0, 12.4);
    olivia.visible = false;
    annie.rotation.y = Math.PI;
    keeper.rotation.y = 0;
    annieBlob.position.set(annie.position.x, 0.025, annie.position.z);
    keeperBlob.position.set(keeper.position.x, 0.025, keeper.position.z);
    ball.material.map = ballTexture(loadout.ball);
    ball.material.needsUpdate = true;
  }

  function updateNet(dt, hit) {
    if (hit) { ripple = 1; rippleX = hit.x; rippleY = hit.y; }
    ripple = Math.max(0, ripple - dt * 1.15);
    net.ripple(ripple, rippleX, rippleY);
  }

  function placeBall(state) {
    const b = state.ball;
    const flying = state.st === 'result' || (state.st === 'run' && state.t > 26);
    if (flying) {
      const raw = state.st === 'run' ? Math.min(1, Math.max(0, (state.t - 26) / Math.max(1, b.D || 12))) : 1;
      // Rules catch a save at 85% of the flight. Finish the visible flight there
      // so the ball meets the gloves instead of stopping short of them.
      const p = state.st === 'run' && b.saved ? Math.min(1, raw / 0.85) : raw;
      const target = aimToWorld(b.tx || 240, b.ty || 115);
      const start = new THREE.Vector3(0, 0.11, 11);
      if (state.st === 'result' && state.res === 'goal') {
        ball.position.set(target.x, Math.max(0.12, target.y - Math.min(0.28, state.t * 0.01)), -0.55);
      } else if (state.st === 'result' && state.res === 'save') {
        const k = Math.min(1, state.t / 28);
        ball.position.lerpVectors(target, new THREE.Vector3(target.x + (target.x < 0 ? -1.2 : 1.2), 0.28, 1.5), k);
      } else if (state.st === 'result' && (state.res === 'post' || state.res === 'miss')) {
        ball.position.set(target.x + (b.vx || 0) * state.t * 0.04, Math.max(0.11, target.y + (b.vy || 0) * 0.02), state.res === 'miss' ? -1.2 : 0.35);
      } else {
        const e = 1 - Math.pow(1 - p, 1.55);
        ball.position.lerpVectors(start, target, e);
        const arc = Math.sin(p * Math.PI) * (0.28 + (b.arc || 1) * 0.48);
        ball.position.y += arc;
        const curl = ((b.tx || 240) - 240) / 260;
        ball.position.x += Math.sin(p * Math.PI) * curl * 0.5;
        ball.position.y -= p * p * 0.1;
      }
    } else {
      ball.position.set(0, 0.11, 11);
    }
    ball.rotation.x += 0.16;
    ball.rotation.z += 0.1;
    ballShadow.position.set(ball.position.x, 0.022, ball.position.z);
    const air = Math.max(0, ball.position.y - 0.11);
    ballShadow.scale.setScalar(1 + air * 0.35);
    ballShadow.material.opacity = 0.4 / (1 + air * 0.8);
  }

  function animateActors(state, dt) {
    const st = state.st;
    olivia.visible = !!(state.joker || st === 'joker' || (st === 'result' && state.res === 'goal' && state.t > 22));
    keeper.rotation.x = 0;
    keeper.rotation.z = 0;

    if (st === 'title' || st === 'table' || st === 'locker' || st === 'enter' || st === 'over') {
      annie.position.set(-0.15, 0, 12.35);
      annie.rotation.y = Math.PI * 0.96;
      playAction(annie, 'Idle');
      keeper.position.set(0, 0, 0.45);
      keeper.rotation.y = 0;
      playAction(keeper, 'Idle');
    } else if (st === 'joker') {
      const u = Math.min(1, state.t / 100);
      annie.position.set(-0.55 + u * 0.1, 0, 12.2);
      olivia.position.set(-2.4 + u * 1.2, 0, 12.3);
      playAction(annie, state.t < 100 ? 'Walk' : 'Ready');
      playAction(olivia, state.t < 150 ? 'Walk' : 'Idle');
      playAction(keeper, st === 'title' || st === 'table' || st === 'locker' ? 'Idle' : 'Ready');
    } else if (st === 'run') {
      const hop = state.t > 12 && state.t < 18 ? Math.sin(((state.t - 12) / 6) * Math.PI) * 0.07 : 0;
      const plantX = -0.16;
      const plantZ = 11.24;
      if (state.t < 12) {
        const u = state.t / 12;
        annie.position.set(-1.22 + u * 0.58, 0, 13.28 - u * 1.05);
        annie.rotation.y = Math.PI - 0.38 * (1 - u);
        playAction(annie, 'Run', 0.10);
      } else if (state.t < 22) {
        const u = (state.t - 12) / 10;
        const ease = u * u * (3 - 2 * u);
        annie.position.set(-0.64 + ease * (plantX + 0.64), hop, 12.23 + ease * (plantZ - 12.23));
        annie.rotation.y = Math.PI - 0.14 * (1 - ease);
        playAction(annie, 'Kick', 0);
      } else {
        const step = state.t > 26 ? Math.min(1, (state.t - 26) / 12) * 0.18 : 0;
        annie.position.set(plantX, 0, plantZ - step);
        annie.rotation.y = Math.PI;
        playAction(annie, 'Kick', 0);
      }
    } else if (st === 'result') {
      const step = Math.min(1, state.t / 12) * 0.16;
      annie.position.set(-0.16, 0, 11.24 - step);
      annie.rotation.y = Math.PI;
      if (state.t < 10) playAction(annie, 'Kick', 0);
      else playAction(annie, state.res === 'goal' ? 'Celebrate' : 'Sad', 0.12);
      if (state.res === 'goal' && state.t > 22) {
        const rush = Math.min(1, (state.t - 22) / 34);
        olivia.position.set(-3.2 + rush * 1.98, 0, 12.15 - rush * 1.12);
        olivia.rotation.y = Math.PI * 0.84;
        playAction(olivia, rush < 0.9 ? 'Run' : 'Celebrate', 0.12);
      }
    } else {
      annie.position.set(-0.42, 0, 12.2);
      annie.rotation.y = Math.PI;
      playAction(annie, 'Idle');
    }

    const tell = state.kp.tell || 0;
    if (st === 'aim' || st === 'power' || st === 'announce' || st === 'joker' || st === 'title' || st === 'table' || st === 'locker' || st === 'enter' || st === 'over') {
      keeper.position.set(st === 'title' || st === 'table' || st === 'locker' ? 0 : tell * 0.16 + Math.sin(state.t / 22) * 0.08, 0, 0.42);
      keeper.rotation.set(0, tell * 0.1, 0);
      playAction(keeper, st === 'title' || st === 'table' || st === 'locker' ? 'Idle' : 'Ready');
    } else if (st === 'run' || st === 'result') {
      const start = visualDiveStart(state);
      const kd = state.kp.KD || 12;
      const dir = state.kp.mode === 'jump' ? 0 : (state.kp.dir || 0);
      keeper.userData.diveDir = dir || keeper.userData.diveDir || 1;
      const side = keeper.userData.diveDir < 0 ? 'L' : 'R';
      if (st === 'run') {
        const u = Math.max(0, Math.min(1, (state.t - start) / kd));
        if (u <= 0) {
          const split = state.t >= 22 && state.t <= 26 ? Math.sin(((state.t - 22) / 4) * Math.PI) * 0.045 : 0;
          const bounce = split || (state.t > 16 ? Math.abs(Math.sin(state.t * 0.55)) * 0.016 : 0);
          const step = state.t > 23 && dir ? dir * Math.min(0.28, (state.t - 23) * 0.06) : 0;
          keeper.position.set(tell * 0.10 + step, bounce, 0.42);
          keeper.rotation.set(0, 0, 0);
          playAction(keeper, 'Ready');
        } else {
          const jumping = state.kp.mode === 'jump' || !dir;
          const aimY = aimToWorld(state.ball.tx || state.kp.tx || 240, state.ball.ty || 115).y;
          const low = !state.kp.high && aimY < 0.72;
          const clip = jumping ? 'DiveHigh' : state.kp.high ? (dir < 0 ? 'DiveHighL' : 'DiveHighR') : low ? (dir < 0 ? 'DiveLowL' : 'DiveLowR') : dir < 0 ? 'DiveL' : 'DiveR';
          playAction(keeper, clip, 0);
          const worldX = (((state.kp.tx || 240) - 240) / GW) * 7.32;
          const ballX = ((((state.ball.saved ? state.ball.tx : state.kp.tx) || 240) - 240) / GW) * 7.32;
          const tx = jumping
            ? THREE.MathUtils.clamp(worldX, -1.15, 1.15)
            : THREE.MathUtils.clamp(dir * Math.max(0.85, state.ball.saved ? Math.abs(ballX) - 0.68 : Math.abs(worldX)), -3.15, 3.15);
          const ease = 1 - Math.pow(1 - Math.min(1, u / 0.90), 1.25);
          keeper.position.x = THREE.MathUtils.lerp(jumping ? 0 : dir * 0.12, tx, ease);
          keeper.userData.catchX = tx;
          const target = aimToWorld(state.ball.tx || state.kp.tx || 240, state.ball.ty || 115);
          const reach = Math.max(0, target.y - 0.92);
          // Rise into the ball, then come down. Holding the peak until the dive
          // clock ran out left the keeper hanging with her feet off the turf.
          const catchAt = 26 + Math.max(1, state.ball.D || 12) * (state.ball.saved ? 0.85 : 1);
          const arrived = ballHasArrived(state, ball);
          const riseU = Math.max(0, Math.min(1, (state.t - start) / Math.max(1, catchAt - start)));
          const rise = riseU * riseU * (3 - 2 * riseU);
          const drop = arrived || state.t > catchAt ? 1 : 0;
          const air = rise * (1 - drop);
          // Keep a readable jump, but never launch the keeper after a ball that
          // is already over the bar or into a top corner she cannot reach.
          const peak = jumping
            ? Math.min(0.14, Math.max(0.05, reach * 0.08))
            : Math.min(state.kp.high ? 0.38 : 0.20, (state.kp.high ? 0.14 : 0.05) + reach * (state.kp.high ? 0.20 : 0.28));
          keeper.position.y = air * peak;
          keeper.position.z = 0.68 - u * 0.16;
          keeper.rotation.y = 0;
          keeper.rotation.x = state.kp.high ? -0.08 * u : 0.04 * u;
          keeper.rotation.z = 0;
          if (u >= 1 || arrived) {
            const landSide = keeper.userData.diveDir < 0 ? 'L' : 'R';
            playAction(keeper, 'Land' + landSide, 0.06);
            keeper.position.y = 0;
            keeper.rotation.x = 0;
          }
        }
      } else {
        const rawX = (((state.kp.tx || 240) - 240) / GW) * 7.32;
        const jumping = state.kp.mode === 'jump' || !dir;
        const diveSide = keeper.userData.diveDir || dir || 1;
        const fallback = jumping
          ? THREE.MathUtils.clamp(rawX, -1.15, 1.15)
          : THREE.MathUtils.clamp(diveSide * Math.max(0.85, Math.abs(rawX) || 1.4), -3.15, 3.15);
        // ball.tx is rewritten to the parry as the save resolves, so land where the dive finished.
        const tx = Number.isFinite(keeper.userData.catchX) ? keeper.userData.catchX : fallback;
        keeper.position.x = tx;
        keeper.position.z = 0.34;
        keeper.position.y = 0;
        keeper.rotation.x = 0;
        keeper.rotation.y = 0;
        keeper.rotation.z = 0;
        // Stay on the turf through the result banner, then get up and reset.
        if (state.t < 78) playAction(keeper, 'Land' + side, 0);
        else if (state.t < 118) playAction(keeper, 'GetUp' + side, 0.08);
        else playAction(keeper, 'Ready', 0.12);
      }
    }

    updatePerson(annie, dt);
    updatePerson(keeper, dt);
    if (olivia.visible) updatePerson(olivia, dt);
    keeper.updateMatrixWorld(true);
    if (annie.userData.current === 'Kick') {
      const kick = annie.userData.actions.Kick;
      const duration = kick.getClip().duration;
      const contact = 0.40 * duration;
      let clipT;
      if (st === 'run') {
        clipT = state.t <= 12 ? 0 : state.t < 26 ? ((state.t - 12) / 14) * contact : contact + (state.t - 26) / 22;
      } else {
        clipT = contact + 0.05 + state.t / 42;
      }
      kick.time = Math.min(duration, Math.max(0, clipT));
      kick.setEffectiveWeight(1);
      annie.userData.mixer.update(0);
    }
    if ((st === 'run' || st === 'result') && String(keeper.userData.current || '').startsWith('Dive')) {
      const dive = keeper.userData.actions[keeper.userData.current];
      if (dive) {
        const start = visualDiveStart(state);
        const kd = state.kp.KD || 12;
        const u = st === 'result' ? 1 : Math.max(0, Math.min(1, (state.t - start) / kd));
        dive.time = u * dive.getClip().duration;
        dive.setEffectiveWeight(1);
        keeper.userData.mixer.update(0);
      }
    }
    if (st === 'result') {
      const current = String(keeper.userData.current || '');
      const action = keeper.userData.actions[current];
      if (action && (current.startsWith('Land') || current.startsWith('GetUp'))) {
        const u = current.startsWith('Land') ? Math.min(1, state.t / 22) : Math.min(1, Math.max(0, (state.t - 78) / 40));
        action.time = u * action.getClip().duration;
        action.setEffectiveWeight(1);
        keeper.userData.mixer.update(0);
      }
    }
    const diveStart = visualDiveStart(state);
    const diveKd = state.kp.KD || 12;
    const arrived = ballHasArrived(state, ball);
    const diving = st === 'run' && !arrived && state.t >= diveStart && state.t < diveStart + diveKd;
    const diveU = diving ? Math.max(0, Math.min(1, (state.t - diveStart) / diveKd)) : 0;
    const catchAt = 26 + Math.max(1, (state.ball && state.ball.D) || 12) * (state.ball && state.ball.saved ? 0.85 : 1);
    const airborne = diving && diveU < 0.96 && state.t <= catchAt + 1;
    groundKeeper(keeper, airborne ? 'dive' : false);
    if (!airborne) groundKeeper(keeper, false);
    groundKeeper(annie, st === 'run' && state.t > 12 && state.t < 18);
    annieBlob.position.set(annie.position.x, 0.025, annie.position.z);
    keeperBlob.position.set(keeper.position.x, 0.025, keeper.position.z);
    const lying = st === 'result' && String(keeper.userData.current || '').startsWith('Land');
    if (lying && keeper.userData.bones && keeper.userData.bones.Hips) {
      const hips = keeper.userData.bones.Hips.getWorldPosition(new THREE.Vector3());
      const chest = keeper.userData.bones.Head.getWorldPosition(new THREE.Vector3());
      keeperBlob.position.set((hips.x + chest.x) * 0.5, 0.025, (hips.z + chest.z) * 0.5);
      keeperBlob.scale.set(1.8, 0.95, 1);
    } else {
      keeperBlob.scale.set(1, 1, 1);
    }
  }

  function updateCamera(state) {
    cam.t += 0.016;
    const portrait = camera.aspect < 0.85;
    if (state.st === 'title' || state.st === 'table' || state.st === 'locker' || state.st === 'enter' || state.st === 'over') {
      const a = cam.t * 0.08;
      camera.position.set(Math.sin(a) * 0.2, portrait ? 1.35 : 1.5, portrait ? 16.6 : 15.4);
      look.set(0, portrait ? 0.55 : 1.05, 2.2);
    } else if (state.st === 'result' && state.res === 'goal' && state.t < 18) {
      const side = ball.position.x >= 0 ? 1 : -1;
      camera.position.lerp(new THREE.Vector3(side * 3.8, portrait ? 1.22 : 1.32, 3.1), 0.12);
      look.set(ball.position.x * 0.25, Math.max(0.55, ball.position.y * 0.65), 0.1);
    } else if (state.st === 'result' && state.res === 'goal') {
      // Frame both players with the far stand, crowd and floodlights behind them.
      const centre = annie.position.x - (portrait ? 0.48 : 0.40);
      camera.position.lerp(new THREE.Vector3(centre, portrait ? 1.25 : 1.35, annie.position.z - (portrait ? 4.55 : 3.85)), 0.14);
      look.set(centre, portrait ? 1.52 : 1.48, annie.position.z);
    } else if (state.st === 'result' && state.res === 'save') {
      camera.position.lerp(new THREE.Vector3(keeper.position.x + (portrait ? 2.7 : 2.35), portrait ? 1.05 : 1.02, portrait ? 4.4 : 3.15), 0.12);
      look.set(keeper.position.x, 0.38, 0.28);
    } else if (state.st === 'result') {
      camera.position.lerp(new THREE.Vector3(1.4, 1.55, 13.6), 0.05);
      look.set(0, 1.1, 2);
    } else if (state.st === 'run' && state.t >= 32) {
      const focusX = keeper.position.x * 0.62 + ball.position.x * 0.38;
      camera.position.lerp(new THREE.Vector3(focusX + (portrait ? 2.85 : 2.35), portrait ? 1.28 : 1.22, portrait ? 6.15 : 4.55), 0.16);
      look.set(focusX, portrait ? 0.62 : 0.72, 0.32);
    } else if (state.st === 'run' && state.t >= 20) {
      camera.position.lerp(new THREE.Vector3(annie.position.x + 1.55, portrait ? 0.62 : 0.74, annie.position.z + 1.15), 0.22);
      look.set(-0.02, 0.18, 11.04);
    } else if (state.st === 'run') {
      camera.position.lerp(new THREE.Vector3(annie.position.x + 0.35, portrait ? 1.58 : 1.48, annie.position.z + 4.55), 0.18);
      look.set(annie.position.x * 0.2, 0.92, annie.position.z - 1.35);
    } else {
      camera.position.lerp(new THREE.Vector3(annie.position.x + 0.82, portrait ? 1.48 : 1.46, annie.position.z + 3.45), 0.1);
      look.set(0.02, 1.28, 0.2);
    }
    if (bokeh) {
      const focusTarget = state.st === 'result' && state.res === 'goal' ? ball.position : annie.position;
      bokeh.uniforms.focus.value = camera.position.distanceTo(focusTarget);
    }
    if (state.shake) {
      camera.position.x += (Math.random() - 0.5) * state.shake * 0.025;
      camera.position.y += (Math.random() - 0.5) * state.shake * 0.016;
    }
    camera.lookAt(look);
  }

  function render(state) {
    const dt = Math.min(0.05, clock.getDelta());
    setNight(state.loadout.stadium !== 'day' || !!state.night);
    placeBall(state);
    animateActors(state, dt);
    if (state.st === 'result' && state.res === 'goal' && state.t < 3) updateNet(dt, { x: ball.position.x, y: ball.position.y });
    else updateNet(dt, null);
    const phase = ((performance.now() / 4200) | 0) % 2;
    boards.forEach((b, i) => { b.material = ledMats[(i + phase) % 2]; });
    updateCamera(state);
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  function projectAim(ax, ay) {
    const v = aimToWorld(ax, ay);
    v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * canvas.clientWidth, y: (-v.y * 0.5 + 0.5) * canvas.clientHeight };
  }

  resize();
  setNight(true);
  window.__three = { renderer, scene, camera, sky };
  return {
    render, resize, refreshLooks, projectAim, camera, renderer, setNight,
    get timeScale() { return 1; }
  };
}

function buildGoalNet() {
  const group = new THREE.Group();
  const tex = netTexture();
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.18,
    side: THREE.DoubleSide,
    roughness: 0.7,
    metalness: 0,
    depthWrite: false
  });
  const depth = 2.15;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(7.32, 2.44, 24, 12), mat.clone());
  back.material.map = tex.clone();
  back.material.map.repeat.set(7.4, 2.8);
  back.material.map.needsUpdate = true;
  back.position.set(0, 1.22, -depth);
  group.add(back);

  const roof = new THREE.Mesh(new THREE.PlaneGeometry(7.32, depth, 16, 8), mat.clone());
  roof.material.map = tex.clone();
  roof.material.map.repeat.set(7.4, 2.2);
  roof.rotation.x = Math.PI / 2;
  roof.position.set(0, 2.44, -depth / 2);
  group.add(roof);

  [-1, 1].forEach(side => {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(depth, 2.44, 8, 10), mat.clone());
    wall.material.map = tex.clone();
    wall.material.map.repeat.set(2.4, 2.8);
    wall.rotation.y = Math.PI / 2;
    wall.position.set(side * 3.66, 1.22, -depth / 2);
    group.add(wall);
  });

  const rest = back.geometry.attributes.position.array.slice();
  return {
    group,
    ripple(amount, hx, hy) {
      const pos = back.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2];
        const d = Math.hypot(x - hx, (y + 1.22) - hy);
        const push = Math.sin(d * 6.5 - amount * 10) * amount * Math.max(0, 1.15 - d) * 0.28;
        pos.setXYZ(i, x, y, z - Math.max(0, push));
      }
      pos.needsUpdate = true;
      back.geometry.computeVertexNormals();
    }
  };
}

function buildStands(scene, quality) {
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x9a1c2e, roughness: 0.72 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x243656, roughness: 0.78 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xc42338, roughness: 0.42 });
  const crowdMap = crowdAtlas();
  crowdMap.repeat.set(18, 3);

  function tierBlock(width, x, zFront, rows, depth, rise, yaw) {
    const group = new THREE.Group();
    for (let r = 0; r < rows; r++) {
      const y = 0.42 + r * rise;
      const z = -r * depth;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(width, 0.28, depth * 0.9), seatMat);
      seat.position.set(0, y, z);
      seat.receiveShadow = true;
      group.add(seat);
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(width * 0.99, rise + 0.15),
        new THREE.MeshStandardMaterial({ map: crowdMap, roughness: 0.86 })
      );
      face.position.set(0, y + rise * 0.55, z + depth * 0.42);
      group.add(face);
    }
    const backH = 0.42 + rows * rise + 1.6;
    const back = new THREE.Mesh(new THREE.BoxGeometry(width + 1.4, backH, 0.5), wallMat);
    back.position.set(0, backH * 0.5, -rows * depth - 0.2);
    group.add(back);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.1, 0.1), railMat);
    rail.position.set(0, 0.85, 0.4);
    group.add(rail);
    group.position.set(x, 0, zFront);
    group.rotation.y = yaw;
    scene.add(group);
    return { rows, depth, rise, zFront, group };
  }

  const back = tierBlock(54, 0, -7.4, 24, 0.78, 0.5, 0);
  tierBlock(36, -11.2, 8.6, 16, 0.76, 0.48, Math.PI / 2);
  tierBlock(36, 11.2, 8.6, 16, 0.76, 0.48, -Math.PI / 2);
  // Far end, behind the penalty spot, so the celebration close-up has stands behind the players.
  const far = tierBlock(46, 0, 18.0, 11, 0.65, 0.48, Math.PI);
  // This end faces away from the sun, so give its crowd even stadium lighting.
  const farMap = crowdAtlas();
  farMap.repeat.set(14, 0.25);
  const farCrowdMat = new THREE.MeshBasicMaterial({ map: farMap, color: 0xa5a5a5 });
  const farSeatMat = new THREE.MeshBasicMaterial({ color: 0x5c2630 });
  const farBackMat = new THREE.MeshBasicMaterial({ color: 0x8d1c2c });
  far.group.children.forEach((o, i) => {
    if (o.geometry.type === 'PlaneGeometry') o.material = farCrowdMat;
    else if (i < 22 && o.material === seatMat) o.material = farSeatMat;
    else if (o.material === wallMat) o.material = farBackMat;
  });
  const farLamp = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
  const farPole = new THREE.MeshBasicMaterial({ color: 0x77818e });
  [-2.85, 1.55].forEach(x => {
    const z = 18.3;
    const h = 7.15;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.11, h, 8), farPole);
    pole.position.set(x, h / 2, z);
    scene.add(pole);
    const rig = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.88, 0.22), farPole);
    rig.position.set(x, h - 0.25, z);
    scene.add(rig);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 4; col++) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.32, 0.08), farLamp);
        lamp.position.set(x - 0.57 + col * 0.38, h - 0.06 - row * 0.39, z - 0.14);
        scene.add(lamp);
      }
    }
  });
  const crown = new THREE.Mesh(
    new THREE.BoxGeometry(58, 1.1, 1.2),
    new THREE.MeshStandardMaterial({ color: 0x8d1c2c, roughness: 0.5 })
  );
  crown.position.set(0, 0.42 + back.rows * back.rise + 0.8, -7.4 - back.rows * back.depth);
  scene.add(crown);

  const count = quality === 'low' ? 700 : quality === 'mid' ? 1400 : 2200;
  const body = new THREE.CapsuleGeometry(0.13, 0.28, 3, 6);
  const crowd = new THREE.InstancedMesh(
    body,
    new THREE.MeshStandardMaterial({ roughness: 0.8 }),
    count
  );
  const heads = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.11, 6, 5),
    new THREE.MeshStandardMaterial({ roughness: 0.7 }),
    count
  );
  const dummy = new THREE.Object3D();
  const shirts = [0xd0122d, 0xf4f4f4, 0x1c2c4c, 0xc9a227, 0x245c38, 0x2a2a2a, 0x8b1c2c, 0xe8e0d0];
  const skins = [0xf0c7a4, 0xc68642, 0x8d5524, 0xe0ac69, 0xf1c27d];
  for (let i = 0; i < count; i++) {
    const side = i % 5;
    let x, y, z, yaw = 0;
    if (side < 3) {
      const row = (Math.random() * back.rows) | 0;
      x = (Math.random() - 0.5) * 48;
      y = 0.78 + row * back.rise;
      z = -6.95 - row * back.depth;
    } else {
      const row = (Math.random() * 16) | 0;
      const s = side === 3 ? -1 : 1;
      x = s * (9.3 + row * 0.78);
      y = 0.74 + row * 0.44;
      z = -5 + Math.random() * 28;
      yaw = s < 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    dummy.position.set(x, y, z);
    dummy.rotation.y = yaw;
    dummy.updateMatrix();
    crowd.setMatrixAt(i, dummy.matrix);
    crowd.setColorAt(i, new THREE.Color(shirts[i % shirts.length]));
    dummy.position.y = y + 0.32;
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);
    heads.setColorAt(i, new THREE.Color(skins[i % skins.length]));
  }
  crowd.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  scene.add(crowd, heads);

  // Separate audience for the far end keeps the other stands as full as before.
  const farCount = quality === 'low' ? 300 : 440;
  const farBody = new THREE.InstancedMesh(body, new THREE.MeshBasicMaterial({ color: 0xb8b8b8 }), farCount);
  const farHeads = new THREE.InstancedMesh(heads.geometry, new THREE.MeshBasicMaterial({ color: 0xb8b8b8 }), farCount);
  for (let i = 0; i < farCount; i++) {
    const row = i % far.rows;
    const col = Math.floor(i / far.rows);
    // Put half of the audience in the central section seen by the close-up camera.
    const central = col % 2 === 0;
    const width = central ? 14.0 : 44;
    const x = (central ? -0.65 : 0) + (Math.random() - 0.5) * width;
    const y = 0.84 + row * far.rise;
    const z = far.zFront - 0.02 + row * far.depth;
    dummy.rotation.set(0, Math.PI, 0);
    dummy.position.set(x, y, z);
    dummy.updateMatrix();
    farBody.setMatrixAt(i, dummy.matrix);
    farBody.setColorAt(i, new THREE.Color(shirts[(i + col) % shirts.length]));
    dummy.position.y = y + 0.32;
    dummy.updateMatrix();
    farHeads.setMatrixAt(i, dummy.matrix);
    farHeads.setColorAt(i, new THREE.Color(skins[(i + row) % skins.length]));
  }
  farBody.instanceMatrix.needsUpdate = true;
  farHeads.instanceMatrix.needsUpdate = true;
  scene.add(farBody, farHeads);
}

function buildDugouts(scene) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x141b28, roughness: 0.58 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8b1c2c, roughness: 0.45 });
  [-1, 1].forEach(side => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.15, 1.5), mat);
    box.position.set(side * 7.6, 0.58, 8.4);
    box.castShadow = true;
    scene.add(box);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.08, 1.7), roofMat);
    roof.position.set(side * 7.6, 1.22, 8.4);
    scene.add(roof);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 0.38), new THREE.MeshStandardMaterial({ color: 0x2a3344 }));
    bench.position.set(side * 7.6, 0.42, 7.95);
    scene.add(bench);
  });
}
