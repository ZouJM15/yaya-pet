import * as THREE from 'three';

export type WingSide = 'left' | 'right';
export type WingPoseMode = 'rest' | 'type' | 'mouse' | 'privacy';

const LEN_SEGS = 32;
const RAD_SEGS = 24;
const ringDirections = Array.from({ length: RAD_SEGS }, (_, j) => {
  const angle = j * 2 * Math.PI / RAD_SEGS;
  return new THREE.Vector2(Math.cos(angle), Math.sin(angle));
});

/**
 * Plump, smooth, plush chibi crow wing matching IMG_E2584.JPG (`可以`, `无聊`, `没眼看`).
 * Designed to stay short, soft, rounded, and free of ugly rubber-hose deformation.
 */
export class WingMesh3D {
  public readonly mesh: THREE.Mesh;
  public readonly side: WingSide;

  private readonly geometry: THREE.BufferGeometry;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly sideSign: number;
  private readonly bodyScale: number;

  private readonly curPrefNormal = new THREE.Vector3();
  private readonly targetPrefNormal = new THREE.Vector3();
  private readonly curShoulder = new THREE.Vector3();
  private shoulderInitialized = false;

  private readonly p0 = new THREE.Vector3();
  private readonly p1 = new THREE.Vector3();
  private readonly p2 = new THREE.Vector3();
  private readonly p3 = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly samplePos = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly outAxis = new THREE.Vector3();

  /** Scratch vectors for blending the eye-covering pose in and out (see `privacyBlend`). */
  private readonly tmpNormal = new THREE.Vector3();
  private readonly privacyP1 = new THREE.Vector3();
  private readonly privacyP2 = new THREE.Vector3();

