import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const OUTFIELD_HEIGHT = 1.68;
const KEEPER_HEIGHT = 1.76;

function kitFor(role, loadout, keeper) {
  const boots = {
    original: [22, 22, 26],
    lime: [150, 220, 48],
    t90gold: [214, 172, 46],
    pink: [232, 96, 154]
  }[loadout.boots] || [22, 22, 26];
  if (role === 'annie') {
    const home = loadout.kit !== 'away';
    return {
      shirt: home ? [214, 20, 32] : [20, 62, 162],
      shorts: home ? [244, 244, 248] : [16, 24, 62],
      socks: home ? [214, 20, 32] : [20, 62, 162],
      hair: [236, 200, 108],
      skin: [232, 188, 156],
      fairSkin: true,
      recolorFace: true,
      boots,
      gloves: null,
      number: true,
      band: home ? [246, 246, 250] : [236, 200, 108]
    };
  }
  if (role === 'olivia') {
    return { shirt: [242, 92, 14], shorts: [224, 76, 10], socks: [242, 98, 18], hair: [92, 54, 30], skin: [222, 174, 140], recolorFace: true, boots: [28, 28, 32], gloves: null, number: false, band: [248, 120, 28] };
  }
  const col = keeper === 'hannah' ? [222, 168, 24] : keeper === 'mia' ? [28, 86, 204] : [18, 138, 72];
  const kHair = keeper === 'hannah' ? [74, 48, 30] : keeper === 'mia' ? [34, 24, 20] : [110, 74, 44];
  const kSkin = keeper === 'chloe' ? [224, 178, 144] : null;
  return { shirt: col, shorts: [20, 22, 28], socks: col, hair: kHair, skin: kSkin, recolorFace: !!kSkin, boots: [18, 18, 20], gloves: [242, 242, 246], number: false, band: col };
}

function rgb(c) { return new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace); }

function kitMaterial(source, kit, cuts) {
  const mat = source.clone();
  mat.roughness = 0.62;
  mat.metalness = 0.02;
  mat.normalMap = null;
  mat.roughnessMap = null;
  mat.metalnessMap = null;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uShirt = { value: rgb(kit.shirt) };
    shader.uniforms.uShorts = { value: rgb(kit.shorts) };
    shader.uniforms.uSocks = { value: rgb(kit.socks) };
    shader.uniforms.uBoots = { value: rgb(kit.boots) };
    const skinCol = kit.skin ? rgb(kit.skin) : new THREE.Color(0.30, 0.145, 0.075);
    shader.uniforms.uHair = { value: rgb(kit.hair) };
    shader.uniforms.uSkin = { value: skinCol };
    shader.uniforms.uGlove = { value: kit.gloves ? rgb(kit.gloves) : skinCol };
    shader.uniforms.uRecolorFace = { value: kit.recolorFace ? 1 : 0 };
    shader.uniforms.uFairSkin = { value: kit.fairSkin ? 1 : 0 };
    shader.uniforms.uKnee = { value: cuts.knee };
    shader.uniforms.uHem = { value: cuts.hem };
    shader.uniforms.uWaist = { value: cuts.waist };
    shader.uniforms.uAnkle = { value: cuts.ankle };
    shader.uniforms.uHairY = { value: cuts.hairY };
    shader.uniforms.uNeck = { value: cuts.neck };
    shader.uniforms.uSleeve = { value: kit.gloves ? 1 : 0 };
    mat.userData.cuts = cuts;
    mat.userData.shader = shader;
    shader.vertexShader = 'varying float vBindX; varying float vBindY; varying float vBindZ;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vBindX = position.x; vBindY = position.y; vBindZ = position.z;`
    );
    const bootCol = rgb(kit.boots);
    const bootLit = [bootCol.r, bootCol.g, bootCol.b].map(v => v.toFixed(4)).join(', ');
    shader.fragmentShader = [
      'uniform vec3 uShirt; uniform vec3 uShorts; uniform vec3 uSocks; uniform vec3 uBoots; uniform vec3 uHair; uniform vec3 uSkin; uniform vec3 uGlove;',
      'uniform float uKnee; uniform float uHem; uniform float uWaist; uniform float uAnkle; uniform float uHairY; uniform float uNeck; uniform float uSleeve; uniform float uRecolorFace; uniform float uFairSkin;',
      'varying float vBindX; varying float vBindY; varying float vBindZ;',
      shader.fragmentShader
    ].join('\n').replace('#include <map_fragment>', `#include <map_fragment>
      vec3 src = diffuseColor.rgb;
      float lum = dot(src, vec3(0.2126, 0.7152, 0.0722));
      vec3 srgb = pow(max(src, vec3(0.0)), vec3(0.4545));
      bool coralPx = srgb.r > 0.38 && srgb.g > 0.08 && srgb.r > srgb.g + 0.10 && srgb.r > srgb.b + 0.12;
      bool darkHairTone = lum < 0.075 && !coralPx;
      bool ponytailPx = vBindY > 1.12 && vBindY < uHairY && vBindZ < -0.045 && abs(vBindX) < 0.16 && darkHairTone;
      bool headHairPx = vBindY >= uHairY && (vBindZ < 0.015 || vBindY > uHairY + 0.12) && darkHairTone;
      bool handPx = abs(vBindX) > 0.33 && vBindY > 0.72 && vBindY < 1.02;
      bool armPx = abs(vBindX) > 0.22 && vBindY > 0.72 && vBindY < 1.42;
      bool shortSleevePx = abs(vBindX) > 0.15 && abs(vBindX) < 0.34 && vBindY > 1.17 && vBindY < 1.38;
      bool longSleevePx = uSleeve > 0.5 && abs(vBindX) > 0.15 && vBindY > 0.98 && vBindY < 1.38;
      bool strapPx = coralPx && vBindY > 1.30 && vBindY < uHairY && abs(vBindX) < 0.16;
      float shade = 0.96;
      float skinMask = 0.0;
      float skinShade = clamp(0.92 + lum * 0.12, 0.84, 1.04);
      float hairShade = clamp(0.68 + lum * 5.2, 0.62, 1.08);
      if (vBindY < uAnkle) {
        float sole = vBindY < 0.035 ? 0.55 : 1.0;
        diffuseColor.rgb = vec3(${bootLit}) * 0.78 * sole;
      } else if (headHairPx || ponytailPx) {
        diffuseColor.rgb = uHair * hairShade;
      } else if (vBindY >= uHairY) {
        bool faceSkin = uRecolorFace > 0.5 && lum >= 0.045 && lum < (uFairSkin > 0.5 ? 0.8 : 0.42) && srgb.r > srgb.b + 0.04;
        diffuseColor.rgb = faceSkin ? uSkin * clamp(0.76 + lum * 1.15, 0.74, 1.06) : src;
        if (faceSkin && uFairSkin > 0.5) {
          // Keep the original eyebrows, eyes, nose and mouth detail on the lighter skin.
          float faceDetail = clamp(pow(lum / 0.12, 1.65), 0.18, 1.04);
          diffuseColor.rgb = uSkin * faceDetail;
          skinMask = 1.0;
        }
      } else if (uSleeve > 0.5 && handPx) {
        diffuseColor.rgb = uGlove * skinShade;
      } else if (shortSleevePx || longSleevePx || strapPx) {
        diffuseColor.rgb = uShirt * shade;
      } else if (armPx) {
        diffuseColor.rgb = uSkin * skinShade;
        skinMask = 1.0;
      } else if (vBindY >= uNeck) {
        bool neckSkin = uRecolorFace > 0.5 && lum >= 0.04 && lum < 0.42 && srgb.r > srgb.b + 0.03;
        diffuseColor.rgb = neckSkin ? uSkin * clamp(0.78 + lum * 1.1, 0.76, 1.05) : src;
        if (neckSkin && uFairSkin > 0.5) {
          diffuseColor.rgb = uSkin;
          skinMask = 1.0;
        }
      } else if (vBindY >= uWaist - 0.015) {
        diffuseColor.rgb = uShirt * shade;
      } else if (vBindY >= uHem) {
        diffuseColor.rgb = uShorts * shade;
      } else if (vBindY >= uKnee) {
        diffuseColor.rgb = uSkin * skinShade;
        skinMask = 1.0;
      } else {
        float pad = (vBindY > uAnkle + 0.05 && vBindY < uKnee - 0.04 && vBindZ > 0.005) ? 0.96 : 1.0;
        float band = (vBindY > uKnee - 0.045) ? 0.94 : 1.0;
        diffuseColor.rgb = uSocks * shade * pad * band;
      }
    `);
    // The stadium lights leave the players' skin dark and desaturated. Keep
    // Annie's intended linear skin colour, with enough scene lighting for shape.
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      if (uFairSkin > 0.5 && skinMask > 0.5) {
        float lit = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)) / max(0.01, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
        float facing = abs(dot(normalize(normal), normalize(vViewPosition)));
        float keyLight = abs(dot(normalize(normal), normalize(vec3(-0.35, 0.45, 0.82))));
        float form = 0.48 + 0.12 * facing + 0.28 * keyLight + 0.18 * clamp(lit, 0.0, 1.0);
        outgoingLight = diffuseColor.rgb * form;
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'kit20-' + (kit.fairSkin ? 'fair-' : '') + kit.shirt.join(',') + '-' + kit.boots.join(',') + '-' + kit.hair.join(',') + '-' + (kit.recolorFace ? 'rf' : 'orig') + '-' + (kit.gloves ? 'gk' : 'out');
  return mat;
}

function numberTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 128, 128);
  x.fillStyle = '#ffffff';
  x.font = 'bold 96px Arial';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('9', 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function localPerMeter(bone) {
  const s = new THREE.Vector3();
  bone.getWorldScale(s);
  return 1 / Math.max(0.0001, s.x);
}

function fingerDirection(root, hand, fallback) {
  let mesh = null;
  root.traverse(o => { if (!mesh && o.isSkinnedMesh) mesh = o; });
  if (!mesh || !mesh.skeleton) return fallback;
  const boneIndex = mesh.skeleton.bones.indexOf(hand);
  if (boneIndex < 0) return fallback;
  const pos = mesh.geometry.attributes.position;
  const idx = mesh.geometry.attributes.skinIndex;
  const wt = mesh.geometry.attributes.skinWeight;
  if (!idx || !wt) return fallback;
  mesh.updateMatrixWorld(true);
  hand.updateMatrixWorld(true);
  const handW = hand.getWorldPosition(new THREE.Vector3());
  const pts = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 2) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (idx.getComponent(i, k) === boneIndex) w += wt.getComponent(i, k);
    if (w < 0.45) continue;
    v.fromBufferAttribute(pos, i);
    mesh.localToWorld(v);
    pts.push(v.clone());
  }
  if (pts.length < 8) return fallback;
  pts.sort((a, b) => b.distanceToSquared(handW) - a.distanceToSquared(handW));
  const tip = new THREE.Vector3();
  const take = Math.max(6, Math.floor(pts.length * 0.18));
  for (let i = 0; i < take; i++) tip.add(pts[i]);
  tip.multiplyScalar(1 / take);
  const dir = tip.sub(handW);
  return dir.lengthSq() > 1e-6 ? dir.normalize() : fallback;
}

