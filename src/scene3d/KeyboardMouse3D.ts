import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type {
  CustomKeyboardColors,
  KeyboardColorVariant,
  KeyboardLayoutId,
  KeyboardOrientation,
  KeycapThemeId,
} from '../types';
import {
  KEYBOARD_LAYOUTS,
  type KeyAccent,
  type KeyboardLayoutSpec,
  type KeySpec3D,
} from './keyboardData';
import { CROW_GREY_HEX, CROW_DESK_WHITE, createCrowBlackMaterial } from './crowPalette';

/**
 * Near-black chassis parts borrow the bird's velvet finish so the keyboard and the crow read as one
 * material. A plain `MeshStandardMaterial` at the same hex looks flatter and dirtier next to the
 * bird's sheen — that is exactly the mismatch being fixed here.
 */
function isNearBlack(hex: number): boolean {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.06;
}

function createCaseMaterial(caseColor: number, isMac: boolean): THREE.Material {
  if (isMac) {
    // MacBook silver aluminium keeps its own anodised read.
    return new THREE.MeshStandardMaterial({ color: caseColor, roughness: 0.55, metalness: 0.20 });
  }
  if (isNearBlack(caseColor)) return createCrowBlackMaterial({ color: caseColor });
  return new THREE.MeshStandardMaterial({ color: caseColor, roughness: 0.88, metalness: 0.0 });
}

interface KeyPalette {
  caseColor: number;
  plateColor: number;
  accentStrip: number;
  alphaBg: string;
  alphaFg: string;
  modBg: string;
  modFg: string;
  primaryBg: string;
  primaryFg: string;
  wasdBg: string;
  wasdFg: string;
  spaceBg: string;
  activeEmissive: number;
  mouseBody: number;
  mouseWheel: number;
  mouseSeam: string;
}

function contrastText(hex: string): string {
  const c = new THREE.Color(hex);
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return lum > 0.56 ? '#24262e' : '#f4f5fa';
}

function buildCustomPalette(c: CustomKeyboardColors): KeyPalette {
  const accentNum = new THREE.Color(c.primaryBg).getHex();
  return {
    caseColor: new THREE.Color(c.caseColor).getHex(),
    plateColor: 0x20222a,
    accentStrip: accentNum,
    alphaBg: c.alphaBg,
    alphaFg: contrastText(c.alphaBg),
    modBg: c.modBg,
    modFg: contrastText(c.modBg),
    primaryBg: c.primaryBg,
    primaryFg: contrastText(c.primaryBg),
    wasdBg: c.wasdBg,
    wasdFg: contrastText(c.wasdBg),
    spaceBg: c.spaceBg,
    activeEmissive: accentNum,
    mouseBody: new THREE.Color(c.alphaBg).getHex(),
    mouseWheel: accentNum,
    mouseSeam: 'rgba(68, 72, 86, 0.44)',
  };
}

function buildKeyPalette(
  accentHex: string,
  variant: KeyboardColorVariant,
  warmBase = false
): KeyPalette {
  const accentNum = new THREE.Color(accentHex).getHex();
  // Keycaps wear the desk white (the collar white, one notch darker so flat caps don't clip).
  const alphaBg = CROW_DESK_WHITE;
  const isContrast = variant === 'contrast';
  const lum = (() => {
    const c = new THREE.Color(accentHex);
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  })();
  const primaryFg = lum > 0.65 ? '#24262e' : '#f4f2ee';
  const wasdFg = lum > 0.65 ? '#b37412' : accentHex;
  return {
    // The chassis is the bird's own charcoal, not a second, flatter black. See createCaseMaterial().
    caseColor: CROW_GREY_HEX,
    plateColor: 0x1b1d24,
    accentStrip: accentNum,
    alphaBg,
    alphaFg: '#24262e',
    modBg: isContrast ? '#383a44' : warmBase ? '#ccd1de' : '#cfd4e2',
    modFg: isContrast ? '#efede8' : '#2d303a',
    primaryBg: accentHex,
    primaryFg,
    wasdBg: alphaBg,
    wasdFg,
    spaceBg: alphaBg,
    activeEmissive: accentNum,
    // Mouse matches the caps exactly — one white for the whole desk set, not a warm cream outlier.
    mouseBody: new THREE.Color(CROW_DESK_WHITE).getHex(),
    mouseWheel: isContrast ? 0x5c606d : accentNum,
    mouseSeam: 'rgba(68, 72, 86, 0.44)',
  };
}

interface KeycapRuntime {
  spec: KeySpec3D;
  group: THREE.Group;
  bodyMaterial: THREE.MeshStandardMaterial;
  baseY: number;
  press: number;
  targetPress: number;
  capHeight: number;
}

