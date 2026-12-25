import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

function skinnedOf(root) {
  let mesh = null;
  root.traverse(o => { if (!mesh && o.isSkinnedMesh) mesh = o; });
  return mesh;
}

function findBone(root, name) {
  const keys = [name, 'mixamorig' + name, 'mixamorig:' + name];
  let hit = null;
  root.traverse(o => { if (!hit && keys.includes(o.name)) hit = o; });
  return hit;
}

function boneMap(root) {
  const map = {};
  root.traverse(o => { if (o.isBone) map[o.name] = o; });
  return map;
}

function restWorldQuats(root) {
  root.updateMatrixWorld(true);
  const bones = boneMap(root);
  const quats = {};
  Object.keys(bones).forEach(name => {
    quats[name] = new THREE.Quaternion();
    bones[name].getWorldQuaternion(quats[name]);
  });
  return quats;
}

const YAW_FIX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

function applyRetargetPose(targetRoot, sourceRoot, sourceRest, targetRest) {
  sourceRoot.updateMatrixWorld(true);
  const sourceBones = boneMap(sourceRoot);
  const order = [];
  targetRoot.traverse(o => { if (o.isBone) order.push(o); });
  const sAnim = new THREE.Quaternion();
  const parentQ = new THREE.Quaternion();
  order.forEach(bone => {
    const src = sourceBones[bone.name];
    if (!src || !sourceRest[bone.name] || !targetRest[bone.name]) return;
    src.getWorldQuaternion(sAnim);
    const delta = sAnim.clone().multiply(sourceRest[bone.name].clone().invert());
    const deltaYaw = YAW_FIX.clone().multiply(delta).multiply(YAW_FIX.clone().invert());
    const desired = deltaYaw.multiply(targetRest[bone.name]);
    bone.parent.getWorldQuaternion(parentQ);
    bone.quaternion.copy(parentQ.invert().multiply(desired));
    bone.updateMatrixWorld(true);
  });
}

