import * as THREE from 'three';
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js';

/**
 * Draws a crisp KuroCat-style 4-vein crimson anger badge (💢) with dark outline.
 */
function createAngerVeinTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.translate(128, 128);
  ctx.rotate(-0.12);

  const drawVein = (rot: number) => {
    ctx.save();
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-22, -88);
    ctx.quadraticCurveTo(-22, -26, -88, -22);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#181920';
    ctx.lineWidth = 28;
    ctx.stroke();
    ctx.strokeStyle = '#eb3448';
    ctx.lineWidth = 15;
    ctx.stroke();
    ctx.restore();
  };

  drawVein(0);
  drawVein(Math.PI * 0.5);
  drawVein(Math.PI);
  drawVein(Math.PI * 1.5);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTextBadgeTexture(text: string, fill: string, stroke: string): THREE.CanvasTexture {
  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.font = '800 108px "Segoe UI", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 18;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, 96, 100);
  ctx.fillStyle = fill;
  ctx.fillText(text, 96, 100);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAngryBadgeSprite(): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: createAngerVeinTexture(),
    transparent: true,
    depthTest: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.set(-0.36, 0.58, 0.20);
  sprite.scale.setScalar(0.28);
  sprite.renderOrder = 6;
  sprite.visible = false;
  sprite.name = 'MephistoAngryBadge';
  return sprite;
}

/**
 * Builds a compact vintage studio microphone with a weighted base, flexible
 * neck, mounted grille capsule, and floating musical notes.
 */
