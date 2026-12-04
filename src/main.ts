import './style.css';
import { MephistoAudio, type AudioChannel, type FixedAudioGroup } from './audio';
import type { FixedSoundEffect } from './soundEffects';
import { formatKeyBubbleLabel, normalizeKeyCode3D } from './scene3d/keyboardData';
import { MephistoScene3D } from './scene3d/MephistoScene3D';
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
  McpCommandPayload,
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
const EDGE_H = 350;
const POPOVER_W = 400;
const POPOVER_H = 448;
const DESKTOP_W = PET_W + POPOVER_W * 2;
const DESKTOP_H = POPOVER_H;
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
    featherColor: '#24252c',
    wingColor: '#24252c',
    beakColor: '#3e414d',
    beakStyle: 'rounded',
    scleraColor: '#f5f6fa',
    pupilColor: '#7f1328',
    tuftStyle: 'trio',
    tuftColor: '#24252c',
    tailStyle: 'fan3',
    tailColor: '#24252c',
  },
  'mephisto-white': {
    preset: 'mephisto-white',
    featherColor: '#f4f5f8',
    wingColor: '#f4f5f8',
    beakColor: '#3e414d',
    beakStyle: 'rounded',
    scleraColor: '#f5f6fa',
    pupilColor: '#7f1328',
    tuftStyle: 'trio',
    tuftColor: '#f4f5f8',
    tailStyle: 'fan3',
    tailColor: '#f4f5f8',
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
  { id: 'idle', title: '待机', desc: '待机放空' },
  { id: 'work', title: '工作', desc: '认真打字' },
  { id: 'angry', title: '生气', desc: '起床气' },
  { id: 'starry', title: '单戳', desc: '星星眼' },
  { id: 'happy', title: '摸头', desc: '开心哄好' },
  { id: 'sing', title: '唱歌', desc: '立麦独唱' },
  { id: 'sleep', title: '睡眠', desc: '深度睡眠' },
  { id: 'grabbed', title: '捧起', desc: '双手捧起' },
  { id: 'dizzy', title: '眩晕', desc: '摇晕状态' },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampPetWindowY(y: number, top: number, bottom: number): number {
  return clamp(y, top - PET_TOP_TRANSPARENT, bottom - PET_H + PET_BOTTOM_TRANSPARENT);
}

class MephistoApp {
  private readonly isTauri = '__TAURI_INTERNALS__' in window;

  private appearance: CharacterAppearance = { ...PRESET_APPEARANCES['mephisto-dark'] };
  private pupilRoundness = 1.0;
  private previewBehavior: BehaviorState3D = 'idle';
  private prevBehaviorState: BehaviorState3D = 'idle';
  private previewLocked = false;
  private nativeInputReady = false;
  private nativeIgnoreCursor = false;
  private autoPasswordPrivacy = true;
  private passwordPrivacy = false;
  private canvasTheme: CanvasTheme = 'light';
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
  private activeTab: ControlTabId = 'pet';
  private privacyMode = false;
  private showKeyBubbles = true;
  private bubbleTheme: BubbleTheme = 'light';
  private autoDemo = false;
  private autostartEnabled = false;
  private autostartBusy = false;

  // Stage-less desktop pet + popover + edge dock state
  private settingsOpen = false;
  private settingsStageOffsetY = 0;
  private settingsSwitchTask: Promise<void> = Promise.resolve();
  private popoverSide: 'left' | 'right' = 'right';
  private edgeDock: EdgeDockSide = 'none';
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
  private readonly lastKeyDispatch = new Map<string, { source: 'local' | 'global'; at: number }>();
  private programmaticWindowOp = false;
  private moveSettleTimer: number | null = null;

  private scene3D!: MephistoScene3D;
  private audio!: MephistoAudio;

  private workspaceEl!: HTMLElement;
  private stageCardEl!: HTMLElement;
  private popoverEl!: HTMLElement;
  private gearBtnEl!: HTMLButtonElement;
  private speechBubble!: HTMLDivElement;
  private keyBubbleLayer!: HTMLDivElement;
  private statusSummaryEl!: HTMLElement;
  private keyCountEl!: HTMLElement;
  private apmValEl!: HTMLElement;
  private bubbleTimer: number | null = null;

  constructor() {
    this.restorePreferences();
    this.mountUI();
    this.audio = new MephistoAudio(() => {
      if (this.scene3D) this.scene3D.setSongDuration(this.audio.getSongDuration());
      this.syncAudioUI();
    });
    this.audio.setProfile(this.activePresetId || 'custom');
    this.initEngines();
    this.bindControls();
    this.bindLocalEvents();
    this.scene3D.setShowKeyBubbles(this.showKeyBubbles);
    void this.audio.ready.then(() => this.scene3D.setSongDuration(this.audio.getSongDuration()));
    this.syncUIState();

    if (this.isTauri) {
      document.documentElement.classList.add('tauri-desktop');
      document.body.classList.add('tauri-mode');
      void this.initTauriBridge();
    }
  }

  private mountUI(): void {
    const app = document.getElementById('app')!;
    app.innerHTML = `
      <div class="pet-workspace popover-right" id="pet-workspace">
        <!-- Transparent Floating 3D Pet Stage (no chrome / border) -->
        <main class="pet-stage" id="stage-card">
          <div class="speech-bubble" id="speech-bubble">嘎！</div>
          <div class="key-bubble-layer" id="key-bubble-layer"></div>
          <div class="stage-3d-host" id="stage-3d"></div>
          <button class="pet-gear-btn" id="btn-settings-gear" title="打开 / 收起设置">⚙</button>
        </main>

        <!-- Floating Popover Settings Panel beside the Pet -->
        <aside class="settings-popover collapsed" id="settings-popover">
          <header class="popover-header" id="popover-header">
            <div class="popover-brand">
              <span class="brand-dot"></span>
              <span class="popover-title">鸦鸦设置</span>
            </div>
            <div class="popover-tools">
              <button class="mini-icon-btn" id="btn-auto-demo" title="自动演示">演示</button>
              <button class="mini-icon-btn" id="btn-reset-cam" title="复位视角">复位</button>
              <button class="mini-icon-btn close" id="btn-close-settings" title="关闭设置">✕</button>
            </div>
          </header>

          <nav class="deck-tabs" role="tablist">
            <button class="deck-tab active" data-tab="pet">宠物</button>
            <button class="deck-tab" data-tab="keyboard">键盘</button>
            <button class="deck-tab" data-tab="peck">啄键</button>
            <button class="deck-tab" data-tab="audio">音效</button>
            <button class="deck-tab" data-tab="privacy">通用</button>
          </nav>

          <div class="popover-body">
            <!-- Tab 1: Pet Settings -->
            <div class="deck-pane" data-pane="pet">
              <div class="setting-card">
                <div class="setting-row">
                  <span class="row-label">宠物设定</span>
                  <div class="setting-controls">
                    <div class="chip-group" id="preset-list"></div>
                  </div>
                </div>
                <div class="setting-row">
                  <span class="row-label">眼睛</span>
                  <div class="setting-controls">
                    <div class="chip-group" id="mephisto-eye-presets">
                      <button class="chip-btn mini" data-mephisto-eye="dark-ruby">红眼黑瞳</button>
                      <button class="chip-btn mini active" data-mephisto-eye="dark-crimson">白眼深红瞳</button>
                      <button class="chip-btn mini" data-mephisto-eye="white-ruby">白眼红瞳</button>
                      <button class="chip-btn mini" data-mephisto-eye="white-crimson">白眼深红瞳</button>
                    </div>
                    <label class="pupil-control" id="pupil-control">
                      细
                      <input id="pupil-roundness" type="range" min="0" max="100" value="100" aria-label="瞳孔圆润程度" />
                      圆
                    </label>
                  </div>
                </div>
                <div class="setting-row">
                  <span class="row-label">头顶羽</span>
                  <div class="setting-controls">
                    <button class="chip-btn mini active" data-tuft="trio">有</button>
                    <button class="chip-btn mini" data-tuft="none">无</button>
                    <span class="row-label" style="margin-left:8px;">尾巴羽</span>
                    <button class="chip-btn mini active" data-tail="fan3">有</button>
                    <button class="chip-btn mini" data-tail="none">无</button>
                  </div>
                </div>
              </div>

              <div class="setting-card">
                <div class="setting-row setting-row-stacked">
                  <span class="row-label">专属声音</span>
                  <div class="setting-controls audio-settings">
                    <div class="audio-grid">
                      <div class="audio-item">
                        <div class="audio-item-head">
                          <span class="audio-item-title">歌声 (≤5s)</span>
                          <small data-audio-info="song"></small>
                        </div>
                        <div class="audio-item-actions">
                          <label class="audio-upload-btn">上传音频<input type="file" class="hidden-file-input" accept="audio/*" data-audio-file="song" aria-label="上传歌声" /></label>
                          <button type="button" class="audio-clear-btn" data-audio-clear="song">清除</button>
                          <button type="button" class="chip-btn mini accent audio-play-btn" id="btn-song-sing">唱歌</button>
                        </div>
                      </div>
                      <div class="audio-item">
                        <div class="audio-item-head">
                          <span class="audio-item-title">双击叫声</span>
                          <small data-audio-info="caw"></small>
                        </div>
                        <div class="audio-item-actions">
                          <label class="audio-upload-btn">上传音频<input type="file" class="hidden-file-input" accept="audio/*" data-audio-file="caw" aria-label="上传叫声" /></label>
                          <button type="button" class="audio-clear-btn" data-audio-clear="caw">清除</button>
                          <button type="button" class="chip-btn mini accent audio-play-btn" id="btn-caw-chirp">鸣叫</button>
                        </div>
                      </div>
                    </div>
                    <span class="pane-tip audio-status-tip" id="audio-message" role="status"></span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Tab 2: Keyboard Layout -->
            <div class="deck-pane hidden" data-pane="keyboard">
              <div class="setting-card">
                <div class="setting-row">
                  <span class="row-label">键盘配列</span>
                  <div class="setting-controls">
                    <button class="chip-btn mini" data-layout="65">65%</button>
                    <button class="chip-btn mini active" data-layout="98">98键</button>
                    <button class="chip-btn mini" data-layout="108">108键</button>
                    <button class="chip-btn mini" data-layout="macbook">MacBook</button>
                  </div>
                </div>
                <div class="setting-row">
                  <span class="row-label">摆放朝向</span>
                  <div class="setting-controls">
                    <div class="seg-group">
                      <button class="seg-btn active" data-orient="mephisto">面向桌宠</button>
                      <button class="seg-btn" data-orient="viewer">面向自己</button>
                    </div>
                  </div>
                </div>
                <div class="setting-row">
                  <span class="row-label">键鼠话筒</span>
                  <div class="setting-controls">
                    <button class="chip-btn mini active" data-theme="retro"><span class="swatch swatch-retro"></span>奶白复古橙</button>
                    <button class="chip-btn mini" data-kb-mode="follow">随动物</button>
                    <div class="seg-group hidden" id="kb-follow-variants">
                      <button class="seg-btn active" data-kb-variant="light">形式1</button>
                      <button class="seg-btn" data-kb-variant="contrast">形式2</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Tab 3: Beak Peck -->
            <div class="deck-pane hidden" data-pane="peck">
              <div class="setting-card">
                <div class="setting-row">
                  <span class="row-label">啄键模式</span>
                  <div class="setting-controls">
                    <button class="chip-btn mini" data-peck="off">关闭</button>
                    <button class="chip-btn mini active" data-peck="nearby">就近随机</button>
                    <button class="chip-btn mini" data-peck="custom">自定义(≤3)</button>
                    <button class="chip-btn mini accent" id="act-test-peck">试啄</button>
                  </div>
                </div>
                <div class="setting-row" id="peck-nearby-tip">
                  <span class="row-label">说明</span>
                  <span class="pane-tip">嘴前按键随机用鸟喙啄，远处按键用翅膀敲。</span>
                </div>
                <div class="setting-row hidden" id="peck-custom-row">
                  <span class="row-label">专属键 <em class="peck-count" id="peck-custom-count">3/3</em></span>
                  <div class="setting-controls">
                    <div class="chip-group" id="peck-custom-list"></div>
                    <button class="chip-btn mini" id="btn-record-peck">+ 按键盘录入</button>
                    <button class="chip-btn mini accent hidden" id="btn-confirm-peck">确定</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Tab 4: Audio Switches -->
            <div class="deck-pane hidden" data-pane="audio">
              <div class="setting-card">
                <div class="setting-row">
                  <span class="row-label">总控</span>
                  <div class="setting-controls">
                    <button class="chip-btn mini active" id="btn-audio-master">全部声音：开启</button>
                  </div>
                </div>
                <div class="setting-row">
                  <span class="row-label">音效分项</span>
                  <div class="setting-controls">
                    <button class="chip-btn mini active" data-fixed-audio-btn="keyboard">按键音：开</button>
                    <button class="chip-btn mini active" data-fixed-audio-btn="mouse">鼠标音：开</button>
                    <button class="chip-btn mini active" data-fixed-audio-btn="pet">摸头音：开</button>
                    <button class="chip-btn mini active" data-fixed-audio-btn="state">状态特效：开</button>
                    <button class="chip-btn mini active" data-custom-audio-btn="song">歌声：开</button>
                    <button class="chip-btn mini active" data-custom-audio-btn="caw">双击叫声：开</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Tab 5: General & Privacy -->
            <div class="deck-pane hidden" data-pane="privacy">
              <div class="setting-card">
                <div class="setting-row">
                  <span class="row-label">隐私保护</span>
                  <div class="setting-controls">
                    <button class="chip-btn mini active" id="btn-privacy-toggle">输入密码时捂眼：开启</button>
                    <button class="chip-btn mini active" id="btn-privacy-bubbles">悬浮按键气泡：开启</button>
                    <div class="seg-group" id="bubble-theme-group">
                      <button class="seg-btn active" data-bubble-theme="light">浅色</button>
                      <button class="seg-btn" data-bubble-theme="dark">深色</button>
                    </div>
                  </div>
                </div>
                <div class="setting-row">
                  <span class="row-label">系统启动</span>
                  <div class="setting-controls">
                    <button class="chip-btn mini" id="btn-autostart">开机自启：关闭</button>
                    <span class="pane-tip" id="autostart-message" role="status"></span>
                  </div>
                </div>
                <div class="setting-row">
                  <span class="row-label">拖拽贴边</span>
                  <span class="pane-tip">左键长按鸦鸦或键鼠拖向桌面边缘即可丝滑贴边；双击或轻拽鸦鸦即可拉出归位。</span>
                </div>
              </div>
            </div>

            <!-- Tab 6: Interact -->
            <div class="deck-pane hidden" data-pane="interact">
              <div class="setting-card">
                <div class="setting-row">
                  <span class="row-label">快捷动作</span>
                  <div class="setting-controls">
                    <button class="chip-btn mini" id="act-pet">摸头</button>
                    <button class="chip-btn mini" id="act-caw">嘎叫</button>
                    <button class="chip-btn mini" id="act-sing">点歌</button>
                    <button class="chip-btn mini" id="act-auto">自动</button>
                    <button class="chip-btn mini" id="act-space">空格</button>
                    <button class="chip-btn mini" id="act-mouse">滑鼠</button>
                    <button class="chip-btn mini" id="btn-open-lookbook">定妆照</button>
                  </div>
                </div>
                <div class="setting-row">
                  <span class="row-label">统计</span>
                  <div class="setting-controls">
                    <div class="stats-inline" style="margin-left:0;">
                      <span>敲击 <strong id="key-count">0</strong></span>
                      <span><strong id="apm-val">0</strong> APM</span>
                    </div>
                  </div>
                </div>
                <div class="setting-row" id="state-3d-row">
                  <span class="row-label">状态预览</span>
                  <div class="chip-group" id="state-3d-group"></div>
                </div>
              </div>
            </div>
          </div>

          <footer class="popover-footer">
            <span class="stage-status-line" id="stage-status-line"></span>
            <span class="popover-hint">右键旋转 · 滚轮缩放</span>
          </footer>
        </aside>
      </div>
    `;

    this.workspaceEl = document.getElementById('pet-workspace')!;
    this.stageCardEl = document.getElementById('stage-card')!;
    this.popoverEl = document.getElementById('settings-popover')!;
    this.gearBtnEl = document.getElementById('btn-settings-gear') as HTMLButtonElement;
    this.speechBubble = document.getElementById('speech-bubble') as HTMLDivElement;
    this.keyBubbleLayer = document.getElementById('key-bubble-layer') as HTMLDivElement;
    this.statusSummaryEl = document.getElementById('stage-status-line')!;
    this.keyCountEl = document.getElementById('key-count')!;
    this.apmValEl = document.getElementById('apm-val')!;
  }

  private initEngines(): void {
    const stage3DHost = document.getElementById('stage-3d')!;

    this.scene3D = new MephistoScene3D(stage3DHost, {
      onKeyBubble: (label, x, y) => this.spawnKeyBubble(label, x, y),
      onSpeak: (text, ms) => this.speak(text, ms),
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
      onPeripheralDragStart: (clientX, clientY) => { void this.beginCustomWindowDrag('keyboard', clientX, clientY); },
      onCharacterDragStart: (clientX, clientY) => { void this.beginCustomWindowDrag('pet', clientX, clientY); },
      onEdgeDoubleClickReturn: () => { void this.returnFromEdgeDock(); },
      onEdgePullStart: () => { void this.handleEdgePullStart(); },
      onEdgePullPop: (clientX, clientY) => {
        if (!this.privacyMode) this.audio.playEffect('grab');
        this.handleEdgePullPop(clientX, clientY);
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
    this.applyAppearance();
    this.applyKeyboardPalette();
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
    const boundedStageX = clamp(stageX, mon.left, mon.right - PET_W);
    const boundedStageY = clampPetWindowY(stageY, mon.top, mon.bottom);
    const windowY = clamp(boundedStageY, mon.top, mon.bottom - DESKTOP_H);
    this.settingsStageOffsetY = boundedStageY - windowY;
    this.stageCardEl.style.marginTop = `${this.settingsStageOffsetY}px`;
    localStorage.setItem('mephisto-stage-offset-y', String(this.settingsStageOffsetY));
    await this.tauriWin.setPosition(new LogicalPosition(
      Math.round(boundedStageX - POPOVER_W), Math.round(windowY)
    ));
  }

  private scheduleDragWindowPosition(x: number, y: number): void {
    this.pendingDragPos = { x: Math.round(x), y: Math.round(y) };
    if (this.isApplyingDragPos || !this.isTauri || !this.tauriWin) return;
    this.isApplyingDragPos = true;
    const task = (async () => {
      try {
        const { LogicalPosition } = await import('@tauri-apps/api/dpi');
        const win = this.tauriWin;
        while (win && this.pendingDragPos && this.dragMode !== 'none') {
          const next = this.pendingDragPos;
          this.pendingDragPos = null;
          this.programmaticWindowOp = true;
          await win.setPosition(new LogicalPosition(next.x, next.y));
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
    this.settingsOpen = false;
    this.hoverActionHovered = false;
    this.clearGearDwell();

    const fullDockX = side === 'left' ? mon.left : mon.right - PET_W;
    const dockY = clampPetWindowY(targetY, mon.top, mon.bottom);

    this.stageCardEl.style.width = `${PET_W}px`;
    this.stageCardEl.style.height = `${EDGE_H}px`;
    this.scene3D.setEdgeDock(side);
    this.syncUIState();

    if (this.isTauri && this.tauriWin) {
      try {
        await this.positionStageAt(fullDockX, dockY, mon);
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
      const stageX = pos.x / scale + POPOVER_W;
      const stageY = pos.y / scale + this.settingsStageOffsetY;
      const monitors = await availableMonitors();
      const matched = monitors.find((m) => {
        const mx = m.position.x / scale;
        const my = m.position.y / scale;
        const mw = m.size.width / scale;
        const mh = m.size.height / scale;
        return stageX + PET_W * 0.5 >= mx && stageX + PET_W * 0.5 <= mx + mw &&
               stageY + EDGE_H * 0.5 >= my && stageY + EDGE_H * 0.5 <= my + mh;
      }) ?? (await currentMonitor()) ?? monitors[0];
      const area = matched?.workArea ?? (matched ? { position: matched.position, size: matched.size } : null);
      const monLeft = area ? area.position.x / scale : 0;
      const monTop = area ? area.position.y / scale : 0;
      const monRight = area ? (area.position.x + area.size.width) / scale : 1920;
      const monBottom = area ? (area.position.y + area.size.height) / scale : 1080;

      const targetX = clamp(stageX, monLeft, monRight - PET_W);
      const targetY = clampPetWindowY(stageY, monTop, monBottom);

      // Keep the window size fixed while the camera glides back to the desktop pose.
      this.programmaticWindowOp = true;
      try {
        this.edgeDock = 'none';
        this.stageCardEl.style.width = `${PET_W}px`;
        this.stageCardEl.style.height = `${PET_H}px`;
        this.scene3D.setEdgeDock('none');
        this.syncUIState();
        await this.positionStageAt(targetX, targetY, { left: monLeft, top: monTop, right: monRight, bottom: monBottom });
      } finally {
        window.setTimeout(() => { this.programmaticWindowOp = false; }, 160);
      }
    } else {
      await this.applyEdgeDock('none');
    }
  }

  private syncAudioUI(): void {
    const singing = this.scene3D?.isSinging() ?? false;
    const masterOn = this.audio.isMasterEnabled();
    const masterBtn = document.getElementById('btn-audio-master');
    if (masterBtn) {
      masterBtn.classList.toggle('active', masterOn);
      masterBtn.textContent = masterOn ? '全部声音：开启' : '全部声音：关闭';
    }
    const fixedLabels: Record<FixedAudioGroup, string> = {
      keyboard: '按键音',
      mouse: '鼠标音',
      pet: '摸头音',
      state: '状态特效',
    };
    for (const group of ['keyboard', 'mouse', 'pet', 'state'] as FixedAudioGroup[]) {
      const btn = document.querySelector<HTMLButtonElement>(`[data-fixed-audio-btn="${group}"]`);
      if (btn) {
        const on = this.audio.isFixedEnabled(group);
        btn.classList.toggle('active', masterOn && on);
        btn.disabled = !masterOn;
        btn.textContent = `${fixedLabels[group]}：${on ? '开' : '关'}`;
      }
    }
    const customLabels: Record<AudioChannel, string> = { song: '歌声', caw: '双击叫声' };
    for (const channel of ['song', 'caw'] as AudioChannel[]) {
      const btn = document.querySelector<HTMLButtonElement>(`[data-custom-audio-btn="${channel}"]`);
      if (btn) {
        const on = this.audio.isEnabled(channel);
        btn.classList.toggle('active', masterOn && on);
        btn.disabled = !masterOn || (channel === 'song' && singing);
        btn.textContent = `${customLabels[channel]}：${on ? '开' : '关'}`;
      }
    }
    for (const channel of ['song', 'caw'] as AudioChannel[]) {
      const clip = this.audio.getClip(channel);
      const file = document.querySelector<HTMLInputElement>(`[data-audio-file="${channel}"]`);
      const clear = document.querySelector<HTMLButtonElement>(`[data-audio-clear="${channel}"]`);
      const info = document.querySelector<HTMLElement>(`[data-audio-info="${channel}"]`);
      if (file) file.disabled = channel === 'song' && singing;
      if (clear) { clear.disabled = !clip || (channel === 'song' && singing); }
      if (info) info.textContent = clip
        ? `${clip.name} · ${clip.duration.toFixed(1)}s`
        : channel === 'song' ? '默认：内置轻快旋律' : '默认：内置鸣叫声';
    }
    if (this.statusSummaryEl) this.updateStatusSummary();
  }

  private bindAudioControls(): void {
    document.getElementById('btn-audio-master')?.addEventListener('click', () => {
      this.audio.setMasterEnabled(!this.audio.isMasterEnabled());
    });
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

    // Popover header dragging when open in Tauri
    document.getElementById('popover-header')!.addEventListener('mousedown', (e) => {
      if (e.button === 0 && !(e.target as Element)?.closest('button')) {
        void this.beginCustomWindowDrag('keyboard', e.clientX, e.clientY, true);
      }
    });

    document.getElementById('act-auto')!.addEventListener('click', () => this.scene3D.resumeBehavior());
    document.getElementById('act-sing')!.addEventListener('click', () => this.scene3D.requestSong());
    document.getElementById('btn-open-lookbook')!.addEventListener('click', () => {
      this.openLookbookModal('all');
    });

    document.querySelectorAll<HTMLButtonElement>('[data-mephisto-eye]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mephistoEye;
        if (mode === 'dark-ruby') {
          this.appearance = { ...this.appearance, scleraColor: '#e0364a', pupilColor: '#111015' };
        } else if (mode === 'dark-crimson' || mode === 'white-crimson') {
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
      this.pupilRoundness = Number((event.target as HTMLInputElement).value) / 100;
      this.scene3D.setPupilRoundness(this.pupilRoundness);
      this.savePreferences();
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

    // Header tools inside popover
    document.getElementById('btn-auto-demo')!.addEventListener('click', () => {
      this.autoDemo = !this.autoDemo;
      this.scene3D.setAutoDemo(this.autoDemo);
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

    document.getElementById('btn-reset-cam')!.addEventListener('click', () => {
      this.scene3D.resetCamera();
    });

    const triggerCawAction = () => {
      this.scene3D.triggerCaw();
    };
    document.getElementById('act-caw')!.addEventListener('click', triggerCawAction);
    document.getElementById('btn-caw-chirp')?.addEventListener('click', triggerCawAction);
    document.getElementById('btn-song-sing')?.addEventListener('click', () => this.scene3D.requestSong());

    document.getElementById('act-pet')!.addEventListener('click', () => {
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

  private async applySettingsOpen(open: boolean): Promise<void> {
    if (this.edgeDock !== 'none' && open) {
      await this.returnFromEdgeDock();
    }
    if (this.settingsOpen === open) return;

    if (open && this.isTauri && this.tauriWin) {
      const win = this.tauriWin;
      const { availableMonitors, currentMonitor } = await import('@tauri-apps/api/window');
      const scale = await win.scaleFactor();
      const pos = await win.outerPosition();
      const monitors = await availableMonitors();
      const mon = (await currentMonitor()) ?? monitors[0];
      const work = mon?.workArea ?? (mon ? { position: mon.position, size: mon.size } : null);
      const monLeft = work ? work.position.x / scale : 0;
      const monRight = work ? (work.position.x + work.size.width) / scale : 1920;
      const stageX = pos.x / scale + POPOVER_W;
      const roomRight = monRight - (stageX + PET_W + POPOVER_W);
      const roomLeft = stageX - POPOVER_W - monLeft;
      this.popoverSide = roomRight >= 0 || roomRight >= roomLeft ? 'right' : 'left';
      await win.setIgnoreCursorEvents(false);
      this.nativeIgnoreCursor = false;
    }

    this.settingsOpen = open;
    this.syncUIState();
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
      const stageX = pos.x / scale + POPOVER_W;
      const matched = monitors.find((m) => {
        const mx = m.position.x / scale;
        const my = m.position.y / scale;
        const mw = m.size.width / scale;
        const mh = m.size.height / scale;
        return stageX + PET_W * 0.5 >= mx && stageX + PET_W * 0.5 <= mx + mw &&
               stageY + EDGE_H * 0.5 >= my && stageY + EDGE_H * 0.5 <= my + mh;
      }) ?? (await currentMonitor()) ?? monitors[0];
      const area = matched?.workArea ?? (matched ? { position: matched.position, size: matched.size } : null);
      const monLeft = area ? area.position.x / scale : 0;
      const monTop = area ? area.position.y / scale : 0;
      const monRight = area ? (area.position.x + area.size.width) / scale : 1920;
      const monBottom = area ? (area.position.y + area.size.height) / scale : 1080;
      const nextX = this.edgeDock === 'left'
        ? monLeft + 48
        : monRight - PET_W - 48;
      const nextY = clampPetWindowY(stageY, monTop, monBottom);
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
      this.settingsOpen = false;
      this.hoverActionHovered = false;
      this.clearGearDwell();
    }

    const petW = PET_W;
    const petH = dock === 'none' ? PET_H : EDGE_H;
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
            const cx = (targetX + PET_W / 2) * scale;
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
      this.scene3D.setEdgeDock(dock);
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

      const petW = PET_W;
      const petH = this.edgeDock === 'none' ? PET_H : EDGE_H;
      const petLeft = winX + POPOVER_W;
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

      const boundedY = clampPetWindowY(stageY, monTop, monBottom);
      const boundedWindowY = clamp(boundedY, monTop, monBottom - DESKTOP_H);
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
          const snapY = clampPetWindowY(stageY, monTop, monBottom);
          await this.applyEdgeDock('left', monLeft, snapY);
        } else if (petRight - 95 >= monRight - 24 || this.lastScreenMouseNx >= 0.96) {
          const snapY = clampPetWindowY(stageY, monTop, monBottom);
          await this.applyEdgeDock('right', monRight - PET_W, snapY);
        }
      } else if (this.edgeDock === 'left') {
        if (petLeft > monLeft + 46) {
          const nextPetX = clamp(petLeft, monLeft + 44, monRight - PET_W - 24);
          const nextY = clampPetWindowY(stageY, monTop, monBottom);
          await this.applyEdgeDock('none', nextPetX, nextY);
        } else if (Math.abs(petLeft - monLeft) > 2 && !this.edgePullActive) {
          const snapY = clampPetWindowY(stageY, monTop, monBottom);
          await this.applyEdgeDock('left', monLeft, snapY);
        }
      } else if (this.edgeDock === 'right') {
        if (petRight < monRight - 46) {
          const nextPetX = clamp(petRight - PET_W, monLeft + 24, monRight - PET_W - 44);
          const nextY = clampPetWindowY(stageY, monTop, monBottom);
          await this.applyEdgeDock('none', nextPetX, nextY);
        } else if (!this.edgePullActive) {
          const expectedX = monRight - PET_W;
          if (Math.abs(petLeft - expectedX) > 2) {
            const snapY = clampPetWindowY(stageY, monTop, monBottom);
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
    return this.keycapTheme === 'retro' ? '#ea862c' : '#d62840';
  }

  private applyMicColor(): void {
    const color = this.micColorMode === 'keyboard'
      ? this.getKeyboardAccentHex()
      : this.getFollowAccentHex();
    this.scene3D.setMicAccentColor(color);
  }

  private getFollowAccentHex(): string {
    if (this.appearance.preset === 'mephisto-dark') return '#d62840';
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
      this.speechBubble.classList.remove('visible');
      if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
    }
    this.syncUIState();
  }

  private syncUIState(): void {
    this.savePreferences();

    const petW = PET_W;
    const petH = this.edgeDock === 'none' ? PET_H : EDGE_H;
    this.stageCardEl.style.width = `${petW}px`;
    this.stageCardEl.style.height = `${petH}px`;
    this.stageCardEl.style.marginTop = this.isTauri ? `${this.settingsStageOffsetY}px` : '0px';

    const docked = this.edgeDock !== 'none';
    this.workspaceEl.classList.toggle('edge-docked', docked);
    this.workspaceEl.classList.toggle('popover-left', this.popoverSide === 'left');
    this.workspaceEl.classList.toggle('popover-right', this.popoverSide !== 'left');
    this.popoverEl.classList.toggle('collapsed', docked || !this.settingsOpen);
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
    document.querySelectorAll<HTMLButtonElement>('[data-tuft]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tuft === this.appearance.tuftStyle);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-tail]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tail === this.appearance.tailStyle);
    });

    const mephEyeBox = document.getElementById('mephisto-eye-presets')!;
    const isMephisto = this.isMephisto();
    mephEyeBox.classList.toggle('hidden', !isMephisto);
    mephEyeBox.querySelectorAll<HTMLButtonElement>('[data-mephisto-eye]').forEach((b) => {
      const m = b.dataset.mephistoEye!;
      const showForDark = this.appearance.preset === 'mephisto-dark' && (m === 'dark-ruby' || m === 'dark-crimson');
      const showForWhite = this.appearance.preset === 'mephisto-white' && (m === 'white-ruby' || m === 'white-crimson');
      b.classList.toggle('hidden', !(showForDark || showForWhite));
      const sc = this.appearance.scleraColor.toLowerCase();
      const pc = this.appearance.pupilColor.toLowerCase();
      const active =
        (m === 'dark-ruby' && sc === '#e0364a' && pc === '#111015') ||
        ((m === 'dark-crimson' || m === 'white-crimson') && sc === '#f5f6fa' && pc === '#7f1328') ||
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
    document.getElementById('btn-auto-demo')!.classList.toggle('active', this.autoDemo);
    const autostartBtn = document.getElementById('btn-autostart') as HTMLButtonElement;
    autostartBtn.disabled = !this.isTauri || this.autostartBusy;
    autostartBtn.classList.toggle('active', this.autostartEnabled);
    autostartBtn.textContent = this.isTauri
      ? `开机自启：${this.autostartEnabled ? '开启' : '关闭'}`
      : '开机自启仅桌面版可用';
    const privBtn = document.getElementById('btn-privacy-toggle')!;
    privBtn.classList.toggle('active', this.autoPasswordPrivacy);
    privBtn.textContent = `输入密码时捂眼：${this.autoPasswordPrivacy ? '开启' : '关闭'}`;

    const privBubBtn = document.getElementById('btn-privacy-bubbles')!;
    privBubBtn.classList.toggle('active', this.showKeyBubbles);
    privBubBtn.textContent = `悬浮按键气泡：${this.showKeyBubbles ? '开启' : '关闭'}`;

    document.querySelectorAll<HTMLButtonElement>('[data-bubble-theme]').forEach((b) => {
      b.classList.toggle('active', b.dataset.bubbleTheme === this.bubbleTheme);
    });

    this.updateStatusSummary();
  }

  private updateStatusSummary(): void {
    const active = this.presets.find(p => p.id === this.activePresetId);
    const presetStr = active?.name?.trim() || '自定义';
    const peckStr = this.peckMode === 'off' ? '不啄键' : '啄键';
    const audioStatus = this.audio.getAudioStatusSummary();
    const audioStr = audioStatus === 'all' ? '音效全开启' : audioStatus === 'partial' ? '音效不全开启' : '音效未开启';
    const bubbleStr = this.showKeyBubbles ? '气泡' : '无气泡';
    this.statusSummaryEl.textContent = `${presetStr} · ${LAYOUT_LABELS[this.layoutId]} · ${peckStr} · ${audioStr} · ${bubbleStr}`;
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
              scleraColor: '#f5f6fa',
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
      if (Array.isArray(data.customPeckKeys)) this.customPeckKeys = [...new Set<string>(
        data.customPeckKeys.filter((key: unknown) => typeof key === 'string' && key.length < 40)
      )].slice(0, 3);
    } catch { /* Older or unavailable storage uses the defaults. */ }
  }

  private savePreferences(): void {
    try {
      localStorage.setItem('mephisto.preferences.v2', JSON.stringify({
        appearance: this.appearance, pupilRoundness: this.pupilRoundness,
        canvasTheme: this.canvasTheme, layoutId: this.layoutId,
        orientation: this.orientation, keycapTheme: this.keycapTheme,
        keyboardColorMode: this.keyboardColorMode, keyboardVariant: this.keyboardVariant,
        micColorMode: this.micColorMode,
        presets: this.presets, activePresetId: this.activePresetId,
        peckMode: this.peckMode, showKeyBubbles: this.showKeyBubbles,
        bubbleTheme: this.bubbleTheme,
        autoPasswordPrivacy: this.autoPasswordPrivacy, customPeckKeys: this.customPeckKeys,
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

  private dispatchMouseMove(payload: MouseEventPayload): void {
    this.lastScreenMouseNx = payload.nx;
    this.scene3D.handleMouseMove(payload.nx, payload.ny);
  }

  private dispatchMouseClick(payload: MouseClickPayload): void {
    this.scene3D.handleMouseClick(payload.button, payload.pressed);
    if (payload.pressed && !this.privacyMode && this.scene3D.canMirrorInput()) this.audio.playEffect('mouse');
  }

  private dispatchMouseWheel(payload: MouseWheelPayload): void {
    this.scene3D.handleMouseWheel(payload.deltaY);
  }

  private bindLocalEvents(): void {
    window.addEventListener('keydown', (e) => {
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
      this.dispatchKey({ key: e.code, zone: 'left', pressed: false }, 'local');
    });

    window.addEventListener('mousemove', (e) => {
      if (this.nativeInputReady) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      this.dispatchMouseMove({ nx, ny });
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
        this.setPrivacyMode(true, true);
      }
    });
    window.addEventListener('focusout', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type === 'password') {
        this.setPrivacyMode(false, true);
      }
    });
  }

  private async initTauriBridge(): Promise<void> {
    try {
      const { listen } = await import('@tauri-apps/api/event');
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const { invoke } = await import('@tauri-apps/api/core');
      const win = getCurrentWindow();
      this.tauriWin = win;

      // Alt+drag fallback anywhere on stage
      this.stageCardEl.addEventListener('mousedown', (e) => {
        if (e.button === 0 && e.altKey) {
          void this.beginCustomWindowDrag('keyboard', e.clientX, e.clientY, true);
        }
      });

      await win.onMoved(() => {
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
            // The stage begins 400px inside the permanently sized transparent window.
            if (!hasLeftNeighbor && (nextWinX + POPOVER_W + 105 <= mon.left + 22 || screenX <= mon.left + 16)) {
              void this.enterMagneticEdgeDock('left', nextStageY, mon);
              return;
            }
            if (!hasRightNeighbor && (nextWinX + POPOVER_W + 255 >= mon.right - 22 || screenX >= mon.right - 16)) {
              void this.enterMagneticEdgeDock('right', nextStageY, mon);
              return;
            }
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

          const stageY = mon ? clampPetWindowY(nextStageY, mon.top, mon.bottom) : nextStageY;
          const windowY = mon ? clamp(stageY, mon.top, mon.bottom - DESKTOP_H) : stageY - this.settingsStageOffsetY;
          this.settingsStageOffsetY = stageY - windowY;
          this.stageCardEl.style.marginTop = `${this.settingsStageOffsetY}px`;
          this.scheduleDragWindowPosition(
            mon ? clamp(nextWinX, mon.left - POPOVER_W, mon.right - PET_W - POPOVER_W) : nextWinX,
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
            this.dragMode = 'none';
            this.pendingDragPos = null;
            localStorage.setItem('mephisto-stage-offset-y', String(this.settingsStageOffsetY));
            if (prevMode === 'pet') {
              this.scene3D.finishExternalCharacterDrag();
            }
            if (prevMode !== 'edge') window.setTimeout(() => void this.settleWindowPositionAfterDrag(), 40);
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
      await listen<boolean>('input-status', ev => { this.nativeInputReady = ev.payload; });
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
        this.scene3D.setPaused(!ev.payload);
      });

      this.nativeInputReady = await invoke<boolean>('desktop_ready');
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
        const requestedStageX = pos.x / scale + (alreadyFixed ? POPOVER_W : 0);
        const requestedStageY = pos.y / scale + savedOffsetY;
        const monitors = await availableMonitors();
        const matched = monitors.find((m) => {
          const x = (requestedStageX + PET_W / 2) * scale;
          const y = (requestedStageY + PET_H / 2) * scale;
          return x >= m.position.x && x <= m.position.x + m.size.width &&
            y >= m.position.y && y <= m.position.y + m.size.height;
        }) ?? (await currentMonitor()) ?? monitors[0];
        const area = matched?.workArea ?? (matched ? { position: matched.position, size: matched.size } : null);
        const monLeft = area ? area.position.x / scale : 0;
        const monTop = area ? area.position.y / scale : 0;
        const monRight = area ? (area.position.x + area.size.width) / scale : 1920;
        const monBottom = area ? (area.position.y + area.size.height) / scale : 1080;
        const stageX = clamp(requestedStageX, monLeft, monRight - PET_W);
        const stageY = clampPetWindowY(requestedStageY, monTop, monBottom);
        const windowY = clamp(stageY, monTop, monBottom - DESKTOP_H);
        this.settingsStageOffsetY = stageY - windowY;
        this.syncUIState();
        try {
          await invoke('set_window_bounds', {
            x: Math.round(stageX - POPOVER_W), y: Math.round(windowY),
            width: DESKTOP_W, height: DESKTOP_H,
          });
        } catch {
          await this.resizeTauriWindowSafely(win, DESKTOP_W, DESKTOP_H);
          await win.setPosition(new LogicalPosition(Math.round(stageX - POPOVER_W), Math.round(windowY)));
        }
        localStorage.setItem('mephisto-fixed-workspace', '1');
        localStorage.setItem('mephisto-stage-offset-y', String(this.settingsStageOffsetY));
      } finally {
        window.setTimeout(() => { this.programmaticWindowOp = false; }, 140);
      }
      window.setTimeout(() => void this.settleWindowPositionAfterDrag(), 200);

      await win.onCloseRequested(async e => {
        e.preventDefault();
        this.scene3D.setPaused(true);
        await win.hide();
      });

      await listen<McpCommandPayload>('mcp-command', (ev) => {
        const cmd = ev.payload;
        if (cmd.action === 'set_mood' && cmd.mood) {
          if (cmd.mood === 'privacy') {
            this.setPrivacyMode(true);
          } else {
            this.setPrivacyMode(false);
            const state = ({ normal: 'idle', angry: 'angry', sleep: 'sleep', dizzy: 'dizzy' } as const)[cmd.mood as 'normal' | 'angry' | 'sleep' | 'dizzy'];
            if (cmd.mood === 'normal') this.scene3D.resumeBehavior();
            else if (state) this.scene3D.setPreviewBehavior(state);
          }
        } else if (cmd.action === 'speak' && cmd.text) {
          this.scene3D.triggerCaw(cmd.text, cmd.durationMs ?? 3200);
          this.speak(cmd.text, cmd.durationMs ?? 3200);
        } else if (cmd.action === 'play_action') {
          this.scene3D.triggerCaw();
        }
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

  private speak(_text: string, _durationMs = 2400): void {
    this.speechBubble.classList.remove('visible');
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
  }
}

new MephistoApp();
