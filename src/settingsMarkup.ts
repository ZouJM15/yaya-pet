import { colorLabels } from './appearance';
import { APP_VERSION } from './releases';
import { wardrobeMarkup } from './wardrobe';

function voiceRow(channel: 'song' | 'caw', label: string) {
  return `<div class="voice-volume">
    <label class="toggle-label" for="${channel}-volume">${label}</label>
    <input id="${channel}-volume" class="kuro-slider" type="range" min="0" max="100" value="100" aria-label="${label}音量" />
    <button id="${channel}-volume-reset" type="button" class="kuro-val-pill kuro-reset-value"
      aria-label="恢复${label}音量到 100%" title="恢复 100%">100%</button>
    <button class="kuro-toggle-row active" data-custom-audio-btn="${channel}" type="button" role="switch" aria-label="${label}" aria-checked="true">
      <span class="toggle-track"><span class="toggle-thumb"></span></span>
    </button>
  </div>`;
}

export function settingsMarkup(): string {
  return `        <aside class="settings-popover kuro-menu collapsed" id="settings-popover">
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

          <nav class="kuro-tabs" role="tablist">
            <button class="kuro-tab active" data-tab="appearance" type="button" role="tab">
              <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 3l1.9 4.6L19 9.5l-4.2 3.1L16 17.8 12 15l-4 2.8 1.2-5.2L5 9.5l5.1-1.9L12 3z"></path>
              </svg>
              <span>外观</span>
            </button>
            <button class="kuro-tab" data-tab="wardrobe" type="button" role="tab">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M9 6a3 3 0 1 1 3 3v2L2 18v1h20v-1l-10-7"/></svg>
              <span>衣柜</span>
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
            <button type="button" data-web-tab="wardrobe" aria-selected="false">衣柜</button>
            <button type="button" data-web-tab="audio" aria-selected="false">声音</button>
            <button type="button" data-web-tab="peck" aria-selected="false">啄键</button>
            <button type="button" data-web-tab="privacy" aria-selected="false">隐私</button>
          </nav>

          <div class="popover-body kuro-body">
            ${wardrobeMarkup()}
            <!-- ==================== TAB 1: 外观 ==================== -->
            <div class="deck-pane kuro-pane" data-pane="appearance">
              <section class="kuro-card" data-web-group="look" data-web-card="look">
                <div class="kuro-card-head">
                  <span class="kuro-card-title-group">
                    <span class="kuro-card-title">桌宠外观</span>
                    <span class="kuro-badge" id="preset-count">3</span>
                  </span>
                </div>
                <div class="kuro-preset-grid" id="preset-list"></div>
              </section>

              <section class="kuro-card collapsible-section" data-collapse-card="dress" data-web-group="look" data-web-card="dress">
                <button class="kuro-card-head kuro-collapse-head" data-collapse-toggle="dress" type="button" aria-expanded="true">
                  <span class="kuro-card-title-group">
                    <span class="kuro-card-title">五官与羽色</span>
                  </span>
                  <svg class="kuro-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"></path></svg>
                </button>
                <div class="kuro-collapse-body">
                  <div class="palette-grid">
                    ${Object.entries(colorLabels).map(([key, label]) => {
                      const link = key === 'tuftColor' ? 'tuftLinked' : key === 'tailColor' ? 'tailLinked' : '';
                      return `<div class="palette-field">
                        <input type="color" aria-label="${label}颜色" data-color-key="${key}" />
                        <div>${label}${link ? `<button type="button" data-link-key="${link}" aria-label="${label}跟随主体颜色" aria-pressed="true">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                            <path d="M10 7l2-2a5 5 0 0 1 7 7l-2 2M14 17l-2 2a5 5 0 0 1-7-7l2-2"/>
                            <path class="chain" d="M9 15l6-6"/><path class="split" d="M3 3l18 18"/>
                          </svg>
                        </button>` : ''}</div>
                      </div>`;
                    }).join('')}
                  </div>
                  <div class="palette-footer">
                    <span id="tuft-hint"></span>
                    <button type="button" id="reset-palette">↺ 恢复本款配色</button>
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
                  <div class="kuro-seg seg-5">
                    <button class="kuro-seg-btn" data-layout="65" type="button">65%</button>
                    <button class="kuro-seg-btn" data-layout="87" type="button">87 键</button>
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
                      <button class="kuro-seg-btn active" data-theme="ruby" type="button">绯红宝石</button>
                      <button class="kuro-seg-btn" data-kb-mode="follow" type="button">跟随桌宠</button>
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
                  ${voiceRow('song', '唱歌')}
                  ${voiceRow('caw', '双击')}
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
                  <button class="kuro-sub-btn" id="btn-open-logs" type="button">打开诊断日志</button>
                </div>
                <span class="pane-tip">左键长按鸦鸦或键鼠拖向屏幕边缘松手即可趴边；双击或往回拽即可归位。</span>
              </section>

            </div>
          </div>

          <footer class="kuro-footer">
            <span class="stage-status-line" id="stage-status-line">当前 v${APP_VERSION}</span>
            <button class="kuro-update-btn" id="btn-check-update" type="button" aria-live="polite" disabled>正在检查…</button>
            <button class="kuro-quit-btn" id="btn-quit-app" type="button">退出</button>
          </footer>
        </aside>`;
}
