import './style.css';
import { Mephisto2DController, MOOD_LIST_2D } from './pet2d';
import { formatKeyBubbleLabel, normalizeKeyCode3D } from './scene3d/keyboardData';
import { MephistoScene3D } from './scene3d/MephistoScene3D';
import type {
  BehaviorState3D,
  CanvasTheme,
  EyeStyle3D,
  ControlTabId,
  KeyboardLayoutId,
  KeyboardOrientation,
  KeycapThemeId,
  KeyEventPayload,
  McpCommandPayload,
  MouseClickPayload,
  MouseEventPayload,
  MouseWheelPayload,
  PeckMode,
  RenderMode,
} from './types';

const LAYOUT_LABELS: Record<KeyboardLayoutId, string> = {
  '65': '65% 紧凑',
  '98': '98 紧凑',
  '108': '108 全尺寸',
  macbook: 'MacBook',
};

const THEME_LABELS: Record<KeycapThemeId, string> = {
  sylus: '红白红宝石',
  obsidian: '白灰绯红',
  retro: '奶白复古橙',
};

const PECK_LABELS: Record<PeckMode, string> = {
  off: '关闭',
  nearby: '就近随机',
  custom: '自定义(≤3键)',
};

const MAX_CUSTOM_PECK_KEYS = 3;

const BEHAVIOR_PREVIEW_ITEMS: { id: BehaviorState3D; title: string; desc: string }[] = [
  { id: 'idle', title: 'S1 待机放空', desc: '红眼 + 最圆大黑瞳（松弛呆萌）' },
  { id: 'work', title: 'S1b 认真工作', desc: '同尺寸大黑瞳 + 微压半睑监工眼' },
  { id: 'angry', title: 'S4 生气 / 起床气', desc: '同尺寸大黑瞳 + 斜切凶眼 + 💢' },
  { id: 'sing', title: 'S2 待机独唱', desc: '复古立麦 + 仰头张喙欢唱 ♪' },
  { id: 'sleep', title: 'S3 深度睡眠', desc: '缩脖趴低呼吸 + 安睡眼 + Zzz' },
  { id: 'happy', title: 'S5 摸头哄好', desc: '大圆瞳星星眼 ✦ + 歪头消气' },
  { id: 'grabbed', title: 'S6 长按双手捧起', desc: '左右圆润白手套捧起悬空扑腾' },
  { id: 'dizzy', title: 'S7 摇晕眩晕', desc: '旋转蚊香眼 @_@ + 头顶转星星' },
];

class MephistoApp {
  private readonly isTauri = '__TAURI_INTERNALS__' in window;

  private renderMode: RenderMode = '3d';
  private eyeStyle: EyeStyle3D = 'ruby';
  private previewBehavior: BehaviorState3D = 'idle';
  private canvasTheme: CanvasTheme = 'light';
  private layoutId: KeyboardLayoutId = '98';
  private orientation: KeyboardOrientation = 'mephisto';
  private keycapTheme: KeycapThemeId = 'sylus';
  private peckMode: PeckMode = 'nearby';
  private customPeckKeys: string[] = ['Space', 'Enter', 'Backspace'];
  private isRecordingPeckKey = false;
  private activeTab: ControlTabId = 'keyboard';
  private privacyMode = false;
  private showKeyBubbles = true;
  private autoDemo = false;
  private autoRotate = false;
  private tauriCompact = false;

  private scene3D!: MephistoScene3D;
  private pet2D!: Mephisto2DController;

  private speechBubble!: HTMLDivElement;
  private keyBubbleLayer!: HTMLDivElement;
  private statusSummaryEl!: HTMLElement;
  private keyCountEl!: HTMLElement;
  private apmValEl!: HTMLElement;
  private bubbleTimer: number | null = null;

  constructor() {
    this.tauriCompact = this.isTauri;
    this.mountUI();
    this.initEngines();
    this.bindControls();
    this.bindLocalEvents();
    this.syncUIState();

    if (this.isTauri) {
      document.body.classList.add('tauri-mode');
      void this.initTauriBridge();
    }
  }

