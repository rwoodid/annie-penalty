import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const BONE = (n) => 'mixamorig' + n;

function loadTex(url) {
  return new Promise((res, rej) => new THREE.TextureLoader().load(url, res, undefined, rej));
}

function recolorCanvas(img, kit) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), a = d.data;
  const shirt = kit.shirt, shorts = kit.shorts, socks = kit.socks, hair = kit.hair, boots = kit.boots;
  for (let i = 0; i < a.length; i += 4) {
    const r = a[i], g = a[i + 1], b = a[i + 2];
    const y = ((i / 4) / c.width) | 0;
    const yel = r > 150 && g > 120 && b < 140 && r > b + 30 && g > b + 10;
    const cyan = b > 130 && g > 120 && r < 160 && b > r + 20;
    const dark = r < 55 && g < 50 && b < 55;
    const denim = b > r + 4 && b >= g && r < 110 && b < 160 && y > c.height * 0.45;
    const shoe = y > c.height * 0.68 && r < 90 && g < 80 && b < 80 && Math.max(r, g, b) - Math.min(r, g, b) < 40;
    if (yel) {
      const k = (r + g) / 420;
      a[i] = shirt[0] * k; a[i + 1] = shirt[1] * k; a[i + 2] = shirt[2] * k;
    } else if (cyan) {
      a[i] = 235; a[i + 1] = 235; a[i + 2] = 240;
    } else if (shoe) {
      a[i] = boots[0]; a[i + 1] = boots[1]; a[i + 2] = boots[2];
    } else if (denim) {
      const k = Math.min(1, (r + g + b) / 220);
      a[i] = shorts[0] * (0.55 + k * 0.45);
      a[i + 1] = shorts[1] * (0.55 + k * 0.45);
      a[i + 2] = shorts[2] * (0.55 + k * 0.45);
    } else if (socks && y > c.height * 0.55 && y < c.height * 0.78 && r > 80 && r < 170 && g > 50 && b < 90) {
      a[i] = socks[0]; a[i + 1] = socks[1]; a[i + 2] = socks[2];
    }
  }
  x.putImageData(d, 0, 0);
  if (kit.number) {
    x.fillStyle = kit.numberColor || '#fff';
    x.font = 'bold 54px Arial';
    x.textAlign = 'center';
    x.fillText(String(kit.number), c.width * 0.50, c.height * 0.40);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = true;
  tex.anisotropy = 4;
  return tex;
}

function kitFor(role, loadout, keeper) {
  const boots = {
    original: [28, 28, 32],
    lime: [140, 220, 40],
    t90gold: [212, 170, 40],
    pink: [230, 90, 150]
  }[loadout.boots] || [28, 28, 32];
  if (role === 'annie') {
    const home = loadout.kit !== 'away';
    return {
      shirt: home ? [196, 16, 38] : [28, 62, 150],
      shorts: home ? [245, 245, 248] : [20, 28, 70],
      socks: home ? [196, 16, 38] : [28, 62, 150],
      hair: [232, 206, 120],
      boots,
      number: 9,
      numberColor: '#ffffff'
    };
  }
  if (role === 'olivia') {
    return { shirt: [255, 120, 40], shorts: [40, 40, 48], socks: [255, 120, 40], hair: [90, 50, 30], boots: [40, 40, 40] };
  }
  const col = keeper === 'hannah' ? [214, 160, 24] : keeper === 'mia' ? [48, 92, 220] : [28, 140, 78];
  return { shirt: col, shorts: [24, 28, 36], socks: col, hair: [40, 28, 22], boots: [20, 20, 22], number: 1, numberColor: '#fff' };
}

function findBone(root, name) {
  let hit = null;
  root.traverse(o => { if (!hit && (o.name === name || o.name === BONE(name) || o.name === 'mixamorig:' + name)) hit = o; });
  return hit;
}

function captureRest(root) {
  const rest = {};
  root.traverse(o => { if (o.isBone) rest[o.name] = o.quaternion.clone(); });
  return rest;
}

function applyEuler(bone, rest, x, y, z) {
  if (!bone) return;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));
  bone.quaternion.copy(rest[bone.name] || bone.quaternion).multiply(q);
}
function resetPose(person) {
  const { root, rest } = person.userData;
  root.traverse(o => { if (o.isBone && rest[o.name]) o.quaternion.copy(rest[o.name]); });
}

