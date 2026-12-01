import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  BehaviorState3D,
  CanvasTheme,
  EyeStyle3D,
  KeyboardLayoutId,
  KeyboardOrientation,
  KeycapThemeId,
  PeckMode,
} from '../types';
import { formatKeyBubbleLabel, normalizeKeyCode3D } from './keyboardData';
import { KeyboardMouse3D } from './KeyboardMouse3D';
import { MephistoCharacter3D } from './MephistoCharacter3D';
import type { WingPoseMode } from './WingMesh3D';

export interface SceneCallbacks {
  onKeyBubble?: (label: string, screenX: number, screenY: number) => void;
  onSpeak?: (text: string, durationMs?: number) => void;
  onStats?: (totalKeys: number, apm: number) => void;
}

interface WingControllerState {
  curTip: THREE.Vector3;
  targetTip: THREE.Vector3;
  mode: WingPoseMode;
  holdTimer: number;
  strikePhase: number; // 1 -> 0 downward strike impulse
}

interface FeatherParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  swayPhase: number;
  life: number;
  maxLife: number;
}

interface MoodSpriteParticle {
  sprite: THREE.Sprite;
  velY: number;
  swayPhase: number;
  life: number;
  maxLife: number;
}

const CAW_QUOTES = [
  '嘎！（监工中）',
  '就这？敲快点。',
  '秦彻让你注意休息。',
  '别偷懒，我在盯着你。',
  '优雅，太优雅了。',
  '红宝石归我，Bug 归你。',
  '嗯？在干嘛呢。',
];

const PET_QUOTES = [
  '舒服~ 别停。',
  '哼，看在你手劲还行的份上……',
  '再摸头羽毛要乱了！嘎！',
  '勉强给你摸两下。',
];

// Slightly lower, hero-forward studio camera angle matching the 4 reference screenshots so Mephisto looks big & chubby!
const DEFAULT_CAM_DIR = new THREE.Vector3(0.0, 0.42, 0.908).normalize();
const DEFAULT_CAM_TARGET_BASE = new THREE.Vector3(0.0, 0.86, 0.02);

function createGlyphTexture(glyph: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.font = '700 84px "Segoe UI", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.strokeText(glyph, 64, 66);
  ctx.fillStyle = color;
  ctx.fillText(glyph, 64, 66);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0.0, 'rgba(20, 24, 38, 0.34)');
  grad.addColorStop(0.45, 'rgba(20, 24, 38, 0.14)');
  grad.addColorStop(0.78, 'rgba(20, 24, 38, 0.03)');
  grad.addColorStop(1.0, 'rgba(20, 24, 38, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createFeatherGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.11, 10, 8);
  geo.scale(0.38, 0.09, 1.35);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    // Gentle curved crow feather arch
    pos.setY(i, pos.getY(i) + Math.cos(z * 6.5) * 0.025);
  }
  geo.computeVertexNormals();
  return geo;
}

export class MephistoScene3D {
  private readonly container: HTMLElement;
  private readonly callbacks: SceneCallbacks;

  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;

  private readonly peripherals = new KeyboardMouse3D();
  private readonly character = new MephistoCharacter3D();
  private readonly shadowPlane: THREE.Mesh;
  private readonly shadowMat: THREE.ShadowMaterial;
  private readonly contactShadowGroup = new THREE.Group();
  private readonly contactShadowMat: THREE.MeshBasicMaterial;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly envTexture: THREE.Texture;

  private readonly leftWingState: WingControllerState;
  private readonly rightWingState: WingControllerState;

  // State & settings
  private canvasTheme: CanvasTheme = 'light';
  private transparentMode = false;
  private privacyMode = false;
  private showKeyBubbles = true;
  private peckMode: PeckMode = 'nearby';
  private customPeckKeys: string[] = ['Space', 'Enter', 'Backspace'];
  private autoDemo = false;

  // Smart handoff: while mouse was active in last 1.5s, mouse-side wing stays on mouse!
  private mouseActiveTimer = 0;
  private lastMouseNx = 0;
  private lastMouseNy = 0;
  private activeMouseClick: 'none' | 'left' | 'right' = 'none';
  private pressedKeys = new Set<string>();
  private totalKeys = 0;
  private keyTimestamps: number[] = [];

  // Demo choreography
  private demoTimer = 0.4;
  private demoPhase: 'type' | 'mouse' = 'type';
  private demoPhaseTimer = 3.2;
  private demoCursorAngle = 0;
  private demoKeyIndex = 0;

