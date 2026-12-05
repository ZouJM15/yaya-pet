import './style.css';
import { APP_VERSION, getLatestRelease, isNewerVersion } from './releases';
import { detectCurrentDownloadSupport } from './downloadSupport';
import type { SettingsAction } from './desktopSettings';
import { placeDesktopSettings } from './desktopLayout';
import { MephistoAudio, type AudioChannel, type FixedAudioGroup } from './audio';
import type { FixedSoundEffect } from './soundEffects';
import { formatKeyBubbleLabel, normalizeKeyCode3D } from './scene3d/keyboardData';
import type { MephistoScene3D } from './scene3d/MephistoScene3D';
import { CROW_WHITE_LACE, CROW_WHITE_PLUME } from './scene3d/crowPalette';
import type {
  BehaviorState3D,
  BubbleTheme,
  CanvasTheme,
  CharacterAppearance,
  ControlTabId,
  EdgeDockSide,
  HeadTuftStyle,
  KeyboardColorMode,
  KeyboardColorVariant,
  KeyboardLayoutId,
  KeyboardOrientation,
  KeycapThemeId,
  KeyEventPayload,
  MicColorMode,
  MouseClickPayload,
  MouseEventPayload,
  MouseWheelPayload,
  PeckMode,
  PetPresetItem,
  TailStyle,
} from './types';

const PET_W = 360;
const PET_H = 350;
const LEGACY_STAGE_X = 400;
const POPOVER_H = 448;
// The visible bird and keyboard sit inside the transparent 350px canvas.
const PET_TOP_TRANSPARENT = 42;
const PET_BOTTOM_TRANSPARENT = 48;

const LAYOUT_LABELS: Record<KeyboardLayoutId, string> = {
  '65': '65%',
  '98': '98键',
  '108': '108键',
  macbook: 'MacBook',
};

const PRESET_APPEARANCES: Record<'mephisto-dark' | 'mephisto-white', CharacterAppearance> = {
  'mephisto-dark': {
    preset: 'mephisto-dark',
    featherColor: '#20222a',
    wingColor: '#20222a',
    beakColor: '#373a46',
    beakStyle: 'rounded',
    scleraColor: '#eceae4',
    pupilColor: '#8e1628',
    tuftStyle: 'trio',
    tuftColor: '#20222a',
    tailStyle: 'fan3',
    tailColor: '#20222a',
  },
  'mephisto-white': {
    preset: 'mephisto-white',
    // Sampled from the shared white ramp: a hair under the ruff so the plumage sits inside the
    // same cool-white family as the collar and the desk set instead of drifting warm.
    featherColor: CROW_WHITE_PLUME,
    wingColor: CROW_WHITE_PLUME,
    beakColor: '#3e414d',
    beakStyle: 'rounded',
    scleraColor: CROW_WHITE_LACE,
    pupilColor: '#7f1328',
    tuftStyle: 'trio',
    tuftColor: CROW_WHITE_PLUME,
    tailStyle: 'fan3',
    tailColor: CROW_WHITE_PLUME,
  },
};

function createDefaultPresets(): PetPresetItem[] {
  return [
    {
      id: 'mephisto-dark',
      name: '黑鸦',
      builtIn: true,
      appearance: { ...PRESET_APPEARANCES['mephisto-dark'] },
      keyboardColorMode: 'follow',
      keyboardVariant: 'light',
      keycapTheme: 'ruby',
      micColorMode: 'animal',
    },
    {
      id: 'mephisto-white',
      name: '白鸦',
      builtIn: true,
      appearance: { ...PRESET_APPEARANCES['mephisto-white'] },
      keyboardColorMode: 'follow',
      keyboardVariant: 'light',
      keycapTheme: 'ruby',
      micColorMode: 'animal',
    },
  ];
}

const MAX_CUSTOM_PECK_KEYS = 3;

