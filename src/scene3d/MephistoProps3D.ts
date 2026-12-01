import * as THREE from 'three';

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
 * Builds a sleek 3D vintage studio stand microphone (dark graphite base, curved chrome gooseneck,
 * brushed silver capsule grille with a signature Sylus ruby-red ring) + floating musical notes.
 */
export function createSingMicRig(): {
  group: THREE.Group;
  notes: THREE.Sprite[];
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
    color: 0xcfd4e2,
    roughness: 0.36,
    metalness: 0.52,
  });
  const rubyMat = new THREE.MeshStandardMaterial({
    color: 0xd82840,
    roughness: 0.38,
    metalness: 0.12,
  });

  // Desk stand positioned beside Mephisto's right foot, routing cleanly IN FRONT of the white collar!
  const baseGeo = new THREE.CylinderGeometry(0.115, 0.135, 0.030, 28);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.set(0.38, 0.015, 0.30);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  const rubyBaseRing = new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.009, 10, 32), rubyMat);
  rubyBaseRing.rotation.x = Math.PI * 0.5;
  rubyBaseRing.position.set(0.38, 0.030, 0.30);
  group.add(rubyBaseRing);

  // Smooth curved chrome gooseneck sweeping well outside collar outerR (0.58) up to the beak
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.38, 0.028, 0.30),
    new THREE.Vector3(0.36, 0.45, 0.56),
    new THREE.Vector3(0.22, 0.78, 0.72),
    new THREE.Vector3(0.05, 0.99, 0.73),
  ]);
  const neckGeo = new THREE.TubeGeometry(curve, 32, 0.015, 12, false);
  const neckMesh = new THREE.Mesh(neckGeo, chromeMat);
  neckMesh.castShadow = true;
  group.add(neckMesh);

  // Retro pill microphone head perched cleanly in front of the singing beak (zero collar overlap!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0.04, 1.05, 0.72);
  headPivot.rotation.set(-0.38, 0.08, 0.06);
  group.add(headPivot);

  const yoke = new THREE.Mesh(
    new THREE.TorusGeometry(0.068, 0.010, 10, 24, Math.PI),
    baseMat
  );
  yoke.rotation.z = Math.PI;
  headPivot.add(yoke);

  const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.052, 14, 24), grilleMat);
  capsule.castShadow = true;
  headPivot.add(capsule);

  const midBand = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.009, 10, 28), rubyMat);
  midBand.rotation.x = Math.PI * 0.5;
  headPivot.add(midBand);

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

  return { group, notes };
}

/**
 * Builds two plump, porcelain-white cartoon glove hands cupping Mephisto from left & right
 * when long-pressed and lifted into mid-air.
 */
/**
 * Builds a smooth curved capsule finger/thumb along a 3D curve with rounded spherical caps at both ends.
 */
function createCurvedFingerMesh(
  points: THREE.Vector3[],
  radius: number,
  mat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, radius, 14, false), mat);
  tube.castShadow = true;
  tube.receiveShadow = true;
  g.add(tube);

  const capGeo = new THREE.SphereGeometry(radius, 14, 12);
  const startCap = new THREE.Mesh(capGeo, mat);
  startCap.position.copy(points[0]);
  startCap.castShadow = true;
  g.add(startCap);

  const endCap = new THREE.Mesh(capGeo, mat);
  endCap.position.copy(points[points.length - 1]);
  endCap.castShadow = true;
  g.add(endCap);

  return g;
}

/**
 * Builds two sculpted 3D hands + tailored cuffs reaching in horizontally from left & right,
 * wrapping 4 fingers + thumb snugly around BOTH Mephisto's pinned wings AND his squeezed-slim torso!
 */