export async function loadActors(quality) {
  const loader = new GLTFLoader();
  const michelle = await loader.loadAsync('./models/michelle.glb');
  const tpose = michelle.animations.find(a => a.name === 'TPose') || michelle.animations[0];

  function makePerson(role, loadout, keeper) {
    const root = cloneSkinned(michelle.scene);
    root.traverse(o => {
      if (o.isMesh) {
        o.castShadow = quality !== 'low';
        o.receiveShadow = true;
        o.frustumCulled = false;
        const src = o.material;
        const mapImg = src.map && src.map.image;
        let map = src.map;
        try { if (mapImg) map = recolorCanvas(mapImg, kitFor(role, loadout, keeper)); } catch (e) { console.warn('kit recolor', e); }
        const mat = new THREE.MeshStandardMaterial({
          map,
          normalMap: src.normalMap || null,
          roughness: 0.62,
          metalness: 0.04
        });
        o.material = mat;
      }
    });
    root.updateMatrixWorld(true);

    const bones = {};
    ['Hips','Spine','Spine1','Spine2','Neck','Head','LeftArm','LeftForeArm','RightArm','RightForeArm',
     'LeftUpLeg','LeftLeg','LeftFoot','RightUpLeg','RightLeg','RightFoot','LeftShoulder','RightShoulder'
    ].forEach(n => { bones[n] = findBone(root, n); });
    const rest = captureRest(root);

    if (role === 'annie') {
      const pony = new THREE.Group();
      const hairMat = new THREE.MeshStandardMaterial({ color: 0xe8ce78, roughness: 0.55 });
      const band = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), hairMat);
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.22, 4, 8), hairMat);
      tail.position.set(0, -0.12, -0.08); tail.rotation.x = 0.5;
      pony.add(band, tail);
      pony.position.set(0, 0.08, -0.08);
      pony.visible = false;
      if (bones.Head) bones.Head.add(pony);
    }

    const mixer = new THREE.AnimationMixer(root);
    const actions = {};
    if (tpose) {
      const pose = mixer.clipAction(tpose);
      pose.play();
      mixer.update(0);
      pose.stop();
    }
    root.traverse(o => { if (o.isBone) rest[o.name] = o.quaternion.clone(); });

    const group = new THREE.Group();
    group.add(root);
    group.userData = { role, root, bones, rest, mixer, actions, pose: 'idle' };
    return group;
  }

  return { makePerson };
}

export function setLocomotion(person, name) {
  person.userData.pose = name;
  const t = performance.now() / 1000;
  if (name === 'Run' || name === 'Walk') poseRun(person, t, name === 'Run' ? 1 : 0.55);
  else poseIdle(person, t);
}

function poseIdle(person, t) {
  resetPose(person);
  const { bones, rest } = person.userData;
  const b = Math.sin(t * 2.1) * 0.03;
  applyEuler(bones.Spine, rest, 0.04 + b, 0, 0);
  applyEuler(bones.LeftArm, rest, 0.15, 0, 0.55);
  applyEuler(bones.RightArm, rest, 0.15, 0, -0.55);
  applyEuler(bones.LeftForeArm, rest, -0.25, 0, 0);
  applyEuler(bones.RightForeArm, rest, -0.25, 0, 0);
  applyEuler(bones.LeftUpLeg, rest, 0.04, 0, 0.03);
  applyEuler(bones.RightUpLeg, rest, 0.04, 0, -0.03);
}

function poseRun(person, t, amp) {
  resetPose(person);
  const { bones, rest } = person.userData;
  const s = Math.sin(t * 10) * amp;
  applyEuler(bones.Hips, rest, 0.08, 0, 0);
  applyEuler(bones.Spine, rest, 0.12, 0, 0);
  applyEuler(bones.LeftUpLeg, rest, s * 0.7, 0, 0);
  applyEuler(bones.RightUpLeg, rest, -s * 0.7, 0, 0);
  applyEuler(bones.LeftLeg, rest, Math.max(0, -s) * 0.8, 0, 0);
  applyEuler(bones.RightLeg, rest, Math.max(0, s) * 0.8, 0, 0);
  applyEuler(bones.LeftArm, rest, -s * 0.6, 0, 0.35);
  applyEuler(bones.RightArm, rest, s * 0.6, 0, -0.35);
}