export function createSingMicRig(): {
  group: THREE.Group;
  notes: THREE.Sprite[];
  accentMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  group.name = 'MephistoSingMic';
  group.visible = false;

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x262832,
    roughness: 0.55,
    metalness: 0.25,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdcdfea,
    roughness: 0.28,
    metalness: 0.68,
  });
  const grilleMat = new THREE.MeshStandardMaterial({
    color: 0x555c6b,
    roughness: 0.42,
    metalness: 0.62,
  });
  const rubyMat = new THREE.MeshStandardMaterial({
    color: 0xd82840,
    roughness: 0.38,
    metalness: 0.12,
  });

  // Weighted desk puck and stepped hardware at the foot of the stand.
  const foot = new THREE.Group();
  foot.position.set(1.26, 0, 0.21);
  group.add(foot);
  const baseGeo = new THREE.CylinderGeometry(0.12, 0.15, 0.036, 40);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = 0.018;
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  foot.add(baseMesh);

  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.115, 0.012, 40), chromeMat);
  basePlate.position.y = 0.042;
  foot.add(basePlate);

  const rubyBaseRing = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.005, 8, 40), rubyMat);
  rubyBaseRing.rotation.x = Math.PI * 0.5;
  rubyBaseRing.position.y = 0.051;
  foot.add(rubyBaseRing);

  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.075, 24), baseMat);
  socket.position.y = 0.084;
  socket.castShadow = true;
  foot.add(socket);

  // The neck bends in front of the collar without cutting through it.
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(foot.position.x, 0.11, foot.position.z),
    new THREE.Vector3(1.22, 0.40, 0.49),
    new THREE.Vector3(0.95, 0.66, 0.74),
    new THREE.Vector3(0.59, 0.83, 0.80),
    new THREE.Vector3(0.43, 0.95, 0.80),
  ]);
  const neckGeo = new THREE.TubeGeometry(curve, 48, 0.019, 12, false);
  const neckMesh = new THREE.Mesh(neckGeo, baseMat);
  neckMesh.castShadow = true;
  group.add(neckMesh);

  // Fine metal collars show the flexible section of the gooseneck.
  const neckAxis = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < 19; i++) {
    const t = 0.22 + i * 0.037;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.020, 0.0028, 6, 16), chromeMat);
    ring.position.copy(curve.getPoint(t));
    ring.quaternion.setFromUnitVectors(neckAxis, curve.getTangent(t).normalize());
    group.add(ring);
  }

  // Suspended capsule sits just ahead of the beak.
  const headPivot = new THREE.Group();
  headPivot.position.set(0.405, 1.075, 0.775);
  headPivot.rotation.set(-0.20, -0.18, 0.20);
  group.add(headPivot);

  const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.031, 0.075, 20), chromeMat);
  mount.position.y = -0.145;
  headPivot.add(mount);

  const yokeBottom = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.014, 0.016), chromeMat);
  yokeBottom.position.y = -0.10;
  headPivot.add(yokeBottom);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 12), chromeMat);
    arm.position.set(side * 0.082, -0.035, 0);
    headPivot.add(arm);
    const pivot = new THREE.Mesh(new THREE.SphereGeometry(0.015, 12, 10), rubyMat);
    pivot.position.set(side * 0.082, 0.025, 0);
    headPivot.add(pivot);
  }

  const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.095, 12, 32), grilleMat);
  capsule.position.y = 0.015;
  capsule.castShadow = true;
  headPivot.add(capsule);

  // Raised grille ribs read clearly from the front and from oblique angles.
  for (let i = -2; i <= 2; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.0655, 0.0025, 6, 40), chromeMat);
    rib.rotation.x = Math.PI * 0.5;
    rib.position.y = 0.015 + i * 0.021;
    headPivot.add(rib);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 0.0655;
    const z = Math.sin(a) * 0.0655;
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.0023, 0.0023, 0.105, 6), chromeMat);
    rib.position.set(x, 0.015, z);
    headPivot.add(rib);
  }

  const rubyBand = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.008, 10, 40), rubyMat);
  rubyBand.rotation.x = Math.PI * 0.5;
  rubyBand.position.y = -0.052;
  headPivot.add(rubyBand);

  // Floating musical notes around Mephisto while singing
  const noteTex1 = createTextBadgeTexture('♪', '#e23a4e', 'rgba(255,255,255,0.94)');
  const noteTex2 = createTextBadgeTexture('♫', '#2c2f3c', 'rgba(255,255,255,0.94)');
  const notes: THREE.Sprite[] = [];
  const noteConfigs = [
    { tex: noteTex1, x: -0.46, y: 1.38, z: 0.22, s: 0.22 },
    { tex: noteTex2, x: 0.44, y: 1.50, z: 0.18, s: 0.24 },
    { tex: noteTex1, x: -0.26, y: 1.66, z: 0.10, s: 0.18 },
  ];
  for (const cfg of noteConfigs) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: cfg.tex,
        transparent: true,
        depthTest: false,
        toneMapped: false,
      })
    );
    sp.position.set(cfg.x, cfg.y, cfg.z);
    sp.scale.setScalar(cfg.s);
    sp.userData = { baseY: cfg.y, baseX: cfg.x };
    sp.renderOrder = 6;
    group.add(sp);
    notes.push(sp);
  }

  return { group, notes, accentMat: rubyMat };
}

// Coordinates on the palm run from little finger to thumb (u) and wrist to fingertips (v).
// Each rounded digit grows out of the same surface as the palm.
const grabDigits = [
  { u0: -0.115, v0: 0.244, u1: -0.175, v1: 0.397, radius: 0.033 },
  { u0: -0.055, v0: 0.268, u1: -0.083, v1: 0.464, radius: 0.037 },
  { u0:  0.012, v0: 0.280, u1:  0.017, v1: 0.494, radius: 0.039 },
  { u0:  0.079, v0: 0.267, u1:  0.115, v1: 0.473, radius: 0.037 },
  { u0:  0.100, v0: 0.145, u1:  0.204, v1: 0.282, radius: 0.043 },
];

function blendSkin(a: number, b: number, blend: number): number {
  const overlap = Math.max(blend - Math.abs(a - b), 0);
  return Math.min(a, b) - overlap * overlap / (4 * blend);
}