const legendTextureCache = new Map<string, THREE.CanvasTexture>();
const mouseSeamTexCache = new Map<string, THREE.CanvasTexture>();
let sharedRectAoTexture: THREE.CanvasTexture | null = null;
let sharedRoundAoTexture: THREE.CanvasTexture | null = null;

function getRectAoTexture(): THREE.CanvasTexture {
  if (sharedRectAoTexture) return sharedRectAoTexture;
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.filter = 'blur(16px)';
  ctx.fillStyle = 'rgba(18, 22, 36, 0.30)';
  ctx.beginPath();
  ctx.roundRect(24, 20, w - 48, h - 40, 22);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  sharedRectAoTexture = tex;
  return tex;
}

function getRoundAoTexture(): THREE.CanvasTexture {
  if (sharedRoundAoTexture) return sharedRoundAoTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 58);
  g.addColorStop(0.0, 'rgba(18, 22, 36, 0.28)');
  g.addColorStop(0.55, 'rgba(18, 22, 36, 0.10)');
  g.addColorStop(1.0, 'rgba(18, 22, 36, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  sharedRoundAoTexture = tex;
  return tex;
}

/**
 * Generates ultra-clean transparent-background keycap legend texture
 * (crisp medium-weight geometric typography like GMK / Apple / Keychron keycaps!).
 */
