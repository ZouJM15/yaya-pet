import * as THREE from 'three';
import type { Outfit } from '../wardrobe';
import { festivePiece } from './festive';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  BehaviorState3D,
  CanvasTheme,
  CharacterAppearance,
  CustomKeyboardColors,
  EdgeDockSide,
  EyeStyle3D,
  KeyboardColorVariant,
  KeyboardLayoutId,
  KeyboardOrientation,
  KeycapThemeId,
  PeckMode,
} from '../types';
import { formatKeyBubbleLabel, normalizeKeyCode3D } from './keyboardData';
import { KeyboardMouse3D } from './KeyboardMouse3D';
import { MephistoCharacter3D, MEPHISTO_REST_Z } from './MephistoCharacter3D';
import { CROW_WHITE_SHADE } from './crowPalette';
import type { WingPoseMode } from './WingMesh3D';
import { BehaviorController } from './BehaviorController';

export interface SceneCallbacks {  onKeyBubble?: (label: string, screenX: number, screenY: number) => void;
  onStats?: (totalKeys: number, apm: number) => void;
  onBehavior?: (state: BehaviorState3D, preview: boolean) => void;
  onCaw?: () => void;
  onPet?: () => void;
  onDemoKey?: () => void;
  onDemoMouseClick?: () => void;
  onPeripheralClick?: () => void;
  onContextMenu?: (clientX: number, clientY: number) => void;
  onPeripheralDragStart?: (clientX: number, clientY: number) => void;
  onCharacterDragStart?: (clientX: number, clientY: number) => void;
  onEdgeDoubleClickReturn?: () => void;
  onEdgePullStart?: (clientX: number, clientY: number) => void;
  onEdgePullPop?: (clientX: number, clientY: number) => void;
  onEdgePullCancel?: () => void;
  onEdgePullComplete?: (dx: number, dy: number) => void;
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
  // KuroCat-style: pure-black with a solid-ish center that feathers out fast.
  // Inner stop starts at r=28 (big solid core) and fades to transparent by r=122.
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.11, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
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

  /**
   * How far the "cover the eyes" pose is engaged, 0..1.
   *
   * Mirrors KuroCat exactly: the value approaches its target with `approach(14, dt)` in *both*
   * directions, and the pose is then a smoothstep-warped `mix(rest, cover, …)`. That is what makes
   * the wings sweep up and back down along one continuous path in roughly a fifth of a second —
   * fast enough to feel like a reflex, curved enough that nothing snaps.
   */
  private privacyClose = 0;
  private showKeyBubbles = true;
  private peckMode: PeckMode = 'nearby';
  private customPeckKeys: string[] = ['Space', 'Enter', 'Backspace'];
  // Beak pecks are meant to be an occasional flourish, not the default way to press a key. Left
  // unchecked the bird dips its head on >50% of keystrokes, which at typing speed reads as
  // "overworked" rather than cute. These three keep it feeling like a treat.
  private lastBeakPeckAt = -Infinity;
  private beakPeckStreak = 0;
  private beakPeckRestUntil = -Infinity;
  private autoDemo = false;
  private lightweightMode = false;
  // Full (non-docked) fake-shadow opacity for the current theme; the live opacity
  // fades this toward 0 while peeking/docked so no shadow lingers under the rolled body.
  private contactShadowFullOpacity = 0.55;

  // Smart handoff: while mouse was active in last 1.5s, mouse-side wing stays on mouse!
  private mouseActiveTimer = 0;
  private lastMouseNx = 0;
  private lastMouseNy = 0;
  private lastMouseSweepAt = 0;
  private lastSparkleAt = 0;
  private activeMouseClick: 'none' | 'left' | 'right' = 'none';
  private pressedKeys = new Set<string>();
  private lastRepeatedStrokeAt = new Map<string, number>();
  private activeUntilMs = 0;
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
  private eyeGazeMode: 'screen' | 'direct' = 'screen';

  // Raycasting for petting, single-click sparkle, and double-click caw
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private lastPetPointerX = 0;
  private lastPetPointerY = 0;
  private petParticleCooldown = 0;
  private isPointerDown = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDragged = false;
  private singleClickTimer: number | null = null;
  private lastPointerType = 'mouse';
  private lastTouchTap: { at: number; x: number; y: number } | null = null;
  private readonly behavior = new BehaviorController();
  private longPressTimer: number | null = null;
  private heldPointer: number | null = null;
  private suppressClickUntil = 0;
  private edgeDock: EdgeDockSide = 'none';
  private lastEdgeSide: Exclude<EdgeDockSide, 'none'> = 'left';
  private edgePreview: EdgeDockSide = 'none';
  private edgePreviewBlend = 0;
  private edgeKeyboardOffsetX = 0;
  private readonly tmpBox = new THREE.Box3();
  private readonly tmpCorner = new THREE.Vector3();
  private windowDragTimer: number | null = null;
  private windowDragPointer: number | null = null;
  private windowDragStartX = 0;
  private windowDragStartY = 0;
  private windowDragMode: 'none' | 'peripheral' = 'none';
  private peripheralPressedKey: string | null = null;
  private isEdgePulling = false;
  private edgePullPointer: number | null = null;
  private edgePullStartX = 0;
  private edgePullStartY = 0;
  private edgePullPopped = false;
  private edgePullLastX = 0;
  private externalCharDrag = false;
  private dragLast = new THREE.Vector2();
  private dragDirection = new THREE.Vector2();
  private dragLastTime = 0;
  private dragStrokePixels = 0;
  private dragShakeTurns: number[] = [];
  private dragShakeLastAt = 0;
  private mouseWorkTimer: number | null = null;
  private lastLocalMouseNx = 0;
  private lastLocalMouseNy = 0;
  private lastPetAt = 0;
  private readonly interactionEvents = new AbortController();

  // 3D particles
  private readonly featherGeo = createFeatherGeometry();
  private readonly featherMat = new THREE.MeshStandardMaterial({
    color: 0x353846,
    emissive: 0x161822,
    emissiveIntensity: 0.45,
    roughness: 0.65,
    metalness: 0.0,
    transparent: true,
    opacity: 1,
  });
  private readonly heartTex = createGlyphTexture('♥', '#f05d7b');
  private readonly noteTex = createGlyphTexture('♪', '#4ea8e8');
  private readonly feathers: FeatherParticle[] = [];
  private readonly moodSprites: MoodSpriteParticle[] = [];

  private rafId: number | null = null;
  private idleTimerId: number | null = null;
  private tickFn: ((nowMs: number) => void) | null = null;
  private lastFrameMs = performance.now();
  private disposed = false;
  private paused = false;