export function createGrabHandsGroup(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'MephistoGrabHands';
  group.visible = false;

  const palmMat = new THREE.MeshStandardMaterial({ color: 0xf3c6aa, roughness: 0.67 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0xf4f5fa, roughness: 0.65 });
  const wristAngle = 0.89;
  const wristY = 0.32;
  const radiusAt = (y: number) => 0.635 - 0.22 * (y - wristY);
  const rise = 0.52;
  const sweep = Math.sqrt(1 - rise * rise);

  // Sample in the cupped pose itself. This keeps the webbing, palm and bent
  // fingertips continuous, including their shading when the camera turns.
  const resolution = 56;
  const halfSize = 0.43;
  // Sit the palms a touch closer in and further forward than the raw torso radius: the fingers then
  // rest on the belly (clearly in front of it) instead of straddling the silhouette, which is what
  // made the hands look like they grew out of the bird.
  const center = new THREE.Vector3(0.49, 0.44, 0.29);
  const surface = new MarchingCubes(resolution, palmMat);
  surface.isolation = 0;
  const step = 2 * halfSize / resolution;
  for (let iz = 0; iz < resolution; iz++) {
    const z = center.z - halfSize + iz * step;
    for (let iy = 0; iy < resolution; iy++) {
      const y = center.y - halfSize + iy * step;
      for (let ix = 0; ix < resolution; ix++) {
        const x = center.x - halfSize + ix * step;
        const arc = (wristAngle - Math.atan2(z, x)) * 0.635;
        const u = sweep * (y - wristY) - rise * arc;
        const v = rise * (y - wristY) + sweep * arc;
        const depth = Math.sqrt(x * x + z * z) - radiusAt(y);
        const palm = (Math.sqrt((u / 0.16) ** 2 + ((v - 0.19) / 0.18) ** 2
          + (depth / 0.074) ** 2) - 1) * 0.074;
        const wristEnd = Math.max(0, -v, v - 0.14);
        const wrist = (Math.sqrt((u / 0.095) ** 2 + (wristEnd / 0.058) ** 2
          + (depth / 0.056) ** 2) - 1) * 0.056;
        let skin = blendSkin(palm, wrist, 0.035);
        for (const digit of grabDigits) {
          const du = digit.u1 - digit.u0;
          const dv = digit.v1 - digit.v0;
          const t = THREE.MathUtils.clamp(((u - digit.u0) * du + (v - digit.v0) * dv)
            / (du * du + dv * dv), 0, 1);
          const distance = Math.sqrt((u - digit.u0 - du * t) ** 2
            + (v - digit.v0 - dv * t) ** 2 + depth * depth);
          skin = blendSkin(skin, distance - digit.radius, 0.027);
        }
        surface.setCell(ix, iy, iz, -skin);
      }
    }
  }
  surface.update();
  const palmShape = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const attribute = surface.geometry.getAttribute(name);
    palmShape.setAttribute(name, new THREE.Float32BufferAttribute(
      attribute.array.slice(0, surface.count * 3), 3
    ));
  }
  surface.geometry.dispose();
  palmShape.normalizeNormals();
  palmShape.scale(halfSize, halfSize, halfSize);
  palmShape.translate(center.x, center.y, center.z);

  const cuffShape = new THREE.LatheGeometry([
    new THREE.Vector2(0, -0.048), new THREE.Vector2(0.103, -0.048),
    new THREE.Vector2(0.111, -0.039), new THREE.Vector2(0.111, 0.032),
    new THREE.Vector2(0.105, 0.041), new THREE.Vector2(0, 0.041),
  ], 40);
  cuffShape.scale(1, 1, 0.72);
  const radial = new THREE.Vector3(Math.cos(wristAngle), 0, Math.sin(wristAngle));
  const wristAxis = new THREE.Vector3(sweep * radial.z, rise, -sweep * radial.x);
  const wristWidth = new THREE.Vector3().crossVectors(wristAxis, radial).normalize();
  const cuffBasis = new THREE.Matrix4().makeBasis(wristWidth, wristAxis, radial);

  for (const side of [-1, 1]) {
    const hand = new THREE.Group();
    hand.scale.x = side;
    const palm = new THREE.Mesh(palmShape, palmMat);
    const cuff = new THREE.Mesh(cuffShape, cuffMat);
    cuff.position.copy(radial).multiplyScalar(radiusAt(wristY));
    cuff.position.y = wristY;
    cuff.position.addScaledVector(wristAxis, -0.029);
    cuff.quaternion.setFromRotationMatrix(cuffBasis);
    palm.castShadow = cuff.castShadow = true;
    palm.receiveShadow = cuff.receiveShadow = true;
    hand.add(palm, cuff);
    group.add(hand);
  }
  return group;
}

