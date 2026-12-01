import { createMephistoSVG } from './mephistoSvg';
import {
  computeKeyboardKeys,
  normalizeKeyCode,
  renderKeyboardSVG,
  type ComputedKey,
} from './keyboardLayout';
import { loadMephistoSprites } from './spriteKeyer';
import type {
  DeskTheme,
  KeyEventPayload,
  KeyboardOrientation,
  MephistoMood,
  MouseEventPayload,
} from './types';

export const MOOD_LIST_2D: { id: MephistoMood; label: string }[] = [
  { id: 'normal', label: '可以' },
  { id: 'privacy', label: '没眼看' },
  { id: 'angry', label: '生气' },
  { id: 'bored', label: '无聊' },
  { id: 'sleep', label: '晚安' },
  { id: 'thinking', label: '沉思' },
  { id: 'proud', label: '得意' },
  { id: 'elegant', label: '优雅' },
  { id: 'alert', label: '!' },
  { id: 'reject', label: '拒绝' },
  { id: 'dizzy', label: '晕' },
];

const QUOTES_2D = [
  '嘎！（监工中）',
  '就这？敲快点。',
  '秦彻让你注意休息。',
  '别偷懒，我在盯着你。',
  '优雅，太优雅了。',
  '红宝石归我，Bug 归你。',
  '嗯？在干嘛呢。',
];

const GRAB_QUOTES = [
  '放开我！嘎！',
  '喂！别把我拔出来！',
  '干嘛突然抱我……',
  '秦彻！有人欺负乌鸦！',
];

const DIZZY_QUOTES = [
  '转、转晕了……嘎……',
  '星星……好多红宝石……',
  '别晃了……要散架了……',
];

const LEFT_SHOULDER = { x: 186, y: 158 };
const RIGHT_SHOULDER = { x: 322, y: 158 };
const LEFT_WING_REST = { x: 174, y: 236 };
const RIGHT_WING_REST = { x: 334, y: 236 };

interface WingPoint {
  x: number;
  y: number;
}

interface WingState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  press: number;
  targetPress: number;
  overrideActive: boolean;
  resetTimer: number | null;
}

function transformRigPoint(
  px: number,
  py: number,
  ox: number,
  oy: number,
  angleDeg: number
): WingPoint {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - 254;
  const dy = py - 190;
  return {
    x: 254 + dx * cos - dy * sin + ox,
    y: 190 + dx * sin + dy * cos + oy,
  };
}

