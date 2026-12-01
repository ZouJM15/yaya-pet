import * as THREE from 'three';
import { WingMesh3D, type WingPoseMode } from './WingMesh3D';
import type { EyeStyle3D } from '../types';

export type FaceMood3D = 'aloof' | 'happy' | 'privacy' | 'caw';

// Deep charcoal velvet body (high-contrast silhouette against the light stage, kurocat-style)
const CROW_GREY_HEX = 0x24252c;
// Beak / claws: slightly lighter, smoother graphite horn so sharp ridges read cleanly on the dark face
const CROW_DARK_HEX = 0x3e414d;
const CROW_SHEEN_HEX = 0x7a8296;
const COLLAR_WHITE_HEX = 0xf5f6fa;

/**
 * Sculpted tapered feather plume with smooth rounded-elliptical thickness and a softly-rounded tip,
 * growing along +Y from (0,0,0) to (curveSide, length, -curveBack).
 */
function createSharpFeatherBladeGeometry(
  length: number,
  maxHalfWidth: number,
  maxHalfThick: number,
  curveBack: number,
  curveSide = 0
): THREE.BufferGeometry {
  const lenSegs = 28;
  const radSegs = 20;
  const totalVerts = 2 + (lenSegs - 1) * radSegs;
  const positions = new Float32Array(totalVerts * 3);
  const indices: number[] = [];

  // Root pole at origin
  positions[0] = 0;
  positions[1] = 0;
  positions[2] = 0;

  // Softly-rounded tip pole
  const tipIdx = totalVerts - 1;
  positions[tipIdx * 3] = curveSide;
  positions[tipIdx * 3 + 1] = length;
  positions[tipIdx * 3 + 2] = -curveBack;

  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const worldZ = new THREE.Vector3(0, 0, 1);

  for (let i = 1; i < lenSegs; i++) {
    // Cluster extra rings near the tip so the small rounded cap is silky smooth
    const linearT = i / lenSegs;
    const t = 0.55 * linearT + 0.45 * ((1 - Math.cos(Math.PI * linearT)) * 0.5);
    const cx = curveSide * Math.pow(t, 1.65);
    const cy = length * t;
    const cz = -curveBack * Math.pow(t, 1.75);

    tangent
      .set(
        1.65 * curveSide * Math.pow(t, 0.65),
        length,
        -1.75 * curveBack * Math.pow(t, 0.75)
      )
      .normalize();

    right.crossVectors(tangent, worldZ);
    if (right.lengthSq() < 1e-5) right.set(1, 0, 0);
    else right.normalize();
    forward.crossVectors(right, tangent).normalize();

    // Sleek feather taper that finishes in a neat, softly-rounded tip (never a zero-thickness needle)
    let wScale: number;
    let tipCap = 1.0;
    if (t < 0.40) {
      wScale = 0.28 + 0.72 * Math.sin((t / 0.40) * Math.PI * 0.5);
    } else {
      const u = (t - 0.40) / 0.60;
      tipCap = Math.pow(Math.max(0, 1 - u * u), 0.55);
      wScale = tipCap * (1 - 0.16 * u);
    }
    const thScale = (0.64 + 0.36 * (1 - t * 0.60)) * tipCap;

    const ringBase = 1 + (i - 1) * radSegs;
    for (let j = 0; j < radSegs; j++) {
      const ang = (j / radSegs) * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);

      const xOff = cosA * maxHalfWidth * wScale;
      // Smooth pill/elliptical cross-section (retains solid 3D fullness across the whole vane)
      const zOff = sinA * maxHalfThick * thScale * (1 - 0.16 * cosA * cosA);

      const vIdx = (ringBase + j) * 3;
      positions[vIdx] = cx + right.x * xOff + forward.x * zOff;
      positions[vIdx + 1] = cy + right.y * xOff + forward.y * zOff;
      positions[vIdx + 2] = cz + right.z * xOff + forward.z * zOff;
    }
  }

  for (let j = 0; j < radSegs; j++) {
    const next = (j + 1) % radSegs;
    // Root cap (outward normal)
    indices.push(0, 1 + j, 1 + next);

    for (let i = 0; i < lenSegs - 2; i++) {
      const r0 = 1 + i * radSegs;
      const r1 = r0 + radSegs;
      const a = r0 + j;
      const b = r1 + j;
      const c = r0 + next;
      const d = r1 + next;
      indices.push(a, b, c, c, b, d);
    }

    // Sharp tip cone
    const lastRing = 1 + (lenSegs - 2) * radSegs;
    indices.push(lastRing + j, tipIdx, lastRing + next);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted chibi crow bill with a softly-rounded tip and gentle dorsal contour,
 * extending along +Z from z = -0.04 (embedded in head) to a smooth rounded tip at z = length.
 */
function createSharpBeakGeometry(
  halfW: number,
  halfH: number,
  length: number,
  hookDrop: number,
  isUpper: boolean
): THREE.BufferGeometry {
  const lenSegs = 28;
  const radSegs = 32;
  const totalVerts = 2 + (lenSegs - 1) * radSegs;
  const positions = new Float32Array(totalVerts * 3);
  const indices: number[] = [];

  positions[0] = 0;
  positions[1] = 0;
  positions[2] = -0.04;

  const tipIdx = totalVerts - 1;
  positions[tipIdx * 3] = 0;
  positions[tipIdx * 3 + 1] = -hookDrop;
  positions[tipIdx * 3 + 2] = length;

  for (let i = 1; i < lenSegs; i++) {
    // Cluster rings near s -> 1 so the rounded beak tip is completely smooth
    const linearS = i / lenSegs;
    const s = 0.48 * linearS + 0.52 * ((1 - Math.cos(Math.PI * linearS)) * 0.5);
    // Convex directional taper with a smooth elliptical rounded tip (no sharp cone point)
    const taper = Math.sqrt(Math.max(0, 1 - s * s)) * (1 - 0.28 * s * s);
    const yCenter = -hookDrop * Math.pow(s, 2.0);
    const zCenter = THREE.MathUtils.lerp(-0.04, length, s);

    const ringBase = 1 + (i - 1) * radSegs;
    for (let j = 0; j < radSegs; j++) {
      const ang = (j / radSegs) * Math.PI * 2;
      const cx = Math.cos(ang);
      const cy = Math.sin(ang);

      let xPinch = 1.0;
      let yLocal: number;
      if (isUpper) {
        if (cy >= 0) {
          // Soft, rounded dorsal bridge with just a subtle crow contour
          yLocal = halfH * Math.pow(cy, 0.90);
          xPinch = 1 - 0.12 * cy * cy;
        } else {
          yLocal = halfH * 0.36 * cy;
        }
      } else {
        if (cy >= 0) {
          yLocal = halfH * 0.24 * cy;
        } else {
          yLocal = -halfH * Math.pow(-cy, 0.90);
          xPinch = 1 - 0.10 * cy * cy;
        }
      }

      const vIdx = (ringBase + j) * 3;
      positions[vIdx] = cx * halfW * xPinch * taper;
      positions[vIdx + 1] = yCenter + yLocal * taper;
      positions[vIdx + 2] = zCenter;
    }
  }

  for (let j = 0; j < radSegs; j++) {
    const next = (j + 1) % radSegs;
    indices.push(0, 1 + next, 1 + j);

    for (let i = 0; i < lenSegs - 2; i++) {
      const r0 = 1 + i * radSegs;
      const r1 = r0 + radSegs;
      const a = r0 + j;
      const b = r0 + next;
      const c = r1 + j;
      const d = r1 + next;
      indices.push(a, b, c, b, d, c);
    }

    const lastRing = 1 + (lenSegs - 2) * radSegs;
    indices.push(lastRing + j, lastRing + next, tipIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Compact, sleek crow head profile (medium-small relative to the grounded pear base)
 * that flows seamlessly out of the tapered neck without a "stacked snowman" pinch.
 */
function headProfilePoint(t: number): { r: number; y: number } {
  const height = 0.67;
  const y = t * height;
  if (t <= 0) return { r: 0.0, y: -0.05 };
  if (t >= 1) return { r: 0.0, y: height };

  const mid = 0.33;
  let r: number;
  if (t >= mid) {
    const u = (t - mid) / (1 - mid);
    // Sleeker, slightly flatter crown instead of an oversized round bowling ball
    r = 0.468 * Math.sqrt(Math.max(0, 1 - u * u)) * (1.0 - 0.09 * u * u);
  } else {
    const u = (mid - t) / mid;
    // Matches upper neck slope so head + torso read as one continuous pear-bean volume
    r = 0.468 * (0.86 + 0.14 * Math.sqrt(Math.max(0, 1 - u * u)));
  }
  return { r, y };
}

function createHeadGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const t = (1 - Math.cos((Math.PI * i) / steps)) / 2;
    const p = headProfilePoint(t);
    pts.push(new THREE.Vector2(p.r, p.y));
  }
  return new THREE.LatheGeometry(pts, 80).scale(1.04, 1.0, 0.98);
}

/**
 * Seamless flush curved face-decal mesh hugging the exact front surface of Mephisto's compact head.
 */
function createFlushFaceDecalGeometry(): THREE.BufferGeometry {
  const uSegs = 44;
  const vSegs = 28;
  const tMin = 0.12;
  const tMax = 0.80;
  const azHalf = 1.18;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= vSegs; iy++) {
    const v = iy / vSegs;
    const t = THREE.MathUtils.lerp(tMin, tMax, v);
    const prof = headProfilePoint(t);
    const rx = prof.r * 1.04 + 0.006;
    const rz = prof.r * 0.98 + 0.006;
    const y = prof.y;

    for (let ix = 0; ix <= uSegs; ix++) {
      const u = ix / uSegs;
      const az = THREE.MathUtils.lerp(-azHalf, azHalf, u);
      const x = Math.sin(az) * rx;
      const z = Math.cos(az) * rz;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = uSegs + 1;
  for (let iy = 0; iy < vSegs; iy++) {
    for (let ix = 0; ix < uSegs; ix++) {
      const a = iy * stride + ix;
      const b = iy * stride + (ix + 1);
      const c = (iy + 1) * stride + (ix + 1);
      const d = (iy + 1) * stride + ix;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Grounded, bottom-heavy continuous pear silhouette (wide planted base -> smooth tapered neck
 * extending seamlessly inside the head socket, eliminating stacked-ball segmentation).
 */
function createTorsoGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.03),
    new THREE.Vector2(0.35, 0.04),
    new THREE.Vector2(0.54, 0.11),
    new THREE.Vector2(0.635, 0.27),
    new THREE.Vector2(0.62, 0.43),
    new THREE.Vector2(0.555, 0.60),
    new THREE.Vector2(0.48, 0.75),
    new THREE.Vector2(0.43, 0.86),
    new THREE.Vector2(0.40, 0.96),
    new THREE.Vector2(0.26, 1.02),
    new THREE.Vector2(0.0, 1.04),
  ];
  const profile = new THREE.SplineCurve(pts).getPoints((pts.length - 1) * 6);
  return new THREE.LatheGeometry(profile, 80).scale(1.06, 1.0, 0.98);
}

/**
 * Compact, plump, softly-rounded 16-pleat porcelain-vinyl ruff collar from eee28cd
 * seated snugly in the neck groove.
 */
function createPerkyRuffCollarGeometry(): THREE.BufferGeometry {
  const radialSegs = 200;
  const profileSegs = 18;
  const pleatCount = 16;

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const innerR = 0.355;
  const outerR = 0.575;
  const ringMidR = (innerR + outerR) * 0.5;
  const halfSpan = (outerR - innerR) * 0.5;

  for (let i = 0; i <= radialSegs; i++) {
    const u = i / radialSegs;
    const angle = u * Math.PI * 2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // Smooth, soft rounded accordion wave + gentle scalloped outer rim
    const wave = Math.sin(pleatCount * angle);
    const scallop = Math.cos(pleatCount * angle);

    for (let j = 0; j <= profileSegs; j++) {
      const v = j / profileSegs;
      const phi = v * Math.PI * 2;

      const localR = Math.cos(phi); // -1 inner neck -> +1 outer rounded edge
      const localY = Math.sin(phi); // +1 top -> -1 underside

      const radialFactor = (localR + 1) * 0.5;
      const r =
        ringMidR +
        localR * (halfSpan + 0.018 * scallop * radialFactor);

      // Plump, tactile designer-vinyl collar thickness (smooth rounded edge, never paper-thin!)
      const thickness = 0.025 + 0.009 * (1 - Math.abs(localR));
      const pleatY = wave * 0.028 * Math.pow(radialFactor, 1.10);
      const standCupY = 0.018 * Math.pow(radialFactor, 1.15);
      const y = localY * thickness + pleatY + standCupY;

      positions.push(cosA * r, y, sinA * r);

      const valley = 0.935 + 0.065 * wave * radialFactor;
      const under = localY < 0 ? 0.93 : 1.0;
      const shade = Math.min(1.0, valley * under);
      colors.push(shade, shade, Math.min(1.0, shade * 1.01));
    }
  }

  const stride = profileSegs + 1;
  for (let i = 0; i < radialSegs; i++) {
    for (let j = 0; j < profileSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Restrained graphic ruby eyes on a retina 1024×512 decal canvas.
 */
class StickerFaceCanvas {
  public readonly texture: THREE.CanvasTexture;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private lastKey = '';

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 512;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.redraw('aloof', 0, 0, 0);
  }

  public redraw(
    mood: FaceMood3D,
    gazeX: number,
    gazeY: number,
    blink: number,
    eyeStyle: EyeStyle3D = 'original',
    pupilRoundness = 0.55
  ): void {
    const gx = Math.round(gazeX * 20) / 20;
    const gy = Math.round(gazeY * 20) / 20;
    const bl = Math.round(blink * 12) / 12;
    const roundness = Math.round(pupilRoundness * 50) / 50;
    const key = `${mood}|${gx}|${gy}|${bl}|${eyeStyle}|${roundness}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 512, 256);

    const RUBY_LINE = '#e23a4e';

    const drawOneEye = (cx: number, cy: number, sideSign: -1 | 1) => {
      ctx.save();
      ctx.translate(cx, cy);

      if (mood === 'happy') {
        ctx.strokeStyle = RUBY_LINE;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 18, 40, Math.PI * 1.16, Math.PI * 1.84);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (mood === 'privacy' || bl > 0.72) {
        ctx.strokeStyle = RUBY_LINE;
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-44, 4);
        ctx.lineTo(44, 4);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (eyeStyle === 'ruby') {
        ctx.scale(1, Math.max(0.08, 1 - bl));
        const iris = ctx.createLinearGradient(0, -48, 0, 48);
        iris.addColorStop(0, '#b0213a');
        iris.addColorStop(0.55, '#e0364a');
        iris.addColorStop(1, '#f2575f');
        ctx.fillStyle = iris;
        ctx.beginPath();
        ctx.ellipse(0, 0, 58, 48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.clip();
        const pupilWidth = THREE.MathUtils.lerp(8, 31, roundness);
        const pupilHeight = THREE.MathUtils.lerp(36, 31, roundness);
        ctx.fillStyle = '#111015';
        ctx.beginPath();
        ctx.ellipse(gx * 13, gy * 9, pupilWidth, pupilHeight, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.restore();
        return;
      }

      // Stern almond eye sliced by a sharp angled upper lid
      const rx = 58;
      const ry = mood === 'caw' ? 54 : 47;
      const px = -sideSign * 6 + gx * 14;
      const py = 4 + gy * 9;
      const lidDrop = mood === 'caw' ? -ry - 10 : -13 + bl * 60;
      const tilt = mood === 'caw' ? 0 : sideSign * -12.5;

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(-rx - 10, lidDrop - tilt);
      ctx.lineTo(rx + 10, lidDrop + tilt);
      ctx.lineTo(rx + 10, ry + 14);
      ctx.lineTo(-rx - 10, ry + 14);
      ctx.closePath();
      ctx.clip();

      const iris = ctx.createLinearGradient(0, -ry, 0, ry);
      iris.addColorStop(0.0, '#c82a40');
      iris.addColorStop(1.0, '#ee4a58');
      ctx.fillStyle = iris;
      ctx.fillRect(-rx - 10, -ry - 10, rx * 2 + 20, ry * 2 + 20);

      const pr = mood === 'caw' ? 14 : 20;
      ctx.fillStyle = '#121116';
      ctx.beginPath();
      ctx.ellipse(px, py, pr * 0.92, pr * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(px - pr * 0.44, py - pr * 0.48, 4.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      ctx.restore();
    };

    drawOneEye(130, 102, -1);
    drawOneEye(382, 102, 1);

    ctx.restore();
    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}

export const MEPHISTO_SCALE = 1.28;

export class MephistoCharacter3D {
  public readonly root = new THREE.Group();
  public readonly rigGroup = new THREE.Group();
  public readonly torsoGroup = new THREE.Group();
  public readonly headGroup = new THREE.Group();

  public readonly leftWing: WingMesh3D;
  public readonly rightWing: WingMesh3D;

  public readonly headHitMesh: THREE.Mesh;
  public readonly bodyHitMesh: THREE.Mesh;

  // Phase 2 future accessory mounts (top hat, wine, crown, flames, ruby)
  public readonly anchors = {
    hat: new THREE.Group(),
    mouthProp: new THREE.Group(),
    chestProp: new THREE.Group(),
    aura: new THREE.Group(),
  };

  private readonly shoulderAnchorLeft = new THREE.Object3D();
  private readonly shoulderAnchorRight = new THREE.Object3D();
  private readonly restTipAnchorLeft = new THREE.Object3D();
  private readonly restTipAnchorRight = new THREE.Object3D();
  private readonly privacyEyeAnchorLeft = new THREE.Object3D();
  private readonly privacyEyeAnchorRight = new THREE.Object3D();

  private readonly faceCanvas = new StickerFaceCanvas();
  private readonly lowerBeakPivot = new THREE.Group();
  private readonly tailGroup = new THREE.Group();
  private readonly tuftGroup = new THREE.Group();

  // Expressive animation states
  private gazeTargetX = 0;
  private gazeTargetY = 0;
  private gazeCurX = 0;
  private gazeCurY = 0;

  private faceMood: FaceMood3D = 'aloof';
  private eyeStyle: EyeStyle3D = 'original';
  private pupilRoundness = 0.55;
  private pupilRoundnessTarget = 0.55;
  private blinkAmount = 0;
  private blinkTimer = 2.6;
  private blinkDuration = 0;
  private cawOpenAmount = 0;
  private cawTimer = 0;
  private happyBoost = 0;

  // Idle asymmetry direction (-1 when mouse is on viewer-left, +1 when on viewer-right)
  private idleMouseSign: -1 | 1 = -1;
  private idleAsymBlend = 1.0;

  // Chubby spring bounce, scooting body lean, & beak peck
  private bounceVel = 0;
  private bouncePos = 0;
  private scootTargetX = 0;
  private scootTargetYaw = 0;
  private scootCurX = 0;
  private scootCurYaw = 0;

  private peckPitch = 0;
  private peckPitchTarget = 0;
  private peckYaw = 0;
  private peckYawTarget = 0;
  private peckDipY = 0;
  private peckDipYTarget = 0;
  private peckFwdZ = 0;
  private peckFwdZTarget = 0;
  private peckHoldTimer = 0;

  private petWigglePhase = 0;
  private elapsed = 0;

  constructor() {
    this.root.name = 'MephistoRoot';
    this.root.scale.setScalar(MEPHISTO_SCALE);
    this.root.position.set(0, 0, -0.56);
    this.root.add(this.rigGroup);
    this.rigGroup.add(this.torsoGroup);

    // Velvet / flocked-vinyl body: fabric sheen gives the cool rim glow that reveals the dark volume
    const crowBodyMat = new THREE.MeshPhysicalMaterial({
      color: CROW_GREY_HEX,
      roughness: 0.82,
      metalness: 0.0,
      sheen: 1.0,
      sheenColor: new THREE.Color(CROW_SHEEN_HEX),
      sheenRoughness: 0.42,
    });

    // Beak & claws: smoother satin horn so sharp ridges separate from the velvet face
    const beakClawMat = new THREE.MeshPhysicalMaterial({
      color: CROW_DARK_HEX,
      roughness: 0.36,
      metalness: 0.0,
      clearcoat: 0.45,
      clearcoatRoughness: 0.4,
    });

    const ruffCollarMat = new THREE.MeshPhysicalMaterial({
      color: COLLAR_WHITE_HEX,
      roughness: 0.72,
      metalness: 0.0,
      vertexColors: true,
      sheen: 0.6,
      sheenColor: new THREE.Color(0xffffff),
      sheenRoughness: 0.6,
    });

    // 1. Grounded continuous pear torso
    const torsoMesh = new THREE.Mesh(createTorsoGeometry(), crowBodyMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoMesh.name = 'MephistoTorso';
    this.torsoGroup.add(torsoMesh);
    this.bodyHitMesh = torsoMesh;

    // 2. Sharp little crow claws peeking beneath the lower front pear base
    this.buildFeet(beakClawMat);

    // 3. Crisp 3-feather pointed fan tail sweeping out asymmetrically for silhouette balance
    this.buildTail(crowBodyMat);

    // 4. Compact, plump rounded ruff collar from eee28cd seated snugly into the neck seam
    const collarMesh = new THREE.Mesh(createPerkyRuffCollarGeometry(), ruffCollarMat);
    collarMesh.position.set(0, 0.85, 0.015);
    collarMesh.rotation.x = 0.08;
    collarMesh.castShadow = true;
    collarMesh.receiveShadow = true;
    collarMesh.name = 'MephistoRuffCollar';
    this.torsoGroup.add(collarMesh);

    // 5. Compact sleek crow head flowing continuously from the neck
    this.headGroup.position.set(0, 0.84, 0.015);
    this.torsoGroup.add(this.headGroup);

    const headMesh = new THREE.Mesh(createHeadGeometry(), crowBodyMat);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    headMesh.name = 'MephistoHead';
    this.headGroup.add(headMesh);
    this.headHitMesh = headMesh;

    // 6. Jaunty 3-spike crown feather tuft breaking the round top dome (crow answer to cat ears!)
    this.buildHeadTuft(crowBodyMat);

    // Pure matte face decal
    const faceMat = new THREE.MeshBasicMaterial({
      map: this.faceCanvas.texture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      toneMapped: false,
    });
    const faceDecal = new THREE.Mesh(createFlushFaceDecalGeometry(), faceMat);
    faceDecal.renderOrder = 2;
    faceDecal.name = 'MephistoFaceDecal';
    this.headGroup.add(faceDecal);

    // 7. Crisp pointed crow beak with dorsal culmen ridge
    this.buildBeak(beakClawMat);

    // 8. Shoulder & snug folded-wing anchors
    this.shoulderAnchorLeft.position.set(-0.39, 0.72, 0.05);
    this.shoulderAnchorRight.position.set(0.39, 0.72, 0.05);
    // Tucked wing hugs the pear body sleekly down toward the hip
    this.restTipAnchorLeft.position.set(-0.55, 0.18, 0.04);
    this.restTipAnchorRight.position.set(0.55, 0.18, 0.04);
    // Privacy mode targets (`没眼看`)
    this.privacyEyeAnchorLeft.position.set(-0.16, 0.35, 0.50);
    this.privacyEyeAnchorRight.position.set(0.16, 0.35, 0.50);

    this.torsoGroup.add(this.shoulderAnchorLeft);
    this.torsoGroup.add(this.shoulderAnchorRight);
    this.torsoGroup.add(this.restTipAnchorLeft);
    this.torsoGroup.add(this.restTipAnchorRight);
    this.headGroup.add(this.privacyEyeAnchorLeft);
    this.headGroup.add(this.privacyEyeAnchorRight);

    // Phase 2 future accessory anchors
    this.anchors.hat.position.set(0, 0.69, 0);
    this.anchors.chestProp.position.set(0, 0.54, 0.62);
    this.anchors.aura.position.set(0, 0.48, 0);
    this.headGroup.add(this.anchors.hat);
    this.torsoGroup.add(this.anchors.chestProp);
    this.torsoGroup.add(this.anchors.aura);

    // 9. Sleek pointed crow wings
    this.leftWing = new WingMesh3D('left', crowBodyMat, MEPHISTO_SCALE);
    this.rightWing = new WingMesh3D('right', crowBodyMat, MEPHISTO_SCALE);
  }

  private buildHeadTuft(mat: THREE.Material): void {
    this.tuftGroup.position.set(0.035, 0.645, -0.025);
    this.tuftGroup.name = 'MephistoHeadTuft';
    this.headGroup.add(this.tuftGroup);

    // Big-medium-small trio of curved crown feathers with fuller 3D thickness & softly-rounded tips
    const mainBlade = new THREE.Mesh(
      createSharpFeatherBladeGeometry(0.242, 0.047, 0.026, 0.074, 0.042),
      mat
    );
    mainBlade.rotation.set(-0.08, 0.0, -0.14);
    mainBlade.castShadow = true;
    this.tuftGroup.add(mainBlade);

    const midBlade = new THREE.Mesh(
      createSharpFeatherBladeGeometry(0.170, 0.039, 0.022, 0.056, 0.048),
      mat
    );
    midBlade.position.set(0.030, -0.014, -0.014);
    midBlade.rotation.set(-0.15, -0.12, -0.48);
    midBlade.castShadow = true;
    this.tuftGroup.add(midBlade);

    const smallBlade = new THREE.Mesh(
      createSharpFeatherBladeGeometry(0.108, 0.030, 0.017, 0.034, -0.020),
      mat
    );
    smallBlade.position.set(-0.024, -0.012, 0.006);
    smallBlade.rotation.set(-0.04, 0.10, 0.24);
    smallBlade.castShadow = true;
    this.tuftGroup.add(smallBlade);
  }

  private buildFeet(mat: THREE.Material): void {
    const toeGeo = createSharpBeakGeometry(0.025, 0.020, 0.090, 0.008, true);
    const createFoot = (xSign: number): THREE.Group => {
      const foot = new THREE.Group();
      foot.position.set(xSign * 0.21, 0.0, 0.26);
      foot.rotation.y = xSign * 0.18;

      for (const ang of [-0.38, 0, 0.38]) {
        const toe = new THREE.Mesh(toeGeo, mat);
        toe.position.set(Math.sin(ang) * 0.042, 0.016, Math.cos(ang) * 0.030);
        toe.rotation.y = ang;
        toe.castShadow = true;
        toe.receiveShadow = true;
        foot.add(toe);
      }
      return foot;
    };

    this.torsoGroup.add(createFoot(-1));
    this.torsoGroup.add(createFoot(1));
  }

  private buildTail(mat: THREE.Material): void {
    // Root stays embedded inside the lower-back pear torso while 3 sharp rectrices fan out
    this.tailGroup.position.set(0.16, 0.21, -0.44);
    this.tailGroup.name = 'MephistoTail';
    this.torsoGroup.add(this.tailGroup);

    const makeTailFeather = (len: number, halfW: number, upFlick: number): THREE.BufferGeometry => {
      const geo = createSharpFeatherBladeGeometry(len, halfW, 0.028, upFlick, 0);
      geo.rotateX(Math.PI * 0.5);
      geo.rotateY(Math.PI);
      return geo;
    };

    const centerFeather = new THREE.Mesh(makeTailFeather(0.56, 0.066, 0.095), mat);
    centerFeather.position.set(0, 0.012, 0);
    centerFeather.castShadow = true;
    centerFeather.receiveShadow = true;
    this.tailGroup.add(centerFeather);

    const leftFeather = new THREE.Mesh(makeTailFeather(0.45, 0.056, 0.075), mat);
    leftFeather.position.set(-0.04, 0, 0.02);
    leftFeather.rotation.set(0, 0.34, 0.08);
    leftFeather.castShadow = true;
    leftFeather.receiveShadow = true;
    this.tailGroup.add(leftFeather);

    const rightFeather = new THREE.Mesh(makeTailFeather(0.46, 0.056, 0.078), mat);
    rightFeather.position.set(0.04, 0, 0.02);
    rightFeather.rotation.set(0, -0.34, -0.08);
    rightFeather.castShadow = true;
    rightFeather.receiveShadow = true;
    this.tailGroup.add(rightFeather);
  }

  private buildBeak(mat: THREE.Material): void {
    const beakGroup = new THREE.Group();
    beakGroup.position.set(0, 0.290, 0.448);
    this.headGroup.add(beakGroup);
    this.anchors.mouthProp.position.set(0, -0.052, 0.180);
    beakGroup.add(this.anchors.mouthProp);

    // Sized halfway toward rounded-vinyl (0.088 -> 0.099 width, 0.072 -> 0.082 height) with a soft rounded tip
    const upperGeo = createSharpBeakGeometry(0.099, 0.082, 0.184, 0.032, true);
    const upperBeak = new THREE.Mesh(upperGeo, mat);
    upperBeak.position.set(0, 0.011, 0.018);
    upperBeak.castShadow = true;
    beakGroup.add(upperBeak);

    this.lowerBeakPivot.position.set(0, -0.015, 0.010);
    beakGroup.add(this.lowerBeakPivot);

    const lowerGeo = createSharpBeakGeometry(0.076, 0.046, 0.144, 0.008, false);
    const lowerBeak = new THREE.Mesh(lowerGeo, mat);
    lowerBeak.position.set(0, -0.006, 0.012);
    this.lowerBeakPivot.add(lowerBeak);

    const tongueGeo = new THREE.SphereGeometry(0.046, 20, 14);
    tongueGeo.scale(0.88, 0.38, 1.12);
    const tongueMat = new THREE.MeshStandardMaterial({
      color: 0xc25c6b,
      roughness: 0.7,
    });
    const tongue = new THREE.Mesh(tongueGeo, tongueMat);
    tongue.position.set(0, 0.005, 0.040);
    this.lowerBeakPivot.add(tongue);
  }

  public setFaceMood(mood: FaceMood3D): void {
    this.faceMood = mood;
  }

  public setEyeStyle(style: EyeStyle3D): void {
    this.eyeStyle = style;
  }

  public setPupilRoundness(value: number): void {
    if (Number.isFinite(value)) this.pupilRoundnessTarget = THREE.MathUtils.clamp(value, 0, 1);
  }

  public setIdleMouseSide(side: 'left' | 'right', active = true): void {
    this.idleMouseSign = side === 'left' ? -1 : 1;
    this.idleAsymBlend = active ? 1.0 : 0.0;
  }

  public setGazeTarget(nx: number, ny: number): void {
    this.gazeTargetX = THREE.MathUtils.clamp(nx, -1, 1);
    this.gazeTargetY = THREE.MathUtils.clamp(ny, -1, 1);
  }

  /**
   * Scoots & turns Mephisto's pear body smoothly toward the active key or mouse.
   */
  public setBodyScoot(targetWorldX: number): void {
    this.scootTargetX = THREE.MathUtils.clamp(targetWorldX * 0.30, -0.50, 0.50);
    this.scootTargetYaw = THREE.MathUtils.clamp(targetWorldX * 0.18, -0.32, 0.32);
  }

  public triggerBounce(impulse = 2.4): void {
    this.bounceVel = Math.max(this.bounceVel, impulse);
  }

  public triggerCaw(durationSec = 0.72): void {
    this.cawTimer = durationSec;
    this.triggerBounce(3.0);
  }

  public addPettingEnergy(amount: number): void {
    this.happyBoost = Math.min(1.3, this.happyBoost + amount);
  }

  public isBeingPetted(): boolean {
    return this.happyBoost > 0.22;
  }

  public getCurrentWorldX(): number {
    return this.root.position.x + this.scootCurX * MEPHISTO_SCALE;
  }

  public triggerBeakPeck(keyWorldTarget: THREE.Vector3): void {
    const dx = keyWorldTarget.x - this.getCurrentWorldX();
    const dz = keyWorldTarget.z - this.root.position.z;
    this.peckYawTarget = THREE.MathUtils.clamp(
      Math.atan2(dx, Math.max(0.42, dz)) * 0.78,
      -0.62,
      0.62
    );
    this.peckPitchTarget = 0.82;
    this.peckDipYTarget = -0.32;
    this.peckFwdZTarget = 0.36;
    this.peckHoldTimer = 0.14;
    this.triggerBounce(1.5);
  }

  public getShoulderWorld(
    side: 'left' | 'right',
    out = new THREE.Vector3()
  ): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const anchor = side === 'left' ? this.shoulderAnchorLeft : this.shoulderAnchorRight;
    return anchor.getWorldPosition(out);
  }

  public getRestWingTipWorld(side: 'left' | 'right', out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const anchor = side === 'left' ? this.restTipAnchorLeft : this.restTipAnchorRight;
    return anchor.getWorldPosition(out);
  }

  public getPrivacyWingTipWorld(
    side: 'left' | 'right' = 'right',
    out = new THREE.Vector3()
  ): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const anchor = side === 'left' ? this.privacyEyeAnchorLeft : this.privacyEyeAnchorRight;
    return anchor.getWorldPosition(out);
  }

  public getHeadTopWorld(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    out.set(0, 0.76, 0);
    return this.headGroup.localToWorld(out);
  }

  public updateWing(
    side: 'left' | 'right',
    tipWorld: THREE.Vector3,
    mode: WingPoseMode,
    archLift: number,
    dt: number
  ): void {
    const shoulder = this.getShoulderWorld(side);
    const wing = side === 'left' ? this.leftWing : this.rightWing;
    wing.updateGeometry(shoulder, tipWorld, mode, archLift, dt);
  }

  public update(dt: number): void {
    this.elapsed += dt;

    // 1. Chubby squash & stretch spring bounce
    const acc = -145 * this.bouncePos - 13 * this.bounceVel;
    this.bounceVel += acc * dt;
    this.bouncePos += this.bounceVel * dt;

    const breath = Math.sin(this.elapsed * 2.4) * 0.015;
    const scaleY = 1 + breath + this.bouncePos * 0.14;
    const scaleXZ = 1 / Math.sqrt(Math.max(0.78, scaleY));

    if (this.happyBoost > 0) {
      this.happyBoost = Math.max(0, this.happyBoost - dt * 0.55);
      this.petWigglePhase += dt * 9.5;
    }
    const petFactor = THREE.MathUtils.clamp(this.happyBoost, 0, 1);

    // 2. Smooth body scoot & subtle kurocat-style asymmetrical stance toward the mouse side
    const scootRate = 1 - Math.exp(-10 * dt);
    this.scootCurX += (this.scootTargetX - this.scootCurX) * scootRate;
    this.scootCurYaw += (this.scootTargetYaw - this.scootCurYaw) * scootRate;

    const asym = this.faceMood === 'privacy' ? 0 : this.idleAsymBlend;
    const mSign = this.idleMouseSign; // -1 when mouse is on viewer-left

    // 3. Beak peck envelope
    if (this.peckHoldTimer > 0) {
      this.peckHoldTimer -= dt;
    } else {
      this.peckPitchTarget = 0;
      this.peckYawTarget = 0;
      this.peckDipYTarget = 0;
      this.peckFwdZTarget = 0;
    }
    const peckRate = 1 - Math.exp(-(this.peckHoldTimer > 0 ? 34 : 13) * dt);
    this.peckPitch += (this.peckPitchTarget - this.peckPitch) * peckRate;
    this.peckYaw += (this.peckYawTarget - this.peckYaw) * peckRate;
    this.peckDipY += (this.peckDipYTarget - this.peckDipY) * peckRate;
    this.peckFwdZ += (this.peckFwdZTarget - this.peckFwdZ) * peckRate;

    this.rigGroup.scale.set(scaleXZ, scaleY, scaleXZ);
    this.rigGroup.position.set(
      this.scootCurX,
      Math.max(-0.06, this.bouncePos * 0.10) + this.peckDipY * 0.30,
      this.peckFwdZ * 0.55
    );
    // Subtle torso turn toward the mouse shoulder while head counter-turns & tilts back at viewer
    const idleTorsoYaw = mSign * 0.13 * asym;
    this.rigGroup.rotation.set(
      this.peckPitch * 0.36,
      idleTorsoYaw + this.scootCurYaw * 0.50 + this.peckYaw * 0.35,
      -this.scootCurX * 0.12 + Math.sin(this.petWigglePhase) * 0.055 * petFactor
    );

    // 4. Responsive eye gaze + cocked head attitude
    const gazeRate = 1 - Math.exp(-12 * dt);
    const activeGazeX = this.faceMood === 'privacy' ? 0 : this.gazeTargetX;
    const activeGazeY = this.faceMood === 'privacy' ? 0.15 : this.gazeTargetY;
    this.gazeCurX += (activeGazeX - this.gazeCurX) * gazeRate;
    this.gazeCurY += (activeGazeY - this.gazeCurY) * gazeRate;

    this.headGroup.position.set(
      0,
      0.84 + this.peckDipY * 0.42 - petFactor * 0.025,
      0.015 + this.peckFwdZ * 0.40
    );
    // Counter-turn head toward camera + aloof cocked tilt ("歪头斜睨")
    const idleHeadPitch = 0.035 * asym;
    const idleHeadYaw = -mSign * 0.11 * asym;
    const idleHeadRoll = mSign * 0.075 * asym;
    this.headGroup.rotation.set(
      idleHeadPitch + this.peckPitch * 0.58 - petFactor * 0.07,
      idleHeadYaw + this.peckYaw * 0.60,
      idleHeadRoll + Math.sin(this.petWigglePhase) * 0.11 * petFactor
    );

    // Springy secondary motion on the sharp 3-feather crown tuft
    const tuftFlutter =
      -this.bounceVel * 0.028 -
      this.peckPitch * 0.18 +
      Math.sin(this.elapsed * 2.8) * 0.025 +
      petFactor * 0.14 * Math.sin(this.elapsed * 16);
    this.tuftGroup.rotation.z = tuftFlutter;
    this.tuftGroup.rotation.x = this.bouncePos * 0.12;

    // 3-pointed fan tail sweeps out opposite the reaching mouse wing to balance the silhouette
    this.tailGroup.position.x = -mSign * 0.16 * asym;
    this.tailGroup.rotation.set(
      0.32 + Math.sin(this.elapsed * 2.6) * 0.035 + petFactor * 0.15 * Math.sin(this.elapsed * 14),
      mSign * 0.78 * asym + Math.cos(this.elapsed * 2.1) * 0.03,
      -mSign * 0.12 * asym
    );

    // 5. Natural blinking
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkDuration = 0.15;
      this.blinkTimer = 2.6 + Math.random() * 3.5;
    }
    if (this.blinkDuration > 0) {
      this.blinkDuration -= dt;
      const p = Math.max(0, this.blinkDuration / 0.15);
      this.blinkAmount = Math.sin(p * Math.PI);
    } else {
      this.blinkAmount = 0;
    }

    // 6. Beak open on caw ("嘎！")
    if (this.cawTimer > 0) {
      this.cawTimer -= dt;
      const wave = Math.sin(this.cawTimer * 18) * 0.5 + 0.5;
      this.cawOpenAmount += (0.50 + wave * 0.22 - this.cawOpenAmount) * (1 - Math.exp(-24 * dt));
    } else {
      this.cawOpenAmount += (0 - this.cawOpenAmount) * (1 - Math.exp(-16 * dt));
    }
    this.lowerBeakPivot.rotation.x = this.cawOpenAmount;

    // 7. Update facial expression canvas
    let activeFaceMood: FaceMood3D = this.faceMood;
    if (this.faceMood !== 'privacy') {
      if (petFactor > 0.25) activeFaceMood = 'happy';
      else if (this.cawTimer > 0) activeFaceMood = 'caw';
    }
    this.pupilRoundness +=
      (this.pupilRoundnessTarget - this.pupilRoundness) * (1 - Math.exp(-14 * dt));
    this.faceCanvas.redraw(
      activeFaceMood,
      this.gazeCurX,
      this.gazeCurY,
      this.blinkAmount,
      this.eyeStyle,
      this.pupilRoundness
    );
  }
}