/**
 * Builds an orbiting 3D star halo above Mephisto's head for the Dizzy (`摇晕`) state.
 */
export function createDizzyHaloGroup(): THREE.Group {
  const group = new THREE.Group();
  group.position.set(0, 0.67, 0.05);
  group.rotation.set(0.30, 0, 0.12);
  group.visible = false;
  group.name = 'MephistoDizzyHalo';

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xe23a4e,
    transparent: true,
    opacity: 0.35,
    toneMapped: false,
  });
  const orbitRing = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.006, 8, 48), ringMat);
  orbitRing.rotation.x = Math.PI * 0.5;
  group.add(orbitRing);

  const starShape = new THREE.Shape();
  const pts = 5;
  const outerR = 0.068;
  const innerR = 0.032;
  for (let i = 0; i < pts * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / (pts * 2)) * Math.PI * 2 - Math.PI * 0.5;
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  starShape.closePath();

  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.008,
    bevelSegments: 3,
  });
  starGeo.center();

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffc63b,
    roughness: 0.35,
    metalness: 0.15,
    emissive: new THREE.Color(0xffa818),
    emissiveIntensity: 0.22,
  });
  const rubyStarMat = new THREE.MeshStandardMaterial({
    color: 0xe2364c,
    roughness: 0.38,
    metalness: 0.1,
  });

  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const star = new THREE.Mesh(starGeo, i === 1 ? rubyStarMat : goldMat);
    star.position.set(Math.cos(ang) * 0.30, Math.sin(ang * 2) * 0.018, Math.sin(ang) * 0.30);
    star.rotation.set(-0.2, 0, 0);
    star.castShadow = true;
    group.add(star);
  }

  return group;
}

/**
 * Builds floating Zzz sleep sprites above Mephisto's head for the Sleep (`睡眠`) state.
 */
export function createSleepZzzGroup(): { group: THREE.Group; sprites: THREE.Sprite[] } {
  const group = new THREE.Group();
  group.position.set(-0.28, 0.58, 0.16);
  group.visible = false;
  group.name = 'MephistoSleepZzz';

  const zTex = createTextBadgeTexture('Z', '#343848', 'rgba(255,255,255,0.95)');
  const sprites: THREE.Sprite[] = [];
  const specs = [
    { x: 0.0, y: 0.04, s: 0.14 },
    { x: -0.13, y: 0.20, s: 0.19 },
    { x: -0.28, y: 0.40, s: 0.25 },
  ];
  for (const spCfg of specs) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: zTex,
        transparent: true,
        depthTest: false,
        toneMapped: false,
      })
    );
    sp.position.set(spCfg.x, spCfg.y, 0);
    sp.scale.setScalar(spCfg.s);
    sp.userData = { baseX: spCfg.x, baseY: spCfg.y, baseS: spCfg.s };
    sp.renderOrder = 6;
    group.add(sp);
    sprites.push(sp);
  }

  return { group, sprites };
}