  constructor(
    side: WingSide,
    material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
    bodyScale = 1.0
  ) {
    this.side = side;
    this.sideSign = side === 'left' ? -1 : 1;
    this.bodyScale = bodyScale;

    this.curPrefNormal.set(this.sideSign * 0.72, 0.42, 0.55).normalize();
    this.targetPrefNormal.copy(this.curPrefNormal);

    // Each cap has one pole. The rings share vertices across the closing edge.
    const totalVerts = 2 + (LEN_SEGS - 1) * RAD_SEGS;

    this.positions = new Float32Array(totalVerts * 3);
    this.colors = new Float32Array(totalVerts * 3);

    const indices: number[] = [];
    this.colors.fill(1);
    const tipIndex = totalVerts - 1;
    for (let j = 0; j < RAD_SEGS; j++) {
      const next = (j + 1) % RAD_SEGS;
      indices.push(0, 1 + j, 1 + next);
      for (let i = 0; i < LEN_SEGS - 1; i++) {
        const ring = 1 + i * RAD_SEGS;
        const a = ring + j;
        const d = ring + next;
        this.colors.fill(1, a * 3, a * 3 + 3);
        if (i === LEN_SEGS - 2) {
          indices.push(a, tipIndex, d);
        } else {
          indices.push(a, a + RAD_SEGS, d, a + RAD_SEGS, d + RAD_SEGS, d);
        }
      }
    }
    if (this.sideSign > 0) indices.reverse();

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setIndex(indices);

    const wingMat = material.clone();
    wingMat.vertexColors = true;
    wingMat.side = THREE.FrontSide;

    this.mesh = new THREE.Mesh(this.geometry, wingMat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.name = `MephistoWing_${side}`;
  }

  public setColor(hex: string, sheenColor: THREE.Color): void {
    const mat = this.mesh.material as THREE.MeshPhysicalMaterial;
    mat.color.set(hex);
    mat.sheenColor.copy(sheenColor);
  }

  private evalCubic(t: number, out: THREE.Vector3): void {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;
    const uuu = uu * u;
    const ttt = tt * t;
    out.set(
      uuu * this.p0.x + 3 * uu * t * this.p1.x + 3 * u * tt * this.p2.x + ttt * this.p3.x,
      uuu * this.p0.y + 3 * uu * t * this.p1.y + 3 * u * tt * this.p2.y + ttt * this.p3.y,
      uuu * this.p0.z + 3 * uu * t * this.p1.z + 3 * u * tt * this.p2.z + ttt * this.p3.z
    );
  }

  private evalCubicDeriv(t: number, out: THREE.Vector3): void {
    const u = 1 - t;
    out.set(
      3 * u * u * (this.p1.x - this.p0.x) +
        6 * u * t * (this.p2.x - this.p1.x) +
        3 * t * t * (this.p3.x - this.p2.x),
      3 * u * u * (this.p1.y - this.p0.y) +
        6 * u * t * (this.p2.y - this.p1.y) +
        3 * t * t * (this.p3.y - this.p2.y),
      3 * u * u * (this.p1.z - this.p0.z) +
        6 * u * t * (this.p2.z - this.p1.z) +
        3 * t * t * (this.p3.z - this.p2.z)
    );
  }

  public updateGeometry(
    shoulderWorld: THREE.Vector3,
    tipWorld: THREE.Vector3,
    mode: WingPoseMode,
    archLift: number,
    dt: number,
    privacyWeight = mode === 'privacy' ? 1 : 0
  ): void {
    if (!this.shoulderInitialized) {
      this.curShoulder.copy(shoulderWorld);
      this.shoulderInitialized = true;
    } else {
      this.curShoulder.lerp(shoulderWorld, 1 - Math.exp(-16 * dt));
    }
    this.p0.copy(this.curShoulder);
    this.p3.copy(tipWorld);
    this.dir.subVectors(this.p3, this.p0);
    const dist = Math.max(0.32, this.dir.length());

    // 0 = folded along the flank, 1 = arched up over the eye. The caller owns this weight (one eased
    // curve shared with the tip's travel), so the silhouette can never slide out from under the
    // wing's own motion. Selecting the pose by `mode` instead made both wings jump from the eye
    // anchors to the folded shape in a single frame the moment privacy ended — the wings teleported
    // down rather than being lowered.
    const pv = THREE.MathUtils.clamp(privacyWeight, 0, 1);


    if (mode === 'type' || mode === 'mouse') {
      // Sleek dorsal blade angled toward camera/upward so the reaching wing reads as a clean graphic arc
      this.targetPrefNormal.set(this.sideSign * 0.28, 0.86, 0.42).normalize();
    } else {
      // Folded snugly flat against the side of the pear torso
      this.targetPrefNormal.set(this.sideSign * 0.85, 0.22, 0.48).normalize();
    }
    if (pv > 0.0005) {
      // Facing the camera flat-on while it covers the eye
      this.tmpNormal.set(this.sideSign * 0.14, 0.10, 0.98).normalize();
      this.targetPrefNormal.lerp(this.tmpNormal, pv).normalize();
    }

    const normLerp = 1 - Math.exp(-14 * dt);
    this.curPrefNormal.lerp(this.targetPrefNormal, normLerp).normalize();

    const s = this.bodyScale;
    if (mode === 'rest' || mode === 'privacy') {
      // Hugs the body contour sleekly instead of sticking out symmetrically like a round mitten
      this.p1.set(
        this.p0.x + this.dir.x * 0.34 + this.sideSign * 0.045 * s,
        this.p0.y + this.dir.y * 0.32 + 0.01 * s,
        this.p0.z + this.dir.z * 0.34 + 0.03 * s
      );
      this.p2.set(
        this.p0.x + this.dir.x * 0.70 + this.sideSign * 0.025 * s,
        this.p0.y + this.dir.y * 0.68 - 0.01 * s,
        this.p0.z + this.dir.z * 0.70 + 0.01 * s
      );
    } else {
      // Clean, streamlined reaching arc onto mouse or keycaps (preserves crisp negative space like kurocat)
      const flare = Math.min(0.11 * s, 0.055 * s + dist * 0.025);
      const lift1 = (mode === 'mouse' ? 0.025 : 0.045) * s + archLift * 0.36;
      const lift2 = (mode === 'mouse' ? 0.055 : 0.095) * s + archLift * 0.58;

      this.p1.set(
        this.p0.x + this.dir.x * 0.33 + this.sideSign * flare,
        this.p0.y + this.dir.y * 0.30 + lift1,
        this.p0.z + this.dir.z * 0.33 + 0.06 * s
      );
      this.p2.set(
        this.p0.x + this.dir.x * 0.70 + this.sideSign * (flare * 0.35),
        this.p0.y + this.dir.y * 0.68 + lift2,
        this.p0.z + this.dir.z * 0.70 + 0.02 * s
      );
    }

    if (pv > 0.0005) {
      // The eye-covering arch, blended on top of whichever pose is current.
      this.privacyP1.set(
        this.p0.x + this.sideSign * 0.46 * s,
        this.p0.y - 0.08 * s,
        this.p0.z + 0.36 * s
      );
      this.privacyP2.set(
        this.p3.x + this.sideSign * 0.50 * s,
        this.p3.y - 0.06 * s,
        this.p3.z + 0.14 * s
      );
      this.p1.lerp(this.privacyP1, pv);
      this.p2.lerp(this.privacyP2, pv);
    }

    const scaleFactor = THREE.MathUtils.clamp(1.02 - (dist / s - 0.65) * 0.06, 0.86, 1.04) * s;
    this.p0.toArray(this.positions, 0);
    this.p3.toArray(this.positions, this.positions.length - 3);
    for (let i = 1; i < LEN_SEGS; i++) {
      const t = (1 - Math.cos(Math.PI * i / LEN_SEGS)) * 0.5;
      this.evalCubic(t, this.samplePos);
      this.evalCubicDeriv(t, this.tangent);
      if (this.tangent.lengthSq() < 1e-6) {
        this.tangent.set(0, -1, 0);
      } else {
        this.tangent.normalize();
      }

      const dot = this.curPrefNormal.dot(this.tangent);
      this.normal.copy(this.curPrefNormal).addScaledVector(this.tangent, -dot);
      if (this.normal.lengthSq() < 1e-5) {
        this.normal.set(0, 1, 0);
      } else {
        this.normal.normalize();
      }

      this.outAxis.crossVectors(this.tangent, this.normal).normalize();
      this.outAxis.multiplyScalar(-this.sideSign);

      // Smooth root socket at t=0, sleek taper finishing in a softly-rounded tip at t=1
      let capScale = 1;
      if (t < 0.07) {
        const k = t / 0.07;
        capScale = Math.sqrt(Math.max(0, 1 - (1 - k) * (1 - k)));
      } else {
        // Both tapers are evaluated on every point and cross-faded, so the wing tip keeps its
        // rounded silhouette for the whole descent instead of popping between two outlines.
        let foldedCap = 1;
        if (t > 0.52) {
          const k = (t - 0.52) / 0.48;
          foldedCap = Math.pow(Math.max(0, 1 - k * k), 0.56) * (1 - 0.24 * k);
        }
        let coverCap = 1;
        if (t > 0.72) {
          const k = (t - 0.72) / 0.28;
          coverCap = Math.pow(Math.max(0, 1 - k * k), 0.55);
        }
        capScale = foldedCap + (coverCap - foldedCap) * pv;
      }

      // Streamlined avian wing-blade chord
      const belly = Math.sin(Math.pow(t, 0.68) * Math.PI);
      const foldedWide = mode === 'rest' || mode === 'privacy' ? 1.06 : 0.94;
      const widthWide = foldedWide + (1.65 - foldedWide) * pv;
      const baseHalfChord = (0.068 + 0.064 * belly) * scaleFactor * widthWide * capScale;

      // Soft, smoothly-rounded primary-feather undulations on the trailing edge (no sharp triangle kinks)
      const barb1 = Math.exp(-Math.pow((t - 0.62) / 0.08, 2)) * 0.011 * scaleFactor * capScale;
      const barb2 = Math.exp(-Math.pow((t - 0.77) / 0.07, 2)) * 0.009 * scaleFactor * capScale;
      const trailingNotch = (barb1 + barb2) * (1 - pv);

      // Wing thickness kept identical to 1d87438
      const halfThick = baseHalfChord * (0.44 + 0.04 * pv);

      for (let j = 0; j < RAD_SEGS; j++) {
        const { x: c, y: sn } = ringDirections[j];

        const chordExtent =
          c >= 0 ? c * (baseHalfChord + trailingNotch * c) : c * (baseHalfChord * 0.76);
        const vanePinch = c > 0 ? 1 - 0.16 * c * c : 1;
        const thickExtent =
          (sn >= 0 ? sn * halfThick * 1.06 : sn * halfThick * 0.82) * vanePinch;

        const idx = (1 + (i - 1) * RAD_SEGS + j) * 3;
        this.positions[idx] =
          this.samplePos.x + this.outAxis.x * chordExtent + this.normal.x * thickExtent;
        this.positions[idx + 1] =
          this.samplePos.y + this.outAxis.y * chordExtent + this.normal.y * thickExtent;
        this.positions[idx + 2] =
          this.samplePos.z + this.outAxis.z * chordExtent + this.normal.z * thickExtent;
      }
    }

    const posAttr = this.geometry.attributes.position as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}