function buildCrowWing(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  side: 'left' | 'right'
): { body: string; crease: string } {
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.max(34, Math.hypot(dx, dy));
  const ux = dx / dist;
  const uy = dy / dist;

  const sign = side === 'left' ? 1 : -1;
  const nx = -uy * sign;
  const ny = ux * sign;

  const pt = (along: number, out: number): [number, number] => [
    sx + ux * (dist * along) + nx * out,
    sy + uy * (dist * along) + ny * out,
  ];

  const [capTopX, capTopY] = pt(-0.08, 2);
  const [sOutX, sOutY] = pt(0.06, 20);
  const [sInX, sInY] = pt(0.06, -14);

  const midOut = Math.min(38, 30 + dist * 0.055);
  const [c1OutX, c1OutY] = pt(0.26, midOut);
  const [c2OutX, c2OutY] = pt(0.56, midOut);

  const [f1StartX, f1StartY] = pt(0.7, 24);
  const [f1CtrlX, f1CtrlY] = pt(0.8, 26);
  const [f1DipX, f1DipY] = pt(0.78, 15);

  const [tipCtrl1X, tipCtrl1Y] = pt(0.96, 17);
  const [tipEndX, tipEndY] = [tx + ux * 6, ty + uy * 6];
  const [tipCtrl2X, tipCtrl2Y] = pt(0.96, -15);

  const [inCtrl1X, inCtrl1Y] = pt(0.62, -18);
  const [inCtrl2X, inCtrl2Y] = pt(0.28, -17);

  const body = `
    M ${capTopX.toFixed(1)} ${capTopY.toFixed(1)}
    Q ${(capTopX + nx * 18).toFixed(1)} ${(capTopY + ny * 18).toFixed(1)}, ${sOutX.toFixed(1)} ${sOutY.toFixed(1)}
    C ${c1OutX.toFixed(1)} ${c1OutY.toFixed(1)}, ${c2OutX.toFixed(1)} ${c2OutY.toFixed(1)}, ${f1StartX.toFixed(1)} ${f1StartY.toFixed(1)}
    Q ${f1CtrlX.toFixed(1)} ${f1CtrlY.toFixed(1)}, ${f1DipX.toFixed(1)} ${f1DipY.toFixed(1)}
    Q ${tipCtrl1X.toFixed(1)} ${tipCtrl1Y.toFixed(1)}, ${tipEndX.toFixed(1)} ${tipEndY.toFixed(1)}
    Q ${tipCtrl2X.toFixed(1)} ${tipCtrl2Y.toFixed(1)}, ${inCtrl1X.toFixed(1)} ${inCtrl1Y.toFixed(1)}
    Q ${inCtrl2X.toFixed(1)} ${inCtrl2Y.toFixed(1)}, ${sInX.toFixed(1)} ${sInY.toFixed(1)}
    Q ${(capTopX - nx * 14).toFixed(1)} ${(capTopY - ny * 14).toFixed(1)}, ${capTopX.toFixed(1)} ${capTopY.toFixed(1)}
    Z
  `;

  const [cr1x, cr1y] = pt(0.38, 4);
  const [cr2x, cr2y] = pt(0.62, 7);
  const [cr3x, cr3y] = pt(0.78, 3);
  const crease = `M ${cr1x.toFixed(1)} ${cr1y.toFixed(1)} Q ${cr2x.toFixed(1)} ${cr2y.toFixed(1)}, ${cr3x.toFixed(1)} ${cr3y.toFixed(1)}`;

  return { body, crease };
}

export interface Pet2DCallbacks {
  onSpeak?: (text: string, durationMs?: number) => void;
  onMoodChanged?: (mood: MephistoMood) => void;
}

export class Mephisto2DController {
  private container: HTMLElement;
  private callbacks: Pet2DCallbacks;

  private svg!: SVGSVGElement;
  private rigSyncGroups!: NodeListOf<SVGGElement>;
  private lowerClipRect!: SVGRectElement;
  private hitbox!: SVGGElement;
  private spriteEl!: SVGImageElement;
  private kbKeysLayer!: SVGGElement;
  private wingLeftPath!: SVGPathElement;
  private wingLeftCrease!: SVGPathElement;
  private wingRightPath!: SVGPathElement;
  private wingRightCrease!: SVGPathElement;
  private rejectAnchor!: SVGGElement;
  private wineAnchor!: SVGGElement;
  private miniMouse!: SVGGElement;
  private mouseBtnLeft!: SVGPathElement;
  private mouseBtnRight!: SVGPathElement;
  private particleLayer!: SVGGElement;

  private keyMap: Map<string, ComputedKey> = new Map();
  private keyEls: Map<string, SVGGElement> = new Map();
  private pressedKeys: Set<string> = new Set();

  private currentMood: MephistoMood = 'normal';
  private lockedMood: MephistoMood | null = null;
  private deskTheme: DeskTheme = 'obsidian';
  private kbOrientation: KeyboardOrientation = 'mephisto';

  private totalKeys = 0;
  private paused = true;

  private mouseX = 42;
  private mouseY = 248;

  private rigX = 0;
  private rigY = 0;
  private rigRot = 0;
  private targetLeanX = 0;
  private targetLeanRot = 0;
  private dragOffsetX = 0;
  private dragOffsetY = 0;
  private dragTilt = 0;
  private leanResetTimer: number | null = null;