function bakeRetargetClip(targetRoot, sourceRoot, sourceClip, name, sourceRest, targetRest) {
  const mixer = new THREE.AnimationMixer(sourceRoot);
  const action = mixer.clipAction(sourceClip);
  action.play();
  const bones = [];
  targetRoot.traverse(o => { if (o.isBone) bones.push(o); });
  const fps = 30;
  const duration = sourceClip.duration;
  const frames = Math.max(2, Math.round(duration * fps) + 1);
  const times = [];
  const values = bones.map(() => []);
  for (let i = 0; i < frames; i++) {
    const t = (i / (frames - 1)) * duration;
    mixer.setTime(Math.min(t, Math.max(0, duration - 1e-4)));
    applyRetargetPose(targetRoot, sourceRoot, sourceRest, targetRest);
    times.push(t);
    bones.forEach((b, bi) => values[bi].push(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(sourceRoot);
  const tracks = bones.map((b, bi) => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, values[bi]));
  return new THREE.AnimationClip(name, duration, tracks);
}

function kitFor(role, loadout, keeper) {
  const boots = {
    original: [28, 28, 32],
    lime: [150, 220, 48],
    t90gold: [214, 172, 46],
    pink: [232, 96, 154]
  }[loadout.boots] || [28, 28, 32];
  if (role === 'annie') {
    const home = loadout.kit !== 'away';
    return {
      shirt: home ? [196, 16, 38] : [22, 62, 158],
      shorts: home ? [244, 244, 248] : [16, 24, 62],
      socks: home ? [196, 16, 38] : [22, 62, 158],
      hair: [232, 204, 118],
      boots,
      gloves: null,
      number: home ? [255, 255, 255] : [255, 255, 255]
    };
  }
  if (role === 'olivia') {
    return { shirt: [236, 112, 42], shorts: [36, 38, 46], socks: [236, 112, 42], hair: [92, 54, 32], boots: [36, 36, 40], gloves: null, number: null };
  }
  const col = keeper === 'hannah' ? [232, 176, 28] : keeper === 'mia' ? [36, 92, 210] : [18, 148, 78];
  return { shirt: col, shorts: [18, 20, 26], socks: col, hair: [42, 28, 22], boots: [16, 16, 18], gloves: [244, 244, 248], number: null };
}

function imagePixels(img) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  return x.getImageData(0, 0, c.width, c.height);
}

function samplePx(data, u, v) {
  const w = data.width, h = data.height;
  const x = Math.min(w - 1, Math.max(0, Math.floor(u * w)));
  const y = Math.min(h - 1, Math.max(0, Math.floor(v * h)));
  const i = (y * w + x) * 4;
  return [data.data[i], data.data[i + 1], data.data[i + 2]];
}

function isHairPx(r, g, b) {
  return r < 120 && g < 92 && b < 78 && r >= g - 2 && r - b > 12 && r + g + b < 270;
}
function isSkinPx(r, g, b) { return r > 70 && r > g + 8 && r > b + 18 && g > b - 10 && b < 160; }
function isClothPx(r, g, b) { return r > 145 && g > 115 && b < 145 && r > b + 35 && g > b + 20; }
function isShoePx(r, g, b) { return r > 150 && g > 150 && b > 150; }

function reshapeSource(root) {
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    mesh.geometry = mesh.geometry.clone();
    const img = mesh.material && mesh.material.map && mesh.material.map.image;
    if (!img) return;
    const data = imagePixels(img);
    const pos = mesh.geometry.attributes.position;
    const uv = mesh.geometry.attributes.uv;
    let flip = false, best = -1;
    for (const tryFlip of [false, true]) {
      let hits = 0;
      for (let i = 0; i < pos.count; i += 3) {
        if (pos.getY(i) < 1.45) continue;
        const v = tryFlip ? 1 - uv.getY(i) : uv.getY(i);
        const [r, g, b] = samplePx(data, uv.getX(i), v);
        if (isHairPx(r, g, b)) hits++;
      }
      if (hits > best) { best = hits; flip = tryFlip; }
    }
    mesh.userData.uvFlip = flip;
    let moved = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const v = flip ? 1 - uv.getY(i) : uv.getY(i);
      const [r, g, b] = samplePx(data, uv.getX(i), v);
      const hx = 0, hy = 1.50, hz = 0.01;
      const hd = Math.hypot(x - hx, y - hy, z - hz);
      if (y > 1.42 && hd > 0.112 && (Math.abs(x) > 0.1 || z < -0.02)) {
        const dx = x - hx, dy = y - hy, dz = z - hz;
        const len = hd || 1;
        const pull = Math.min(1, 0.108 / len);
        pos.setXYZ(i, hx + dx * pull, hy + dy * pull * 0.96, hz + dz * pull);
        moved++;
      }
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  });
}

