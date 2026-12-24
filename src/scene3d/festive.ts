import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Piece } from '../wardrobe';

type P3 = [number, number, number];
type Kind = 'velvet' | 'fluff' | 'knit' | 'metal' | 'gem' | 'pearl' | 'glow' | 'sparkle';
type Paint = string | ((p: T.Vector3) => string);

// Muted winter-luxury palette: burgundy velvet, champagne gold, snow cream, latte brown, onyx.
const C = {
  velvet: '#88152b',
  wine: '#520b1a',
  deepWine: '#3b0712',
  onyx: '#221f26',
  snow: '#f3eee6',
  oat: '#e7e0d4',
  oatShade: '#d8cfc1',
  champagne: '#e2c794',
  goldSoft: '#cfa96a',
  ruby: '#b80c30',
  pearl: '#f7f2ea',
  yarnBrown: '#8c5330',
  yarnBrownDark: '#63381e',
  earPeach: '#f0cbb8',
  slot: '#4a2e1a',
  evergreenDark: '#0b241b',
  evergreen: '#163d2e',
  evergreenTip: '#2a5c47',
  frost: '#ebe4d8',
  goldBright: '#faecc8',
  roseGold: '#e5bdb0',
  warmLight: '#fff0c2',
};

const MATERIAL: Record<Kind, T.MeshPhysicalMaterialParameters> = {
  velvet: {
    roughness: 0.8,
    metalness: 0.02,
    sheen: 0.62,
    sheenRoughness: 0.48,
    sheenColor: new T.Color('#a6354b'),
  },
  fluff: {
    roughness: 0.96,
    metalness: 0.0,
    sheen: 0.55,
    sheenRoughness: 0.72,
    sheenColor: new T.Color('#ffffff'),
  },
  knit: {
    roughness: 0.9,
    metalness: 0.0,
    sheen: 0.42,
    sheenRoughness: 0.68,
    sheenColor: new T.Color('#fff9f0'),
  },
  metal: {
    metalness: 0.88,
    roughness: 0.22,
    clearcoat: 0.25,
    clearcoatRoughness: 0.2,
  },
  gem: {
    roughness: 0.06,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    emissive: new T.Color('#4a0010'),
    emissiveIntensity: 0.5,
  },
  pearl: {
    roughness: 0.18,
    metalness: 0.14,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  },
  glow: {
    roughness: 0.12,
    metalness: 0.08,
    emissive: new T.Color('#ffe094'),
    emissiveIntensity: 1.9,
  },
  sparkle: {
    roughness: 0.04,
    metalness: 0.2,
    emissive: new T.Color('#fff5d6'),
    emissiveIntensity: 2.5,
  },
};

function wobble(p: T.Vector3, f: number) {
  return Math.sin(p.x * f + p.y * f * 0.37) * 0.48
    + Math.sin(p.y * f * 1.13 + p.z * f * 0.41 + 1.3) * 0.32
    + Math.sin(p.z * f * 0.93 + p.x * f * 0.52 + 2.1) * 0.28;
}

const v = new T.Vector3();
const color = new T.Color();
const cA = new T.Color();
const cB = new T.Color();

function mixHex(a: string, b: string, t: number): string {
  return `#${cA.set(a).lerp(cB.set(b), Math.max(0, Math.min(1, t))).getHexString()}`;
}