  private leftWing: WingState = {
    x: LEFT_WING_REST.x,
    y: LEFT_WING_REST.y,
    targetX: LEFT_WING_REST.x,
    targetY: LEFT_WING_REST.y,
    press: 0,
    targetPress: 0,
    overrideActive: false,
    resetTimer: null,
  };
  private rightWing: WingState = {
    x: RIGHT_WING_REST.x,
    y: RIGHT_WING_REST.y,
    targetX: RIGHT_WING_REST.x,
    targetY: RIGHT_WING_REST.y,
    press: 0,
    targetPress: 0,
    overrideActive: false,
    resetTimer: null,
  };

  private pressTimer: number | null = null;
  private isGrabbed = false;
  private grabStartX = 0;
  private grabStartY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private shakeEnergy = 0;
  private dizzyRecoverTimer: number | null = null;

  constructor(container: HTMLElement, callbacks: Pet2DCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.mount();
    this.rebuildKeyboard();
    this.startLoop();
    void this.loadSprites();
  }

  private async loadSprites(): Promise<void> {
    try {
      const sprites = await loadMephistoSprites();
      this.spriteEl.setAttribute('href', sprites.headCollar);
    } catch (err) {
      console.warn('2D Mephisto sprites unavailable, using vector fallback:', err);
    }
  }

  private mount(): void {
    this.container.innerHTML = `<div class="pet-stage-2d">${createMephistoSVG()}</div>`;
    this.svg = this.container.querySelector('#mephisto-svg') as unknown as SVGSVGElement;
    this.rigSyncGroups = this.svg.querySelectorAll('.rig-transform-sync');
    this.lowerClipRect = this.svg.querySelector(
      '#lower-body-clip-rect'
    ) as unknown as SVGRectElement;
    this.hitbox = this.svg.querySelector('#mephisto-hitbox') as unknown as SVGGElement;
    this.spriteEl = this.svg.querySelector('#mephisto-sprite') as unknown as SVGImageElement;
    this.kbKeysLayer = this.svg.querySelector('#keyboard-keys-layer') as unknown as SVGGElement;
    this.wingLeftPath = this.svg.querySelector('#wing-left-path') as unknown as SVGPathElement;
    this.wingLeftCrease = this.svg.querySelector('#wing-left-crease') as unknown as SVGPathElement;
    this.wingRightPath = this.svg.querySelector('#wing-right-path') as unknown as SVGPathElement;
    this.wingRightCrease = this.svg.querySelector('#wing-right-crease') as unknown as SVGPathElement;
    this.rejectAnchor = this.svg.querySelector('#prop-reject-anchor') as unknown as SVGGElement;
    this.wineAnchor = this.svg.querySelector('#prop-wine-anchor') as unknown as SVGGElement;
    this.miniMouse = this.svg.querySelector('#mini-mouse') as unknown as SVGGElement;
    this.mouseBtnLeft = this.svg.querySelector('#mouse-btn-left') as unknown as SVGPathElement;
    this.mouseBtnRight = this.svg.querySelector('#mouse-btn-right') as unknown as SVGPathElement;
    this.particleLayer = this.svg.querySelector('#particle-layer') as unknown as SVGGElement;

    this.container.addEventListener('dblclick', () => {
      if (this.paused || this.isGrabbed) return;
      this.triggerCaw();
    });

    this.bindGrabAndShake();
  }