function bakeKitTexture(mesh, img, kit) {
  const src = imagePixels(img);
  const w = src.width, h = src.height;
  const heightAt = new Float32Array(w * h);
  heightAt.fill(-1);
  const pos = mesh.geometry.attributes.position;
  const uv = mesh.geometry.attributes.uv;
  const index = mesh.geometry.index;
  const triCount = index ? index.count / 3 : pos.count / 3;
  const mark = (ia, ib, ic) => {
    const flip = !!mesh.userData.uvFlip;
    const pts = [ia, ib, ic].map(i => ({
      x: uv.getX(i) * w,
      y: (flip ? 1 - uv.getY(i) : uv.getY(i)) * h,
      h: pos.getY(i)
    }));
    const minX = Math.max(0, Math.floor(Math.min(pts[0].x, pts[1].x, pts[2].x)));
    const maxX = Math.min(w - 1, Math.ceil(Math.max(pts[0].x, pts[1].x, pts[2].x)));
    const minY = Math.max(0, Math.floor(Math.min(pts[0].y, pts[1].y, pts[2].y)));
    const maxY = Math.min(h - 1, Math.ceil(Math.max(pts[0].y, pts[1].y, pts[2].y)));
    const area = (pts[1].x - pts[0].x) * (pts[2].y - pts[0].y) - (pts[2].x - pts[0].x) * (pts[1].y - pts[0].y);
    if (Math.abs(area) < 1e-4) return;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const w0 = ((pts[1].x - x) * (pts[2].y - y) - (pts[2].x - x) * (pts[1].y - y)) / area;
        const w1 = ((pts[2].x - x) * (pts[0].y - y) - (pts[0].x - x) * (pts[2].y - y)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
        heightAt[y * w + x] = w0 * pts[0].h + w1 * pts[1].h + w2 * pts[2].h;
      }
    }
  };
  for (let t = 0; t < triCount; t++) {
    const ia = index ? index.getX(t * 3) : t * 3;
    const ib = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const ic = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    mark(ia, ib, ic);
  }

  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const out = ctx.createImageData(w, h);
  const a = src.data, b = out.data;
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const r = a[i], g = a[i + 1], bl = a[i + 2];
    const y = heightAt[p];
    let col = null;
    if (y > 1.43 && !isSkinPx(r, g, bl)) col = kit.hair;
    else if (isHairPx(r, g, bl) && (y < 0 || y > 1.34)) col = kit.hair;
    else if (isSkinPx(r, g, bl) && y > 1.0 && y < 1.22) col = kit.shirt;
    else if (isClothPx(r, g, bl)) {
      if (y >= 1.0) col = kit.shirt;
      else if (y >= 0.5) col = kit.shorts;
      else if (y >= 0.08) col = kit.socks;
      else if (y >= 0) col = kit.boots;
      else col = kit.socks;
    } else if (isShoePx(r, g, bl) && (y < 0 || y < 0.16)) col = kit.boots;
    if (col) {
      const shade = 0.72 + (r + g + bl) / 900;
      b[i] = Math.min(255, col[0] * shade);
      b[i + 1] = Math.min(255, col[1] * shade);
      b[i + 2] = Math.min(255, col[2] * shade);
    } else {
      b[i] = r; b[i + 1] = g; b[i + 2] = bl;
    }
    b[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function addKitShell(bones, kit, keeper) {
  const shirt = new THREE.MeshStandardMaterial({ color: new THREE.Color(kit.shirt[0] / 255, kit.shirt[1] / 255, kit.shirt[2] / 255), roughness: 0.62 });
  const shorts = new THREE.MeshStandardMaterial({ color: new THREE.Color(kit.shorts[0] / 255, kit.shorts[1] / 255, kit.shorts[2] / 255), roughness: 0.66 });
  const socks = new THREE.MeshStandardMaterial({ color: new THREE.Color(kit.socks[0] / 255, kit.socks[1] / 255, kit.socks[2] / 255), roughness: 0.7 });
  if (bones.Spine2) {
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(keeper ? 16.6 : 15.6, keeper ? 16.0 : 15.2, keeper ? 40 : 36, 18), shirt);
    torso.position.set(0, keeper ? -6 : -7, 1.0);
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(keeper ? 16.2 : 15.4, keeper ? 16.2 : 15.4, 1.8, 18), new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.55 }));
    hem.position.set(0, keeper ? -25 : -24, 1.0);
    bones.Spine2.add(hem);
    torso.castShadow = true;
    bones.Spine2.add(torso);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(7.2, 1.3, 8, 16), new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.5 }));
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, keeper ? 14 : 12, 1.2);
    bones.Spine2.add(collar);
  }
  const sleeveLen = keeper ? 22 : 12;
  [['LeftArm', 1], ['RightArm', -1]].forEach(([name]) => {
    if (!bones[name]) return;
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 4.8, sleeveLen, 10), shirt);
    sleeve.position.set(0, sleeveLen * 0.42, 0);
    sleeve.castShadow = true;
    bones[name].add(sleeve);
  });
  if (bones.Hips) {
      const pant = new THREE.Mesh(new THREE.CylinderGeometry(15.4, 14.2, 14, 16), shorts);
    pant.position.set(0, -1, 0.4);
    pant.castShadow = true;
    bones.Hips.add(pant);
    [-1, 1].forEach(side => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 5.8, 12, 10), shorts);
      leg.position.set(side * 7.2, -10, 0.4);
      bones.Hips.add(leg);
    });
  }
  [['LeftUpLeg', 1], ['RightUpLeg', -1]].forEach(([leg]) => {
    if (!bones[leg]) return;
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 7.2, 28, 12), shorts);
    thigh.position.set(0, 16, 0);
    thigh.castShadow = true;
    bones[leg].add(thigh);
  });
  [['LeftLeg', 'LeftFoot'], ['RightLeg', 'RightFoot']].forEach(([leg]) => {
    if (!bones[leg]) return;
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 7.6, 32, 12), socks);
    sock.position.set(0, 15, 0);
    sock.castShadow = true;
    bones[leg].add(sock);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(5.3, 5.3, 2.2, 10), new THREE.MeshStandardMaterial({ color: 0xf7f7f8, roughness: 0.55 }));
    band.position.set(0, 28, 0);
    bones[leg].add(band);
  });
}