  private mountUI(): void {
    const app = document.getElementById('app')!;
    app.innerHTML = `
      <div class="studio-shell" id="studio-shell">
        <!-- Top Studio Bar (Reference-inspired sleek pill header) -->
        <header class="top-bar" id="top-bar">
          <div class="brand-caption">
            <span class="brand-dot"></span>
            <span class="brand-title">梅菲斯特 · Mephisto</span>
            <span class="brand-sub">实时羽翼引擎 · 敲键盘 / 摸乌鸦头 / 鸟喙啄键</span>
          </div>
          <div class="top-actions">
            <div class="seg-group" role="group" aria-label="渲染模式">
              <button class="seg-btn active" data-render="3d">✦ 3D 立体</button>
              <button class="seg-btn" data-render="2d">◈ 2D 经典</button>
            </div>
            <div class="seg-group" role="group" aria-label="画布明暗">
              <button class="seg-btn" data-canvas="dark">深色画布</button>
              <button class="seg-btn active" data-canvas="light">浅色画布</button>
            </div>
            ${
              this.isTauri
                ? `<button class="compact-toggle-btn" id="btn-collapse-tauri" title="切换纯净透明悬浮桌宠">收起为桌宠</button>`
                : ''
            }
          </div>
        </header>

        <!-- Main Interactive 3D / 2D Stage -->
        <main class="stage-card" id="stage-card">
          <div class="stage-overlay-top">
            <div class="stage-hint-pill" id="stage-hint">
              敲键盘 · 摸乌鸦头 · 双击嘎叫 · 拖拽 360°
            </div>
            <div class="stage-quick-pills">
              <button class="stage-pill" id="btn-open-lookbook">📸 8状态定妆照</button>
              <button class="stage-pill" id="btn-auto-demo">
                <span class="pill-dot"></span>自动演示
              </button>
              <button class="stage-pill active" id="btn-key-bubbles">按键</button>
              <button class="stage-pill" id="btn-auto-rotate">360° 旋转</button>
              <button class="stage-pill" id="btn-reset-cam" title="复位默认机位">复位视角</button>
            </div>
          </div>

          <div class="speech-bubble" id="speech-bubble">嘎！</div>
          <div class="key-bubble-layer" id="key-bubble-layer"></div>

          <div class="stage-3d-host" id="stage-3d"></div>
          <div class="stage-2d-host hidden" id="stage-2d"></div>

          <div class="stage-overlay-bottom">
            <button class="caw-chip" id="btn-caw-quick">🐦 梅菲斯特 · 戳我嘎叫</button>
            <div class="stage-status-line" id="stage-status-line">
              3D · 98 紧凑 · 秦彻黑红 · 面向梅菲斯特 · 啄键: 特殊键
            </div>
          </div>

          <!-- Tauri Compact Floating Expand Pill (only shown in compact desktop pet mode) -->
          <button class="tauri-expand-fab" id="btn-expand-tauri" title="展开梅菲斯特控制台">
            ⚙ 控制台
          </button>
        </main>

        <!-- Bottom Tabbed Configurator Deck (Reference-inspired 4-Tab Panel) -->
        <section class="control-deck" id="control-deck">
          <nav class="deck-tabs" role="tablist">
            <button class="deck-tab" data-tab="interact">✦ 互动玩法</button>
            <button class="deck-tab active" data-tab="keyboard">⌨ 键盘外设</button>
            <button class="deck-tab" data-tab="peck">🐦 鸟喙啄键</button>
            <button class="deck-tab" data-tab="privacy">🙈 隐私设置</button>
          </nav>

          <!-- Tab 1: Interact -->
          <div class="deck-pane hidden" data-pane="interact">
            <div class="pane-row">
              <button class="chip-btn" id="act-pet">✋ 摸摸乌鸦头（舒服）</button>
              <button class="chip-btn" id="act-caw">🔊 双击嘎叫（掉黑羽）</button>
              <button class="chip-btn" id="act-space">⌨ 空格双翅齐拍</button>
              <button class="chip-btn" id="act-mouse">🖱 模拟滑鼠微动</button>
              <div class="stats-inline">
                <span>敲击 <strong id="key-count">0</strong></span>
                <span>速度 <strong id="apm-val">0</strong> APM</span>
              </div>
            </div>
            <div class="pane-row mood-2d-row hidden" id="mood-2d-row">
              <span class="row-label">2D 表情</span>
              <div class="chip-group" id="mood-2d-group"></div>
            </div>
            <div class="pane-row" id="state-3d-row">
              <span class="row-label">状态预览</span>
              <div class="chip-group" id="state-3d-group"></div>
            </div>
            <div class="pane-row" id="eyes-3d-row">
              <span class="row-label">3D 眼睛</span>
              <div class="chip-group">
                <button class="chip-btn" data-eyes="original">原版</button>
                <button class="chip-btn" data-eyes="ruby">红眼黑瞳</button>
              </div>
              <label class="pupil-control hidden" id="pupil-control">
                瞳孔　细长
                <input id="pupil-roundness" type="range" min="0" max="100" value="100" aria-label="瞳孔圆润程度" />
                圆
              </label>
            </div>
          </div>

          <!-- Tab 2: Keyboard & Peripherals -->
          <div class="deck-pane" data-pane="keyboard">
            <div class="pane-row">
              <span class="row-label">键盘配列</span>
              <div class="chip-group">
                <button class="chip-btn" data-layout="65">65% 紧凑</button>
                <button class="chip-btn active" data-layout="98">98 紧凑</button>
                <button class="chip-btn" data-layout="108">108 全尺寸</button>
                <button class="chip-btn" data-layout="macbook">MacBook</button>
              </div>
              <div class="pane-divider"></div>
              <div class="seg-group compact">
                <button class="seg-btn active" data-orient="mephisto">面向梅菲斯特</button>
                <button class="seg-btn" data-orient="viewer">面向观众</button>
              </div>
            </div>
            <div class="pane-row">
              <span class="row-label">外设配色</span>
              <div class="chip-group">
                <button class="chip-btn active" data-theme="sylus">
                  <span class="swatch swatch-sylus"></span>红白红宝石
                </button>
                <button class="chip-btn" data-theme="obsidian">
                  <span class="swatch swatch-obsidian"></span>白灰绯红
                </button>
                <button class="chip-btn" data-theme="retro">
                  <span class="swatch swatch-retro"></span>奶白复古橙
                </button>
              </div>
              <span class="pane-tip">智能协同：动鼠标时鼠侧翅膀握鼠、另一侧打字；静止 1.5s 自动双翅齐敲</span>
            </div>
          </div>

          <!-- Tab 3: Beak Peck Easter Egg -->
          <div class="deck-pane hidden" data-pane="peck">
            <div class="pane-row">
              <span class="row-label">啄键方式</span>
              <div class="chip-group">
                <button class="chip-btn" data-peck="off">关闭（全用翅膀）</button>
                <button class="chip-btn active" data-peck="nearby">就近随机啄键（按当前站位）</button>
                <button class="chip-btn" data-peck="custom">自定义专属啄键（最多 3 个）</button>
              </div>
              <button class="chip-btn accent" id="act-test-peck">⚡ 试啄一下</button>
            </div>
            <div class="pane-row" id="peck-nearby-tip">
              <span class="pane-tip">就近随机：当按下的键就在梅菲斯特当前站位嘴前时，会随机低头用鸟嘴啄（不抢翅膀）；远处键继续用翅膀敲。</span>
            </div>
            <div class="pane-row hidden" id="peck-custom-row">
              <span class="row-label">已设啄键 <em class="peck-count" id="peck-custom-count">3/3</em></span>
              <div class="chip-group" id="peck-custom-list"></div>
              <button class="chip-btn" id="btn-record-peck">+ 按键盘录入</button>
              <span class="pane-tip">最多设置 3 个键：设定的键专门用鸟嘴啄，其余按键均由翅膀按</span>
            </div>
          </div>

          <!-- Tab 4: Privacy & Desktop -->
          <div class="deck-pane hidden" data-pane="privacy">
            <div class="pane-row">
              <button class="chip-btn" id="btn-privacy-toggle">🙈 隐私模式「没眼看」：关闭</button>
              <button class="chip-btn active" id="btn-privacy-bubbles">💬 悬浮按键气泡：开启</button>
              ${
                this.isTauri
                  ? `<button class="chip-btn accent" id="btn-privacy-compact">🪟 切换透明悬浮桌宠</button>`
                  : `<span class="pane-tip">桌面版（npm run tauri dev）默认纯净透明置顶悬浮，支持全局后台监听键鼠</span>`
              }
            </div>
            <div class="pane-row">
              <span class="pane-tip">开启隐私模式后，梅菲斯特会立刻抬起双翅牢牢捂住双眼并隐藏所有按键提示，输入密码不尴尬。</span>
            </div>
          </div>
        </section>
      </div>
    `;

    this.speechBubble = document.getElementById('speech-bubble') as HTMLDivElement;
    this.keyBubbleLayer = document.getElementById('key-bubble-layer') as HTMLDivElement;
    this.statusSummaryEl = document.getElementById('stage-status-line')!;
    this.keyCountEl = document.getElementById('key-count')!;
    this.apmValEl = document.getElementById('apm-val')!;
  }