  private readonly tmpVec = new THREE.Vector3();
  /** Scratch for the privacy put-down arc (kept apart from tmpVec, which is live at that point). */
  private readonly tmpWingCtrl = new THREE.Vector3();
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
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
    });
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.setSize(w, h);
    // Fake-shadow only (no real castShadow) — keep the shadow map off for perf.
    this.renderer.shadowMap.enabled = false;
    // Neutral (Khronos PBR Neutral) keeps keycap whites & ruby faithful while rolling off highlights
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = 'mephisto-3d-canvas';
    container.appendChild(this.renderer.domElement);

    // Soft studio IBL: gives the velvet sheen & satin beak believable reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(envScene, 0.04).texture;
    envScene.dispose();
    pmrem.dispose();
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.38;

    // 360° smooth orbit controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.idealCamTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.enablePan = false;
    this.controls.enableZoom = false;
    this.controls.enableRotate = false;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 9.5;
    this.controls.minPolarAngle = 0.2;
    this.controls.maxPolarAngle = Math.PI * 0.492;
    this.controls.autoRotateSpeed = 2.6;
    this.controls.mouseButtons = {
      LEFT: null as unknown as THREE.MOUSE,
      MIDDLE: null as unknown as THREE.MOUSE,
      RIGHT: null as unknown as THREE.MOUSE,
    };
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.resettingCamera = false;
      this.userHasOrbited = true;
    });

    // Directional studio lighting: bright, airy ambient so forms stay luminous without heavy shadow sides,
    // a warm top key for a soft sheen, and a cool back rim only to lift silhouettes off a light backdrop.
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0xb9bec9, 1.05);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfffaf0, 1.85);
    this.keyLight.position.set(2.2, 6.5, 4.0);
    // KuroCat-style fake-shadow approach: NO real castShadow (that heavy projected
    // shadow is the main source of the "gloomy" look) — only a soft fake blob below.
    this.keyLight.castShadow = false;
    this.scene.add(this.keyLight);

    const fillLight = new THREE.DirectionalLight(0xfff3e2, 0.75);
    fillLight.position.set(-4.0, 2.6, 2.8);
    this.scene.add(fillLight);

    this.rimLight = new THREE.DirectionalLight(0xffffff, 0.9);
    this.rimLight.position.set(-1.8, 3.2, -4.6);
    this.scene.add(this.rimLight);

    // KuroCat-style fake contact shadow: a soft pure-black radial blob under the body
    // (no real castShadow), kept deliberately airy so the character never looks gloomy.
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: createSoftContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const crowAo = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.05), this.contactShadowMat);
    crowAo.rotation.x = -Math.PI * 0.5;
    crowAo.position.set(0, 0.002, MEPHISTO_REST_Z);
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
    window.addEventListener('blur', () => this.releaseInput(), { signal: this.interactionEvents.signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseInput();
    }, { signal: this.interactionEvents.signal });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  private bindCanvasInteractions(): void {
    const dom = this.renderer.domElement;
    const signal = this.interactionEvents.signal;

    dom.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.edgeDock !== 'none' || this.hitsDesktopContent(e.clientX, e.clientY)) {
        this.callbacks.onContextMenu?.(e.clientX, e.clientY);
      }
    }, { signal });

    dom.addEventListener('pointerdown', e => {
      this.lastPointerType = e.pointerType;
      if (e.button !== 0 || e.altKey || this.paused) return;

      // Edge-docked: tap = starry eyes, double-click = return, drag = pull out.
      // KuroCat arms the pull on the first few pixels of travel, not on a hold timer, so a click
      // still stays a click and a drag starts instantly — no dead 200ms window.
      if (this.edgeDock !== 'none') {
        if (!this.hitsCharacter(e.clientX, e.clientY)) return;
        this.controls.enabled = false;
        this.isPointerDown = true;
        this.pointerDragged = false;
        this.pointerDownX = e.clientX;
        this.pointerDownY = e.clientY;
        this.edgePullPointer = e.pointerId;
        this.edgePullStartX = e.clientX;
        this.edgePullStartY = e.clientY;
        this.edgePullLastX = e.clientX;
        this.edgePullPopped = false;
        this.isEdgePulling = false;
        dom.setPointerCapture(e.pointerId);
        return;
      }

      if (this.hitsDeskTree(e.clientX, e.clientY)) return;

      // Keyboard / mouse area: quick click reveals gear icon; long-press / drag moves window!
      // Use the front-most surface so a keycap sitting in front of the bird still owns the press.
      if (this.pickFrontTarget(e.clientX, e.clientY) !== 'character') {
        if (this.hitsPeripherals(e.clientX, e.clientY)) {
          this.peripheralPressedKey = this.keyAtPointer(e.clientX, e.clientY);
          this.controls.enabled = false;
          this.isPointerDown = true;
          this.pointerDragged = false;
          this.pointerDownX = e.clientX;
          this.pointerDownY = e.clientY;
          this.windowDragPointer = e.pointerId;
          dom.setPointerCapture(e.pointerId);
          this.windowDragStartX = e.clientX;
          this.windowDragStartY = e.clientY;
          this.windowDragMode = 'peripheral';
          this.windowDragTimer = window.setTimeout(() => {
            if (this.isPointerDown) this.triggerWindowDrag(e.clientX, e.clientY);
          }, 280);
        }
        return;
      }

      if (this.privacyMode || this.behavior.preview || this.behavior.state === 'sing') return;
      e.stopImmediatePropagation();
      this.controls.enabled = false;
      this.isPointerDown = true;
      this.pointerDragged = false;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.heldPointer = e.pointerId;
      dom.setPointerCapture(e.pointerId);
      this.dragLast.set(e.clientX, e.clientY);
      this.dragLastTime = performance.now();
      this.resetDragShake();
      this.longPressTimer = window.setTimeout(() => {
        this.longPressTimer = null;
        this.beginCharacterGrab(e.clientX, e.clientY);
      }, 200);
    }, { capture: true, signal });

    dom.addEventListener('pointermove', e => {
      if (this.edgePullPointer !== null && e.pointerId === this.edgePullPointer) {
        const inwardPx = this.edgeDock === 'left'
          ? e.clientX - this.edgePullStartX
          : this.edgePullStartX - e.clientX;
        const moveDist = Math.hypot(e.clientX - this.edgePullStartX, e.clientY - this.edgePullStartY);
        if (!this.isEdgePulling && (moveDist > 6 || inwardPx > 6) && (e.buttons & 1) !== 0) {
          this.beginEdgePull(e.clientX, e.clientY);
        }
        if (this.isEdgePulling) {
          this.pointerDragged = true;
          if (!this.edgePullPopped) {
            // Anything past the click threshold pops the bird off the edge, exactly like KuroCat
            // (its drag arms at 6px). No "rip it 118px inward" gesture — that was what made the
            // pull-out feel stuck to the screen.
            this.edgePullPopped = true;
            this.character.setEdgePull(0);
            // Unwind the perch pose on the character only; the scene stays docked until release so
            // the window can hand off to the follow-cursor drag without a camera/UI flash.
            this.character.setEdgeDock('none');
            this.behavior.setEdgeDocked(false);
            this.behavior.grab();
            this.syncBehavior();
            this.spawnFeathers(6);
            this.callbacks.onEdgePullPop?.(e.clientX, e.clientY);
          } else if (!this.externalCharDrag) {
            const rect = dom.getBoundingClientRect();
            const velX = (e.clientX - this.edgePullLastX) * 0.015;
            this.edgePullLastX = e.clientX;
            this.character.setGrabOffset(
              THREE.MathUtils.clamp((e.clientX - this.edgePullStartX) / Math.max(1, rect.width) * 1.1, -0.28, 0.28),
              THREE.MathUtils.clamp(-(e.clientY - this.edgePullStartY) / Math.max(1, rect.height) * 0.8, -0.04, 0.14),
              velX,
              false
            );
          }
        }
        return;
      }

      if (this.windowDragMode !== 'none' && e.pointerId === this.windowDragPointer) {
        if ((e.buttons & 1) !== 0 && Math.hypot(e.clientX - this.windowDragStartX, e.clientY - this.windowDragStartY) > 7) {
          this.triggerWindowDrag(e.clientX, e.clientY);
        }
        return;
      }
      if (this.heldPointer === e.pointerId && !this.behavior.held && (e.buttons & 1) !== 0) {
        if (Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) > 7) {
          if (this.longPressTimer !== null) {
            window.clearTimeout(this.longPressTimer);
            this.longPressTimer = null;
          }
          this.beginCharacterGrab(e.clientX, e.clientY);
        }
      }
      if (!this.behavior.held || e.pointerId !== this.heldPointer || this.externalCharDrag) return;
      const now = performance.now();
      const dtDrag = Math.max(0.008, (now - this.dragLastTime) / 1000);
      const delta = new THREE.Vector2(e.clientX, e.clientY).sub(this.dragLast);
      this.recordDragShake(delta, dtDrag, now);
      this.dragLast.set(e.clientX, e.clientY);
      this.dragLastTime = now;
      this.peripherals.setDragSway(delta.x / dtDrag, delta.y / dtDrag);
      const rect = dom.getBoundingClientRect();
      this.character.setGrabOffset(
        THREE.MathUtils.clamp((e.clientX - this.pointerDownX) / rect.width * 1.1, -0.28, 0.28),
        THREE.MathUtils.clamp(-(e.clientY - this.pointerDownY) / rect.height * 0.7, -0.04, 0.14),
        delta.x * 0.015,
        this.behavior.stunned
      );
      this.syncBehavior();
    }, { signal });

    const finishPress = (ev?: PointerEvent) => {
      if (this.longPressTimer !== null) window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;

      if (this.edgePullPointer !== null) {
        const pid = this.edgePullPointer;
        this.edgePullPointer = null;
        if (dom.hasPointerCapture(pid)) dom.releasePointerCapture(pid);
        if (this.isEdgePulling) {
          this.isEdgePulling = false;
          this.suppressClickUntil = performance.now() + 500;
          if (this.edgePullPopped) {
            this.edgePullPopped = false;
            this.externalCharDrag = false;
            this.behavior.release();
            this.character.setGrabOffset(0, 0, 0, false);
            this.peripherals.setDragSway(0, 0);
            this.character.triggerBounce(0.75);
            const dx = ev ? ev.clientX - this.edgePullStartX : 0;
            const dy = ev ? ev.clientY - this.edgePullStartY : 0;
            this.callbacks.onEdgePullComplete?.(dx, dy);
          } else {
            this.character.setEdgePull(0);
            this.callbacks.onEdgePullCancel?.();
          }
        }
      }

      if (this.windowDragMode === 'peripheral') {
        const moved = ev
          ? Math.hypot(ev.clientX - this.windowDragStartX, ev.clientY - this.windowDragStartY)
          : 0;
        const keyCode = ev && this.peripheralPressedKey === this.keyAtPointer(ev.clientX, ev.clientY)
          ? this.peripheralPressedKey : null;
        this.clearWindowDragState();
        if (moved <= 7) {
          if (keyCode && !this.privacyMode) {
            this.handleKey(keyCode, true);
            window.setTimeout(() => this.handleKey(keyCode, false), 140);
          } else {
            this.callbacks.onPeripheralClick?.();
          }
        }
      } else {
        this.clearWindowDragState();
      }

      if (this.behavior.held && !this.externalCharDrag) {
        const stunned = this.behavior.stunned;
        this.behavior.release();
        this.character.setGrabOffset(0, 0, 0, false);
        this.peripherals.setDragSway(0, 0);
        this.character.triggerBounce(stunned ? 0.35 : 0.7);
        this.suppressClickUntil = performance.now() + 700;
        this.syncBehavior();
      }
      if (this.heldPointer !== null && dom.hasPointerCapture(this.heldPointer)) dom.releasePointerCapture(this.heldPointer);
      this.heldPointer = null;
      this.controls.enabled = true;
      this.isPointerDown = false;
    };
    window.addEventListener('pointerup', finishPress, { signal });
    dom.addEventListener('pointercancel', () => finishPress(), { signal });
    window.addEventListener('blur', () => { finishPress(); this.releaseInput(); }, { signal });

    dom.addEventListener('pointerdown', (e) => {
      this.isPointerDown = true;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.pointerDragged = false;
    });

    window.addEventListener('pointerup', () => {
      this.isPointerDown = false;
    });

    dom.addEventListener('pointermove', (e) => {
      if (this.isPointerDown && Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) > 6) {
        this.pointerDragged = true;
      }
      if (this.paused || this.isPointerDown || this.isEdgePulling) return;

      if (this.edgeDock !== 'none') {
        this.character.setEdgeHover(this.hitsCharacter(e.clientX, e.clientY));
      }

      const rect = dom.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObject(this.character.headHitMesh, false);
      // While edge-docked the body is rolled sideways, so the standing "head is
      // above y=0.80" test no longer holds. Accept any hit on the visible
      // head/ruff instead, so petting (and its mood + starry charge) still works.
      const headHit = this.edgeDock !== 'none'
        ? hits.length > 0
        : hits.length > 0 && hits[0].point.y >= 0.80;
      if (headHit && !this.privacyMode && this.behavior.state !== 'waking' && this.behavior.state !== 'sing') {
        const moveDist = Math.hypot(
          e.clientX - this.lastPetPointerX,
          e.clientY - this.lastPetPointerY
        );
        if (moveDist > 2 && moveDist < 120) {
          this.behavior.touch();
          this.lastPetAt = performance.now();
          this.syncBehavior();
          this.character.addPettingEnergy(Math.min(0.28, moveDist * 0.012));
          this.callbacks.onPet?.();
          dom.style.cursor = 'pointer';
          if (this.petParticleCooldown <= 0) {
            this.spawnMoodSprite();
            this.petParticleCooldown = 0.24;
          }
        }
      } else {
        dom.style.cursor = '';
      }

      this.lastPetPointerX = e.clientX;
      this.lastPetPointerY = e.clientY;
    });

    dom.addEventListener('click', (e) => {
      // Mobile Safari does not consistently synthesize dblclick. Touch taps are
      // handled from pointerup below so their follow-up click is ignored here.
      if (this.lastPointerType === 'touch') return;
      if (e.detail > 1) {
        if (this.singleClickTimer !== null) window.clearTimeout(this.singleClickTimer);
        this.singleClickTimer = null;
        return;
      }
      if (this.paused || this.pointerDragged || this.behavior.state === 'waking' || this.behavior.state === 'sing' || performance.now() < this.suppressClickUntil) return;
      if (this.privacyMode) return;
      // Front-most surface only: clicking the desk set must not count as a click on the bird.
      if (this.pickFrontTarget(e.clientX, e.clientY) !== 'character') return;
      if (this.singleClickTimer !== null) window.clearTimeout(this.singleClickTimer);
      this.singleClickTimer = window.setTimeout(() => {
        this.singleClickTimer = null;
        if (!this.paused && !this.privacyMode && this.behavior.state !== 'waking' && this.behavior.state !== 'sing') {
          this.behavior.work();
          this.syncBehavior();
          this.character.triggerStarryEyes(2.8);
        }
      }, 210);
    });

    dom.addEventListener('dblclick', (e) => {
      if (this.lastPointerType === 'touch') return;
      if (this.paused || this.privacyMode || this.behavior.state === 'waking' || this.behavior.state === 'sing' || performance.now() < this.suppressClickUntil) return;
      if (this.singleClickTimer !== null) window.clearTimeout(this.singleClickTimer);
      this.singleClickTimer = null;
      // Resolve the nearest surface, not "does the ray eventually reach the bird": a double-click on
      // the keyboard sits in front of the torso and used to be read as a hit on the crow, which made
      // the desk set caw.
      const front = this.pickFrontTarget(e.clientX, e.clientY);
      if (front === 'peripherals' || this.hitsDeskTree(e.clientX, e.clientY)) return;
      if (this.edgeDock !== 'none') {
        if (front === 'character') this.callbacks.onEdgeDoubleClickReturn?.();
        return;
      }
      if (front === 'character') {
        this.triggerCaw();
      } else {
        this.resetCamera();
      }
    });

    dom.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'touch') return;
      this.lastPointerType = 'touch';
      if (this.paused || this.privacyMode || this.pointerDragged || this.behavior.held ||
          this.behavior.state === 'waking' || this.behavior.state === 'sing' ||
          performance.now() < this.suppressClickUntil) {
        this.lastTouchTap = null;
        return;
      }
      if (this.pickFrontTarget(e.clientX, e.clientY) !== 'character') {
        this.lastTouchTap = null;
        return;
      }
      const now = performance.now();
      const previous = this.lastTouchTap;
      if (previous && now - previous.at < 380 &&
          Math.hypot(e.clientX - previous.x, e.clientY - previous.y) < 44) {
        this.lastTouchTap = null;
        if (this.singleClickTimer !== null) window.clearTimeout(this.singleClickTimer);
        this.singleClickTimer = null;
        if (this.edgeDock !== 'none') this.callbacks.onEdgeDoubleClickReturn?.();
        else this.triggerCaw();
        return;
      }
      this.lastTouchTap = { at: now, x: e.clientX, y: e.clientY };
      if (this.singleClickTimer !== null) window.clearTimeout(this.singleClickTimer);
      this.singleClickTimer = window.setTimeout(() => {
        this.singleClickTimer = null;
        if (!this.paused && !this.privacyMode && this.behavior.state !== 'waking' && this.behavior.state !== 'sing') {
          this.behavior.work();
          this.syncBehavior();
          this.character.triggerStarryEyes(2.8);
        }
      }, 380);
    }, { signal });
  }

  private hitsCharacter(clientX: number, clientY: number): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return this.raycaster.intersectObjects(
      [
        this.character.headHitMesh,
        this.character.bodyHitMesh,
        this.character.leftWing.mesh,
        this.character.rightWing.mesh,
      ], false
    ).length > 0;
  }

  /**
   * What is actually *in front* at this screen point?
   *
   * `hitsCharacter` alone is not enough for click handling: it raycasts only the bird, so a click on
   * the keyboard that happens to line up with the torso behind it still reports a hit — the ray
   * passes through the (unlisted) desk set and lands on the belly. That is what made a double-click
   * on the keyboard caw at the bird. This helper raycasts both clusters at once and answers with the
   * nearest visible surface, which is what the pointer is really pointing at.
   */
  private pickFrontTarget(clientX: number, clientY: number): 'character' | 'peripherals' | 'none' {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return 'none';
    this.pointerNdc.set((clientX - rect.left) / Math.max(1, rect.width) * 2 - 1,
      -(clientY - rect.top) / Math.max(1, rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const targets: THREE.Object3D[] = [
      this.character.headHitMesh,
      this.character.bodyHitMesh,
      this.character.leftWing.mesh,
      this.character.rightWing.mesh,
    ];
    if (this.edgeDock === 'none') targets.push(this.peripherals.root);
    for (const hit of this.raycaster.intersectObjects(targets, true)) {
      let hidden = false;
      for (let obj: THREE.Object3D | null = hit.object; obj; obj = obj.parent) {
        if (!obj.visible) { hidden = true; break; }
      }
      if (hidden) continue;
      for (let obj: THREE.Object3D | null = hit.object; obj; obj = obj.parent) {
        if (obj === this.peripherals.deskPropAnchor) return 'none';
        if (obj === this.peripherals.root) return 'peripherals';
      }
      return 'character';
    }
    return 'none';
  }

  public hitsPeripherals(clientX: number, clientY: number): boolean {
    if (this.edgeDock !== 'none') return false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
    this.pointerNdc.set((clientX - rect.left) / Math.max(1, rect.width) * 2 - 1, -(clientY - rect.top) / Math.max(1, rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return this.raycaster.intersectObjects([this.peripherals.root], true).some(hit => {
      for (let obj: THREE.Object3D | null = hit.object; obj; obj = obj.parent) if (!obj.visible) return false;
      return true;
    });
  }

  private keyAtPointer(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    this.pointerNdc.set((clientX - rect.left) / Math.max(1, rect.width) * 2 - 1,
      -(clientY - rect.top) / Math.max(1, rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return this.peripherals.getKeyCodeAtRay(this.raycaster);
  }

  public hitsDesktopContent(clientX: number, clientY: number): boolean {
    if (this.behavior.held || this.isPointerDown) return true;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
    this.pointerNdc.set((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const targets: THREE.Object3D[] = [this.character.root, this.character.leftWing.mesh, this.character.rightWing.mesh];
    if (this.edgeDock === 'none') targets.push(this.peripherals.root);
    return this.raycaster.intersectObjects(targets, true).some(hit => {
      for (let obj: THREE.Object3D | null = hit.object; obj; obj = obj.parent) if (!obj.visible) return false;
      return true;
    });
  }

  public getSettingsAnchorScreen(): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const anchor = this.peripherals.getSettingsAnchorWorld(this.tmpVec);
    anchor.project(this.camera);
    const sx = (anchor.x * 0.5 + 0.5) * rect.width;
    const sy = (-anchor.y * 0.5 + 0.5) * rect.height;
    return {
      x: THREE.MathUtils.clamp(sx, 26, Math.max(28, rect.width - 26)),
      y: THREE.MathUtils.clamp(sy, 22, Math.max(24, rect.height - 26)),
    };
  }

  public getEdgeReturnAnchorScreen(): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const head = this.character.getHeadTopWorld(this.tmpVec);
    head.project(this.camera);
    const hx = (head.x * 0.5 + 0.5) * rect.width;
    const hy = (-head.y * 0.5 + 0.5) * rect.height;
    return {
      x: THREE.MathUtils.clamp(hx, 38, Math.max(40, rect.width - 38)),
      y: THREE.MathUtils.clamp(hy - 42, 22, Math.max(28, rect.height - 96)),
    };
  }

  public resizeNow(): void {
    this.handleResize();
  }

  public setEdgeDockPreview(side: EdgeDockSide): void {
    if (this.edgeDock !== 'none' || this.edgePreview === side) return;
    this.edgePreview = side;
    // Preview stops at 90% of the peek, exactly like KuroCat's `peekGoal = 0.90`. Releasing the bird
    // then travels the last 10%, so the dock lands with a settle instead of snapping from a full pose.
    this.character.setEdgeDock(side, 0.90);
    this.activeUntilMs = performance.now() + 900;
    this.wakeRenderLoop();
  }

  /** The browser drag has popped the bird off the page edge: drop the dock pose
   *  but keep the grab that the pointer started, so the pull-out stays smooth. */
  public releaseEdgeDockForDrag(): void {
    this.edgeDock = 'none';
    this.edgePreview = 'none';
    this.edgePreviewBlend = 0;
    this.character.setEdgeDock('none');
    this.behavior.setEdgeDocked(false);
    this.activeUntilMs = performance.now() + 900;
    this.wakeRenderLoop();
  }

  public setEdgeDock(dock: EdgeDockSide): void {
    if (this.edgeDock === dock) return;
    this.edgeDock = dock;
    if (dock !== 'none') this.lastEdgeSide = dock;
    this.edgePreview = 'none';
    this.edgePreviewBlend = 0;
    const docked = dock !== 'none';
    this.behavior.setEdgeDocked(docked);
    this.character.setEdgeDock(dock);
    if (docked) this.character.setGrabOffset(0, 0, 0, false);
    // Desk & shadow visibility follow the peek spring in the render loop, not this flag — that is
    // what makes them slide in/out with the perch instead of popping on the dock frame.
    this.releaseInput();
    if (this.behavior.held) {
      this.behavior.release();
      this.character.setGrabOffset(0, 0, 0, false);
    }
    this.syncBehavior();
    this.userHasOrbited = false;
    this.resettingCamera = true;
    this.activeUntilMs = performance.now() + 900;
    this.wakeRenderLoop();
    this.handleResize();
  }

  public getEdgeDock(): EdgeDockSide {
    return this.edgeDock;
  }

  /** The browser stage keeps the bird inside a fixed frame, so it asks for a
   *  gentler perch roll than the desktop app needs. */
  public setEdgeLeanScale(scale: number): void {
    this.character.setEdgeLeanScale(scale);
  }

  private beginCharacterGrab(clientX: number, clientY: number): void {
    if (!this.behavior.grab()) return;
    this.cancelSingleClick();
    this.suppressClickUntil = performance.now() + 700;
    this.pointerDragged = true;
    this.resetDragShake();
    this.character.setBodyScoot(0);
    this.syncBehavior();
    if (this.callbacks.onCharacterDragStart) {
      this.externalCharDrag = true;
      this.controls.enabled = true;
      this.isPointerDown = false;
      this.callbacks.onCharacterDragStart(clientX, clientY);
    }
  }

  public setExternalDragActive(active: boolean): void {
    this.externalCharDrag = active;
    if (!active) this.resetDragShake();
  }

  private resetDragShake(): void {
    this.dragDirection.set(0, 0);
    this.dragStrokePixels = 0;
    this.dragShakeTurns = [];
    this.dragShakeLastAt = 0;
  }

  private recordDragShake(delta: THREE.Vector2, dt: number, now: number): void {
    const distance = delta.length();
    if (now - this.dragShakeLastAt > 700) {
      this.dragDirection.set(0, 0);
      this.dragStrokePixels = 0;
      this.dragShakeTurns = [];
    }
    this.dragShakeLastAt = now;
    if (distance < 3) return;

    const direction = delta.clone().divideScalar(distance);
    if (this.dragDirection.lengthSq() === 0) {
      this.dragDirection.copy(direction);
      this.dragStrokePixels = distance;
      return;
    }

    const alignment = this.dragDirection.dot(direction);
    if (alignment < -0.55 && this.dragStrokePixels >= 24 && distance >= 6 && distance / dt >= 280) {
      this.dragShakeTurns = this.dragShakeTurns.filter(turnAt => now - turnAt <= 2400);
      if (this.dragShakeTurns.length === 0 || now - this.dragShakeTurns[this.dragShakeTurns.length - 1] >= 90) {
        this.dragShakeTurns.push(now);
      }
      this.dragDirection.copy(direction);
      this.dragStrokePixels = distance;
      if (this.dragShakeTurns.length >= 3 && !this.behavior.stunned) {
        this.behavior.shake(1);
        this.spawnFeathers(2);
        this.dragShakeTurns = [];
      }
    } else if (alignment > 0.2) {
      this.dragDirection.lerp(direction, 0.25).normalize();
      this.dragStrokePixels += distance;
    }
  }

  public applyExternalCharacterDrag(dx: number, dy: number, dt: number): void {
    if (!this.behavior.held) return;
    const safeDt = Math.max(0.008, dt);
    const vx = dx / safeDt;
    const vy = dy / safeDt;
    const delta = new THREE.Vector2(dx, dy);
    this.recordDragShake(delta, safeDt, performance.now());
    this.peripherals.setDragSway(vx, vy);
    this.character.setGrabOffset(0, 0, THREE.MathUtils.clamp(vx * 0.00022, -0.22, 0.22), this.behavior.stunned);
    this.activeUntilMs = performance.now() + 900;
    this.wakeRenderLoop();
    this.syncBehavior();
  }

  public finishExternalCharacterDrag(): void {
    this.externalCharDrag = false;
    this.isEdgePulling = false;
    this.edgePullPopped = false;
    if (this.behavior.held) {
      const stunned = this.behavior.stunned;
      this.behavior.release();
      this.character.setGrabOffset(0, 0, 0, false);
      this.peripherals.setDragSway(0, 0);
      this.character.triggerBounce(stunned ? 0.35 : 0.7);
      this.suppressClickUntil = performance.now() + 700;
      this.syncBehavior();
    } else {
      this.peripherals.setDragSway(0, 0);
    }
  }

  private beginEdgePull(clientX: number, clientY: number): void {
    if (this.isEdgePulling || this.edgeDock === 'none') return;
    this.isEdgePulling = true;
    this.pointerDragged = true;
    this.cancelSingleClick();
    this.suppressClickUntil = performance.now() + 500;
    this.callbacks.onEdgePullStart?.(clientX, clientY);
  }

  public setExternalEdgeHover(clientX: number, clientY: number): void {
    if (this.edgeDock === 'none' || this.isEdgePulling) return;
    this.character.setEdgeHover(this.hitsCharacter(clientX, clientY));
  }

  private clearWindowDragState(): void {
    if (this.windowDragTimer !== null) {
      window.clearTimeout(this.windowDragTimer);
      this.windowDragTimer = null;
    }
    this.windowDragPointer = null;
    this.windowDragMode = 'none';
    this.peripheralPressedKey = null;
  }

  private triggerWindowDrag(clientX: number, clientY: number): void {
    this.clearWindowDragState();
    this.cancelSingleClick();
    // Keep the keyboard press hittable until pointerup. Starting the native drag
    // awaits monitor/window queries; clearing this now lets transparent hit testing
    // pass the pointer through the window before dragMode becomes active.
    this.isPointerDown = true;
    this.pointerDragged = true;
    this.suppressClickUntil = performance.now() + 500;
    this.controls.enabled = true;
    this.callbacks.onPeripheralDragStart?.(clientX, clientY);
  }

  private cancelSingleClick(): void {
    if (this.singleClickTimer !== null) window.clearTimeout(this.singleClickTimer);
    this.singleClickTimer = null;
  }

  private syncBehavior(): void {
    if (this.character.getBehaviorState() === this.behavior.state) return;
    if (this.behavior.state === 'waking' || this.behavior.state === 'sing') {
      this.releaseInput();
      this.character.setGazeTarget(0, 0);
      this.peripherals.setMouseNormalized(0, 0);
      this.character.setBodyScoot(0);
    }
    this.character.setBehaviorState(this.behavior.state);
    this.activeUntilMs = performance.now() + 2300;
    this.callbacks.onBehavior?.(this.behavior.state, this.behavior.preview);
  }

  public resumeBehavior(): void {
    if (this.edgeDock !== 'none') return;
    if (this.behavior.state === 'sing' && !this.behavior.preview) return;
    this.behavior.resume();
    this.character.setGrabOffset(0, 0, 0, false);
    this.releaseInput();
    this.peripherals.setKeyPressed('KeyF', false);
    this.syncBehavior();
    this.callbacks.onBehavior?.(this.behavior.state, this.behavior.preview);
  }

  public requestSong(): void {
    if (this.edgeDock !== 'none') return;
    if (this.behavior.state === 'sing' && !this.behavior.preview) return;
    this.behavior.resume();
    this.behavior.sing();
    this.syncBehavior();
  }

  public setSongDuration(seconds: number): void { this.behavior.setSongDuration(seconds); }

  public isSinging(): boolean { return this.behavior.state === 'sing' && !this.behavior.preview; }

  public canMirrorInput(): boolean {
    return this.edgeDock === 'none' && !this.privacyMode && !this.behavior.preview && !this.behavior.held &&
      !['sleep', 'waking', 'sing', 'dizzy'].includes(this.behavior.state);
  }

  public releaseInput(): void {
    for (const code of this.pressedKeys) this.peripherals.setKeyPressed(this.peripherals.getVisualKeyCode(code), false);
    this.pressedKeys.clear();
    this.lastRepeatedStrokeAt.clear();
    this.mouseActiveTimer = 0;
    this.activeMouseClick = 'none';
    for (const button of ['left', 'right', 'middle'] as const) this.peripherals.setMouseClick(button, false);
    this.leftWingState.holdTimer = this.rightWingState.holdTimer = 0;
  }

  public triggerCaw(): void {
    if (this.edgeDock !== 'none' || this.privacyMode || this.behavior.held || this.behavior.state === 'sing') return;
    this.behavior.caw();
    this.syncBehavior();
    this.character.triggerCaw(0.75);
    this.activeUntilMs = performance.now() + 900;
    this.wakeRenderLoop();
    this.spawnFeathers(6);
    this.callbacks.onCaw?.();
  }

  public triggerPetBurst(): void {
    if (this.edgeDock !== 'none' || this.privacyMode || this.behavior.state === 'sing') return;
    this.behavior.touch();
    this.syncBehavior();
    this.character.addPettingEnergy(1.1);
    this.character.triggerStarryEyes(2.6);
    this.callbacks.onPet?.();
    this.activeUntilMs = performance.now() + 900;
    this.wakeRenderLoop();
    this.character.triggerBounce(1.8);
    this.spawnMoodSprite();
    this.spawnMoodSprite();
  }

  /** Horizontal framing bias: the desktop window sits the bird left of centre to
   *  leave room for the popover, while the browser stage is a free-standing box
   *  that wants everything dead centre. */
  private centerBias = 0.52;

  public setCameraCenterBias(bias: number): void {
    this.centerBias = bias;
    this.computeIdealCamera();
    this.activeUntilMs = performance.now() + 600;
    this.wakeRenderLoop();
  }

  private computeNormalCameraMetrics(): { dist: number; zDistToBird: number; centerX: number } {
    const span = this.peripherals.getDeskSpan();
    const refAspect = 360 / 350;
    const aspect = this.edgeDock === 'none' ? Math.max(0.1, this.camera.aspect) : refAspect;
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanHalfV = Math.tan(vFovRad * 0.5);
    const tanHalfH = tanHalfV * aspect;

    // KuroCat keeps the animal at one world scale and widens the camera per
    // layout. Convert its 22-degree camera distances to this 34-degree lens.
    const layout = this.peripherals.getLayout();
    const baseDist = layout === '108' ? 9.7 : layout === '98' || layout === '87' ? 8.95 : 8.1;
    const refHalfW = layout === '108' ? 1.98 : layout === '98' || layout === '87' ? 1.79 : 1.56;
    const referenceFovScale = Math.tan(THREE.MathUtils.degToRad(11)) / tanHalfV;
    const centerX = span.centerX * this.centerBias;
    const centerOffset = Math.abs(span.centerX - centerX);
    const desiredHalfW = Math.max(refHalfW, span.width * 0.5 + centerOffset + 0.14);
    const desiredHalfH = 1.44;
    const distForW = desiredHalfW / tanHalfH;
    const distForH = desiredHalfH / tanHalfV;
    // Overall size is controlled by the viewport/window, preserving this framing.
    const dist = Math.max(baseDist * referenceFovScale, distForW, distForH);
    const zDistToBird = DEFAULT_CAM_TARGET_BASE.z + DEFAULT_CAM_DIR.z * dist - MEPHISTO_REST_Z;
    return { dist, zDistToBird, centerX };
  }

  private computeIdealCamera(): void {
    const normal = this.computeNormalCameraMetrics();
    // The camera rides the same peek spring as the body, so pulling the bird out of the edge
    // glides the framing back at exactly the pace the perch pose unwinds (no post-release snap).
    const peek = THREE.MathUtils.clamp(this.character.getEdgeBlend(), 0, 1);
    if (peek <= 0.001) {
      this.idealCamTarget.set(
        normal.centerX,
        1.05,
        DEFAULT_CAM_TARGET_BASE.z
      );
      this.idealCamPos
        .copy(this.idealCamTarget)
        .addScaledVector(DEFAULT_CAM_DIR, normal.dist);
      return;
    }

    const aspect = Math.max(0.35, this.camera.aspect);
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanHalfH = Math.tan(vFovRad * 0.5) * aspect;
    const dist = normal.zDistToBird; // Exact 1:1 Z distance to Mephisto so edge size equals typing size!
    const halfW = dist * tanHalfH;
    const side = this.edgeDock !== 'none' ? this.edgeDock : this.lastEdgeSide;
    const edgeSign = side === 'left' ? -1 : 1;
    // Tuck the body off-screen but keep the head + ruff clearly peeking out
    // (KuroCat-style), and lower the vertical target so the rolled body's
    // underside is fully visible instead of clipped.
    const centreX = normal.centerX;
    const edgeX = -edgeSign * (halfW + 0.82);
    this.idealCamTarget.set(
      THREE.MathUtils.lerp(centreX, edgeX, peek),
      THREE.MathUtils.lerp(1.05, 0.78, peek),
      THREE.MathUtils.lerp(DEFAULT_CAM_TARGET_BASE.z, MEPHISTO_REST_Z, peek)
    );
    const centrePosY = 1.05 + DEFAULT_CAM_DIR.y * normal.dist;
    const centrePosZ = DEFAULT_CAM_TARGET_BASE.z + DEFAULT_CAM_DIR.z * normal.dist;
    this.idealCamPos.set(
      this.idealCamTarget.x,
      THREE.MathUtils.lerp(centrePosY, 0.78 + 0.10, peek),
      THREE.MathUtils.lerp(centrePosZ, MEPHISTO_REST_Z + dist, peek)
    );
  }

  public resetCamera(): void {
    this.userHasOrbited = false;
    this.computeIdealCamera();
    this.resettingCamera = true;
  }

  public setEyeGazeMode(mode: 'screen' | 'direct'): void {
    this.eyeGazeMode = mode;
    if (!this.privacyMode) {
      const gx = mode === 'direct' ? this.lastLocalMouseNx : this.lastMouseNx;
      const gy = mode === 'direct' ? this.lastLocalMouseNy : this.lastMouseNy;
      this.character.setGazeTarget(gx, gy);
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.releaseInput();
      this.cancelSingleClick();
      if (this.longPressTimer !== null) window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
      this.behavior.release();
      this.character.setGrabOffset(0, 0, 0, false);
      this.isPointerDown = false;
      if (this.heldPointer !== null && this.renderer.domElement.hasPointerCapture(this.heldPointer)) {
        this.renderer.domElement.releasePointerCapture(this.heldPointer);
      }
      this.heldPointer = null;
      this.controls.enabled = true;
    }
  }

  public setCanvasTheme(theme: CanvasTheme): void {
    this.canvasTheme = theme;
    this.applyCanvasAppearance();
  }

  private getTargetPixelRatio(): number {
    // Phones report dpr 3, which would rasterise ~2M pixels every frame and cook the
    // battery. Cap much lower there; the bird is flat-shaded enough that 1.5 still reads sharp.
    const isNarrow = window.innerWidth <= 820;
    if (this.lightweightMode) return Math.min(window.devicePixelRatio || 1, isNarrow ? 1.25 : 1.5);
    return Math.min(window.devicePixelRatio || 1, isNarrow ? 1.5 : 2);
  }

  public setLightweightMode(enabled: boolean): void {
    if (this.lightweightMode === enabled) return;
    this.lightweightMode = enabled;
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.handleResize();
  }

  public setTransparentMode(transparent: boolean): void {
    this.transparentMode = transparent;
    this.applyCanvasAppearance();
  }

  private applyCanvasAppearance(): void {
    this.renderer.setClearColor(0x000000, 0);
    if (this.transparentMode) {
      this.contactShadowFullOpacity = 0.45;
      this.hemiLight.intensity = 1.1;
      this.rimLight.intensity = 1.0;
    } else if (this.canvasTheme === 'light') {
      this.contactShadowFullOpacity = 0.55;
      this.hemiLight.intensity = 1.05;
      this.rimLight.intensity = 0.9;
    } else {
      this.contactShadowFullOpacity = 0.62;
      this.hemiLight.intensity = 1.1;
      this.rimLight.intensity = 1.3;
    }
  }

  public setKeyboardLayout(id: KeyboardLayoutId): void {
    this.peripherals.setLayout(id);
    this.computeIdealCamera();
    if (!this.userHasOrbited && !this.resettingCamera) {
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

  public setKeycapTheme(
    theme: KeycapThemeId,
    variant: KeyboardColorVariant = 'light',
    followAccentHex: string | null = null,
    customColors: CustomKeyboardColors | null = null
  ): void {
    this.peripherals.setTheme(theme, variant, followAccentHex, customColors);
  }

  public setPrivacyMode(enabled: boolean): void {
    this.privacyMode = enabled;
    this.cancelSingleClick();
    if (this.longPressTimer !== null) window.clearTimeout(this.longPressTimer);
    this.longPressTimer = null;
    this.isPointerDown = false;
    if (this.heldPointer !== null && this.renderer.domElement.hasPointerCapture(this.heldPointer)) {
      this.renderer.domElement.releasePointerCapture(this.heldPointer);
    }
    this.heldPointer = null;
    this.suppressClickUntil = performance.now() + 500;
    this.behavior.setPrivacy(enabled);
    this.character.setGrabOffset(0, 0, 0, false);
    this.controls.enabled = true;
    this.syncBehavior();
    this.character.setFaceMood(enabled ? 'privacy' : 'aloof');
    if (enabled) {
      this.releaseInput();
      this.keyTimestamps = [];
    }
    this.wakeRenderLoop();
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

  private outfitZoom = 1;
  private deskPiece?: ReturnType<typeof festivePiece>;
  private treeFestivalReady = false;

  public setTreeFestivalReady(ready: boolean): void {
    this.treeFestivalReady = ready;
  }

  // Native click-through uses window fractions, independent of the monitor DPI.
  public deskTreeBounds(): number[] | null {
    if (!this.deskPiece || this.edgeDock !== 'none' || !this.peripherals.root.visible) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const projection = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    const box = new THREE.Box3().setFromObject(this.deskPiece.group).applyMatrix4(projection);
    if (box.isEmpty()) return null;
    return [
      (rect.left + (1 + box.min.x) * rect.width / 2) / innerWidth,
      (rect.top + (1 - box.max.y) * rect.height / 2) / innerHeight,
      (rect.left + (1 + box.max.x) * rect.width / 2) / innerWidth,
      (rect.top + (1 - box.min.y) * rect.height / 2) / innerHeight,
    ].map(n => Math.round(n * 200) / 200);
  }

  public hitsDeskTree(clientX: number, clientY: number): boolean {
    if (!this.deskPiece || this.edgeDock !== 'none') return false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return this.raycaster.intersectObject(this.deskPiece.group, true).some(hit => {
      for (let obj: THREE.Object3D | null = hit.object; obj; obj = obj.parent) if (!obj.visible) return false;
      return true;
    });
  }

  public setOutfit(outfit: Outfit): void {
    this.character.setOutfit(outfit);
    const deskId = outfit.desk;
    if (this.deskPiece?.id !== deskId) {
      this.deskPiece?.dispose();
      this.deskPiece = undefined;
      if (deskId) {
        const piece = festivePiece(deskId);
        this.deskPiece = piece;
        this.peripherals.deskPropAnchor.add(piece.group);
      }
    }
    this.outfitZoom = 1;
    this.activeUntilMs = performance.now() + 350;
  }

  public setAppearance(appearance: CharacterAppearance): void {
    this.character.setAppearance(appearance);
    this.featherMat.color.set(appearance.featherColor);
    this.featherMat.emissive.set(
      appearance.preset === 'mephisto-white' ? CROW_WHITE_SHADE : '#181a24'
    );
  }

  public setMicAccentColor(hex: string): void {
    this.character.setMicAccentColor(hex);
  }

  public setPreviewBehavior(state: BehaviorState3D, instant = false): void {
    if (this.edgeDock !== 'none') return;
    if (this.behavior.state === 'sing' && !this.behavior.preview) return;
    this.behavior.showPreview(state);
    this.callbacks.onBehavior?.(state, true);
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
    const wasPreview = this.behavior.preview;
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
        target.set(0.0, 1.38, -0.08);
        snapCam.position.set(0.0, 3.16, 5.08);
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
    if (!wasPreview) this.resumeBehavior();
    this.renderer.render(this.scene, this.camera);
    return results;
  }

  public renderSleepIconSnapshot(size = 512): string {
    const prevAppearance = this.character.getAppearance();
    const prevState = this.character.getBehaviorState();
    const wasPreview = this.behavior.preview;
    const prevW = Math.max(1, this.container.clientWidth);
    const prevH = Math.max(1, this.container.clientHeight);
    const prevPeripheralsVisible = this.peripherals.root.visible;

    const iconAppearance: CharacterAppearance = {
      preset: 'mephisto-dark',
      featherColor: '#24252c',
      wingColor: '#24252c',
      beakColor: '#3e414d',
      beakStyle: 'rounded',
      scleraColor: '#e0364a',
      pupilColor: '#111015',
      tuftStyle: 'trio',
      tuftColor: '#24252c',
      tailStyle: 'fan3',
      tailColor: '#24252c',
    };

    const snapCam = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
    const target = new THREE.Vector3(0.0, 0.96, -0.30);
    snapCam.position.set(0.0, 2.38, 3.35);
    snapCam.lookAt(target);

    const prevPr = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(size, size, false);

    this.character.setAppearance(iconAppearance);
    this.peripherals.root.visible = true;
    this.setPreviewBehavior('sleep', true);
    this.renderer.render(this.scene, snapCam);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = size;
    outCanvas.height = size;
    const ctx = outCanvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.38,
      size * 0.04,
      size * 0.5,
      size * 0.48,
      size * 0.65
    );
    grad.addColorStop(0, '#f4f6fa');
    grad.addColorStop(0.58, '#e6e9f1');
    grad.addColorStop(1, '#d6dbe6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(this.renderer.domElement, 0, 0, size, size);

    // Restore live viewport & state cleanly
    this.character.setAppearance(prevAppearance);
    this.peripherals.root.visible = prevPeripheralsVisible;
    this.renderer.setPixelRatio(prevPr);
    this.renderer.setSize(prevW, prevH);
    this.setPreviewBehavior(prevState, true);
    if (!wasPreview) this.resumeBehavior();
    this.renderer.render(this.scene, this.camera);

    return outCanvas.toDataURL('image/png');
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
    if (this.paused || (pressed && this.privacyMode)) return;
    const code = normalizeKeyCode3D(rawCode);
    const visualCode = this.peripherals.getVisualKeyCode(code);

    if (this.edgeDock !== 'none') {
      if (!pressed) {
        this.pressedKeys.delete(code);
        this.lastRepeatedStrokeAt.delete(code);
        return;
      }
      const now = Date.now();
      const wasHeld = this.pressedKeys.has(code);
      if (wasHeld && now - (this.lastRepeatedStrokeAt.get(code) ?? 0) < 90) return;
      this.lastRepeatedStrokeAt.set(code, now);
      this.pressedKeys.add(code);
      if (!wasHeld) this.keyTimestamps.push(now);
      this.behavior.work();
      const furiousKeys = this.keyTimestamps.filter(t => now - t <= 1700);
      if (this.behavior.state !== 'angry' && furiousKeys.length >= 15) {
        this.behavior.anger();
        this.keyTimestamps = [];
      }
      this.syncBehavior();
      this.character.triggerEdgeNod();
      this.wakeRenderLoop();
      return;
    }

    if (!pressed) {
      this.peripherals.setKeyPressed(visualCode, false);
      this.pressedKeys.delete(code);
      this.lastRepeatedStrokeAt.delete(code);
      return;
    }

    const now = Date.now();
    const wasHeld = this.pressedKeys.has(code);
    if (wasHeld && now - (this.lastRepeatedStrokeAt.get(code) ?? 0) < 80) return;
    this.lastRepeatedStrokeAt.set(code, now);
    if (this.behavior.preview) this.resumeBehavior();
    this.behavior.work();
    this.syncBehavior();
    // Input wakes the pet, but mirroring starts only after the angry pose arrives.
    if (this.behavior.state === 'waking' || this.behavior.state === 'sing') return;
    this.peripherals.setKeyPressed(visualCode, true);
    this.activeUntilMs = performance.now() + 700;

    this.pressedKeys.add(code);
    this.totalKeys += 1;
    if (!wasHeld) this.keyTimestamps.push(now);
    const apm = this.computeAPM(now);
    this.callbacks.onStats?.(this.totalKeys, apm);
    // Typing never awards starry eyes. Hammering the keyboard is supposed to *annoy* the bird —
    // the sparkle reward used to fire at 160 APM and stole the angry face from every fast typist.
    const furiousKeys = this.keyTimestamps.filter(t => now - t <= 1700);
    if (this.behavior.state !== 'angry' && furiousKeys.length >= 15) {
      this.behavior.anger();
      this.keyTimestamps = [];
      this.syncBehavior();
    }

    if (this.privacyMode || this.behavior.held || this.behavior.state === 'dizzy' || this.edgeDock !== 'none') return;

    const keyPos = this.peripherals.getKeyWorldTop(visualCode, new THREE.Vector3());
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
        // Was 0.52 / 0.72 — more than half of all keystrokes went to the beak, so fast typing
        // turned into a nonstop head-bobbing marathon. A peck should be the exception that makes
        // typing cute, not the default way the bird presses keys.
        const chance = code === 'Space' || code === 'Enter' || code === 'NumpadEnter' ? 0.34 : 0.18;
        useBeakOnly = Math.random() < chance;
      }
    }

    if (useBeakOnly) {
      // Throttle: nearby mode gets one peck per 280ms and rests after three in a row. Without this
      // a burst of typing still produced a machine-gun bob even with the lower odds. A custom key
      // list is an explicit request ("peck THIS key"), so it is allowed to be more eager.
      const custom = this.peckMode === 'custom';
      const minGap = custom ? 180 : 300;
      const streakLimit = custom ? 5 : 2;
      const restMs = custom ? 1000 : 2400;
      if (now - this.lastBeakPeckAt < minGap || now < this.beakPeckRestUntil) {
        useBeakOnly = false;
      } else {
        this.lastBeakPeckAt = now;
        this.beakPeckStreak += 1;
        if (this.beakPeckStreak >= streakLimit) {
          this.beakPeckStreak = 0;
          this.beakPeckRestUntil = now + restMs;
        }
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
    if (this.behavior.state === 'angry') this.character.triggerBounce(1.4);
  }

  public handleMouseMove(nx: number, ny: number, localNx = nx, localNy = ny): void {
    if (this.paused) return;
    if (Math.abs(nx - this.lastMouseNx) < 0.0005 && Math.abs(ny - this.lastMouseNy) < 0.0005 &&
        Math.abs(localNx - this.lastLocalMouseNx) < 0.0005 && Math.abs(localNy - this.lastLocalMouseNy) < 0.0005) {
      return;
    }
    const prevNx = this.lastMouseNx;
    const prevNy = this.lastMouseNy;
    this.lastMouseNx = nx;
    this.lastMouseNy = ny;
    this.lastLocalMouseNx = localNx;
    this.lastLocalMouseNy = localNy;
    const nowMs = Date.now();
    const sweepDist = Math.hypot(nx - prevNx, ny - prevNy);
    if (
      !this.privacyMode &&
      this.edgeDock === 'none' &&
      this.behavior.state !== 'angry' &&
      this.behavior.state !== 'sleep' &&
      this.behavior.state !== 'dizzy' &&
      sweepDist > 0.35 &&
      nowMs - this.lastMouseSweepAt < 140 &&
      nowMs - this.lastSparkleAt > 4500
    ) {
      this.lastSparkleAt = nowMs;
      this.character.triggerStarryEyes(2.8);
    }
    this.lastMouseSweepAt = nowMs;

    const gazeNx = this.eyeGazeMode === 'direct' ? localNx : Math.tanh(nx * 0.95);
    const gazeNy = this.eyeGazeMode === 'direct' ? localNy : Math.tanh(ny * 0.82);

    if (this.edgeDock !== 'none') {
      if (!this.privacyMode) {
        const gazeX = this.eyeGazeMode === 'direct' ? gazeNx : this.edgeDock === 'left'
          ? THREE.MathUtils.clamp((nx + 0.85) * 0.56, -0.35, 1.0)
          : THREE.MathUtils.clamp((nx - 0.85) * 0.56, -1.0, 0.35);
        this.character.setGazeTarget(gazeX, gazeNy);
      }
      return;
    }

    if (this.behavior.state === 'sleep' || this.behavior.state === 'waking' || this.behavior.state === 'sing') {
      this.behavior.work();
      this.syncBehavior();
      return;
    }

    if (this.mouseWorkTimer === null) this.mouseWorkTimer = window.setTimeout(() => {
      this.mouseWorkTimer = null;
      if (performance.now() - this.lastPetAt > 180 && !this.isPointerDown) {
        this.behavior.work();
        this.syncBehavior();
      }
    }, 120);

    if (!this.privacyMode) {
      this.character.setGazeTarget(gazeNx, gazeNy);
      this.peripherals.setMouseNormalized(nx, ny);
      this.mouseActiveTimer = 1.5;
    }
  }

  public handleMouseClick(button: 'left' | 'right' | 'middle', pressed: boolean): void {
    if (this.paused || this.edgeDock !== 'none') return;
    if (this.behavior.state === 'sleep' || this.behavior.state === 'waking' || this.behavior.state === 'sing') {
      if (pressed) {
        this.behavior.work();
        this.syncBehavior();
      } else {
        this.peripherals.setMouseClick(button, false);
      }
      return;
    }
    this.peripherals.setMouseClick(button, pressed);
    if (!pressed && button === this.activeMouseClick) this.activeMouseClick = 'none';
    if (this.privacyMode || this.isPointerDown || this.behavior.held) return;
    if (pressed) {
      this.behavior.work();
      this.syncBehavior();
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
    if (this.paused || this.edgeDock !== 'none') return;
    this.behavior.work();
    this.syncBehavior();
    if (this.behavior.state === 'waking' || this.behavior.state === 'sing') return;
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
      const spreadScale = 1.45 + Math.random() * 0.45;
      mesh.scale.setScalar(spreadScale);
      mesh.position.set(
        headPos.x + (Math.random() - 0.5) * 0.72,
        headPos.y - 0.25 + Math.random() * 0.18,
        headPos.z + (Math.random() - 0.5) * 0.45
      );
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      this.scene.add(mesh);
      this.feathers.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 0.85,
          0.32 + Math.random() * 0.48,
          (Math.random() - 0.5) * 0.65
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 6,
          (Math.random() - 0.5) * 6,
          (Math.random() - 0.5) * 6
        ),
        swayPhase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 1.5 + Math.random() * 0.5,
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
    if (!this.autoDemo || this.privacyMode || this.edgeDock !== 'none') return;

    this.demoPhaseTimer -= dt;
    if (this.demoPhaseTimer <= 0) {
      this.demoPhase = this.demoPhase === 'type' ? 'mouse' : 'type';
      this.demoPhaseTimer = this.demoPhase === 'type' ? 5.5 : 4.2;
      if (this.demoPhase === 'type') {
        this.mouseActiveTimer = 0;
      }
    }

    if (this.demoPhase === 'mouse') {
      // Calm, unhurried mouse glide + gentle clicks
      this.demoCursorAngle += dt * 0.85;
      const nx = Math.sin(this.demoCursorAngle) * 0.55;
      const ny = Math.cos(this.demoCursorAngle * 1.2) * 0.42;
      this.handleMouseMove(nx, ny);
      this.demoTimer -= dt;
      if (this.demoTimer <= 0) {
        const btn = Math.random() < 0.75 ? 'left' : 'right';
        this.handleMouseClick(btn, true);
        this.callbacks.onDemoMouseClick?.();
        window.setTimeout(() => this.handleMouseClick(btn, false), 120);
        this.demoTimer = 1.15;
      }
    } else {
      this.demoTimer -= dt;
      if (this.demoTimer <= 0) {
        const demoSequence = [
          'KeyM', 'KeyE', 'KeyP', 'KeyH', 'KeyI', 'KeyS', 'KeyT', 'KeyO',
          'Space', 'KeyC', 'KeyH', 'KeyI', 'KeyC', 'KeyK', 'Enter',
        ];
        const available = this.peripherals.getAvailableKeyCodes();
        let code = demoSequence[this.demoKeyIndex % demoSequence.length];
        if (!available.includes(code)) {
          code = available[Math.floor(Math.random() * available.length)];
        }
        this.demoKeyIndex += 1;
        this.handleKey(code, true);
        this.callbacks.onDemoKey?.();
        window.setTimeout(() => this.handleKey(code, false), 130);
        this.demoTimer = 0.38 + Math.random() * 0.22;
      }
    }
  }

  private updateWings(dt: number): void {
    const mouseSide = this.peripherals.getMouseViewerSide();
    this.character.setIdleMouseSide(mouseSide, !this.privacyMode && this.edgeDock === 'none');
    if (this.mouseActiveTimer > 0) {
      this.mouseActiveTimer = Math.max(0, this.mouseActiveTimer - dt);
    }

    const curState = this.character.getBehaviorState();

    // KuroCat parity: one scalar eases in *both* directions (`approach(14, dt)`) and the pose is a
    // smoothstep-warped mix between rest and cover. No separate "lift" and "put-down" animations —
    // the wings travel one continuous path up and back down, which is why it can be quick without
    // reading as a snap.
    const privacyWanted = this.privacyMode && this.edgeDock === 'none' ? 1 : 0;
    this.privacyClose += (privacyWanted - this.privacyClose) * (1 - Math.exp(-14 * dt));
    const privacyCover = THREE.MathUtils.smoothstep(this.privacyClose, 0.05, 0.92);

    const updateOne = (side: 'left' | 'right', st: WingControllerState) => {
      if (this.privacyMode && this.edgeDock === 'none') {
        // Base pose stays folded while the mask is up; the cover mix below lifts it. Keeping the
        // base at rest means the moment the mask releases there is nothing to catch up on — the
        // wings only have to travel back along the blend.
        // Perched on the screen edge the mask is skipped on purpose: the bird is already half hidden
        // behind the edge, and raised wings there read as a stray pair of hands growing out of its
        // shoulders. A closed eye is all the "not looking" signal that pose needs.
        st.mode = 'rest';
        st.holdTimer = 0;
        st.strikePhase = 0;
        this.character.getRestWingTipWorld(side, st.targetTip);
      } else if (this.edgeDock !== 'none') {
        if (this.edgePullPopped) {
          st.mode = 'rest';
          st.holdTimer = 0;
          st.strikePhase = 0;
          this.character.getGrabWingTipWorld(side, st.targetTip);
        } else {
          st.mode = 'rest';
          st.holdTimer = 0;
          st.strikePhase = 0;
          this.character.getEdgeWingTipWorld(side, st.targetTip);
        }
      } else if (this.behavior.state === 'waking' || curState === 'dizzy' || curState === 'sleep') {
        st.mode = 'rest';
        st.holdTimer = 0;
        st.strikePhase = 0;
        this.character.getRestWingTipWorld(side, st.targetTip);
      } else if (this.behavior.held || curState === 'grabbed') {
        // Pin BOTH wings snugly inside the hugging hands (both real grab and preview!)
        st.mode = 'rest';
        st.holdTimer = 0;
        this.character.getGrabWingTipWorld(side, st.targetTip);
        st.strikePhase = 0;
      } else if (curState === 'sing') {
        st.mode = 'rest';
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
        } else if (st.holdTimer <= 0 && this.pressedKeys.size === 0) {
          st.mode = 'rest';
          this.character.getRestWingTipWorld(side, st.targetTip);
        }
      }

      if (st.strikePhase > 0) {
        st.strikePhase = Math.max(0, st.strikePhase - dt * 6.5);
      }

      // Snappy lerp when striking keys or tracking mouse, silky ease when returning to rest.
      const waking = this.behavior.state === 'waking';
      const followSpeed = waking
        ? 5
        : st.mode === 'type'
        ? 28
        : st.mode === 'mouse'
        ? 18
        : 9;
      const alpha = 1 - Math.exp(-followSpeed * dt);
      st.curTip.lerp(st.targetTip, alpha);

      // Rhythmic downward press dip & arched flight envelope
      const strikeArch =
        st.mode === 'type'
          ? Math.sin(st.strikePhase * Math.PI) * 0.24
          : st.mode === 'mouse'
          ? 0.025
          : 0.0;

      // KuroCat parity: the rendered tip is `mix(rest, cover, privacyCover)`, i.e. the wings are
      // lifted off the flank and put back on it along one straight path driven by the same weight
      // that widens the blade. Nothing to cross-fade, nothing to overshoot.
      const tipWithTap = this.tmpVec.copy(st.curTip);
      if (privacyCover > 0.0005) {
        this.character.getPrivacyWingTipWorld(side, this.tmpWingCtrl);
        tipWithTap.lerp(this.tmpWingCtrl, privacyCover);
      }
      if (st.mode === 'type') {
        tipWithTap.y += Math.sin(st.strikePhase * Math.PI) * 0.055 - (1 - st.strikePhase) * 0.012;
      } else if (st.mode === 'mouse' && this.activeMouseClick !== 'none') {
        tipWithTap.y -= 0.020;
      }

      this.character.updateWing(side, tipWithTap, st.mode, strikeArch, dt, privacyCover);
    };

    updateOne('left', this.leftWingState);
    updateOne('right', this.rightWingState);

    // Smoothly reset gaze & mouse offset when idle, while keeping natural asymmetrical stance toward mouse!
    if (this.mouseActiveTimer <= 0 && this.edgeDock === 'none') {
      this.character.setGazeTarget(0, 0);
      this.peripherals.setMouseNormalized(0, 0);
    }

    if (
      this.privacyMode ||
      (this.leftWingState.mode === 'rest' && this.rightWingState.mode === 'rest')
    ) {
      this.character.setBodyScoot(0);
    } else if (this.mouseActiveTimer > 0 && this.pressedKeys.size === 0) {
      // Reach with the mouse-side wing while the body stays planted.
      this.character.setBodyScoot(0);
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
    if (!this.userHasOrbited && !this.resettingCamera) {
      this.camera.position.copy(this.idealCamPos);
      this.controls.target.copy(this.idealCamTarget);
      this.controls.update();
    }
  }

  private projectObjectNdcRangeX(
    obj: THREE.Object3D
  ): { minX: number; maxX: number; centerY: number; centerZ: number } | null {
    obj.updateMatrixWorld(true);
    this.tmpBox.setFromObject(obj);
    if (this.tmpBox.isEmpty()) return null;
    const { min, max } = this.tmpBox;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let ix = 0; ix < 2; ix++) {
      const x = ix === 0 ? min.x : max.x;
      for (let iy = 0; iy < 2; iy++) {
        const y = iy === 0 ? min.y : max.y;
        for (let iz = 0; iz < 2; iz++) {
          const z = iz === 0 ? min.z : max.z;
          this.tmpCorner.set(x, y, z).project(this.camera);
          if (this.tmpCorner.x < minX) minX = this.tmpCorner.x;
          if (this.tmpCorner.x > maxX) maxX = this.tmpCorner.x;
        }
      }
    }
    return {
      minX,
      maxX,
      centerY: (min.y + max.y) * 0.5,
      centerZ: (min.z + max.z) * 0.5,
    };
  }

  private fitHeldTuftInView(dt: number): void {
    let targetZoom = this.outfitZoom;
    if (this.behavior.held || this.behavior.state === 'grabbed') {
      const tuft = this.character.anchors.hat.children.length ? this.character.anchors.hat : this.character.tuftGroup;
      tuft.updateWorldMatrix(true, true);
      this.camera.updateMatrixWorld();
      this.tmpBox.setFromObject(tuft);
      if (!this.tmpBox.isEmpty()) {
        let top = 0;
        const { min, max } = this.tmpBox;
        for (const x of [min.x, max.x]) {
          for (const z of [min.z, max.z]) {
            top = Math.max(top, this.tmpCorner.set(x, max.y, z).project(this.camera).y);
          }
        }
        if (top > 0) targetZoom = Math.min(targetZoom, 0.91 * this.camera.zoom / top);
      }
    }
    const zoom = targetZoom < this.camera.zoom
      ? targetZoom
      : THREE.MathUtils.lerp(this.camera.zoom, targetZoom, 1 - Math.exp(-8 * dt));
    if (Math.abs(zoom - this.camera.zoom) > 0.00001) {
      this.camera.zoom = Math.abs(zoom - this.outfitZoom) < 0.001 ? this.outfitZoom : zoom;
      this.camera.updateProjectionMatrix();
    }
  }

  private fitPullingKeyboardInView(): void {
    const root = this.peripherals.root;
    if (!root.visible) return;
    if (this.edgeDock === 'none' && !this.resettingCamera && Math.abs(this.edgeKeyboardOffsetX) < 0.01) return;

    this.camera.updateMatrixWorld();
    const limit = 0.94;
    let range = this.projectObjectNdcRangeX(root);
    if (!range) return;

    // 1. Uniformly scale keyboard+mouse down if its actual 3D bounding box exceeds the current camera view width
    const projectedWidth = range.maxX - range.minX;
    if (projectedWidth > limit * 2) {
      root.scale.multiplyScalar((limit * 2) / projectedWidth);
      range = this.projectObjectNdcRangeX(root);
      if (!range) return;
      const refinedWidth = range.maxX - range.minX;
      if (refinedWidth > limit * 2) {
        root.scale.multiplyScalar((limit * 2) / refinedWidth);
        range = this.projectObjectNdcRangeX(root);
        if (!range) return;
      }
    }

    // 2. Clamp horizontal translation into [-limit, +limit] while preserving follow motion inside safe bounds
    const shiftNdc =
      range.minX < -limit
        ? -limit - range.minX
        : range.maxX > limit
        ? limit - range.maxX
        : 0;
    if (Math.abs(shiftNdc) < 0.0005) return;

    const worldCenterX = (this.tmpBox.min.x + this.tmpBox.max.x) * 0.5;
    const ndcA = this.tmpCorner.set(worldCenterX, range.centerY, range.centerZ).project(this.camera).x;
    const ndcB = this.tmpCorner.set(worldCenterX + 1, range.centerY, range.centerZ).project(this.camera).x;
    const ndcPerWorld = ndcB - ndcA;
    if (Math.abs(ndcPerWorld) < 0.001) return;

    root.position.x += shiftNdc / ndcPerWorld;
    const finalRange = this.projectObjectNdcRangeX(root);
    if (finalRange) {
      const residual =
        finalRange.minX < -limit
          ? -limit - finalRange.minX
          : finalRange.maxX > limit
          ? limit - finalRange.maxX
          : 0;
      if (Math.abs(residual) > 0.001) {
        root.position.x += residual / ndcPerWorld;
      }
    }
  }

  private wakeRenderLoop(): void {
    if (this.disposed || this.idleTimerId === null || !this.tickFn) return;
    window.clearTimeout(this.idleTimerId);
    this.idleTimerId = null;
    if (this.rafId === null) {
      this.rafId = requestAnimationFrame(this.tickFn);
    }
  }

  private startLoop(): void {
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      this.rafId = null;

      const state = this.behavior.state;
      const smoothMotion =
        this.edgeDock !== 'none' ||
        this.edgePreview !== 'none' ||
        this.edgePreviewBlend > 0.01 ||
        this.resettingCamera ||
        this.camera.zoom !== this.outfitZoom ||
        this.isPointerDown ||
        this.feathers.length > 0 ||
        this.moodSprites.length > 0 ||
        state === 'sing' ||
        state === 'angry' ||
        state === 'happy' ||
        state === 'dizzy' ||
        nowMs < this.activeUntilMs;

      // Active / interacting: always run at smooth 60 FPS even in lightweight mode.
      // Only throttle down via setTimeout when truly idle or sleeping.
      const targetFps = smoothMotion
        ? 60
        : this.lightweightMode
          ? (state === 'sleep' ? 4 : 18)
          : 30;

      if (smoothMotion || !this.lightweightMode) {
        const toleranceMs = targetFps >= 60 ? 3 : 1;
        if (nowMs - this.lastFrameMs < 1000 / targetFps - toleranceMs) {
          this.rafId = requestAnimationFrame(tick);
          return;
        }
      }

      const dt = Math.min(0.1, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;

      if (this.paused || document.hidden) {
        this.rafId = requestAnimationFrame(tick);
        return;
      }

      this.behavior.update(dt);
      this.syncBehavior();

      if (this.petParticleCooldown > 0) this.petParticleCooldown -= dt;

      this.updateAutoDemo(dt);
      this.peripherals.update(dt);
      this.character.update(dt);
      this.edgePreviewBlend += ((this.edgePreview !== 'none' ? 1 : 0) - this.edgePreviewBlend) * (1 - Math.exp(-14 * dt));
      if (this.edgePreview === 'none' && this.edgePreviewBlend < 0.004) this.edgePreviewBlend = 0;
      const keyboardReveal = 1 - this.character.getEdgeBlend();
      const keyboardOffsetTarget = this.edgeDock === 'none'
        ? (this.edgePreview === 'none' ? 0 : this.character.getCurrentWorldX() * this.edgePreviewBlend)
        : this.character.getCurrentWorldX() * keyboardReveal;
      this.edgeKeyboardOffsetX += (keyboardOffsetTarget - this.edgeKeyboardOffsetX) * (1 - Math.exp(-18 * dt));
      this.peripherals.root.visible = keyboardReveal > 0.01;
      this.peripherals.root.position.x += this.edgeKeyboardOffsetX;
      // Desk sinks away with the perch amount instead of blinking out (KuroCat lowers its desk by
      // `peek * 1.65`), so grabbing the bird from the edge slides the keyboard back up into frame.
      this.peripherals.root.position.y -= (1 - keyboardReveal) * 1.0;
      this.peripherals.root.scale.setScalar(0.75 + keyboardReveal * 0.25);
      this.updateWings(dt);
      this.updateParticles(dt);
      this.deskPiece?.animate?.(nowMs * 0.001, this.treeFestivalReady);

      // Hard-hide the fake contact shadow the moment the bird starts heading for an edge
      // (matches KuroCat: `catShadow.visible = peek < 0.35`). The opacity ramp below is kept
      // as a second, smooth fallback for the transition frames.
      this.contactShadowGroup.visible = this.character.getEdgeBlend() < 0.35;
      this.contactShadowGroup.position.x = this.character.getCurrentWorldX();
      this.contactShadowMat.opacity = this.contactShadowFullOpacity * keyboardReveal;

      // Ride the peek spring: while the perch unwinds (or winds up) the framing has to chase it
      // every frame, otherwise the camera would still be parked at the edge after the bird is pulled out.
      if (this.character.getEdgeBlend() > 0.001) {
        this.computeIdealCamera();
        this.resettingCamera = true;
      }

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
      this.fitHeldTuftInView(dt);
      this.fitPullingKeyboardInView();
      this.renderer.render(this.scene, this.camera);

      if (this.lightweightMode && !smoothMotion) {
        const sleepMs = Math.max(16, Math.round(1000 / targetFps));
        this.idleTimerId = window.setTimeout(() => {
          this.idleTimerId = null;
          if (!this.disposed && this.rafId === null) {
            this.rafId = requestAnimationFrame(tick);
          }
        }, sleepMs);
      } else {
        this.rafId = requestAnimationFrame(tick);
      }
    };

    this.tickFn = tick;
    this.rafId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.character.setOutfit({});
    this.deskPiece?.dispose();
    this.deskPiece = undefined;
    this.disposed = true;
    this.interactionEvents.abort();
    this.clearWindowDragState();
    if (this.longPressTimer !== null) window.clearTimeout(this.longPressTimer);
    if (this.mouseWorkTimer !== null) window.clearTimeout(this.mouseWorkTimer);
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.idleTimerId !== null) window.clearTimeout(this.idleTimerId);
    this.idleTimerId = null;
    if (this.singleClickTimer !== null) window.clearTimeout(this.singleClickTimer);
    this.resizeObserver.disconnect();
    this.contactShadowMat.map?.dispose();
    this.contactShadowMat.dispose();
    this.envTexture.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