function numberTexture(fill) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 128, 128);
  x.fillStyle = fill || '#ffffff';
  x.font = 'bold 96px Arial';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('9', 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function captureRest(root) {
  const rest = {};
  root.traverse(o => { if (o.isBone) rest[o.name] = { q: o.quaternion.clone(), p: o.position.clone() }; });
  return rest;
}

function applyEuler(bone, rest, x, y, z) {
  if (!bone || !rest[bone.name]) return;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));
  bone.quaternion.copy(rest[bone.name].q).multiply(q);
}

function resetPose(root, rest) {
  root.traverse(o => {
    if (o.isBone && rest[o.name]) {
      o.quaternion.copy(rest[o.name].q);
      o.position.copy(rest[o.name].p);
    }
  });
}

function bakeClip(root, rest, name, duration, poseAt) {
  const bones = [];
  root.traverse(o => { if (o.isBone) bones.push(o); });
  const fps = 30;
  const frames = Math.max(2, Math.round(duration * fps) + 1);
  const times = [];
  const quats = bones.map(() => []);
  const hips = bones.find(b => /Hips$/.test(b.name));
  const hipPos = [];
  for (let i = 0; i < frames; i++) {
    const t = (i / (frames - 1)) * duration;
    resetPose(root, rest);
    poseAt(t / duration, t);
    times.push(t);
    bones.forEach((b, bi) => quats[bi].push(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
    if (hips) hipPos.push(hips.position.x, hips.position.y, hips.position.z);
  }
  resetPose(root, rest);
  const tracks = bones.map((b, bi) => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, quats[bi]));
  if (hips) tracks.push(new THREE.VectorKeyframeTrack(hips.name + '.position', times, hipPos));
  return new THREE.AnimationClip(name, duration, tracks);
}

function sampleClip(root, clip, time) {
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.play();
  mixer.setTime(time);
  root.updateMatrixWorld(true);
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
}

function poseReady(bones, rest, keeper, t) {
  const bounce = Math.sin(t * 5.2) * (keeper ? 0.025 : 0.01);
  const crouch = keeper ? 0.42 : 0.12;
  if (bones.Hips) bones.Hips.position.y = rest[bones.Hips.name].p.y - crouch * 0.05 + bounce;
  applyEuler(bones.LeftUpLeg, rest, crouch, 0.05, 0.03);
  applyEuler(bones.RightUpLeg, rest, crouch, -0.05, -0.03);
  applyEuler(bones.LeftLeg, rest, -crouch * 1.2, 0, 0);
  applyEuler(bones.RightLeg, rest, -crouch * 1.2, 0, 0);
  applyEuler(bones.Spine, rest, keeper ? 0.18 : 0.06, 0, 0);
  applyEuler(bones.Spine1, rest, keeper ? 0.08 : 0.02, 0, 0);
  if (keeper) {
    applyEuler(bones.LeftArm, rest, 1.18, 0.12, 0.12);
    applyEuler(bones.RightArm, rest, 1.18, -0.12, -0.12);
    applyEuler(bones.LeftForeArm, rest, 0.55, 0.35, 0);
    applyEuler(bones.RightForeArm, rest, 0.55, -0.35, 0);
  } else {
    applyEuler(bones.LeftArm, rest, 1.28, 0.02, 0.08);
    applyEuler(bones.RightArm, rest, 1.28, -0.02, -0.08);
    applyEuler(bones.LeftForeArm, rest, 0.12, 0.08, 0);
    applyEuler(bones.RightForeArm, rest, 0.12, -0.08, 0);
  }
}

function poseKick(bones, rest, u) {
  const back = u < 0.34 ? u / 0.34 : u < 0.52 ? 1 - (u - 0.34) / 0.18 : 0;
  const strike = u < 0.34 ? 0 : Math.min(1, (u - 0.34) / 0.18);
  const follow = u < 0.52 ? 0 : Math.min(1, (u - 0.52) / 0.48);
  if (bones.Hips) bones.Hips.position.y = rest[bones.Hips.name].p.y - 0.02;
  applyEuler(bones.Hips, rest, 0.04, -0.22 * strike, 0.05 * strike);
  applyEuler(bones.Spine, rest, 0.12 + 0.1 * strike, -0.16 * strike, 0);
  applyEuler(bones.LeftUpLeg, rest, 0.22, 0.04, 0.04);
  applyEuler(bones.LeftLeg, rest, -0.28, 0, 0);
  applyEuler(bones.RightUpLeg, rest, -1.05 * back + 1.15 * strike + 0.55 * follow, 0.04, -0.06);
  applyEuler(bones.RightLeg, rest, -1.15 * back + 0.08 * strike - 0.2 * follow, 0, 0);
  applyEuler(bones.RightFoot, rest, 0.35 * strike, 0, 0);
  applyEuler(bones.LeftArm, rest, 1.2, 0.12, 0.18);
  applyEuler(bones.RightArm, rest, 0.95, -0.08, -0.12);
  applyEuler(bones.LeftForeArm, rest, -0.55, 0, 0);
  applyEuler(bones.RightForeArm, rest, -0.45, 0, 0);
}

function poseCelebrate(bones, rest, u) {
  const hop = Math.abs(Math.sin(u * Math.PI * 2));
  if (bones.Hips) bones.Hips.position.y = rest[bones.Hips.name].p.y + hop * 0.07;
  applyEuler(bones.LeftArm, rest, -1.55, 0.08, 0.25);
  applyEuler(bones.RightArm, rest, -1.55, -0.08, -0.25);
  applyEuler(bones.LeftForeArm, rest, -0.2, 0, 0);
  applyEuler(bones.RightForeArm, rest, -0.2, 0, 0);
  applyEuler(bones.Spine, rest, -0.1, Math.sin(u * Math.PI * 2) * 0.14, 0);
  applyEuler(bones.Head, rest, -0.12, 0, 0);
  applyEuler(bones.LeftUpLeg, rest, 0.1, 0, 0);
  applyEuler(bones.RightUpLeg, rest, 0.1, 0, 0);
}

function poseSad(bones, rest) {
  applyEuler(bones.Spine, rest, 0.32, 0, 0);
  applyEuler(bones.Neck, rest, 0.2, 0, 0);
  applyEuler(bones.Head, rest, 0.16, 0, 0);
  applyEuler(bones.LeftArm, rest, 0.2, 0, 0.08);
  applyEuler(bones.RightArm, rest, 0.2, 0, -0.08);
}

function poseDive(bones, rest, u, dir, high) {
  const k = Math.min(1, u * 1.15);
  const reach = Math.sin(Math.min(1, u) * Math.PI * 0.5);
  if (bones.Hips) bones.Hips.position.y = rest[bones.Hips.name].p.y - 0.04 * k;
  applyEuler(bones.Hips, rest, high ? -0.15 : 0.2, dir * 0.15 * k, dir * 0.55 * k);
  applyEuler(bones.Spine, rest, high ? -0.18 : 0.16, dir * 0.1, dir * 0.2 * k);
    applyEuler(bones.LeftArm, rest, high ? -1.8 * reach : 0.2, 0.1, -1.15 * reach);
    applyEuler(bones.RightArm, rest, high ? -1.8 * reach : 0.2, -0.1, 1.15 * reach);
  applyEuler(bones.LeftForeArm, rest, -0.1, 0, 0);
  applyEuler(bones.RightForeArm, rest, -0.1, 0, 0);
  applyEuler(bones.LeftUpLeg, rest, 0.35 * k, 0, dir * 0.12);
  applyEuler(bones.RightUpLeg, rest, 0.2 * k, 0, dir * 0.12);
  applyEuler(bones.LeftLeg, rest, -0.25 * k, 0, 0);
  applyEuler(bones.RightLeg, rest, -0.2 * k, 0, 0);
}

function poseSave(bones, rest, u) {
  const k = Math.min(1, u);
  applyEuler(bones.Spine, rest, 0.2 * (1 - k) + 0.08, 0, 0);
  applyEuler(bones.LeftArm, rest, 0.7, 0.2, 0.15);
  applyEuler(bones.RightArm, rest, 0.7, -0.2, -0.15);
  applyEuler(bones.LeftForeArm, rest, -0.8, 0, 0);
  applyEuler(bones.RightForeArm, rest, -0.8, 0, 0);
  applyEuler(bones.LeftUpLeg, rest, 0.25, 0, 0);
  applyEuler(bones.RightUpLeg, rest, 0.25, 0, 0);
}

export async function loadActors(quality) {
  const loader = new GLTFLoader();
  const [michelle, soldier] = await Promise.all([
    loader.loadAsync('./models/michelle.glb'),
    loader.loadAsync('./models/soldier.glb')
  ]);

  michelle.scene.updateMatrixWorld(true);
  soldier.scene.updateMatrixWorld(true);
  reshapeSource(michelle.scene);
  michelle.scene.updateMatrixWorld(true);
  const sourceRest = restWorldQuats(soldier.scene);
  const targetRest = restWorldQuats(michelle.scene);
  const bakeRoot = cloneSkinned(michelle.scene);

  const loco = {};
  for (const clip of soldier.animations) {
    if (!['Idle', 'Walk', 'Run'].includes(clip.name)) continue;
    try {
      loco[clip.name] = bakeRetargetClip(bakeRoot, soldier.scene, clip, clip.name, sourceRest, targetRest);
    } catch (e) {
      console.warn('retarget', clip.name, e);
    }
  }

  const numberMap = numberTexture('#ffffff');

  function makePerson(role, loadout, keeper) {
    const root = cloneSkinned(michelle.scene);
    const kit = kitFor(role, loadout, keeper);
    root.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = quality !== 'low';
      o.receiveShadow = true;
      o.frustumCulled = false;
      const src = o.material;
      const mapImg = src.map && src.map.image;
      let map = src.map;
      try { if (mapImg) map = bakeKitTexture(o, mapImg, kit); } catch (e) { console.warn('kit recolor', e); }
      o.material = new THREE.MeshStandardMaterial({
        map,
        normalMap: src.normalMap || null,
        roughness: 0.58,
        metalness: 0.02
      });
    });

    const bones = {};
    ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm',
      'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot', 'LeftHand', 'RightHand',
      'LeftShoulder', 'RightShoulder'
    ].forEach(n => { bones[n] = findBone(root, n); });

    const rest = captureRest(root);

    addKitShell(bones, kit, role === 'keeper');
    if (bones.Head) {
      const hairMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(kit.hair[0] / 255, kit.hair[1] / 255, kit.hair[2] / 255),
        roughness: 0.48
      });
      const hair = new THREE.Group();
      const cap = new THREE.Mesh(new THREE.SphereGeometry(9.6, 18, 14), hairMat);
      cap.scale.set(0.98, 0.82, 1.05);
      cap.position.set(0, 10.2, -0.8);
      hair.add(cap);
      if (role === 'annie') {
        const tail = new THREE.Mesh(new THREE.CapsuleGeometry(2.3, 22, 6, 10), hairMat);
        tail.position.set(0, -8, -11.5);
        tail.rotation.x = 0.25;
        const tie = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0x8b1c2c, roughness: 0.45 }));
        tie.position.set(0, 3.2, -10.2);
        hair.add(tie, tail);
      }
      bones.Head.add(hair);
    }
    if (role === 'annie' && bones.Spine2) {
      const badge = new THREE.Mesh(
        new THREE.PlaneGeometry(16, 18),
        new THREE.MeshBasicMaterial({ map: numberMap, transparent: true, depthWrite: false, side: THREE.DoubleSide })
      );
      badge.position.set(0, -6, -16.2);
      badge.rotation.y = Math.PI;
      bones.Spine2.add(badge);
    }
    if (kit.gloves) {
      const gMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f7, roughness: 0.42 });
      const cuffMat = new THREE.MeshStandardMaterial({ color: 0x1c1e24, roughness: 0.5 });
      ['LeftHand', 'RightHand'].forEach(n => {
        if (!bones[n]) return;
        const glove = new THREE.Mesh(new THREE.SphereGeometry(6.4, 12, 10), gMat);
        glove.scale.set(1.15, 0.72, 1.55);
        glove.position.set(0, 4.5, 1.2);
        glove.castShadow = quality !== 'low';
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.0, 4.5, 10), cuffMat);
        cuff.position.set(0, -1.5, 0);
        bones[n].add(glove, cuff);
      });
    }

    const clips = {};
    clips.Idle = bakeClip(root, rest, 'Idle', 2.2, (_, t) => poseReady(bones, rest, false, t));
    if (loco.Run) clips.Run = loco.Run;
    else clips.Run = clips.Idle;
    if (loco.Walk) clips.Walk = loco.Walk;
    else clips.Walk = clips.Idle;
    clips.Ready = bakeClip(root, rest, 'Ready', 1.4, (_, t) => poseReady(bones, rest, role === 'keeper', t));
    clips.Kick = bakeClip(root, rest, 'Kick', 0.62, (u) => poseKick(bones, rest, u));
    clips.Celebrate = bakeClip(root, rest, 'Celebrate', 0.85, (u) => poseCelebrate(bones, rest, u));
    clips.Sad = bakeClip(root, rest, 'Sad', 0.45, () => poseSad(bones, rest));
    clips.DiveL = bakeClip(root, rest, 'DiveL', 0.48, (u) => poseDive(bones, rest, u, -1, false));
    clips.DiveR = bakeClip(root, rest, 'DiveR', 0.48, (u) => poseDive(bones, rest, u, 1, false));
    clips.DiveHigh = bakeClip(root, rest, 'DiveHigh', 0.48, (u) => poseDive(bones, rest, u, 0, true));
    clips.Save = bakeClip(root, rest, 'Save', 0.4, (u) => poseSave(bones, rest, u));

    const mixer = new THREE.AnimationMixer(root);
    const actions = {};
    Object.values(clips).forEach(clip => {
      const action = mixer.clipAction(clip);
      action.enabled = true;
      action.setEffectiveWeight(0);
      actions[clip.name] = action;
    });

    const group = new THREE.Group();
    group.add(root);
    group.userData = { role, root, bones, rest, mixer, actions, current: null };
    playAction(group, role === 'keeper' ? 'Ready' : 'Idle', 0);
    mixer.update(1 / 30);
    return group;
  }

  return { makePerson, loco: Object.keys(loco) };
}

export function playAction(person, name, fade = 0.18) {
  const { actions, current } = person.userData;
  if (!actions[name] || current === name) return;
  const next = actions[name];
  next.reset();
  next.enabled = true;
  next.setEffectiveWeight(1);
  next.play();
  if (name === 'Kick' || name === 'Sad' || name === 'Save' || name.startsWith('Dive')) {
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
  } else {
    next.setLoop(THREE.LoopRepeat, Infinity);
  }
  if (current && actions[current]) actions[current].crossFadeTo(next, fade, false);
  else next.setEffectiveWeight(1);
  person.userData.current = name;
}

export function updatePerson(person, dt) {
  person.userData.mixer.update(dt);
}