function getKeycapLegendTexture(
  label: string,
  fgHex: string,
  isSpace: boolean,
  accentHex: string,
  widthRatio: number
): THREE.CanvasTexture | null {
  if (!isSpace && !label) return null;
  const key = `${accentHex}|${fgHex}|${label}|${isSpace ? 'sp' : 'k'}|${widthRatio.toFixed(1)}`;
  const cached = legendTextureCache.get(key);
  if (cached) return cached;

  const cw = widthRatio > 2.2 ? 320 : 160;
  const ch = 160;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, cw, ch);

  if (isSpace) {
    // Whisper-thin elegant designer accent line on spacebar
    ctx.fillStyle = accentHex;
    const bw = cw * 0.22;
    const bh = 6;
    ctx.beginPath();
    ctx.roundRect((cw - bw) / 2, (ch - bh) / 2, bw, bh, 3);
    ctx.fill();
  } else {
    ctx.fillStyle = fgHex;
    const fontSize =
      label.length <= 1 ? 56 : label.length === 2 ? 40 : label.length === 3 ? 32 : 26;
    ctx.font = `600 ${fontSize}px "Inter", "Segoe UI", "PingFang SC", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cw / 2, ch / 2 + 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  legendTextureCache.set(key, tex);
  return tex;
}

/**
 * Generates minimalist Apple/Pebble mouse top T-seam decal texture (crisp razor-thin lines!).
 */
function getMouseSeamTexture(seamColor: string): THREE.CanvasTexture {
  const cached = mouseSeamTexCache.get(seamColor);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = seamColor;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';

  // Horizontal subtle arc dividing front click area from smooth palm dome (front is top y=0..220)
  ctx.beginPath();
  ctx.moveTo(46, 212);
  ctx.quadraticCurveTo(256, 232, 466, 212);
  ctx.stroke();

  // Crisp vertical center split between left & right mouse buttons
  ctx.beginPath();
  ctx.moveTo(256, 28);
  ctx.lineTo(256, 222);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  mouseSeamTexCache.set(seamColor, tex);
  return tex;
}

/**
 * Creates a real sculpted rounded-bevel PBT keycap geometry (smooth rounded corners,
 * subtle ergonomic top taper & gentle spherical top dish — zero harsh box edges!).
 */
function createSculptedKeycapGeometry(kw: number, capH: number, kd: number, isMac: boolean): THREE.BufferGeometry {
  const radius = Math.min(kw * 0.24, kd * 0.24, capH * 0.42, isMac ? 0.008 : 0.017);
  const geo = new RoundedBoxGeometry(kw, capH, kd, 3, radius);

  if (!isMac) {
    const pos = geo.attributes.position;
    const halfH = capH * 0.5;
    const halfW = kw * 0.5;
    const halfD = kd * 0.5;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // Smooth height factor 0 at bottom -> 1 at top
      const hFrac = THREE.MathUtils.clamp((y + halfH) / Math.max(0.001, capH), 0, 1);
      // Gentle PBT cherry/XDA keycap shoulder taper
      const taper = 1 - hFrac * 0.11;
      const nx = x * taper;
      const nz = z * taper;
      let ny = y;
      // Subtle concave ergonomic finger dish on the very top face
      if (hFrac > 0.82) {
        const rx = x / Math.max(0.01, halfW);
        const rz = z / Math.max(0.01, halfD);
        const distSq = Math.min(1, rx * rx * 0.5 + rz * rz * 0.5);
        ny -= (1 - distSq) * 0.0042 * ((hFrac - 0.82) / 0.18);
      }
      pos.setXYZ(i, nx, ny, nz);
    }
    geo.computeVertexNormals();
  }

  return geo;
}

export class KeyboardMouse3D {
  public readonly root = new THREE.Group();
  private readonly keyboardPivot = new THREE.Group();
  private readonly keyboardTiltGroup = new THREE.Group();
  private readonly mousePivot = new THREE.Group();
  private readonly mouseMoveGroup = new THREE.Group();
  private readonly mouseTiltGroup = new THREE.Group();

  private layoutId: KeyboardLayoutId = '98';
  private orientation: KeyboardOrientation = 'mephisto';
  private themeId: KeycapThemeId = 'retro';
  private colorVariant: KeyboardColorVariant = 'light';
  private followAccentHex: string | null = null;
  private customColorsKey = '';
  private activePalette: KeyPalette = buildKeyPalette('#ea862c', 'light', true);

  private keycaps = new Map<string, KeycapRuntime>();
  private kbAoMesh: THREE.Mesh | null = null;
  private boardWidth = 2.7;
  private boardDepth = 0.96;

  // Minimalist Pebble 3D mouse parts
  private mouseBodyMat!: THREE.MeshStandardMaterial;
  private mouseSeamMat!: THREE.MeshBasicMaterial;
  private mouseWheelMat!: THREE.MeshStandardMaterial;
  private mouseWheel!: THREE.Mesh;

  private mouseTargetX = 0;
  private mouseTargetZ = 0;
  private mouseCurX = 0;
  private mouseCurZ = 0;
  private leftBtnPress = 0;
  private rightBtnPress = 0;
  private leftBtnTarget = 0;
  private rightBtnTarget = 0;
  private wheelSpinVel = 0;
  private dragSwayXTarget = 0;
  private dragSwayYTarget = 0;
  private dragSwayX = 0;
  private dragSwayY = 0;
  private dragSwayVelX = 0;
  private dragSwayVelY = 0;

  public readonly deskPropAnchor = new THREE.Group();
  private readonly tmpVec = new THREE.Vector3();

  constructor() {
    this.root.name = 'PeripheralsRoot';
    this.keyboardPivot.add(this.keyboardTiltGroup);
    this.root.add(this.keyboardPivot);

    this.mousePivot.add(this.mouseMoveGroup);
    this.mouseMoveGroup.add(this.mouseTiltGroup);
    this.root.add(this.mousePivot);

    this.deskPropAnchor.name = 'DeskPropAnchor';
    this.root.add(this.deskPropAnchor);

    this.buildMouse();
    // Release previous theme's keycap legend textures so GPU/WebView2 memory stays flat across theme switches.
    for (const tex of legendTextureCache.values()) tex.dispose();
    legendTextureCache.clear();
    this.rebuildKeyboard();
    this.applyOrientation();
  }

  public getLayout(): KeyboardLayoutId {
    return this.layoutId;
  }

  public getOrientation(): KeyboardOrientation {
    return this.orientation;
  }

  public getTheme(): KeycapThemeId {
    return this.themeId;
  }

  public getMouseViewerSide(): 'left' | 'right' {
    return 'left';
  }

  public setLayout(id: KeyboardLayoutId): void {
    if (this.layoutId === id) return;
    this.layoutId = id;
    // Release previous theme's keycap legend textures so GPU/WebView2 memory stays flat across theme switches.
    for (const tex of legendTextureCache.values()) tex.dispose();
    legendTextureCache.clear();
    this.rebuildKeyboard();
    this.applyOrientation();
  }

  public setOrientation(orient: KeyboardOrientation): void {
    if (this.orientation === orient) return;
    this.orientation = orient;
    this.mouseTargetX = this.mouseCurX = 0;
    this.mouseTargetZ = this.mouseCurZ = 0;
    this.mouseMoveGroup.position.set(0, 0, 0);
    this.applyOrientation();
  }

  public setTheme(
    theme: KeycapThemeId,
    variant: KeyboardColorVariant = this.colorVariant,
    followAccentHex: string | null = this.followAccentHex,
    customColors: CustomKeyboardColors | null = null
  ): void {
    const nextCustomKey = customColors ? JSON.stringify(customColors) : '';
    if (
      this.themeId === theme &&
      this.colorVariant === variant &&
      this.followAccentHex === followAccentHex &&
      this.customColorsKey === nextCustomKey
    ) {
      return;
    }
    this.themeId = theme;
    this.colorVariant = variant;
    this.followAccentHex = followAccentHex;
    this.customColorsKey = nextCustomKey;
    if (customColors) {
      this.activePalette = buildCustomPalette(customColors);
    } else if (followAccentHex) {
      this.activePalette = buildKeyPalette(followAccentHex, variant, false);
    } else if (theme === 'retro') {
      this.activePalette = buildKeyPalette('#ea862c', variant, true);
    } else {
      this.activePalette = buildKeyPalette('#b02334', variant, false);
    }
    // Release previous theme's keycap legend textures so GPU/WebView2 memory stays flat across theme switches.
    for (const tex of legendTextureCache.values()) tex.dispose();
    legendTextureCache.clear();
    this.rebuildKeyboard();
    this.applyMousePalette();
    this.applyOrientation();
  }

  private getKeyColors(accent: KeyAccent, pal: KeyPalette, isMacBook: boolean): { bg: string; fg: string } {
    if (isMacBook) {
      if (accent === 'primary') {
        return { bg: pal.primaryBg, fg: pal.primaryFg };
      }
      if (this.colorVariant === 'light') {
        return { bg: '#fafafe', fg: '#333642' };
      }
      return { bg: '#262832', fg: '#eff1f7' };
    }
    switch (accent) {
      case 'primary':
        return { bg: pal.primaryBg, fg: pal.primaryFg };
      case 'mod':
        return { bg: pal.modBg, fg: pal.modFg };
      case 'wasd':
        return { bg: pal.wasdBg, fg: pal.wasdFg };
      case 'space':
        return { bg: pal.spaceBg, fg: pal.alphaFg };
      case 'alpha':
      default:
        return { bg: pal.alphaBg, fg: pal.alphaFg };
    }
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
    }
  }

  private rebuildKeyboard(): void {
    this.clearGroup(this.keyboardTiltGroup);
    this.keycaps.clear();

    const spec: KeyboardLayoutSpec = KEYBOARD_LAYOUTS[this.layoutId];
    const pal = this.activePalette;
    const u = spec.unitSize;
    const isMac = Boolean(spec.isMacBook);

    const innerW = spec.totalUnitsW * u;
    const innerD = spec.totalUnitsH * u;
    const padX = isMac ? 0.09 : 0.095;
    const padZBack = isMac ? 0.075 : 0.095;
    const padZFront = isMac ? 0.085 : 0.095;

    this.boardWidth = innerW + padX * 2;
    this.boardDepth = innerD + padZBack + padZFront;

    const caseH = isMac ? 0.042 : 0.112;
    const caseColor = isMac ? 0xd2d6de : pal.caseColor;

    // 0. Flat cloud-soft ground AO contact shadow directly on the desk beneath the keyboard (y = 0.0015)
    if (this.kbAoMesh) {
      this.keyboardPivot.remove(this.kbAoMesh);
      this.kbAoMesh.geometry.dispose();
      (this.kbAoMesh.material as THREE.Material).dispose();
    }
    this.kbAoMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.boardWidth + 0.34, this.boardDepth + 0.34),
      new THREE.MeshBasicMaterial({
        map: getRectAoTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      })
    );
    this.kbAoMesh.rotation.x = -Math.PI * 0.5;
    this.kbAoMesh.position.set(0, 0.0015, 0);
    this.keyboardPivot.add(this.kbAoMesh);

    // 1. Sleek rounded-bevel CNC aluminum / matte-ceramic keyboard chassis
    const caseGeo = new RoundedBoxGeometry(
      this.boardWidth,
      caseH,
      this.boardDepth,
      4,
      isMac ? 0.020 : 0.036
    );
    const caseMat = createCaseMaterial(caseColor, isMac);
    const caseMesh = new THREE.Mesh(caseGeo, caseMat);
    caseMesh.position.set(0, caseH * 0.5, (padZFront - padZBack) * 0.5);
    caseMesh.castShadow = true;
    caseMesh.receiveShadow = true;
    this.keyboardTiltGroup.add(caseMesh);

    // 2. Crisp recessed switch plate well
    const wellGeo = new RoundedBoxGeometry(innerW + 0.042, 0.018, innerD + 0.042, 2, 0.008);
    const wellMat = isNearBlack(pal.plateColor)
      // Recessed switch well: same velvet as the chassis, just a shade deeper.
      ? createCrowBlackMaterial({ color: pal.plateColor })
      : new THREE.MeshStandardMaterial({ color: pal.plateColor, roughness: 0.75, metalness: 0.12 });
    const wellMesh = new THREE.Mesh(wellGeo, wellMat);
    wellMesh.position.set(0, caseH + 0.001, 0);
    wellMesh.receiveShadow = true;
    this.keyboardTiltGroup.add(wellMesh);

    // 3. Whisper-thin designer accent bar on front bezel
    if (!isMac) {
      const stripGeo = new RoundedBoxGeometry(this.boardWidth * 0.22, 0.018, 0.018, 2, 0.008);
      const stripMat = new THREE.MeshStandardMaterial({
        color: pal.accentStrip,
        roughness: 0.65,
        metalness: 0.0,
      });
      const stripMesh = new THREE.Mesh(stripGeo, stripMat);
      stripMesh.position.set(0, caseH * 0.52, -this.boardDepth * 0.5 + 0.005);
      this.keyboardTiltGroup.add(stripMesh);
    }

    // 4. Sculpted rounded-bevel PBT keycaps + crisp flush medium-weight top legends!
    const gap = isMac ? 0.015 : 0.017;
    const capH = isMac ? 0.016 : this.layoutId === '108' ? 0.048
      : this.layoutId === '98' || this.layoutId === '87' ? 0.052 : 0.056;
    const originX = -innerW * 0.5;
    const originZ = -innerD * 0.5;

    for (const k of spec.keys) {
      const kw = Math.max(0.055, k.w * u - gap);
      const kd = Math.max(0.055, k.h * u - gap);
      const cx = originX + (k.u + k.w * 0.5) * u;
      const cz = originZ + (k.v + k.h * 0.5) * u;

      const { bg, fg } = this.getKeyColors(k.accent, pal, isMac);
      // Soft matte PBT keycaps (zero harsh white specular glare, crisp readable legends!)
      const bodyMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(bg),
        roughness: 0.92,
        metalness: 0.0,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
      });

      const keyGroup = new THREE.Group();
      const baseY = caseH + capH * 0.5 + 0.004;
      keyGroup.position.set(cx, baseY, cz);

      const capGeo = createSculptedKeycapGeometry(kw, capH, kd, isMac);
      const capMesh = new THREE.Mesh(capGeo, bodyMat);
      capMesh.userData.keyCode = k.code;
      capMesh.castShadow = true;
      capMesh.receiveShadow = true;
      keyGroup.add(capMesh);

      const legendTex = getKeycapLegendTexture(k.label, fg, k.accent === 'space', pal.primaryBg, k.w);
      if (legendTex) {
        const topScale = isMac ? 0.86 : 0.78;
        const decalGeo = new THREE.PlaneGeometry(kw * topScale, kd * topScale);
        decalGeo.rotateX(-Math.PI * 0.5);
        const decalMat = new THREE.MeshBasicMaterial({
          map: legendTex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        });
        const decal = new THREE.Mesh(decalGeo, decalMat);
        decal.userData.keyCode = k.code;
        // Sits cleanly ABOVE the keycap top surface so letters NEVER clip inside the dish rim!
        decal.position.y = capH * 0.5 + 0.0014;
        keyGroup.add(decal);
      }

      this.keyboardTiltGroup.add(keyGroup);
      this.keycaps.set(k.code, {
        spec: k,
        group: keyGroup,
        bodyMaterial: bodyMat,
        baseY,
        press: 0,
        targetPress: 0,
        capHeight: capH,
      });
    }

    this.keyboardTiltGroup.rotation.x = 0.06;
    this.keyboardTiltGroup.position.y = 0.015;
  }

  /**
   * Builds a minimalist Apple / Logitech Pebble ceramic 3D wireless mouse:
   * - Satin-ceramic low-profile sculpted dome (clearcoat specular roll-off!)
   * - Crisp ultra-thin T-seam line on top (zero chunky protruding plates or loud red LEDs!)
   * - Delicate slim scroll wheel nestled cleanly in a tiny recessed slot
   */
  private buildMouse(): void {
    const pal = this.activePalette;
    this.mouseMoveGroup.scale.setScalar(0.70);

    // Cloud-soft contact AO shadow right beneath the pebble mouse
    const mouseAo = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.82),
      new THREE.MeshBasicMaterial({
        map: getRoundAoTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      })
    );
    mouseAo.rotation.x = -Math.PI * 0.5;
    mouseAo.position.set(0, 0.002, 0);
    this.mouseMoveGroup.add(mouseAo);

    this.mouseBodyMat = new THREE.MeshStandardMaterial({
      color: pal.mouseBody,
      roughness: 0.88,
      metalness: 0.0,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
    });

    this.mouseSeamMat = new THREE.MeshBasicMaterial({
      map: getMouseSeamTexture(pal.mouseSeam),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    this.mouseWheelMat = new THREE.MeshStandardMaterial({
      color: pal.mouseWheel,
      roughness: 0.78,
      metalness: 0.0,
    });

    // Sleek low-profile sculpted ceramic pebble body
    const domeGeo = new THREE.SphereGeometry(0.255, 40, 26, 0, Math.PI * 2, 0, Math.PI * 0.50);
    domeGeo.scale(0.92, 0.64, 1.32);
    const domeMesh = new THREE.Mesh(domeGeo, this.mouseBodyMat);
    domeMesh.position.set(0, 0.024, 0);
    domeMesh.castShadow = true;
    domeMesh.receiveShadow = true;
    this.mouseTiltGroup.add(domeMesh);

    // Flush subtle lower ceramic bevel skirt
    const baseGeo = new THREE.CylinderGeometry(0.228, 0.214, 0.028, 36);
    baseGeo.scale(0.92, 1, 1.32);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0xd8dae2,
      roughness: 0.65,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.set(0, 0.014, 0);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    this.mouseTiltGroup.add(baseMesh);

    // Flush contoured top T-seam decal shell (exact minimal designer T-line like kurocat.org!)
    const seamGeo = new THREE.SphereGeometry(0.258, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.44);
    seamGeo.scale(0.92, 0.64, 1.32);
    // Planar top-down UVs so the T-seam maps razor-sharp across the dome without polar distortion!
    const sPos = seamGeo.attributes.position;
    const sUv = seamGeo.attributes.uv;
    for (let i = 0; i < sPos.count; i++) {
      const x = sPos.getX(i);
      const z = sPos.getZ(i);
      const u = x / (0.258 * 0.92 * 2) + 0.5;
      const v = 1 - (z / (0.258 * 1.32 * 2) + 0.5);
      sUv.setXY(i, u, v);
    }
    const seamMesh = new THREE.Mesh(seamGeo, this.mouseSeamMat);
    seamMesh.position.set(0, 0.025, 0);
    this.mouseTiltGroup.add(seamMesh);

    // Tiny recessed dark wheel well
    const slotGeo = new RoundedBoxGeometry(0.032, 0.014, 0.088, 2, 0.006);
    const slotMat = new THREE.MeshStandardMaterial({ color: 0x3b3e48, roughness: 0.8 });
    const slotMesh = new THREE.Mesh(slotGeo, slotMat);
    slotMesh.position.set(0, 0.166, -0.118);
    slotMesh.rotation.x = 0.24;
    this.mouseTiltGroup.add(slotMesh);

    // Refined slim chamfered scroll wheel
    const wheelGeo = new THREE.CylinderGeometry(0.030, 0.030, 0.020, 20);
    wheelGeo.rotateZ(Math.PI * 0.5);
    this.mouseWheel = new THREE.Mesh(wheelGeo, this.mouseWheelMat);
    this.mouseWheel.position.set(0, 0.168, -0.118);
    this.mouseWheel.castShadow = true;
    this.mouseTiltGroup.add(this.mouseWheel);
  }

  private applyMousePalette(): void {
    const pal = this.activePalette;
    this.mouseBodyMat.color.setHex(pal.mouseBody);
    this.mouseWheelMat.color.setHex(pal.mouseWheel);
    this.mouseSeamMat.map = getMouseSeamTexture(pal.mouseSeam);
    this.mouseSeamMat.needsUpdate = true;
  }

  private applyOrientation(): void {
    const facingMephisto = this.orientation === 'mephisto';
    this.keyboardPivot.rotation.y = facingMephisto ? Math.PI - 0.042 : -0.042;
    // KuroCat's desk center is offset toward the opposite side of the mouse.
    this.keyboardPivot.position.set(0.24, 0, -0.04 + this.boardDepth * 0.5);

    // Start with KuroCat's station, then preserve clearance for this layout's
    // actual chassis width and the pointer's inward travel.
    const referenceX = this.layoutId === '108' ? -1.46
      : this.layoutId === '98' || this.layoutId === '87' ? -1.32 : -1.16;
    const yaw = this.keyboardPivot.rotation.y;
    const keyboardLeft = this.keyboardPivot.position.x
      - Math.abs(Math.cos(yaw)) * this.boardWidth * 0.5
      - Math.abs(Math.sin(yaw)) * this.boardDepth * 0.5;
    const mouseHalfWidth = 0.19;
    const clearance = 0.045;
    const inwardTravel = 0.06;
    const mouseX = Math.min(referenceX, keyboardLeft - mouseHalfWidth - clearance - inwardTravel);
    this.mousePivot.position.set(mouseX, 0.015, this.keyboardPivot.position.z - 0.12);
    // Rotate the mouse toward the same user as the keyboard without changing sides.
    this.mousePivot.rotation.y = facingMephisto ? Math.PI - 0.10 : -0.10;

    this.deskPropAnchor.position.set(1.22, 0, -1.26);
    this.deskPropAnchor.scale.setScalar(1.52);

    this.root.updateMatrixWorld(true);
  }

  public getDeskSpan(): { width: number; centerX: number } {
    const yaw = this.keyboardPivot.rotation.y;
    const halfW = Math.abs(Math.cos(yaw)) * this.boardWidth * 0.5
      + Math.abs(Math.sin(yaw)) * this.boardDepth * 0.5;
    const kbLeft = this.keyboardPivot.position.x - halfW;
    const kbRight = this.keyboardPivot.position.x + halfW;
    const mx = this.mousePivot.position.x;
    const minX = Math.min(kbLeft, mx - 0.30);
    const maxX = Math.max(kbRight, mx + 0.25);
    return {
      width: maxX - minX,
      centerX: (minX + maxX) * 0.5,
    };
  }

  public getSettingsAnchorWorld(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    // Place near top edge of the keyboard on the side opposite the mouse so it never covers the mouse or lower corners.
    const mouseSide = this.getMouseViewerSide();
    const sideSign = mouseSide === 'left' ? 1 : -1;
    const anchorX = this.keyboardPivot.position.x + sideSign * (this.boardWidth * 0.5 - 0.04);
    const anchorZ = -0.04 - 0.04;
    return out.set(anchorX, 0.36, anchorZ);
  }

  public setKeyPressed(code: string, pressed: boolean): boolean {
    const runtime = this.keycaps.get(code);
    if (!runtime) return false;
    runtime.targetPress = pressed ? 1 : 0;
    return true;
  }

  /** Keys absent from a compact layout still get a visible nearby response. */
  public getVisualKeyCode(code: string): string {
    if (this.keycaps.has(code)) return code;
    const leftSide = /^(?:Key[A-GQ-TXZ]|Digit[1-5]|ShiftLeft|ControlLeft|AltLeft|MetaLeft|Tab|CapsLock|Escape)/.test(code);
    const fallback = leftSide ? 'KeyF' : 'KeyJ';
    return this.keycaps.has(fallback) ? fallback : (this.keycaps.keys().next().value ?? code);
  }

  public setMouseNormalized(nx: number, ny: number): void {
    const worldX = THREE.MathUtils.clamp(nx, -1, 1) * (nx > 0 ? 0.06 : 0.11);
    const worldZ = THREE.MathUtils.clamp(ny, -1, 1) * 0.07;
    const direction = this.orientation === 'mephisto' ? 1 : -1;
    this.mouseTargetX = worldX * direction;
    this.mouseTargetZ = worldZ * direction;
  }

  public setMouseClick(button: 'left' | 'right' | 'middle', pressed: boolean): void {
    if (button === 'left') {
      this.leftBtnTarget = pressed ? 1 : 0;
    } else if (button === 'right') {
      this.rightBtnTarget = pressed ? 1 : 0;
    } else if (button === 'middle' && pressed) {
      this.wheelSpinVel += 8;
    }
  }

  public spinMouseWheel(deltaY: number): void {
    this.wheelSpinVel += Math.sign(deltaY) * 10;
  }

  public getAvailableKeyCodes(): string[] {
    return Array.from(this.keycaps.keys());
  }

  public getKeyWorldTop(code: string, out = new THREE.Vector3()): THREE.Vector3 | null {
    const runtime = this.keycaps.get(code);
    if (!runtime) return null;
    this.root.updateMatrixWorld(true);
    out.set(0, runtime.capHeight * 0.5 + 0.010, 0);
    runtime.group.localToWorld(out);
    return out;
  }

  public getSpacebarDualTargets(): { left: THREE.Vector3; right: THREE.Vector3 } | null {
    const runtime = this.keycaps.get('Space');
    if (!runtime) return null;
    this.root.updateMatrixWorld(true);
    const localLeft = new THREE.Vector3(-0.24, runtime.capHeight * 0.5 + 0.010, 0);
    const localRight = new THREE.Vector3(0.24, runtime.capHeight * 0.5 + 0.010, 0);
    const p1 = runtime.group.localToWorld(localLeft);
    const p2 = runtime.group.localToWorld(localRight);
    return p1.x <= p2.x ? { left: p1, right: p2 } : { left: p2, right: p1 };
  }

  public getKeyViewerSide(code: string): 'left' | 'right' {
    const pos = this.getKeyWorldTop(code, this.tmpVec);
    if (!pos) return 'right';
    return pos.x < 0 ? 'left' : 'right';
  }

  public getKeyCodeAtRay(raycaster: THREE.Raycaster): string | null {
    if (!this.root.visible) return null;
    const hit = raycaster.intersectObject(this.keyboardTiltGroup, true)[0];
    if (!hit) return null;
    return typeof hit.object.userData.keyCode === 'string'
      ? hit.object.userData.keyCode : null;
  }

  public getMouseDomeWorldPoint(
    clickBias: 'none' | 'left' | 'right' = 'none',
    out = new THREE.Vector3()
  ): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    let lx = 0;
    let ly = 0.170;
    let lz = -0.04;
    if (clickBias === 'left') {
      lx = -0.075;
      ly = 0.165;
      lz = -0.12;
    } else if (clickBias === 'right') {
      lx = 0.075;
      ly = 0.165;
      lz = -0.12;
    }
    out.set(lx, ly, lz);
    this.mouseMoveGroup.localToWorld(out);
    return out;
  }

  public setDragSway(vx: number, vy: number): void {
    // Subtle, critically-damped inertia so the keyboard feels grounded without jittering.
    this.dragSwayXTarget = THREE.MathUtils.clamp(-vx * 0.000045, -0.055, 0.055);
    this.dragSwayYTarget = THREE.MathUtils.clamp(vy * 0.000025, -0.025, 0.025);
  }

  public update(dt: number): void {
    const swayAccX = 90 * (this.dragSwayXTarget - this.dragSwayX) - 22 * this.dragSwayVelX;
    const swayAccY = 90 * (this.dragSwayYTarget - this.dragSwayY) - 22 * this.dragSwayVelY;
    this.dragSwayVelX += swayAccX * dt;
    this.dragSwayVelY += swayAccY * dt;
    this.dragSwayX += this.dragSwayVelX * dt;
    this.dragSwayY += this.dragSwayVelY * dt;
    this.dragSwayXTarget *= Math.exp(-12 * dt);
    this.dragSwayYTarget *= Math.exp(-12 * dt);

    this.root.position.set(this.dragSwayX * 0.5, Math.max(-0.025, this.dragSwayY * 0.35), 0);
    this.root.rotation.set(
      THREE.MathUtils.clamp(this.dragSwayY * 0.14, -0.025, 0.025),
      THREE.MathUtils.clamp(this.dragSwayX * 0.12, -0.03, 0.03),
      THREE.MathUtils.clamp(-this.dragSwayX * 0.2, -0.03, 0.03)
    );

    const pal = this.activePalette;
    const activeColor = new THREE.Color(pal.activeEmissive);

    // 1. Animate sculpted PBT keycaps spring travel & gentle active glow
    const pressLerp = 1 - Math.exp(-34 * dt);
    const releaseLerp = 1 - Math.exp(-16 * dt);
    const travel = this.layoutId === 'macbook' ? 0.010 : 0.024;

    for (const k of this.keycaps.values()) {
      const rate = k.targetPress > k.press ? pressLerp : releaseLerp;
      k.press += (k.targetPress - k.press) * rate;
      if (Math.abs(k.press) < 0.001 && k.targetPress === 0) k.press = 0;

      k.group.position.y = k.baseY - k.press * travel;
      k.bodyMaterial.emissive.copy(activeColor);
      k.bodyMaterial.emissiveIntensity = k.press * 0.38;
    }

    // 2. Smooth ceramic pebble mouse glide + subtle tactile click tilt
    const mouseLerp = 1 - Math.exp(-15 * dt);
    this.mouseCurX += (this.mouseTargetX - this.mouseCurX) * mouseLerp;
    this.mouseCurZ += (this.mouseTargetZ - this.mouseCurZ) * mouseLerp;
    this.mouseMoveGroup.position.set(this.mouseCurX, 0, this.mouseCurZ);
    this.mouseMoveGroup.rotation.y = 0;

    const btnLerp = 1 - Math.exp(-32 * dt);
    this.leftBtnPress += (this.leftBtnTarget - this.leftBtnPress) * btnLerp;
    this.rightBtnPress += (this.rightBtnTarget - this.rightBtnPress) * btnLerp;

    const totalClick = Math.max(this.leftBtnPress, this.rightBtnPress);
    this.mouseTiltGroup.rotation.x = totalClick * 0.06;
    this.mouseTiltGroup.rotation.z = (this.leftBtnPress - this.rightBtnPress) * 0.065;
    this.mouseTiltGroup.position.y = -totalClick * 0.008;
    this.mouseBodyMat.emissive.copy(activeColor);
    this.mouseBodyMat.emissiveIntensity = totalClick * 0.14;

    if (Math.abs(this.wheelSpinVel) > 0.05) {
      this.mouseWheel.rotation.x += this.wheelSpinVel * dt;
      this.wheelSpinVel *= Math.exp(-8 * dt);
    }
  }
}
