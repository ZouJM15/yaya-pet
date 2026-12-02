import './style.css';
import { MephistoAudio, type AudioChannel, type FixedAudioGroup } from './audio';
import type { FixedSoundEffect } from './soundEffects';
import { formatKeyBubbleLabel, normalizeKeyCode3D } from './scene3d/keyboardData';
import { MephistoScene3D } from './scene3d/MephistoScene3D';
import type {
  BeakStyle,
  BehaviorState3D,
  CanvasTheme,
  CharacterAppearance,
  CharacterPresetId,
  ControlTabId,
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

const LAYOUT_LABELS: Record<KeyboardLayoutId, string> = {
  '65': '65%',
  '98': '98键',
  '108': '108键',
  macbook: 'MacBook',
};

const PRESET_APPEARANCES: Record<Exclude<CharacterPresetId, 'custom'>, CharacterAppearance> = {
  chick: {
    preset: 'chick',
    featherColor: '#f7d560',
    wingColor: '#f7d560',
    beakColor: '#e58b2c',
    beakStyle: 'sharp',
    scleraColor: '#f5f6fa',
    pupilColor: '#1a1b22',
    tuftStyle: 'split',
    tuftColor: '#f7d560',
    tailStyle: 'split2',
    tailColor: '#f7d560',
  },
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
      id: 'chick',
      name: '小鸡',
      builtIn: true,
      appearance: { ...PRESET_APPEARANCES.chick },
      keyboardColorMode: 'custom',
      keyboardVariant: 'light',
      keycapTheme: 'retro',
      micColorMode: 'animal',
    },
    {
      id: 'mephisto-dark',
      name: '梅菲斯特·黑灰',
      builtIn: true,
      appearance: { ...PRESET_APPEARANCES['mephisto-dark'] },
      keyboardColorMode: 'follow',
      keyboardVariant: 'light',
      keycapTheme: 'ruby',
      micColorMode: 'animal',
    },
    {
      id: 'mephisto-white',
      name: '梅菲斯特·白梅',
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

class MephistoApp {
  private readonly isTauri = '__TAURI_INTERNALS__' in window;

  private appearance: CharacterAppearance = { ...PRESET_APPEARANCES.chick };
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
  private keyboardColorMode: KeyboardColorMode = 'custom';
  private keyboardVariant: KeyboardColorVariant = 'light';
  private micColorMode: MicColorMode = 'animal';
  private presets: PetPresetItem[] = createDefaultPresets();
  private activePresetId = 'chick';
  private draggingPresetId: string | null = null;
  private peckMode: PeckMode = 'nearby';
  private customPeckKeys: string[] = ['Space', 'Enter', 'Backspace'];
  private isRecordingPeckKey = false;
  private activeTab: ControlTabId = 'pet';
  private privacyMode = false;
  private showKeyBubbles = true;
  private autoDemo = false;
  private autoRotate = false;
  private tauriCompact = false;

  private scene3D!: MephistoScene3D;
  private audio!: MephistoAudio;

  private speechBubble!: HTMLDivElement;
  private keyBubbleLayer!: HTMLDivElement;
  private statusSummaryEl!: HTMLElement;
  private keyCountEl!: HTMLElement;
  private apmValEl!: HTMLElement;
  private bubbleTimer: number | null = null;

  constructor() {
    this.tauriCompact = this.isTauri;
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
      document.body.classList.add('tauri-mode');
      void this.initTauriBridge();
    }
  }

  private mountUI(): void {
    const app = document.getElementById('app')!;
    app.innerHTML = `
      <div class="studio-shell" id="studio-shell">
        <!-- Top Studio Bar -->
        <header class="top-bar" id="top-bar">
          <div class="brand-caption">
            <span class="brand-dot"></span>
            <span class="brand-title">Mephisto</span>
            <span class="brand-sub">实时羽翼 · 键鼠互动 · 自定义外观</span>
          </div>
          <div class="top-actions">
            <div class="seg-group" role="group" aria-label="画布明暗">
              <button class="seg-btn" data-canvas="dark">深色</button>
              <button class="seg-btn active" data-canvas="light">浅色</button>
            </div>
            ${
              this.isTauri
                ? `<button class="compact-toggle-btn" id="btn-collapse-tauri" title="收起为透明桌宠">收起</button>`
                : ''
            }
          </div>
        </header>

        <!-- Main Interactive 3D Stage -->
        <main class="stage-card" id="stage-card">
          <div class="stage-overlay-top">
            <div></div>
            <div class="stage-quick-pills">
              <button class="stage-pill" id="btn-open-lookbook">定妆照</button>
              <button class="stage-pill" id="btn-auto-demo">
                <span class="pill-dot"></span>演示
              </button>
              <button class="stage-pill" id="btn-auto-rotate">自动旋转</button>
              <button class="stage-pill" id="btn-reset-cam" title="复位默认视角">复位</button>
            </div>
          </div>

          <div class="speech-bubble" id="speech-bubble">嘎！</div>
          <div class="key-bubble-layer" id="key-bubble-layer"></div>

          <div class="stage-3d-host" id="stage-3d"></div>

          <div class="stage-overlay-bottom">
            <div class="stage-nav-hint">长按右键旋转 · 滚轮缩放</div>
            <div class="stage-status-line" id="stage-status-line"></div>
          </div>

          <button class="tauri-expand-fab" id="btn-expand-tauri" title="展开控制台">
            ⚙ 设置
          </button>
        </main>

        <!-- Bottom Tabbed Configurator Deck -->
        <section class="control-deck" id="control-deck">
          <nav class="deck-tabs" role="tablist">
            <button class="deck-tab active" data-tab="pet">🐣 宠物设定</button>
            <button class="deck-tab" data-tab="keyboard">⌨ 键盘布局</button>
            <button class="deck-tab" data-tab="peck">🐦 鸟喙啄键</button>
            <button class="deck-tab" data-tab="audio">🔊 音效开关</button>
            <button class="deck-tab" data-tab="privacy">🙈 隐私设置</button>
            <button class="deck-tab" data-tab="interact">✦ 互动</button>
          </nav>

          <!-- Tab 1: Pet Settings (Appearance + Keyboard Color + Custom Voice) -->
          <div class="deck-pane" data-pane="pet">
            <div class="setting-card">
              <div class="setting-row">
                <span class="row-label">宠物设定</span>
                <div class="setting-controls">
                  <div class="chip-group" id="preset-list"></div>
                  <input class="custom-name-input" id="custom-preset-name" type="text" maxlength="12" value="小鸡" placeholder="预设名称" aria-label="预设名称" />
                  <button class="chip-btn" id="btn-save-custom">💾 保存</button>
                  <button class="chip-btn accent" id="btn-new-preset">+ 新建</button>
                </div>
              </div>
              <div class="setting-row">
                <span class="row-label">身体配色</span>
                <div class="setting-controls">
                  <label class="color-chip">羽毛 <input type="color" id="color-feather" value="#f7d560" aria-label="羽毛颜色" /></label>
                  <label class="color-chip">翅膀 <input type="color" id="color-wing" value="#f7d560" aria-label="翅膀颜色" /></label>
                  <label class="color-chip">嘴巴 <input type="color" id="color-beak" value="#e58b2c" aria-label="嘴巴颜色" /></label>
                </div>
              </div>
              <div class="setting-row">
                <span class="row-label">鸟喙形状</span>
                <div class="setting-controls">
                  <button class="chip-btn" data-beak="rounded">圆润</button>
                  <button class="chip-btn active" data-beak="sharp">尖锐</button>
                  <button class="chip-btn" data-beak="chubby">短萌</button>
                </div>
              </div>
              <div class="setting-row">
                <span class="row-label">眼睛</span>
                <div class="setting-controls">
                  <div class="chip-group hidden" id="mephisto-eye-presets">
                    <button class="chip-btn" data-mephisto-eye="dark-ruby">红眼黑瞳</button>
                    <button class="chip-btn" data-mephisto-eye="dark-crimson">白眼深红瞳</button>
                    <button class="chip-btn" data-mephisto-eye="white-ruby">白眼红瞳</button>
                    <button class="chip-btn" data-mephisto-eye="white-crimson">白眼深红瞳</button>
                  </div>
                  <label class="color-chip">眼仁 <input type="color" id="color-sclera" value="#f5f6fa" aria-label="眼仁颜色" /></label>
                  <label class="color-chip">瞳孔 <input type="color" id="color-pupil" value="#1a1b22" aria-label="瞳孔颜色" /></label>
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
                  <button class="chip-btn active" data-tuft="split">两半</button>
                  <button class="chip-btn" data-tuft="trio">三撮</button>
                  <button class="chip-btn" data-tuft="single">单羽</button>
                  <button class="chip-btn" data-tuft="none">无</button>
                  <label class="color-chip">颜色 <input type="color" id="color-tuft" value="#f7d560" aria-label="头顶颜色" /></label>
                </div>
              </div>
              <div class="setting-row">
                <span class="row-label">尾巴羽</span>
                <div class="setting-controls">
                  <button class="chip-btn active" data-tail="split2">两半</button>
                  <button class="chip-btn" data-tail="fan3">三羽</button>
                  <button class="chip-btn" data-tail="plume">短尾</button>
                  <button class="chip-btn" data-tail="none">无</button>
                  <label class="color-chip">颜色 <input type="color" id="color-tail" value="#f7d560" aria-label="尾巴颜色" /></label>
                </div>
              </div>
            </div>

            <div class="setting-card">
              <div class="setting-row">
                <span class="row-label">专属声音</span>
                <div class="setting-controls audio-settings">
                  <div class="audio-grid">
                    <div class="audio-item">
                      <span>♪ 歌声 (≤5s)</span>
                      <label class="audio-upload-btn">上传音频<input type="file" class="hidden-file-input" accept="audio/*" data-audio-file="song" aria-label="上传歌声" /></label>
                      <small data-audio-info="song"></small>
                      <button type="button" data-audio-clear="song">清除</button>
                      <button type="button" class="chip-btn mini accent" id="btn-song-sing">唱歌</button>
                    </div>
                    <div class="audio-item">
                      <span>🐦 双击叫声</span>
                      <label class="audio-upload-btn">上传音频<input type="file" class="hidden-file-input" accept="audio/*" data-audio-file="caw" aria-label="上传叫声" /></label>
                      <small data-audio-info="caw"></small>
                      <button type="button" data-audio-clear="caw">清除</button>
                      <button type="button" class="chip-btn mini accent" id="btn-caw-chirp">鸣叫</button>
                    </div>
                  </div>
                  <span class="pane-tip" id="audio-message" role="status"></span>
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
                  <button class="chip-btn" data-layout="65">65%</button>
                  <button class="chip-btn active" data-layout="98">98键</button>
                  <button class="chip-btn" data-layout="108">108键</button>
                  <button class="chip-btn" data-layout="macbook">MacBook</button>
                </div>
              </div>
              <div class="setting-row">
                <span class="row-label">摆放朝向</span>
                <div class="setting-controls">
                  <div class="seg-group compact">
                    <button class="seg-btn active" data-orient="mephisto">面向桌宠</button>
                    <button class="seg-btn" data-orient="viewer">面向自己</button>
                  </div>
                </div>
              </div>
              <div class="setting-row">
                <span class="row-label">键鼠话筒配色</span>
                <div class="setting-controls">
                  <button class="chip-btn active" data-theme="retro"><span class="swatch swatch-retro"></span>奶白复古橙</button>
                  <button class="chip-btn" data-kb-mode="follow">随动物</button>
                  <div class="seg-group compact hidden" id="kb-follow-variants">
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
                  <button class="chip-btn" data-peck="off">关闭</button>
                  <button class="chip-btn active" data-peck="nearby">就近随机</button>
                  <button class="chip-btn" data-peck="custom">自定义(≤3)</button>
                  <button class="chip-btn accent" id="act-test-peck">试啄</button>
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
                  <button class="chip-btn" id="btn-record-peck">+ 按键盘录入</button>
                  <button class="chip-btn accent hidden" id="btn-confirm-peck">确定</button>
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
                  <button class="chip-btn active" id="btn-audio-master">🔊 全部声音：开启</button>
                  <span class="pane-tip">歌声与双击嘎叫请在「🐣 宠物设定」上传</span>
                </div>
              </div>
              <div class="setting-row">
                <span class="row-label">音效分项</span>
                <div class="setting-controls">
                  <button class="chip-btn active" data-fixed-audio-btn="keyboard">⌨ 按键音：开</button>
                  <button class="chip-btn active" data-fixed-audio-btn="mouse">🖱 鼠标音：开</button>
                  <button class="chip-btn active" data-fixed-audio-btn="pet">💕 摸头音：开</button>
                  <button class="chip-btn active" data-fixed-audio-btn="state">💫 状态特效：开</button>
                  <button class="chip-btn active" data-custom-audio-btn="song">♪ 歌声：开</button>
                  <button class="chip-btn active" data-custom-audio-btn="caw">🐦 双击叫声：开</button>
                </div>
              </div>
            </div>
          </div>

          <!-- Tab 5: Privacy -->
          <div class="deck-pane hidden" data-pane="privacy">
            <div class="setting-card">
              <div class="setting-row">
                <span class="row-label">隐私保护</span>
                <div class="setting-controls">
                  <button class="chip-btn active" id="btn-privacy-toggle">🙈 输入密码时捂眼：开启</button>
                  <button class="chip-btn active" id="btn-privacy-bubbles">💬 悬浮按键气泡：开启</button>
                  ${
                    this.isTauri
                      ? `<button class="chip-btn accent" id="btn-privacy-compact">🪟 透明悬浮桌宠</button>`
                      : ''
                  }
                </div>
              </div>
              <div class="setting-row">
                <span class="row-label">说明</span>
                <span class="pane-tip">仅在检测到密码输入时自动捂眼，平时保持正常互动。</span>
              </div>
            </div>
          </div>

          <!-- Tab 6: Interact -->
          <div class="deck-pane hidden" data-pane="interact">
            <div class="setting-card">
              <div class="setting-row">
                <span class="row-label">快捷动作</span>
                <div class="setting-controls">
                  <button class="chip-btn" id="act-pet">摸头</button>
                  <button class="chip-btn" id="act-caw">嘎叫</button>
                  <button class="chip-btn" id="act-sing">点歌</button>
                  <button class="chip-btn" id="act-auto">自动</button>
                  <button class="chip-btn" id="act-space">空格</button>
                  <button class="chip-btn" id="act-mouse">滑鼠</button>
                  <div class="stats-inline">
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
    });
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

  private syncAudioUI(): void {
    const singing = this.scene3D?.isSinging() ?? false;
    const masterOn = this.audio.isMasterEnabled();
    const masterBtn = document.getElementById('btn-audio-master');
    if (masterBtn) {
      masterBtn.classList.toggle('active', masterOn);
      masterBtn.textContent = masterOn ? '🔊 全部声音：开启' : '🔇 全部声音：关闭';
    }
    const fixedLabels: Record<FixedAudioGroup, string> = {
      keyboard: '⌨ 按键音',
      mouse: '🖱 鼠标音',
      pet: '💕 摸头音',
      state: '💫 状态特效',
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
    const customLabels: Record<AudioChannel, string> = { song: '♪ 歌声', caw: '🐦 双击叫声' };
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
    document.getElementById('act-auto')!.addEventListener('click', () => this.scene3D.resumeBehavior());
    document.getElementById('act-sing')!.addEventListener('click', () => this.scene3D.requestSong());
    document.getElementById('btn-open-lookbook')!.addEventListener('click', () => {
      this.openLookbookModal('all');
    });

    // Rename active preset & save/create presets
    document.getElementById('custom-preset-name')?.addEventListener('input', (e) => {
      const val = (e.target as HTMLInputElement).value.trim() || '自定义';
      const active = this.presets.find(p => p.id === this.activePresetId);
      if (active) {
        active.name = val;
        this.renderPresetList();
        this.updateStatusSummary();
        this.savePreferences();
      }
    });

    document.getElementById('btn-save-custom')?.addEventListener('click', () => {
      const nameInput = document.getElementById('custom-preset-name') as HTMLInputElement | null;
      const name = nameInput?.value.trim() || '自定义';
      const active = this.presets.find(p => p.id === this.activePresetId);
      if (active && !active.builtIn) {
        active.name = name;
        active.appearance = { ...this.appearance };
        active.keyboardColorMode = this.keyboardColorMode;
        active.keyboardVariant = this.keyboardVariant;
        active.keycapTheme = this.keycapTheme;
        active.micColorMode = this.micColorMode;
      } else {
        this.createNewPreset(name);
      }
      this.syncUIState();
    });

    document.getElementById('btn-new-preset')?.addEventListener('click', () => {
      const nameInput = document.getElementById('custom-preset-name') as HTMLInputElement | null;
      const baseName = nameInput?.value.trim();
      const defaultName = `自定义${this.presets.filter(p => !p.builtIn).length + 1}`;
      const name = baseName && !this.presets.some(p => p.name === baseName) ? baseName : defaultName;
      this.createNewPreset(name);
      this.syncUIState();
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

    const bindColorInput = (
      id: string,
      key: 'featherColor' | 'wingColor' | 'beakColor' | 'scleraColor' | 'pupilColor' | 'tuftColor' | 'tailColor'
    ) => {
      document.getElementById(id)?.addEventListener('input', (e) => {
        const val = (e.target as HTMLInputElement).value;
        this.appearance = { ...this.appearance, preset: 'custom', [key]: val };
        if (key === 'featherColor') {
          this.appearance.wingColor = val;
          this.appearance.tuftColor = val;
          this.appearance.tailColor = val;
        }
        const active = this.presets.find(p => p.id === this.activePresetId);
        if (active?.builtIn) this.activePresetId = '';
        this.applyAppearance();
        this.syncUIState();
      });
    };
    bindColorInput('color-feather', 'featherColor');
    bindColorInput('color-wing', 'wingColor');
    bindColorInput('color-beak', 'beakColor');
    bindColorInput('color-sclera', 'scleraColor');
    bindColorInput('color-pupil', 'pupilColor');
    bindColorInput('color-tuft', 'tuftColor');
    bindColorInput('color-tail', 'tailColor');

    document.querySelectorAll<HTMLButtonElement>('[data-beak]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.appearance = { ...this.appearance, beakStyle: btn.dataset.beak as BeakStyle };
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
        this.syncUIState();
      });
    });

    // Unified keyboard + mouse + mic color mode (retro/ruby vs follow animal)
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

    // Record up to 3 custom peck keys in one session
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
    document.getElementById('btn-privacy-bubbles')!.addEventListener('click', toggleKeyBubbles);

    document.getElementById('btn-auto-rotate')!.addEventListener('click', () => {
      this.autoRotate = !this.autoRotate;
      this.scene3D.setAutoRotate(this.autoRotate);
      this.syncUIState();
    });

    document.getElementById('btn-reset-cam')!.addEventListener('click', () => {
      this.scene3D.resetCamera();
    });

    // Sing & chirp buttons inside exclusive audio rows + interact tab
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

    // Auto-cover eyes ONLY when password input is detected (not permanently covered)
    document.getElementById('btn-privacy-toggle')!.addEventListener('click', () => {
      this.autoPasswordPrivacy = !this.autoPasswordPrivacy;
      if (!this.autoPasswordPrivacy && this.passwordPrivacy) {
        this.setPrivacyMode(false, true);
      } else {
        this.syncUIState();
      }
    });

    // Tauri compact desktop toggle
    const toggleTauriCompact = async () => {
      this.tauriCompact = !this.tauriCompact;
      if (this.isTauri) {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const { LogicalSize } = await import('@tauri-apps/api/dpi');
        await getCurrentWindow().setIgnoreCursorEvents(false);
        this.nativeIgnoreCursor = false;
        await getCurrentWindow().setSize(this.tauriCompact ? new LogicalSize(440, 420) : new LogicalSize(960, 780));
      }
      this.syncUIState();
    };
    document.getElementById('btn-collapse-tauri')?.addEventListener('click', toggleTauriCompact);
    document.getElementById('btn-expand-tauri')?.addEventListener('click', toggleTauriCompact);
    document.getElementById('btn-privacy-compact')?.addEventListener('click', toggleTauriCompact);
  }

  private isMephisto(): boolean {
    return this.appearance.preset === 'mephisto-dark' || this.appearance.preset === 'mephisto-white';
  }

  private createNewPreset(name: string): void {
    const id = `custom-${Date.now()}`;
    const item: PetPresetItem = {
      id,
      name,
      builtIn: false,
      appearance: { ...this.appearance, preset: 'custom' },
      keyboardColorMode: this.keyboardColorMode,
      keyboardVariant: this.keyboardVariant,
      keycapTheme: this.keycapTheme,
      micColorMode: this.micColorMode,
    };
    this.presets = [...this.presets, item];
    this.activePresetId = id;
    this.appearance = { ...item.appearance };
    this.audio.setProfile(id);
    this.applyAppearance();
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

      if (!item.builtIn) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'preset-del';
        del.textContent = '×';
        del.title = '删除预设';
        del.addEventListener('pointerdown', (e) => e.stopPropagation());
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          this.presets = this.presets.filter(p => p.id !== item.id);
          if (this.activePresetId === item.id) {
            this.applyPresetItem(this.presets[0]);
          } else {
            this.syncUIState();
          }
        });
        pill.appendChild(del);
      }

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
    const shell = document.getElementById('studio-shell')!;
    shell.classList.toggle('canvas-light', this.canvasTheme === 'light');
    shell.classList.toggle('canvas-dark', this.canvasTheme === 'dark');
    document.body.classList.toggle('tauri-compact', this.isTauri && this.tauriCompact);
    document.documentElement.classList.toggle('tauri-compact', this.isTauri && this.tauriCompact);

    this.scene3D.setTransparentMode(this.isTauri && this.tauriCompact);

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

    this.renderPresetList();
    const activePreset = this.presets.find(p => p.id === this.activePresetId);
    const customNameInput = document.getElementById('custom-preset-name') as HTMLInputElement | null;
    if (customNameInput && document.activeElement !== customNameInput) {
      customNameInput.value = activePreset?.name ?? '';
    }
    document.querySelectorAll<HTMLButtonElement>('[data-beak]').forEach((b) => {
      b.classList.toggle('active', b.dataset.beak === this.appearance.beakStyle);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-tuft]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tuft === this.appearance.tuftStyle);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-tail]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tail === this.appearance.tailStyle);
    });
    (document.getElementById('color-feather') as HTMLInputElement).value = this.appearance.featherColor;
    (document.getElementById('color-wing') as HTMLInputElement).value = this.appearance.wingColor;
    (document.getElementById('color-beak') as HTMLInputElement).value = this.appearance.beakColor;
    (document.getElementById('color-sclera') as HTMLInputElement).value = this.appearance.scleraColor;
    (document.getElementById('color-pupil') as HTMLInputElement).value = this.appearance.pupilColor;
    (document.getElementById('color-tuft') as HTMLInputElement).value = this.appearance.tuftColor;
    (document.getElementById('color-tail') as HTMLInputElement).value = this.appearance.tailColor;

    // Mephisto eye quick presets: dark-mephisto shows (红眼黑瞳, 白眼深红瞳); white-mephisto shows (白眼红瞳, 白眼深红瞳)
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
    document.getElementById('btn-auto-rotate')!.classList.toggle('active', this.autoRotate);

    const privBtn = document.getElementById('btn-privacy-toggle')!;
    privBtn.classList.toggle('active', this.autoPasswordPrivacy);
    privBtn.textContent = `🙈 输入密码时捂眼：${this.autoPasswordPrivacy ? '开启' : '关闭'}`;

    const privBubBtn = document.getElementById('btn-privacy-bubbles')!;
    privBubBtn.classList.toggle('active', this.showKeyBubbles);
    privBubBtn.textContent = `💬 悬浮按键气泡：${this.showKeyBubbles ? '开启' : '关闭'}`;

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
        this.presets = (data.presets as PetPresetItem[]).map((p) => {
          if (p.id === 'mephisto-dark' || p.id === 'mephisto-white') {
            return {
              ...p,
              appearance: {
                ...p.appearance,
                scleraColor: '#f5f6fa',
                pupilColor: '#7f1328',
              },
            };
          }
          return p;
        });
      }
      if (typeof data.activePresetId === 'string') {
        this.activePresetId = data.activePresetId;
      }
      if (data.appearance && typeof data.appearance === 'object') {
        const a = data.appearance;
        if (['chick', 'mephisto-dark', 'mephisto-white', 'custom'].includes(a.preset)) this.appearance.preset = a.preset;
        if (typeof a.featherColor === 'string') this.appearance.featherColor = a.featherColor;
        if (typeof a.wingColor === 'string') this.appearance.wingColor = a.wingColor;
        if (typeof a.beakColor === 'string') this.appearance.beakColor = a.beakColor;
        if (['rounded', 'sharp', 'chubby'].includes(a.beakStyle)) this.appearance.beakStyle = a.beakStyle;
        if (typeof a.scleraColor === 'string') this.appearance.scleraColor = a.scleraColor;
        if (typeof a.pupilColor === 'string') this.appearance.pupilColor = a.pupilColor;
        if (['trio', 'split', 'single', 'none'].includes(a.tuftStyle)) this.appearance.tuftStyle = a.tuftStyle;
        if (typeof a.tuftColor === 'string') this.appearance.tuftColor = a.tuftColor;
        if (['fan3', 'split2', 'plume', 'none'].includes(a.tailStyle)) this.appearance.tailStyle = a.tailStyle;
        if (typeof a.tailColor === 'string') this.appearance.tailColor = a.tailColor;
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

  private dispatchKey(payload: KeyEventPayload): void {
    this.scene3D.handleKey(payload.key, payload.pressed);
    if (payload.pressed && !this.privacyMode && this.scene3D.canMirrorInput()) this.audio.playEffect('keyboard');
  }

  private dispatchMouseMove(payload: MouseEventPayload): void {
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
      // Capture custom beak-peck key binding when recording mode is active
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

      if (!this.nativeInputReady) this.dispatchKey({ key: e.code, zone: 'left', pressed: true });
    });

    window.addEventListener('keyup', (e) => {
      if (!this.nativeInputReady) this.dispatchKey({ key: e.code, zone: 'left', pressed: false });
    });

    window.addEventListener('mousemove', (e) => {
      if (this.nativeInputReady) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      this.dispatchMouseMove({ nx, ny });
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
        if ((e.target as Element)?.closest('#stage-3d')) return; // let OrbitControls zoom inside canvas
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

      const topBar = document.getElementById('top-bar')!;
      topBar.addEventListener('mousedown', (e) => {
        if (e.button === 0 && !(e.target as Element)?.closest('button')) {
          void getCurrentWindow().startDragging();
        }
      });

      // In compact transparent desktop mode, right-drag or Alt+drag moves the floating pet window.
      const stageCard = document.getElementById('stage-card')!;
      stageCard.addEventListener('mousedown', (e) => {
        if (this.tauriCompact && (e.button === 2 || (e.button === 0 && e.altKey))) {
          void getCurrentWindow().startDragging();
        }
      });

      await listen<KeyEventPayload>('global-key', (ev) => this.dispatchKey(ev.payload));
      await listen<MouseEventPayload & { clientX: number; clientY: number }>('global-mouse', (ev) => {
        this.dispatchMouseMove(ev.payload);
        const { clientX, clientY } = ev.payload;
        const element = document.elementFromPoint(clientX, clientY);
        const ui = element?.closest('button,input,label,#lookbook-overlay');
        const hit = this.scene3D.hitsDesktopContent(clientX, clientY);
        const ignore = this.tauriCompact && !ui && !hit;
        if (ignore !== this.nativeIgnoreCursor) {
          this.nativeIgnoreCursor = ignore;
          void win.setIgnoreCursorEvents(ignore).catch(() => { this.nativeIgnoreCursor = !ignore; });
        }
      });
      await listen<MouseClickPayload>('global-mouse-click', (ev) =>
        this.dispatchMouseClick(ev.payload)
      );
      await listen<MouseWheelPayload>('global-mouse-wheel', (ev) =>
        this.dispatchMouseWheel(ev.payload)
      );

      await listen<boolean>('privacy-mode', (ev) => {
        this.setPrivacyMode(Boolean(ev.payload), true);
      });
      await listen<boolean>('input-status', ev => { this.nativeInputReady = ev.payload; });
      await listen<string>('desktop-action', async ev => {
        if (ev.payload === 'settings') {
          this.tauriCompact = false;
          await win.setIgnoreCursorEvents(false);
          await win.setSize(new (await import('@tauri-apps/api/dpi')).LogicalSize(960, 780));
          this.syncUIState();
        } else if (ev.payload === 'privacy') {
          this.autoPasswordPrivacy = !this.autoPasswordPrivacy;
          if (!this.autoPasswordPrivacy && this.passwordPrivacy) this.setPrivacyMode(false, true);
          else this.syncUIState();
        }
        else if (ev.payload === 'auto') this.scene3D.resumeBehavior();
      });
      await listen<boolean>('desktop-visibility', ev => {
        if (ev.payload) this.nativeIgnoreCursor = false;
        this.scene3D.setPaused(!ev.payload);
      });
      this.nativeInputReady = await invoke<boolean>('desktop_ready');
      if (this.tauriCompact) {
        await win.setSize(new (await import('@tauri-apps/api/dpi')).LogicalSize(440, 420));
      }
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
      console.warn('Tauri bridge unavailable, running in web studio mode:', err);
    }
  }

  private spawnKeyBubble(label: string, x: number, y: number): void {
    if (this.privacyMode) return;
    const el = document.createElement('div');
    el.className = 'key-pop-bubble';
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
