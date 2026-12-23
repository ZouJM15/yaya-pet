import * as THREE from 'three';
import { festivePiece } from './festive';
import type { Outfit } from '../wardrobe';
import { WingMesh3D, type WingPoseMode } from './WingMesh3D';
import {
  CROW_COLLAR_WHITE,
  CROW_GREY_HEX,
  CROW_PLUSH_FINISH,
  CROW_SHEEN_HEX,
  CROW_WHITE_PLUME,
} from './crowPalette';
import type {
  BeakStyle,
  BehaviorState3D,
  CharacterAppearance,
  EdgeDockSide,
  EyeStyle3D,
  HeadTuftStyle,
  TailStyle,
} from '../types';
import {
  createAngryBadgeSprite,
  createDizzyHaloGroup,
  createGrabHandsGroup,
  createSingMicRig,
  createSleepZzzGroup,
} from './MephistoProps3D';

import { resolveFaceMood, type FaceMood3D } from './faceMood';

export type { FaceMood3D };

// Rich charcoal-graphite velvet body (deep & matte without turning into a pitch-black blob).
// The hex + finish come from crowPalette so anything that must match this bird shares one source.
// Beak / claws: slightly lighter, smoother graphite horn so sharp ridges read cleanly on the dark face
const CROW_DARK_HEX = 0x373a46;
const COLLAR_WHITE_HEX = 0xe6e4de;

/**
 * How much colour-matched emissive to fade in on the body while edge-peeking, expressed as the
 * edgeBlend multiplier. Stands in for KuroCat's shader brightness floor (`mix(0.84, 1.08, ...)`)
 * so the rolled body's unlit half never reads as a heavy shadow blob.
 *
 * Kept deliberately low: the baked chin/neck vertex AO above IS the visible shading, and a
 * strong additive lift would wash that contact shadow back out.
 */