// Every accessory is merged into at most a few vertex-coloured meshes (one per material kind).
// Procedural geometry is built on wear and disposed on take-off: no textures, no persistent cache.
export function festivePiece(id: Piece | 'antlerTie') {
  const group = new T.Group();
  // Keep flexible bands separate from rigid ornaments and scarf ends.
  const neckBand = new T.Group();
  const materials: Partial<Record<Kind, T.MeshPhysicalMaterial>> = {};
  let buckets: Partial<Record<Kind, T.BufferGeometry[]>> = {};

  function add(g: T.BufferGeometry, paint: Paint | Float32Array, kind: Kind = 'velvet') {
    g.deleteAttribute('uv');
    if (!g.index) {
      g.deleteAttribute('normal');
      g = mergeVertices(g);
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const pos = g.getAttribute('position');
    let colors: Float32Array;
    if (paint instanceof Float32Array) colors = paint;
    else {
      colors = new Float32Array(pos.count * 3);
      if (typeof paint === 'string') color.set(paint);
      for (let i = 0; i < pos.count; i++) {
        if (typeof paint !== 'string') color.set(paint(v.fromBufferAttribute(pos, i)));
        color.toArray(colors, i * 3);
      }
    }
    g.setAttribute('color', new T.BufferAttribute(colors, 3));
    (buckets[kind] ??= []).push(g);
    return g;
  }

  function flush(target: T.Object3D = group) {
    for (const [kind, parts] of Object.entries(buckets) as [Kind, T.BufferGeometry[]][]) {
      const merged = mergeGeometries(parts);
      for (const p of parts) p.dispose();
      const mat = materials[kind] ??= new T.MeshPhysicalMaterial({ vertexColors: true, ...MATERIAL[kind] });
      target.add(new T.Mesh(merged, mat));
    }
    buckets = {};
  }

  function ball(paint: Paint, kind: Kind, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, seg = 18) {
    return add(new T.SphereGeometry(1, seg, Math.ceil(seg * 0.7)).scale(rx, ry, rz).translate(x, y, z), paint, kind);
  }

  // Soft plush pompom / shearling puff with gentle vertical shading.
  function fluffBall(x: number, y: number, z: number, r: number, bump = 0.09) {
    const g = new T.IcosahedronGeometry(1, 4);
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    const m = mergeVertices(g);
    g.dispose();
    const pos = m.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      v.multiplyScalar(1 + bump * wobble(v, 7.2));
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    m.scale(r, r, r).translate(x, y, z);
    return add(m, p => mixHex(C.oat, C.snow, (p.y - (y - r)) / (2 * r)), 'fluff');
  }

  function tube(
    points: P3[],
    radius: number | ((t: number) => number),
    paint: string | ((t: number, angle: number) => string),
    kind: Kind = 'velvet',
    o: { seg?: number; radial?: number; flat?: number; wide?: P3; caps?: boolean } = {},
  ) {
    const { seg = 28, radial = 14, flat = 1, wide, caps = false } = o;
    const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
    const frames = curve.computeFrenetFrames(seg, false);
    const positions: number[] = [], colors: number[] = [], index: number[] = [];
    const N = new T.Vector3(), B = new T.Vector3(), W = wide ? new T.Vector3(...wide).normalize() : undefined;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, P = curve.getPointAt(t), Tg = frames.tangents[i];
      if (W) N.copy(W).addScaledVector(Tg, -W.dot(Tg)).normalize();
      else N.copy(frames.normals[i]);
      B.crossVectors(Tg, N);
      const r = typeof radius === 'number' ? radius : radius(t);
      if (typeof paint === 'string') color.set(paint);
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        if (typeof paint !== 'string') color.set(paint(t, a));
        v.copy(P).addScaledVector(N, Math.cos(a) * r).addScaledVector(B, Math.sin(a) * r * flat);
        positions.push(v.x, v.y, v.z);
        colors.push(color.r, color.g, color.b);
        if (i < seg) {
          const k = i * radial + j, n = i * radial + (j + 1) % radial;
          index.push(k, n, k + radial, k + radial, n, n + radial);
        }
      }
    }
    if (caps) for (const [i, sign] of [[0, -1], [seg, 1]]) {
      const P = curve.getPointAt(i / seg), c = positions.length / 3;
      positions.push(P.x, P.y, P.z);
      colors.push(...colors.slice(i * radial * 3, i * radial * 3 + 3));
      for (let j = 0; j < radial; j++) {
        const k = i * radial + j, n = i * radial + (j + 1) % radial;
        index.push(...(sign > 0 ? [c, k, n] : [c, n, k]));
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return add(g, new Float32Array(colors), kind);
  }

  function ring(
    paint: Paint,
    kind: Kind,
    R: number,
    thick: number,
    tall: number,
    o: { y?: number; lumps?: number; freq?: number; tiltZ?: number; tiltX?: number; sx?: number; sz?: number } = {},
  ) {
    const { y = 0, lumps = 0, freq = 20, tiltZ = 0, tiltX = 0, sx = 1.04, sz = 0.98 } = o;
    const g = new T.TorusGeometry(R, 1, 16, 72);
    const pos = g.getAttribute('position'), c = new T.Vector3(), d = new T.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const a = Math.atan2(v.y, v.x);
      c.set(Math.cos(a) * R, Math.sin(a) * R, 0);
      d.subVectors(v, c);
      const k = 1 + lumps * wobble(v, freq);
      const radial = d.x * Math.cos(a) + d.y * Math.sin(a);
      v.copy(c).addScaledVector(c.normalize(), radial * thick * k);
      v.z = d.z * tall * k;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.deleteAttribute('normal');
    g.rotateX(Math.PI / 2).scale(sx, 1, sz).rotateZ(tiltZ).rotateX(tiltX).translate(0, y, 0);
    return add(g, paint, kind);
  }

  // Faceted ruby cabochon/diamond bezel in champagne gold.
  function jewel(x: number, y: number, z: number, r: number, faceY = 0, diamond = false) {
    const bezel = diamond
      ? new T.TorusGeometry(r * 1.12, r * 0.22, 8, 4).rotateZ(Math.PI / 4)
      : new T.TorusGeometry(r * 1.06, r * 0.22, 10, 28);
    bezel.scale(diamond ? 0.82 : 0.92, diamond ? 1.18 : 1.08, 1).rotateY(faceY).translate(x, y, z);
    add(bezel, C.champagne, 'metal');

    const gemGeo = diamond
      ? new T.OctahedronGeometry(r * 1.02, 0).scale(0.76, 1.12, 0.5)
      : new T.IcosahedronGeometry(r * 0.96, 1).scale(0.88, 1.04, 0.56);
    gemGeo.rotateY(faceY).translate(x, y, z);
    add(gemGeo, C.ruby, 'gem');
  }

  // Delicate champagne-gold 6-point snowflake brooch with a tiny ruby heart.
  function starBrooch(x: number, y: number, z: number, r: number, rotY = 0) {
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      const g = new T.CylinderGeometry(r * 0.1, r * 0.1, r * 2.05, 8);
      g.scale(1, 1, 0.55).rotateZ(a).rotateY(rotY).translate(x, y, z);
      add(g, C.champagne, 'metal');
      for (const s of [-1, 1]) {
        const dx = -Math.sin(a) * r * 1.02 * s;
        const dy = Math.cos(a) * r * 1.02 * s;
        const rx = dx * Math.cos(rotY);
        const rz = -dx * Math.sin(rotY);
        ball(C.pearl, 'pearl', x + rx, y + dy, z + rz, r * 0.17, r * 0.17, r * 0.14, 10);
      }
    }
    jewel(x + Math.sin(rotY) * r * 0.18, y, z + Math.cos(rotY) * r * 0.18, r * 0.36, rotY);
  }

  // Tailored pleated bow wing with crisp tuxedo-style silhouette.
  function tailoredWing(
    side: number,
    x: number,
    y: number,
    z: number,
    len: number,
    h: number,
    d: number,
    inner: string,
    outer: string,
    tilt = 0,
  ) {
    const g = new T.SphereGeometry(1, 28, 18);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const u = (v.x + 1) * 0.5;
      const flare = 0.24 + 0.86 * Math.pow(u, 0.72);
      const pleat = 1 - 0.26 * Math.exp(-Math.pow(v.y / 0.28, 2)) * (1 - u * 0.45);
      const edgeTaper = 1 - 0.1 * Math.pow(Math.abs(v.y), 2.5) * u;
      pos.setXYZ(
        i,
        side * (0.012 + u * len * edgeTaper),
        v.y * h * flare,
        v.z * d * pleat * (0.52 + 0.48 * u),
      );
    }
    g.rotateZ(side * tilt).translate(x, y, z);
    const c = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const u = Math.min(1, Math.abs(pos.getX(i) - x) / len);
      const crease = Math.abs(pos.getY(i) - y) / h;
      const shade = Math.min(1, Math.sqrt(u) * 0.8 + crease * 0.25);
      cA.set(inner).lerp(cB.set(outer), shade).toArray(c, i * 3);
    }
    return add(g, c, 'velvet');
  }

  // Small tapered ribbon tail hanging softly beneath a bow.
  function ribbonTail(side: number, x: number, y: number, z: number, len: number, w: number, col = C.velvet) {
    const path: P3[] = [
      [x + side * 0.014, y - 0.01, z],
      [x + side * (0.032 + len * 0.22), y - len * 0.52, z + 0.01],
      [x + side * (0.048 + len * 0.36), y - len, z + 0.014],
    ];
    tube(path, t => w * (0.65 + 0.45 * t), t => mixHex(C.wine, col, t), 'velvet', {
      seg: 14,
      radial: 12,
      flat: 0.26,
      wide: [1, 0, 0],
      caps: true,
    });
  }

  let pom: T.Group | undefined;
  let animate: ((elapsed: number, festivalReady?: boolean) => void) | undefined;

  if (id === 'santa') {
    // Perched jauntily to the viewer's LEFT (-X, positive rotation.z tilts crown left),
    // clear of the eyes and completely free of clipping.
    group.position.set(-0.055, -0.095, -0.015);
    group.rotation.set(-0.08, 0, 0.16);
    const tip: P3 = [-0.285, 0.185, -0.005];
    tube(
      [
        [0, -0.035, 0],
        [-0.008, 0.085, -0.008],
        [-0.048, 0.195, -0.018],
        [-0.14, 0.268, -0.022],
        [-0.23, 0.258, -0.016],
        tip,
      ],
      t => 0.028 + 0.242 * Math.pow(1 - t, 1.15),
      t => mixHex(C.velvet, C.wine, Math.pow(t, 1.1) * 0.78),
      'velvet',
      { seg: 48, radial: 32, caps: true },
    );
    // Thick, plush snow-white shearling brim that hugs the cone cleanly with zero gap.
    ring(
      p => mixHex(C.oat, C.snow, (p.y + 0.068) / 0.13),
      'fluff',
      0.238,
      0.068,
      0.064,
      { y: -0.005, lumps: 0.14, freq: 24, sx: 1, sz: 1 },
    );
    // Delicate gold snowflake brooch pinned cleanly on the right front of the brim.
    starBrooch(0.13, 0.012, 0.28, 0.048, 0.45);
    flush();

    // Oversized cloud-soft pompom dangling on the LEFT tip.
    pom = new T.Group();
    pom.position.set(...tip);
    fluffBall(-0.024, -0.068, 0.006, 0.088, 0.1);
    flush(pom);
    group.add(pom);
  } else if (id === 'antlers') {
    // Full-wrap 10cm-doll crochet reindeer bonnet hood:
    // - Front: locks the clean, perfectly round wide cream ruffle framing the whole forehead & eyes
    //   with the dark-red inner rim tucked cleanly BEHIND the white ruffle.
    // - Back & sides: follows the crow's exact head-to-neck contour down to the nape (y = -0.67)
    //   so the entire back of the head is 100% enclosed with zero gap.
    const crowProfile: [number, number][] = [
      [-0.72, 0.478],
      [-0.62, 0.458],
      [-0.47, 0.468],
      [-0.35, 0.445],
      [-0.24, 0.382],
      [-0.14, 0.285],
      [-0.065, 0.165],
      [-0.025, 0.0],
    ];
    function headRadiusAt(y: number): number {
      if (y <= crowProfile[0][0]) return crowProfile[0][1];
      if (y >= crowProfile[crowProfile.length - 1][0]) return 0;
      for (let i = 0; i < crowProfile.length - 1; i++) {
        const [y0, r0] = crowProfile[i], [y1, r1] = crowProfile[i + 1];
        if (y >= y0 && y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
      }
      return 0;
    }
    function headPt(y: number, phi: number, pad = 0.024): P3 {
      const r = headRadiusAt(y) + pad;
      return [Math.sin(phi) * r * 1.04, y, Math.cos(phi) * r * 0.98];
    }

    // Exact round arch geometry for the loved wide cream ruffle.
    const headCy = -0.37, rx = 0.505, ry = 0.395, rz = 0.485;

    // 1. Full-wrap red crochet hood shell covering the ENTIRE back & nape down to y = -0.67,
    // while its front edge stays tucked neatly behind the round white ruffle (no red inner band showing from front!).
    const ySeg = 34, phiSeg = 48;
    const hoodPos: number[] = [], hoodCol: number[] = [], hoodIdx: number[] = [];
    for (let iy = 0; iy <= ySeg; iy++) {
      const ty = iy / ySeg;
      const y = -0.67 + ty * 0.655; // -0.67 (nape) -> -0.015 (crown)
      // Keep upper rim tucked behind the forehead white ruffle, and bring lower side rim
      // right into the center of the white ruffle tube (never poking outside or in front of it!).
      let phiOpen = 0;
      if (y < -0.025) {
        const u = Math.min(1, (-0.025 - y) / 0.645);
        const upperRim = Math.min(1.56, 1.56 * Math.pow(u, 0.16));
        const lowerForward = 0.18 * Math.pow(u, 1.4);
        phiOpen = Math.max(0, upperRim - lowerForward);
      }
      const span = Math.PI * 2 - phiOpen * 2;
      for (let ip = 0; ip <= phiSeg; ip++) {
        const tp = ip / phiSeg;
        const phi = phiOpen + tp * span;
        const stitch = 0.5 + 0.5 * Math.sin(ty * 46) * Math.sin(tp * 52);
        // Taper the front hem slightly inward so the red shell tucks cleanly INSIDE the white ruffle.
        const edgeDist = Math.min(tp, 1 - tp);
        const hemTuck = edgeDist < 0.08 ? (1 - edgeDist / 0.08) * 0.016 : 0;
        const [x, py, z] = headPt(y, phi, 0.026 + 0.006 * stitch - hemTuck);
        hoodPos.push(x, py, z);

        const shade = mixHex(C.wine, C.velvet, 0.44 + 0.4 * stitch + 0.16 * ty);
        color.set(shade);
        hoodCol.push(color.r, color.g, color.b);

        if (iy < ySeg && ip < phiSeg) {
          const k = iy * (phiSeg + 1) + ip;
          const n = k + 1;
          const k2 = k + (phiSeg + 1);
          const n2 = k2 + 1;
          hoodIdx.push(k, n, k2, n, n2, k2);
        }
      }
    }
    const hoodGeo = new T.BufferGeometry();
    hoodGeo.setAttribute('position', new T.Float32BufferAttribute(hoodPos, 3));
    hoodGeo.setIndex(hoodIdx);
    hoodGeo.computeVertexNormals();
    add(hoodGeo, new Float32Array(hoodCol), 'knit');

    // Pointed crochet Santa-hood cone extending deep into the back red hood shell (zero floating gap!)
    // while staying behind z = -0.115 so it never peeks below the front white ruffle.
    const peakPts = [
      new T.Vector2(0.245, -0.14),
      new T.Vector2(0.23, -0.04),
      new T.Vector2(0.195, 0.05),
      new T.Vector2(0.145, 0.13),
      new T.Vector2(0.088, 0.21),
      new T.Vector2(0.028, 0.27),
      new T.Vector2(0.0, 0.286),
    ];
    const peakGeo = new T.LatheGeometry(peakPts, 40).translate(0, 0.0, -0.115);
    add(
      peakGeo,
      p => {
        const stitch = 0.5 + 0.5 * Math.sin(p.y * 95) * Math.cos(Math.atan2(p.z, p.x) * 32);
        return mixHex(C.wine, C.velvet, 0.45 + 0.45 * stitch);
      },
      'knit',
    );
    fluffBall(0, 0.3, -0.115, 0.056, 0.12);

    // 2. Signature perfectly-round, wide & fluffy cream crochet wood-ear ruffle framing the whole face!
    const rSteps = 150;
    const rufflePts: P3[] = [];
    const innerTrimPts: P3[] = [];
    for (let i = 0; i <= rSteps; i++) {
      const t = i / rSteps;
      const a = -0.82 * Math.PI + t * 1.64 * Math.PI;
      const rimTheta = 0.46 * Math.PI - 0.08 * Math.cos(a);
      const baseX = Math.sin(rimTheta) * Math.sin(a) * rx;
      const baseY = headCy + Math.sin(rimTheta) * Math.cos(a) * ry;
      const baseZ = Math.cos(rimTheta) * rz;

      const w1 = Math.sin(t * Math.PI * 34);
      const w2 = Math.cos(t * Math.PI * 34);
      const outX = Math.sin(a) * (0.032 + 0.025 * w1);
      const outY = Math.cos(a) * (0.032 + 0.025 * w1);
      const outZ = 0.055 + 0.03 * w2;
      rufflePts.push([baseX + outX, baseY + outY, baseZ + outZ]);
      innerTrimPts.push([baseX * 0.96, headCy + (baseY - headCy) * 0.96, baseZ + 0.02]);
    }
    tube(
      rufflePts,
      0.046,
      t => mixHex(C.oat, C.snow, 0.48 + 0.52 * Math.sin(t * Math.PI * 34)),
      'fluff',
      { seg: 180, radial: 12, caps: true },
    );
    tube(innerTrimPts, 0.046, C.snow, 'fluff', { seg: 72, radial: 10, caps: true });

    // 3. Chunky, adorable crochet caramel-brown antlers + cream/peach doll deer ears!
    const yarnGrad = (t: number, a: number) => {
      const stitch = 0.5 + 0.5 * Math.sin(t * 28) * Math.cos(a * 6);
      return mixHex(C.yarnBrownDark, C.yarnBrown, 0.4 + 0.6 * stitch);
    };
    for (const s of [-1, 1]) {
      const tipMain: P3 = [s * 0.34, 0.24, -0.02];
      tube(
        [
          [s * 0.22, 0.02, -0.01],
          [s * 0.285, 0.13, -0.015],
          tipMain,
        ],
        t => 0.062 - 0.013 * t,
        yarnGrad,
        'knit',
        { seg: 18, radial: 14, caps: true },
      );
      ball(C.yarnBrown, 'knit', ...tipMain, 0.049, 0.049, 0.049, 14);

      const tipBranch: P3 = [s * 0.44, 0.125, -0.005];
      tube(
        [
          [s * 0.275, 0.08, -0.01],
          [s * 0.365, 0.105, -0.008],
          tipBranch,
        ],
        t => 0.052 - 0.011 * t,
        yarnGrad,
        'knit',
        { seg: 12, radial: 12, caps: true },
      );
      ball(C.yarnBrown, 'knit', ...tipBranch, 0.041, 0.041, 0.041, 12);

      const ear = new T.SphereGeometry(1, 20, 14).scale(0.062, 0.118, 0.036);
      ear.rotateZ(-s * 1.24).rotateY(s * 0.1).translate(s * 0.515, -0.11, 0.01);
      add(ear, p => mixHex(C.oat, C.snow, Math.min(1, (p.y + 0.2) / 0.16)), 'fluff');

      const innerEar = new T.SphereGeometry(1, 16, 12).scale(0.036, 0.072, 0.018);
      innerEar.rotateZ(-s * 1.24).rotateY(s * 0.1).translate(s * 0.518, -0.112, 0.034);
      add(innerEar, C.earPeach, 'fluff');
    }

  } else if (id === 'antlerTie') {
    // The hood moves with the skull, the tie uses the same bend as the neck.
    // 4. Knitted red yarn bow tie under the chin: soft neck-hugging yarn loop (same natural curve as the collar ties).
    const cy = -.006, cz = .493;
    ring(
      p => mixHex(C.wine, C.velvet, 0.45 + 0.55 * Math.cos(Math.atan2(p.z, p.x) * 38)),
      'knit',
      0.477,
      0.017,
      0.02,
      { y: cy, lumps: 0.05, freq: 26, tiltX: 0.025 },
    );
    flush(neckBand);
    for (const s of [-1, 1]) {
      tube(
        [
          [0, cy, cz],
          [s * 0.11, cy + 0.03, cz + 0.02],
          [s * 0.148, cy - 0.02, cz + 0.018],
          [s * 0.068, cy - 0.034, cz + 0.012],
          [0, cy - 0.006, cz],
        ],
        0.019,
        t => mixHex(C.wine, C.velvet, 0.5 + 0.5 * Math.sin(t * 24)),
        'knit',
        { seg: 20, radial: 10 },
      );
      tube(
        [
          [s * 0.016, cy - 0.012, cz + 0.01],
          [s * 0.06, cy - 0.095, cz + 0.038],
          [s * 0.092, cy - 0.185, cz + 0.052],
        ],
        0.016,
        t => mixHex(C.wine, C.velvet, 0.45 + 0.55 * Math.sin(t * 20)),
        'knit',
        { seg: 14, radial: 8, caps: true },
      );
    }
    ball(C.velvet, 'knit', 0, cy - 0.004, cz + 0.016, 0.03, 0.026, 0.024, 14);
  } else if (id === 'crown') {
    // Petite tilted gothic-baroque champagne-gold crown with pearl tips & deep ruby centerpiece.
    group.position.set(-0.085, -0.072, -0.008);
    group.rotation.set(-0.05, 0, 0.25);
    const bottom = 0.155, top = 0.188, h = 0.082;

    ball(C.deepWine, 'velvet', 0, 0.038, 0, 0.148, 0.078, 0.148, 24);
    add(new T.CylinderGeometry(top, bottom, h, 48, 1, true).translate(0, h * 0.5, 0), C.champagne, 'metal');
    ring(C.champagne, 'metal', bottom + 0.003, 0.015, 0.013, { y: 0.003, sx: 1, sz: 1 });
    ring(C.champagne, 'metal', top + 0.002, 0.011, 0.011, { y: h, sx: 1, sz: 1 });
    for (let i = 0; i < 18; i++) {
      const a = (i * Math.PI * 2) / 18;
      ball(C.champagne, 'metal', Math.sin(a) * (bottom + 0.012), 0.006, Math.cos(a) * (bottom + 0.012), 0.011, 0.011, 0.011, 10);
    }

    const count = 6;
    for (let i = 0; i < count; i++) {
      const a = (i * Math.PI * 2) / count;
      const sx = Math.sin(a), cz = Math.cos(a);
      const heightBoost = i === 0 ? 1.24 : i === 1 || i === count - 1 ? 1.05 : 0.92;
      const peakY = h + 0.098 * heightBoost;
      const peakR = top + 0.022 * heightBoost;
      const baseP: P3 = [sx * top * 0.99, h - 0.004, cz * top * 0.99];
      const midP: P3 = [sx * (top + 0.008), h + 0.048 * heightBoost, cz * (top + 0.008)];
      const peakP: P3 = [sx * peakR, peakY, cz * peakR];
      tube([baseP, midP, peakP], t => 0.044 * Math.pow(1 - t, 0.85) + 0.005, C.champagne, 'metal', {
        flat: 0.24,
        wide: [cz, 0, -sx],
        caps: true,
        radial: 14,
        seg: 12,
      });
      ball(C.pearl, 'pearl', ...peakP, i === 0 ? 0.022 : 0.017, i === 0 ? 0.022 : 0.017, i === 0 ? 0.022 : 0.017, 14);
      if (i === 1 || i === count - 1) {
        jewel(sx * (top + 0.005), h * 0.5, cz * (top + 0.005), 0.015, a);
      }
    }
    jewel(0, h * 0.52, top + 0.01, 0.028, 0, true);
  } else if (id === 'scarf' || id === 'scarfStripe') {
    const isStripe = id === 'scarfStripe';
    const stripeBand = (u: number) => {
      const cycle = ((u % 1) + 1) % 1;
      const stitch = 0.5 + 0.5 * Math.sin(u * Math.PI * 36);
      if (cycle > 0.64 && cycle < 0.86) return mixHex(C.wine, C.velvet, 0.35 + 0.65 * stitch);
      if (cycle > 0.88 && cycle < 0.94) return mixHex(C.goldSoft, C.champagne, 0.4 + 0.6 * stitch);
      return mixHex(C.oatShade, C.snow, 0.42 + 0.58 * stitch);
    };
    const knitWrap = isStripe
      ? (p: T.Vector3) => stripeBand((Math.atan2(p.z, p.x) / (Math.PI * 2)) * 6 + p.y * 1.4)
      : (p: T.Vector3) => {
          const rib = 0.5 + 0.5 * Math.cos(Math.atan2(p.z, p.x) * 40);
          return mixHex(C.oatShade, C.snow, 0.52 + 0.48 * rib);
        };
    ring(knitWrap, 'knit', 0.468, 0.056, 0.072, { y: -0.028, lumps: 0.045, tiltZ: 0.045 });
    ring(knitWrap, 'knit', 0.464, 0.054, 0.068, { y: 0.042, lumps: 0.045, tiltZ: -0.035 });

    flush(neckBand);
    const tailPaint = isStripe
      ? (t: number, angle: number) => {
          const rib = 0.5 + 0.5 * Math.cos(Math.cos(angle) * 14);
          return mixHex(C.oatShade, stripeBand(t * 2.25 + 0.12), 0.72 + 0.28 * rib);
        }
      : (t: number, angle: number) => {
          const rib = 0.5 + 0.5 * Math.cos(Math.cos(angle) * 18);
          if ((t > 0.56 && t < 0.65) || (t > 0.72 && t < 0.76)) return mixHex(C.wine, C.velvet, 0.45 + 0.55 * rib);
          if ((t > 0.665 && t < 0.695) || (t > 0.78 && t < 0.805)) return mixHex(C.goldSoft, C.champagne, 0.5 + 0.5 * rib);
          return mixHex(C.oatShade, C.snow, 0.52 + 0.48 * rib);
        };
    const tails: [P3[], P3][] = [
      [[[0.23, -0.015, 0.48], [0.275, -0.105, 0.5], [0.315, -0.205, 0.505]], [0.85, 0, -0.52]],
      [[[0.16, -0.015, 0.515], [0.18, -0.125, 0.545], [0.205, -0.245, 0.57], [0.225, -0.328, 0.59]], [0.94, 0, -0.35]],
    ];
    for (const [path, wide] of tails) {
      tube(path, 0.072, tailPaint, 'knit', { flat: 0.36, wide, caps: true, seg: 28, radial: 20 });
      const curve = new T.CatmullRomCurve3(path.map(p => new T.Vector3(...p)));
      const endV = curve.getPointAt(1);
      const tg = curve.getTangentAt(1).normalize();
      const wv = new T.Vector3(...wide).normalize();
      const N = wv.clone().addScaledVector(tg, -wv.dot(tg)).normalize();
      const down = tg.clone().lerp(new T.Vector3(0, -1, 0.08).normalize(), 0.35).normalize();
      for (let k = -2; k <= 2; k++) {
        const o = k * 0.025;
        const p0 = endV.clone().addScaledVector(N, o).addScaledVector(tg, -0.014);
        const p1 = p0.clone().addScaledVector(tg, 0.036);
        const p2 = p1.clone().addScaledVector(down, 0.032);
        const fCol = isStripe ? (k % 2 === 0 ? C.snow : C.velvet) : C.oat;
        const tipCol = isStripe ? fCol : C.snow;
        tube(
          [[p0.x, p0.y, p0.z], [p1.x, p1.y, p1.z], [p2.x, p2.y, p2.z]],
          0.008,
          fCol,
          'knit',
          { radial: 6, seg: 8, caps: true },
        );
        ball(tipCol, 'knit', p2.x, p2.y, p2.z, 0.009);
      }
    }
    // Natural, flat draped scarf-fold band wrapping horizontally across the top of the two tails.
    tube(
      [
        [0.095, 0.022, 0.505],
        [0.16, 0.018, 0.542],
        [0.235, 0.01, 0.532],
        [0.295, -0.004, 0.488],
      ],
      t => 0.048 + 0.008 * Math.sin(t * Math.PI),
      isStripe
        ? t => stripeBand(t * 1.45 + 0.25)
        : (t, a) => {
            const rib = 0.5 + 0.5 * Math.cos(t * 26 + Math.cos(a) * 4);
            return mixHex(C.oatShade, C.snow, 0.52 + 0.48 * rib);
          },
      'knit',
      { seg: 22, radial: 16, flat: 0.52, wide: [0, 1, 0], caps: true },
    );
  } else if (id === 'bell') {
    // Cozy knitted burgundy yarn collar with soft yarn bow & sleek champagne-gold bell.
    ring(
      p => mixHex(C.wine, C.velvet, 0.5 + 0.5 * Math.cos(Math.atan2(p.z, p.x) * 38)),
      'knit',
      0.471,
      0.019,
      0.026,
      { y: -0.004, lumps: 0.05, freq: 26 },
    );

    flush(neckBand);
    // Soft yarn bow loops & braided cords.
    for (const s of [-1, 1]) {
      tube(
        [
          [0, -0.005, 0.5],
          [s * 0.09, 0.022, 0.514],
          [s * 0.12, -0.022, 0.51],
          [s * 0.055, -0.032, 0.506],
          [0, -0.01, 0.5],
        ],
        0.017,
        t => mixHex(C.wine, C.velvet, 0.5 + 0.5 * Math.sin(t * 22)),
        'knit',
        { seg: 18, radial: 10 },
      );
      tube(
        [
          [s * 0.016, -0.012, 0.508],
          [s * 0.055, -0.08, 0.522],
          [s * 0.075, -0.145, 0.528],
        ],
        0.014,
        C.velvet,
        'knit',
        { seg: 12, radial: 8, caps: true },
      );
    }
    ball(C.velvet, 'knit', 0, -0.008, 0.512, 0.025, 0.022, 0.02, 14);

    // Sleek, adorable champagne-gold bell hanging cleanly beneath the yarn knot.
    const by = -0.088, bz = 0.542, r = 0.054;
    add(new T.TorusGeometry(0.013, 0.0042, 8, 18).translate(0, by + r + 0.007, bz - 0.004), C.champagne, 'metal');
    ball(C.champagne, 'metal', 0, by, bz, r, r * 0.96, r, 28);
    add(new T.TorusGeometry(r, 0.0036, 8, 36).rotateX(Math.PI / 2).translate(0, by + 0.002, bz), C.goldSoft, 'metal');
    ball(C.slot, 'velvet', 0, by - r * 0.54, bz + r * 0.8, 0.008, 0.0075, 0.005);
    tube([[0, by - r * 0.54, bz + r * 0.83], [0, by - r * 0.84, bz + r * 0.52]], 0.0036, C.slot, 'velvet', {
      radial: 6,
      seg: 4,
    });
  } else if (id === 'treeDesk') {
    // Luxury crystal-and-gold tabletop Christmas tree + 3 velvet gift boxes for the front-right of the keyboard.
    // Rich midnight-emerald frosted pine, mirror champagne gold, Sylus ruby gems, warm twinkling fairy lights,
    // and floating 4-point "bulingbuling" diamond starlight sparkles.

    // 1. Fluted champagne-gold planter pot (y = 0..0.13) + dark velvet soil disc.
    const potPts: T.Vector2[] = [
      new T.Vector2(0.001, 0),
      new T.Vector2(0.095, 0),
      new T.Vector2(0.112, 0.025),
      new T.Vector2(0.128, 0.115),
      new T.Vector2(0.138, 0.126),
      new T.Vector2(0.126, 0.132),
      new T.Vector2(0.116, 0.124),
    ];
    const potGeo = new T.LatheGeometry(potPts, 36);
    const potPos = potGeo.getAttribute('position');
    for (let i = 0; i < potPos.count; i++) {
      const px = potPos.getX(i), py = potPos.getY(i), pz = potPos.getZ(i);
      const r = Math.hypot(px, pz);
      if (r > 0.05 && py > 0.015 && py < 0.115) {
        const ang = Math.atan2(pz, px);
        const flute = 1 + 0.032 * Math.cos(ang * 18);
        potPos.setXYZ(i, px * flute, py, pz * flute);
      }
    }
    add(potGeo, p => mixHex(C.goldSoft, C.goldBright, 0.35 + 0.65 * (p.y / 0.132)), 'metal');
    add(new T.CylinderGeometry(0.115, 0.115, 0.012, 24).translate(0, 0.118, 0), C.onyx, 'velvet');
    // Petite trunk
    add(new T.CylinderGeometry(0.026, 0.034, 0.15, 14).translate(0, 0.175, 0), C.slot, 'velvet');

    // 2. Five lush, multi-frond frosted midnight-emerald pine tiers (clear above the pot & gift boxes).
    const tiers = [
      { y0: 0.195, y1: 0.375, rBot: 0.275, rTop: 0.152, fronds: 11, amp: 0.038, droop: 0.028, twist: 0 },
      { y0: 0.315, y1: 0.485, rBot: 0.236, rTop: 0.122, fronds: 10, amp: 0.035, droop: 0.026, twist: 0.28 },
      { y0: 0.425, y1: 0.585, rBot: 0.192, rTop: 0.092, fronds: 9, amp: 0.03, droop: 0.022, twist: 0.55 },
      { y0: 0.53, y1: 0.68, rBot: 0.142, rTop: 0.056, fronds: 8, amp: 0.024, droop: 0.018, twist: 0.15 },
      { y0: 0.625, y1: 0.795, rBot: 0.092, rTop: 0.012, fronds: 7, amp: 0.017, droop: 0.013, twist: 0.42 },
    ];
    for (const tr of tiers) {
      const uSeg = 12, pSeg = 66;
      const pos: number[] = [], col: number[] = [], idx: number[] = [];
      for (let iy = 0; iy <= uSeg; iy++) {
        const ty = iy / uSeg;
        const tipWeight = Math.pow(1 - ty, 1.5);
        for (let ip = 0; ip <= pSeg; ip++) {
          const phi = (ip / pSeg) * Math.PI * 2;
          const wave = Math.cos((phi + tr.twist) * tr.fronds);
          const sub = 0.25 * Math.cos((phi + tr.twist) * tr.fronds * 3);
          const r = tr.rBot + (tr.rTop - tr.rBot) * ty + tipWeight * tr.amp * (wave + sub);
          const y = tr.y0 + (tr.y1 - tr.y0) * ty - tipWeight * tr.droop * Math.max(0, wave);
          pos.push(Math.sin(phi) * r, y, Math.cos(phi) * r);
          // Deep velvet emerald inside -> soft spruce -> delicate frosted champagne-snow on outer tips!
          const frost = Math.pow(Math.max(0, (1 - ty) * (0.45 + 0.55 * wave)), 2.2);
          const base = mixHex(C.evergreenDark, C.evergreenTip, 0.22 + 0.55 * (1 - ty) * 0.5 + 0.35 * (0.5 + 0.5 * wave));
          color.set(mixHex(base, C.frost, Math.min(0.88, frost * 0.92))).toArray(col, (iy * (pSeg + 1) + ip) * 3);
        }
      }
      for (let iy = 0; iy < uSeg; iy++) {
        for (let ip = 0; ip < pSeg; ip++) {
          const k = iy * (pSeg + 1) + ip, n = k + pSeg + 1;
          idx.push(k, k + 1, n, k + 1, n + 1, n);
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      add(g, new Float32Array(col), 'knit');
    }

    // 3. Graceful spiral champagne-gold pearl garland wrapping 3.2 turns around the tree.
    const garlandPts: P3[] = [];
    const gSteps = 96;
    for (let i = 0; i <= gSteps; i++) {
      const t = i / gSteps;
      const phi = t * Math.PI * 2 * 3.15 + 0.4;
      const y = 0.745 - t * 0.52 + Math.sin(t * Math.PI * 16) * 0.008;
      const r = 0.052 + t * 0.232;
      garlandPts.push([Math.sin(phi) * r, y, Math.cos(phi) * r]);
    }
    tube(
      garlandPts,
      t => 0.0065 + 0.003 * Math.sin(t * Math.PI * 64),
      C.goldBright,
      'metal',
      { seg: 110, radial: 8, caps: true },
    );

    // 4. Luxury baubles (mirror champagne gold, rose gold, pearl, and faceted Sylus ruby gems).
    const baubles: [number, number, number, string, Kind, number][] = [
      // [angle, y, r, color, kind, size]
      [-0.65, 0.245, 0.262, C.ruby, 'gem', 0.028],
      [0.25, 0.255, 0.26, C.goldBright, 'metal', 0.027],
      [1.08, 0.245, 0.258, C.pearl, 'pearl', 0.024],
      [-1.55, 0.245, 0.258, C.roseGold, 'metal', 0.026],
      [2.15, 0.245, 0.258, C.ruby, 'gem', 0.026],
      [3.05, 0.255, 0.258, C.goldBright, 'metal', 0.026],
      [-0.2, 0.375, 0.218, C.pearl, 'pearl', 0.023],
      [0.72, 0.385, 0.214, C.ruby, 'gem', 0.026],
      [-1.12, 0.385, 0.214, C.goldBright, 'metal', 0.025],
      [1.72, 0.375, 0.214, C.roseGold, 'metal', 0.024],
      [-2.35, 0.375, 0.214, C.goldBright, 'metal', 0.024],
      [-0.62, 0.50, 0.172, C.roseGold, 'metal', 0.022],
      [0.32, 0.51, 0.17, C.goldBright, 'metal', 0.023],
      [1.25, 0.50, 0.17, C.ruby, 'gem', 0.023],
      [-0.1, 0.615, 0.122, C.ruby, 'gem', 0.02],
      [0.85, 0.625, 0.12, C.pearl, 'pearl', 0.019],
    ];
    for (const [ang, by, br, bcol, bkind, bsz] of baubles) {
      const bx = Math.sin(ang) * br, bz = Math.cos(ang) * br;
      if (bkind === 'gem') {
        const dg = new T.OctahedronGeometry(bsz, 1).translate(bx, by, bz);
        add(dg, bcol, 'gem');
      } else {
        ball(bcol, bkind, bx, by, bz, bsz, bsz, bsz, 16);
      }
      // Tiny gold ornament cap
      ball(C.goldBright, 'metal', bx, by + bsz * 0.92, bz, bsz * 0.28, bsz * 0.22, bsz * 0.28, 8);
    }

    // 5. 22 warm-gold glowing fairy lights spiraled around the tree.
    for (let i = 0; i < 22; i++) {
      const t = (i + 0.5) / 22;
      const phi = t * Math.PI * 2 * 3.6 - 0.5;
      const y = 0.75 - t * 0.52;
      const r = 0.056 + t * 0.236;
      ball(C.warmLight, 'glow', Math.sin(phi) * r, y, Math.cos(phi) * r, 0.013, 0.013, 0.013, 10);
    }

    // 6. Radiant 3D 8-point champagne-gold Bethlehem star topper with ruby heart.
    const sy = 0.835;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      const len = i % 2 === 0 ? 0.095 : 0.056;
      const ray = new T.OctahedronGeometry(1, 0).scale(0.016, len, 0.016).rotateZ(a).translate(0, sy, 0);
      add(ray, C.goldBright, 'metal');
    }
    add(new T.OctahedronGeometry(0.022, 0).scale(0.85, 1.05, 0.65).translate(0, sy, 0.014), C.ruby, 'gem');

    // 7. Three luxury velvet & metallic ribbon gift boxes clustered around the front base.
    function giftBox(
      gx: number,
      gz: number,
      w: number,
      h: number,
      d: number,
      rotY: number,
      boxCol: string,
      boxKind: Kind,
      ribCol: string,
      ribKind: Kind,
      gemTop = false,
    ) {
      const cos = Math.cos(rotY), sin = Math.sin(rotY);
      const place = (g: T.BufferGeometry, lx: number, ly: number, lz: number, col: string, kind: Kind) => {
        g.translate(lx, ly, lz).rotateY(rotY).translate(gx, 0, gz);
        add(g, col, kind);
      };
      // Box body + slightly wider lid lip
      place(new T.BoxGeometry(w, h * 0.82, d), 0, h * 0.41, 0, boxCol, boxKind);
      place(new T.BoxGeometry(w * 1.05, h * 0.22, d * 1.05), 0, h * 0.89, 0, boxCol, boxKind);
      // Crisp cross ribbons
      const rw = Math.min(w, d) * 0.19;
      place(new T.BoxGeometry(rw, h * 1.03, d * 1.08), 0, h * 0.505, 0, ribCol, ribKind);
      place(new T.BoxGeometry(w * 1.08, h * 1.03, rw), 0, h * 0.505, 0, ribCol, ribKind);
      // Plump ribbon bow loops on top
      for (const s of [-1, 1]) {
        const lp = new T.TorusGeometry(rw * 0.85, rw * 0.28, 8, 16);
        lp.scale(1.15, 0.72, 0.85).rotateZ(s * 0.35).rotateY(s * 0.22);
        place(lp, s * rw * 0.9, h + rw * 0.52, 0, ribCol, ribKind);
      }
      place(new T.SphereGeometry(rw * 0.42, 10, 8), 0, h + rw * 0.35, 0, ribCol, ribKind);
      if (gemTop) {
        const gxTop = gx + 0 * cos + 0 * sin;
        add(new T.OctahedronGeometry(rw * 0.46, 0).translate(gxTop, h + rw * 0.65, gz), C.ruby, 'gem');
      }
    }

    giftBox(-0.18, 0.16, 0.15, 0.118, 0.145, 0.34, C.velvet, 'velvet', C.goldBright, 'metal');
    giftBox(0.18, 0.17, 0.135, 0.10, 0.13, -0.4, C.snow, 'pearl', C.ruby, 'velvet');
    giftBox(0.01, 0.24, 0.105, 0.078, 0.105, 0.15, C.onyx, 'velvet', C.goldBright, 'metal', true);

    flush();

    // 8. Floating 4-point "bulingbuling" diamond starlight glints that softly twinkle!
    const glintSpecs: [number, number, number, number, number][] = [
      // [x, y, z, baseScale, phase]
      [0.24, 0.72, 0.14, 0.036, 0.0],
      [-0.25, 0.62, 0.16, 0.032, 1.4],
      [0.18, 0.44, 0.28, 0.028, 2.7],
      [-0.16, 0.84, 0.08, 0.03, 4.1],
      [0.06, 0.91, 0.05, 0.026, 5.2],
    ];
    const sparkleMat = materials.sparkle ??= new T.MeshPhysicalMaterial({ vertexColors: true, ...MATERIAL.sparkle });
    const glintMeshes: { mesh: T.Mesh; base: number; phase: number }[] = [];
    for (const [sx, sy2, sz, bScale, phase] of glintSpecs) {
      const parts = [
        new T.OctahedronGeometry(1, 0).scale(0.18, 1.0, 0.18),
        new T.OctahedronGeometry(1, 0).scale(1.0, 0.18, 0.18),
        new T.OctahedronGeometry(1, 0).scale(0.18, 0.18, 1.0),
      ];
      for (const p of parts) {
        p.deleteAttribute('uv');
        const cArr = new Float32Array(p.getAttribute('position').count * 3);
        color.set(C.warmLight);
        for (let i = 0; i < cArr.length; i += 3) color.toArray(cArr, i);
        p.setAttribute('color', new T.BufferAttribute(cArr, 3));
      }
      const merged = mergeGeometries(parts);
      for (const p of parts) p.dispose();
      const mesh = new T.Mesh(merged, sparkleMat);
      mesh.position.set(sx, sy2, sz);
      mesh.scale.setScalar(bScale);
      group.add(mesh);
      glintMeshes.push({ mesh, base: bScale, phase });
    }

    // Layer a cream envelope and red wax seal in front of the gift boxes.
    const mail = new T.Group();
    mail.name = 'WinterLetter';
    add(new T.BoxGeometry(.35, .218, .024), C.snow, 'pearl');
    for (const s of [-1, 1]) {
      add(new T.BoxGeometry(.212, .016, .008).rotateZ(s * .57)
        .translate(s * .087, .045, .016), C.wine, 'velvet');
    }
    ball(C.ruby, 'gem', 0, -.018, .028, .043, .043, .018);
    flush(mail);
    mail.visible = false;
    group.add(mail);
    const chase = new T.InstancedMesh(new T.SphereGeometry(.032, 10, 8), sparkleMat, 12);
    chase.visible = false;
    chase.frustumCulled = false;
    group.add(chase);
    const bulb = new T.Matrix4();
    // Floating festive golden starlight beacon above the gift boxes (visible only when a holiday letter awaits!).
    const beaconParts = [
      new T.OctahedronGeometry(1, 0).scale(0.22, 1.0, 0.22),
      new T.OctahedronGeometry(1, 0).scale(1.0, 0.22, 0.22),
      new T.OctahedronGeometry(1, 0).scale(0.22, 0.22, 1.0),
    ];
    for (const p of beaconParts) {
      p.deleteAttribute('uv');
      const cArr = new Float32Array(p.getAttribute('position').count * 3);
      color.set(C.goldBright);
      for (let i = 0; i < cArr.length; i += 3) color.toArray(cArr, i);
      p.setAttribute('color', new T.BufferAttribute(cArr, 3));
    }
    const beaconGeo = mergeGeometries(beaconParts);
    for (const p of beaconParts) p.dispose();
    const beaconMesh = new T.Mesh(beaconGeo, sparkleMat);
    beaconMesh.position.set(0.01, 0.24, 0.26);
    beaconMesh.scale.setScalar(0.055);
    beaconMesh.visible = false;
    group.add(beaconMesh);

    animate = (elapsed: number, festivalReady = false) => {
      if (materials.glow) {
        materials.glow.emissiveIntensity = festivalReady
          ? 2.45 + 1.15 * Math.sin(elapsed * 3.8)
          : 1.65 + 0.55 * Math.sin(elapsed * 2.6);
      }
      if (materials.sparkle) {
        materials.sparkle.emissiveIntensity = festivalReady
          ? 3.2 + 1.2 * Math.sin(elapsed * 4.2)
          : 2.5;
      }
      const boost = festivalReady ? 1.42 : 1.0;
      for (const g of glintMeshes) {
        const speed = festivalReady ? 4.4 : 3.1;
        const pulse = 0.55 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * speed + g.phase), 1.5);
        g.mesh.scale.setScalar(g.base * boost * pulse);
        g.mesh.rotation.y = elapsed * (festivalReady ? 1.5 : 0.9) + g.phase;
      }
      mail.visible = chase.visible = festivalReady;
      if (festivalReady) {
        mail.position.set(0, .36 + .051 * Math.sin(elapsed * 3.2), .38);
        mail.rotation.set(-.35, 0, .12 * Math.sin(elapsed * 2.6));
        for (let i = 0; i < chase.count; i++) {
          const t = i / chase.count;
          const angle = t * 14 + .35;
          const r = .30 - t * .24;
          const size = .32 + .85 * Math.pow(.5 + .5 * Math.cos(elapsed * 5 - t * 7), 3);
          bulb.makeScale(size, size, size).setPosition(Math.sin(angle)*r, .23 + .54*t, Math.cos(angle)*r);
          chase.setMatrixAt(i, bulb);
        }
        chase.instanceMatrix.needsUpdate = true;
      }
      beaconMesh.visible = festivalReady;
      if (festivalReady) {
        beaconMesh.position.y = 0.23 + 0.032 * Math.sin(elapsed * 3.2);
        beaconMesh.rotation.y = elapsed * 1.8;
        const bp = 0.85 + 0.35 * Math.sin(elapsed * 4.6);
        beaconMesh.scale.setScalar(0.055 * bp);
      }
    };
  } else {
    // Sylus-inspired tailored tuxedo double-bow: discreet onyx neckband (no gold wire) + layered velvet bow.
    ring(C.onyx, 'velvet', 0.47, 0.014, 0.022, { y: -0.004 });
    flush(neckBand);

    for (const s of [-1, 1]) {
      tailoredWing(s, 0, -0.008, 0.494, 0.175, 0.094, 0.024, C.onyx, C.deepWine, -0.06);
      tailoredWing(s, 0, -0.005, 0.512, 0.148, 0.078, 0.032, C.wine, C.velvet, 0.04);
      ribbonTail(s, 0, -0.02, 0.506, 0.088, 0.022, C.deepWine);
    }
    ball(C.wine, 'velvet', 0, -0.006, 0.534, 0.034, 0.048, 0.024, 20);
    jewel(0, -0.006, 0.562, 0.024, 0, true);
  }

  const ornament = new T.Group();
  if (neckBand.children.length) {
    flush(ornament);
    group.add(neckBand, ornament);
  } else flush();
  const bands = neckBand.children.map(child => {
    const geometry = (child as T.Mesh).geometry;
    const rest = new Float32Array(geometry.getAttribute('position').array);
    const weights = new Float32Array(rest.length / 3);
    for (let i = 0; i < weights.length; i++) {
      rest[3*i+1] += .85;
      rest[3*i+2] += .005;
      weights[i] = T.MathUtils.smoothstep(rest[3*i+1], .64, 1.06);
    }
    return { geometry, rest, weights };
  });
  neckBand.position.set(0, -.85, -.005);
  group.name = id;
  return {
    id,
    group,
    pom,
    bands,
    ornament,
    animate,
    dispose() {
      group.removeFromParent();
      group.traverse(o => {
        if (o instanceof T.InstancedMesh) o.dispose();
        if ((o as T.Mesh).isMesh) (o as T.Mesh).geometry.dispose();
      });
      for (const m of Object.values(materials)) m.dispose();
    },
  };
}