  private bindGrabAndShake(): void {
    const startGrab = (clientX: number, clientY: number) => {
      this.isGrabbed = true;
      this.grabStartX = clientX;
      this.grabStartY = clientY;
      this.lastPointerX = clientX;
      this.lastPointerY = clientY;
      this.dragOffsetX = 0;
      this.dragOffsetY = 0;
      this.dragTilt = 0;
      this.shakeEnergy = 0;

      if (this.dizzyRecoverTimer) {
        clearTimeout(this.dizzyRecoverTimer);
        this.dizzyRecoverTimer = null;
      }

      this.svg.classList.add('is-grabbed');
      if (this.currentMood !== 'dizzy') {
        const quote = GRAB_QUOTES[Math.floor(Math.random() * GRAB_QUOTES.length)];
        this.callbacks.onSpeak?.(quote, 1800);
      }
    };

    const endGrab = () => {
      if (this.pressTimer) {
        clearTimeout(this.pressTimer);
        this.pressTimer = null;
      }
      if (!this.isGrabbed) return;

      this.isGrabbed = false;
      this.dragOffsetX = 0;
      this.dragOffsetY = 0;
      this.dragTilt = 0;
      this.svg.classList.remove('is-grabbed');

      if (this.currentMood === 'dizzy' && this.lockedMood !== 'dizzy') {
        if (this.dizzyRecoverTimer) clearTimeout(this.dizzyRecoverTimer);
        this.dizzyRecoverTimer = window.setTimeout(() => {
          if (this.currentMood === 'dizzy' && this.lockedMood !== 'dizzy') {
            this.setMood(this.lockedMood ?? 'normal');
            this.triggerBounce();
            this.callbacks.onSpeak?.('呼……差点被你晃散架。', 2000);
          }
        }, 4200);
      }
    };

    this.hitbox.addEventListener('pointerdown', (e) => {
      if (this.paused || e.button !== 0) return;
      e.stopPropagation();
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (this.pressTimer) clearTimeout(this.pressTimer);
      this.pressTimer = window.setTimeout(() => {
        startGrab(this.lastPointerX, this.lastPointerY);
      }, 200);
    });

    window.addEventListener('pointermove', (e) => {
      if (this.paused || !this.isGrabbed) return;
      const vx = e.clientX - this.lastPointerX;
      const vy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      this.dragOffsetX = Math.max(-62, Math.min(62, (e.clientX - this.grabStartX) * 0.65));
      this.dragOffsetY = Math.max(-28, Math.min(26, (e.clientY - this.grabStartY) * 0.5));
      this.dragTilt = Math.max(-24, Math.min(24, vx * 1.1 + this.dragOffsetX * 0.14));

      const speed = Math.hypot(vx, vy);
      if (speed > 4) {
        this.shakeEnergy += speed * 1.35;
        if (speed > 18 && Math.random() < 0.28) {
          this.spawnFeather(215 + Math.random() * 80, 90 + Math.random() * 60);
        }
        if (this.shakeEnergy >= 1100 && this.currentMood !== 'dizzy') {
          this.setMood('dizzy');
          const quote = DIZZY_QUOTES[Math.floor(Math.random() * DIZZY_QUOTES.length)];
          this.callbacks.onSpeak?.(quote, 3200);
          this.spawnFeather(225, 85);
          this.spawnFeather(285, 100);
        }
      }
    });

    window.addEventListener('pointerup', endGrab);
    window.addEventListener('pointercancel', endGrab);
    window.addEventListener('blur', endGrab);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setOrientation(orient: KeyboardOrientation): void {
    this.kbOrientation = orient;
    this.rebuildKeyboard();
  }

  public setDeskTheme(theme: DeskTheme): void {
    this.deskTheme = theme;
    this.svg.classList.toggle('theme-obsidian', this.deskTheme === 'obsidian');
    this.svg.classList.toggle('theme-wood', this.deskTheme === 'wood');
  }

  public getCurrentMood(): MephistoMood {
    return this.currentMood;
  }

  public lockMood(mood: MephistoMood): void {
    this.lockedMood = mood === 'normal' ? null : mood;
    this.setMood(mood);
  }

  public setMood(mood: MephistoMood): void {
    this.svg.classList.remove(`mood-${this.currentMood}`);
    this.currentMood = mood;
    this.svg.classList.add(`mood-${mood}`);

    this.leftWing.overrideActive = false;
    this.rightWing.overrideActive = false;
    this.leftWing.targetPress = 0;
    this.rightWing.targetPress = 0;

    if (mood === 'alert' || mood === 'angry' || mood === 'proud') {
      this.triggerBounce();
    }
    this.callbacks.onMoodChanged?.(mood);
  }

  public triggerCaw(text?: string, durationMs = 2600): void {
    const quote = text ?? QUOTES_2D[Math.floor(Math.random() * QUOTES_2D.length)];
    this.callbacks.onSpeak?.(quote, durationMs);
    this.triggerBounce();
    this.spawnFeather(254, 125);
  }

  private rebuildKeyboard(): void {
    this.keyMap = computeKeyboardKeys(this.kbOrientation);
    this.kbKeysLayer.innerHTML = renderKeyboardSVG(this.keyMap, this.kbOrientation);
    this.keyEls.clear();
    this.kbKeysLayer.querySelectorAll<SVGGElement>('.kb-key').forEach((el) => {
      const code = el.dataset.code;
      if (code) this.keyEls.set(code, el);
    });
  }

  private leanToward(targetX: number): void {
    this.targetLeanX = Math.max(-24, Math.min(20, (targetX - 254) * 0.14));
    this.targetLeanRot = Math.max(-5, Math.min(5, (targetX - 254) * 0.03));

    if (this.leanResetTimer) clearTimeout(this.leanResetTimer);
    this.leanResetTimer = window.setTimeout(() => {
      if (this.pressedKeys.size === 0) {
        this.targetLeanX = 0;
        this.targetLeanRot = 0;
      }
    }, 360);
  }

  private tapWing(side: 'left' | 'right', tx: number, ty: number, holdMs = 170): void {
    const state = side === 'left' ? this.leftWing : this.rightWing;
    state.overrideActive = true;
    state.targetX = tx;
    state.targetY = ty;
    state.targetPress = 1;
    this.leanToward(tx);

    if (state.resetTimer) clearTimeout(state.resetTimer);
    state.resetTimer = window.setTimeout(() => {
      state.targetPress = 0;
      if (this.pressedKeys.size === 0) {
        state.overrideActive = false;
      }
    }, holdMs);
  }

  public handleKey(payload: KeyEventPayload): void {
    const code = normalizeKeyCode(payload.key);
    const keyInfo = this.keyMap.get(code);
    const keyEl = this.keyEls.get(code);

    if (payload.pressed) {
      this.pressedKeys.add(code);
      if (keyEl) keyEl.classList.add('active');
      if (!this.isGrabbed && (this.currentMood === 'normal' || this.currentMood === 'bored')) {
        this.totalKeys += 1;
        if (keyInfo) {
          const side: 'left' | 'right' = keyInfo.cx < 258 ? 'left' : 'right';
          this.tapWing(side, keyInfo.cx, keyInfo.cy - 4, 170);
          if (code === 'Space') this.triggerBounce();
        } else {
          const side: 'left' | 'right' = this.totalKeys % 2 === 0 ? 'left' : 'right';
          this.tapWing(side, side === 'left' ? 190 : 320, 240, 160);
        }
      }
    } else {
      this.pressedKeys.delete(code);
      if (keyEl) keyEl.classList.remove('active');
    }
  }

  public handleMouse(payload: MouseEventPayload): void {
    const nx = Math.max(-1, Math.min(1, payload.nx));
    const ny = Math.max(-1, Math.min(1, payload.ny));

    this.mouseX = 42 + nx * 10;
    this.mouseY = 248 + ny * 7;
    this.miniMouse.setAttribute(
      'transform',
      `translate(${this.mouseX.toFixed(1)}, ${this.mouseY.toFixed(1)})`
    );

    if (!this.isGrabbed && this.pressedKeys.size === 0 && this.currentMood === 'normal') {
      this.leftWing.overrideActive = true;
      this.leftWing.targetX = this.mouseX + 26;
      this.leftWing.targetY = this.mouseY + 14;
      this.leftWing.targetPress = 0.2;
      this.leanToward(this.mouseX);

      if (this.leftWing.resetTimer) clearTimeout(this.leftWing.resetTimer);
      this.leftWing.resetTimer = window.setTimeout(() => {
        if (this.pressedKeys.size === 0) {
          this.leftWing.overrideActive = false;
          this.leftWing.targetPress = 0;
        }
      }, 650);
    }
  }

  public handleMouseClick(button: 'left' | 'right' | 'middle', pressed: boolean): void {
    if (pressed) {
      if (this.isGrabbed || this.currentMood !== 'normal') return;
      if (button === 'left') {
        this.mouseBtnLeft.classList.add('active');
        this.tapWing('left', this.mouseX + 14, this.mouseY + 14, 240);
      } else if (button === 'right') {
        this.mouseBtnRight.classList.add('active');
        this.tapWing('left', this.mouseX + 26, this.mouseY + 14, 240);
      }
    } else {
      this.mouseBtnLeft.classList.remove('active');
      this.mouseBtnRight.classList.remove('active');
    }
  }

  private triggerBounce(): void {
    this.svg.classList.remove('bounce');
    void this.svg.getBoundingClientRect();
    this.svg.classList.add('bounce');
  }

  private spawnFeather(x: number, y: number): void {
    const ns = 'http://www.w3.org/2000/svg';
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('class', 'feather-particle');
    const dx = (Math.random() - 0.5) * 90;
    const dy = -25 - Math.random() * 45;
    const rot = (Math.random() - 0.5) * 160;
    g.style.setProperty('--dx', `${dx.toFixed(1)}px`);
    g.style.setProperty('--dy', `${dy.toFixed(1)}px`);
    g.style.setProperty('--rot', `${rot.toFixed(1)}deg`);

    const path = document.createElementNS(ns, 'path');
    path.setAttribute(
      'd',
      `M${x} ${y} Q${x + 10} ${y - 8} ${x + 18} ${y + 2} Q${x + 8} ${y + 8} ${x} ${y} Z`
    );
    path.setAttribute('fill', '#4b4b52');
    path.setAttribute('stroke', '#2a2a30');
    path.setAttribute('stroke-width', '1.8');
    g.appendChild(path);
    this.particleLayer.appendChild(g);
    window.setTimeout(() => g.remove(), 920);
  }

  private getMoodWingTargets(timeSec: number): { left: WingPoint; right: WingPoint } {
    if (this.isGrabbed) {
      const flap = Math.sin(timeSec * 16) * 8;
      return {
        left: { x: 140, y: 184 + flap },
        right: { x: 368, y: 184 - flap },
      };
    }
    switch (this.currentMood) {
      case 'angry':
        return { left: { x: 274, y: 204 }, right: { x: 234, y: 204 } };
      case 'proud':
        return { left: { x: 262, y: 210 }, right: { x: 246, y: 210 } };
      case 'privacy':
        return { left: { x: 184, y: 226 }, right: { x: 330, y: 144 } };
      case 'thinking':
        return { left: { x: 238, y: 192 }, right: { x: 332, y: 232 } };
      case 'reject':
        return { left: { x: 142, y: 186 }, right: { x: 334, y: 236 } };
      case 'elegant':
        return { left: { x: 180, y: 234 }, right: { x: 366, y: 192 } };
      case 'bored':
        return {
          left: { x: 236 + Math.sin(timeSec * 2.5) * 4, y: 226 },
          right: { x: 334, y: 236 },
        };
      case 'alert':
        return { left: { x: 146, y: 212 }, right: { x: 362, y: 212 } };
      case 'dizzy': {
        const sway = Math.sin(timeSec * 4.2) * 7;
        return { left: { x: 168 + sway, y: 236 }, right: { x: 340 + sway, y: 236 } };
      }
      case 'sleep':
        return { left: { x: 192, y: 220 }, right: { x: 316, y: 220 } };
      case 'normal':
      default:
        return { left: { ...LEFT_WING_REST }, right: { ...RIGHT_WING_REST } };
    }
  }

  private startLoop(): void {
    const animate = (nowMs: number) => {
      requestAnimationFrame(animate);
      if (this.paused) return;

      const timeSec = nowMs * 0.001;
      const targetRigX = this.isGrabbed ? this.dragOffsetX : this.targetLeanX;
      const targetRigY = this.isGrabbed
        ? -58 + this.dragOffsetY
        : this.currentMood === 'sleep'
        ? 8
        : 0;
      const targetRigRot = this.isGrabbed ? this.dragTilt : this.targetLeanRot;

      const rigLerp = this.isGrabbed ? 0.36 : 0.16;
      this.rigX += (targetRigX - this.rigX) * rigLerp;
      this.rigY += (targetRigY - this.rigY) * rigLerp;
      this.rigRot += (targetRigRot - this.rigRot) * rigLerp;

      const rigTf = `translate(${this.rigX.toFixed(1)}px, ${this.rigY.toFixed(1)}px) rotate(${this.rigRot.toFixed(1)}deg)`;
      this.rigSyncGroups.forEach((g) => {
        g.style.transform = rigTf;
      });

      const clipBottom = this.rigY < -16 ? 440 : 234 - this.rigY;
      this.lowerClipRect.setAttribute('height', `${Math.max(314, clipBottom + 80).toFixed(1)}`);

      const moodTargets = this.getMoodWingTargets(timeSec);
      if (!this.leftWing.overrideActive) {
        const wLeft = transformRigPoint(
          moodTargets.left.x,
          moodTargets.left.y,
          this.rigX,
          this.rigY,
          this.rigRot
        );
        this.leftWing.targetX = wLeft.x;
        this.leftWing.targetY = wLeft.y;
      }
      if (!this.rightWing.overrideActive) {
        const wRight = transformRigPoint(
          moodTargets.right.x,
          moodTargets.right.y,
          this.rigX,
          this.rigY,
          this.rigRot
        );
        this.rightWing.targetX = wRight.x;
        this.rightWing.targetY = wRight.y;
      }

      const leftLerp = this.leftWing.overrideActive ? 0.34 : 0.17;
      const rightLerp = this.rightWing.overrideActive ? 0.34 : 0.17;
      this.leftWing.x += (this.leftWing.targetX - this.leftWing.x) * leftLerp;
      this.leftWing.y += (this.leftWing.targetY - this.leftWing.y) * leftLerp;
      this.leftWing.press += (this.leftWing.targetPress - this.leftWing.press) * 0.4;
      this.rightWing.x += (this.rightWing.targetX - this.rightWing.x) * rightLerp;
      this.rightWing.y += (this.rightWing.targetY - this.rightWing.y) * rightLerp;
      this.rightWing.press += (this.rightWing.targetPress - this.rightWing.press) * 0.4;

      const lShoulder = transformRigPoint(
        LEFT_SHOULDER.x,
        LEFT_SHOULDER.y,
        this.rigX,
        this.rigY,
        this.rigRot
      );
      const rShoulder = transformRigPoint(
        RIGHT_SHOULDER.x,
        RIGHT_SHOULDER.y,
        this.rigX,
        this.rigY,
        this.rigRot
      );

      const leftTipY = this.leftWing.y + this.leftWing.press * 4;
      const rightTipY = this.rightWing.y + this.rightWing.press * 4;

      const leftDraw = buildCrowWing(lShoulder.x, lShoulder.y, this.leftWing.x, leftTipY, 'left');
      this.wingLeftPath.setAttribute('d', leftDraw.body);
      this.wingLeftCrease.setAttribute('d', leftDraw.crease);

      const rightDraw = buildCrowWing(rShoulder.x, rShoulder.y, this.rightWing.x, rightTipY, 'right');
      this.wingRightPath.setAttribute('d', rightDraw.body);
      this.wingRightCrease.setAttribute('d', rightDraw.crease);

      this.rejectAnchor.setAttribute(
        'transform',
        `translate(${this.leftWing.x.toFixed(1)}, ${leftTipY.toFixed(1)})`
      );
      this.wineAnchor.setAttribute(
        'transform',
        `translate(${this.rightWing.x.toFixed(1)}, ${rightTipY.toFixed(1)})`
      );
    };
    requestAnimationFrame(animate);

    const scheduleBlink = () => {
      window.setTimeout(() => {
        if (!this.paused && !this.isGrabbed && this.currentMood === 'normal') {
          this.svg.classList.add('is-blinking');
          window.setTimeout(() => this.svg.classList.remove('is-blinking'), 140);
        }
        scheduleBlink();
      }, 2600 + Math.random() * 3400);
    };
    scheduleBlink();
  }
}