export function createGrabHandsGroup(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'MephistoGrabHands';
  group.visible = false;

  // Soft warm-fair vinyl skin + crisp white shirt cuff + dark Sylus-style coat sleeve
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: 0xfadbc8,
    roughness: 0.68,
    metalness: 0.0,
    sheen: 0.35,
    sheenColor: new THREE.Color(0xfff1e8),
    sheenRoughness: 0.6,
  });

  const cuffMat = new THREE.MeshStandardMaterial({
    color: 0xf4f5fa,
    roughness: 0.62,
    metalness: 0.0,
  });

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x22242d,
    roughness: 0.78,
    metalness: 0.0,
  });

  const rubyBtnMat = new THREE.MeshStandardMaterial({
    color: 0xd82840,
    roughness: 0.38,
  });

  // Elliptical contour of Mephisto's squeezed waist + pinned wings (Rx ≈ 0.54, Rz ≈ 0.49)
  const rx = 0.545;
  const rz = 0.495;

  const buildOneHand = (sideSign: -1 | 1): THREE.Group => {
    const hand = new THREE.Group();

    // 1. Four chubby fingers wrapping smoothly around the outside of the wing onto the front belly
    const fingerSpecs = [
      { y: 0.66, endDeg: 35, r: 0.036 }, // Index
      { y: 0.58, endDeg: 30, r: 0.038 }, // Middle
      { y: 0.50, endDeg: 34, r: 0.037 }, // Ring
      { y: 0.42, endDeg: 41, r: 0.034 }, // Pinky
    ];

    for (const f of fingerSpecs) {
      const degs = [102, 78, 55, f.endDeg];
      const pts = degs.map((deg) => {
        const rad = THREE.MathUtils.degToRad(deg);
        return new THREE.Vector3(
          sideSign * rx * Math.sin(rad),
          f.y,
          rz * Math.cos(rad)
        );
      });
      hand.add(createCurvedFingerMesh(pts, f.r, skinMat));
    }

    // 2. Cute thumb curving gently up-forward above the index finger
    const thumbPts = [
      new THREE.Vector3(sideSign * 0.56, 0.60, -0.02),
      new THREE.Vector3(sideSign * 0.54, 0.69, 0.14),
      new THREE.Vector3(sideSign * 0.45, 0.74, 0.29),
    ];
    hand.add(createCurvedFingerMesh(thumbPts, 0.038, skinMat));

    // 3. Smooth palm / back-of-hand cushion uniting the 4 knuckles into the wrist
    const palmGeo = new THREE.SphereGeometry(0.145, 24, 20);
    palmGeo.scale(0.52, 1.12, 0.92);
    const palm = new THREE.Mesh(palmGeo, skinMat);
    palm.position.set(sideSign * 0.56, 0.54, -0.03);
    palm.rotation.set(0, sideSign * 0.15, -sideSign * 0.08);
    palm.castShadow = true;
    palm.receiveShadow = true;
    hand.add(palm);

    // 4. Crisp white shirt cuff + sleek dark coat forearm extending outward horizontally
    const wristArm = new THREE.Group();
    wristArm.position.set(sideSign * 0.60, 0.54, -0.04);
    wristArm.rotation.set(0, -sideSign * 0.06, sideSign * 0.14);

    const cuffGeo = new THREE.CylinderGeometry(0.098, 0.106, 0.09, 24);
    cuffGeo.rotateZ(Math.PI * 0.5);
    const cuff = new THREE.Mesh(cuffGeo, cuffMat);
    cuff.position.set(sideSign * 0.04, 0, 0);
    cuff.castShadow = true;
    wristArm.add(cuff);

    const sleeveGeo = new THREE.CylinderGeometry(
      sideSign > 0 ? 0.132 : 0.112,
      sideSign > 0 ? 0.112 : 0.132,
      0.42,
      28
    );
    sleeveGeo.rotateZ(Math.PI * 0.5);
    const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
    sleeve.position.set(sideSign * 0.27, 0, 0);
    sleeve.castShadow = true;
    wristArm.add(sleeve);

    // Tiny Sylus ruby cufflink detail on the front of the white cuff
    const cufflink = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 10), rubyBtnMat);
    cufflink.position.set(sideSign * 0.045, -0.02, 0.098);
    wristArm.add(cufflink);

    hand.add(wristArm);
    return hand;
  };

  group.add(buildOneHand(-1));
  group.add(buildOneHand(1));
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