function addKitPieces(root, bones, kit, quality, numberMap) {
  root.updateMatrixWorld(true);
  if (kit.number && bones.Spine) {
    const u = localPerMeter(bones.Spine);
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.13 * u, 0.16 * u),
      new THREE.MeshBasicMaterial({ map: numberMap, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    );
    badge.position.set(0, -0.02 * u, -0.12 * u);
    badge.rotation.y = Math.PI;
    bones.Spine.add(badge);
  }

  if (kit.gloves) {
    const cuffMat = new THREE.MeshStandardMaterial({ color: 0x1c1e24, roughness: 0.5 });
    [['LeftHand', 'LeftForeArm'], ['RightHand', 'RightForeArm']].forEach(([handName, armName]) => {
      if (!bones[handName] || !bones[armName]) return;
      const hand = bones[handName];
      const u = localPerMeter(hand);
      const handW = hand.getWorldPosition(new THREE.Vector3());
      const armW = bones[armName].getWorldPosition(new THREE.Vector3());
      const alongW = fingerDirection(root, hand, handW.clone().sub(armW).normalize());
      const along = hand.worldToLocal(handW.clone().add(alongW)).sub(hand.worldToLocal(handW.clone())).normalize();
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.034 * u, 0.038 * u, 0.046 * u, 12), cuffMat);
      cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along);
      cuff.position.copy(along).multiplyScalar(-0.004 * u);
      cuff.castShadow = quality !== 'low';
      hand.add(cuff);
    });
  }

  if (bones.Head) {
    const u = localPerMeter(bones.Head);
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.078 * u, 0.008 * u, 8, 20),
      new THREE.MeshStandardMaterial({ color: rgb(kit.band), roughness: 0.55 })
    );
    band.rotation.x = Math.PI / 2.05;
    band.position.set(0, 0.144 * u, 0.022 * u);
    bones.Head.add(band);
  }
}

function captureRest(root) {
  const rest = {};
  root.traverse(o => {
    if (o.isBone) rest[o.name] = { q: o.quaternion.clone(), p: o.position.clone(), s: o.scale.clone() };
  });
  return rest;
}

function resetPose(root, rest) {
  root.traverse(o => {
    if (o.isBone && rest[o.name]) {
      o.quaternion.copy(rest[o.name].q);
      o.position.copy(rest[o.name].p);
      o.scale.copy(rest[o.name].s);
    }
  });
}

function applyEuler(bone, rest, x, y, z) {
  if (!bone || !rest[bone.name]) return;
  bone.quaternion.copy(rest[bone.name].q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ')));
}

function bakeClip(root, rest, name, duration, poseAt) {
  const bones = [];
  root.traverse(o => { if (o.isBone) bones.push(o); });
  const fps = 30;
  const frames = Math.max(2, Math.round(duration * fps) + 1);
  const times = [];
  const quats = bones.map(() => []);
  const positions = bones.map(() => []);
  const scales = bones.map(() => []);
  for (let i = 0; i < frames; i++) {
    const t = (i / (frames - 1)) * duration;
    resetPose(root, rest);
    poseAt(t / duration, t);
    root.updateMatrixWorld(true);
    times.push(t);
    bones.forEach((b, bi) => {
      quats[bi].push(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      positions[bi].push(b.position.x, b.position.y, b.position.z);
      scales[bi].push(b.scale.x, b.scale.y, b.scale.z);
    });
  }
  resetPose(root, rest);
  const tracks = [];
  bones.forEach((b, bi) => {
    tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, quats[bi]));
    tracks.push(new THREE.VectorKeyframeTrack(b.name + '.position', times, positions[bi]));
    tracks.push(new THREE.VectorKeyframeTrack(b.name + '.scale', times, scales[bi]));
  });
  return new THREE.AnimationClip(name, duration, tracks);
}

function poseIdle(bones, rest, t) {
  const breath = Math.sin(t * 2.1) * 0.012;
  applyEuler(bones.Spine, rest, 0.03 + breath, 0, 0);
  applyEuler(bones.LeftArm, rest, 0.06, 0.04, -0.42);
  applyEuler(bones.RightArm, rest, 0.06, -0.04, 0.42);
  applyEuler(bones.LeftForeArm, rest, 0.18, 0, 0);
  applyEuler(bones.RightForeArm, rest, 0.18, 0, 0);
  applyEuler(bones.Head, rest, 0.02, 0, 0);
}

function poseReady(bones, rest, keeper, t) {
  if (!keeper) {
    poseIdle(bones, rest, t);
    return;
  }
  const bounce = Math.sin(t * 6.2) * 0.45;
  if (bones.Hips && rest.Hips) bones.Hips.position.y = rest.Hips.p.y - 16 + bounce;
  applyEuler(bones.Hips, rest, 0.10, 0, 0);
  applyEuler(bones.LeftUpLeg, rest, -0.48, 0.12, -0.22);
  applyEuler(bones.RightUpLeg, rest, -0.48, -0.12, 0.22);
  applyEuler(bones.LeftLeg, rest, 0.98, 0, 0);
  applyEuler(bones.RightLeg, rest, 0.98, 0, 0);
  applyEuler(bones.LeftFoot, rest, -0.18, 0.10, 0);
  applyEuler(bones.RightFoot, rest, -0.18, -0.10, 0);
  applyEuler(bones.Spine02, rest, 0.24, 0, 0);
  applyEuler(bones.Spine, rest, 0.08, 0, 0);
  applyEuler(bones.LeftShoulder, rest, 0, 0, -0.06);
  applyEuler(bones.RightShoulder, rest, 0, 0, 0.06);
  // Hands stay open and forward, ready to push, rather than clasped at the waist.
  applyEuler(bones.LeftArm, rest, 1.12, 0.04, -0.18);
  applyEuler(bones.RightArm, rest, 1.12, -0.04, 0.18);
  applyEuler(bones.LeftForeArm, rest, 0.24, 0, 0);
  applyEuler(bones.RightForeArm, rest, 0.24, 0, 0);
  applyEuler(bones.Head, rest, -0.08, 0, 0);
}

