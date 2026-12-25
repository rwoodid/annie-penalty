import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GX, GY, GW, GH, GROUND } from './rules.js';
import {
  loadActors, setLocomotion, poseReady, poseKick, poseDive, poseCelebrate, poseSad, updatePerson
} from './actors.js';

export function aimToWorld(ax, ay) {
  const x = ((ax - 240) / GW) * 7.32;
  const y = ((GROUND - ay) / GH) * 2.44;
  return new THREE.Vector3(x, Math.max(0.08, y), 0);
}

function grassTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const x = c.getContext('2d');
  for (let i = 0; i < 16; i++) {
    x.fillStyle = i % 2 ? '#1f7a32' : '#18682a';
    x.fillRect(0, i * 32, 512, 32);
  }
  for (let i = 0; i < 9000; i++) {
    x.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,40,0,0.08)';
    x.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(8, 12);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ballTexture(style) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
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

function ledTexture(img, bg) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 128);
  if (img && img.complete && img.naturalWidth) {
    const h = 72, w = h * (img.naturalWidth / img.naturalHeight);
    x.drawImage(img, (512 - w) / 2, (128 - h) / 2, w, h);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function createWorld(canvas, opts) {
  const quality = opts.quality || 'high';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, quality === 'low' ? 1 : quality === 'mid' ? 1.4 : 1.75));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  renderer.shadowMap.enabled = quality !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8eafd4);
  scene.fog = new THREE.Fog(0xa9c0dc, 36, 120);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(90, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x8eafd4, side: THREE.BackSide, fog: false })
  );
  scene.add(sky);

  const camera = new THREE.PerspectiveCamera(50, canvas.clientWidth / canvas.clientHeight, 0.1, 160);
  camera.position.set(0.35, 1.9, 14.8);
  camera.lookAt(0, 1.15, 2);

  const hemi = new THREE.HemisphereLight(0xb9d4ff, 0x1a2a18, 0.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d2, 1.15);
  sun.position.set(-8, 18, 10);
  sun.castShadow = quality !== 'low';
  sun.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 50;
  sun.shadow.camera.left = -18; sun.shadow.camera.right = 18;
  sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -8;
  scene.add(sun);

  const floods = [];
  [[-16, 14, -6], [16, 14, -6], [-14, 13, 12], [14, 13, 12]].forEach(([x, y, z]) => {
    const l = new THREE.SpotLight(0xfff6dd, 0, 60, 0.55, 0.4, 1.2);
    l.position.set(x, y, z); l.target.position.set(0, 0, 4);
    l.castShadow = quality === 'high';
    scene.add(l, l.target); floods.push(l);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, y, 8), new THREE.MeshStandardMaterial({ color: 0x889099, metalness: 0.6, roughness: 0.35 }));
    pole.position.set(x, y / 2, z); scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.25, 0.5), new THREE.MeshStandardMaterial({ color: 0xfff4cc, emissive: 0xffe7a0, emissiveIntensity: 0.2 }));
    lamp.position.set(x, y, z); scene.add(lamp);
  });

  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(68, 90),
    new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.92, metalness: 0 })
  );
  pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true; scene.add(pitch);

  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf2f5f8 });
  function line(w, d, x, z) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.015, z); scene.add(m);
  }
  line(40.3, 0.12, 0, 0);
  line(0.12, 16.5, -20.15, 8.25);
  line(0.12, 16.5, 20.15, 8.25);
  line(40.3, 0.12, 0, 16.5);
  line(18.32, 0.12, 0, 5.5);
  line(0.12, 5.5, -9.16, 2.75);
  line(0.12, 5.5, 9.16, 2.75);
  const spot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), lineMat);
  spot.rotation.x = -Math.PI / 2; spot.position.set(0, 0.016, 11); scene.add(spot);

  // goal
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, metalness: 0.35, roughness: 0.28 });
  const postG = new THREE.CylinderGeometry(0.06, 0.06, 2.44, 12);
  const leftP = new THREE.Mesh(postG, postMat); leftP.position.set(-3.66, 1.22, 0); leftP.castShadow = true;
  const rightP = new THREE.Mesh(postG, postMat); rightP.position.set(3.66, 1.22, 0); rightP.castShadow = true;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.44, 12), postMat);
  bar.rotation.z = Math.PI / 2; bar.position.set(0, 2.44, 0); bar.castShadow = true;
  scene.add(leftP, rightP, bar);

  const netW = 28, netH = 14, netD = 8;
  const netGeo = new THREE.PlaneGeometry(7.32, 2.44, netW, netH);
  const netPos = netGeo.attributes.position;
  const netRest = netPos.array.slice();
  const net = new THREE.Mesh(netGeo, new THREE.MeshStandardMaterial({
    color: 0xe8eef6, transparent: true, opacity: 0.28, side: THREE.DoubleSide, roughness: 0.8
  }));
  net.position.set(0, 1.22, -0.9);
  scene.add(net);
  const netWire = new THREE.LineSegments(
    new THREE.WireframeGeometry(netGeo),
    new THREE.LineBasicMaterial({ color: 0xdde6f2, transparent: true, opacity: 0.55 })
  );
  netWire.position.copy(net.position);
  scene.add(netWire);
  let ripple = 0, rippleX = 0, rippleY = 1.2;

  // stands + crowd
  const standMat = new THREE.MeshStandardMaterial({ color: 0x3a4658, roughness: 0.85 });
  function stand(w, h, d, x, y, z, rx = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), standMat);
    m.position.set(x, y, z); m.rotation.x = rx; m.receiveShadow = true; scene.add(m);
  }
  stand(52, 8, 10, 0, 3.2, -12);
  stand(8, 7, 36, -28, 2.8, 6);
  stand(8, 7, 36, 28, 2.8, 6);

  const crowdCount = quality === 'low' ? 80 : quality === 'mid' ? 160 : 240;
  const body = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.18, 0.42, 3, 6),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }),
    crowdCount
  );
  const dummy = new THREE.Object3D();
  const palette = [0xd0122d, 0xf2f2f2, 0x1d2a44, 0xc9a227, 0x2e6b3a, 0x333333];
  for (let i = 0; i < crowdCount; i++) {
    const side = i % 3;
    let x, y, z;
    if (side === 0) { x = (Math.random() - 0.5) * 46; y = 0.7 + Math.random() * 4.6; z = -8.4 - Math.random() * 2.4; }
    else if (side === 1) { x = -25.4 - Math.random() * 1.6; y = 0.6 + Math.random() * 3.8; z = -2 + Math.random() * 22; }
    else { x = 25.4 + Math.random() * 1.6; y = 0.6 + Math.random() * 3.8; z = -2 + Math.random() * 22; }
    dummy.position.set(x, y, z); dummy.rotation.y = Math.random() * 0.4 - 0.2; dummy.updateMatrix();
    body.setMatrixAt(i, dummy.matrix);
    body.setColorAt(i, new THREE.Color(palette[i % palette.length]));
  }
  body.instanceMatrix.needsUpdate = true;
  scene.add(body);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(56, 0.3, 10), new THREE.MeshStandardMaterial({ color: 0x101722, metalness: 0.4, roughness: 0.4 }));
  roof.position.set(0, 11.2, -8); scene.add(roof);

  const coe = await loadTexSafe('./assets/coe-capital.png');
  const pd = await loadTexSafe('./assets/prodirect.png');
  const ledMats = [
    new THREE.MeshStandardMaterial({ map: ledTexture(coe, '#ffffff'), emissive: 0xffffff, emissiveIntensity: 0.18, roughness: 0.4 }),
    new THREE.MeshStandardMaterial({ map: ledTexture(pd, '#050505'), emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.4 })
  ];
  const boards = [];
  [[-8.6, 0.45, -0.2], [8.6, 0.45, -0.2], [-14, 0.45, 6], [14, 0.45, 6]].forEach((p, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.9, 0.12), ledMats[i % 2]);
    m.position.set(p[0], p[1], p[2]); scene.add(m); boards.push(m);
  });

  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, quality === 'low' ? 16 : 28, quality === 'low' ? 12 : 20),
    new THREE.MeshStandardMaterial({ map: ballTexture('classic'), roughness: 0.45, metalness: 0.05 })
  );
  ball.castShadow = quality !== 'low';
  ball.position.set(0, 0.11, 11);
  scene.add(ball);
  const ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.18, 16), new THREE.MeshBasicMaterial({ color: 0x102010, transparent: true, opacity: 0.45, depthWrite: false }));
  ballShadow.rotation.x = -Math.PI / 2; scene.add(ballShadow);

  const actors = await loadActors(quality);
  let annie = actors.makePerson('annie', opts.loadout, null);
  let keeper = actors.makePerson('keeper', opts.loadout, opts.keeper);
  let olivia = actors.makePerson('olivia', opts.loadout, null);
  annie.position.set(-0.55, 0, 12.15);
  keeper.position.set(0, 0, 0.35);
  olivia.position.set(-3.4, 0, 12.4);
  olivia.scale.setScalar(0.72);
  olivia.visible = false;
  scene.add(annie, keeper, olivia);
  poseReady(annie, false);
  poseReady(keeper, true);
  annie.rotation.y = Math.PI;
  keeper.rotation.y = 0;

  let composer = null, bloom = null;
  if (quality !== 'low') {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(canvas.clientWidth, canvas.clientHeight), 0.22, 0.7, 0.82);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }

  const cam = { mode: 'title', t: 0, shake: 0 };
  const clock = new THREE.Clock();

  function setNight(on) {
    scene.background = new THREE.Color(on ? 0x07101c : 0x8eafd4);
    sky.material.color.set(on ? 0x0a1424 : 0x8eafd4);
    scene.fog.color.set(on ? 0x0c1626 : 0xa9c0dc);
    scene.fog.near = on ? 22 : 36;
    scene.fog.far = on ? 78 : 120;
    hemi.intensity = on ? 0.42 : 0.85;
    sun.intensity = on ? 0.35 : 1.35;
    floods.forEach(l => { l.intensity = on ? 42 : 0; });
    renderer.toneMappingExposure = on ? 1.28 : 1.05;
    if (bloom) bloom.strength = on ? 0.28 : 0.1;
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (composer) composer.setSize(w, h);
  }

  function refreshLooks(loadout, keeperId) {
    scene.remove(annie, keeper, olivia);
    annie = actors.makePerson('annie', loadout, null);
    keeper = actors.makePerson('keeper', loadout, keeperId);
    olivia = actors.makePerson('olivia', loadout, null);
    olivia.scale.setScalar(0.72);
    scene.add(annie, keeper, olivia);
    annie.position.set(-0.55, 0, 12.15);
    keeper.position.set(0, 0, 0.35);
    olivia.position.set(-3.4, 0, 12.4);
    olivia.visible = false;
    annie.rotation.y = Math.PI;
    keeper.rotation.y = 0;
    ball.material.map = ballTexture(loadout.ball);
    ball.material.needsUpdate = true;
  }

  function updateNet(dt, hit) {
    if (hit) { ripple = 1; rippleX = hit.x; rippleY = hit.y; }
    ripple = Math.max(0, ripple - dt * 1.6);
    for (let i = 0; i < netPos.count; i++) {
      const ix = i * 3;
      const x = netRest[ix], y = netRest[ix + 1];
      const d = Math.hypot(x - rippleX, y - (rippleY - 1.22));
      const z = Math.sin(d * 6 - ripple * 10) * ripple * Math.max(0, 0.35 - d) * 1.4;
      netPos.array[ix + 2] = z;
    }
    netPos.needsUpdate = true;
    netWire.geometry.dispose();
    netWire.geometry = new THREE.WireframeGeometry(netGeo);
  }

  function placeBall(state) {
    const b = state.ball;
    const flying = state.st === 'result' || (state.st === 'run' && state.t >= 26);
    if (flying) {
      const p = state.st === 'run' ? Math.min(1, (state.t - 26) / Math.max(1, b.D || 12)) : 1;
      const target = aimToWorld(b.tx || 240, b.ty || 115);
      const start = new THREE.Vector3(0, 0.16, 11);
      if (state.st === 'result' && state.res === 'goal') {
        ball.position.set(target.x, Math.max(0.16, target.y - Math.min(0.35, state.t * 0.012)), -0.12);
      } else if (state.st === 'result' && state.res === 'save') {
        const k = Math.min(1, state.t / 28);
        ball.position.lerpVectors(target, new THREE.Vector3(target.x + (target.x < 0 ? -1.4 : 1.4), 0.4, 1.6), k);
      } else if (state.st === 'result' && (state.res === 'post' || state.res === 'miss')) {
        ball.position.set(target.x + (b.vx || 0) * state.t * 0.04, Math.max(0.11, target.y + (b.vy || 0) * 0.02), state.res === 'miss' ? -1.2 : 0.4);
      } else {
        const e = 1 - Math.pow(1 - p, 1.6);
        ball.position.lerpVectors(start, target, e);
        const arc = Math.sin(p * Math.PI) * (0.35 + (b.arc || 1) * 0.55);
        ball.position.y += arc;
        // curl / dip
        const curl = ((b.tx || 240) - 240) / 260;
        ball.position.x += Math.sin(p * Math.PI) * curl * 0.55;
        ball.position.y -= p * p * 0.12;
      }
    } else {
      ball.position.set(0, 0.16, 11);
    }
    ball.rotation.x += 0.18; ball.rotation.z += 0.11;
    ballShadow.position.set(ball.position.x, 0.02, ball.position.z);
  }

  function animateActors(state, dt) {
    const st = state.st;
    olivia.visible = !!(state.joker || (st === 'joker'));
    if (st === 'title' || st === 'table' || st === 'locker' || st === 'enter' || st === 'over') {
      annie.position.set(-0.7, 0, 12.2);
      annie.rotation.y = Math.PI * 0.92;
      poseReady(annie, false);
      keeper.position.set(0, 0, 0.4);
      keeper.rotation.set(0, 0, 0);
      poseReady(keeper, true);
      return;
    }
    if (st === 'joker') {
      const u = Math.min(1, state.t / 100);
      annie.position.set(-0.7 + u * 0.15, 0, 12.2);
      olivia.position.set(-2.4 + u * 1.2, 0, 12.3);
      setLocomotion(annie, state.t < 100 ? 'Walk' : 'Idle');
      setLocomotion(olivia, state.t < 150 ? 'Walk' : 'Idle');
      updatePerson(annie, dt); updatePerson(olivia, dt);
      keeper.rotation.set(0, 0, 0);
      poseReady(keeper, true);
      return;
    }
    if (st === 'run') {
      const runU = Math.min(1, state.t / 26);
      annie.position.set(-0.85 + runU * 0.55, 0, 12.55 - runU * 1.35);
      annie.rotation.y = Math.PI;
      if (state.t < 22) {
        setLocomotion(annie, 'Run');
        updatePerson(annie, dt);
      } else {
        poseKick(annie, Math.min(1, (state.t - 22) / 16));
      }
    } else if (st === 'result') {
      annie.position.set(-0.3, 0, 11.2);
      if (state.res === 'goal') poseCelebrate(annie, state.t / 60);
      else poseSad(annie);
    } else {
      annie.position.set(-0.55, 0, 12.15);
      annie.rotation.y = Math.PI;
      poseReady(annie, false);
    }

    // keeper
    const tell = state.kp.tell || 0;
    if (st === 'aim' || st === 'power' || st === 'announce' || st === 'joker') {
      keeper.position.set(tell * 0.18 + Math.sin(state.t / 22) * 0.12, 0, 0.35);
      keeper.rotation.set(0, tell * 0.12, 0);
      poseReady(keeper, true);
    } else if (st === 'run' || st === 'result') {
      const start = state.kp.start || 20;
      const kd = state.kp.KD || 12;
      const u = state.st === 'result' ? 1 : Math.max(0, Math.min(1, (state.t - start) / kd));
      if (u <= 0) poseReady(keeper, true);
      else {
        const dir = state.kp.mode === 'jump' ? 0 : (state.kp.dir || 0);
        poseDive(keeper, u, dir, !!state.kp.high);
        const tx = ((state.kp.tx || 240) - 240) / GW * 7.32;
        keeper.position.x = THREE.MathUtils.lerp(0, tx, u);
        keeper.position.y = state.kp.high ? Math.sin(u * Math.PI) * 0.45 : Math.sin(u * Math.PI) * 0.08;
        keeper.position.z = 0.35 - u * 0.1;
        keeper.rotation.z = dir * u * 0.85;
        keeper.rotation.x = state.kp.high ? -0.25 * u : 0.15 * u;
      }
    }
  }

  function updateCamera(state, dt) {
    cam.t += dt;
    const portrait = camera.aspect < 0.85;
    const target = new THREE.Vector3();
    if (state.st === 'title' || state.st === 'table' || state.st === 'locker' || state.st === 'enter' || state.st === 'over') {
      const a = cam.t * 0.08;
      camera.position.set(Math.sin(a) * 1.6, portrait ? 3.4 : 2.8, 18.2);
      target.set(0, 1.6, 2.5);
    } else if (state.st === 'result' && state.res === 'goal') {
      camera.position.lerp(new THREE.Vector3(ball.position.x * 0.35, 1.55, 4.2), 0.05);
      target.copy(ball.position);
    } else if (state.st === 'result' && state.res === 'save') {
      camera.position.lerp(new THREE.Vector3(keeper.position.x * 0.4, 1.45, 4.0), 0.06);
      target.set(keeper.position.x, 1.05, 0.2);
    } else if (state.st === 'run') {
      camera.position.lerp(new THREE.Vector3(0.55, portrait ? 2.55 : 2.15, portrait ? 16.4 : 15.2), 0.1);
      target.set(ball.position.x * 0.2, 1.35, 1.2);
    } else {
      camera.position.lerp(new THREE.Vector3(0.7, portrait ? 2.7 : 2.25, portrait ? 16.8 : 15.4), 0.1);
      target.set(0, 1.45, 0.8);
    }
    if (state.shake) {
      camera.position.x += (Math.random() - 0.5) * state.shake * 0.03;
      camera.position.y += (Math.random() - 0.5) * state.shake * 0.02;
    }
    camera.lookAt(target);
  }

  function render(state) {
    const dt = Math.min(0.05, clock.getDelta());
    setNight(!!state.night || state.loadout.stadium === 'night');
    placeBall(state);
    animateActors(state, dt);
    if (state.st === 'result' && state.res === 'goal' && state.t === 1) updateNet(dt, { x: ball.position.x, y: ball.position.y });
    else updateNet(dt, null);
    // LED cycle
    const phase = ((performance.now() / 5000) | 0) % 2;
    boards.forEach((b, i) => { b.material = ledMats[(i + phase) % 2]; });
    updateCamera(state, dt);
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  function projectAim(ax, ay) {
    const v = aimToWorld(ax, ay);
    v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * canvas.clientWidth, y: (-v.y * 0.5 + 0.5) * canvas.clientHeight };
  }

  resize();
  window.__three = { renderer, scene, camera, sky };
  return { render, resize, refreshLooks, projectAim, camera, renderer, setNight };
}

function loadTexSafe(url) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = url;
  });
}