const BEHAVIOR_PREVIEW_ITEMS: { id: BehaviorState3D; title: string; desc: string }[] = [
  { id: 'happy', title: '开心', desc: '开心哄好' },
  { id: 'starry', title: '星星眼', desc: '闪亮星星眼' },
  { id: 'angry', title: '生气', desc: '气呼呼' },
  { id: 'dizzy', title: '眩晕', desc: '摇晕状态' },
  { id: 'sleep', title: '睡眠', desc: '深度睡眠' },
  { id: 'sing', title: '唱歌', desc: '立麦独唱' },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

class MephistoApp {
  private readonly isTauri = '__TAURI_INTERNALS__' in window;

  private appearance: CharacterAppearance = { ...PRESET_APPEARANCES['mephisto-dark'] };
  private pupilRoundness = 1.0;
  private petScale = 1;
  private scaleChangeTask: Promise<void> = Promise.resolve();
  private get petWidth(): number { return Math.round(PET_W * this.petScale); }
  private get petHeight(): number { return Math.round(PET_H * this.petScale); }
  private get desktopWidth(): number { return this.petWidth; }
  private get desktopHeight(): number { return Math.max(POPOVER_H, this.petHeight); }

  private clampPetWindowY(y: number, top: number, bottom: number): number {
    return clamp(y, top - PET_TOP_TRANSPARENT * this.petScale,
      bottom - this.petHeight + PET_BOTTOM_TRANSPARENT * this.petScale);
  }
  private petOpacity = 1;
  private gazeMode: 'screen' | 'direct' = 'screen';
  private alwaysOnTop = true;
  private yieldFullscreen = false;
  private appliedAlwaysOnTop: boolean | null = null;
  private checkingFullscreen = false;
  private previewBehavior: BehaviorState3D = 'idle';
  private prevBehaviorState: BehaviorState3D = 'idle';
  private previewLocked = false;
  private nativeInputReady = false;
  private nativeIgnoreCursor = false;
  private autoPasswordPrivacy = true;
  private passwordPrivacy = false;
  private lightweightMode = false;
  private canvasTheme: CanvasTheme = 'light';
  private webPeekSide: EdgeDockSide = 'none';
  // Browser-only pointer state for the in-frame drag. The desktop app moves an OS
  // window; the web stage stays put, so only the pose travels.
  private webDrag: {
    mode: 'pet' | 'keyboard' | 'edge';
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null = null;
  private webDragAt = 0;
  private webDockHint: EdgeDockSide = 'none';
  private webResizeTimer: number | null = null;
  private webDemoPlaying = false;
  private webRotating = false;
  private layoutId: KeyboardLayoutId = '98';
  private orientation: KeyboardOrientation = 'mephisto';
  private keycapTheme: KeycapThemeId = 'retro';
  private keyboardColorMode: KeyboardColorMode = 'follow';
  private keyboardVariant: KeyboardColorVariant = 'light';
  private micColorMode: MicColorMode = 'animal';
  private presets: PetPresetItem[] = createDefaultPresets();
  private activePresetId = 'mephisto-dark';
  private draggingPresetId: string | null = null;
  private peckMode: PeckMode = 'nearby';
  private customPeckKeys: string[] = ['Space', 'Enter', 'Backspace'];
  private isRecordingPeckKey = false;
  private activeTab: ControlTabId = 'appearance';
  private privacyMode = false;
  private showKeyBubbles = true;
  private bubbleTheme: BubbleTheme = 'light';
  private autostartEnabled = false;
  private autostartBusy = false;

  // Stage-less desktop pet + popover + edge dock state
  private settingsOpen = false;
  private settingsStageOffsetY = 0;
  private menuWindow: import('@tauri-apps/api/window').Window | null = null;
  private settingsRevision = 0;
  private settingsPublishFrame = 0;
  private settingsSwitchTask: Promise<void> = Promise.resolve();
  private edgeDock: EdgeDockSide = 'none';
  private edgeDockPreview: EdgeDockSide = 'none';
  private edgeDockPreviewY = 0;
  private edgeDockPreviewMon: { left: number; top: number; right: number; bottom: number } | null = null;
  private edgePullActive = false;
  private gearDwellVisible = false;
  private gearDwellTimer: number | null = null;
  private hoverActionHovered = false;
  private hoverActionTimer: number | null = null;
  private lastScreenMouseNx = 0;

  // Tauri window management & smooth pointer-tracked drag + magnetic edge dock
  private tauriWin: Awaited<ReturnType<typeof import('@tauri-apps/api/window')['getCurrentWindow']>> | null = null;
  private dragMode: 'none' | 'pet' | 'keyboard' | 'edge' = 'none';
  private dragOffsetX = 0;
  private dragOffsetY = 0;
  private dragLastScreenX = 0;
  private dragLastScreenY = 0;
  private dragLastMoveAt = 0;
  private dragMonitors: { left: number; top: number; right: number; bottom: number }[] = [];
  private pendingDragPos: { x: number; y: number } | null = null;
  private isApplyingDragPos = false;
  private dragPositionTask: Promise<void> | null = null;
  private isLeftMouseHeld = false;
  private lastGlobalMouseAt = 0;
  private readonly lastKeyDispatch = new Map<string, { source: 'local' | 'global'; at: number }>();
  private programmaticWindowOp = false;
  private moveSettleTimer: number | null = null;

  private scene3D!: MephistoScene3D;
  private audio!: MephistoAudio;

  private workspaceEl!: HTMLElement;
  private stageCardEl!: HTMLElement;
  private popoverEl!: HTMLElement;
  private gearBtnEl!: HTMLButtonElement;
  private keyBubbleLayer!: HTMLDivElement;
  private statusSummaryEl!: HTMLElement;
  private keyCountEl!: HTMLElement;
  private apmValEl!: HTMLElement;
  private availableReleaseUrl: string | null = null;

  constructor() {
    this.restorePreferences();
    if (this.isTauri) {
      document.documentElement.classList.add('tauri-desktop');
      document.body.classList.add('tauri-mode');
    }
    this.mountUI();
    if (!this.isTauri) void this.loadWebStats();
    this.audio = new MephistoAudio(() => {
      if (this.scene3D) this.scene3D.setSongDuration(this.audio.getSongDuration());
      this.syncAudioUI();
    });
    this.audio.setProfile(this.activePresetId || 'custom');
    void this.startScene();
  }

  private async startScene(): Promise<void> {
    let Scene3D: typeof import('./scene3d/MephistoScene3D').MephistoScene3D;
    try {
      ({ MephistoScene3D: Scene3D } = await import('./scene3d/MephistoScene3D'));
      this.initEngines(Scene3D);
    } catch (error) {
      console.error('鸦鸦场景加载失败:', error);
      const loading = document.getElementById('stage-loading');
      if (loading) loading.textContent = '场景加载失败，请刷新页面重试';
      return;
    }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.getElementById('stage-loading')?.remove();
    }));
    this.bindControls();
    this.bindLocalEvents();
    this.bindWebShell();
    this.scene3D.setShowKeyBubbles(this.showKeyBubbles);
    void this.audio.ready.then(() => this.scene3D.setSongDuration(this.audio.getSongDuration()));
    this.syncUIState();

    if (this.isTauri) {
      void this.initTauriBridge();
    }
  }

  private mountUI(): void {
    const app = document.getElementById('app')!;
    app.innerHTML = `
      <div class="pet-workspace popover-right" id="pet-workspace">
        <!-- Transparent Floating 3D Pet Stage (no chrome / border) -->
        <main class="pet-stage" id="stage-card">
          <div class="key-bubble-layer" id="key-bubble-layer"></div>
          <div class="stage-3d-host" id="stage-3d"><div class="stage-loading" id="stage-loading" role="status">正在准备鸦鸦…</div></div>
          <div class="web-stage-actions" aria-label="舞台控制">
            <button id="btn-stage-demo" type="button" aria-pressed="false">演示</button>
            <button id="btn-stage-rotate" type="button" aria-pressed="false">旋转</button>
            <button id="btn-stage-reset" type="button">复位</button>
          </div>
          <button class="pet-gear-btn" id="btn-settings-gear" title="打开 / 收起设置">⚙</button>
        </main>
        <div class="web-stage-theme" id="web-stage-theme" aria-label="舞台明暗">
          <button class="web-theme-btn active" data-web-theme="dark" type="button">暗</button>
          <button class="web-theme-btn" data-web-theme="light" type="button">亮</button>
        </div>

        <!-- Browser landing page. -->
        <div class="web-shell" id="web-shell">
          <div class="web-aside">
          <header class="web-intro">
            <div class="web-intro-heading">
              <h1 class="web-title">鸦鸦桌宠</h1>
              <span class="web-version">v${APP_VERSION}</span>
            </div>
            <a class="web-open-source" href="https://github.com/ZouJM15/yaya-pet" target="_blank" rel="noopener noreferrer" aria-label="鸦鸦桌宠 GitHub 开源仓库，欢迎感兴趣的朋友一起玩">
              GitHub 开源 · 欢迎一起玩 ↗
            </a>
          </header>

          <div class="web-stats" aria-label="网站统计">
            <div><strong id="web-views">—</strong><span>浏览次数</span></div>
            <div><strong id="web-downloads">—</strong><span>下载次数</span></div>
          </div>

          <section class="web-download" id="web-download">
            <div class="web-download-copy">
              <h2 class="web-download-title">下载 Windows 版</h2>
            </div>
            <div class="web-download-acts">
              <a class="web-dl" id="web-download-link" aria-disabled="true"><span>即将发布</span></a>
            </div>
          </section>
          </div>
        </div>

        <dialog class="web-download-dialog" id="web-download-dialog" aria-labelledby="web-download-dialog-title" aria-describedby="web-download-dialog-message">
          <h2 id="web-download-dialog-title"></h2>
          <p id="web-download-dialog-message"></p>
          <button id="web-download-dialog-close" type="button">继续玩网页版</button>
        </dialog>

        <!-- KuroCat Scheme-A 3-Tab Floating Context Menu -->
        <aside class="settings-popover kuro-menu collapsed" id="settings-popover">
          <header class="kuro-header-row" id="popover-header">
            <div class="kuro-header-title" id="popover-title">🐦‍⬛ 鸦鸦桌宠</div>
            <div class="kuro-header-actions">
              <button class="kuro-icon-btn" id="btn-header-mute" type="button" title="静音 / 取消静音" aria-label="静音切换">
                <svg class="icon-vol-on" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
                </svg>
                <svg class="icon-vol-muted" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                  <line x1="22" y1="9" x2="16" y2="15"></line>
                  <line x1="16" y1="9" x2="22" y2="15"></line>
                </svg>
              </button>
              <button class="kuro-icon-btn close" id="btn-close-settings" type="button" title="关闭菜单 (Esc)" aria-label="关闭">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12"></path>
                </svg>
              </button>
            </div>
          </header>

          <!-- 3-Tab Segmented Bar: 外观 | 互动 | 系统 -->
          <nav class="kuro-tabs" role="tablist">
            <button class="kuro-tab active" data-tab="appearance" type="button" role="tab">
              <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 3l1.9 4.6L19 9.5l-4.2 3.1L16 17.8 12 15l-4 2.8 1.2-5.2L5 9.5l5.1-1.9L12 3z"></path>
              </svg>
              <span>外观</span>
            </button>
            <button class="kuro-tab" data-tab="interact" type="button" role="tab">
              <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="7.5" cy="9" r="1.6"></circle>
                <circle cx="12" cy="7" r="1.6"></circle>
                <circle cx="16.5" cy="9" r="1.6"></circle>
                <path d="M8.2 14.2c1.2-1.2 2.4-1.8 3.8-1.8s2.6.6 3.8 1.8c1 1 .8 2.8-.4 3.4-1 .5-2.1.2-3.4.2s-2.4.3-3.4-.2c-1.2-.6-1.4-2.4-.4-3.4z"></path>
              </svg>
              <span>互动</span>
            </button>
            <button class="kuro-tab" data-tab="system" type="button" role="tab">
              <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="4" y1="7" x2="20" y2="7"></line>
                <circle cx="9" cy="7" r="2"></circle>
                <line x1="4" y1="17" x2="20" y2="17"></line>
                <circle cx="15" cy="17" r="2"></circle>
              </svg>
              <span>系统</span>
            </button>
          </nav>

          <nav class="web-settings-tabs" aria-label="网页设置">
            <button type="button" class="active" data-web-tab="interact" aria-selected="true">互动</button>
            <button type="button" data-web-tab="style" aria-selected="false">样式</button>
            <button type="button" data-web-tab="audio" aria-selected="false">声音</button>
            <button type="button" data-web-tab="peck" aria-selected="false">啄键</button>
            <button type="button" data-web-tab="privacy" aria-selected="false">隐私</button>
          </nav>

          <div class="popover-body kuro-body">
            <!-- ==================== TAB 1: 外观 ==================== -->
            <div class="deck-pane kuro-pane" data-pane="appearance">
              <section class="kuro-card" data-web-group="look" data-web-card="look">
                <div class="kuro-card-head">
                  <span class="kuro-card-title-group">
                    <span class="kuro-card-title">角色外观</span>
                    <span class="kuro-badge" id="preset-count">2</span>
                  </span>
                </div>
                <div class="kuro-preset-grid" id="preset-list"></div>
              </section>

              <section class="kuro-card collapsible-section" data-collapse-card="dress" data-web-group="look" data-web-card="dress">
                <button class="kuro-card-head kuro-collapse-head" data-collapse-toggle="dress" type="button" aria-expanded="true">
                  <span class="kuro-card-title-group">
                    <span class="kuro-card-title">装扮与五官</span>
                  </span>
                  <svg class="kuro-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"></path></svg>
                </button>
                <div class="kuro-collapse-body">
                  <div class="kuro-row" id="mephisto-eye-row">
                    <span class="kuro-label">眼眸配色</span>
                    <div class="kuro-seg seg-2" id="mephisto-eye-presets">
                      <button class="kuro-seg-btn" data-mephisto-eye="dark-ruby" type="button">红眼黑瞳</button>
                      <button class="kuro-seg-btn active" data-mephisto-eye="dark-crimson" type="button">白眼深红</button>
                      <button class="kuro-seg-btn" data-mephisto-eye="white-ruby" type="button">白眼红瞳</button>
                      <button class="kuro-seg-btn" data-mephisto-eye="white-crimson" type="button">白眼深红</button>
                    </div>
                  </div>
                  <div class="kuro-slider-block" id="pupil-control">
                    <div class="kuro-card-head">
                      <span class="kuro-label">瞳孔圆润度</span>
                      <span class="kuro-val-pill" id="pupil-value">100%</span>
                    </div>
                    <input id="pupil-roundness" class="kuro-slider" type="range" min="0" max="100" value="100" aria-label="瞳孔圆润程度" />
                  </div>
                  <div class="kuro-row">
                    <span class="kuro-label">头顶呆毛</span>
                    <div class="kuro-seg seg-2">
                      <button class="kuro-seg-btn active" data-tuft="trio" type="button">保留</button>
                      <button class="kuro-seg-btn" data-tuft="none" type="button">隐藏</button>
                    </div>
                  </div>
                  <div class="kuro-row">
                    <span class="kuro-label">尾羽造型</span>
                    <div class="kuro-seg seg-2">
                      <button class="kuro-seg-btn active" data-tail="fan3" type="button">保留</button>
                      <button class="kuro-seg-btn" data-tail="none" type="button">隐藏</button>
                    </div>
                  </div>
                </div>
              </section>

              <section class="kuro-card" data-web-group="look" data-web-card="size">
                <div class="kuro-card-head"><span class="kuro-card-title">尺寸与透明度</span></div>
                <div class="kuro-slider-block setting-slider-block">
                  <div class="kuro-card-head">
                    <label class="kuro-label" for="pet-scale">整体尺寸</label>
                    <button class="kuro-val-pill kuro-reset-value" id="pet-scale-reset" type="button" title="恢复 100%">100%</button>
                  </div>
                  <input id="pet-scale" class="kuro-slider" type="range" min="20" max="150" value="100" aria-label="整体尺寸" />
                </div>
                <div class="kuro-slider-block setting-slider-block">
                  <div class="kuro-card-head">
                    <label class="kuro-label" for="pet-opacity">不透明度</label>
                    <button class="kuro-val-pill kuro-reset-value" id="pet-opacity-reset" type="button" title="恢复 100%">100%</button>
                  </div>
                  <input id="pet-opacity" class="kuro-slider" type="range" min="20" max="100" value="100" aria-label="不透明度" />
                </div>
              </section>

              <section class="kuro-card collapsible-section" data-collapse-card="kb" data-web-card="kb">
                <button class="kuro-card-head kuro-collapse-head" data-collapse-toggle="kb" type="button" aria-expanded="true">
                  <span class="kuro-card-title-group">
                    <span class="kuro-card-title">键盘设置</span>
                    <span class="kuro-summary-pill" id="kb-summary-pill">98键</span>
                  </span>
                  <svg class="kuro-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"></path></svg>
                </button>
                <div class="kuro-collapse-body">
                  <div class="kuro-seg seg-4">
                    <button class="kuro-seg-btn" data-layout="65" type="button">65%</button>
                    <button class="kuro-seg-btn active" data-layout="98" type="button">98 键</button>
                    <button class="kuro-seg-btn" data-layout="108" type="button">108 键</button>
                    <button class="kuro-seg-btn" data-layout="macbook" type="button">MacBook</button>
                  </div>
                  <div class="kuro-row">
                    <span class="kuro-label">朝向视角</span>
                    <div class="kuro-seg seg-2">
                      <button class="kuro-seg-btn active" data-orient="mephisto" type="button">面向桌宠</button>
                      <button class="kuro-seg-btn" data-orient="viewer" type="button">面向观众</button>
                    </div>
                  </div>
                  <div class="kuro-row">
                    <span class="kuro-label">键鼠配色</span>
                    <div class="kuro-seg seg-2">
                      <button class="kuro-seg-btn active" data-theme="retro" type="button">奶白复古橙</button>
                      <button class="kuro-seg-btn" data-kb-mode="follow" type="button">随角色色</button>
                    </div>
                  </div>
                  <div class="kuro-row hidden" id="kb-follow-variants">
                    <span class="kuro-label">键帽对比</span>
                    <div class="kuro-seg seg-2">
                      <button class="kuro-seg-btn active" data-kb-variant="light" type="button">浅灰键帽</button>
                      <button class="kuro-seg-btn" data-kb-variant="contrast" type="button">深灰撞色</button>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            <!-- ==================== TAB 2: 互动 ==================== -->
            <div class="deck-pane kuro-pane hidden" data-pane="interact">
              <section class="kuro-card collapsible-section" data-collapse-card="emotions" data-web-group="play" data-web-card="play">
                <button class="kuro-card-head kuro-collapse-head" data-collapse-toggle="emotions" type="button" aria-expanded="true">
                  <span class="kuro-card-title-group">
                    <span class="kuro-card-title">互动</span>
                    <span class="kuro-summary-pill">敲击 <strong id="key-count">0</strong> · <strong id="apm-val">0</strong> APM</span>
                  </span>
                  <svg class="kuro-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"></path></svg>
                </button>
                <div class="kuro-collapse-body">
                  <div class="kuro-state-grid" id="state-3d-group"></div>
                  <div class="kuro-emotion-grid">
                    <button class="kuro-emotion-btn" id="act-caw" type="button">嘎叫</button>
                    <button class="kuro-emotion-btn" id="act-space" type="button">敲空格</button>
                    <button class="kuro-emotion-btn" id="act-mouse" type="button">滑鼠</button>
                  </div>
                  <div class="kuro-card-head">
                    <span class="pane-tip">点击表情可预览，敲键盘或点右侧按钮恢复自动</span>
                    <button class="kuro-mini-action" id="act-auto" type="button">恢复自动</button>
                  </div>
                  <!-- Browser only: the page has no screen edge to hang off, so the
                       perch is demonstrated inside the stage frame. -->
                  <div class="kuro-row web-only" id="peek-demo-row">
                    <span class="kuro-label">趴边演示</span>
                    <button class="kuro-mini-action" id="btn-peek-demo" type="button">贴边</button>
                  </div>
                </div>
              </section>

              <section class="kuro-card collapsible-section is-collapsed" data-collapse-card="peck" data-web-card="peck">
                <button class="kuro-card-head kuro-collapse-head" data-collapse-toggle="peck" type="button" aria-expanded="false">
                  <span class="kuro-card-title-group">
                    <span class="kuro-card-title">鸟喙啄键模式</span>
                    <span class="kuro-summary-pill" id="peck-summary-pill">就近随机</span>
                  </span>
                  <svg class="kuro-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"></path></svg>
                </button>
                <div class="kuro-collapse-body">
                  <div class="kuro-seg seg-3">
                    <button class="kuro-seg-btn active" data-peck="nearby" type="button">就近随机</button>
                    <button class="kuro-seg-btn" data-peck="custom" type="button">自定义(≤3)</button>
                    <button class="kuro-seg-btn" data-peck="off" type="button">关闭</button>
                  </div>
                  <div class="kuro-row" id="peck-nearby-tip">
                    <span class="pane-tip">嘴前按键随机用鸟喙啄，远处用翅膀敲。</span>
                    <button class="kuro-mini-action" id="act-test-peck" type="button">试啄一下</button>
                  </div>
                  <div class="kuro-peck-custom hidden" id="peck-custom-row">
                    <div class="kuro-card-head">
                      <span class="kuro-label">专属啄键 <em class="peck-count" id="peck-custom-count">3/3</em></span>
                      <div>
                        <button class="kuro-mini-action" id="btn-record-peck" type="button">+ 录入按键</button>
                        <button class="kuro-mini-action accent hidden" id="btn-confirm-peck" type="button">完成</button>
                      </div>
                    </div>
                    <div class="chip-group" id="peck-custom-list"></div>
                  </div>
                </div>
              </section>

              <section class="kuro-card collapsible-section is-collapsed" data-collapse-card="audio" data-web-group="play" data-web-card="audio">
                <button class="kuro-card-head kuro-collapse-head" data-collapse-toggle="audio" type="button" aria-expanded="false">
                  <span class="kuro-card-title-group">
                    <span class="kuro-card-title">声音与音效</span>
                    <span class="kuro-summary-pill" id="audio-summary-pill">已开启</span>
                  </span>
                  <svg class="kuro-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"></path></svg>
                </button>
                <div class="kuro-collapse-body">
                  <button class="kuro-toggle-row active" id="btn-audio-master" type="button" role="switch" aria-checked="true">
                    <span class="toggle-label">全部声音总控</span>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                  </button>
                  <div class="kuro-slider-block setting-slider-block">
                    <div class="kuro-card-head">
                      <label class="kuro-label" for="master-volume">总音量</label>
                      <button class="kuro-val-pill kuro-reset-value" id="master-volume-reset" type="button" title="恢复 100%">100%</button>
                    </div>
                    <input id="master-volume" class="kuro-slider" type="range" min="0" max="100" value="100" aria-label="总音量" />
                  </div>
                  <div class="kuro-divider"></div>
                  <button class="kuro-toggle-row active" data-fixed-audio-btn="keyboard" type="button" role="switch" aria-checked="true">
                    <span class="toggle-label">按键</span>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                  </button>
                  <button class="kuro-toggle-row active" data-fixed-audio-btn="mouse" type="button" role="switch" aria-checked="true">
                    <span class="toggle-label">点击</span>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                  </button>
                  <button class="kuro-toggle-row active" data-fixed-audio-btn="pet" type="button" role="switch" aria-checked="true">
                    <span class="toggle-label">摸头</span>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                  </button>
                  <button class="kuro-toggle-row active" data-fixed-audio-btn="state" type="button" role="switch" aria-checked="true">
                    <span class="toggle-label">状态</span>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                  </button>
                  <button class="kuro-toggle-row active" data-custom-audio-btn="song" type="button" role="switch" aria-checked="true">
                    <span class="toggle-label">唱歌</span>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                  </button>
                  <button class="kuro-toggle-row active" data-custom-audio-btn="caw" type="button" role="switch" aria-checked="true">
                    <span class="toggle-label">双击</span>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                  </button>
                  <div class="kuro-divider"></div>
                  <div class="audio-grid">
                    <div class="audio-item">
                      <div class="audio-item-head">
                        <span class="audio-item-title">自定义歌声</span>
                        <small data-audio-info="song"></small>
                      </div>
                      <div class="audio-item-actions">
                        <button type="button" class="audio-upload-btn" data-audio-pick="song" aria-label="上传歌声">上传</button>
                        <input type="file" hidden accept="audio/*" data-audio-file="song" />
                        <button type="button" class="audio-clear-btn" data-audio-clear="song">清除</button>
                        <button type="button" class="kuro-mini-action accent" id="btn-song-sing">试唱</button>
                      </div>
                    </div>
                    <div class="audio-item">
                      <div class="audio-item-head">
                        <span class="audio-item-title">自定义双击叫声</span>
                        <small data-audio-info="caw"></small>
                      </div>
                      <div class="audio-item-actions">
                        <button type="button" class="audio-upload-btn" data-audio-pick="caw" aria-label="上传叫声">上传</button>
                        <input type="file" hidden accept="audio/*" data-audio-file="caw" />
                        <button type="button" class="audio-clear-btn" data-audio-clear="caw">清除</button>
                        <button type="button" class="kuro-mini-action accent" id="btn-caw-chirp">试叫</button>
                      </div>
                    </div>
                  </div>
                  <span class="pane-tip audio-status-tip" id="audio-message" role="status"></span>
                </div>
              </section>

              <section class="kuro-card collapsible-section is-collapsed" data-collapse-card="privacy" data-web-group="look" data-web-card="privacy">
                <button class="kuro-card-head kuro-collapse-head" data-collapse-toggle="privacy" type="button" aria-expanded="false">
                  <span class="kuro-card-title-group">
                    <span class="kuro-card-title">陪伴与隐私</span>
                    <span class="kuro-summary-pill" id="privacy-summary-pill">防偷窥开</span>
                  </span>
                  <svg class="kuro-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"></path></svg>
                </button>
                <div class="kuro-collapse-body">
                  <div class="kuro-row">
                    <span class="kuro-label">眼神跟随</span>
                    <div class="kuro-seg seg-2">
                      <button class="kuro-seg-btn active" data-gaze-mode="screen" type="button" title="以屏幕位置自然跟随">跟随</button>
                      <button class="kuro-seg-btn" data-gaze-mode="direct" type="button" title="从鸦鸦的位置直视鼠标">直视</button>
                    </div>
                  </div>
                  <button class="kuro-toggle-row active" id="btn-privacy-toggle" type="button" role="switch" aria-checked="true">
                    <span class="toggle-label">输密码自动捂眼防偷窥</span>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                  </button>
                  <!-- A local password field lets visitors try the same focus guard
                       without asking the browser to inspect other apps. -->
                  <div class="web-password-demo web-only" id="privacy-demo-row">
                    <label class="kuro-label" for="web-password-demo">捂眼防偷窥</label>
                    <input id="web-password-demo" type="password" autocomplete="off" spellcheck="false" placeholder="输入任意字符试试" />
                  </div>
                  <button class="kuro-toggle-row active" id="btn-privacy-bubbles" type="button" role="switch" aria-checked="true">
                    <span class="toggle-label">悬浮按键气泡</span>
                    <span class="toggle-track"><span class="toggle-thumb"></span></span>
                  </button>
                  <div class="kuro-row">
                    <span class="kuro-label">气泡配色</span>
                    <div class="kuro-seg seg-2" id="bubble-theme-group">
                      <button class="kuro-seg-btn active" data-bubble-theme="light" type="button">浅色</button>
                      <button class="kuro-seg-btn" data-bubble-theme="dark" type="button">深色</button>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            <!-- ==================== TAB 3: 系统 ==================== -->
            <div class="deck-pane kuro-pane hidden" data-pane="system">
              <section class="kuro-card">
                <div class="kuro-card-head">
                  <span class="kuro-card-title">窗口与性能</span>
                </div>
                <button class="kuro-toggle-row" id="btn-lightweight-mode" type="button" role="switch" aria-checked="false">
                  <span class="toggle-label">轻量省电模式（1.25x 无阴影）</span>
                  <span class="toggle-track"><span class="toggle-thumb"></span></span>
                </button>
                <button class="kuro-toggle-row active" id="btn-always-on-top" type="button" role="switch" aria-checked="true">
                  <span class="toggle-label">始终置顶显示</span>
                  <span class="toggle-track"><span class="toggle-thumb"></span></span>
                </button>
                <button class="kuro-toggle-row" id="btn-yield-fullscreen" type="button" role="switch" aria-checked="false">
                  <span class="toggle-label">全屏视频或游戏时退让</span>
                  <span class="toggle-track"><span class="toggle-thumb"></span></span>
                </button>
                <button class="kuro-toggle-row" id="btn-autostart" type="button" role="switch" aria-checked="false">
                  <span class="toggle-label" id="autostart-label">开机自动启动</span>
                  <span class="toggle-track"><span class="toggle-thumb"></span></span>
                </button>
                <span class="pane-tip" id="autostart-message" role="status"></span>
                <span class="pane-tip" id="window-behavior-message" role="status"></span>
                <div class="kuro-action-row">
                  <button class="kuro-sub-btn" id="btn-reset-pos" type="button">重置窗口位置</button>
                </div>
                <span class="pane-tip">左键长按鸦鸦或键鼠拖向屏幕边缘松手即可趴边；双击或往回拽即可归位。</span>
              </section>

            </div>
          </div>

          <footer class="kuro-footer">
            <span class="stage-status-line" id="stage-status-line"></span>
            <button class="kuro-update-btn" id="btn-check-update" type="button">检查更新 v${APP_VERSION}</button>
            <button class="kuro-quit-btn" id="btn-quit-app" type="button">退出</button>
          </footer>
        </aside>
      </div>
    `;

    this.workspaceEl = document.getElementById('pet-workspace')!;
    this.stageCardEl = document.getElementById('stage-card')!;
    this.popoverEl = document.getElementById('settings-popover')!;
    this.gearBtnEl = document.getElementById('btn-settings-gear') as HTMLButtonElement;
    this.keyBubbleLayer = document.getElementById('key-bubble-layer') as HTMLDivElement;
    this.statusSummaryEl = document.getElementById('stage-status-line')!;
    this.keyCountEl = document.getElementById('key-count')!;
    this.apmValEl = document.getElementById('apm-val')!;
  }

  private initEngines(Scene3D: typeof import('./scene3d/MephistoScene3D').MephistoScene3D): void {
    const stage3DHost = document.getElementById('stage-3d')!;

    this.scene3D = new Scene3D(stage3DHost, {
      onKeyBubble: (label, x, y) => this.spawnKeyBubble(label, x, y),
      onBehavior: (state, preview) => {
        const wasSinging = this.prevBehaviorState === 'sing';
        this.prevBehaviorState = state;
        if (state === 'sing') {
          if (!wasSinging && !this.privacyMode) this.audio.playEffect('micOn');
          this.audio.play('song', this.isMephisto());
        } else {
          this.audio.stopSong();
          if (wasSinging && !this.privacyMode) this.audio.playEffect('micOff');
        }
        if (!this.privacyMode) {
          const stateEffect: Partial<Record<BehaviorState3D, FixedSoundEffect>> = {
            dizzy: 'dizzy',
            happy: 'pet',
            angry: 'angry',
            grabbed: 'grab',
            sleep: 'sleep',
            waking: 'waking',
          };
          const effect = stateEffect[state];
          if (effect) this.audio.playEffect(effect);
        }
        this.syncAudioUI();
        this.previewBehavior = state;
        this.previewLocked = preview;
        document.querySelectorAll<HTMLButtonElement>('[data-state3d]').forEach(b => {
          b.classList.toggle('active', preview && b.dataset.state3d === state);
        });
        const auto = document.getElementById('act-auto');
        if (auto) auto.textContent = preview ? '恢复自动行为' : `自动 · ${state === 'waking' ? '困倦醒来' : BEHAVIOR_PREVIEW_ITEMS.find(i => i.id === state)?.title ?? state}`;
      },
      onStats: (total, apm) => {
        this.keyCountEl.textContent = String(total);
        this.apmValEl.textContent = String(apm);
      },
      onCaw: () => { if (!this.privacyMode) this.audio.play('caw', this.isMephisto()); },
      onPet: () => { if (!this.privacyMode) this.audio.playEffect('pet'); },
      onDemoKey: () => { if (!this.privacyMode) this.audio.playEffect('keyboard'); },
      onDemoMouseClick: () => { if (!this.privacyMode) this.audio.playEffect('mouse'); },
      onPeripheralClick: () => this.showGearDwell(4200),
      onContextMenu: () => { void this.setSettingsOpen(!this.settingsOpen); },
      onPeripheralDragStart: (clientX, clientY) => {
        if (this.isTauri) void this.beginCustomWindowDrag('keyboard', clientX, clientY);
        else this.beginWebDrag('keyboard', clientX, clientY);
      },
      onCharacterDragStart: (clientX, clientY) => {
        if (this.isTauri) void this.beginCustomWindowDrag('pet', clientX, clientY);
        else this.beginWebDrag('pet', clientX, clientY);
      },
      onEdgeDoubleClickReturn: () => { void this.returnFromEdgeDock(); },
      onEdgePullStart: () => { void this.handleEdgePullStart(); },
      onEdgePullPop: (clientX, clientY) => {
        if (!this.privacyMode) this.audio.playEffect('grab');
        if (this.isTauri) {
          this.handleEdgePullPop(clientX, clientY);
          return;
        }
        // Web: forget the dock pose but keep the grab, then follow the pointer.
        this.scene3D.releaseEdgeDockForDrag();
        this.edgeDock = 'none';
        this.webPeekSide = 'none';
        this.syncUIState();
        this.beginWebDrag('edge', clientX, clientY);
      },
      onEdgePullCancel: () => { void this.handleEdgePullCancel(); },
      onEdgePullComplete: (dx, dy) => { void this.handleEdgePullComplete(dx, dy); },
    });
    this.scene3D.setTransparentMode(true);
    this.scene3D.setKeyboardLayout(this.layoutId);
    this.scene3D.setKeyboardOrientation(this.orientation);
    this.scene3D.setPeckMode(this.peckMode);
    this.scene3D.setCustomPeckKeys(this.customPeckKeys);
    this.scene3D.setCanvasTheme(this.canvasTheme);
    this.scene3D.setPupilRoundness(this.pupilRoundness);
    this.scene3D.setEyeGazeMode(this.gazeMode);
    this.scene3D.setLightweightMode(this.lightweightMode);
    this.applyAppearance();
    this.applyKeyboardPalette();
    // Dev-only handle so the edge-dock/perch transition can be driven and screenshotted headlessly.
    const devMode = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV === true;
    if (devMode) {
      (window as unknown as { __mephisto?: unknown }).__mephisto = this;
    }
    (document.getElementById('pupil-roundness') as HTMLInputElement).value = String(
      Math.round(this.pupilRoundness * 100)
    );

    const stateGroup = document.getElementById('state-3d-group')!;
    for (const item of BEHAVIOR_PREVIEW_ITEMS) {
      const btn = document.createElement('button');
      btn.className = 'chip-btn mini' + (item.id === this.previewBehavior ? ' active' : '');
      btn.dataset.state3d = item.id;
      btn.textContent = item.title;
      btn.title = item.desc;
      btn.addEventListener('click', () => {
        if (item.id === 'sing') {
          this.scene3D.requestSong();
          return;
        }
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
  }

  private updateHoverAnchors(): void {
    if (this.edgeDock !== 'none') return;
    const pos = this.scene3D.getSettingsAnchorScreen();
    this.gearBtnEl.style.left = `${pos.x.toFixed(1)}px`;
    this.gearBtnEl.style.top = `${pos.y.toFixed(1)}px`;
  }

  private showGearDwell(durationMs = 4200): void {
    if (this.edgeDock !== 'none') return;
    this.gearDwellVisible = true;
    if (this.gearDwellTimer !== null) window.clearTimeout(this.gearDwellTimer);
    this.updateHoverAnchors();
    this.gearBtnEl.classList.add('visible');
    this.gearDwellTimer = window.setTimeout(() => {
      this.gearDwellTimer = null;
      this.gearDwellVisible = false;
      if (!this.settingsOpen && !this.hoverActionHovered) {
        this.gearBtnEl.classList.remove('visible');
      }
    }, durationMs);
  }

  private clearGearDwell(): void {
    if (this.gearDwellTimer !== null) {
      window.clearTimeout(this.gearDwellTimer);
      this.gearDwellTimer = null;
    }
    this.gearDwellVisible = false;
  }

  private updateHoverAction(_active: boolean): void {
    if (this.hoverActionTimer !== null) {
      window.clearTimeout(this.hoverActionTimer);
      this.hoverActionTimer = null;
    }
    if (this.edgeDock !== 'none') {
      // Never show hover buttons while edge-docked; double-click or pull out returns cleanly.
      this.gearBtnEl.classList.remove('visible');
      return;
    }
    // In normal desktop mode, gear appears ONLY on keyboard/mouse click + dwell or while open/hovered itself.
    if (this.settingsOpen || this.hoverActionHovered || this.gearDwellVisible) {
      this.updateHoverAnchors();
      this.gearBtnEl.classList.add('visible');
      return;
    }
    this.hoverActionTimer = window.setTimeout(() => {
      this.hoverActionTimer = null;
      if (!this.settingsOpen && !this.hoverActionHovered && !this.gearDwellVisible) {
        this.gearBtnEl.classList.remove('visible');
      }
    }, 220);
  }

  private async resizeTauriWindowSafely(
    win: NonNullable<MephistoApp['tauriWin']>,
    width: number,
    height: number
  ): Promise<void> {
    const { LogicalSize } = await import('@tauri-apps/api/dpi');
    const [size, scale] = await Promise.all([win.innerSize(), win.scaleFactor()]);
    if (Math.abs(size.width / scale - width) < 1 && Math.abs(size.height / scale - height) < 1) return;
    try { await win.setResizable(true); } catch { /* Ignore if capability unavailable. */ }
    await win.setSize(new LogicalSize(width, height));
    try { await win.setResizable(false); } catch { /* Ignore if capability unavailable. */ }
  }

  private async positionStageAt(
    stageX: number,
    stageY: number,
    mon: { left: number; top: number; right: number; bottom: number }
  ): Promise<void> {
    if (!this.tauriWin) return;
    const { LogicalPosition } = await import('@tauri-apps/api/dpi');
    const boundedStageX = clamp(stageX, mon.left, mon.right - this.petWidth);
    const boundedStageY = this.clampPetWindowY(stageY, mon.top, mon.bottom);
    const windowY = clamp(boundedStageY, mon.top, mon.bottom - this.desktopHeight);
    this.settingsStageOffsetY = boundedStageY - windowY;
    this.stageCardEl.style.marginTop = `${this.settingsStageOffsetY}px`;
    localStorage.setItem('mephisto-stage-offset-y', String(this.settingsStageOffsetY));
    await this.tauriWin.setPosition(new LogicalPosition(
      Math.round(boundedStageX), Math.round(windowY)
    ));
  }

  private scheduleDragWindowPosition(x: number, y: number): void {
    this.pendingDragPos = { x: Math.round(x), y: Math.round(y) };
    if (this.isApplyingDragPos || !this.isTauri || !this.tauriWin) return;
    this.isApplyingDragPos = true;
    const task = (async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        while (this.pendingDragPos && this.dragMode !== 'none') {
          const next = this.pendingDragPos;
          this.pendingDragPos = null;
          this.programmaticWindowOp = true;
          await invoke('move_window_fast', { x: next.x, y: next.y });
        }
      } catch {
        /* Ignore transient move errors during fast drag. */
      } finally {
        this.isApplyingDragPos = false;
        window.setTimeout(() => {
          if (this.dragMode === 'none' && this.edgeDock === 'none') this.programmaticWindowOp = false;
        }, 80);
      }
    })();
    this.dragPositionTask = task;
    void task.finally(() => {
      if (this.dragPositionTask === task) this.dragPositionTask = null;
    });
  }

  private async beginCustomWindowDrag(
    mode: 'pet' | 'keyboard',
    clientX: number,
    clientY: number,
    forceHeld = false
  ): Promise<void> {
    if (!this.isTauri || !this.tauriWin) {
      if (mode === 'pet') this.scene3D.setExternalDragActive(false);
      return;
    }
    if (forceHeld) this.isLeftMouseHeld = true;
    if (!this.isLeftMouseHeld) {
      if (mode === 'pet') this.scene3D.finishExternalCharacterDrag();
      return;
    }

    if (this.moveSettleTimer !== null) {
      window.clearTimeout(this.moveSettleTimer);
      this.moveSettleTimer = null;
    }

    const win = this.tauriWin;
    try {
      const { availableMonitors } = await import('@tauri-apps/api/window');
      const [scale, pos, monitors] = await Promise.all([
        win.scaleFactor(),
        win.outerPosition(),
        availableMonitors(),
      ]);
      if (!this.isLeftMouseHeld) {
        if (mode === 'pet') this.scene3D.finishExternalCharacterDrag();
        return;
      }
      this.dragMonitors = monitors.map((m) => {
        const area = m.workArea ?? { position: m.position, size: m.size };
        return {
          left: area.position.x / scale,
          top: area.position.y / scale,
          right: (area.position.x + area.size.width) / scale,
          bottom: (area.position.y + area.size.height) / scale,
        };
      });
      const winX = pos.x / scale;
      const winY = pos.y / scale;
      this.dragOffsetX = -clientX;
      this.dragOffsetY = this.settingsStageOffsetY - clientY;
      this.dragLastScreenX = winX + clientX;
      this.dragLastScreenY = winY + clientY;
      this.dragLastMoveAt = performance.now();
      this.pendingDragPos = null;
      this.dragMode = mode;
    } catch {
      this.dragMode = 'none';
      if (mode === 'pet') this.scene3D.finishExternalCharacterDrag();
    }
  }

  private moveWindowFromLocalPointer(event: PointerEvent): void {
    if (!this.tauriWin || this.dragMode === 'none' || !this.isLeftMouseHeld || (event.buttons & 1) === 0) return;
    // Global hooks can be unavailable in another process. Pointer capture still gives the
    // desktop window its own mouse moves, so dragging must work without the hook.
    if (performance.now() - this.lastGlobalMouseAt < 50) return;
    const screenX = event.screenX;
    const screenY = event.screenY;
    const mon = this.dragMonitors.find(m =>
      screenX >= m.left && screenX <= m.right && screenY >= m.top && screenY <= m.bottom
    ) ?? this.dragMonitors[0];
    if (this.dragMode === 'pet') {
      const now = performance.now();
      const dt = Math.max(0.008, (now - this.dragLastMoveAt) / 1000);
      this.scene3D.applyExternalCharacterDrag(screenX - this.dragLastScreenX, screenY - this.dragLastScreenY, dt);
      this.dragLastScreenX = screenX;
      this.dragLastScreenY = screenY;
      this.dragLastMoveAt = now;
    }
    const nextWinX = screenX + this.dragOffsetX;
    const nextStageY = screenY + this.dragOffsetY;
    const stageY = mon ? this.clampPetWindowY(nextStageY, mon.top, mon.bottom) : nextStageY;
    const windowY = mon ? clamp(stageY, mon.top, mon.bottom - this.desktopHeight) : stageY - this.settingsStageOffsetY;
    this.settingsStageOffsetY = stageY - windowY;
    this.stageCardEl.style.marginTop = `${this.settingsStageOffsetY}px`;
    this.scheduleDragWindowPosition(
      mon ? clamp(nextWinX, mon.left, mon.right - this.petWidth) : nextWinX,
      windowY,
    );
  }

  private async finishDragWithoutGlobalEvent(): Promise<void> {
    if (this.dragMode === 'none') return;
    await this.dragPositionTask;
    if (!this.hasActiveDrag()) return;
    const wasPet = this.dragMode === 'pet' || this.dragMode === 'edge';
    this.dragMode = 'none';
    this.pendingDragPos = null;
    this.edgeDockPreview = 'none';
    this.edgeDockPreviewMon = null;
    this.scene3D.setEdgeDockPreview('none');
    if (wasPet) this.scene3D.finishExternalCharacterDrag();
    if (this.edgeDock === 'none') await this.settleWindowPositionAfterDrag();
  }

  private hasActiveDrag(): boolean {
    return this.dragMode !== 'none';
  }

  /**
   * Glide the window to its final position instead of snapping. Letting go of a dragged bird at the
   * edge used to teleport the window the last stretch to the bezel — that jump, right on top of the
   * perch settling, is a big part of why the dock felt abrupt.
   */
  private async slideStageTo(
    stageX: number,
    stageY: number,
    mon: { left: number; top: number; right: number; bottom: number },
    durationMs = 150
  ): Promise<void> {
    if (!this.tauriWin) return;
    const { LogicalPosition } = await import('@tauri-apps/api/dpi');
    const boundedX = clamp(stageX, mon.left, mon.right - this.petWidth);
    const boundedY = this.clampPetWindowY(stageY, mon.top, mon.bottom);
    const windowY = clamp(boundedY, mon.top, mon.bottom - this.desktopHeight);
    this.settingsStageOffsetY = boundedY - windowY;
    this.stageCardEl.style.marginTop = `${this.settingsStageOffsetY}px`;
    localStorage.setItem('mephisto-stage-offset-y', String(this.settingsStageOffsetY));

    const win = this.tauriWin;
    const toWinX = boundedX;
    let fromWinX = toWinX;
    try {
      const scale = await win.scaleFactor();
      fromWinX = (await win.outerPosition()).x / scale;
    } catch {
      /* fall through to the instant path */
    }
    if (durationMs <= 0 || Math.abs(fromWinX - toWinX) < 1.5) {
      await win.setPosition(new LogicalPosition(Math.round(toWinX), Math.round(windowY)));
      return;
    }
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const step = () => {
        const t = Math.min(1, (performance.now() - start) / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        const x = fromWinX + (toWinX - fromWinX) * eased;
        void win.setPosition(new LogicalPosition(Math.round(x), Math.round(windowY))).catch(() => {});
        if (t < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  private async enterMagneticEdgeDock(
    side: Exclude<EdgeDockSide, 'none'>,
    targetY: number,
    mon: { left: number; top: number; right: number; bottom: number }
  ): Promise<void> {
    const prevMode = this.dragMode;
    this.dragMode = 'none';
    this.pendingDragPos = null;
    this.edgeDock = side;
    this.programmaticWindowOp = true;
    await this.dragPositionTask;
    if (prevMode === 'pet') this.scene3D.setExternalDragActive(false);

    this.edgePullActive = false;
    if (this.settingsOpen) await this.setSettingsOpen(false);
    this.hoverActionHovered = false;
    this.clearGearDwell();

    const fullDockX = side === 'left' ? mon.left : mon.right - this.petWidth;
    const dockY = this.clampPetWindowY(targetY, mon.top, mon.bottom);

    this.stageCardEl.style.width = `${this.petWidth}px`;
    this.stageCardEl.style.height = `${this.petHeight}px`;
    this.scene3D.setEdgeDock(side);
    this.syncUIState();

    if (this.isTauri && this.tauriWin) {
      try {
        await this.slideStageTo(fullDockX, dockY, mon, 150);
      } finally {
        window.setTimeout(() => { this.programmaticWindowOp = false; }, 140);
      }

    }
  }

  private async handleEdgePullStart(): Promise<void> {
    if (this.edgeDock === 'none') return;
    this.edgePullActive = true;
    if (this.isTauri && this.tauriWin) {
      const win = this.tauriWin;
      const { availableMonitors } = await import('@tauri-apps/api/window');
      const [scale, monitors] = await Promise.all([win.scaleFactor(), availableMonitors()]);
      this.dragMonitors = monitors.map((m) => {
        const area = m.workArea ?? { position: m.position, size: m.size };
        return {
          left: area.position.x / scale,
          top: area.position.y / scale,
          right: (area.position.x + area.size.width) / scale,
          bottom: (area.position.y + area.size.height) / scale,
        };
      });
      await win.setIgnoreCursorEvents(false);
      this.nativeIgnoreCursor = false;
    }
  }

  private handleEdgePullPop(clientX: number, clientY: number): void {
    if (!this.isTauri || !this.tauriWin || this.edgeDock === 'none') return;
    // Keep the upright bird under the held pointer instead of waiting for release.
    this.dragOffsetX = -clientX;
    this.dragOffsetY = this.settingsStageOffsetY - clientY;
    this.dragMode = 'edge';
  }

  private handleEdgePullCancel(): void {
    if (!this.edgePullActive || this.edgeDock === 'none') return;
    this.edgePullActive = false;
  }

  private async handleEdgePullComplete(_dx: number, _dy: number): Promise<void> {
    this.edgePullActive = false;
    this.dragMode = 'none';
    this.pendingDragPos = null;
    await this.dragPositionTask;
    if (this.isTauri && this.tauriWin) {
      const win = this.tauriWin;
      const { availableMonitors, currentMonitor } = await import('@tauri-apps/api/window');
      const scale = await win.scaleFactor();
      const pos = await win.outerPosition();
      const stageX = pos.x / scale;
      const stageY = pos.y / scale + this.settingsStageOffsetY;
      const monitors = await availableMonitors();
      const matched = monitors.find((m) => {
        const mx = m.position.x / scale;
        const my = m.position.y / scale;
        const mw = m.size.width / scale;
        const mh = m.size.height / scale;
        return stageX + this.petWidth * 0.5 >= mx && stageX + this.petWidth * 0.5 <= mx + mw &&
               stageY + this.petHeight * 0.5 >= my && stageY + this.petHeight * 0.5 <= my + mh;
      }) ?? (await currentMonitor()) ?? monitors[0];
      const area = matched?.workArea ?? (matched ? { position: matched.position, size: matched.size } : null);
      const monLeft = area ? area.position.x / scale : 0;
      const monTop = area ? area.position.y / scale : 0;
      const monRight = area ? (area.position.x + area.size.width) / scale : 1920;
      const monBottom = area ? (area.position.y + area.size.height) / scale : 1080;

      const targetX = clamp(stageX, monLeft, monRight - this.petWidth);
      const targetY = this.clampPetWindowY(stageY, monTop, monBottom);

      // Keep the window size fixed while the camera glides back to the desktop pose.
      this.programmaticWindowOp = true;
      try {
        this.edgeDock = 'none';
        this.stageCardEl.style.width = `${this.petWidth}px`;
        this.stageCardEl.style.height = `${this.petHeight}px`;
        this.scene3D.setEdgeDock('none');
        this.syncUIState();
        await this.positionStageAt(targetX, targetY, { left: monLeft, top: monTop, right: monRight, bottom: monBottom });
      } finally {
        window.setTimeout(() => { this.programmaticWindowOp = false; }, 160);
      }
    } else {
      // Browser: the window-level pointerup that follows this already calls
      // endWebDrag, which decides between docking and staying loose.
    }
  }

  private syncAudioUI(): void {
    const singing = this.scene3D?.isSinging() ?? false;
    const masterOn = this.audio.isMasterEnabled();
    const audible = masterOn && this.audio.getMasterVolume() > 0;
    const masterBtn = document.getElementById('btn-audio-master');
    if (masterBtn) {
      masterBtn.classList.toggle('active', masterOn);
      masterBtn.setAttribute('aria-checked', String(masterOn));
    }
    const headerMuteBtn = document.getElementById('btn-header-mute');
    if (headerMuteBtn) {
      headerMuteBtn.classList.toggle('is-muted', !audible);
      headerMuteBtn.setAttribute('aria-pressed', String(!audible));
    }
    const audioPill = document.getElementById('audio-summary-pill');
    if (audioPill) {
      audioPill.textContent = audible ? '已开启' : '已静音';
    }
    const volumeSlider = document.getElementById('master-volume') as HTMLInputElement | null;
    const volumeReset = document.getElementById('master-volume-reset');
    const volumePct = Math.round(this.audio.getMasterVolume() * 100);
    if (volumeSlider) volumeSlider.value = String(volumePct);
    if (volumeReset) volumeReset.textContent = `${volumePct}%`;
    for (const group of ['keyboard', 'mouse', 'pet', 'state'] as FixedAudioGroup[]) {
      const btn = document.querySelector<HTMLButtonElement>(`[data-fixed-audio-btn="${group}"]`);
      if (btn) {
        const on = this.audio.isFixedEnabled(group);
        btn.classList.toggle('active', masterOn && on);
        btn.setAttribute('aria-checked', String(masterOn && on));
        btn.disabled = !masterOn;
      }
    }
    for (const channel of ['song', 'caw'] as AudioChannel[]) {
      const btn = document.querySelector<HTMLButtonElement>(`[data-custom-audio-btn="${channel}"]`);
      if (btn) {
        const on = this.audio.isEnabled(channel);
        btn.classList.toggle('active', masterOn && on);
        btn.setAttribute('aria-checked', String(masterOn && on));
        btn.disabled = !masterOn || (channel === 'song' && singing);
      }
    }
    for (const channel of ['song', 'caw'] as AudioChannel[]) {
      const clip = this.audio.getClip(channel);
      const file = document.querySelector<HTMLInputElement>(`[data-audio-file="${channel}"]`);
      const pick = document.querySelector<HTMLButtonElement>(`[data-audio-pick="${channel}"]`);
      const clear = document.querySelector<HTMLButtonElement>(`[data-audio-clear="${channel}"]`);
      const info = document.querySelector<HTMLElement>(`[data-audio-info="${channel}"]`);
      if (file) file.disabled = channel === 'song' && singing;
      if (pick) pick.disabled = channel === 'song' && singing;
      if (clear) { clear.disabled = !clip || (channel === 'song' && singing); }
      if (info) info.textContent = clip
        ? `${clip.name} · ${clip.duration.toFixed(1)}s`
        : this.audio.getDefaultAudioLabel(channel);
    }
    if (this.statusSummaryEl) this.updateStatusSummary();
  }

  private bindAudioControls(): void {
    const toggleMaster = () => {
      if (this.audio.isMasterEnabled() && this.audio.getMasterVolume() === 0) {
        this.audio.setMasterVolume(1);
      } else {
        this.audio.setMasterEnabled(!this.audio.isMasterEnabled());
      }
    };
    document.getElementById('btn-audio-master')?.addEventListener('click', toggleMaster);
    document.getElementById('btn-header-mute')?.addEventListener('click', toggleMaster);
    document.getElementById('master-volume')?.addEventListener('input', (event) => {
      this.audio.setMasterVolume(Number((event.target as HTMLInputElement).value) / 100);
    });
    document.getElementById('master-volume-reset')?.addEventListener('click', () => this.audio.setMasterVolume(1));
    document.querySelectorAll<HTMLButtonElement>('[data-custom-audio-btn]').forEach(btn => {
      btn.addEventListener('click', () => {
        const channel = btn.dataset.customAudioBtn as AudioChannel;
        this.audio.setEnabled(channel, !this.audio.isEnabled(channel));
      });
    });
    document.querySelectorAll<HTMLButtonElement>('[data-fixed-audio-btn]').forEach(btn => {
      btn.addEventListener('click', () => {
        const group = btn.dataset.fixedAudioBtn as FixedAudioGroup;
        this.audio.setFixedEnabled(group, !this.audio.isFixedEnabled(group));
      });
    });
    document.querySelectorAll<HTMLInputElement>('[data-audio-file]').forEach(input => {
      const pick = document.querySelector<HTMLButtonElement>(`[data-audio-pick="${input.dataset.audioFile}"]`);
      pick?.addEventListener('click', () => input.click());
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        const message = document.getElementById('audio-message')!;
        try {
          await this.audio.setClip(input.dataset.audioFile as AudioChannel, file);
          message.textContent = `${file.name} 已保存`;
        } catch (error) {
          message.textContent = error instanceof Error ? error.message : '音频保存失败';
        } finally {
          input.value = '';
        }
      });
    });
    document.querySelectorAll<HTMLButtonElement>('[data-audio-clear]').forEach(button => {
      button.addEventListener('click', async () => {
        const message = document.getElementById('audio-message')!;
        try {
          await this.audio.removeClip(button.dataset.audioClear as AudioChannel);
          message.textContent = '音频已清除';
        } catch {
          message.textContent = '清除失败，请重试';
        }
      });
    });
    this.syncAudioUI();
  }

  private bindControls(): void {
    this.bindAudioControls();

    // Floating gear, edge return & close buttons
    this.gearBtnEl.addEventListener('pointerenter', () => {
      this.hoverActionHovered = true;
      if (this.gearDwellVisible) this.showGearDwell(4200);
      this.updateHoverAction(true);
    });
    this.gearBtnEl.addEventListener('pointerleave', () => {
      this.hoverActionHovered = false;
      this.updateHoverAction(false);
    });
    this.gearBtnEl.addEventListener('click', () => {
      void this.setSettingsOpen(!this.settingsOpen);
    });
    document.getElementById('btn-close-settings')!.addEventListener('click', () => {
      void this.setSettingsOpen(false);
    });
    this.popoverEl.addEventListener('contextmenu', (e) => {
      if (!this.isTauri && e.target instanceof Element && e.target.closest('#web-password-demo')) return;
      e.preventDefault();
    });

    // Click anywhere outside the menu and it collapses — same muscle memory as KuroCat.
    // Capture phase so it also fires when the click lands on the pet, the stage or empty street.
    document.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !this.settingsOpen || this.isRecordingPeckKey) return;
      const target = e.target as Node | null;
      if (!target) return;
      if (this.popoverEl.contains(target) || this.gearBtnEl.contains(target)) return;
      void this.setSettingsOpen(false);
    }, true);

    // Collapsible cards inside KuroCat-style menu
    document.querySelectorAll<HTMLButtonElement>('[data-collapse-toggle]').forEach((head) => {
      head.addEventListener('click', () => {
        const cardId = head.dataset.collapseToggle;
        const card = document.querySelector<HTMLElement>(`[data-collapse-card="${cardId}"]`);
        if (!card) return;
        const collapsed = card.classList.toggle('is-collapsed');
        head.setAttribute('aria-expanded', String(!collapsed));
      });
    });

    // Escape closes settings when open
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.settingsOpen && !this.isRecordingPeckKey) {
        void this.setSettingsOpen(false);
      }
    });

    document.getElementById('btn-reset-pos')?.addEventListener('click', async () => {
      await this.returnFromEdgeDock();
      if (this.isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('reset_window_center').catch(() => {});
      }
    });
    document.getElementById('btn-check-update')?.addEventListener('click', () => {
      void this.checkForUpdates();
    });
    document.getElementById('btn-quit-app')?.addEventListener('click', async () => {
      if (this.isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('quit_app').catch(() => {});
      } else {
        void this.setSettingsOpen(false);
      }
    });

    document.getElementById('act-auto')!.addEventListener('click', () => this.scene3D.resumeBehavior());

    document.querySelectorAll<HTMLButtonElement>('[data-mephisto-eye]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mephistoEye;
        if (mode === 'dark-ruby') {
          this.appearance = { ...this.appearance, scleraColor: '#e0364a', pupilColor: '#111015' };
        } else if (mode === 'dark-crimson') {
          this.appearance = { ...this.appearance, scleraColor: '#eceae4', pupilColor: '#8e1628' };
        } else if (mode === 'white-crimson') {
          this.appearance = { ...this.appearance, scleraColor: '#f5f6fa', pupilColor: '#7f1328' };
        } else if (mode === 'white-ruby') {
          this.appearance = { ...this.appearance, scleraColor: '#f5f6fa', pupilColor: '#e0364a' };
        }
        this.applyAppearance();
        this.syncUIState();
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-tuft]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.appearance = { ...this.appearance, tuftStyle: btn.dataset.tuft as HeadTuftStyle };
        this.applyAppearance();
        this.syncUIState();
      });
    });
    document.querySelectorAll<HTMLButtonElement>('[data-tail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.appearance = { ...this.appearance, tailStyle: btn.dataset.tail as TailStyle };
        this.applyAppearance();
        this.syncUIState();
      });
    });

    document.getElementById('pupil-roundness')!.addEventListener('input', (event) => {
      const val = Number((event.target as HTMLInputElement).value);
      this.pupilRoundness = val / 100;
      const pill = document.getElementById('pupil-value');
      if (pill) pill.textContent = `${Math.round(val)}%`;
      this.scene3D.setPupilRoundness(this.pupilRoundness);
      this.savePreferences();
    });

    document.getElementById('pet-scale')?.addEventListener('input', (event) => {
      const value = Math.round(Number((event.target as HTMLInputElement).value));
      const pill = document.getElementById('pet-scale-reset');
      if (pill) pill.textContent = `${value}%`;
    });
    document.getElementById('pet-scale')?.addEventListener('change', (event) => {
      this.commitPetScale(Number((event.target as HTMLInputElement).value) / 100);
    });
    document.getElementById('pet-scale-reset')?.addEventListener('click', () => {
      this.commitPetScale(1);
    });
    document.getElementById('pet-opacity')?.addEventListener('input', (event) => {
      this.petOpacity = clamp(Number((event.target as HTMLInputElement).value) / 100, 0.2, 1);
      this.syncUIState();
    });
    document.getElementById('pet-opacity-reset')?.addEventListener('click', () => {
      this.petOpacity = 1;
      this.syncUIState();
    });
    document.querySelectorAll<HTMLButtonElement>('[data-gaze-mode]').forEach((button) => {
      button.addEventListener('click', () => {
        this.gazeMode = button.dataset.gazeMode === 'direct' ? 'direct' : 'screen';
        this.scene3D.setEyeGazeMode(this.gazeMode);
        this.syncUIState();
      });
    });

    // Tabs inside popover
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
        this.syncUIState();
      });
    });

    // Unified keyboard + mouse + mic color mode
    document.querySelectorAll<HTMLButtonElement>('[data-kb-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.keyboardColorMode = btn.dataset.kbMode as KeyboardColorMode;
        this.micColorMode = this.keyboardColorMode === 'follow' ? 'animal' : 'keyboard';
        this.applyKeyboardPalette();
        this.applyMicColor();
        this.syncUIState();
      });
    });
    document.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.keycapTheme = btn.dataset.theme as KeycapThemeId;
        this.keyboardColorMode = 'custom';
        this.micColorMode = 'keyboard';
        this.applyKeyboardPalette();
        this.applyMicColor();
        this.syncUIState();
      });
    });
    document.querySelectorAll<HTMLButtonElement>('[data-kb-variant]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.keyboardVariant = btn.dataset.kbVariant as KeyboardColorVariant;
        this.applyKeyboardPalette();
        this.applyMicColor();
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

    document.getElementById('btn-record-peck')!.addEventListener('click', (e) => {
      if (this.customPeckKeys.length >= MAX_CUSTOM_PECK_KEYS) return;
      this.isRecordingPeckKey = true;
      (e.currentTarget as HTMLButtonElement).blur();
      this.syncUIState();
    });
    document.getElementById('btn-confirm-peck')!.addEventListener('click', () => {
      this.isRecordingPeckKey = false;
      this.syncUIState();
    });

    document.getElementById('btn-privacy-bubbles')!.addEventListener('click', () => {
      this.showKeyBubbles = !this.showKeyBubbles;
      this.scene3D.setShowKeyBubbles(this.showKeyBubbles);
      this.syncUIState();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-bubble-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const theme = btn.dataset.bubbleTheme as BubbleTheme;
        if (theme === 'light' || theme === 'dark') {
          this.bubbleTheme = theme;
          this.syncUIState();
        }
      });
    });

    const triggerCawAction = () => {
      this.scene3D.triggerCaw();
    };
    document.getElementById('act-caw')!.addEventListener('click', triggerCawAction);
    document.getElementById('btn-caw-chirp')?.addEventListener('click', triggerCawAction);
    document.getElementById('btn-song-sing')?.addEventListener('click', () => this.scene3D.requestSong());

    document.getElementById('act-pet')?.addEventListener('click', () => {
      this.scene3D.triggerPetBurst();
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

    document.getElementById('btn-privacy-toggle')!.addEventListener('click', () => {
      this.autoPasswordPrivacy = !this.autoPasswordPrivacy;
      if (!this.autoPasswordPrivacy && this.passwordPrivacy) {
        this.setPrivacyMode(false, true);
      } else {
        this.syncUIState();
      }
    });

    document.getElementById('btn-lightweight-mode')!.addEventListener('click', () => {
      this.lightweightMode = !this.lightweightMode;
      this.scene3D.setLightweightMode(this.lightweightMode);
      this.syncUIState();
    });

    document.getElementById('btn-always-on-top')?.addEventListener('click', () => {
      if (!this.isTauri) return;
      this.alwaysOnTop = !this.alwaysOnTop;
      this.syncUIState();
      void this.refreshWindowTopmost();
    });
    document.getElementById('btn-yield-fullscreen')?.addEventListener('click', () => {
      if (!this.isTauri) return;
      this.yieldFullscreen = !this.yieldFullscreen;
      this.syncUIState();
      void this.refreshWindowTopmost();
    });

    document.getElementById('btn-autostart')!.addEventListener('click', async () => {
      if (!this.isTauri || this.autostartBusy) return;
      this.autostartBusy = true;
      this.syncUIState();
      const message = document.getElementById('autostart-message')!;
      message.textContent = '';
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        this.autostartEnabled = await invoke<boolean>('set_autostart_enabled', { enabled: !this.autostartEnabled });
      } catch {
        message.textContent = '设置失败，请重试';
      } finally {
        this.autostartBusy = false;
        this.syncUIState();
      }
    });
  }

  private setSettingsOpen(open: boolean): Promise<void> {
    const task = this.settingsSwitchTask.catch(() => {}).then(() => this.applySettingsOpen(open));
    this.settingsSwitchTask = task;
    return task;
  }

  private commitPetScale(value: number): void {
    const nextScale = clamp(value, 0.2, 1.5);
    // Serialize native resizes so a second commit cannot restore stale bounds.
    this.scaleChangeTask = this.scaleChangeTask.then(() => this.applyPetScale(nextScale))
      .catch(error => console.warn('Unable to resize the pet window:', error));
  }

  private async applyPetScale(nextScale: number): Promise<void> {
    if (nextScale === this.petScale) { this.syncUIState(); return; }
    const oldScale = this.petScale;
    const oldWidth = this.petWidth;
    const oldHeight = this.petHeight;
    const win = this.tauriWin;
    if (this.isTauri && win) {
      const { currentMonitor, availableMonitors } = await import('@tauri-apps/api/window');
      const { invoke } = await import('@tauri-apps/api/core');
      const { LogicalPosition } = await import('@tauri-apps/api/dpi');
      const [pos, dpi, monitors] = await Promise.all([win.outerPosition(), win.scaleFactor(), availableMonitors()]);
      const oldX = pos.x / dpi;
      const oldY = pos.y / dpi + this.settingsStageOffsetY;
      const cx = (oldX + oldWidth / 2) * dpi;
      const cy = (oldY + oldHeight / 2) * dpi;
      const monitor = monitors.find(m => cx >= m.position.x && cx < m.position.x + m.size.width &&
        cy >= m.position.y && cy < m.position.y + m.size.height) ?? await currentMonitor();
      if (!monitor) return;
      const area = monitor.workArea ?? { position: monitor.position, size: monitor.size };
      const left = area.position.x / dpi;
      const top = area.position.y / dpi;
      const right = (area.position.x + area.size.width) / dpi;
      const bottom = (area.position.y + area.size.height) / dpi;
      this.programmaticWindowOp = true;
      this.petScale = nextScale;
      try {
        // Match KuroCat: keep the bottom-right anchor, or the docked screen edge.
        const requestedX = this.edgeDock === 'left' ? left : this.edgeDock === 'right'
          ? right - this.petWidth : oldX + oldWidth - this.petWidth;
        const requestedY = oldY + (oldHeight - this.petHeight) * (this.edgeDock === 'none' ? 1 : 0.5);
        const stageX = clamp(requestedX, left, right - this.petWidth);
        const stageY = this.clampPetWindowY(requestedY, top, bottom);
        const windowY = clamp(stageY, top, bottom - this.desktopHeight);
        try {
          await invoke('set_window_bounds', {
            x: Math.round(stageX), y: Math.round(windowY),
            width: this.desktopWidth, height: this.desktopHeight,
          });
        } catch {
          await this.resizeTauriWindowSafely(win, this.desktopWidth, this.desktopHeight);
          await win.setPosition(new LogicalPosition(Math.round(stageX), Math.round(windowY)));
        }
        this.settingsStageOffsetY = stageY - windowY;
        localStorage.setItem('mephisto-stage-offset-y', String(this.settingsStageOffsetY));
      } catch (error) {
        this.petScale = oldScale;
        throw error;
      } finally {
        window.setTimeout(() => { this.programmaticWindowOp = false; }, 160);
      }
    } else {
      this.petScale = nextScale;
    }
    this.syncUIState();
    this.scene3D.resizeNow();
    this.updateHoverAnchors();
  }

  private async applySettingsOpen(open: boolean): Promise<void> {
    if (!this.isTauri || !this.menuWindow || this.settingsOpen === open) return;
    if (open) {
      if (this.edgeDock !== 'none') await this.returnFromEdgeDock();
      await this.positionSettingsWindow();
      this.settingsOpen = true;
      try {
        await this.publishSettings();
        await this.menuWindow.show();
        await this.menuWindow.setFocus();
      } catch (error) {
        this.settingsOpen = false;
        await this.menuWindow.hide().catch(() => {});
        throw error;
      }
    } else {
      this.settingsOpen = false;
      this.isRecordingPeckKey = false;
      await this.menuWindow.hide();
    }
    this.syncUIState();
  }

  private async positionSettingsWindow(): Promise<void> {
    const pet = this.tauriWin;
    const menu = this.menuWindow;
    if (!pet || !menu) return;
    const { availableMonitors, currentMonitor } = await import('@tauri-apps/api/window');
    const { PhysicalPosition, PhysicalSize } = await import('@tauri-apps/api/dpi');
    const [origin, scale, monitors] = await Promise.all([
      pet.innerPosition(), pet.scaleFactor(), availableMonitors(),
    ]);
    const stage = this.stageCardEl.getBoundingClientRect();
    const x = origin.x + stage.left * scale;
    const y = origin.y + stage.top * scale;
    const petW = stage.width * scale;
    const petH = stage.height * scale;
    const cx = x + petW / 2;
    const cy = y + petH / 2;
    const monitor = monitors.find(({ position, size }) => cx >= position.x &&
      cx < position.x + size.width && cy >= position.y && cy < position.y + size.height)
      ?? await currentMonitor();
    if (!monitor) return;
    const area = monitor.workArea ?? monitor;
    const dpi = monitor.scaleFactor;
    const placement = placeDesktopSettings(
      { x, y, width: petW, height: petH },
      { x: area.position.x, y: area.position.y, width: area.size.width, height: area.size.height }, dpi,
    );
    const position = new PhysicalPosition(placement.x, placement.y);
    await menu.setPosition(position);
    await menu.setSize(new PhysicalSize(placement.width, placement.height));
    await menu.setPosition(position);
  }

  private async publishSettings(): Promise<void> {
    const { sendSettings } = await import('./desktopSettings');
    const clone = this.popoverEl.cloneNode(true) as HTMLElement;
    clone.classList.remove('collapsed');
    const inputs = this.popoverEl.querySelectorAll('input');
    clone.querySelectorAll('input').forEach((input, index) => {
      if (input.type !== 'file') input.setAttribute('value', inputs[index].value);
    });
    return sendSettings(clone.outerHTML, this.isRecordingPeckKey, ++this.settingsRevision);
  }

  private scheduleSettingsSnapshot(): void {
    if (!this.settingsOpen || this.settingsPublishFrame) return;
    this.settingsPublishFrame = window.setTimeout(() => {
      this.settingsPublishFrame = 0;
      if (this.settingsOpen) void this.publishSettings().catch(console.warn);
    }, 16);
  }

  private handleSettingsAction(action: SettingsAction): void {
    if (!this.settingsOpen) return;
    if (action.type === 'close') {
      void this.setSettingsOpen(false);
      return;
    }
    if (action.type === 'key') {
      if (this.isRecordingPeckKey && action.code) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: action.code }));
      }
      return;
    }
    let target: Element | undefined = this.popoverEl;
    for (const index of action.path ?? []) target = target?.children[index];
    if (action.type === 'reorder' && target instanceof HTMLElement) {
      const from = this.presets.findIndex(item => item.id === action.value);
      const to = this.presets.findIndex(item => item.id === target.dataset.presetId);
      if (from >= 0 && to >= 0 && from !== to) {
        const [preset] = this.presets.splice(from, 1);
        this.presets.splice(to, 0, preset);
        this.renderPresetList();
        this.savePreferences();
      }
    } else if (action.type === 'click' && target instanceof HTMLElement) {
      if (target.matches('button, [data-preset-id]')) target.click();
    } else if ((action.type === 'input' || action.type === 'change') &&
               target instanceof HTMLInputElement && !target.disabled) {
      if (target.type === 'file') {
        if (!action.file || action.file.data.length > Math.ceil(8 * 1024 * 1024 / 3) * 4) return;
        const bytes = Uint8Array.from(atob(action.file.data), char => char.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], action.file.name, { type: action.file.mime }));
        target.files = transfer.files;
      } else if (action.value !== undefined) {
        target.value = action.value;
      }
      target.dispatchEvent(new Event(action.type, { bubbles: true }));
    }
    this.scheduleSettingsSnapshot();
  }

  private async returnFromEdgeDock(): Promise<void> {
    if (this.edgeDock === 'none') return;
    if (this.isTauri && this.tauriWin) {
      const win = this.tauriWin;
      const { availableMonitors, currentMonitor } = await import('@tauri-apps/api/window');
      const scale = await win.scaleFactor();
      const pos = await win.outerPosition();
      const stageY = pos.y / scale + this.settingsStageOffsetY;
      const monitors = await availableMonitors();
      const stageX = pos.x / scale;
      const matched = monitors.find((m) => {
        const mx = m.position.x / scale;
        const my = m.position.y / scale;
        const mw = m.size.width / scale;
        const mh = m.size.height / scale;
        return stageX + this.petWidth * 0.5 >= mx && stageX + this.petWidth * 0.5 <= mx + mw &&
               stageY + this.petHeight * 0.5 >= my && stageY + this.petHeight * 0.5 <= my + mh;
      }) ?? (await currentMonitor()) ?? monitors[0];
      const area = matched?.workArea ?? (matched ? { position: matched.position, size: matched.size } : null);
      const monLeft = area ? area.position.x / scale : 0;
      const monTop = area ? area.position.y / scale : 0;
      const monRight = area ? (area.position.x + area.size.width) / scale : 1920;
      const monBottom = area ? (area.position.y + area.size.height) / scale : 1080;
      const nextX = this.edgeDock === 'left'
        ? monLeft + 48
        : monRight - this.petWidth - 48;
      const nextY = this.clampPetWindowY(stageY, monTop, monBottom);
      await this.applyEdgeDock('none', nextX, nextY);
    } else {
      await this.applyEdgeDock('none');
    }
    this.clearGearDwell();
  }

  private async applyEdgeDock(dock: EdgeDockSide, targetX?: number, targetY?: number): Promise<void> {
    this.edgeDock = dock;
    this.edgePullActive = false;
    if (dock !== 'none') {
      if (this.settingsOpen) await this.setSettingsOpen(false);
      this.hoverActionHovered = false;
      this.clearGearDwell();
    }

    const petW = this.petWidth;
    const petH = this.petHeight;
    this.stageCardEl.style.width = `${petW}px`;
    this.stageCardEl.style.height = `${petH}px`;

    if (this.isTauri && this.tauriWin) {
      const win = this.tauriWin;

      this.programmaticWindowOp = true;
      try {
        this.scene3D.setEdgeDock(dock);
        this.syncUIState();
        if (targetX !== undefined && targetY !== undefined) {
          const { availableMonitors, currentMonitor } = await import('@tauri-apps/api/window');
          const scale = await win.scaleFactor();
          const monitors = await availableMonitors();
          const matched = monitors.find((m) => {
            const p = m.position;
            const s = m.size;
            const cx = (targetX + this.petWidth / 2) * scale;
            const cy = (targetY + petH / 2) * scale;
            return cx >= p.x && cx <= p.x + s.width && cy >= p.y && cy <= p.y + s.height;
          }) ?? (await currentMonitor()) ?? monitors[0];
          if (matched) {
            const a = matched.workArea ?? { position: matched.position, size: matched.size };
            await this.positionStageAt(targetX, targetY, {
              left: a.position.x / scale, top: a.position.y / scale,
              right: (a.position.x + a.size.width) / scale,
              bottom: (a.position.y + a.size.height) / scale,
            });
          }
        }
        this.scene3D.resizeNow();
      } finally {
        window.setTimeout(() => { this.programmaticWindowOp = false; }, 160);
      }
    } else {
      // Browser: no OS window to move, so the stage itself glides to the edge.
      if (dock === 'none') this.webResetStage();
      else this.webDockStage(dock);
      this.syncUIState();
    }
    window.setTimeout(() => this.updateHoverAnchors(), 50);
  }

  private async settleWindowPositionAfterDrag(): Promise<void> {
    if (!this.isTauri || !this.tauriWin || this.programmaticWindowOp || this.isLeftMouseHeld || this.dragMode !== 'none') return;
    try {
      const win = this.tauriWin;
      const { availableMonitors, currentMonitor } = await import('@tauri-apps/api/window');
      const scale = await win.scaleFactor();
      const pos = await win.outerPosition();
      const winX = pos.x / scale;
      const winY = pos.y / scale;

      const petW = this.petWidth;
      const petH = this.petHeight;
      const petLeft = winX;
      const petRight = petLeft + petW;
      const petCenterX = petLeft + petW * 0.5;
      const stageY = winY + this.settingsStageOffsetY;
      const petCenterY = stageY + petH * 0.5;

      const monitors = await availableMonitors();
      const matched = monitors.find((m) => {
        const mx = m.position.x / scale;
        const my = m.position.y / scale;
        const mw = m.size.width / scale;
        const mh = m.size.height / scale;
        return petCenterX >= mx && petCenterX <= mx + mw && petCenterY >= my && petCenterY <= my + mh;
      }) ?? (await currentMonitor()) ?? monitors[0];
      if (!matched) return;

      const area = matched.workArea ?? { position: matched.position, size: matched.size };
      const monLeft = area.position.x / scale;
      const monTop = area.position.y / scale;
      const monRight = (area.position.x + area.size.width) / scale;
      const monBottom = (area.position.y + area.size.height) / scale;

      const boundedY = this.clampPetWindowY(stageY, monTop, monBottom);
      const boundedWindowY = clamp(boundedY, monTop, monBottom - this.desktopHeight);
      if (Math.abs(boundedWindowY - winY) > 1 || Math.abs(boundedY - stageY) > 1) {
        this.programmaticWindowOp = true;
        try {
          await this.positionStageAt(petLeft, boundedY, { left: monLeft, top: monTop, right: monRight, bottom: monBottom });
        } finally {
          window.setTimeout(() => { this.programmaticWindowOp = false; }, 140);
        }
        return;
      }

      if (this.edgeDock === 'none') {
        if (this.settingsOpen) return;
        if (petLeft + 95 <= monLeft + 24 || this.lastScreenMouseNx <= -0.96) {
          const snapY = this.clampPetWindowY(stageY, monTop, monBottom);
          await this.applyEdgeDock('left', monLeft, snapY);
        } else if (petRight - 95 >= monRight - 24 || this.lastScreenMouseNx >= 0.96) {
          const snapY = this.clampPetWindowY(stageY, monTop, monBottom);
          await this.applyEdgeDock('right', monRight - this.petWidth, snapY);
        }
      } else if (this.edgeDock === 'left') {
        if (petLeft > monLeft + 46) {
          const nextPetX = clamp(petLeft, monLeft + 44, monRight - this.petWidth - 24);
          const nextY = this.clampPetWindowY(stageY, monTop, monBottom);
          await this.applyEdgeDock('none', nextPetX, nextY);
        } else if (Math.abs(petLeft - monLeft) > 2 && !this.edgePullActive) {
          const snapY = this.clampPetWindowY(stageY, monTop, monBottom);
          await this.applyEdgeDock('left', monLeft, snapY);
        }
      } else if (this.edgeDock === 'right') {
        if (petRight < monRight - 46) {
          const nextPetX = clamp(petRight - this.petWidth, monLeft + 24, monRight - this.petWidth - 44);
          const nextY = this.clampPetWindowY(stageY, monTop, monBottom);
          await this.applyEdgeDock('none', nextPetX, nextY);
        } else if (!this.edgePullActive) {
          const expectedX = monRight - this.petWidth;
          if (Math.abs(petLeft - expectedX) > 2) {
            const snapY = this.clampPetWindowY(stageY, monTop, monBottom);
            await this.applyEdgeDock('right', expectedX, snapY);
          }
        }
      }
    } catch { /* Ignore transient window state query errors. */ }
  }

  private isMephisto(): boolean {
    return this.appearance.preset === 'mephisto-dark' || this.appearance.preset === 'mephisto-white';
  }

  private applyPresetItem(item: PetPresetItem): void {
    this.activePresetId = item.id;
    this.appearance = { ...item.appearance };
    this.keyboardColorMode = item.keyboardColorMode;
    this.keyboardVariant = item.keyboardVariant;
    this.keycapTheme = item.keycapTheme;
    this.micColorMode = item.micColorMode;
    this.audio.setProfile(item.id);
    this.applyAppearance();
    this.applyKeyboardPalette();
    this.syncUIState();
  }

  private renderPresetList(): void {
    const host = document.getElementById('preset-list');
    if (!host) return;
    host.innerHTML = '';
    for (const item of this.presets) {
      const pill = document.createElement('div');
      pill.className = 'preset-pill' +
        (item.id === this.activePresetId ? ' active' : '') +
        (item.id === this.draggingPresetId ? ' dragging' : '');
      pill.dataset.presetId = item.id;
      pill.title = '点击切换 · 长按拖动排序';

      const label = document.createElement('span');
      label.textContent = item.name;
      pill.appendChild(label);
      pill.draggable = this.isTauri;
      if (this.isTauri) pill.addEventListener('click', () => this.applyPresetItem(item));

      let pressTimer: number | null = null;
      let dragging = false;
      pill.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        pressTimer = window.setTimeout(() => {
          dragging = true;
          this.draggingPresetId = item.id;
          pill.classList.add('dragging');
          try { pill.setPointerCapture(e.pointerId); } catch { /* Ignore capture errors. */ }
        }, 240);
      });
      pill.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const siblings = Array.from(host.querySelectorAll<HTMLElement>('.preset-pill'));
        const curIdx = this.presets.findIndex(p => p.id === item.id);
        for (let i = 0; i < siblings.length; i++) {
          if (i === curIdx) continue;
          const rect = siblings[i].getBoundingClientRect();
          const mid = rect.left + rect.width * 0.5;
          if ((i < curIdx && e.clientX < mid) || (i > curIdx && e.clientX > mid)) {
            const next = [...this.presets];
            const [moved] = next.splice(curIdx, 1);
            next.splice(i, 0, moved);
            this.presets = next;
            this.renderPresetList();
            this.savePreferences();
            break;
          }
        }
      });
      const finishPointer = () => {
        if (pressTimer !== null) {
          window.clearTimeout(pressTimer);
          pressTimer = null;
        }
        if (dragging) {
          dragging = false;
          this.draggingPresetId = null;
          this.renderPresetList();
          this.savePreferences();
        } else {
          this.applyPresetItem(item);
        }
      };
      pill.addEventListener('pointerup', finishPointer);
      pill.addEventListener('pointercancel', () => {
        if (pressTimer !== null) window.clearTimeout(pressTimer);
        dragging = false;
        this.draggingPresetId = null;
        this.renderPresetList();
      });

      host.appendChild(pill);
    }
  }

  private applyAppearance(): void {
    this.scene3D.setAppearance(this.appearance);
    if (this.keyboardColorMode === 'follow') {
      this.applyKeyboardPalette();
    }
    this.applyMicColor();
  }

  private getKeyboardAccentHex(): string {
    if (this.keyboardColorMode === 'follow') return this.getFollowAccentHex();
    return this.keycapTheme === 'retro' ? '#ea862c' : '#b02334';
  }

  private applyMicColor(): void {
    const color = this.micColorMode === 'keyboard'
      ? this.getKeyboardAccentHex()
      : this.getFollowAccentHex();
    this.scene3D.setMicAccentColor(color);
  }

  private getFollowAccentHex(): string {
    if (this.appearance.preset === 'mephisto-dark') return '#b02334';
    if (this.appearance.preset === 'mephisto-white') return '#e66b93';
    const clean = this.appearance.featherColor.replace('#', '');
    const num = Number.parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (lum < 0.25) return this.appearance.scleraColor;
    if (this.appearance.featherColor.toLowerCase() === '#f7d560') return '#f0b429';
    return this.appearance.featherColor;
  }

  private applyKeyboardPalette(): void {
    const followAccent = this.keyboardColorMode === 'follow' ? this.getFollowAccentHex() : null;
    this.scene3D.setKeycapTheme(this.keycapTheme, this.keyboardVariant, followAccent, null);
    this.applyMicColor();
  }

  private setPrivacyMode(value: boolean, passwordFocus = false): void {
    if (passwordFocus) {
      this.passwordPrivacy = this.autoPasswordPrivacy ? value : false;
    } else {
      this.passwordPrivacy = value;
    }
    const enabled = this.passwordPrivacy;
    this.privacyMode = enabled;
    this.scene3D.setPrivacyMode(enabled);
    if (enabled) {
      this.audio.stopSong();
      this.keyBubbleLayer.replaceChildren();
    }
    this.syncUIState();
  }

  private syncUIState(): void {
    this.scheduleSettingsSnapshot();
    this.savePreferences();

    const petW = this.petWidth;
    const petH = this.petHeight;
    this.stageCardEl.style.width = `${petW}px`;
    this.stageCardEl.style.height = `${petH}px`;
    this.stageCardEl.style.opacity = String(this.petOpacity);
    this.workspaceEl.style.setProperty('--pet-width', `${petW}px`);
    this.workspaceEl.style.setProperty('--desktop-width', `${this.desktopWidth}px`);
    this.workspaceEl.style.setProperty('--desktop-height', `${this.desktopHeight}px`);
    this.stageCardEl.style.marginTop = this.isTauri ? `${this.settingsStageOffsetY}px` : '0px';

    const docked = this.edgeDock !== 'none';
    this.workspaceEl.classList.toggle('edge-docked', docked);
    // In the browser the settings are part of the page, so this class only ever
    // applies to the desktop window.
    const popoverHidden = this.isTauri;
    this.popoverEl.classList.toggle('collapsed', popoverHidden);
    // Narrow layout only: lets the 3D host retreat into the upper half while the
    // bottom sheet is up, so the bird stays visible above the menu.
    this.gearBtnEl.classList.toggle('hidden', docked);
    this.gearBtnEl.classList.toggle('active', !docked && this.settingsOpen);
    this.gearBtnEl.classList.toggle('visible', !docked && (this.settingsOpen || this.hoverActionHovered || this.gearDwellVisible));
    this.updateHoverAnchors();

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

    this.renderPresetList();
    const presetCountEl = document.getElementById('preset-count');
    if (presetCountEl) presetCountEl.textContent = String(this.presets.length);
    const activePreset = this.presets.find(p => p.id === this.activePresetId);
    const titleEl = document.getElementById('popover-title');
    if (titleEl) titleEl.textContent = `🐦‍⬛ 鸦鸦桌宠 · ${activePreset?.name ?? '自定义'}`;
    const pupilValEl = document.getElementById('pupil-value');
    if (pupilValEl) pupilValEl.textContent = `${Math.round(this.pupilRoundness * 100)}%`;
    for (const [id, value] of [['pet-scale', Math.round(this.petScale * 100)], ['pet-opacity', Math.round(this.petOpacity * 100)]] as const) {
      const slider = document.getElementById(id) as HTMLInputElement | null;
      const reset = document.getElementById(`${id}-reset`);
      if (slider) slider.value = String(value);
      if (reset) reset.textContent = `${value}%`;
    }
    document.querySelectorAll<HTMLButtonElement>('[data-gaze-mode]').forEach(button => {
      button.classList.toggle('active', button.dataset.gazeMode === this.gazeMode);
    });
    const kbSummaryEl = document.getElementById('kb-summary-pill');
    if (kbSummaryEl) kbSummaryEl.textContent = LAYOUT_LABELS[this.layoutId];
    const peckSummaryEl = document.getElementById('peck-summary-pill');
    if (peckSummaryEl) {
      peckSummaryEl.textContent = this.peckMode === 'nearby' ? '就近随机' : this.peckMode === 'custom' ? '自定义' : '已关闭';
    }
    const privSummaryEl = document.getElementById('privacy-summary-pill');
    if (privSummaryEl) {
      privSummaryEl.textContent = this.autoPasswordPrivacy ? '防偷窥开' : '防偷窥关';
    }

    document.querySelectorAll<HTMLButtonElement>('[data-tuft]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tuft === this.appearance.tuftStyle);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-tail]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tail === this.appearance.tailStyle);
    });

    const mephEyeRow = document.getElementById('mephisto-eye-row');
    const mephEyeBox = document.getElementById('mephisto-eye-presets')!;
    const isMephisto = this.isMephisto();
    mephEyeRow?.classList.toggle('hidden', !isMephisto);
    mephEyeBox.querySelectorAll<HTMLButtonElement>('[data-mephisto-eye]').forEach((b) => {
      const m = b.dataset.mephistoEye!;
      const showForDark = this.appearance.preset === 'mephisto-dark' && (m === 'dark-ruby' || m === 'dark-crimson');
      const showForWhite = this.appearance.preset === 'mephisto-white' && (m === 'white-ruby' || m === 'white-crimson');
      b.classList.toggle('hidden', !(showForDark || showForWhite));
      const sc = this.appearance.scleraColor.toLowerCase();
      const pc = this.appearance.pupilColor.toLowerCase();
      const active =
        (m === 'dark-ruby' && sc === '#e0364a' && pc === '#111015') ||
        ((m === 'dark-crimson' || m === 'white-crimson') && (sc === '#f5f6fa' || sc === '#eceae4') && (pc === '#7f1328' || pc === '#8e1628')) ||
        (m === 'white-ruby' && sc === '#f5f6fa' && pc === '#e0364a');
      b.classList.toggle('active', active);
    });

    document.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((b) => {
      b.classList.toggle('active', this.keyboardColorMode === 'custom' && (b.dataset.theme === this.keycapTheme || (this.keycapTheme === 'sylus' && b.dataset.theme === 'ruby')));
    });
    document.querySelectorAll<HTMLButtonElement>('[data-kb-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.kbMode === this.keyboardColorMode);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-kb-variant]').forEach((b) => {
      b.classList.toggle('active', b.dataset.kbVariant === this.keyboardVariant);
    });
    document.getElementById('kb-follow-variants')!.classList.toggle('hidden', this.keyboardColorMode !== 'follow');
    document.querySelectorAll<HTMLButtonElement>('[data-peck]').forEach((b) => {
      b.classList.toggle('active', b.dataset.peck === this.peckMode);
    });

    this.renderCustomPeckUI();

    document.querySelectorAll<HTMLButtonElement>('[data-state3d]').forEach((b) => {
      b.classList.toggle('active', this.previewLocked && b.dataset.state3d === this.previewBehavior);
    });
    const autostartBtn = document.getElementById('btn-autostart') as HTMLButtonElement;
    autostartBtn.disabled = !this.isTauri || this.autostartBusy;
    autostartBtn.classList.toggle('active', this.autostartEnabled);
    autostartBtn.setAttribute('aria-checked', String(this.autostartEnabled));
    const autostartLbl = document.getElementById('autostart-label');
    if (autostartLbl) {
      autostartLbl.textContent = this.isTauri ? '开机自动启动' : '开机自启（仅桌面版可用）';
    }

    const privBtn = document.getElementById('btn-privacy-toggle')!;
    privBtn.classList.toggle('active', this.autoPasswordPrivacy);
    privBtn.setAttribute('aria-checked', String(this.autoPasswordPrivacy));

    const lightBtn = document.getElementById('btn-lightweight-mode')!;
    lightBtn.classList.toggle('active', this.lightweightMode);
    lightBtn.setAttribute('aria-checked', String(this.lightweightMode));
    for (const [id, enabled] of [['btn-always-on-top', this.alwaysOnTop], ['btn-yield-fullscreen', this.yieldFullscreen]] as const) {
      const button = document.getElementById(id) as HTMLButtonElement | null;
      if (!button) continue;
      button.disabled = !this.isTauri;
      button.classList.toggle('active', enabled);
      button.setAttribute('aria-checked', String(enabled));
    }

    const privBubBtn = document.getElementById('btn-privacy-bubbles')!;
    privBubBtn.classList.toggle('active', this.showKeyBubbles);
    privBubBtn.setAttribute('aria-checked', String(this.showKeyBubbles));

    document.querySelectorAll<HTMLButtonElement>('[data-bubble-theme]').forEach((b) => {
      b.classList.toggle('active', b.dataset.bubbleTheme === this.bubbleTheme);
    });

    this.updateStatusSummary();
    this.syncWebChips();
  }

  private updateStatusSummary(): void {
    this.statusSummaryEl.textContent = this.privacyMode ? '隐私中' : '已就绪';
  }

  private restorePreferences(): void {
    try {
      const data = JSON.parse(localStorage.getItem('mephisto.preferences.v2') ?? '{}');
      if (Array.isArray(data.presets) && data.presets.length > 0) {
        const filtered = (data.presets as PetPresetItem[])
          .filter((p) => p.id === 'mephisto-dark' || p.id === 'mephisto-white')
          .map((p) => ({
            ...p,
            name: p.id === 'mephisto-dark' ? '黑鸦' : '白鸦',
            builtIn: true,
            appearance: {
              ...p.appearance,
              ...(p.id === 'mephisto-white' ? {
                featherColor: PRESET_APPEARANCES['mephisto-white'].featherColor,
                wingColor: PRESET_APPEARANCES['mephisto-white'].wingColor,
                tuftColor: PRESET_APPEARANCES['mephisto-white'].tuftColor,
                tailColor: PRESET_APPEARANCES['mephisto-white'].tailColor,
              } : {
                featherColor: PRESET_APPEARANCES['mephisto-dark'].featherColor,
                wingColor: PRESET_APPEARANCES['mephisto-dark'].wingColor,
                tuftColor: PRESET_APPEARANCES['mephisto-dark'].tuftColor,
                tailColor: PRESET_APPEARANCES['mephisto-dark'].tailColor,
              }),
              scleraColor: CROW_WHITE_LACE,
              pupilColor: '#7f1328',
            },
          }));
        if (filtered.length === 2) this.presets = filtered;
      }
      if (data.activePresetId === 'mephisto-dark' || data.activePresetId === 'mephisto-white') {
        this.activePresetId = data.activePresetId;
      } else {
        this.activePresetId = this.presets[0].id;
      }
      const chosenPreset = this.presets.find((p) => p.id === this.activePresetId) ?? this.presets[0];
      this.appearance = { ...chosenPreset.appearance };
      if (data.appearance && typeof data.appearance === 'object') {
        const a = data.appearance;
        if (['mephisto-dark', 'mephisto-white'].includes(a.preset)) this.appearance.preset = a.preset;
        if (typeof a.scleraColor === 'string') this.appearance.scleraColor = a.scleraColor;
        if (typeof a.pupilColor === 'string') this.appearance.pupilColor = a.pupilColor;
        if (['trio', 'none'].includes(a.tuftStyle)) this.appearance.tuftStyle = a.tuftStyle;
        if (['fan3', 'none'].includes(a.tailStyle)) this.appearance.tailStyle = a.tailStyle;
      }
      if (typeof data.pupilRoundness === 'number' && Number.isFinite(data.pupilRoundness)) {
        this.pupilRoundness = Math.max(0, Math.min(1, data.pupilRoundness));
      }
      if (typeof data.petScale === 'number' && Number.isFinite(data.petScale)) this.petScale = clamp(data.petScale, 0.2, 1.5);
      if (typeof data.petOpacity === 'number' && Number.isFinite(data.petOpacity)) this.petOpacity = clamp(data.petOpacity, 0.2, 1);
      if (data.gazeMode === 'screen' || data.gazeMode === 'direct') this.gazeMode = data.gazeMode;
      if (typeof data.alwaysOnTop === 'boolean') this.alwaysOnTop = data.alwaysOnTop;
      if (typeof data.yieldFullscreen === 'boolean') this.yieldFullscreen = data.yieldFullscreen;
      if (['light', 'dark'].includes(data.canvasTheme)) this.canvasTheme = data.canvasTheme;
      if (['65', '98', '108', 'macbook'].includes(data.layoutId)) this.layoutId = data.layoutId;
      if (['viewer', 'mephisto'].includes(data.orientation)) this.orientation = data.orientation;
      if (['retro', 'ruby', 'sylus', 'obsidian'].includes(data.keycapTheme)) this.keycapTheme = data.keycapTheme;
      if (['follow', 'custom'].includes(data.keyboardColorMode)) this.keyboardColorMode = data.keyboardColorMode;
      if (['light', 'contrast'].includes(data.keyboardVariant)) this.keyboardVariant = data.keyboardVariant;
      if (['animal', 'keyboard'].includes(data.micColorMode)) this.micColorMode = data.micColorMode;
      if (['off', 'nearby', 'custom'].includes(data.peckMode)) this.peckMode = data.peckMode;
      if (typeof data.showKeyBubbles === 'boolean') this.showKeyBubbles = data.showKeyBubbles;
      if (data.bubbleTheme === 'light' || data.bubbleTheme === 'dark') this.bubbleTheme = data.bubbleTheme;
      if (typeof data.autoPasswordPrivacy === 'boolean') this.autoPasswordPrivacy = data.autoPasswordPrivacy;
      if (typeof data.lightweightMode === 'boolean') this.lightweightMode = data.lightweightMode;
      if (Array.isArray(data.customPeckKeys)) this.customPeckKeys = [...new Set<string>(
        data.customPeckKeys.filter((key: unknown) => typeof key === 'string' && key.length < 40)
      )].slice(0, 3);
    } catch { /* Older or unavailable storage uses the defaults. */ }
  }

  private savePreferences(): void {
    try {
      localStorage.setItem('mephisto.preferences.v2', JSON.stringify({
        appearance: this.appearance, pupilRoundness: this.pupilRoundness,
        petScale: this.petScale, petOpacity: this.petOpacity, gazeMode: this.gazeMode,
        alwaysOnTop: this.alwaysOnTop, yieldFullscreen: this.yieldFullscreen,
        canvasTheme: this.canvasTheme, layoutId: this.layoutId,
        orientation: this.orientation, keycapTheme: this.keycapTheme,
        keyboardColorMode: this.keyboardColorMode, keyboardVariant: this.keyboardVariant,
        micColorMode: this.micColorMode,
        presets: this.presets, activePresetId: this.activePresetId,
        peckMode: this.peckMode, showKeyBubbles: this.showKeyBubbles,
        bubbleTheme: this.bubbleTheme,
        autoPasswordPrivacy: this.autoPasswordPrivacy, lightweightMode: this.lightweightMode, customPeckKeys: this.customPeckKeys,
      }));
    } catch { /* A full storage quota must not interrupt pet interaction. */ }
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
    const colCount = items.length === 4 ? 2 : items.length === 9 ? 3 : 4;
    const overlay = document.createElement('div');
    overlay.id = 'lookbook-overlay';
    overlay.className = `lookbook-overlay cols-${colCount}`;
    overlay.innerHTML = `
      <div class="lookbook-panel">
        <div class="lookbook-header">
          <div>
            <strong>鸦鸦 3D 行为状态定妆照预览</strong>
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
    const confirmBtn = document.getElementById('btn-confirm-peck') as HTMLButtonElement;
    const isFull = this.customPeckKeys.length >= MAX_CUSTOM_PECK_KEYS;
    recBtn.disabled = isFull || this.isRecordingPeckKey;
    recBtn.classList.toggle('recording', this.isRecordingPeckKey);
    confirmBtn.classList.toggle('hidden', !this.isRecordingPeckKey);
    if (this.isRecordingPeckKey) {
      recBtn.textContent = `⏺ 请连续按键 (${this.customPeckKeys.length}/3)…`;
    } else if (isFull) {
      recBtn.textContent = '已满 3 个（点 × 可删）';
    } else {
      recBtn.textContent = '+ 按键盘录入';
    }
  }

  private dispatchKey(payload: KeyEventPayload, source: 'local' | 'global' = 'global'): void {
    const signature = `${normalizeKeyCode3D(payload.key)}:${payload.pressed}`;
    const now = performance.now();
    const previous = this.lastKeyDispatch.get(signature);
    if (previous && previous.source !== source && now - previous.at < 80) return;
    this.lastKeyDispatch.set(signature, { source, at: now });
    this.scene3D.handleKey(payload.key, payload.pressed);
    if (payload.pressed && !this.privacyMode && this.scene3D.canMirrorInput()) this.audio.playEffect('keyboard');
  }

  private dispatchMouseMove(payload: MouseEventPayload & { clientX?: number; clientY?: number }): void {
    this.lastScreenMouseNx = payload.nx;
    const rect = this.stageCardEl.getBoundingClientRect();
    const localNx = typeof payload.clientX === 'number'
      ? clamp((payload.clientX - rect.left - rect.width * 0.5) / Math.max(1, rect.width * 0.5), -1, 1)
      : payload.nx;
    const localNy = typeof payload.clientY === 'number'
      ? clamp((payload.clientY - rect.top - rect.height * 0.43) / Math.max(1, rect.height * 0.5), -1, 1)
      : payload.ny;
    this.scene3D.handleMouseMove(payload.nx, payload.ny, localNx, localNy);
  }

  private dispatchMouseClick(payload: MouseClickPayload): void {
    this.scene3D.handleMouseClick(payload.button, payload.pressed);
    if (payload.pressed && !this.privacyMode && this.scene3D.canMirrorInput()) this.audio.playEffect('mouse');
  }

  private dispatchMouseWheel(payload: MouseWheelPayload): void {
    this.scene3D.handleMouseWheel(payload.deltaY);
  }

  /** Browser-only control bar.
   *
   *  Deliberately not the desktop popover: the Tauri window needs the full
   *  appearance / keyboard / privacy deck, whereas a visitor who just met the
   *  bird wants five things they can try in five seconds. The two never overlap
   *  because the whole shell is hidden once `tauri-mode` is on <body>. */
  private bindWebShell(): void {
    // The desktop window must not inherit any of this: it keeps its own theme,
    // its own popover, and its own saved preferences.
    if (this.isTauri) return;
    const shell = document.getElementById('web-shell');
    if (!shell) return;
    const workspace = document.getElementById('pet-workspace')!;
    // Mobile Safari can turn a long press on controls into text selection or
    // its system callout even when the unprefixed CSS rule says otherwise.
    workspace.addEventListener('selectstart', (event) => {
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]')) return;
      event.preventDefault();
    });
    workspace.addEventListener('contextmenu', (event) => {
      if (event.target instanceof Element && event.target.closest('a, input, textarea, [contenteditable]')) return;
      event.preventDefault();
    });
    shell.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-web-act]');
      if (!target || target.disabled) return;
      switch (target.dataset.webAct) {
        case 'pet':
          this.scene3D.triggerPetBurst();
          break;
        case 'caw':
          this.scene3D.triggerCaw();
          break;
        case 'peek':
          void this.toggleWebPeek();
          break;
        case 'coat': {
          const nextId = this.activePresetId === 'mephisto-white' ? 'mephisto-dark' : 'mephisto-white';
          const next = this.presets.find((item) => item.id === nextId);
          if (next) this.applyPresetItem(next);
          // A white crow on a cream page disappears. Keep at least one of the two
          // sides dark so the silhouette always has an edge to stand against.
          if (nextId === 'mephisto-white' && !document.body.classList.contains('web-dark')) {
            this.setWebTheme(true);
          }
          break;
        }
        case 'theme':
          this.setWebTheme(!document.body.classList.contains('web-dark'));
          break;
        default:
          break;
      }
      this.syncWebChips();
    });

    // Pointer tracking for the browser drag. The scene arms a grab on its own
    // (7px of travel), then hands the pose to us via onCharacterDragStart; from
    // there the stage follows the pointer 1:1.
    window.addEventListener('pointermove', (event) => this.moveWebDrag(event));
    window.addEventListener('pointerup', (event) => this.endWebDrag(event.clientX));
    window.addEventListener('pointercancel', () => this.endWebDrag(null));
    window.addEventListener('blur', () => this.endWebDrag(null));

    window.addEventListener('resize', () => {
      if (this.webResizeTimer !== null) window.clearTimeout(this.webResizeTimer);
      this.webResizeTimer = window.setTimeout(() => {
        this.webResizeTimer = null;
        // The frame keeps its size; only the perch pose needs to be re-aimed.
        if (this.webPeekSide !== 'none') this.scene3D.setEdgeDock(this.webPeekSide);
      }, 140);
    });

    this.setWebTheme(true);
    this.markWebPopover();
    this.popoverEl.querySelectorAll<HTMLButtonElement>('[data-web-tab]').forEach((button) => {
      button.addEventListener('click', () => this.setWebSettingsTab(button.dataset.webTab ?? 'interact'));
    });
    this.setWebSettingsTab('interact');
    this.syncWebChips();
    // A full desktop perch rolls the bird almost onto its side, which reads as
    // "chopped in half" inside a fixed frame. Ease only the roll, so the desk
    // still retreats completely and no keyboard ghost is left under the frame.
    this.scene3D.setEdgeLeanScale(0.76);
    // The stage is its own box, not a window with a panel on the right: centre
    // the desk so the frame crops evenly on both sides.
    this.scene3D.setCameraCenterBias(1);

    // Page-background switch and the in-frame perch demo.
    document.querySelectorAll<HTMLButtonElement>('[data-web-theme]').forEach((button) => {
      button.addEventListener('click', () => {
        this.setWebTheme(button.dataset.webTheme === 'dark');
        this.syncWebChips();
      });
    });
    document.getElementById('btn-peek-demo')?.addEventListener('click', () => {
      void this.toggleWebPeek();
    });
    const demoButton = document.getElementById('btn-stage-demo') as HTMLButtonElement;
    const rotateButton = document.getElementById('btn-stage-rotate') as HTMLButtonElement;
    demoButton.addEventListener('click', () => {
      this.webDemoPlaying = !this.webDemoPlaying;
      this.scene3D.setAutoDemo(this.webDemoPlaying);
      demoButton.textContent = this.webDemoPlaying ? '停止演示' : '演示';
      demoButton.setAttribute('aria-pressed', String(this.webDemoPlaying));
    });
    rotateButton.addEventListener('click', () => {
      this.webRotating = !this.webRotating;
      this.scene3D.setAutoRotate(this.webRotating);
      rotateButton.textContent = this.webRotating ? '停止旋转' : '旋转';
      rotateButton.setAttribute('aria-pressed', String(this.webRotating));
    });
    document.getElementById('btn-stage-reset')?.addEventListener('click', () => {
      this.webRotating = false;
      this.scene3D.setAutoRotate(false);
      this.scene3D.resetCamera();
      rotateButton.textContent = '旋转';
      rotateButton.setAttribute('aria-pressed', 'false');
    });
  }

  /** The sheet is the desktop menu re-skinned for the page: same settings, web
   *  chrome. Everything that only makes sense for an OS window is hidden by
   *  `.is-web` in CSS. */
  private markWebPopover(): void {
    this.popoverEl.classList.add('is-web');
  }

  private setWebSettingsTab(tab: string): void {
    this.popoverEl.dataset.webActive = tab;
    this.popoverEl.querySelectorAll<HTMLButtonElement>('[data-web-tab]').forEach((button) => {
      const selected = button.dataset.webTab === tab;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', String(selected));
    });
  }

  private async loadWebStats(): Promise<void> {
    const downloadLink = document.getElementById('web-download-link') as HTMLAnchorElement;
    const downloadDialog = document.getElementById('web-download-dialog') as HTMLDialogElement;
    const supportPromise = detectCurrentDownloadSupport();
    const devMode = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV === true;
    downloadLink.href = devMode
      ? '/downloads/yaya-pet-windows-x64-setup.exe'
      : '/api/download';
    downloadLink.removeAttribute('aria-disabled');
    downloadLink.textContent = `下载 Windows x64 版 v${APP_VERSION}`;
    document.getElementById('web-download-dialog-close')?.addEventListener('click', () => downloadDialog.close());
    downloadLink.addEventListener('click', async (event) => {
      event.preventDefault();
      const support = await supportPromise;
      if (support.supported) {
        window.location.assign(downloadLink.href);
        return;
      }
      document.getElementById('web-download-dialog-title')!.textContent = support.title;
      document.getElementById('web-download-dialog-message')!.textContent = support.message;
      downloadDialog.showModal();
    });
    const support = await supportPromise;
    if (!support.supported && support.title === 'Mac 版尚未发布') {
      document.querySelector('.web-download-title')!.textContent = support.title;
      downloadLink.textContent = '查看说明';
    }
    const viewEl = document.getElementById('web-views');
    const downloadEl = document.getElementById('web-downloads');
    try {
      const counted = sessionStorage.getItem('yaya-view-counted') === '1';
      const response = await fetch('/api/stats', { method: counted ? 'GET' : 'POST' });
      if (response.ok) {
        const data = await response.json() as { views?: number; downloads?: number };
        if (typeof data.views === 'number' && viewEl) viewEl.textContent = data.views.toLocaleString('zh-CN');
        if (typeof data.downloads === 'number' && downloadEl) downloadEl.textContent = data.downloads.toLocaleString('zh-CN');
        sessionStorage.setItem('yaya-view-counted', '1');
      }
      if (!counted) {
        const totals = await fetch('/api/stats');
        if (totals.ok) {
          const data = await totals.json() as { downloads?: number };
          if (typeof data.downloads === 'number' && downloadEl) downloadEl.textContent = data.downloads.toLocaleString('zh-CN');
        }
      }
    } catch { /* Local preview has no Pages Function. */ }
  }

  private async checkForUpdates(): Promise<void> {
    const button = document.getElementById('btn-check-update') as HTMLButtonElement;
    if (this.availableReleaseUrl) {
      if (this.isTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('open_release_page', { url: this.availableReleaseUrl }).catch(() => {
          button.textContent = '打开失败，重试';
        });
      } else window.open(this.availableReleaseUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    button.disabled = true;
    button.textContent = '正在检查…';
    try {
      const release = await getLatestRelease();
      if (release && isNewerVersion(release.version)) {
        this.availableReleaseUrl = release.url;
        button.textContent = `发现 v${release.version} · 下载`;
        button.classList.add('has-update');
      } else button.textContent = release ? '已是最新版本' : '暂无公开版本';
    } catch {
      button.textContent = '检查失败，重试';
    } finally {
      button.disabled = false;
    }
  }

  /** Keep the page's own controls honest: the theme segmented buttons and the
   *  perch demo live inside the settings column now. */
  private syncWebChips(): void {
    if (this.isTauri) return;
    const dark = document.body.classList.contains('web-dark');
    document.querySelectorAll<HTMLButtonElement>('[data-web-theme]').forEach((button) => {
      button.classList.toggle('active', (button.dataset.webTheme === 'dark') === dark);
    });
    const peek = document.getElementById('btn-peek-demo');
    if (peek) peek.textContent = this.webPeekSide === 'none' ? '贴边' : '回到中间';
  }

  /** The frame never moves, so a "peek" is a position *inside* it: hold the bird
   *  against the frame's inner left or right border and it leans out over that
   *  border. */
  private webEdgeHint(clientX: number): EdgeDockSide {
    const rect = this.stageCardEl.getBoundingClientRect();
    const margin = Math.max(28, rect.width * 0.16);
    if (clientX <= rect.left + margin) return 'left';
    if (clientX >= rect.right - margin) return 'right';
    return 'none';
  }

  /** Called by the scene once a grab is armed (7px of travel or a short hold). */
  private beginWebDrag(mode: 'pet' | 'keyboard' | 'edge', clientX: number, clientY: number): void {
    if (this.webDrag) return;
    this.webDrag = {
      mode,
      startX: clientX,
      startY: clientY,
      lastX: clientX,
      lastY: clientY,
      moved: false,
    };
    this.webDragAt = performance.now();
    this.stageCardEl.classList.add('is-web-dragging');
  }

  private moveWebDrag(event: PointerEvent): void {
    const drag = this.webDrag;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;

    // The stage frame never moves: dragging only works the bird inside it.

    // The bird squirms in the hand while it is being carried.
    if (drag.mode === 'pet') {
      const now = performance.now();
      const dt = Math.max(0.008, (now - this.webDragAt) / 1000);
      this.scene3D.applyExternalCharacterDrag(
        event.clientX - drag.lastX,
        event.clientY - drag.lastY,
        dt
      );
      this.webDragAt = now;
    }
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;

    const hint = this.webEdgeHint(event.clientX);
    if (hint !== this.webDockHint) {
      this.webDockHint = hint;
      this.scene3D.setEdgeDockPreview(hint);
      this.stageCardEl.classList.toggle('is-near-edge', hint !== 'none');
      if (hint !== 'none') {
        const rect = this.stageCardEl.getBoundingClientRect();
        const barX = hint === 'left' ? 0 : rect.width - 4;
        this.stageCardEl.style.setProperty('--web-edge-bar-x', `${Math.round(barX)}px`);
      }
    }
  }

  private endWebDrag(clientX: number | null): void {
    const drag = this.webDrag;
    if (!drag) return;
    this.webDrag = null;
    this.stageCardEl.classList.remove('is-web-dragging', 'is-near-edge');
    const hint = clientX === null ? 'none' : this.webEdgeHint(clientX);
    this.webDockHint = 'none';
    this.scene3D.finishExternalCharacterDrag();

    if (drag.moved && hint !== 'none') {
      // Do not cancel the preview first: dropping it and re-docking in the same
      // frame makes the wing spring un-fold for one frame right at release.
      void this.applyEdgeDock(hint);
      return;
    }
    if (!drag.moved) return;
    this.scene3D.setEdgeDockPreview('none');
    if (this.webPeekSide !== 'none') {
      this.webPeekSide = 'none';
      this.edgeDock = 'none';
      this.syncUIState();
    }
  }

  /** Browser equivalent of the OS-level dock, played entirely inside the frame.
   *
   *  Nothing is translated: the stage is a fixed display box, so perching means
   *  leaning out over the frame's inner border — the same pose the desktop app
   *  uses when it hangs off a monitor edge. */
  private webDockStage(side: Exclude<EdgeDockSide, 'none'>): void {
    this.webPeekSide = side;
    this.edgeDock = side;
    this.scene3D.setEdgeDock(side);
  }

  private webResetStage(): void {
    this.webPeekSide = 'none';
    this.edgeDock = 'none';
    this.scene3D.setEdgeDock('none');
  }

  /** Chip entry point: dock left, or pull the bird back to the middle. */
  private async toggleWebPeek(): Promise<void> {
    if (this.webPeekSide === 'none') {
      await this.applyEdgeDock('left');
      return;
    }
    await this.applyEdgeDock('none');
  }

  private setWebTheme(dark: boolean): void {
    // 亮背景 ⇒ 黑鸦, 白鸦 ⇒ 暗背景. The pairing is enforced both ways so a white
    // bird never ends up on a cream page with no edge to read against.
    if (!dark && this.activePresetId === 'mephisto-white') {
      const darkPreset = this.presets.find((item) => item.id === 'mephisto-dark');
      if (darkPreset) this.applyPresetItem(darkPreset);
    }
    document.body.classList.toggle('web-dark', dark);
    document.body.classList.toggle('web-light', !dark);
    document.documentElement.classList.toggle('web-light', !dark);
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? '#0a0d0c' : '#e2e4e8');
    this.canvasTheme = dark ? 'dark' : 'light';
    this.scene3D.setCanvasTheme(this.canvasTheme);
  }

  private bindLocalEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type === 'password') return;
      if (this.isRecordingPeckKey) {
        e.preventDefault();
        e.stopPropagation();
        const normalized = normalizeKeyCode3D(e.code);
        if (
          !this.customPeckKeys.includes(normalized) &&
          this.customPeckKeys.length < MAX_CUSTOM_PECK_KEYS
        ) {
          this.customPeckKeys = [...this.customPeckKeys, normalized];
          this.scene3D.setCustomPeckKeys(this.customPeckKeys);
          this.scene3D.triggerDemoPeck(normalized);
        }
        if (this.customPeckKeys.length >= MAX_CUSTOM_PECK_KEYS) {
          this.isRecordingPeckKey = false;
        }
        this.syncUIState();
        return;
      }

      this.dispatchKey({ key: e.code, zone: 'left', pressed: true }, 'local');
    });

    window.addEventListener('keyup', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type === 'password') return;
      this.dispatchKey({ key: e.code, zone: 'left', pressed: false }, 'local');
    });

    window.addEventListener('mousemove', (e) => {
      if (this.nativeInputReady) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      this.dispatchMouseMove({ nx, ny, clientX: e.clientX, clientY: e.clientY });
      const onActionBtn = Boolean((e.target as Element)?.closest('#btn-settings-gear'));
      const hit = this.scene3D.hitsDesktopContent(e.clientX, e.clientY);
      this.updateHoverAction(hit || onActionBtn);
    });

    this.stageCardEl.addEventListener('mouseleave', () => {
      if (!this.nativeInputReady) this.updateHoverAction(false);
    });

    window.addEventListener('mousedown', (e) => {
      if (this.nativeInputReady) return;
      const btn = e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left';
      this.dispatchMouseClick({ button: btn, pressed: true });
    });

    window.addEventListener('mouseup', (e) => {
      if (this.nativeInputReady) return;
      const btn = e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left';
      this.dispatchMouseClick({ button: btn, pressed: false });
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (this.nativeInputReady) return;
        if ((e.target as Element)?.closest('#stage-3d')) return;
        this.dispatchMouseWheel({ deltaY: e.deltaY });
      },
      { passive: true }
    );

    window.addEventListener('focusin', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type === 'password') {
        this.setPrivacyMode(true, this.isTauri);
      }
    });
    window.addEventListener('focusout', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type === 'password') {
        this.setPrivacyMode(false, this.isTauri);
        if (!this.isTauri && e.target.id === 'web-password-demo') e.target.value = '';
      }
    });
  }

  private async refreshWindowTopmost(): Promise<void> {
    if (!this.tauriWin || this.checkingFullscreen) return;
    this.checkingFullscreen = true;
    const message = document.getElementById('window-behavior-message');
    try {
      let fullscreen = false;
      if (this.alwaysOnTop && this.yieldFullscreen) {
        const { invoke } = await import('@tauri-apps/api/core');
        fullscreen = await invoke<boolean>('foreground_fullscreen');
      }
      const shouldTop = this.alwaysOnTop && !fullscreen;
      if (shouldTop !== this.appliedAlwaysOnTop) {
        await this.tauriWin.setAlwaysOnTop(shouldTop);
        this.appliedAlwaysOnTop = shouldTop;
      }
      if (message) message.textContent = fullscreen ? '全屏应用运行中，鸦鸦已退让' : '';
    } catch {
      if (message) message.textContent = '窗口设置未能应用，请重试';
    } finally {
      this.checkingFullscreen = false;
    }
  }

  private async initTauriBridge(): Promise<void> {
    try {
      const { listen } = await import('@tauri-apps/api/event');
      const { getCurrentWindow, Window: TauriWindow } = await import('@tauri-apps/api/window');
      const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const { invoke } = await import('@tauri-apps/api/core');
      const win = getCurrentWindow();
      await getCurrentWebviewWindow().setZoom(1).catch(error => {
        console.warn('Unable to restore desktop webview zoom:', error);
      });
      this.tauriWin = win;
      this.menuWindow = await TauriWindow.getByLabel('settings');
      await listen<SettingsAction>('settings-action', ({ payload }) => this.handleSettingsAction(payload), { target: 'main' });
      await listen('settings-ready', () => this.scheduleSettingsSnapshot(), { target: 'main' });
      new MutationObserver(() => this.scheduleSettingsSnapshot()).observe(this.popoverEl, {
        subtree: true, attributes: true, childList: true, characterData: true,
      });
      void this.refreshWindowTopmost();
      window.setInterval(() => { void this.refreshWindowTopmost(); }, 1000);

      this.stageCardEl.addEventListener('pointerdown', event => {
        if (event.button === 0) this.isLeftMouseHeld = true;
      }, true);
      window.addEventListener('pointermove', event => this.moveWindowFromLocalPointer(event));
      window.addEventListener('pointerup', () => {
        this.isLeftMouseHeld = false;
        window.setTimeout(() => { void this.finishDragWithoutGlobalEvent(); }, 80);
      });
      window.addEventListener('pointercancel', () => {
        this.isLeftMouseHeld = false;
        void this.finishDragWithoutGlobalEvent();
      });
      window.addEventListener('blur', () => {
        this.isLeftMouseHeld = false;
        void this.finishDragWithoutGlobalEvent();
      });

      // Alt+drag fallback anywhere on stage
      this.stageCardEl.addEventListener('mousedown', (e) => {
        if (e.button === 0 && e.altKey) {
          void this.beginCustomWindowDrag('keyboard', e.clientX, e.clientY, true);
        }
      });

      await win.onMoved(() => {
        if (this.settingsOpen && this.dragMode === 'none') void this.positionSettingsWindow().catch(console.warn);
        if (this.programmaticWindowOp || this.dragMode !== 'none') return;
        if (this.moveSettleTimer !== null) window.clearTimeout(this.moveSettleTimer);
        this.moveSettleTimer = window.setTimeout(() => {
          this.moveSettleTimer = null;
          void this.settleWindowPositionAfterDrag();
        }, 160);
      });

      await listen<KeyEventPayload>('global-key', (ev) => {
        if (!this.isRecordingPeckKey) this.dispatchKey(ev.payload);
      });
      await listen<MouseEventPayload & { clientX: number; clientY: number }>('global-mouse', (ev) => {
        this.lastGlobalMouseAt = performance.now();
        this.dispatchMouseMove(ev.payload);
        const { clientX, clientY, screenX, screenY } = ev.payload;

        if (this.dragMode !== 'none' && this.isLeftMouseHeld && typeof screenX === 'number' && typeof screenY === 'number') {
          const nextWinX = Math.round(screenX + this.dragOffsetX);
          const nextStageY = Math.round(screenY + this.dragOffsetY);
          const mon = this.dragMonitors.find((m) =>
            screenX >= m.left && screenX <= m.right && screenY >= m.top && screenY <= m.bottom
          ) ?? this.dragMonitors[0];

          if (mon && !this.settingsOpen && this.edgeDock === 'none') {
            const hasLeftNeighbor = this.dragMonitors.some((m) =>
              Math.abs(m.right - mon.left) < 40 && screenY >= m.top && screenY <= m.bottom
            );
            const hasRightNeighbor = this.dragMonitors.some((m) =>
              Math.abs(m.left - mon.right) < 40 && screenY >= m.top && screenY <= m.bottom
            );
            // Live KuroCat-style Edge-Peek preview while dragging; snaps cleanly on release instead of hijacking mid-drag.
            let nextPreview: EdgeDockSide = 'none';
            if (!hasLeftNeighbor && (nextWinX + 105 <= mon.left + 22 || screenX <= mon.left + 20)) {
              nextPreview = 'left';
            } else if (!hasRightNeighbor && (nextWinX + 255 >= mon.right - 22 || screenX >= mon.right - 20)) {
              nextPreview = 'right';
            }
            this.edgeDockPreview = nextPreview;
            this.edgeDockPreviewY = nextStageY;
            this.edgeDockPreviewMon = nextPreview !== 'none' ? mon : null;
            this.scene3D.setEdgeDockPreview(nextPreview);
          } else if (this.edgeDockPreview !== 'none') {
            this.edgeDockPreview = 'none';
            this.edgeDockPreviewMon = null;
            this.scene3D.setEdgeDockPreview('none');
          }

          if (this.dragMode === 'pet') {
            const now = performance.now();
            const dt = Math.max(0.008, (now - this.dragLastMoveAt) / 1000);
            const dx = screenX - this.dragLastScreenX;
            const dy = screenY - this.dragLastScreenY;
            this.dragLastScreenX = screenX;
            this.dragLastScreenY = screenY;
            this.dragLastMoveAt = now;
            this.scene3D.applyExternalCharacterDrag(dx, dy, dt);
          }

          const stageY = mon ? this.clampPetWindowY(nextStageY, mon.top, mon.bottom) : nextStageY;
          const windowY = mon ? clamp(stageY, mon.top, mon.bottom - this.desktopHeight) : stageY - this.settingsStageOffsetY;
          this.settingsStageOffsetY = stageY - windowY;
          this.stageCardEl.style.marginTop = `${this.settingsStageOffsetY}px`;
          this.scheduleDragWindowPosition(
            mon ? clamp(nextWinX, mon.left, mon.right - this.petWidth) : nextWinX,
            windowY
          );
          if (this.nativeIgnoreCursor) {
            this.nativeIgnoreCursor = false;
            void win.setIgnoreCursorEvents(false).catch(() => {});
          }
          return;
        }

        this.scene3D.setExternalEdgeHover(clientX, clientY);
        const element = document.elementFromPoint(clientX, clientY);
        const ui = element?.closest('button,input,label,#settings-popover,#lookbook-overlay,#btn-settings-gear');
        const hit = this.scene3D.hitsDesktopContent(clientX, clientY);

        const ignore = !ui && !hit && !this.edgePullActive;
        if (ignore !== this.nativeIgnoreCursor) {
          this.nativeIgnoreCursor = ignore;
          void win.setIgnoreCursorEvents(ignore).catch(() => { this.nativeIgnoreCursor = !ignore; });
        }
      });
      await listen<MouseClickPayload>('global-mouse-click', (ev) => {
        if (ev.payload.button === 'left') {
          this.isLeftMouseHeld = ev.payload.pressed;
          if (!ev.payload.pressed && this.dragMode !== 'none') {
            const prevMode = this.dragMode;
            const previewSide = this.edgeDockPreview;
            const previewY = this.edgeDockPreviewY;
            const previewMon = this.edgeDockPreviewMon;
            this.edgeDockPreview = 'none';
            this.edgeDockPreviewMon = null;

            const willDock = previewSide !== 'none' && previewMon && this.edgeDock === 'none' && !this.settingsOpen;
            // Only cancel the preview when the bird is NOT docking. Cancelling it first would send the
            // peek spring back toward 0 for a frame before the dock re-targets it — that one-frame
            // un-fold is what read as a hitch right at release.
            if (!willDock) this.scene3D.setEdgeDockPreview('none');

            if (willDock) {
              void this.enterMagneticEdgeDock(previewSide!, previewY, previewMon!);
            } else {
              this.dragMode = 'none';
              this.pendingDragPos = null;
              localStorage.setItem('mephisto-stage-offset-y', String(this.settingsStageOffsetY));
              if (prevMode === 'pet') {
                this.scene3D.finishExternalCharacterDrag();
              }
              if (prevMode !== 'edge') window.setTimeout(() => void this.settleWindowPositionAfterDrag(), 40);
            }
          }
        }
        this.dispatchMouseClick(ev.payload);
      });
      await listen<MouseWheelPayload>('global-mouse-wheel', (ev) =>
        this.dispatchMouseWheel(ev.payload)
      );

      await listen<boolean>('privacy-mode', (ev) => {
        this.setPrivacyMode(Boolean(ev.payload), true);
      });
      await listen<boolean>('input-status', ev => {
        this.nativeInputReady = ev.payload;
        if (!ev.payload) {
          this.nativeIgnoreCursor = false;
          void win.setIgnoreCursorEvents(false).catch(() => {});
        }
      });
      await listen<string>('desktop-action', async ev => {
        if (ev.payload === 'settings') {
          await this.setSettingsOpen(true);
        } else if (ev.payload === 'reset') {
          await this.applyEdgeDock('none');
          await win.setIgnoreCursorEvents(false);
          this.nativeIgnoreCursor = false;
        } else if (ev.payload === 'privacy') {
          this.autoPasswordPrivacy = !this.autoPasswordPrivacy;
          if (!this.autoPasswordPrivacy && this.passwordPrivacy) this.setPrivacyMode(false, true);
          else this.syncUIState();
        } else if (ev.payload === 'auto') {
          this.scene3D.resumeBehavior();
        }
      });
      await listen<boolean>('desktop-visibility', ev => {
        if (ev.payload) this.nativeIgnoreCursor = false;
        else if (this.settingsOpen) void this.setSettingsOpen(false);
        this.scene3D.setPaused(!ev.payload);
      });

      this.nativeInputReady = await invoke<boolean>('desktop_ready');
      if (!this.nativeInputReady) {
        this.nativeIgnoreCursor = false;
        await win.setIgnoreCursorEvents(false).catch(() => {});
      }
      this.autostartEnabled = await invoke<boolean>('autostart_enabled').catch(() => false);
      this.syncUIState();
      this.programmaticWindowOp = true;
      try {
        try { await win.setMaximizable(false); } catch { /* Ignore */ }
        const { LogicalPosition } = await import('@tauri-apps/api/dpi');
        const { availableMonitors, currentMonitor } = await import('@tauri-apps/api/window');
        const scale = await win.scaleFactor();
        const pos = await win.outerPosition();
        const alreadyFixed = localStorage.getItem('mephisto-fixed-workspace') === '1';
        const savedOffsetY = alreadyFixed ? Number(localStorage.getItem('mephisto-stage-offset-y') ?? 0) || 0 : 0;
        const requestedStageX = pos.x / scale + (alreadyFixed && localStorage.getItem('yaya-independent-settings') !== '1' ? LEGACY_STAGE_X : 0);
        const requestedStageY = pos.y / scale + savedOffsetY;
        const monitors = await availableMonitors();
        const matched = monitors.find((m) => {
          const x = (requestedStageX + this.petWidth / 2) * scale;
          const y = (requestedStageY + this.petHeight / 2) * scale;
          return x >= m.position.x && x <= m.position.x + m.size.width &&
            y >= m.position.y && y <= m.position.y + m.size.height;
        }) ?? (await currentMonitor()) ?? monitors[0];
        const area = matched?.workArea ?? (matched ? { position: matched.position, size: matched.size } : null);
        const monLeft = area ? area.position.x / scale : 0;
        const monTop = area ? area.position.y / scale : 0;
        const monRight = area ? (area.position.x + area.size.width) / scale : 1920;
        const monBottom = area ? (area.position.y + area.size.height) / scale : 1080;
        const stageX = clamp(requestedStageX, monLeft, monRight - this.petWidth);
        const stageY = this.clampPetWindowY(requestedStageY, monTop, monBottom);
        const windowY = clamp(stageY, monTop, monBottom - this.desktopHeight);
        this.settingsStageOffsetY = stageY - windowY;
        this.syncUIState();
        try {
          await invoke('set_window_bounds', {
            x: Math.round(stageX), y: Math.round(windowY),
            width: this.desktopWidth, height: this.desktopHeight,
          });
        } catch {
          await this.resizeTauriWindowSafely(win, this.desktopWidth, this.desktopHeight);
          await win.setPosition(new LogicalPosition(Math.round(stageX), Math.round(windowY)));
        }
        localStorage.setItem('mephisto-fixed-workspace', '1');
        localStorage.setItem('yaya-independent-settings', '1');
        localStorage.setItem('mephisto-stage-offset-y', String(this.settingsStageOffsetY));
      } finally {
        window.setTimeout(() => { this.programmaticWindowOp = false; }, 140);
      }
      window.setTimeout(() => void this.settleWindowPositionAfterDrag(), 200);

      await win.onCloseRequested(async e => {
        e.preventDefault();
        await this.setSettingsOpen(false);
        this.scene3D.setPaused(true);
        await win.hide();
      });

    } catch (err) {
      console.warn('Tauri bridge unavailable, running in web preview mode:', err);
    }
  }

  private spawnKeyBubble(label: string, x: number, y: number): void {
    if (this.privacyMode) return;
    const el = document.createElement('div');
    el.className = this.bubbleTheme === 'dark' ? 'key-pop-bubble dark' : 'key-pop-bubble';
    el.textContent = label;
    el.style.left = `${x.toFixed(1)}px`;
    el.style.top = `${y.toFixed(1)}px`;
    this.keyBubbleLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 680);
  }

}

if (('__TAURI_INTERNALS__' in window) && new URLSearchParams(location.search).has('desktop-settings')) {
  void import('./desktopSettings').then(({ mountDesktopSettings }) => mountDesktopSettings());
} else {
  new MephistoApp();
}