  private initEngines(): void {
    const stage3DHost = document.getElementById('stage-3d')!;
    const stage2DHost = document.getElementById('stage-2d')!;

    this.scene3D = new MephistoScene3D(stage3DHost, {
      onKeyBubble: (label, x, y) => this.spawnKeyBubble(label, x, y),
      onSpeak: (text, ms) => this.speak(text, ms),
      onStats: (total, apm) => {
        this.keyCountEl.textContent = String(total);
        this.apmValEl.textContent = String(apm);
      },
    });
    this.scene3D.setKeyboardLayout(this.layoutId);
    this.scene3D.setKeyboardOrientation(this.orientation);
    this.scene3D.setKeycapTheme(this.keycapTheme);
    this.scene3D.setPeckMode(this.peckMode);
    this.scene3D.setCustomPeckKeys(this.customPeckKeys);
    this.scene3D.setCanvasTheme(this.canvasTheme);
    this.scene3D.setEyeStyle(this.eyeStyle);
    this.scene3D.setPupilRoundness(1.0);

    const stateGroup = document.getElementById('state-3d-group')!;
    for (const item of BEHAVIOR_PREVIEW_ITEMS) {
      const btn = document.createElement('button');
      btn.className = 'chip-btn mini' + (item.id === this.previewBehavior ? ' active' : '');
      btn.dataset.state3d = item.id;
      btn.textContent = item.title;
      btn.title = item.desc;
      btn.addEventListener('click', () => {
        this.previewBehavior = item.id;
        this.scene3D.setPreviewBehavior(item.id, false);
        this.syncUIState();
      });
      stateGroup.appendChild(btn);
    }

    const params = new URLSearchParams(location.search);
    const urlState = params.get('state') as BehaviorState3D | null;
    if (urlState && BEHAVIOR_PREVIEW_ITEMS.some((i) => i.id === urlState)) {
      this.previewBehavior = urlState;
      this.scene3D.setPreviewBehavior(urlState, true);
      this.activeTab = 'interact';
    }
    if (params.get('lookbook')) {
      window.setTimeout(() => this.openLookbookModal(params.get('lookbook') || 'all'), 180);
    }

    this.pet2D = new Mephisto2DController(stage2DHost, {
      onSpeak: (text, ms) => this.speak(text, ms),
      onMoodChanged: (mood) => {
        document.querySelectorAll<HTMLButtonElement>('[data-mood2d]').forEach((b) => {
          b.classList.toggle('active', b.dataset.mood2d === mood);
        });
      },
    });
    this.pet2D.setOrientation(this.orientation);
    this.pet2D.setPaused(true);

    // Populate 2D classic mood buttons inside Interact tab
    const moodGroup = document.getElementById('mood-2d-group')!;
    for (const m of MOOD_LIST_2D) {
      const btn = document.createElement('button');
      btn.className = 'chip-btn mini' + (m.id === 'normal' ? ' active' : '');
      btn.dataset.mood2d = m.id;
      btn.textContent = m.label;
      btn.addEventListener('click', () => this.pet2D.lockMood(m.id));
      moodGroup.appendChild(btn);
    }
  }