function smooth01(t) {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

function mix(a, b, t) { return a + (b - a) * t; }

function poseKick(bones, rest, t) {
  // Contact is locked at u=0.40, the frame the ball leaves. The plant foot stays
  // beside the ball. The kicking foot comes from behind, laces into the rear of
  // the ball, then follows through after the ball has gone.
  const hop = t < 0.16 ? Math.sin((t / 0.16) * Math.PI) : 0;
  const plant = smooth01((t - 0.14) / 0.12);
  // Drive finishes at u=0.40, the frame the ball leaves. The swing stays in the
  // backswing until the last frames so the boot meets the ball as it goes.
  const back = t < 0.32 ? smooth01((t - 0.16) / 0.14) : (t < 0.40 ? 1 - smooth01((t - 0.32) / 0.08) : 0);
  // Finish the swing with the boot still behind the ball. The previous drive
  // carried the toe through the ball centre, so contact looked like a stamp.
  const drive = t < 0.362 ? 0 : (t < 0.40 ? smooth01((t - 0.362) / 0.038) : 1);
  const follow = t < 0.40 ? 0 : smooth01((t - 0.40) / 0.18);
  const land = t < 0.70 ? 0 : smooth01((t - 0.70) / 0.18);
  const settle = t < 0.84 ? 0 : smooth01((t - 0.84) / 0.16);
  const held = 1 - settle;
  const contact = drive * (1 - follow) * held;
  const through = follow * (1 - land) * held;

  if (bones.Hips && rest.Hips) {
    bones.Hips.position.y = rest.Hips.p.y - 7.0 * plant * held + 7.2 * hop;
  }

  // Planted left foot stays beside the ball, level with it, knee flexed onto the turf.
  applyEuler(bones.LeftUpLeg, rest, mix(-0.08, -0.72, plant) * held - 1.25 * hop, 0.08 * plant, 0.04 * plant);
  applyEuler(bones.LeftLeg, rest, mix(0.12, 0.46, plant) * held + 1.65 * hop, 0, 0);
  applyEuler(bones.LeftFoot, rest, mix(-0.04, -0.02, plant) * held - 0.30 * hop, 0.06 * plant, 0);

  // Contact at u=0.40: knee flexed, laces meeting the rear of the ball.
  // Follow-through after that carries the boot past the spot the ball left.
  const thigh = mix(mix(0.06, 0.52, back), -0.58, drive);
  const knee = mix(mix(0.18, 1.12, back), 0.78, drive);
  const ankle = mix(mix(-0.10, -0.28, back), -0.16, drive);
  const swingThigh = mix(thigh, -1.18, follow);
  const swingKnee = mix(knee, 0.26, follow);
  const swingAnkle = mix(ankle, -0.28, follow);
  applyEuler(bones.RightUpLeg, rest, mix(swingThigh, -0.12, land) * held, -0.05 * drive, 0.05 * drive);
  applyEuler(bones.RightLeg, rest, mix(swingKnee, 0.18, land) * held, 0, 0);
  applyEuler(bones.RightFoot, rest, mix(swingAnkle, -0.08, land) * held, 0, 0);

  applyEuler(bones.Hips, rest, 0.06 * plant * held + 0.08 * contact + 0.10 * through, 0.05 * contact + 0.10 * through, -0.02 * contact);
  applyEuler(bones.Spine02, rest, 0.08 * plant * held + 0.12 * contact + 0.10 * through, 0.04 * contact, 0);
  applyEuler(bones.Spine, rest, 0.03 * plant * held + 0.04 * contact, 0.03 * contact, 0);
  applyEuler(bones.LeftArm, rest, (0.16 * plant + 1.02 * contact + 0.40 * through) * held, 0.08, -0.30 - 0.26 * contact);
  applyEuler(bones.RightArm, rest, (-0.70 * back - 0.30 * contact - 0.36 * through) * held, 0, 0.28 + 0.14 * back);
  applyEuler(bones.LeftForeArm, rest, 0.16 + 0.08 * contact, 0, 0);
  applyEuler(bones.RightForeArm, rest, 0.16 + 0.20 * back, 0, 0);
  applyEuler(bones.Head, rest, 0.16 * plant * held + 0.04 * contact, 0.02 * contact, 0);
}

function aimBone(root, bone, child, direction) {
  root.updateMatrixWorld(true);
  const start = bone.getWorldPosition(new THREE.Vector3());
  const current = child.getWorldPosition(new THREE.Vector3()).sub(start).normalize();
  const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
  const target = direction.clone().normalize().applyQuaternion(rootQ);
  const worldQ = new THREE.Quaternion().setFromUnitVectors(current, target).multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
  const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  bone.quaternion.copy(parentQ.multiply(worldQ));
  root.updateMatrixWorld(true);
}

function poseCelebrate(bones, rest, u, root) {
  const rise = smooth01(Math.min(1, u * 2.4));
  const pump = Math.max(0, Math.sin(Math.min(1, u) * Math.PI * 3.0));
  if (bones.Hips && rest.Hips) bones.Hips.position.y = rest.Hips.p.y - 1.4 + 1.6 * pump;
  applyEuler(bones.Hips, rest, -0.04 * rise, 0.04 * rise, 0);
  applyEuler(bones.Spine02, rest, -0.08 * rise, 0.03 * rise, 0);
  applyEuler(bones.Spine, rest, -0.04 * rise, 0.02 * rise, 0);
  applyEuler(bones.Head, rest, -0.06 * rise, 0.08 * rise, 0);
  // Lift the right arm out to the side and then straight up, clear of the face.
  applyEuler(bones.LeftShoulder, rest, 0, 0, -0.04);
  applyEuler(bones.RightShoulder, rest, 0, 0, 0.12 * rise);
  applyEuler(bones.LeftArm, rest, 0.22 + 0.16 * rise, 0.08, -0.62);
  applyEuler(bones.RightArm, rest, 0.10, 0, 0.65);
  applyEuler(bones.LeftForeArm, rest, 0.92, 0, 0);
  applyEuler(bones.RightForeArm, rest, 0.22 + 0.14 * pump * rise, 0, 0);
  if (root && bones.RightArm && bones.RightForeArm && bones.RightHand) {
    const angle = mix(-1.15, 1.25 + 0.08 * pump, rise);
    const lift = (a) => new THREE.Vector3(-Math.cos(a), Math.sin(a), 0.10);
    aimBone(root, bones.RightArm, bones.RightForeArm, lift(angle));
    aimBone(root, bones.RightForeArm, bones.RightHand, lift(angle + 0.12 * rise));
  }
  applyEuler(bones.LeftUpLeg, rest, -0.04, 0.06, 0.06);
  applyEuler(bones.RightUpLeg, rest, 0.02, -0.05, -0.06);
  applyEuler(bones.LeftLeg, rest, 0.14 + 0.05 * pump, 0, 0);
  applyEuler(bones.RightLeg, rest, 0.12 + 0.04 * pump, 0, 0);
  applyEuler(bones.LeftFoot, rest, -0.03, 0.04, 0);
  applyEuler(bones.RightFoot, rest, -0.03, -0.04, 0);
}

function poseSad(bones, rest) {
  applyEuler(bones.Spine02, rest, 0.22, 0, 0);
  applyEuler(bones.Head, rest, 0.38, 0, 0);
  applyEuler(bones.LeftArm, rest, 0.10, 0, -0.70);
  applyEuler(bones.RightArm, rest, 0.10, 0, 0.70);
  applyEuler(bones.LeftForeArm, rest, 0.28, 0, 0);
  applyEuler(bones.RightForeArm, rest, 0.28, 0, 0);
}

function poseDive(bones, rest, u, dir, high, low) {
  const t = Math.min(1, Math.max(0, u));
  // Reach finishes as the ball arrives. An earlier extend laid the keeper on
  // the turf while the ball was still in flight.
  const push = smooth01(t / 0.22);
  const extend = smooth01((t - 0.14) / 0.78);
  const drop = smooth01((t - 0.92) / 0.08);
  const side = dir || 0;
  poseReady(bones, rest, true, 0);
  if (push <= 0 && drop <= 0) return;
  if (low && side) {
    // Low corner: drop the hips and lead with both gloves down to the ball.
    // The mid-height dive kept the hands near a metre up, so a low shot ran under them.
    if (bones.Hips && rest.Hips) {
      bones.Hips.position.y = rest.Hips.p.y - 16 - 24 * extend - 8 * drop;
    }
    applyEuler(bones.Hips, rest, 0.12 * extend, side * 0.04 * extend, -side * (0.42 * push + 0.83 * extend + 0.20 * drop));
    applyEuler(bones.Spine02, rest, 0.10 * extend, side * 0.04 * extend, -side * 0.10 * extend);
    applyEuler(bones.Spine, rest, 0.04 * extend, side * 0.03 * extend, -side * 0.04 * extend);
    if (side < 0) {
      applyEuler(bones.LeftArm, rest, mix(1.12, 2.60, extend), 0.15 * extend, mix(-0.18, -0.60, extend));
      applyEuler(bones.RightArm, rest, mix(1.12, 2.50, extend), 0.10 * extend, mix(0.18, -0.45, extend));
      applyEuler(bones.LeftShoulder, rest, 0, 0, -0.16 * extend);
      applyEuler(bones.RightShoulder, rest, 0, 0, -0.08 * extend);
      applyEuler(bones.LeftUpLeg, rest, mix(-0.48, 0.22, extend), 0.02, mix(-0.22, -0.04, extend));
      applyEuler(bones.RightUpLeg, rest, mix(-0.48, 0.10, extend), -0.02, mix(0.22, 0.10, extend));
    } else {
      applyEuler(bones.RightArm, rest, mix(1.12, 2.60, extend), 0.15 * extend, mix(0.18, 0.60, extend));
      applyEuler(bones.LeftArm, rest, mix(1.12, 2.50, extend), 0.10 * extend, mix(-0.18, 0.45, extend));
      applyEuler(bones.RightShoulder, rest, 0, 0, 0.16 * extend);
      applyEuler(bones.LeftShoulder, rest, 0, 0, 0.08 * extend);
      applyEuler(bones.RightUpLeg, rest, mix(-0.48, 0.22, extend), -0.02, mix(0.22, 0.04, extend));
      applyEuler(bones.LeftUpLeg, rest, mix(-0.48, 0.10, extend), 0.02, mix(-0.22, -0.10, extend));
    }
    applyEuler(bones.LeftLeg, rest, mix(0.98, 0.20, extend), 0, 0);
    applyEuler(bones.RightLeg, rest, mix(0.98, 0.18, extend), 0, 0);
    applyEuler(bones.LeftForeArm, rest, 0.12, 0, 0);
    applyEuler(bones.RightForeArm, rest, 0.12, 0, 0);
    applyEuler(bones.LeftFoot, rest, 0.10 * extend, 0.04, 0);
    applyEuler(bones.RightFoot, rest, 0.10 * extend, -0.04, 0);
    applyEuler(bones.Head, rest, 0.08 * extend, side * 0.16 * extend, -side * 0.04 * extend);
    return;
  }
  if (high && !side) {
    if (bones.Hips && rest.Hips) {
      bones.Hips.position.y = rest.Hips.p.y - 16 + 8 * push * (1 - drop) - 2 * extend - 22 * drop;
    }
    applyEuler(bones.Hips, rest, -0.10 * push - 0.08 * drop, 0, 0);
    applyEuler(bones.Spine02, rest, -0.08 * push + 0.10 * drop, 0, 0);
    applyEuler(bones.LeftArm, rest, mix(1.12, 2.72, extend), 0.18 * extend, -0.10);
    applyEuler(bones.RightArm, rest, mix(1.12, 2.74, extend), -0.18 * extend, 0.10);
    applyEuler(bones.LeftForeArm, rest, 0.04, 0, 0);
    applyEuler(bones.RightForeArm, rest, 0.04, 0, 0);
    applyEuler(bones.LeftUpLeg, rest, mix(-0.42, -0.18, push) + 0.22 * drop, 0.06, -0.10);
    applyEuler(bones.RightUpLeg, rest, mix(-0.42, -0.16, push) + 0.22 * drop, -0.06, 0.10);
    applyEuler(bones.LeftLeg, rest, mix(0.92, 0.62, push) + 0.28 * drop, 0, 0);
    applyEuler(bones.RightLeg, rest, mix(0.92, 0.58, push) + 0.28 * drop, 0, 0);
    applyEuler(bones.LeftFoot, rest, -0.10, 0.06, 0);
    applyEuler(bones.RightFoot, rest, -0.10, -0.06, 0);
    applyEuler(bones.Head, rest, -0.22 * push, 0, 0);
    return;
  }
  if (high && side) {
    // High corner: body leaves the ground toward the post, both hands reach up.
    if (bones.Hips && rest.Hips) {
      bones.Hips.position.y = rest.Hips.p.y - 8 + 16 * push * (1 - drop) - 2 * extend - 24 * drop;
    }
    applyEuler(bones.Hips, rest, -0.16 * extend, side * 0.06 * extend, -side * (0.46 * push + 0.92 * extend + 0.40 * drop));
    applyEuler(bones.Spine02, rest, -0.16 * extend, side * 0.05 * extend, -side * 0.12 * extend);
    applyEuler(bones.Spine, rest, -0.06 * extend, side * 0.03 * extend, -side * 0.04 * extend);
    if (side < 0) {
      applyEuler(bones.LeftArm, rest, mix(1.12, 3.18, extend), -0.16, mix(-0.18, -0.28, extend));
      applyEuler(bones.RightArm, rest, mix(1.12, 3.08, extend), -0.18, mix(0.18, -0.12, extend));
      applyEuler(bones.LeftUpLeg, rest, mix(-0.48, 0.18, extend), 0.02, mix(-0.22, -0.02, extend));
      applyEuler(bones.RightUpLeg, rest, mix(-0.48, 0.06, extend), -0.02, mix(0.22, 0.12, extend));
    } else {
      applyEuler(bones.RightArm, rest, mix(1.12, 3.18, extend), 0.16, mix(0.18, 0.28, extend));
      applyEuler(bones.LeftArm, rest, mix(1.12, 3.08, extend), 0.18, mix(-0.18, 0.12, extend));
      applyEuler(bones.RightUpLeg, rest, mix(-0.48, 0.18, extend), -0.02, mix(0.22, 0.02, extend));
      applyEuler(bones.LeftUpLeg, rest, mix(-0.48, 0.06, extend), 0.02, mix(-0.22, -0.12, extend));
    }
    applyEuler(bones.LeftLeg, rest, mix(0.98, 0.42, extend), 0, 0);
    applyEuler(bones.RightLeg, rest, mix(0.98, 0.38, extend), 0, 0);
    applyEuler(bones.LeftForeArm, rest, 0.04, 0, 0);
    applyEuler(bones.RightForeArm, rest, 0.04, 0, 0);
    applyEuler(bones.LeftFoot, rest, 0.08 * extend, 0.04, 0);
    applyEuler(bones.RightFoot, rest, 0.08 * extend, -0.04, 0);
    applyEuler(bones.Head, rest, -0.16 * extend, side * 0.18 * extend, -side * 0.04 * extend);
    return;
  }
  // Lateral dive: push off, both hands lead toward the corner, body follows, then drops.
  if (bones.Hips && rest.Hips) {
    bones.Hips.position.y = rest.Hips.p.y - 16 - 6 * extend - 42 * drop;
  }
  applyEuler(bones.Hips, rest, -0.08 * extend, side * 0.04 * extend, -side * (0.42 * push + 0.62 * extend + 0.55 * drop));
  applyEuler(bones.Spine02, rest, -0.12 * extend, side * 0.04 * extend, -side * 0.10 * extend);
  applyEuler(bones.Spine, rest, -0.05 * extend, side * 0.03 * extend, -side * 0.04 * extend);
  if (side < 0) {
    applyEuler(bones.LeftArm, rest, mix(1.12, 2.95, extend), -0.02, mix(-0.18, 0.02, extend));
    applyEuler(bones.RightArm, rest, mix(1.12, 2.82, extend), -0.04, mix(0.18, 0.06, extend));
    applyEuler(bones.LeftShoulder, rest, 0, 0, -0.16 * extend);
    applyEuler(bones.RightShoulder, rest, 0, 0, -0.08 * extend);
    applyEuler(bones.LeftUpLeg, rest, mix(-0.48, 0.28, extend), 0.02, mix(-0.22, -0.02, extend));
    applyEuler(bones.RightUpLeg, rest, mix(-0.48, 0.12, extend), -0.02, mix(0.22, 0.12, extend));
    applyEuler(bones.LeftLeg, rest, mix(0.98, 0.16, extend), 0, 0);
    applyEuler(bones.RightLeg, rest, mix(0.98, 0.14, extend), 0, 0);
  } else {
    applyEuler(bones.RightArm, rest, mix(1.12, 2.95, extend), 0.02, mix(0.18, -0.02, extend));
    applyEuler(bones.LeftArm, rest, mix(1.12, 2.82, extend), 0.04, mix(-0.18, -0.06, extend));
    applyEuler(bones.RightShoulder, rest, 0, 0, 0.16 * extend);
    applyEuler(bones.LeftShoulder, rest, 0, 0, 0.08 * extend);
    applyEuler(bones.RightUpLeg, rest, mix(-0.48, 0.28, extend), -0.02, mix(0.22, 0.02, extend));
    applyEuler(bones.LeftUpLeg, rest, mix(-0.48, 0.12, extend), 0.02, mix(-0.22, -0.12, extend));
    applyEuler(bones.RightLeg, rest, mix(0.98, 0.16, extend), 0, 0);
    applyEuler(bones.LeftLeg, rest, mix(0.98, 0.14, extend), 0, 0);
  }
  applyEuler(bones.LeftForeArm, rest, 0.04, 0, 0);
  applyEuler(bones.RightForeArm, rest, 0.04, 0, 0);
  applyEuler(bones.LeftFoot, rest, 0.10 * extend, 0.04, 0);
  applyEuler(bones.RightFoot, rest, 0.10 * extend, -0.04, 0);
  applyEuler(bones.Head, rest, -0.10 * extend, side * 0.16 * extend, -side * 0.04 * extend);
}

function poseLand(bones, rest, dir) {
  const side = dir || 1;
  // Lie on the hip and side. Arms stay tucked above the torso so a glove
  // cannot prop the keeper off the turf.
  if (bones.Hips && rest.Hips) bones.Hips.position.y = rest.Hips.p.y - 108;
  applyEuler(bones.Hips, rest, 0.04, side * 0.02, -side * 1.70);
  applyEuler(bones.Spine02, rest, 0.06, 0, -side * 0.06);
  applyEuler(bones.Spine, rest, 0.03, 0, -side * 0.03);
  if (side < 0) {
    applyEuler(bones.LeftUpLeg, rest, 0.42, 0.06, -0.10);
    applyEuler(bones.RightUpLeg, rest, 0.62, -0.04, 0.16);
    applyEuler(bones.LeftLeg, rest, 0.95, 0, 0);
    applyEuler(bones.RightLeg, rest, 1.05, 0, 0);
    applyEuler(bones.LeftArm, rest, 0.05, 0.15, -0.95);
    applyEuler(bones.RightArm, rest, 0.10, -0.10, 1.05);
    applyEuler(bones.LeftForeArm, rest, 1.35, 0, 0);
    applyEuler(bones.RightForeArm, rest, 1.25, 0, 0);
  } else {
    applyEuler(bones.RightUpLeg, rest, 0.42, -0.06, 0.10);
    applyEuler(bones.LeftUpLeg, rest, 0.62, 0.04, -0.16);
    applyEuler(bones.RightLeg, rest, 0.95, 0, 0);
    applyEuler(bones.LeftLeg, rest, 1.05, 0, 0);
    applyEuler(bones.RightArm, rest, 0.05, -0.15, 0.95);
    applyEuler(bones.LeftArm, rest, 0.10, 0.10, -1.05);
    applyEuler(bones.RightForeArm, rest, 1.35, 0, 0);
    applyEuler(bones.LeftForeArm, rest, 1.25, 0, 0);
  }
  applyEuler(bones.LeftFoot, rest, 0.10, 0.04, 0);
  applyEuler(bones.RightFoot, rest, 0.08, -0.04, 0);
  applyEuler(bones.Head, rest, 0.04, side * 0.10, side * 0.06);
}

function poseGetUp(bones, rest, u, dir) {
  const side = dir || 1;
  if (u < 0.20) {
    poseLand(bones, rest, side);
    return;
  }
  if (u < 0.58) {
    const k = smooth01((u - 0.20) / 0.38);
    // Roll off the side onto a knee and a planted foot. The support foot stays
    // the lowest point so the keeper never hangs above the turf.
    if (bones.Hips && rest.Hips) bones.Hips.position.y = rest.Hips.p.y - 46 + 14 * k;
    applyEuler(bones.Hips, rest, 0.34 - 0.08 * k, side * 0.10 * (1 - k), -side * 0.55 * (1 - k));
    applyEuler(bones.Spine02, rest, 0.30 - 0.06 * k, 0, -side * 0.06 * (1 - k));
    applyEuler(bones.Spine, rest, 0.08, 0, 0);
    if (side < 0) {
      applyEuler(bones.LeftUpLeg, rest, mix(-0.15, -0.95, k), 0.08, -0.10);
      applyEuler(bones.RightUpLeg, rest, mix(0.20, -0.35, k), -0.06, 0.12);
      applyEuler(bones.LeftLeg, rest, mix(0.55, 1.35, k), 0, 0);
      applyEuler(bones.RightLeg, rest, mix(0.42, 0.85, k), 0, 0);
    } else {
      applyEuler(bones.RightUpLeg, rest, mix(-0.15, -0.95, k), -0.08, 0.10);
      applyEuler(bones.LeftUpLeg, rest, mix(0.20, -0.35, k), 0.06, -0.12);
      applyEuler(bones.RightLeg, rest, mix(0.55, 1.35, k), 0, 0);
      applyEuler(bones.LeftLeg, rest, mix(0.42, 0.85, k), 0, 0);
    }
    applyEuler(bones.LeftFoot, rest, -0.18, 0.06, 0);
    applyEuler(bones.RightFoot, rest, -0.16, -0.06, 0);
    applyEuler(bones.LeftArm, rest, 0.70, 0.04, -0.32);
    applyEuler(bones.RightArm, rest, 0.70, -0.04, 0.32);
    applyEuler(bones.LeftForeArm, rest, 0.32, 0, 0);
    applyEuler(bones.RightForeArm, rest, 0.32, 0, 0);
    applyEuler(bones.Head, rest, -0.04, side * 0.06 * (1 - k), 0);
    return;
  }
  const k = smooth01((u - 0.58) / 0.42);
  poseReady(bones, rest, true, 0);
  if (bones.Hips && rest.Hips) bones.Hips.position.y = rest.Hips.p.y - 24 + 8 * k;
  applyEuler(bones.Hips, rest, 0.08 * (1 - k), 0, -side * 0.05 * (1 - k));
}

function aliasBones(bones) {
  bones.FootL = bones.LeftFoot;
  bones.FootR = bones.RightFoot;
  bones.PalmL = bones.LeftHand;
  bones.PalmR = bones.RightHand;
  bones.LowerLegL = bones.LeftLeg;
  bones.LowerLegR = bones.RightLeg;
  bones.Body = bones.Hips;
  bones.Torso = bones.Spine;
  return bones;
}

function measureCuts(root, bones) {
  root.updateMatrixWorld(true);
  const kneeW = new THREE.Vector3();
  const hipW = new THREE.Vector3();
  const headW = new THREE.Vector3();
  const ankleW = new THREE.Vector3();
  const neckW = new THREE.Vector3();
  bones.LeftLeg.getWorldPosition(kneeW);
  bones.Hips.getWorldPosition(hipW);
  bones.Head.getWorldPosition(headW);
  bones.LeftFoot.getWorldPosition(ankleW);
  (bones.neck || bones.Head).getWorldPosition(neckW);
  return {
    knee: kneeW.y + 0.015,
    hem: kneeW.y + (hipW.y - kneeW.y) * 0.48,
    waist: hipW.y + 0.035,
    ankle: ankleW.y + 0.12,
    hairY: headW.y - 0.015,
    neck: neckW.y - 0.01
  };
}

export async function loadActors(quality) {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('./vendor/jsm/libs/draco/gltf/');
  loader.setDRACOLoader(draco);
  const gltf = await loader.loadAsync('./models/female_athlete.glb');
  const source = gltf.scene;
  source.updateMatrixWorld(true);
  // Weld shading normals where the knee panels split at texture seams.
  source.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const g = o.geometry;
    const pos = g.attributes.position, n = g.attributes.normal;
    if (!pos || !n || n.isInterleavedBufferAttribute || n.normalized) return;
    const groups = new Map();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < 0.48 || y > 0.75) continue;
      const key = Math.round(pos.getX(i) * 10000) + ',' + Math.round(y * 10000) + ',' + Math.round(pos.getZ(i) * 10000);
      const found = groups.get(key);
      if (found) found.push(i);
      else groups.set(key, [i]);
    }
    for (const ids of groups.values()) {
      if (ids.length < 2) continue;
      const sum = new THREE.Vector3();
      ids.forEach(i => sum.add(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i))));
      if (sum.lengthSq() < 0.01) continue;
      sum.normalize();
      ids.forEach(i => n.setXYZ(i, sum.x, sum.y, sum.z));
    }
    n.needsUpdate = true;
  });
  const numberMap = numberTexture();
  const native = {};
  gltf.animations.forEach(clip => { native[clip.name] = clip; });

  function makePerson(role, loadout, keeper) {
    const root = cloneSkinned(source);
    const kit = kitFor(role, loadout, keeper);
    const bones = {};
    root.traverse(o => { if (o.isBone) bones[o.name] = o; });
    aliasBones(bones);
    const cuts = measureCuts(root, bones);
    root.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = quality !== 'low';
      o.receiveShadow = true;
      o.frustumCulled = false;
      if (o.isSkinnedMesh) o.material = kitMaterial(o.material, kit, cuts);
    });
    addKitPieces(root, bones, kit, quality, numberMap);

    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const rawH = Math.max(0.001, box.max.y - box.min.y);
    const height = role === 'keeper' ? KEEPER_HEIGHT : OUTFIELD_HEIGHT;
    root.scale.setScalar(height / rawH);
    root.position.y -= box.min.y * (height / rawH);

    const rest = captureRest(root);
    const clips = {};
    clips.Idle = bakeClip(root, rest, 'Idle', 2.2, (_, t) => poseIdle(bones, rest, t));
    clips.Walk = native.walk || clips.Idle;
    clips.Run = native.run || clips.Idle;
    clips.Ready = bakeClip(root, rest, 'Ready', 1.2, (_, t) => poseReady(bones, rest, role === 'keeper', t));
    clips.Kick = bakeClip(root, rest, 'Kick', 1.0, (u) => poseKick(bones, rest, u));
    clips.Celebrate = bakeClip(root, rest, 'Celebrate', 0.9, (u) => poseCelebrate(bones, rest, u, root));
    clips.Sad = bakeClip(root, rest, 'Sad', 0.5, () => poseSad(bones, rest));
    clips.DiveL = bakeClip(root, rest, 'DiveL', 0.46, (u) => poseDive(bones, rest, u, -1, false));
    clips.DiveR = bakeClip(root, rest, 'DiveR', 0.46, (u) => poseDive(bones, rest, u, 1, false));
    clips.DiveLowL = bakeClip(root, rest, 'DiveLowL', 0.46, (u) => poseDive(bones, rest, u, -1, false, true));
    clips.DiveLowR = bakeClip(root, rest, 'DiveLowR', 0.46, (u) => poseDive(bones, rest, u, 1, false, true));
    clips.DiveHigh = bakeClip(root, rest, 'DiveHigh', 0.46, (u) => poseDive(bones, rest, u, 0, true));
    clips.DiveHighL = bakeClip(root, rest, 'DiveHighL', 0.46, (u) => poseDive(bones, rest, u, -1, true));
    clips.DiveHighR = bakeClip(root, rest, 'DiveHighR', 0.46, (u) => poseDive(bones, rest, u, 1, true));
    clips.LandL = bakeClip(root, rest, 'LandL', 0.35, () => poseLand(bones, rest, -1));
    clips.LandR = bakeClip(root, rest, 'LandR', 0.35, () => poseLand(bones, rest, 1));
    clips.GetUpL = bakeClip(root, rest, 'GetUpL', 0.55, (u) => poseGetUp(bones, rest, u, -1));
    clips.GetUpR = bakeClip(root, rest, 'GetUpR', 0.55, (u) => poseGetUp(bones, rest, u, 1));
    clips.Save = clips.Ready;

    const mixer = new THREE.AnimationMixer(root);
    const actions = {};
    Object.values(clips).forEach(clip => {
      if (!clip || actions[clip.name]) return;
      const action = mixer.clipAction(clip);
      action.enabled = true;
      action.setEffectiveWeight(0);
      actions[clip.name] = action;
    });
    Object.keys(clips).forEach(key => {
      if (clips[key] && !actions[key]) actions[key] = actions[clips[key].name];
    });

    const group = new THREE.Group();
    group.add(root);
    group.userData = { role, root, bones, rest, mixer, actions, current: null };
    playAction(group, role === 'keeper' ? 'Ready' : 'Idle', 0);
    mixer.update(1 / 30);
    return group;
  }

  return { makePerson };
}

export function playAction(person, name, fade = 0.16) {
  const { actions, current } = person.userData;
  const next = actions[name];
  if (!next || current === name) return;
  next.reset();
  next.enabled = true;
  next.setEffectiveWeight(1);
  next.play();
  const once = name === 'Kick' || name === 'Sad' || name === 'Celebrate' || name.startsWith('Dive') || name.startsWith('Land') || name.startsWith('GetUp');
  if (once) {
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
  } else {
    next.setLoop(THREE.LoopRepeat, Infinity);
  }
  if (current && actions[current] && fade > 0) actions[current].crossFadeTo(next, fade, false);
  else {
    Object.values(actions).forEach(action => {
      if (action !== next) action.stop();
    });
    next.setEffectiveWeight(1);
  }
  person.userData.current = name;
}

export function updatePerson(person, dt) {
  person.userData.mixer.update(dt);
}