  // Smooth camera reset & responsive auto-framing
  private resettingCamera = false;
  private userHasOrbited = false;
  private readonly idealCamPos = new THREE.Vector3(0.0, 3.2, 5.4);
  private readonly idealCamTarget = new THREE.Vector3(0.0, 0.78, 0.04);

  // Raycasting for petting & double-click caw
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private lastPetPointerX = 0;
  private lastPetPointerY = 0;
  private petParticleCooldown = 0;
  private petQuoteCooldown = 0;
  private isPointerDown = false;

  // 3D particles
  private readonly featherGeo = createFeatherGeometry();
  private readonly featherMat = new THREE.MeshStandardMaterial({
    color: 0x2a2b33,
    roughness: 0.78,
    metalness: 0.0,
    transparent: true,
    opacity: 1,
  });
  private readonly heartTex = createGlyphTexture('♥', '#f05d7b');
  private readonly noteTex = createGlyphTexture('♪', '#4ea8e8');
  private readonly feathers: FeatherParticle[] = [];
  private readonly moodSprites: MoodSpriteParticle[] = [];

  private rafId: number | null = null;
  private lastFrameMs = performance.now();
  private disposed = false;
  private paused = false;

  private readonly tmpVec = new THREE.Vector3();
  private readonly resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: SceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);

    this.camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 40);
    this.computeIdealCamera();
    this.camera.position.copy(this.idealCamPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Neutral (Khronos PBR Neutral) keeps keycap whites & ruby faithful while rolling off highlights
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = 'mephisto-3d-canvas';
    container.appendChild(this.renderer.domElement);

    // Soft studio IBL: gives the velvet sheen & satin beak believable reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.55;

    // 360° smooth orbit controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.idealCamTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.enablePan = false;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 9.5;
    this.controls.minPolarAngle = 0.2;
    this.controls.maxPolarAngle = Math.PI * 0.492;
    this.controls.autoRotateSpeed = 2.6;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.resettingCamera = false;
      this.userHasOrbited = true;
    });

    // Directional studio lighting: low ambient + strong key so forms get a clear lit / shadow side,
    // plus a cool back rim that traces the dark velvet silhouette (kurocat look)
    this.hemiLight = new THREE.HemisphereLight(0xf4f6ff, 0x9a9eab, 0.55);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfffaf2, 2.1);
    this.keyLight.position.set(2.4, 6.8, 3.6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 18;
    const d = 3.6;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.02;
    this.keyLight.shadow.radius = 7;
    this.scene.add(this.keyLight);

    const fillLight = new THREE.DirectionalLight(0xe6ecfa, 0.45);
    fillLight.position.set(-4.0, 2.4, 2.6);
    this.scene.add(fillLight);

    this.rimLight = new THREE.DirectionalLight(0xdfe6ff, 1.6);
    this.rimLight.position.set(-1.8, 3.2, -4.6);
    this.scene.add(this.rimLight);

    // Ultra-soft directional shadow plane + feathered ground Ambient Occlusion contact shadows
    this.shadowMat = new THREE.ShadowMaterial({ opacity: 0.085 });
    this.shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), this.shadowMat);
    this.shadowPlane.rotation.x = -Math.PI * 0.5;
    this.shadowPlane.position.y = 0;
    this.shadowPlane.receiveShadow = true;
    this.scene.add(this.shadowPlane);

    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: createSoftContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.68,
    });
    const crowAo = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.05), this.contactShadowMat);
    crowAo.rotation.x = -Math.PI * 0.5;
    crowAo.position.set(0, 0.002, -0.56);
    this.contactShadowGroup.add(crowAo);
    this.scene.add(this.contactShadowGroup);

    // Add 3D character, dynamic wings, and 3D keyboard + mouse
    this.scene.add(this.peripherals.root);
    this.scene.add(this.character.root);
    this.scene.add(this.character.leftWing.mesh);
    this.scene.add(this.character.rightWing.mesh);

    // Initialize both wings tucked at resting anchors (wing only goes onto mouse when mouse is active!)
    const initMouseSide = this.peripherals.getMouseViewerSide();
    this.character.setIdleMouseSide(initMouseSide, true);
    const initL = this.character.getRestWingTipWorld('left');
    const initR = this.character.getRestWingTipWorld('right');
    this.leftWingState = {
      curTip: initL.clone(),
      targetTip: initL.clone(),
      mode: 'rest',
      holdTimer: 0,
      strikePhase: 0,
    };
    this.rightWingState = {
      curTip: initR.clone(),
      targetTip: initR.clone(),
      mode: 'rest',
      holdTimer: 0,
      strikePhase: 0,
    };

    this.applyCanvasAppearance();
    this.bindCanvasInteractions();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  private bindCanvasInteractions(): void {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', () => {
      this.isPointerDown = true;
    });

    window.addEventListener('pointerup', () => {
      this.isPointerDown = false;
    });

    dom.addEventListener('pointermove', (e) => {
      if (this.paused || this.isPointerDown) return;

      const rect = dom.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObject(this.character.headHitMesh, false);
      if (hits.length > 0 && !this.privacyMode) {
        const moveDist = Math.hypot(
          e.clientX - this.lastPetPointerX,
          e.clientY - this.lastPetPointerY
        );
        if (moveDist > 2 && moveDist < 120) {
          this.character.addPettingEnergy(Math.min(0.28, moveDist * 0.012));
          dom.style.cursor = 'pointer';
          if (this.petParticleCooldown <= 0) {
            this.spawnMoodSprite();
            this.petParticleCooldown = 0.24;
          }
          if (this.petQuoteCooldown <= 0 && this.character.isBeingPetted()) {
            const q = PET_QUOTES[Math.floor(Math.random() * PET_QUOTES.length)];
            this.callbacks.onSpeak?.(q, 2200);
            this.petQuoteCooldown = 4.5;
          }
        }
      } else {
        dom.style.cursor = '';
      }

      this.lastPetPointerX = e.clientX;
      this.lastPetPointerY = e.clientY;
    });

    dom.addEventListener('dblclick', (e) => {
      if (this.paused) return;
      const rect = dom.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(
        [this.character.headHitMesh, this.character.bodyHitMesh],
        false
      );
      if (hits.length > 0) {
        this.triggerCaw();
      } else {
        this.resetCamera();
      }
    });
  }

  public triggerCaw(customText?: string, durationMs = 2500): void {
    this.character.triggerCaw(0.75);
    this.spawnFeathers(6);
    const quote = customText ?? CAW_QUOTES[Math.floor(Math.random() * CAW_QUOTES.length)];
    this.callbacks.onSpeak?.(quote, durationMs);
  }

  public triggerPetBurst(): void {
    this.character.addPettingEnergy(1.1);
    this.character.triggerBounce(1.8);
    this.spawnMoodSprite();
    this.spawnMoodSprite();
    const q = PET_QUOTES[Math.floor(Math.random() * PET_QUOTES.length)];
    this.callbacks.onSpeak?.(q, 2200);
  }

  private computeIdealCamera(): void {
    const span = this.peripherals.getDeskSpan();
    const aspect = Math.max(0.55, this.camera.aspect);
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanHalfV = Math.tan(vFovRad * 0.5);
    const tanHalfH = tanHalfV * aspect;

    // Frame big heroic Mephisto (1.28x) + compact keyboard + cute pebble mouse cleanly at every aspect ratio!
    const desiredHalfW = span.width * 0.52 + 0.22;
    const desiredHalfH = 1.54;
    const distForW = desiredHalfW / tanHalfH;
    const distForH = desiredHalfH / tanHalfV;
    const dist = Math.max(4.75, distForW + 0.32, distForH + 0.24);

    this.idealCamTarget.set(
      span.centerX * 0.52,
      DEFAULT_CAM_TARGET_BASE.y,
      DEFAULT_CAM_TARGET_BASE.z
    );
    this.idealCamPos
      .copy(this.idealCamTarget)
      .addScaledVector(DEFAULT_CAM_DIR, dist);
  }

  public resetCamera(): void {
    this.userHasOrbited = false;
    this.computeIdealCamera();
    this.resettingCamera = true;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setCanvasTheme(theme: CanvasTheme): void {
    this.canvasTheme = theme;
    this.applyCanvasAppearance();
  }

  public setTransparentMode(transparent: boolean): void {
    this.transparentMode = transparent;
    this.applyCanvasAppearance();
  }

  private applyCanvasAppearance(): void {
    this.renderer.setClearColor(0x000000, 0);
    if (this.transparentMode) {
      this.shadowMat.opacity = 0.12;
      this.contactShadowMat.opacity = 0.55;
      this.hemiLight.intensity = 0.6;
      this.rimLight.intensity = 1.6;
    } else if (this.canvasTheme === 'light') {
      this.shadowMat.opacity = 0.12;
      this.contactShadowMat.opacity = 0.66;
      this.hemiLight.intensity = 0.55;
      this.rimLight.intensity = 1.6;
    } else {
      this.shadowMat.opacity = 0.24;
      this.contactShadowMat.opacity = 0.82;
      this.hemiLight.intensity = 0.6;
      this.rimLight.intensity = 2.2;
    }
  }

  public setKeyboardLayout(id: KeyboardLayoutId): void {
    this.peripherals.setLayout(id);
    this.computeIdealCamera();
    if (!this.userHasOrbited) {
      this.resettingCamera = true;
    }
  }

  public setKeyboardOrientation(orient: KeyboardOrientation): void {
    this.peripherals.setOrientation(orient);
    this.computeIdealCamera();
    if (!this.userHasOrbited) {
      this.resettingCamera = true;
    }
  }

  public setKeycapTheme(theme: KeycapThemeId): void {
    this.peripherals.setTheme(theme);
  }

  public setPrivacyMode(enabled: boolean): void {
    this.privacyMode = enabled;
    this.character.setFaceMood(enabled ? 'privacy' : 'aloof');
    if (enabled) {
      this.leftWingState.holdTimer = 0;
      this.rightWingState.holdTimer = 0;
    }
  }

  public setShowKeyBubbles(show: boolean): void {
    this.showKeyBubbles = show;
  }

  public setEyeStyle(style: EyeStyle3D): void {
    this.character.setEyeStyle(style);
  }

  public setPupilRoundness(value: number): void {
    this.character.setPupilRoundness(value);
  }

  public setPreviewBehavior(state: BehaviorState3D, instant = false): void {
    this.character.setBehaviorState(state, instant);
    this.peripherals.setKeyPressed('KeyF', state === 'work');
    if (state === 'work') {
      const kPos = this.peripherals.getKeyWorldTop('KeyF', new THREE.Vector3());
      if (kPos) {
        this.rightWingState.mode = 'type';
        this.rightWingState.targetTip.copy(kPos).add(new THREE.Vector3(0, 0.032, 0));
        this.rightWingState.holdTimer = instant ? 999 : 2.5;
        if (instant) this.rightWingState.curTip.copy(this.rightWingState.targetTip);
      }
    } else {
      this.leftWingState.holdTimer = 0;
      this.rightWingState.holdTimer = 0;
    }

    if (instant) {
      this.peripherals.update(0.2);
      this.character.update(0.016);
      this.updateWings(1.0);
      this.updateWings(1.0);
    }
  }

  /**
   * Renders crisp studio portrait PNG data URLs for all 8 candidate behavior states
   * from an identical close-up camera angle so they can be compared side-by-side.
   */
  public renderLookbookSnapshots(
    states: BehaviorState3D[]
  ): Record<BehaviorState3D, string> {
    const prevState = this.character.getBehaviorState();
    const prevW = Math.max(1, this.container.clientWidth);
    const prevH = Math.max(1, this.container.clientHeight);

    const snapW = 800;
    const snapH = 640;
    const snapCam = new THREE.PerspectiveCamera(32, snapW / snapH, 0.1, 40);
    const target = new THREE.Vector3(0.0, 1.02, -0.08);
    snapCam.position.set(0.0, 2.76, 4.48);
    snapCam.lookAt(target);

    const prevPr = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(snapW, snapH, false);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = snapW;
    outCanvas.height = snapH;
    const ctx = outCanvas.getContext('2d')!;

    const results = {} as Record<BehaviorState3D, string>;
    for (const st of states) {
      if (st === 'grabbed') {
        target.set(0.0, 1.30, -0.10);
        snapCam.position.set(0.0, 3.08, 4.86);
      } else {
        target.set(0.0, 1.02, -0.08);
        snapCam.position.set(0.0, 2.76, 4.48);
      }
      snapCam.lookAt(target);

      this.setPreviewBehavior(st, true);
      this.renderer.render(this.scene, snapCam);

      const grad = ctx.createRadialGradient(
        snapW * 0.5,
        snapH * 0.38,
        20,
        snapW * 0.5,
        snapH * 0.48,
        snapW * 0.65
      );
      grad.addColorStop(0, '#f4f6fa');
      grad.addColorStop(0.58, '#e6e9f1');
      grad.addColorStop(1, '#d6dbe6');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, snapW, snapH);
      ctx.drawImage(this.renderer.domElement, 0, 0, snapW, snapH);

      results[st] = outCanvas.toDataURL('image/png');
    }

    // Restore live viewport & state cleanly
    this.peripherals.setKeyPressed('KeyF', false);
    this.renderer.setPixelRatio(prevPr);
    this.renderer.setSize(prevW, prevH);
    this.setPreviewBehavior(prevState, true);
    this.renderer.render(this.scene, this.camera);

    return results;
  }

  public setPeckMode(mode: PeckMode): void {
    this.peckMode = mode;
  }

  public setCustomPeckKeys(keys: string[]): void {
    this.customPeckKeys = keys.slice(0, 3);
  }

  /** Directly triggers a beak-peck demo animation on a given key (default Space/Enter or first custom key) */
  public triggerDemoPeck(preferredCode?: string): void {
    const code =
      preferredCode ??
      (this.peckMode === 'custom' && this.customPeckKeys.length > 0
        ? this.customPeckKeys[0]
        : 'Space');
    const keyPos = this.peripherals.getKeyWorldTop(code, new THREE.Vector3());
    if (!keyPos) return;
    this.peripherals.setKeyPressed(code, true);
    this.character.setBodyScoot(keyPos.x * 0.6);
    this.character.triggerBeakPeck(keyPos);
    if (this.showKeyBubbles && !this.privacyMode && !this.paused) {
      this.emitProjectedKeyBubble(code, keyPos);
    }
    window.setTimeout(() => this.peripherals.setKeyPressed(code, false), 160);
  }

  public setAutoDemo(enabled: boolean): void {
    this.autoDemo = enabled;
    this.demoPhase = 'type';
    this.demoPhaseTimer = 3.6;
    this.demoTimer = 0.12;
    if (enabled) {
      this.mouseActiveTimer = 0; // immediately showcase dual-wing typing!
    }
  }

  public setAutoRotate(enabled: boolean): void {
    this.controls.autoRotate = enabled;
  }

  public handleKey(rawCode: string, pressed: boolean): void {
    const code = normalizeKeyCode3D(rawCode);
    this.peripherals.setKeyPressed(code, pressed);

    if (!pressed) {
      this.pressedKeys.delete(code);
      return;
    }

    this.pressedKeys.add(code);
    const now = Date.now();
    this.totalKeys += 1;
    this.keyTimestamps.push(now);
    const apm = this.computeAPM(now);
    this.callbacks.onStats?.(this.totalKeys, apm);

    if (this.privacyMode) return;

    const keyPos = this.peripherals.getKeyWorldTop(code, new THREE.Vector3());
    if (!keyPos) return;

    // Emit crisp floating keycap bubble right over the pressed 3D keycap!
    if (this.showKeyBubbles && !this.paused) {
      this.emitProjectedKeyBubble(code, keyPos);
    }

    // Decide whether Mephisto pecks this key with his beak (EXCLUSIVE: pecked keys use beak ONLY, wings handle the rest!)
    let useBeakOnly = false;
    if (this.peckMode === 'custom') {
      useBeakOnly = this.customPeckKeys.includes(code);
    } else if (this.peckMode === 'nearby') {
      // Check if the pressed key sits close to Mephisto's current horizontal stance
      const birdX = this.character.getCurrentWorldX();
      const horizDist = Math.abs(keyPos.x - birdX);
      const isNearby = horizDist <= 0.72;
      if (isNearby) {
        const chance = code === 'Space' || code === 'Enter' || code === 'NumpadEnter' ? 0.72 : 0.52;
        useBeakOnly = Math.random() < chance;
      }
    }

    if (useBeakOnly) {
      this.character.setBodyScoot(keyPos.x * 0.75);
      this.character.triggerBeakPeck(keyPos);
      return;
    }

    // Smart Wing Dispatch (all non-pecked keys use wings!):
    // - If mouse was active in last 1.5s, keep mouse-side wing gracefully holding mouse & type with the other wing!
    // - Otherwise, both wings type symmetrically (and Spacebar triggers a juicy double-wing slam!).
    const mouseSide = this.peripherals.getMouseViewerSide();
    const mouseBusy = this.mouseActiveTimer > 0;

    if (code === 'Space' && !mouseBusy) {
      const dual = this.peripherals.getSpacebarDualTargets();
      if (dual) {
        this.strikeWing('left', dual.left);
        this.strikeWing('right', dual.right);
        this.character.triggerBounce(2.1);
        this.character.setBodyScoot(0);
        return;
      }
    }

    let chosenSide: 'left' | 'right';
    if (mouseBusy) {
      chosenSide = mouseSide === 'left' ? 'right' : 'left';
    } else {
      chosenSide = this.peripherals.getKeyViewerSide(code);
    }

    this.strikeWing(chosenSide, keyPos);
    this.character.setBodyScoot(keyPos.x);
    if (code === 'Space' || code === 'Enter') {
      this.character.triggerBounce(1.65);
    }
  }

  private strikeWing(side: 'left' | 'right', worldTarget: THREE.Vector3): void {
    const st = side === 'left' ? this.leftWingState : this.rightWingState;
    st.targetTip.copy(worldTarget);
    // Tiny vertical lift above cap top so underside presses flush without z-fighting
    st.targetTip.y += 0.032;
    st.mode = 'type';
    st.holdTimer = 0.56;
    st.strikePhase = 1.0;
  }

  public handleMouseMove(nx: number, ny: number): void {
    if (Math.abs(nx - this.lastMouseNx) < 0.0005 && Math.abs(ny - this.lastMouseNy) < 0.0005) {
      return;
    }
    this.lastMouseNx = nx;
    this.lastMouseNy = ny;

    if (!this.privacyMode) {
      this.character.setGazeTarget(nx, ny);
      this.peripherals.setMouseNormalized(nx, ny);
      this.mouseActiveTimer = 1.5;
    }
  }

  public handleMouseClick(button: 'left' | 'right' | 'middle', pressed: boolean): void {
    this.peripherals.setMouseClick(button, pressed);
    if (this.privacyMode) return;
    if (pressed) {
      this.mouseActiveTimer = 1.5;
      this.activeMouseClick = button === 'middle' ? 'none' : button;
      const mouseSide = this.peripherals.getMouseViewerSide();
      const st = mouseSide === 'left' ? this.leftWingState : this.rightWingState;
      st.strikePhase = 0.55;
    } else if (button === this.activeMouseClick) {
      this.activeMouseClick = 'none';
    }
  }

  public handleMouseWheel(deltaY: number): void {
    this.peripherals.spinMouseWheel(deltaY);
    if (!this.privacyMode) {
      this.mouseActiveTimer = 1.5;
    }
  }

  private emitProjectedKeyBubble(code: string, keyWorldPos: THREE.Vector3): void {
    const label = formatKeyBubbleLabel(code);
    this.tmpVec.copy(keyWorldPos);
    this.tmpVec.y += 0.28;
    this.tmpVec.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const sx = (this.tmpVec.x * 0.5 + 0.5) * rect.width;
    const sy = (-this.tmpVec.y * 0.5 + 0.5) * rect.height;
    this.callbacks.onKeyBubble?.(label, sx, sy);
  }

  private spawnFeathers(count: number): void {
    const headPos = this.character.getHeadTopWorld();
    for (let i = 0; i < count; i++) {
      const mat = this.featherMat.clone();
      const mesh = new THREE.Mesh(this.featherGeo, mat);
      mesh.position.set(
        headPos.x + (Math.random() - 0.5) * 0.9,
        headPos.y - 0.15 + Math.random() * 0.25,
        headPos.z + (Math.random() - 0.5) * 0.6
      );
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      this.scene.add(mesh);
      this.feathers.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.15,
          0.9 + Math.random() * 0.85,
          (Math.random() - 0.5) * 0.9
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 6,
          (Math.random() - 0.5) * 6,
          (Math.random() - 0.5) * 6
        ),
        swayPhase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 1.5 + Math.random() * 0.6,
      });
    }
  }

  private spawnMoodSprite(): void {
    const headPos = this.character.getHeadTopWorld();
    const isHeart = Math.random() < 0.55;
    const mat = new THREE.SpriteMaterial({
      map: isHeart ? this.heartTex : this.noteTex,
      transparent: true,
      opacity: 1,
      depthTest: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(
      headPos.x + (Math.random() - 0.5) * 0.8,
      headPos.y + 0.05,
      headPos.z + (Math.random() - 0.5) * 0.35
    );
    const s = 0.26 + Math.random() * 0.08;
    sprite.scale.set(s, s, 1);
    this.scene.add(sprite);
    this.moodSprites.push({
      sprite,
      velY: 0.65 + Math.random() * 0.3,
      swayPhase: Math.random() * Math.PI * 2,
      life: 0,
      maxLife: 1.15,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = this.feathers.length - 1; i >= 0; i--) {
      const f = this.feathers[i];
      f.life += dt;
      if (f.life >= f.maxLife) {
        this.scene.remove(f.mesh);
        (f.mesh.material as THREE.Material).dispose();
        this.feathers.splice(i, 1);
        continue;
      }
      f.swayPhase += dt * 5.2;
      f.vel.y -= 2.4 * dt;
      // Air resistance flutter
      f.vel.y = Math.max(f.vel.y, -0.55);
      f.mesh.position.x += (f.vel.x + Math.sin(f.swayPhase) * 0.45) * dt;
      f.mesh.position.y += f.vel.y * dt;
      f.mesh.position.z += f.vel.z * dt;
      f.vel.x *= Math.exp(-2.2 * dt);
      f.vel.z *= Math.exp(-2.2 * dt);

      f.mesh.rotation.x += f.rotVel.x * dt;
      f.mesh.rotation.y += f.rotVel.y * dt;
      f.mesh.rotation.z += f.rotVel.z * dt;

      const fade = 1 - Math.max(0, (f.life - f.maxLife * 0.6) / (f.maxLife * 0.4));
      (f.mesh.material as THREE.MeshStandardMaterial).opacity = fade;
    }

    for (let i = this.moodSprites.length - 1; i >= 0; i--) {
      const sp = this.moodSprites[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.scene.remove(sp.sprite);
        sp.sprite.material.dispose();
        this.moodSprites.splice(i, 1);
        continue;
      }
      sp.swayPhase += dt * 4.5;
      sp.sprite.position.y += sp.velY * dt;
      sp.sprite.position.x += Math.sin(sp.swayPhase) * 0.18 * dt;
      const t = sp.life / sp.maxLife;
      sp.sprite.material.opacity = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
    }
  }

  private updateAutoDemo(dt: number): void {
    if (!this.autoDemo || this.privacyMode) return;

    this.demoPhaseTimer -= dt;
    if (this.demoPhaseTimer <= 0) {
      this.demoPhase = this.demoPhase === 'type' ? 'mouse' : 'type';
      this.demoPhaseTimer = this.demoPhase === 'type' ? 3.8 : 2.6;
      if (this.demoPhase === 'type') {
        this.mouseActiveTimer = 0;
      }
    }

    if (this.demoPhase === 'mouse') {
      this.demoCursorAngle += dt * 2.3;
      const nx = Math.sin(this.demoCursorAngle) * 0.78;
      const ny = Math.cos(this.demoCursorAngle * 1.4) * 0.65;
      this.handleMouseMove(nx, ny);
      this.demoTimer -= dt;
      if (this.demoTimer <= 0) {
        const btn = Math.random() < 0.7 ? 'left' : 'right';
        this.handleMouseClick(btn, true);
        window.setTimeout(() => this.handleMouseClick(btn, false), 110);
        // Also tap an occasional hotkey while moving mouse to show smart handoff!
        if (Math.random() < 0.45) {
          const hotkeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'KeyF'];
          const k = hotkeys[Math.floor(Math.random() * hotkeys.length)];
          this.handleKey(k, true);
          window.setTimeout(() => this.handleKey(k, false), 110);
        }
        this.demoTimer = 0.55;
      }
    } else {
      this.demoTimer -= dt;
      if (this.demoTimer <= 0) {
        const demoSequence = [
          'KeyM',
          'KeyE',
          'KeyP',
          'KeyH',
          'KeyI',
          'KeyS',
          'KeyT',
          'KeyO',
          'Space',
          'KeyC',
          'KeyB',
          'KeyF',
          'KeyN',
          'Enter',
          'KeyQ',
          'KeyW',
          'KeyR',
          'KeyY',
          'KeyU',
          'KeyL',
          'Space',
        ];
        const available = this.peripherals.getAvailableKeyCodes();
        let code = demoSequence[this.demoKeyIndex % demoSequence.length];
        if (!available.includes(code)) {
          code = available[Math.floor(Math.random() * available.length)];
        }
        this.demoKeyIndex += 1;
        this.handleKey(code, true);
        window.setTimeout(() => this.handleKey(code, false), 115);
        this.demoTimer = 0.16 + Math.random() * 0.14;
      }
    }
  }

  private updateWings(dt: number): void {
    const mouseSide = this.peripherals.getMouseViewerSide();
    this.character.setIdleMouseSide(mouseSide, !this.privacyMode);
    if (this.mouseActiveTimer > 0) {
      this.mouseActiveTimer = Math.max(0, this.mouseActiveTimer - dt);
    }

    const updateOne = (side: 'left' | 'right', st: WingControllerState) => {
      if (this.privacyMode) {
        // Raise BOTH wings around the collar to snugly cover BOTH eyes (🙈 没眼看!)
        st.mode = 'privacy';
        this.character.getPrivacyWingTipWorld(side, st.targetTip);
        st.strikePhase = 0;
      } else if (this.character.getBehaviorState() === 'grabbed') {
        st.mode = 'type';
        this.character.getGrabWingTipWorld(side, st.targetTip);
        st.strikePhase = 0;
      } else if (this.character.getBehaviorState() === 'sing') {
        st.mode = 'type';
        this.character.getSingWingTipWorld(side, st.targetTip);
        st.strikePhase = 0;
      } else {
        if (st.holdTimer > 0) {
          st.holdTimer = Math.max(0, st.holdTimer - dt);
        }

        // Only drape mouse-side wing onto the 3D mouse dome while mouse is actively moving/clicking!
        if (this.mouseActiveTimer > 0 && side === mouseSide) {
          st.mode = 'mouse';
          this.peripherals.getMouseDomeWorldPoint(this.activeMouseClick, st.targetTip);
          st.targetTip.y += 0.024;
        } else if (st.holdTimer <= 0 && this.pressedKeys.size === 0) {
          st.mode = 'rest';
          this.character.getRestWingTipWorld(side, st.targetTip);
        }
      }

      if (st.strikePhase > 0) {
        st.strikePhase = Math.max(0, st.strikePhase - dt * 6.5);
      }

      // Snappy lerp when striking keys or tracking mouse, silky ease when returning to rest
      const followSpeed = st.mode === 'type' ? 28 : st.mode === 'mouse' ? 18 : 9;
      const alpha = 1 - Math.exp(-followSpeed * dt);
      st.curTip.lerp(st.targetTip, alpha);

      // Rhythmic downward press dip & arched flight envelope
      const strikeArch =
        st.mode === 'type'
          ? Math.sin(st.strikePhase * Math.PI) * 0.24
          : st.mode === 'mouse'
          ? 0.025
          : 0.0;

      const tipWithTap = this.tmpVec.copy(st.curTip);
      if (st.mode === 'type') {
        tipWithTap.y += Math.sin(st.strikePhase * Math.PI) * 0.055 - (1 - st.strikePhase) * 0.012;
      } else if (st.mode === 'mouse' && this.activeMouseClick !== 'none') {
        tipWithTap.y -= 0.020;
      }

      this.character.updateWing(side, tipWithTap, st.mode, strikeArch, dt);
    };

    updateOne('left', this.leftWingState);
    updateOne('right', this.rightWingState);

    // Smoothly reset gaze & mouse offset when idle, while keeping natural asymmetrical stance toward mouse!
    if (this.mouseActiveTimer <= 0) {
      this.character.setGazeTarget(0, 0);
      this.peripherals.setMouseNormalized(0, 0);
    }

    if (
      this.privacyMode ||
      (this.leftWingState.mode === 'rest' && this.rightWingState.mode === 'rest')
    ) {
      this.character.setBodyScoot(0);
    } else if (this.mouseActiveTimer > 0 && this.pressedKeys.size === 0) {
      const mPos = this.peripherals.getMouseDomeWorldPoint('none', this.tmpVec);
      this.character.setBodyScoot(mPos.x * 0.85);
    }
  }

  private computeAPM(now: number): number {
    const windowMs = 3000;
    this.keyTimestamps = this.keyTimestamps.filter((t) => now - t <= windowMs);
    return Math.round((this.keyTimestamps.length / windowMs) * 60000);
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.computeIdealCamera();
    if (!this.userHasOrbited) {
      this.camera.position.copy(this.idealCamPos);
      this.controls.target.copy(this.idealCamTarget);
      this.controls.update();
    }
  }

  private startLoop(): void {
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);

      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;

      if (this.paused) return;

      if (this.petParticleCooldown > 0) this.petParticleCooldown -= dt;
      if (this.petQuoteCooldown > 0) this.petQuoteCooldown -= dt;

      this.updateAutoDemo(dt);
      this.peripherals.update(dt);
      this.character.update(dt);
      this.updateWings(dt);
      this.updateParticles(dt);

      // Keep soft ground contact AO shadow gently gliding beneath Mephisto's scooting body
      this.contactShadowGroup.position.x = this.character.getCurrentWorldX();

      // Smooth camera reset & responsive framing glide
      if (this.resettingCamera) {
        const k = 1 - Math.exp(-8 * dt);
        this.camera.position.lerp(this.idealCamPos, k);
        this.controls.target.lerp(this.idealCamTarget, k);
        if (
          this.camera.position.distanceTo(this.idealCamPos) < 0.02 &&
          this.controls.target.distanceTo(this.idealCamTarget) < 0.02
        ) {
          this.camera.position.copy(this.idealCamPos);
          this.controls.target.copy(this.idealCamTarget);
          this.resettingCamera = false;
        }
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.contactShadowMat.map?.dispose();
    this.contactShadowMat.dispose();
    this.envTexture.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