  private bindControls(): void {
    document.getElementById('btn-open-lookbook')!.addEventListener('click', () => {
      this.openLookbookModal('all');
    });

    document.querySelectorAll<HTMLButtonElement>('[data-eyes]').forEach((button) => {
      button.addEventListener('click', () => {
        this.eyeStyle = button.dataset.eyes as EyeStyle3D;
        this.scene3D.setEyeStyle(this.eyeStyle);
        this.syncUIState();
      });
    });
    document.getElementById('pupil-roundness')!.addEventListener('input', (event) => {
      this.scene3D.setPupilRoundness(Number((event.target as HTMLInputElement).value) / 100);
    });
    // Render mode (3D vs 2D)
    document.querySelectorAll<HTMLButtonElement>('[data-render]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setRenderMode(btn.dataset.render as RenderMode);
      });
    });

    // Canvas light/dark theme
    document.querySelectorAll<HTMLButtonElement>('[data-canvas]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.canvasTheme = btn.dataset.canvas as CanvasTheme;
        this.scene3D.setCanvasTheme(this.canvasTheme);
        this.syncUIState();
      });
    });

    // Bottom tabs
    document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as ControlTabId;
        this.syncUIState();
      });
    });

    // Keyboard layouts
    document.querySelectorAll<HTMLButtonElement>('[data-layout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.layoutId = btn.dataset.layout as KeyboardLayoutId;
        this.scene3D.setKeyboardLayout(this.layoutId);
        this.syncUIState();
      });
    });

    // Orientation
    document.querySelectorAll<HTMLButtonElement>('[data-orient]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.orientation = btn.dataset.orient as KeyboardOrientation;
        this.scene3D.setKeyboardOrientation(this.orientation);
        this.pet2D.setOrientation(this.orientation);
        this.syncUIState();
      });
    });

    // Keycap theme
    document.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.keycapTheme = btn.dataset.theme as KeycapThemeId;
        this.scene3D.setKeycapTheme(this.keycapTheme);
        this.pet2D.setDeskTheme(this.keycapTheme === 'retro' ? 'wood' : 'obsidian');
        this.syncUIState();
      });
    });

    // Peck modes
    document.querySelectorAll<HTMLButtonElement>('[data-peck]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.peckMode = btn.dataset.peck as PeckMode;
        this.isRecordingPeckKey = false;
        this.scene3D.setPeckMode(this.peckMode);
        this.syncUIState();
      });
    });

    // Record custom peck key (max 3)
    document.getElementById('btn-record-peck')!.addEventListener('click', () => {
      if (this.customPeckKeys.length >= MAX_CUSTOM_PECK_KEYS) return;
      this.isRecordingPeckKey = !this.isRecordingPeckKey;
      this.syncUIState();
    });

    // Stage top-right quick pills
    document.getElementById('btn-auto-demo')!.addEventListener('click', () => {
      this.autoDemo = !this.autoDemo;
      this.scene3D.setAutoDemo(this.autoDemo);
      this.syncUIState();
    });

    const toggleKeyBubbles = () => {
      this.showKeyBubbles = !this.showKeyBubbles;
      this.scene3D.setShowKeyBubbles(this.showKeyBubbles);
      this.syncUIState();
    };
    document.getElementById('btn-key-bubbles')!.addEventListener('click', toggleKeyBubbles);
    document.getElementById('btn-privacy-bubbles')!.addEventListener('click', toggleKeyBubbles);

    document.getElementById('btn-auto-rotate')!.addEventListener('click', () => {
      this.autoRotate = !this.autoRotate;
      this.scene3D.setAutoRotate(this.autoRotate);
      this.syncUIState();
    });

    document.getElementById('btn-reset-cam')!.addEventListener('click', () => {
      this.scene3D.resetCamera();
    });

    // Quick caw chip & interact buttons
    const triggerCawAction = () => {
      if (this.renderMode === '3d') {
        this.scene3D.triggerCaw();
      } else {
        this.pet2D.triggerCaw();
      }
    };
    document.getElementById('btn-caw-quick')!.addEventListener('click', triggerCawAction);
    document.getElementById('act-caw')!.addEventListener('click', triggerCawAction);

    document.getElementById('act-pet')!.addEventListener('click', () => {
      if (this.renderMode === '3d') {
        this.scene3D.triggerPetBurst();
      } else {
        this.pet2D.triggerCaw('舒服~ 别停。');
      }
    });

    document.getElementById('act-space')!.addEventListener('click', () => {
      this.dispatchKey({ key: 'Space', zone: 'space', pressed: true });
      window.setTimeout(() => this.dispatchKey({ key: 'Space', zone: 'space', pressed: false }), 150);
    });

    document.getElementById('act-mouse')!.addEventListener('click', () => {
      let step = 0;
      const run = () => {
        const angle = step * 0.45;
        this.dispatchMouseMove({ nx: Math.sin(angle) * 0.85, ny: Math.cos(angle * 1.3) * 0.65 });
        if (step === 3 || step === 7) {
          this.dispatchMouseClick({ button: 'left', pressed: true });
          window.setTimeout(() => this.dispatchMouseClick({ button: 'left', pressed: false }), 100);
        }
        step++;
        if (step < 10) window.setTimeout(run, 110);
      };
      run();
    });

    document.getElementById('act-test-peck')!.addEventListener('click', () => {
      this.scene3D.triggerDemoPeck();
    });

    // Privacy mode toggle
    document.getElementById('btn-privacy-toggle')!.addEventListener('click', () => {
      this.setPrivacyMode(!this.privacyMode);
    });

    // Tauri compact desktop toggle
    const toggleTauriCompact = () => {
      this.tauriCompact = !this.tauriCompact;
      this.syncUIState();
    };
    document.getElementById('btn-collapse-tauri')?.addEventListener('click', toggleTauriCompact);
    document.getElementById('btn-expand-tauri')?.addEventListener('click', toggleTauriCompact);
    document.getElementById('btn-privacy-compact')?.addEventListener('click', toggleTauriCompact);
  }

  private setRenderMode(mode: RenderMode): void {
    this.renderMode = mode;
    const host3D = document.getElementById('stage-3d')!;
    const host2D = document.getElementById('stage-2d')!;
    host3D.classList.toggle('hidden', mode !== '3d');
    host2D.classList.toggle('hidden', mode !== '2d');
    this.scene3D.setPaused(mode !== '3d');
    this.pet2D.setPaused(mode !== '2d');
    this.syncUIState();
  }

  private setPrivacyMode(enabled: boolean): void {
    this.privacyMode = enabled;
    this.scene3D.setPrivacyMode(enabled);
    if (enabled) {
      this.pet2D.setMood('privacy');
      this.speak('没眼看……先帮你捂住眼睛。', 2000);
    } else if (this.pet2D.getCurrentMood() === 'privacy') {
      this.pet2D.setMood('normal');
    }
    this.syncUIState();
  }

  private syncUIState(): void {
    const shell = document.getElementById('studio-shell')!;
    shell.classList.toggle('canvas-light', this.canvasTheme === 'light');
    shell.classList.toggle('canvas-dark', this.canvasTheme === 'dark');
    document.body.classList.toggle('tauri-compact', this.isTauri && this.tauriCompact);

    this.scene3D.setTransparentMode(this.isTauri && this.tauriCompact);

    document.querySelectorAll<HTMLButtonElement>('[data-render]').forEach((b) => {
      b.classList.toggle('active', b.dataset.render === this.renderMode);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-canvas]').forEach((b) => {
      b.classList.toggle('active', b.dataset.canvas === this.canvasTheme);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === this.activeTab);
    });
    document.querySelectorAll<HTMLElement>('[data-pane]').forEach((p) => {
      p.classList.toggle('hidden', p.dataset.pane !== this.activeTab);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-layout]').forEach((b) => {
      b.classList.toggle('active', b.dataset.layout === this.layoutId);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-orient]').forEach((b) => {
      b.classList.toggle('active', b.dataset.orient === this.orientation);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((b) => {
      b.classList.toggle('active', b.dataset.theme === this.keycapTheme);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-peck]').forEach((b) => {
      b.classList.toggle('active', b.dataset.peck === this.peckMode);
    });

    this.renderCustomPeckUI();

    document.getElementById('mood-2d-row')!.classList.toggle('hidden', this.renderMode !== '2d');
    document.getElementById('state-3d-row')!.classList.toggle('hidden', this.renderMode !== '3d');
    document.getElementById('eyes-3d-row')!.classList.toggle('hidden', this.renderMode !== '3d');
    document.querySelectorAll<HTMLButtonElement>('[data-state3d]').forEach((b) => {
      b.classList.toggle('active', b.dataset.state3d === this.previewBehavior);
    });
    document.getElementById('pupil-control')!.classList.toggle('hidden', this.eyeStyle !== 'ruby');
    document.querySelectorAll<HTMLButtonElement>('[data-eyes]').forEach((button) => {
      button.classList.toggle('active', button.dataset.eyes === this.eyeStyle);
    });
    document.getElementById('btn-auto-demo')!.classList.toggle('active', this.autoDemo);
    document.getElementById('btn-key-bubbles')!.classList.toggle('active', this.showKeyBubbles && !this.privacyMode);
    document.getElementById('btn-auto-rotate')!.classList.toggle('active', this.autoRotate);

    const privBtn = document.getElementById('btn-privacy-toggle')!;
    privBtn.classList.toggle('active', this.privacyMode);
    privBtn.textContent = `🙈 隐私模式「没眼看」：${this.privacyMode ? '已开启' : '关闭'}`;

    const privBubBtn = document.getElementById('btn-privacy-bubbles')!;
    privBubBtn.classList.toggle('active', this.showKeyBubbles);
    privBubBtn.textContent = `💬 悬浮按键气泡：${this.showKeyBubbles ? '开启' : '关闭'}`;

    const modeStr = this.renderMode === '3d' ? '3D' : '2D';
    const orientStr = this.orientation === 'mephisto' ? '面向梅菲斯特' : '面向观众';
    const peckStr =
      this.peckMode === 'custom'
        ? `自定义(${this.customPeckKeys.map(formatKeyBubbleLabel).join('/') || '未设'})`
        : PECK_LABELS[this.peckMode];
    const privStr = this.privacyMode ? ' · 隐私捂眼中' : '';
    this.statusSummaryEl.textContent = `${modeStr} · ${LAYOUT_LABELS[this.layoutId]} · ${THEME_LABELS[this.keycapTheme]} · ${orientStr} · 啄键: ${peckStr}${privStr}`;
  }

  private openLookbookModal(filter: string): void {
    document.getElementById('lookbook-overlay')?.remove();
    const items =
      filter === 'group1'
        ? BEHAVIOR_PREVIEW_ITEMS.slice(0, 4)
        : filter === 'group2'
        ? BEHAVIOR_PREVIEW_ITEMS.slice(4, 8)
        : BEHAVIOR_PREVIEW_ITEMS;

    const snaps = this.scene3D.renderLookbookSnapshots(items.map((i) => i.id));
    const overlay = document.createElement('div');
    overlay.id = 'lookbook-overlay';
    overlay.className = `lookbook-overlay cols-${items.length === 4 ? '2' : '4'}`;
    overlay.innerHTML = `
      <div class="lookbook-panel">
        <div class="lookbook-header">
          <div>
            <strong>梅菲斯特 3D 行为状态定妆照预览</strong>
            <span>点击任意卡片可在 3D 舞台中实时 360° 查看该状态</span>
          </div>
          <button class="lookbook-close" id="btn-close-lookbook">✕ 关闭返回 3D</button>
        </div>
        <div class="lookbook-grid">
          ${items
            .map(
              (it) => `
            <div class="lookbook-card" data-pick-state="${it.id}">
              <img src="${snaps[it.id]}" alt="${it.title}" />
              <div class="lookbook-meta">
                <strong>${it.title}</strong>
                <span>${it.desc}</span>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    overlay.querySelector('#btn-close-lookbook')!.addEventListener('click', () => overlay.remove());
    overlay.querySelectorAll<HTMLElement>('[data-pick-state]').forEach((card) => {
      card.addEventListener('click', () => {
        const st = card.dataset.pickState as BehaviorState3D;
        this.previewBehavior = st;
        this.activeTab = 'interact';
        this.scene3D.setPreviewBehavior(st, false);
        this.syncUIState();
        overlay.remove();
      });
    });
  }

  private renderCustomPeckUI(): void {
    const nearbyTip = document.getElementById('peck-nearby-tip')!;
    const customRow = document.getElementById('peck-custom-row')!;
    nearbyTip.classList.toggle('hidden', this.peckMode !== 'nearby');
    customRow.classList.toggle('hidden', this.peckMode !== 'custom');

    const countEl = document.getElementById('peck-custom-count')!;
    countEl.textContent = `${this.customPeckKeys.length}/${MAX_CUSTOM_PECK_KEYS}`;

    const listEl = document.getElementById('peck-custom-list')!;
    listEl.innerHTML = '';
    for (const code of this.customPeckKeys) {
      const pill = document.createElement('button');
      pill.className = 'peck-key-pill';
      pill.title = '点击移除该啄键';
      pill.innerHTML = `<span>${formatKeyBubbleLabel(code)}</span><span class="peck-rm">×</span>`;
      pill.addEventListener('click', () => {
        this.customPeckKeys = this.customPeckKeys.filter((k) => k !== code);
        this.isRecordingPeckKey = false;
        this.scene3D.setCustomPeckKeys(this.customPeckKeys);
        this.syncUIState();
      });
      listEl.appendChild(pill);
    }

    const recBtn = document.getElementById('btn-record-peck') as HTMLButtonElement;
    const isFull = this.customPeckKeys.length >= MAX_CUSTOM_PECK_KEYS;
    recBtn.disabled = isFull && !this.isRecordingPeckKey;
    recBtn.classList.toggle('recording', this.isRecordingPeckKey);
    if (this.isRecordingPeckKey) {
      recBtn.textContent = '⏺ 请按键盘任意键… (Esc取消)';
    } else if (isFull) {
      recBtn.textContent = '已满 3 个（点 × 删除后可换）';
    } else {
      recBtn.textContent = '+ 按键盘录入';
    }
  }

  private dispatchKey(payload: KeyEventPayload): void {
    this.scene3D.handleKey(payload.key, payload.pressed);
    this.pet2D.handleKey(payload);
  }

  private dispatchMouseMove(payload: MouseEventPayload): void {
    this.scene3D.handleMouseMove(payload.nx, payload.ny);
    this.pet2D.handleMouse(payload);
  }

  private dispatchMouseClick(payload: MouseClickPayload): void {
    this.scene3D.handleMouseClick(payload.button, payload.pressed);
    this.pet2D.handleMouseClick(payload.button, payload.pressed);
  }

  private dispatchMouseWheel(payload: MouseWheelPayload): void {
    this.scene3D.handleMouseWheel(payload.deltaY);
  }

  private bindLocalEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;

      // Capture custom beak-peck key binding when recording mode is active
      if (this.isRecordingPeckKey) {
        e.preventDefault();
        if (e.code === 'Escape') {
          this.isRecordingPeckKey = false;
          this.syncUIState();
          return;
        }
        const normalized = normalizeKeyCode3D(e.code);
        if (
          !this.customPeckKeys.includes(normalized) &&
          this.customPeckKeys.length < MAX_CUSTOM_PECK_KEYS
        ) {
          this.customPeckKeys = [...this.customPeckKeys, normalized];
          this.scene3D.setCustomPeckKeys(this.customPeckKeys);
          this.scene3D.triggerDemoPeck(normalized);
        }
        this.isRecordingPeckKey = false;
        this.syncUIState();
        return;
      }

      this.dispatchKey({ key: e.code, zone: 'left', pressed: true });
    });

    window.addEventListener('keyup', (e) => {
      this.dispatchKey({ key: e.code, zone: 'left', pressed: false });
    });

    window.addEventListener('mousemove', (e) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      this.dispatchMouseMove({ nx, ny });
    });

    window.addEventListener('mousedown', (e) => {
      const btn = e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left';
      this.dispatchMouseClick({ button: btn, pressed: true });
    });

    window.addEventListener('mouseup', (e) => {
      const btn = e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left';
      this.dispatchMouseClick({ button: btn, pressed: false });
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if ((e.target as Element)?.closest('#stage-3d')) return; // let OrbitControls zoom inside canvas
        this.dispatchMouseWheel({ deltaY: e.deltaY });
      },
      { passive: true }
    );
  }

  private async initTauriBridge(): Promise<void> {
    try {
      const { listen } = await import('@tauri-apps/api/event');
      const { getCurrentWindow } = await import('@tauri-apps/api/window');

      const topBar = document.getElementById('top-bar')!;
      topBar.addEventListener('mousedown', (e) => {
        if (e.button === 0 && !(e.target as Element)?.closest('button')) {
          void getCurrentWindow().startDragging();
        }
      });

      // In compact transparent desktop mode, right-drag or Shift+drag moves the floating pet window smoothly
      const stageCard = document.getElementById('stage-card')!;
      stageCard.addEventListener('mousedown', (e) => {
        if (this.tauriCompact && (e.button === 2 || (e.button === 0 && e.altKey))) {
          void getCurrentWindow().startDragging();
        }
      });

      await listen<KeyEventPayload>('global-key', (ev) => this.dispatchKey(ev.payload));
      await listen<MouseEventPayload>('global-mouse', (ev) => this.dispatchMouseMove(ev.payload));
      await listen<MouseClickPayload>('global-mouse-click', (ev) =>
        this.dispatchMouseClick(ev.payload)
      );
      await listen<MouseWheelPayload>('global-mouse-wheel', (ev) =>
        this.dispatchMouseWheel(ev.payload)
      );

      await listen<boolean>('privacy-mode', (ev) => {
        this.setPrivacyMode(Boolean(ev.payload));
      });

      await listen<McpCommandPayload>('mcp-command', (ev) => {
        const cmd = ev.payload;
        if (cmd.action === 'set_mood' && cmd.mood) {
          if (cmd.mood === 'privacy') {
            this.setPrivacyMode(true);
          } else {
            this.setPrivacyMode(false);
            this.pet2D.lockMood(cmd.mood);
          }
        } else if (cmd.action === 'speak' && cmd.text) {
          this.scene3D.triggerCaw(cmd.text, cmd.durationMs ?? 3200);
          this.speak(cmd.text, cmd.durationMs ?? 3200);
        } else if (cmd.action === 'play_action') {
          this.scene3D.triggerCaw();
        }
      });
    } catch (err) {
      console.warn('Tauri bridge unavailable, running in web studio mode:', err);
    }
  }

  private spawnKeyBubble(label: string, x: number, y: number): void {
    const el = document.createElement('div');
    el.className = 'key-pop-bubble';
    el.textContent = label;
    el.style.left = `${x.toFixed(1)}px`;
    el.style.top = `${y.toFixed(1)}px`;
    this.keyBubbleLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 680);
  }

  private speak(text: string, durationMs = 2400): void {
    this.speechBubble.textContent = text;
    this.speechBubble.classList.add('visible');
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
    this.bubbleTimer = window.setTimeout(() => {
      this.speechBubble.classList.remove('visible');
    }, durationMs);
  }
}

new MephistoApp();