const EDGE_SHADOW_LIFT = 0.14;

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return [200, 200, 200];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r * factor)}, ${clamp(g * factor)}, ${clamp(b * factor)})`;
}

function hexLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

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
  isUpper: boolean,
  rounded = true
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
    const linearS = i / lenSegs;
    const s = rounded
      ? 0.48 * linearS + 0.52 * ((1 - Math.cos(Math.PI * linearS)) * 0.5)
      : linearS;
    const taper = rounded
      ? Math.sqrt(Math.max(0, 1 - s * s)) * (1 - 0.28 * s * s)
      : Math.pow(1 - s, 0.78);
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
    r = 0.468 * Math.sqrt(Math.max(0, 1 - u * u)) * (1.0 - 0.09 * u * u);
  } else {
    const u = (mid - t) / mid;
    r = 0.468 * (0.86 + 0.14 * Math.sqrt(Math.max(0, 1 - u * u)));
  }
  return { r, y };
}

/**
 * Continuous one-piece mochi-pear crow silhouette (base -> belly -> chest -> neck -> head -> crown).
 * Uses exact `headProfilePoint(t)` above the cheek line (y >= 1.0611) so the flush face decal,
 * beak, and crown tuft align to the millimeter while eliminating any head/neck seam.
 */
function createUnifiedBodyGeometry(): THREE.BufferGeometry {
  const ctrl: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.03),
    new THREE.Vector2(0.36, 0.04),
    new THREE.Vector2(0.55, 0.11),
    new THREE.Vector2(0.635, 0.27),
    new THREE.Vector2(0.615, 0.44),
    new THREE.Vector2(0.545, 0.62),
    new THREE.Vector2(0.475, 0.78),
    new THREE.Vector2(0.456, 0.91),
    new THREE.Vector2(0.468, 1.06),
    new THREE.Vector2(0.445, 1.18),
    new THREE.Vector2(0.382, 1.29),
    new THREE.Vector2(0.285, 1.39),
    new THREE.Vector2(0.165, 1.465),
    new THREE.Vector2(0.0, 1.505),
  ];
  const pts = new THREE.SplineCurve(ctrl).getPoints(76);
  const geo = new THREE.LatheGeometry(pts, 72).scale(1.04, 1.0, 0.98);

  // Lathe profile is nearly a straight tube through the neck (r 0.456 -> 0.468, only ~2.6%
  // narrowing), so real light can never carve the soft "under-the-chin" contact shadow that
  // KuroCat gets for free from its mochi-pear silhouette. Bake it in as vertex AO instead —
  // the same 78-84% value floor KuroCat's fur shader produces (shadeMul = mix(0.84, 1.08, ...)).
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i);
    // Primary chin/neck crease band, sits just above the ruff collar so it reads as the head
    // resting on the body rather than a hard painted stripe.
    const chin = Math.exp(-Math.pow((y - 0.965) / 0.085, 2));
    // Faint secondary term where the plush meets the desk.
    const base = Math.exp(-Math.pow((y - 0.16) / 0.13, 2));
    const shade = (1 - 0.21 * chin) * (1 - 0.10 * base);
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    // Shadowed plush picks up a hair of cool/desaturated tint instead of pure grey.
    colors[i * 3 + 2] = Math.min(1, shade * 1.015);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

  return geo;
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

      const valley = 0.96 + 0.04 * wave * radialFactor;
      const shade = Math.min(1.0, valley);
      colors.push(shade, shade, Math.min(1.0, shade * 1.005));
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
    eyeStyle: EyeStyle3D = 'ruby',
    pupilRoundness = 1.0,
    lidDropAnim = -58,
    lidTiltAnim = 0,
    dizzyPhase = 0,
    sparklePhase = 0,
    starryAlpha = 0,
    scleraColor = '#e0364a',
    pupilColor = '#111015'
  ): void {
    const gx = Math.round(gazeX * 20) / 20;
    const gy = Math.round(gazeY * 20) / 20;
    const bl = Math.round(blink * 12) / 12;
    const roundness = Math.round(pupilRoundness * 50) / 50;
    const ld = Math.round(lidDropAnim * 2) / 2;
    const lt = Math.round(lidTiltAnim * 2) / 2;
    const dz = mood === 'dizzy' ? Math.round(dizzyPhase * 12) / 12 : 0;
    const sa = Math.round(starryAlpha * 25) / 25;
    const sp = sa > 0 ? Math.round(sparklePhase * 10) / 10 : 0;
    const key = `${mood}|${gx}|${gy}|${bl}|${eyeStyle}|${roundness}|${ld}|${lt}|${dz}|${sp}|${sa}|${scleraColor}|${pupilColor}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 512, 256);

    const scleraLum = hexLuminance(scleraColor);
    const LINE_COLOR = scleraLum > 0.7 ? pupilColor : scleraColor;

    const fillScleraOrIris = (topY: number, bottomY: number) => {
      const grad = ctx.createLinearGradient(0, topY, 0, bottomY);
      if (scleraColor.toLowerCase() === '#e0364a') {
        grad.addColorStop(0, '#b0213a');
        grad.addColorStop(0.55, '#e0364a');
        grad.addColorStop(1, '#f2575f');
      } else {
        grad.addColorStop(0, shadeHex(scleraColor, 0.85));
        grad.addColorStop(0.45, scleraColor);
        grad.addColorStop(1, shadeHex(scleraColor, 1.08));
      }
      return grad;
    };

    const drawSparkleStar = (sx: number, sy: number, r: number) => {
      const w = r * 0.23;
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.quadraticCurveTo(sx + w, sy - w, sx + r * 0.92, sy);
      ctx.quadraticCurveTo(sx + w, sy + w, sx, sy + r);
      ctx.quadraticCurveTo(sx - w, sy + w, sx - r * 0.92, sy);
      ctx.quadraticCurveTo(sx - w, sy - w, sx, sy - r);
      ctx.closePath();
      ctx.fill();
    };

    const drawOneEye = (cx: number, cy: number, sideSign: -1 | 1) => {
      ctx.save();
      ctx.translate(cx, cy);

      if (mood === 'happy' || mood === 'sing') {
        ctx.strokeStyle = LINE_COLOR;
        ctx.lineWidth = 9.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 20, 40, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (mood === 'sleep') {
        ctx.strokeStyle = LINE_COLOR;
        ctx.lineWidth = 9.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, -16, 40, Math.PI * 0.16, Math.PI * 0.84);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (mood === 'privacy' || bl > 0.72) {
        ctx.strokeStyle = LINE_COLOR;
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-44, 4);
        ctx.lineTo(44, 4);
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Dizzy spiral eye (@_@)
      if (mood === 'dizzy') {
        ctx.fillStyle = fillScleraOrIris(-48, 48);
        ctx.beginPath();
        ctx.ellipse(0, 0, 58, 48, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.clip();
        ctx.rotate(dizzyPhase * sideSign);
        ctx.strokeStyle = pupilColor;
        ctx.lineWidth = 6.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        const maxTheta = Math.PI * 5.2;
        for (let i = 0; i <= 90; i++) {
          const th = (i / 90) * maxTheta;
          const r = 2.5 + th * 2.45;
          const sx = Math.cos(th) * r;
          const sy = Math.sin(th) * r;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
        ctx.restore();
        ctx.restore();
        return;
      }

      // Unified Ruby + Big Round Dark Pupil Eye Rig:
      // Idle (full round), Work (focused half-lid), Angry (fierce slanted cut), Grabbed (startled)
      // all share the EXACT same ruby iris and r=31 dark pupil — driven purely by upper-lid geometry!
      const rx = mood === 'grabbed' ? 60 : 58;
      const ry = mood === 'caw' ? 53 : mood === 'grabbed' ? 50 : 48;

      const effectiveDrop =
        mood === 'caw' || mood === 'grabbed' || sa > 0.02
          ? -ry - 12
          : lidDropAnim + bl * 64;
      const effectiveTilt =
        mood === 'caw' || mood === 'grabbed' || sa > 0.02
          ? 0
          : sideSign * lidTiltAnim;

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.clip();

      if (effectiveDrop > -ry + 1) {
        ctx.beginPath();
        ctx.moveTo(-rx - 12, effectiveDrop - effectiveTilt);
        ctx.lineTo(rx + 12, effectiveDrop + effectiveTilt);
        ctx.lineTo(rx + 12, ry + 16);
        ctx.lineTo(-rx - 12, ry + 16);
        ctx.closePath();
        ctx.clip();
      }

      ctx.fillStyle = fillScleraOrIris(-ry, ry);
      ctx.fillRect(-rx - 12, -ry - 12, rx * 2 + 24, ry * 2 + 24);

      const basePupilR = mood === 'grabbed' ? 23 : mood === 'caw' ? 25 : sa > 0.02 ? 34 : 33;
      const supportsRoundness = eyeStyle !== 'original';
      const pupilW = supportsRoundness
        ? THREE.MathUtils.lerp(8, basePupilR, roundness)
        : basePupilR;
      const pupilH = supportsRoundness
        ? THREE.MathUtils.lerp(36, basePupilR, roundness)
        : basePupilR;

      // Gently nudge pupil center slightly when upper lid is lowered so the r=31 pupil sits balanced
      const lidOffsetY = effectiveDrop > -30 ? Math.min(5, (effectiveDrop + 30) * 0.22) : 0;
      const convergeX = effectiveDrop > -30 ? -sideSign * 4 : 0;
      const px = convergeX + gx * 13;
      const py = lidOffsetY + gy * 9;
      const pupilGrad = ctx.createLinearGradient(px, py - pupilH, px, py + pupilH);
      pupilGrad.addColorStop(0, shadeHex(pupilColor, 0.78));
      pupilGrad.addColorStop(0.55, pupilColor);
      pupilGrad.addColorStop(1, shadeHex(pupilColor, 1.15));
      ctx.fillStyle = pupilGrad;
      ctx.beginPath();
      ctx.ellipse(px, py, pupilW, pupilH, 0, 0, Math.PI * 2);
      ctx.fill();

      // Single-click starry sparkle highlights (✦), fading over the caw feedback duration.
      if (sa > 0.015) {
        const sizeFade = 0.84 + 0.16 * sa;
        // Slower twinkle so the star highlights read clearly instead of flickering away.
        const tw1 = (1 + Math.sin(sparklePhase * 5.2) * 0.06) * sizeFade;
        const tw2 = (1 + Math.cos(sparklePhase * 5.2 + 1.2) * 0.08) * sizeFade;
        ctx.fillStyle = `rgba(255, 255, 255, ${sa.toFixed(3)})`;
        drawSparkleStar(px - 11, py - 10, 14.5 * tw1);
        drawSparkleStar(px + 13, py + 11, 8.6 * tw2);
        drawSparkleStar(px + 13, py - 12, 5.2 * tw1);
        ctx.beginPath();
        ctx.arc(px - 12, py + 12, 2.7 * sizeFade, 0, Math.PI * 2);
        ctx.fill();
      }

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

// 1.505 high / 1.27 wide model -> KuroCat's roughly 1.78 high / 1.44 wide desk pet.
// Character proportion only; the overall size slider scales the whole viewport.
export const MEPHISTO_SCALE = 1.40;
// Sits a little further back than the keyboard so there is a readable sliver of desk between the
// belly and the top row — at -0.74 the belly silhouette touched the keyboard and, once the bird
// leaned in to peck, it looked like the body was resting on the keys.
export const MEPHISTO_REST_Z = -0.98;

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
  private readonly singTipAnchorLeft = new THREE.Object3D();
  private readonly singTipAnchorRight = new THREE.Object3D();
  private readonly grabTipAnchorLeft = new THREE.Object3D();
  private readonly grabTipAnchorRight = new THREE.Object3D();
  private readonly privacyEyeAnchorLeft = new THREE.Object3D();
  private readonly privacyEyeAnchorRight = new THREE.Object3D();

  private readonly faceCanvas = new StickerFaceCanvas();
  private readonly lowerBeakPivot = new THREE.Group();
  private readonly beakGroup = new THREE.Group();
  private readonly tailGroup = new THREE.Group();
  public readonly tuftGroup = new THREE.Group();
  private readonly torsoMesh: THREE.Mesh;
  private readonly restBodyPos: Float32Array;
  private readonly headBendWeights: Float32Array;
  private readonly collarMesh: THREE.Mesh;
  private readonly bodyMat: THREE.MeshPhysicalMaterial;
  private readonly wingMat: THREE.MeshPhysicalMaterial;
  private readonly beakMat: THREE.MeshPhysicalMaterial;
  private readonly collarMat: THREE.MeshPhysicalMaterial;
  private readonly tuftMat: THREE.MeshPhysicalMaterial;
  private readonly tailMat: THREE.MeshPhysicalMaterial;
  private upperBeakMesh: THREE.Mesh | null = null;
  private lowerBeakMesh: THREE.Mesh | null = null;
  private edgeFistMat: THREE.MeshStandardMaterial | null = null;

  private appearance: CharacterAppearance = {
    preset: 'chick',
    featherColor: '#f7d560',
    wingColor: '#f7d560',
    beakColor: '#e58b2c',
    beakStyle: 'rounded',
    scleraColor: '#f5f6fa',
    pupilColor: '#1a1b22',
    tuftStyle: 'split',
    tuftColor: '#f7d560',
    tailStyle: 'split2',
    tailColor: '#f7d560',
  };

  // State props
  private readonly angryBadge: THREE.Sprite;
  private readonly singMicRig: { group: THREE.Group; notes: THREE.Sprite[]; accentMat: THREE.MeshStandardMaterial };
  private readonly grabHandsGroup: THREE.Group;
  private readonly grabHandMats: THREE.MeshStandardMaterial[] = [];
  private readonly edgeFistsGroup: THREE.Group;
  private readonly dizzyHaloGroup: THREE.Group;
  private readonly sleepZzzRig: { group: THREE.Group; sprites: THREE.Sprite[] };

  // Expressive animation states
  private behaviorState: BehaviorState3D = 'idle';
  private readonly poseBlend = { sing: 0, sleep: 0, waking: 0, angry: 0, grabbed: 0, dizzy: 0 };
  private wakeBlinkElapsed = 0;
  private gazeTargetX = 0;
  private gazeTargetY = 0;
  private gazeCurX = 0;
  private gazeCurY = 0;

  private faceMood: FaceMood3D = 'idle';
  private eyeStyle: EyeStyle3D = 'ruby';
  private pupilRoundness = 1.0;
  private pupilRoundnessTarget = 1.0;
  private lidDropCur = -58;
  private lidTiltCur = 0;
  private dizzyPhase = 0;
  private grabLiftCur = 0;
  private grabOffset = new THREE.Vector3();
  private grabOffsetTarget = new THREE.Vector3();
  private grabTilt = 0;
  private grabTiltTarget = 0;
  private heldDizzy = false;
  private sleepSquashCur = 0;
  private sleepPoseVelocity = 0;
  private breathPhase = 0;
  private blinkAmount = 0;
  private blinkTimer = 2.6;
  private blinkDuration = 0;
  private cawOpenAmount = 0;
  private cawTimer = 0;
  private starryTimer = 0;
  private starryDuration = 2.5;
  // Continuous starry charge (0..1) that builds up while petting and decays
  // gently afterwards, so starry eyes are earned by interaction instead of
  // only appearing on a single click.
  private starryCharge = 0;
  private happyBoost = 0;

  // Idle asymmetry direction (-1 when mouse is on viewer-left, +1 when on viewer-right)
  private idleMouseSign: -1 | 1 = -1;
  private idleAsymBlend = 1.0;
  private edgeDock: EdgeDockSide = 'none';
  // Edge-peek is driven by a critically-ish damped spring (KuroCat's `sPeek`, 4.4Hz / 0.72) instead of a
  // plain exponential ease. The spring gives the perch a real "settle" — it accelerates into the edge,
  // overshoots a hair, then breathes back — which reads as weight rather than a linear slide.
  private edgeBlend = 0;
  private edgeBlendVel = 0;
  private edgeTargetWeight = 0;
  /** How far the body rolls onto its side when perched. 1 = the desktop wrap-around;
   *  the browser stage lowers it so the bird stays readable inside a fixed frame. */
  private edgeLeanScale = 1;
  private edgeSignCur: -1 | 1 = -1;
  private edgeNodPos = 0;
  private edgeNodVel = 0;
  private edgeHoverTarget = 0;
  private edgeHoverCur = 0;
  private edgePullTarget = 0;
  private edgePullCur = 0;
  private headShakePos = 0;
  private headShakeVel = 0;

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
  private lastHeadBendKey = '';
  private idleTime = 0;
  private nextIdleVignetteIn = 3.2;
  private dozeTriggeredThisIdle = false;
  private idleVignette: {
    kind: 'look' | 'slowBlink' | 'tilt' | 'ruffle' | 'doze';
    elapsed: number;
    dur: number;
    side: -1 | 1;
  } | null = null;

  constructor() {
    this.root.name = 'MephistoRoot';
    this.root.scale.setScalar(MEPHISTO_SCALE);
    this.root.position.set(0, 0, MEPHISTO_REST_Z);
    this.root.add(this.rigGroup);
    this.rigGroup.add(this.torsoGroup);

    // Velvet / flocked-vinyl body: matte finish with clear rim sheen so dark volume reads cleanly
    const crowBodyMat = new THREE.MeshPhysicalMaterial({
      color: CROW_GREY_HEX,
      ...CROW_PLUSH_FINISH,
      sheenColor: new THREE.Color(CROW_SHEEN_HEX),
      // Body geometry carries a baked chin/neck contact-AO vertex colour.
      vertexColors: true,
      // Colour-matched emissive, ramped up only while edge-peeking (see applyEdgeShadowLift).
      emissive: new THREE.Color(CROW_GREY_HEX),
      emissiveIntensity: 0,
    });
    this.bodyMat = crowBodyMat;
    this.wingMat = crowBodyMat.clone();
    this.tuftMat = crowBodyMat.clone();
    this.tailMat = crowBodyMat.clone();
    // Only the unified body geo has a colour attribute — these parts would render black.
    this.tuftMat.vertexColors = false;
    this.tailMat.vertexColors = false;

    // Beak & claws: smoother satin horn so sharp ridges separate from the velvet face
    const beakClawMat = new THREE.MeshPhysicalMaterial({
      color: CROW_DARK_HEX,
      roughness: 0.36,
      metalness: 0.0,
      clearcoat: 0.45,
      clearcoatRoughness: 0.4,
    });
    this.beakMat = beakClawMat;

    const ruffCollarMat = new THREE.MeshPhysicalMaterial({
      color: COLLAR_WHITE_HEX,
      roughness: 0.72,
      metalness: 0.0,
      vertexColors: true,
      sheen: 0.6,
      sheenColor: new THREE.Color(0xffffff),
      sheenRoughness: 0.6,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0,
    });
    this.collarMat = ruffCollarMat;

    // 1. Unified continuous one-piece body + neck + head (zero seam!)
    const bodyGeo = createUnifiedBodyGeometry();
    const posAttr = bodyGeo.getAttribute('position') as THREE.BufferAttribute;
    this.restBodyPos = new Float32Array(posAttr.array as Float32Array);
    this.headBendWeights = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      const vy = this.restBodyPos[i * 3 + 1];
      this.headBendWeights[i] = THREE.MathUtils.smoothstep(vy, 0.64, 1.06);
    }

    const torsoMesh = new THREE.Mesh(bodyGeo, crowBodyMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = false;
    torsoMesh.name = 'MephistoTorso';
    this.torsoGroup.add(torsoMesh);
    this.torsoMesh = torsoMesh;
    this.bodyHitMesh = torsoMesh;
    this.headHitMesh = torsoMesh;

    // 2. Sharp little crow claws peeking beneath the lower front pear base
    this.buildFeet(beakClawMat);

    // 3. Crisp fan/split tail
    this.buildTail(this.tailMat);

    // 4. Compact, plump rounded ruff collar (exclusive to Mephisto presets)
    const collarMesh = new THREE.Mesh(createPerkyRuffCollarGeometry(), ruffCollarMat);
    collarMesh.position.set(0, 0.85, 0.005);
    collarMesh.rotation.x = 0.08;
    collarMesh.castShadow = true;
    collarMesh.receiveShadow = false;
    collarMesh.name = 'MephistoRuffCollar';
    this.torsoGroup.add(collarMesh);
    this.collarMesh = collarMesh;

    // 5. Virtual head attachment group aligned to the unified body's head pivot
    this.headGroup.position.set(0, 0.84, 0.005);
    this.torsoGroup.add(this.headGroup);

    // 6. Crown feather tuft
    this.buildHeadTuft(this.tuftMat);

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

    // 8. Shoulder & wing pose anchors
    this.shoulderAnchorLeft.position.set(-0.39, 0.72, 0.05);
    this.shoulderAnchorRight.position.set(0.39, 0.72, 0.05);
    // Tucked wing hugs the pear body sleekly down toward the hip
    this.restTipAnchorLeft.position.set(-0.55, 0.18, 0.04);
    this.restTipAnchorRight.position.set(0.55, 0.18, 0.04);
    // Singing wings stay folded against the body and sway gently with the tune.
    this.singTipAnchorLeft.position.set(-0.58, 0.32, 0.11);
    this.singTipAnchorRight.position.set(0.56, 0.27, 0.09);
    // Keep the wings tucked along the squeezed ribs so the hands wrap around BOTH wings and body!
    this.grabTipAnchorLeft.position.set(-0.48, 0.18, 0.07);
    this.grabTipAnchorRight.position.set(0.48, 0.18, 0.07);
    // Privacy mode targets (`没眼看`)
    this.privacyEyeAnchorLeft.position.set(-0.16, 0.35, 0.50);
    this.privacyEyeAnchorRight.position.set(0.16, 0.35, 0.50);

    this.torsoGroup.add(this.shoulderAnchorLeft);
    this.torsoGroup.add(this.shoulderAnchorRight);
    this.torsoGroup.add(this.restTipAnchorLeft);
    this.torsoGroup.add(this.restTipAnchorRight);
    this.torsoGroup.add(this.singTipAnchorLeft);
    this.torsoGroup.add(this.singTipAnchorRight);
    this.torsoGroup.add(this.grabTipAnchorLeft);
    this.torsoGroup.add(this.grabTipAnchorRight);
    this.headGroup.add(this.privacyEyeAnchorLeft);
    this.headGroup.add(this.privacyEyeAnchorRight);

    // Phase 2 & Behavior State 3D Props
    this.angryBadge = createAngryBadgeSprite();
    this.headGroup.add(this.angryBadge);

    this.singMicRig = createSingMicRig();
    this.root.add(this.singMicRig.group);

    this.grabHandsGroup = createGrabHandsGroup();
    this.torsoGroup.add(this.grabHandsGroup);
    // The cupping hands are shared materials per side, so collect them once and fade them in
    // instead of scaling the group from zero — a scale-from-origin made them look like they were
    // growing out of the bird's belly.
    this.grabHandsGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!mat || this.grabHandMats.includes(mat)) return;
      mat.transparent = true;
      mat.opacity = 0;
      this.grabHandMats.push(mat);
    });

    this.edgeFistsGroup = this.buildEdgeFists();
    this.torsoGroup.add(this.edgeFistsGroup);

    this.dizzyHaloGroup = createDizzyHaloGroup();
    this.headGroup.add(this.dizzyHaloGroup);

    this.sleepZzzRig = createSleepZzzGroup();
    this.headGroup.add(this.sleepZzzRig.group);

    this.anchors.hat.position.set(0, 0.69, 0);
    this.anchors.chestProp.position.set(0, 0.54, 0.62);
    this.anchors.aura.position.set(0, 0.48, 0);
    this.headGroup.add(this.anchors.hat);
    this.torsoGroup.add(this.anchors.chestProp);
    this.torsoGroup.add(this.anchors.aura);

    // 9. Sleek pointed wings
    this.leftWing = new WingMesh3D('left', this.wingMat, MEPHISTO_SCALE);
    this.rightWing = new WingMesh3D('right', this.wingMat, MEPHISTO_SCALE);
    this.setAppearance(this.appearance);
  }

  private buildHeadTuft(_mat: THREE.Material): void {
    this.tuftGroup.position.set(0.035, 0.645, -0.025);
    this.tuftGroup.name = 'MephistoHeadTuft';
    this.headGroup.add(this.tuftGroup);
    this.rebuildHeadTuft(this.appearance.tuftStyle);
  }

  private rebuildHeadTuft(style: HeadTuftStyle): void {
    this.tuftGroup.clear();
    if (style === 'none') return;
    const mat = this.tuftMat;
    if (style === 'trio') {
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
    } else if (style === 'split') {
      // Symmetrical split two-part crown tuft ("两半")
      for (const side of [-1, 1] as const) {
        const blade = new THREE.Mesh(
          createSharpFeatherBladeGeometry(0.205, 0.044, 0.024, 0.068, side * 0.052),
          mat
        );
        blade.position.set(side * 0.024 - 0.035, -0.006, 0);
        blade.rotation.set(-0.08, side * -0.12, -side * 0.34);
        blade.castShadow = true;
        this.tuftGroup.add(blade);
      }
    } else if (style === 'single') {
      const single = new THREE.Mesh(
        createSharpFeatherBladeGeometry(0.23, 0.046, 0.025, 0.085, 0.03),
        mat
      );
      single.position.set(-0.035, 0, 0);
      single.rotation.set(-0.06, 0, -0.06);
      single.castShadow = true;
      this.tuftGroup.add(single);
    }
  }

  /**
   * A pair of plump, rounded little fists that peek over the screen edge while edge-docked.
   * Mirrors KuroCat's "paws gripping the edge" — body-colored so they read as tiny chubby hands.
   */
  private buildEdgeFists(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'MephistoEdgeFists';
    group.visible = false;

    const fistMat = new THREE.MeshStandardMaterial({
      color: CROW_WHITE_PLUME,
      roughness: 0.82,
      metalness: 0.0,
      emissive: new THREE.Color(CROW_WHITE_PLUME),
      emissiveIntensity: 0,
    });
    // Keep the fists tinted to the current body colour when the preset changes.
    this.edgeFistMat = fistMat;

    const fistGeo = new THREE.SphereGeometry(0.16, 20, 16);
    fistGeo.scale(1.0, 1.15, 0.82);

    for (const side of [-1, 1]) {
      const fist = new THREE.Mesh(fistGeo, fistMat);
      // Resting spot near the top of the rolled body where a gripping hand would reach the edge.
      fist.position.set(side * 0.34, 0.46, 0.30);
      fist.castShadow = true;
      fist.receiveShadow = true;
      group.add(fist);
    }
    return group;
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

  private buildTail(_mat: THREE.Material): void {
    this.tailGroup.position.set(0.32, 0.23, -0.34);
    this.tailGroup.name = 'MephistoTail';
    this.torsoGroup.add(this.tailGroup);
    this.rebuildTail(this.appearance.tailStyle);
  }

  private rebuildTail(style: TailStyle): void {
    this.tailGroup.clear();
    if (style === 'none') return;
    const mat = this.tailMat;
    const makeTailFeather = (len: number, halfW: number, upFlick: number): THREE.BufferGeometry => {
      const geo = createSharpFeatherBladeGeometry(len, halfW, 0.028, upFlick, 0);
      geo.rotateX(Math.PI * 0.5);
      geo.rotateY(Math.PI);
      return geo;
    };

    if (style === 'fan3') {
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
    } else if (style === 'split2') {
      // Symmetrical split two-part tail ("两半")
      for (const side of [-1, 1] as const) {
        const feather = new THREE.Mesh(makeTailFeather(0.48, 0.060, 0.085), mat);
        feather.position.set(side * 0.036, 0.005, 0.015);
        feather.rotation.set(0, -side * 0.30, -side * 0.07);
        feather.castShadow = true;
        feather.receiveShadow = true;
        this.tailGroup.add(feather);
      }
    } else if (style === 'plume') {
      const plume = new THREE.Mesh(makeTailFeather(0.38, 0.076, 0.11), mat);
      plume.position.set(0, 0.02, 0.01);
      plume.castShadow = true;
      plume.receiveShadow = true;
      this.tailGroup.add(plume);
    }
  }

  private buildBeak(_mat: THREE.Material): void {
    this.beakGroup.position.set(0, 0.290, 0.448);
    this.headGroup.add(this.beakGroup);
    this.anchors.mouthProp.position.set(0, -0.052, 0.180);
    this.beakGroup.add(this.anchors.mouthProp);

    this.lowerBeakPivot.position.set(0, -0.015, 0.010);
    this.beakGroup.add(this.lowerBeakPivot);

    const tongueGeo = new THREE.SphereGeometry(0.046, 20, 14);
    tongueGeo.scale(0.88, 0.38, 1.12);
    const tongueMat = new THREE.MeshStandardMaterial({
      color: 0xc25c6b,
      roughness: 0.7,
    });
    const tongue = new THREE.Mesh(tongueGeo, tongueMat);
    tongue.position.set(0, 0.005, 0.040);
    this.lowerBeakPivot.add(tongue);

    this.rebuildBeak(this.appearance.beakStyle);
  }

  private rebuildBeak(style: BeakStyle): void {
    if (this.upperBeakMesh) {
      this.beakGroup.remove(this.upperBeakMesh);
      this.upperBeakMesh.geometry.dispose();
    }
    if (this.lowerBeakMesh) {
      this.lowerBeakPivot.remove(this.lowerBeakMesh);
      this.lowerBeakMesh.geometry.dispose();
    }
    const specs: Record<BeakStyle, { upper: [number, number, number, number, boolean]; lower: [number, number, number, number, boolean] }> = {
      rounded: { upper: [0.099, 0.082, 0.184, 0.032, true], lower: [0.076, 0.046, 0.144, 0.008, true] },
      sharp: { upper: [0.088, 0.072, 0.195, 0.036, false], lower: [0.068, 0.040, 0.150, 0.008, false] },
      chubby: { upper: [0.108, 0.088, 0.146, 0.018, true], lower: [0.084, 0.052, 0.118, 0.005, true] },
    };
    const s = specs[style];
    const upperGeo = createSharpBeakGeometry(s.upper[0], s.upper[1], s.upper[2], s.upper[3], true, s.upper[4]);
    this.upperBeakMesh = new THREE.Mesh(upperGeo, this.beakMat);
    this.upperBeakMesh.position.set(0, 0.011, 0.018);
    this.upperBeakMesh.castShadow = true;
    this.beakGroup.add(this.upperBeakMesh);

    const lowerGeo = createSharpBeakGeometry(s.lower[0], s.lower[1], s.lower[2], s.lower[3], false, s.lower[4]);
    this.lowerBeakMesh = new THREE.Mesh(lowerGeo, this.beakMat);
    this.lowerBeakMesh.position.set(0, -0.006, 0.012);
    this.lowerBeakPivot.add(this.lowerBeakMesh);
  }

  public setFaceMood(mood: FaceMood3D): void {
    this.faceMood = mood;
    if (mood === 'privacy') {
      this.edgeNodPos = 0;
      this.edgeNodVel = 0;
    }
  }

  public setBehaviorState(state: BehaviorState3D, instant = false): void {
    this.behaviorState = state;
    if (state === 'angry' || state === 'sleep' || state === 'dizzy') this.starryTimer = 0;
    if (state === 'waking') {
      this.wakeBlinkElapsed = 0;
      this.lidDropCur = 36;
      this.lidTiltCur = 0;
      this.blinkDuration = 0;
    }
    if (instant) {
      for (const key of Object.keys(this.poseBlend) as Array<keyof typeof this.poseBlend>) {
        this.poseBlend[key] = state === key ? 1 : 0;
      }
      this.elapsed = 0.35;
      this.blinkAmount = 0;
      this.blinkDuration = 0;
      this.cawTimer = 0;
      this.starryTimer = state === 'starry' ? 1.0 : 0;
      this.cawOpenAmount = state === 'sing' ? 0.58 : state === 'grabbed' ? 0.30 : 0;
      this.happyBoost = state === 'happy' ? 0.85 : 0;
      this.petWigglePhase = state === 'happy' ? 1.1 : 0;
      this.grabLiftCur = state === 'grabbed' ? 1 : 0;
      this.sleepSquashCur = state === 'sleep' ? 1 : 0;
      this.sleepPoseVelocity = 0;
      this.dizzyPhase = 0.8;
      const targets = this.getEyelidTargets(state);
      this.lidDropCur = targets.drop;
      this.lidTiltCur = targets.tilt;
    }
  }

  public getBehaviorState(): BehaviorState3D {
    return this.behaviorState;
  }

  public setGrabOffset(x: number, y: number, velX: number, dizzy: boolean): void {
    const cx = THREE.MathUtils.clamp(x, -0.28, 0.28);
    const cy = THREE.MathUtils.clamp(y, -0.04, 0.14);
    this.grabOffsetTarget.set(cx, cy, 0);
    // Inverted inertia lag: dragging right swings the suspended body's bottom to the left, matching mouse motion.
    this.grabTiltTarget = THREE.MathUtils.clamp(-velX * 0.95, -0.24, 0.24);
    this.headShakeVel = THREE.MathUtils.clamp(this.headShakeVel - velX * 6, -7, 7);
    this.heldDizzy = dizzy;
  }

  private applyHeadBendToUnifiedBody(
    pitch: number,
    yaw: number,
    roll: number,
    offY: number,
    offZ: number
  ): void {
    const key = `${Math.round(pitch * 1000)},${Math.round(yaw * 1000)},${Math.round(roll * 1000)},${Math.round(offY * 1000)},${Math.round(offZ * 1000)}`;
    if (key === this.lastHeadBendKey) return;
    this.lastHeadBendKey = key;

    this.bendSurface(this.torsoMesh.geometry, this.restBodyPos, this.headBendWeights, pitch, yaw, roll, offY, offZ);
    const neck = this.accessories.neck;
    if (!neck) return;
    for (const band of neck.bands) {
      this.bendSurface(band.geometry, band.rest, band.weights, pitch, yaw, roll, offY, offZ);
    }
    // Follow the front attachment as a rigid piece, using the same pivot and
    // rotation order as the weighted ring vertices. Keep clearance at the chest.
    const w = THREE.MathUtils.smoothstep(.85, .64, 1.06);
    const detail = neck.ornament;
    detail.rotation.set(pitch*w, yaw*w, roll*w, 'ZYX');
    detail.position.set(0, .01, 0).applyQuaternion(detail.quaternion);
    detail.position.y += offY*w - .01;
    detail.position.z += offZ*w + .012;
  }

  private bendSurface(
    geo: THREE.BufferGeometry, rest: Float32Array, weights: Float32Array,
    pitch: number, yaw: number, roll: number, offY: number, offZ: number
  ): void {
    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const count = posAttr.count;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const w = weights[i];
      const rx = rest[i3];
      const ry = rest[i3 + 1];
      const rz = rest[i3 + 2];
      if (w <= 0.0001) {
        arr[i3] = rx;
        arr[i3 + 1] = ry;
        arr[i3 + 2] = rz;
        continue;
      }

      let x = rx;
      let y = ry - 0.84;
      let z = rz - 0.005;

      // Apply weighted XYZ Euler rotation matching THREE.Euler('XYZ')
      const ax = pitch * w;
      if (ax !== 0) {
        const cx = Math.cos(ax);
        const sx = Math.sin(ax);
        const ny = y * cx - z * sx;
        const nz = y * sx + z * cx;
        y = ny;
        z = nz;
      }
      const ay = yaw * w;
      if (ay !== 0) {
        const cy = Math.cos(ay);
        const sy = Math.sin(ay);
        const nx = x * cy + z * sy;
        const nz = -x * sy + z * cy;
        x = nx;
        z = nz;
      }
      const az = roll * w;
      if (az !== 0) {
        const cz = Math.cos(az);
        const sz = Math.sin(az);
        const nx = x * cz - y * sz;
        const ny = x * sz + y * cz;
        x = nx;
        y = ny;
      }

      arr[i3] = x;
      arr[i3 + 1] = y + 0.84 + offY * w;
      arr[i3 + 2] = z + 0.005 + offZ * w;
    }
    posAttr.needsUpdate = true;
    geo.computeVertexNormals();
  }

  private getEyelidTargets(state: BehaviorState3D): { drop: number; tilt: number } {
    switch (state) {
      case 'waking':
        return { drop: -18, tilt: -1.5 };
      case 'work':
        // Composed half-lidded supervisor focus (-3.5px subtle slant)
        return { drop: -15, tilt: -3.5 };
      case 'angry':
        // Fierce deep inward slant with the exact same r=31 large dark pupil!
        return { drop: -9, tilt: -14.5 };
      case 'idle':
      default:
        // Full open round ruby eye + r=31 round dark pupil
        return { drop: -58, tilt: 0 };
    }
  }

  public getSingWingTipWorld(side: 'left' | 'right', out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const anchor = side === 'left' ? this.singTipAnchorLeft : this.singTipAnchorRight;
    anchor.getWorldPosition(out);
    out.y += Math.sin(this.elapsed * 4.5 + (side === 'left' ? 0 : Math.PI)) * 0.025;
    return out;
  }

  public getGrabWingTipWorld(side: 'left' | 'right', out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const anchor = side === 'left' ? this.grabTipAnchorLeft : this.grabTipAnchorRight;
    return anchor.getWorldPosition(out);
  }

  public triggerStarryEyes(durationSec = 2.8): void {
    this.starryDuration = durationSec;
    this.starryTimer = durationSec;
    this.starryCharge = 1;
    this.triggerBounce(1.35);
  }

  public setEyeStyle(style: EyeStyle3D): void {
    this.eyeStyle = style;
  }

  public setPupilRoundness(value: number): void {
    if (Number.isFinite(value)) this.pupilRoundnessTarget = THREE.MathUtils.clamp(value, 0, 1);
  }

  public setMicAccentColor(hex: string): void {
    this.singMicRig.accentMat.color.set(hex);
  }

  public getAppearance(): CharacterAppearance {
    return { ...this.appearance };
  }

  /**
   * KuroCat's fur shader has a hard brightness floor: `shadeMul = mix(0.84, 1.08, ...)`, so the
   * shadow side of its body never drops below ~84% of the lit side and reads as soft plush, never
   * as a heavy dark blob. A PBR `MeshPhysicalMaterial` has no such floor — once the body rolls onto
   * its side to peek, the ground-facing half receives almost no direct light and collapses toward
   * near-ambient, which is exactly the "heavy shadow under the body" look.
   *
   * Equivalently here: fade in a colour-matched emissive while peeking. Because the emissive tint
   * is the material's own colour, a white preset only loses its muddy grey shadow face while a dark
   * preset stays dark (it just stops being pitch black). No fake floor-shadow mesh is involved.
   */
  private applyEdgeShadowLift(): void {
    const lift = this.edgeBlend * EDGE_SHADOW_LIFT;
    this.bodyMat.emissiveIntensity = lift;
    this.wingMat.emissiveIntensity = lift;
    this.tuftMat.emissiveIntensity = lift;
    this.tailMat.emissiveIntensity = lift;
    // Ruff collar is vertex-coloured (white lace + tinted ribbon), so a neutral low lift is used.
    this.collarMat.emissiveIntensity = lift * 0.55;
    // The little gripping fists peek out over the edge too, so they get the same treatment.
    if (this.edgeFistMat) this.edgeFistMat.emissiveIntensity = lift;
  }

  private accessories: Partial<Record<keyof Outfit, ReturnType<typeof festivePiece>>> = {};

  public setOutfit(outfit: Outfit): void {
    for (const slot of ['head', 'neck'] as const) {
      const old = this.accessories[slot];
      const id = slot === 'neck' && outfit.head === 'antlers' ? 'antlerTie' : outfit[slot];
      if (old?.id === id) continue;
      old?.dispose();
      delete this.accessories[slot];
      if (!id) continue;
      const piece = festivePiece(id);
      this.accessories[slot] = piece;
      if (slot === 'head') this.anchors.hat.add(piece.group);
      else {
        this.lastHeadBendKey = '';
        piece.group.position.set(0, .85, .005);
        this.torsoGroup.add(piece.group);
      }
    }
    this.tuftGroup.visible = !outfit.head && this.appearance.tuftStyle !== 'none';
    this.collarMesh.visible = !outfit.neck && outfit.head !== 'antlers' && this.appearance.preset.startsWith('mephisto-');
  }

  public setAppearance(next: CharacterAppearance): void {
    const prev = this.appearance;
    this.appearance = { ...next };

    this.bodyMat.color.set(next.featherColor);
    // Keep the peek-time shadow lift colour-matched to the body so it never tints the plush.
    this.bodyMat.emissive.set(next.featherColor);
    const sheenFor = (color: string) => color === '#20222a'
      ? new THREE.Color(CROW_SHEEN_HEX)
      : new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35);
    const sheen = sheenFor(next.featherColor);
    this.bodyMat.sheenColor.copy(sheen);
    this.tuftMat.color.set(next.tuftColor);
    this.tuftMat.emissive.set(next.tuftColor);
    this.tuftMat.sheenColor.copy(sheenFor(next.tuftColor));
    this.tailMat.color.set(next.tailColor);
    this.tailMat.emissive.set(next.tailColor);
    this.tailMat.sheenColor.copy(sheenFor(next.tailColor));
    const wingSheen = sheenFor(next.wingColor);
    this.wingMat.emissive.set(next.wingColor);
    this.leftWing.setColor(next.wingColor, wingSheen);
    this.rightWing.setColor(next.wingColor, wingSheen);

    if (prev.tuftStyle !== next.tuftStyle) this.rebuildHeadTuft(next.tuftStyle);
    this.tuftGroup.visible = !this.accessories.head && next.tuftStyle !== 'none';
    if (prev.tailStyle !== next.tailStyle) this.rebuildTail(next.tailStyle);
    if (prev.beakStyle !== next.beakStyle) this.rebuildBeak(next.beakStyle);

    // Collar belongs exclusively to Mephisto presets
    const isMephisto = next.preset.startsWith('mephisto-');
    this.collarMesh.visible = isMephisto && !this.accessories.neck && this.accessories.head?.id !== 'antlers';
    if (isMephisto) {
      this.collarMat.color.set(next.preset === 'mephisto-white' ? '#f7b7c8' : CROW_COLLAR_WHITE);
    }

    this.beakMat.color.set(next.beakColor);

    // Edge-docked fists follow the body colour so they read as the same plush material.
    if (this.edgeFistMat) {
      this.edgeFistMat.color.set(next.featherColor);
      this.edgeFistMat.emissive.set(next.featherColor);
    }
  }

  public setIdleMouseSide(side: 'left' | 'right', active = true): void {
    this.idleMouseSign = side === 'left' ? -1 : 1;
    this.idleAsymBlend = active ? 1.0 : 0.0;
  }

  /**
   * @param weight 0..1 peek amount. Drag preview uses 0.90 so that releasing the bird
   *               still has the last 10% to travel — that final settle is what sells the dock.
   */
  public setEdgeDock(dock: EdgeDockSide, weight = 1): void {
    const wasDocked = this.edgeDock !== 'none';
    this.edgeDock = dock;
    if (dock !== 'none') {
      this.edgeSignCur = dock === 'left' ? -1 : 1;
      this.edgeNodPos = 0;
      this.edgeNodVel = 0;
      this.edgeHoverTarget = 0;
      this.edgePullTarget = 0;
      this.edgeTargetWeight = THREE.MathUtils.clamp(weight, 0, 1);
      // First frame of a fresh dock: flick the spring so the body swings in with momentum.
      if (!wasDocked && this.edgeBlend < 0.02) this.edgeBlendVel = Math.max(this.edgeBlendVel, 1.4);
    } else {
      this.edgeHoverTarget = 0;
      this.edgePullTarget = 0;
      this.edgeTargetWeight = 0;
    }
  }

  public getEdgeDock(): EdgeDockSide {
    return this.edgeDock;
  }

  /** Live perch amount (0 = standing on the desk, 1 = fully wrapped around the screen edge). */
  public getEdgeBlend(): number {
    return this.edgeBlend;
  }

  public setEdgeHover(hovering: boolean): void {
    this.edgeHoverTarget = hovering ? 1 : 0;
  }

  /** Scale the perch lean without touching how far the desk/keyboard retreats. */
  public setEdgeLeanScale(scale: number): void {
    this.edgeLeanScale = THREE.MathUtils.clamp(scale, 0, 1);
  }

  public setEdgePull(progress: number): void {
    this.edgePullTarget = THREE.MathUtils.clamp(progress, 0, 1.25);
  }

  public triggerEdgeNod(): void {
    this.edgeNodVel = Math.max(this.edgeNodVel, 2.3);
  }

  public getEdgeWingTipWorld(side: 'left' | 'right', out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const sign = side === 'left' ? -1 : 1;
    const pullT = THREE.MathUtils.smoothstep(this.edgePullCur, 0.45, 1.0);
    out.set(
      sign * THREE.MathUtils.lerp(0.64, 0.48, pullT),
      THREE.MathUtils.lerp(0.28, 0.18, pullT),
      THREE.MathUtils.lerp(0.08, 0.07, pullT)
    );
    return this.torsoGroup.localToWorld(out);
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
    this.starryTimer = 0;
    this.triggerBounce(3.0);
  }

  public addPettingEnergy(amount: number): void {
    // Petting no longer clears the starry timer; instead it charges up the
    // continuous starry amount so longer/steadier petting makes starry eyes
    // glow in gradually (and they linger afterwards).
    this.happyBoost = Math.min(1.3, this.happyBoost + amount);
    this.starryCharge = Math.min(1, this.starryCharge + amount * 0.9);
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
    dt: number,
    privacyWeight = mode === 'privacy' ? 1 : 0
  ): void {
    const shoulder = this.getShoulderWorld(side);
    const wing = side === 'left' ? this.leftWing : this.rightWing;
    wing.updateGeometry(shoulder, tipWorld, mode, archLift, dt, privacyWeight);
  }

  public update(dt: number): void {
    this.elapsed += dt;
    if (this.behaviorState === 'waking') this.wakeBlinkElapsed += dt;

    for (const key of Object.keys(this.poseBlend) as Array<keyof typeof this.poseBlend>) {
      if (key === 'sleep') continue;
      const target = this.behaviorState === key || (key === 'dizzy' && this.heldDizzy) || (key === 'grabbed' && this.heldDizzy) ? 1 : 0;
      const rate = key === 'grabbed' ? 10 : 8;
      this.poseBlend[key] += (target - this.poseBlend[key]) * (1 - Math.exp(-rate * dt));
    }

    // A critically damped sleep pose starts and ends at rest, including when waking interrupts entry.
    const sleepTarget = this.behaviorState === 'sleep' ? 1 : 0;
    const sleepOmega = 3.8;
    const sleepDiff = this.poseBlend.sleep - sleepTarget;
    const sleepStep = (this.sleepPoseVelocity + sleepOmega * sleepDiff) * dt;
    const sleepDecay = Math.exp(-sleepOmega * dt);
    this.poseBlend.sleep = sleepTarget + (sleepDiff + sleepStep) * sleepDecay;
    this.sleepPoseVelocity = (this.sleepPoseVelocity - sleepOmega * sleepStep) * sleepDecay;
    this.sleepSquashCur = this.poseBlend.sleep;

    // 1. Chubby squash & stretch spring bounce
    if (this.behaviorState === 'sleep' || this.behaviorState === 'waking') {
      this.bounceVel *= Math.exp(-8 * dt);
    }
    const acc = -145 * this.bouncePos - 13 * this.bounceVel;
    this.bounceVel += acc * dt;
    this.bouncePos += this.bounceVel * dt;

    const breathSpeed = THREE.MathUtils.lerp(2.4, 1.0, this.poseBlend.sleep);
    const breathAmp = THREE.MathUtils.lerp(0.015, 0.006, this.poseBlend.sleep);
    this.breathPhase += breathSpeed * dt;
    const breath = Math.sin(this.breathPhase) * breathAmp;

    const grabTarget = this.behaviorState === 'grabbed' || this.heldDizzy ? 1 : 0;
    const stateLerp = 1 - Math.exp(-12 * dt);
    this.grabLiftCur += (grabTarget - this.grabLiftCur) * stateLerp;
    this.grabOffset.lerp(this.grabOffsetTarget, 1 - Math.exp(-10 * dt));
    this.grabTilt += (this.grabTiltTarget - this.grabTilt) * stateLerp;

    const scaleY =
      (1 + breath + this.bouncePos * THREE.MathUtils.lerp(0.14, 0.025, Math.max(this.poseBlend.sleep, this.poseBlend.waking))) *
      (1 - 0.11 * this.sleepSquashCur);
    const scaleXZ = 1 / Math.sqrt(Math.max(0.78, scaleY));

    // Gentle belly hug when grabbed without stretching or squishing the round head.
    const g = this.grabLiftCur;
    this.torsoMesh.scale.set(1, 1, 1);
    this.collarMesh.position.set(0, 0.85, 0.005);
    this.collarMesh.scale.set(1 - 0.05 * g, 1, 1 - 0.04 * g);
    // Edge-peek amount: spring-driven (see setEdgeDock) so the perch has momentum + a soft settle
    // instead of the old flat exponential ease that made the whole move feel weightless.
    // Docking is brisk (the bird commits to the edge), un-docking is softer and near-critical so the
    // body unfolds without the snap a 4.4Hz spring gives when its target is yanked to zero.
    {
      const unDocking = this.edgeTargetWeight < this.edgeBlend - 0.001;
      const w = 2 * Math.PI * (unDocking ? 3.0 : 3.8);
      const damping = unDocking ? 0.92 : 0.78;
      const steps = Math.max(1, Math.ceil(dt * 240));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        this.edgeBlendVel += (w * w * (this.edgeTargetWeight - this.edgeBlend) - 2 * damping * w * this.edgeBlendVel) * h;
        this.edgeBlend += this.edgeBlendVel * h;
      }
      this.edgeBlend = THREE.MathUtils.clamp(this.edgeBlend, 0, 1);
    }
    this.applyEdgeShadowLift();
    const edgeShoulderX = 0.12 * this.edgeBlend;
    const edgeShoulderY = 0.19 * this.edgeBlend;
    this.shoulderAnchorLeft.position.set(-(0.39 - 0.055 * g + edgeShoulderX), 0.72 + 0.04 * g - edgeShoulderY, 0.05);
    this.shoulderAnchorRight.position.set(0.39 - 0.055 * g + edgeShoulderX, 0.72 + 0.04 * g - edgeShoulderY, 0.05);

    if (this.happyBoost > 0 && this.behaviorState !== 'happy') {
      // Slower decay so happiness (blush + wiggles) lingers longer after petting.
      this.happyBoost = Math.max(0, this.happyBoost - dt * 0.28);
      this.petWigglePhase += dt * 9.5;
    } else if (this.behaviorState === 'happy') {
      this.happyBoost = 0.85;
      this.petWigglePhase += dt * 6.5;
    }
    const petFactor = THREE.MathUtils.clamp(this.happyBoost, 0, 1);

    // 2. Smooth body scoot & subtle stance
    const scootRate = 1 - Math.exp(-10 * dt);
    this.scootCurX += (this.scootTargetX - this.scootCurX) * scootRate;
    this.scootCurYaw += (this.scootTargetYaw - this.scootCurYaw) * scootRate;

    const asym = this.faceMood === 'privacy'
      ? 0
      : this.idleAsymBlend * (1 - this.edgeBlend) * (1 - Math.max(this.poseBlend.sleep, this.poseBlend.grabbed));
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

    const singSway = this.poseBlend.sing * Math.sin(this.elapsed * 6.2) * 0.065;
    // While held in hand, suppress autonomous dizzy/grab sin-waves so body motion tracks the mouse cleanly;
    // once released on the desk (grabLiftCur -> 0), dizzySwayZ drives the landed wobble.
    const landedWeight = 1 - this.grabLiftCur;
    const dizzySwayZ = this.poseBlend.dizzy * landedWeight * Math.sin(this.elapsed * 4.5) * 0.14;
    const angryPuff = this.poseBlend.angry * (0.042 + Math.sin(this.elapsed * 7.5) * 0.01);

    const shakeAcc = -185 * this.headShakePos - 13 * this.headShakeVel;
    this.headShakeVel += shakeAcc * dt;
    this.headShakePos += this.headShakeVel * dt;

    this.edgeHoverCur += (this.edgeHoverTarget - this.edgeHoverCur) * (1 - Math.exp(-10 * dt));
    const pullRate = this.edgePullTarget >= this.edgePullCur ? 22 : 13;
    this.edgePullCur += (this.edgePullTarget - this.edgePullCur) * (1 - Math.exp(-pullRate * dt));
    const pullRelax = THREE.MathUtils.smoothstep(this.edgePullCur, 0.35, 1.0);
    const pullStretch = this.edgeBlend * Math.sin(Math.min(this.edgePullCur, 1) * Math.PI * 0.72) * 0.085;

    // Body rolls onto its side to peek over the edge (KuroCat-style horizontal perch).
    const edgeLeanZ = this.edgeSignCur * 1.28 * this.edgeLeanScale * (1 - pullRelax) * this.edgeBlend;
    const edgeTurnY = -this.edgeSignCur * 0.10 * (1 - pullRelax) * this.edgeBlend;

    const nodAcc = -240 * this.edgeNodPos - 22 * this.edgeNodVel;
    this.edgeNodVel += nodAcc * dt;
    this.edgeNodPos += this.edgeNodVel * dt;

    this.root.position.x = -this.edgeSignCur * (this.edgeHoverCur * 0.20 + this.edgePullCur * 1.65) * this.edgeBlend;

    // 3.5 Layered idle micro-actions (head/eyelids/ruffle so wings stay free for work)
    const canRunIdleVignette =
      this.behaviorState === 'idle' && this.faceMood !== 'privacy' && this.edgeBlend < 0.05;
    if (canRunIdleVignette) {
      this.idleTime += dt;
      if (this.idleVignette) {
        this.idleVignette.elapsed += dt;
        if (this.idleVignette.elapsed >= this.idleVignette.dur) {
          this.idleVignette = null;
          this.nextIdleVignetteIn = 3.5 + Math.random() * 3.0;
        }
      } else if (!this.dozeTriggeredThisIdle && this.idleTime >= 20.0) {
        this.dozeTriggeredThisIdle = true;
        this.idleVignette = { kind: 'doze', elapsed: 0, dur: 4.2, side: Math.random() < 0.5 ? -1 : 1 };
      } else if (this.idleTime >= 2.5) {
        this.nextIdleVignetteIn -= dt;
        if (this.nextIdleVignetteIn <= 0) {
          const pool: Array<'look' | 'slowBlink' | 'tilt' | 'ruffle'> = ['look', 'slowBlink', 'tilt', 'ruffle'];
          const kind = pool[Math.floor(Math.random() * pool.length)];
          const dur = kind === 'look' ? 2.4 : kind === 'slowBlink' ? 1.55 : kind === 'ruffle' ? 1.35 : 2.1;
          this.idleVignette = { kind, elapsed: 0, dur, side: Math.random() < 0.5 ? -1 : 1 };
        }
      }
    } else {
      this.idleTime = 0;
      this.dozeTriggeredThisIdle = false;
      if (this.idleVignette) {
        if (this.faceMood === 'privacy' || this.behaviorState === 'grabbed' || this.behaviorState === 'dizzy' || this.behaviorState === 'sing') {
          this.idleVignette = null;
        } else {
          // Smoothly wind down head micro-action when work begins while wings respond immediately
          this.idleVignette.elapsed += dt * 2.4;
          if (this.idleVignette.elapsed >= this.idleVignette.dur) {
            this.idleVignette = null;
          }
        }
      }
    }

    let vigEnv = 0;
    let vigU = 0;
    const vig = this.idleVignette;
    if (vig) {
      vigU = THREE.MathUtils.clamp(vig.elapsed / vig.dur, 0, 1);
      const easeIn = THREE.MathUtils.smoothstep(vigU, 0, 0.25);
      const easeOut = 1 - THREE.MathUtils.smoothstep(vigU, 0.72, 1);
      vigEnv = easeIn * easeOut;
    }

    const rufflePuff = vig?.kind === 'ruffle' ? 0.042 * vigEnv : 0;
    const ruffleShimmy = vig?.kind === 'ruffle' ? Math.sin(vigU * Math.PI * 10) * 0.085 * vigEnv : 0;

    this.rigGroup.scale.set(
      scaleXZ * (1 - pullStretch * 0.45 + angryPuff + rufflePuff),
      scaleY * (1 + pullStretch - angryPuff * 0.5 - rufflePuff * 0.6),
      scaleXZ * (1 - pullStretch * 0.45 + angryPuff + rufflePuff)
    );
    this.rigGroup.position.set(
      this.scootCurX * (1 - this.edgeBlend) + this.grabOffset.x,
      Math.max(-0.06, this.bouncePos * THREE.MathUtils.lerp(0.10, 0.02, Math.max(this.poseBlend.sleep, this.poseBlend.waking))) +
        // The peck is a neck reach, not a body lunge: the belly stays planted on the desk, so the
        // body only dips/advances a token amount and the head does the travelling (see headOffZ).
        this.peckDipY * 0.10 +
        this.grabLiftCur * 0.14 + this.grabOffset.y -
        this.sleepSquashCur * 0.035,
      this.peckFwdZ * 0.12
    );
    const idleTorsoYaw = mSign * 0.10 * asym;
    this.rigGroup.rotation.set(
      this.peckPitch * 0.36,
      idleTorsoYaw + this.scootCurYaw * 0.50 * (1 - this.edgeBlend) + this.peckYaw * 0.35 + edgeTurnY,
      -this.scootCurX * 0.12 * (1 - this.edgeBlend) +
        Math.sin(this.petWigglePhase) * 0.055 * petFactor +
        singSway +
        this.grabTilt +
        dizzySwayZ +
        ruffleShimmy +
        this.headShakePos * 0.22 +
        edgeLeanZ
    );

    // 4. Responsive eye gaze + state-specific head attitude
    const gazeRate = 1 - Math.exp(-12 * dt);
    const vigGazeX = vig?.kind === 'look' ? vig.side * 0.65 * vigEnv : 0;
    const vigGazeY = vig?.kind === 'look' ? -0.24 * vigEnv : 0;
    const activeGazeX = this.faceMood === 'privacy' ? 0 : this.gazeTargetX + vigGazeX;
    const activeGazeY = this.faceMood === 'privacy' ? 0.15 : this.gazeTargetY + vigGazeY;
    this.gazeCurX += (activeGazeX - this.gazeCurX) * gazeRate;
    this.gazeCurY += (activeGazeY - this.gazeCurY) * gazeRate;

    const singHeadPitch = -0.22 * this.poseBlend.sing;
    const sleepHeadPitch = 0.22 * this.poseBlend.sleep * (1 - this.edgeBlend);
    const wakingHeadPitch = 0.08 * this.poseBlend.waking;
    const angryHeadPitch = 0.07 * this.poseBlend.angry;
    const gazeHeadFollow = this.faceMood === 'privacy' ? 0 : 1 - this.poseBlend.sleep * (1 - this.edgeBlend);
    const gazeHeadYaw = this.gazeCurX * THREE.MathUtils.lerp(0.12, 0.52, this.edgeBlend) * gazeHeadFollow;
    const gazeHeadPitch = this.gazeCurY * THREE.MathUtils.lerp(0.08, 0.22, this.edgeBlend) * gazeHeadFollow;
    const headOffY =
      this.peckDipY * 0.62 -
      petFactor * 0.025 -
      this.sleepSquashCur * 0.04;
    // Carries the reach that the body no longer makes, so the beak still visibly stabs at the key.
    const headOffZ = this.peckFwdZ * 0.62 + this.sleepSquashCur * 0.03;
    this.headGroup.position.set(0, 0.84 + headOffY, 0.005 + headOffZ);
    const idleHeadPitch = 0.03 * asym;
    const idleHeadYaw = -mSign * 0.09 * asym;
    const idleHeadRoll = mSign * 0.065 * asym;
    const vigPitch =
      vig?.kind === 'doze'
        ? (0.14 + Math.sin(vigU * Math.PI * 2.2) * 0.11) * vigEnv
        : vig?.kind === 'look'
        ? -0.04 * vigEnv
        : 0;
    const vigYaw = vig?.kind === 'look' ? vig.side * 0.14 * vigEnv : 0;
    const vigRoll =
      vig?.kind === 'tilt'
        ? vig.side * 0.16 * vigEnv
        : vig?.kind === 'ruffle'
        ? -ruffleShimmy * 0.7
        : 0;
    const headPitch =
      idleHeadPitch +
      singHeadPitch +
      sleepHeadPitch +
      wakingHeadPitch +
      angryHeadPitch +
      vigPitch +
      this.peckPitch * 0.58 -
      petFactor * 0.07 +
      gazeHeadPitch +
      // Docked nod is heavily damped so the head keeps a gentle, stable forward
      // tilt instead of pitching up (the "about to flip over" look) while peeking.
      this.edgeNodPos * this.edgeBlend * 0.35;
    const angryHuffYaw = -mSign * 0.18 * this.poseBlend.angry * (1 - this.edgeBlend);
    const angryHuffRoll = mSign * 0.06 * this.poseBlend.angry * (1 - this.edgeBlend);
    const headYaw = idleHeadYaw + angryHuffYaw + vigYaw + this.peckYaw * 0.60 + gazeHeadYaw;
    // Damp idle/vignette roll while peeking so the head doesn't wobble on top of the body lean.
    const headRoll =
      (idleHeadRoll + vigRoll) * (1 - this.edgeBlend) +
      angryHuffRoll +
      Math.sin(this.petWigglePhase) * 0.11 * petFactor * (1 - this.edgeBlend) +
      singSway * 0.9 * (1 - this.edgeBlend) -
      this.sleepSquashCur * 0.08 +
      dizzySwayZ * 0.72 * (1 - this.edgeBlend) +
      THREE.MathUtils.clamp(this.headShakePos * 0.65, -0.45, 0.45);
    this.headGroup.rotation.set(headPitch, headYaw, headRoll);

    this.applyHeadBendToUnifiedBody(headPitch, headYaw, headRoll, headOffY, headOffZ);

    // Springy secondary motion on the 3-feather crown tuft
    const tuftFlutter =
      -this.bounceVel * 0.028 -
      this.peckPitch * 0.18 +
      Math.sin(this.elapsed * 2.8) * 0.025 +
      (vig?.kind === 'tilt' ? Math.sin(vigU * Math.PI * 3) * 0.08 * vigEnv : 0) +
      (vig?.kind === 'ruffle' ? Math.sin(vigU * Math.PI * 12) * 0.14 * vigEnv : 0) +
      petFactor * 0.14 * Math.sin(this.elapsed * 16);
    this.tuftGroup.rotation.z = tuftFlutter;
    const pom = this.accessories.head?.pom;
    if (pom) pom.rotation.z = tuftFlutter * 2 - headRoll + Math.sin(this.elapsed * 3) * .13;
    this.tuftGroup.rotation.x = this.bouncePos * 0.12;

    // 3-pointed fan tail peeking cleanly out from the viewer-right hip
    const tailSpread = Math.max(0.45, asym);
    this.tailGroup.position.x = -mSign * 0.32 * tailSpread;
    this.tailGroup.position.z = -0.34;
    this.tailGroup.rotation.set(
      0.28 + Math.sin(this.elapsed * 2.6) * 0.035 + petFactor * 0.15 * Math.sin(this.elapsed * 14) + this.poseBlend.angry * 0.12 * Math.sin(this.elapsed * 12),
      mSign * 1.08 * Math.max(0.55, asym) + Math.cos(this.elapsed * 2.1) * 0.03 + ruffleShimmy * 1.4,
      -mSign * 0.24 * tailSpread
    );

    // 5. Toggle & animate 3D state props
    const showProps = this.faceMood !== 'privacy';
    this.angryBadge.visible = showProps && this.poseBlend.angry > 0.02;
    if (this.angryBadge.visible) {
      const pulse = 0.27 + Math.sin(this.elapsed * 9.0) * 0.022;
      this.angryBadge.scale.setScalar(pulse * this.poseBlend.angry);
    }

    this.singMicRig.group.visible = showProps && this.poseBlend.sing > 0.02;
    this.singMicRig.group.scale.setScalar(this.poseBlend.sing);
    // Raise the microphone from its own stand base, away from the torso.
    this.singMicRig.group.position.set(1.26 * (1 - this.poseBlend.sing), 0, 0.21 * (1 - this.poseBlend.sing));
    if (this.singMicRig.group.visible) {
      this.singMicRig.notes.forEach((sp, idx) => {
        const phase = this.elapsed * 3.4 + idx * 1.9;
        sp.position.y = sp.userData.baseY + ((phase % 2.4) / 2.4) * 0.22;
        sp.position.x = sp.userData.baseX + Math.sin(phase * 1.6) * 0.04;
      });
    }

    // Cupping hands: they arrive a beat after the bird starts lifting, rise from below the desk and
    // fade in, so they read as reaching up to hold it rather than sprouting out of its belly.
    const handReveal = THREE.MathUtils.smoothstep(this.grabLiftCur, 0.18, 0.78);
    const handsVisible =
      showProps && this.edgeDock === 'none' && this.edgeBlend < 0.02 && handReveal > 0.004;
    this.grabHandsGroup.visible = handsVisible;
    if (handsVisible) {
      for (const mat of this.grabHandMats) mat.opacity = handReveal;
      const incoming = 1 - handReveal;
      // Start well below the belly, slightly spread, fully transparent — then rise, close in and
      // fade up. Hands should look like they reach up from off-screen to cup the bird.
      this.grabHandsGroup.position.set(0, -0.06 - 0.70 * incoming, 0.11 + 0.05 * incoming);
      const spread = 1 + 0.18 * incoming;
      const body = 0.92 + 0.08 * handReveal;
      this.grabHandsGroup.scale.set(spread * body, body, body);
    }

    // Little gripping fists peek over the screen edge while edge-docked (KuroCat-style).
    // Fade out on the peek blend rather than the dock flag, so they let go smoothly when pulled out.
    // Privacy mode keeps them: perched on the edge the fists are the pose, and the bird no longer
    // hides its eyes with its wings there (see updateWings), so nothing would replace them.
    this.edgeFistsGroup.visible =
      (showProps || this.edgeDock !== 'none') && this.edgeBlend > 0.02;
    this.edgeFistsGroup.scale.setScalar(0.55 + 0.45 * this.edgeBlend);

    this.dizzyHaloGroup.visible = showProps && this.poseBlend.dizzy > 0.02;
    this.dizzyHaloGroup.scale.setScalar(this.poseBlend.dizzy);
    if (this.dizzyHaloGroup.visible) {
      this.dizzyPhase += dt * 4.8;
      this.dizzyHaloGroup.rotation.y = -this.dizzyPhase * 0.9;
    }

    this.sleepZzzRig.group.visible = showProps && this.poseBlend.sleep > 0.02;
    this.sleepZzzRig.group.scale.setScalar(this.poseBlend.sleep);
    if (this.sleepZzzRig.group.visible) {
      this.sleepZzzRig.sprites.forEach((sp, idx) => {
        const bob = Math.sin(this.elapsed * 2.2 - idx * 0.9) * 0.025;
        sp.position.y = sp.userData.baseY + bob;
      });
    }

    // 6. Natural blinking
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
    if (this.behaviorState === 'waking') {
      const blink = (this.wakeBlinkElapsed - 0.42) / 0.34;
      if (blink > 0 && blink < 1) this.blinkAmount = Math.max(this.blinkAmount, Math.sin(blink * Math.PI));
    }
    if (vig?.kind === 'slowBlink') {
      this.blinkAmount = Math.max(this.blinkAmount, vigEnv * 0.96);
    } else if (vig?.kind === 'doze') {
      this.blinkAmount = Math.max(this.blinkAmount, vigEnv * 0.68);
    }

    // 7. Beak open on caw ("嘎！"), singing, or startled grab
    if (this.cawTimer > 0) {
      this.cawTimer -= dt;
      const wave = Math.sin(this.cawTimer * 18) * 0.5 + 0.5;
      this.cawOpenAmount += (0.50 + wave * 0.22 - this.cawOpenAmount) * (1 - Math.exp(-24 * dt));
    } else if (this.behaviorState === 'sing') {
      const singWave = 0.42 + (Math.sin(this.elapsed * 11.0) * 0.5 + 0.5) * 0.28;
      this.cawOpenAmount += (singWave - this.cawOpenAmount) * (1 - Math.exp(-20 * dt));
    } else if (this.behaviorState === 'grabbed') {
      this.cawOpenAmount += (0.34 - this.cawOpenAmount) * (1 - Math.exp(-18 * dt));
    } else {
      this.cawOpenAmount += (0 - this.cawOpenAmount) * (1 - Math.exp(-16 * dt));
    }
    this.lowerBeakPivot.rotation.x = this.cawOpenAmount;

    // 8. Smooth eyelid transition & facial expression canvas redraw
    const lidTargets = this.getEyelidTargets(this.behaviorState);
    const lidLerp = 1 - Math.exp(-(this.behaviorState === 'waking' ? 4.5 : 9) * dt);
    this.lidDropCur += (lidTargets.drop - this.lidDropCur) * lidLerp;
    this.lidTiltCur += (lidTargets.tilt - this.lidTiltCur) * lidLerp;

    if (this.starryTimer > 0) {
      this.starryTimer = Math.max(0, this.starryTimer - dt);
    }
    // Starry charge decays slowly when no longer petting, so the glow lingers.
    if (this.starryCharge > 0 && this.happyBoost < 0.22) {
      this.starryCharge = Math.max(0, this.starryCharge - dt * 0.12);
    }
    let starryAlpha = 0;
    if (this.behaviorState === 'starry') {
      starryAlpha = 1.0;
    } else if (this.starryTimer > 0) {
      const norm = this.starryTimer / Math.max(0.1, this.starryDuration);
      // Hold the sparkle near full, then fade it out gently so starry eyes linger
      // a little longer instead of vanishing abruptly.
      starryAlpha = Math.max(norm > 0.82 ? 1.0 : Math.pow(norm / 0.82, 1.1), this.starryCharge);
    } else if (this.starryCharge > 0.02) {
      // Continuous starry amount from petting, eased for a smooth appearance.
      starryAlpha = Math.pow(this.starryCharge, 1.25);
    }

    // Being shaken in hand outranks every earned sparkle: the swirl eyes are the whole point of
    // the stun, so any leftover starry charge is dropped the instant the bird is held.
    if (this.heldDizzy) {
      this.starryTimer = 0;
      this.starryCharge = 0;
    }

    // Expression priority lives in faceMood.ts so it can be unit-tested without a WebGL context.
    const face = resolveFaceMood({
      behaviorState: this.behaviorState,
      faceMood: this.faceMood,
      heldDizzy: this.heldDizzy,
      cawing: this.cawTimer > 0,
      petFactor,
      starryAlpha,
    });
    const activeFaceMood = face.mood;
    starryAlpha = face.starryAlpha;

    this.pupilRoundness +=
      (this.pupilRoundnessTarget - this.pupilRoundness) * (1 - Math.exp(-14 * dt));
    this.faceCanvas.redraw(
      activeFaceMood,
      this.gazeCurX,
      this.gazeCurY,
      this.blinkAmount,
      this.eyeStyle,
      this.pupilRoundness,
      this.lidDropCur,
      this.lidTiltCur,
      this.dizzyPhase,
      this.elapsed,
      starryAlpha,
      this.appearance.scleraColor,
      this.appearance.pupilColor
    );
  }
}