export function poseReady(person, keeper) {
  resetPose(person);
  const { bones, rest } = person.userData;
  const crouch = keeper ? 0.42 : 0.12;
  applyEuler(bones.Hips, rest, crouch * 0.15, 0, 0);
  applyEuler(bones.LeftUpLeg, rest, crouch, 0.08, 0.06);
  applyEuler(bones.RightUpLeg, rest, crouch, -0.08, -0.06);
  applyEuler(bones.LeftLeg, rest, -crouch * 1.3, 0, 0);
  applyEuler(bones.RightLeg, rest, -crouch * 1.3, 0, 0);
  applyEuler(bones.LeftShoulder, rest, 0, 0, keeper ? 0.15 : 0.05);
  applyEuler(bones.RightShoulder, rest, 0, 0, keeper ? -0.15 : -0.05);
  applyEuler(bones.LeftArm, rest, 0.15, 0, keeper ? 0.55 : 1.05);
  applyEuler(bones.RightArm, rest, 0.15, 0, keeper ? -0.55 : -1.05);
  applyEuler(bones.LeftForeArm, rest, keeper ? -0.55 : -0.35, 0, 0);
  applyEuler(bones.RightForeArm, rest, keeper ? -0.55 : -0.35, 0, 0);
  applyEuler(bones.Spine, rest, keeper ? 0.18 : 0.04, 0, 0);
}

export function poseKick(person, u) {
  resetPose(person);
  // u: 0 plant, 0.35 backswing, 0.55 strike, 1 follow-through
  const { bones, rest } = person.userData;
  const back = u < 0.4 ? u / 0.4 : u < 0.58 ? 1 - (u - 0.4) / 0.18 : 0;
  const strike = u < 0.4 ? 0 : u < 0.62 ? (u - 0.4) / 0.22 : 1;
  const follow = u < 0.62 ? 0 : (u - 0.62) / 0.38;
  applyEuler(bones.Hips, rest, 0.06, -0.12 * strike, 0.04);
  applyEuler(bones.Spine, rest, 0.08 + 0.06 * strike, -0.08 * strike, 0);
  applyEuler(bones.LeftUpLeg, rest, 0.12, 0.04, 0.03);
  applyEuler(bones.LeftLeg, rest, -0.18, 0, 0);
  applyEuler(bones.RightUpLeg, rest, -0.45 * back + 0.7 * strike + 0.35 * follow, 0.04, -0.05);
  applyEuler(bones.RightLeg, rest, -0.55 * back + 0.1 * strike, 0, 0);
  applyEuler(bones.LeftArm, rest, 0.1, 0, 0.9);
  applyEuler(bones.RightArm, rest, 0.1, 0, -0.9);
}

export function poseDive(person, u, dir, high) {
  resetPose(person);
  const { bones, rest } = person.userData;
  const k = Math.min(1, u);
  applyEuler(bones.LeftArm, rest, high ? -1.1 * k : -0.35, 0, 0.85);
  applyEuler(bones.RightArm, rest, high ? -1.1 * k : -0.35, 0, -0.85);
  applyEuler(bones.LeftForeArm, rest, -0.25, 0, 0);
  applyEuler(bones.RightForeArm, rest, -0.25, 0, 0);
  applyEuler(bones.LeftUpLeg, rest, 0.18 * k, 0, 0);
  applyEuler(bones.RightUpLeg, rest, 0.12 * k, 0, 0);
  applyEuler(bones.Spine, rest, 0.08, 0, 0);
}

export function poseCelebrate(person, t) {
  resetPose(person);
  const { bones, rest } = person.userData;
  const w = Math.sin(t * 6);
  applyEuler(bones.LeftArm, rest, -1.3, 0.1, 0.35);
  applyEuler(bones.RightArm, rest, -1.3, -0.1, -0.35);
  applyEuler(bones.Spine, rest, -0.1, w * 0.15, 0);
  applyEuler(bones.LeftUpLeg, rest, 0.1, 0, 0);
  applyEuler(bones.RightUpLeg, rest, 0.1, 0, 0);
}

export function poseSad(person) {
  resetPose(person);
  const { bones, rest } = person.userData;
  applyEuler(bones.Spine, rest, 0.35, 0, 0);
  applyEuler(bones.Neck, rest, 0.25, 0, 0);
  applyEuler(bones.LeftArm, rest, 0.2, 0, 0.2);
  applyEuler(bones.RightArm, rest, 0.2, 0, -0.2);
}

export function updatePerson(person, dt) {
  person.userData.mixer.update(dt);
}
