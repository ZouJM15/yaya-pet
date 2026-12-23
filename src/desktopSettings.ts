import { emitTo, listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { settingsMarkup } from './settingsMarkup';
import { APP_VERSION } from './releases';
import { getDesktopSettings, updateDesktopSettings, type DesktopSettings } from './desktopPreferenceStore';

export interface SettingsAction {
  path?: number[];
  type: 'click' | 'input' | 'change' | 'key' | 'close' | 'reorder';
  value?: string;
  code?: string;
  file?: { name: string; mime: string; data: string };
}

type SerializedNode =
  | { kind: 'text'; text: string }
  | { kind: 'element'; tag: string; attrs: Record<string, string>; children: SerializedNode[]; value?: string };

interface ElementState {
  path: number[];
  attrs: Record<string, string>;
  text: { index: number; value: string }[];
  value?: string;
  disabled?: boolean;
}

export interface SettingsViewPatch {
  revision: number;
  recording: boolean;
  elements: ElementState[];
  dynamic: { path: number[]; children: SerializedNode[] }[];
}

interface DesktopUpdateStatus {
  state: 'unknown' | 'checking' | 'current' | 'available' | 'error' | 'unsupported';
  currentVersion: string;
  latestVersion: string | null;
  checking: boolean;
}

const DYNAMIC_HOSTS = new Set(['preset-list', 'state-3d-group', 'peck-custom-list', 'winter-letters', 'wardrobe-note', 'tuft-hint']);

function attributes(element: Element, isRoot = false): Record<string, string> {
  const result: Record<string, string> = {};
  for (const attr of element.attributes) {
    result[attr.name] = isRoot && attr.name === 'class'
      ? attr.value.replace(/\bcollapsed\b/g, '').replace(/\s+/g, ' ').trim()
      : attr.value;
  }
  return result;
}

function serializeNode(node: Node): SerializedNode {
  if (!(node instanceof Element)) return { kind: 'text', text: node.textContent ?? '' };
  const value = node instanceof HTMLInputElement && node.type !== 'file' ? node.value : undefined;
  return {
    kind: 'element', tag: node.tagName.toLowerCase(), attrs: attributes(node),
    children: Array.from(node.childNodes, serializeNode), value,
  };
}

export function captureSettingsView(root: Element, cache: Map<string, string>, revision: number, recording: boolean): SettingsViewPatch {
  const elements: ElementState[] = [];
  const dynamic: SettingsViewPatch['dynamic'] = [];
  const visit = (element: Element, path: number[]) => {
    // The settings window owns this live status; main-window view patches must not reset it.
    if (element.id === 'btn-check-update') return;
    const state: ElementState = {
      path, attrs: attributes(element, path.length === 0),
      text: Array.from(element.childNodes).flatMap((node, index) =>
        node.nodeType === Node.TEXT_NODE ? [{ index, value: node.nodeValue ?? '' }] : []),
    };
    if (element instanceof HTMLInputElement && element.type !== 'file') state.value = element.value;
    if (element instanceof HTMLButtonElement || element instanceof HTMLInputElement) state.disabled = element.disabled;
    const key = path.join('.');
    const encoded = JSON.stringify(state);
    if (cache.get(key) !== encoded) {
      cache.set(key, encoded);
      elements.push(state);
    }
    if (DYNAMIC_HOSTS.has(element.id) || element.hasAttribute('data-audio-info')) {
      const children = Array.from(element.childNodes, serializeNode);
      const dynamicKey = `${key}:children`;
      const encodedChildren = JSON.stringify(children);
      if (cache.get(dynamicKey) !== encodedChildren) {
        cache.set(dynamicKey, encodedChildren);
        dynamic.push({ path, children });
      }
      return;
    }
    Array.from(element.children).forEach((child, index) => visit(child, [...path, index]));
  };
  visit(root, []);
  return { revision, recording, elements, dynamic };
}

export const sendSettings = (patch: SettingsViewPatch) => emitTo('settings', 'settings-view', patch);

function atPath(root: Element, path: number[]): Element | undefined {
  let current: Element | undefined = root;
  for (const index of path) current = current?.children[index];
  return current;
}

function createNode(serialized: SerializedNode): Node {
  if (serialized.kind === 'text') return document.createTextNode(serialized.text);
  const element = document.createElement(serialized.tag);
  for (const [name, value] of Object.entries(serialized.attrs)) element.setAttribute(name, value);
  for (const child of serialized.children) element.appendChild(createNode(child));
  if (element instanceof HTMLInputElement && serialized.value !== undefined) element.value = serialized.value;
  return element;
}

export function applyViewPatch(root: Element, patch: SettingsViewPatch): void {
  for (const state of patch.elements) {
    const element = atPath(root, state.path);
    if (!element) continue;
    for (const name of element.getAttributeNames()) if (!(name in state.attrs)) element.removeAttribute(name);
    for (const [name, value] of Object.entries(state.attrs)) {
      if (element.getAttribute(name) !== value) element.setAttribute(name, value);
    }
    for (const item of state.text) {
      const node = element.childNodes[item.index];
      if (node?.nodeType === Node.TEXT_NODE && node.nodeValue !== item.value) node.nodeValue = item.value;
    }
    if (element instanceof HTMLInputElement && state.value !== undefined &&
        document.activeElement !== element && element.type !== 'file') element.value = state.value;
    if ((element instanceof HTMLButtonElement || element instanceof HTMLInputElement) &&
        state.disabled !== undefined) element.disabled = state.disabled;
  }
  for (const section of patch.dynamic) {
    const host = atPath(root, section.path);
    host?.replaceChildren(...section.children.map(createNode));
  }
}

export async function mountDesktopSettings(): Promise<void> {
  document.documentElement.classList.add('tauri-desktop');
  document.body.classList.add('desktop-settings-mode');
  const app = document.getElementById('app')!;
  app.innerHTML = settingsMarkup();
  app.firstElementChild?.classList.remove('collapsed');
  const updateButton = app.querySelector<HTMLButtonElement>('#btn-check-update')!;
  const currentVersionLabel = app.querySelector<HTMLElement>('#stage-status-line')!;
  let currentVersion = APP_VERSION;
  let updateVersion: string | null = null;
  let checkingUpdate = false;
  let installingUpdate = false;
  let displayedUpdateStatus: DesktopUpdateStatus = {
    state: 'unknown', currentVersion: '', latestVersion: null, checking: false,
  };
  const showUpdateStatus = (status: DesktopUpdateStatus): void => {
    displayedUpdateStatus = status;
    if (status.currentVersion) currentVersion = status.currentVersion;
    currentVersionLabel.textContent = `当前 v${currentVersion}`;
    updateVersion = status.state === 'available' ? status.latestVersion : null;
    updateButton.classList.toggle('has-update', Boolean(updateVersion));
    updateButton.classList.toggle('is-error', status.state === 'error');
    updateButton.disabled = status.state === 'unknown' || status.state === 'checking' ||
      status.state === 'unsupported' || status.checking || checkingUpdate || installingUpdate;
    if (updateVersion) {
      updateButton.textContent = `发现新版 v${updateVersion} · 立即更新`;
      updateButton.title = `下载并安装 v${updateVersion}`;
    } else if (status.state === 'current') {
      updateButton.textContent = `已是最新 v${currentVersion}`;
      updateButton.title = '点击重新检查';
    } else if (status.state === 'error') {
      updateButton.textContent = '无法检查，点击重试';
      updateButton.title = '点击重新检查更新';
    } else if (status.state === 'unsupported') {
      updateButton.textContent = '此构建未启用应用内更新';
      updateButton.title = '';
    } else {
      updateButton.textContent = '正在检查…';
      updateButton.title = '';
    }
  };
  const refreshUpdate = async (force = false): Promise<void> => {
    if (checkingUpdate || installingUpdate) return;
    checkingUpdate = true;
    if (force || (!updateVersion && displayedUpdateStatus.state !== 'current')) {
      showUpdateStatus({ state: 'checking', currentVersion: '', latestVersion: null, checking: true });
    } else showUpdateStatus(displayedUpdateStatus);
    try {
      const version = await invoke<string | null>('check_desktop_update', { force });
      showUpdateStatus({
        state: version ? 'available' : 'current', currentVersion: '',
        latestVersion: version, checking: false,
      });
    } catch (error) {
      checkingUpdate = false;
      showUpdateStatus({ state: 'error', currentVersion: '', latestVersion: null, checking: false });
      updateButton.title = String(error);
      return;
    } finally {
      if (checkingUpdate) {
        checkingUpdate = false;
        showUpdateStatus(displayedUpdateStatus);
      }
    }
  };
  const onUpdateClick = async (): Promise<void> => {
    if (checkingUpdate || installingUpdate) return;
    if (!updateVersion) {
      await refreshUpdate(true);
      return;
    }
    const version = updateVersion;
    installingUpdate = true;
    updateButton.disabled = true;
    updateButton.textContent = `正在下载 v${version}…`;
    try {
      await invoke('install_desktop_update', { version });
      updateButton.textContent = '正在安装…';
    } catch (error) {
      showUpdateStatus({ state: 'error', currentVersion: '', latestVersion: null, checking: false });
      updateButton.title = String(error);
    } finally {
      installingUpdate = false;
      if (updateButton.textContent !== '正在安装…') updateButton.disabled = false;
    }
  };
  const initializeUpdateStatus = async (): Promise<void> => {
    try {
      const status = await invoke<DesktopUpdateStatus>('get_desktop_update_status');
      showUpdateStatus(status);
      if (status.state === 'unsupported' || status.state === 'error') return;
    } catch (error) {
      console.warn('Unable to read desktop update status:', error);
    }
    await refreshUpdate();
  };
  let recording = false;
  let choosingColor = false;
  app.addEventListener('click', event => {
    if (event.target instanceof HTMLInputElement && event.target.type === 'color') {
      choosingColor = true;
      // Native color dialogs can temporarily take focus from the settings window.
      window.setTimeout(() => { if (document.hasFocus()) choosingColor = false; }, 500);
    }
  });
  let filePicker: { button: HTMLButtonElement; scrollTop: number } | null = null;
  let draggedPreset = '';
  let revision = 0;
  const send = (action: SettingsAction) => void emitTo('main', 'settings-action', action);
  const directPreferencePatch = (element: Element): DesktopSettings | null => {
    const data = (element as HTMLElement).dataset;
    const patch: DesktopSettings = {};
    const put = (field: string, value: unknown) => { patch[`preferences.${field}`] = JSON.stringify(value); };
    if (data.layout) put('layoutId', data.layout);
    else if (data.orient) put('orientation', data.orient);
    else if (data.peck) put('peckMode', data.peck);
    else if (data.gazeMode) put('gazeMode', data.gazeMode);
    else if (data.kbMode) {
      put('keyboardColorMode', data.kbMode);
      put('micColorMode', data.kbMode === 'follow' ? 'animal' : 'keyboard');
    } else if (data.theme) {
      put('keycapTheme', data.theme);
      put('keyboardColorMode', 'custom');
      put('micColorMode', 'keyboard');
    } else if (data.kbVariant) put('keyboardVariant', data.kbVariant);
    else if (data.bubbleTheme) put('bubbleTheme', data.bubbleTheme);
    else if (data.tuft) put('appearance.tuftStyle', data.tuft);
    else if (data.tail) put('appearance.tailStyle', data.tail);
    else if (data.fixedAudioBtn) {
      patch[`audio.fixed.${data.fixedAudioBtn}`] = JSON.stringify(element.getAttribute('aria-checked') !== 'true');
    } else if (data.customAudioBtn) {
      patch[`audio.enabled.${data.customAudioBtn}`] = JSON.stringify(element.getAttribute('aria-checked') !== 'true');
    }
    else {
      const toggles: Record<string, string> = {
        'btn-lightweight-mode': 'lightweightMode',
        'btn-always-on-top': 'alwaysOnTop',
        'btn-yield-fullscreen': 'yieldFullscreen',
        'btn-privacy-bubbles': 'showKeyBubbles',
        'btn-privacy-toggle': 'autoPasswordPrivacy',
      };
      const field = toggles[element.id];
      if (field) put(field, element.getAttribute('aria-checked') !== 'true');
    }
    return Object.keys(patch).length ? patch : null;
  };
  const pathFor = (element: Element) => {
    const path: number[] = [];
    for (let node = element; node.parentElement && node.parentElement !== app; node = node.parentElement) {
      path.unshift(Array.from(node.parentElement.children).indexOf(node));
    }
    return path;
  };
  await listen<SettingsViewPatch>('settings-view', ({ payload }) => {
    if (payload.revision <= revision) return;
    revision = payload.revision;
    const menu = app.firstElementChild;
    if (menu) {
      const prompt = menu.querySelector<HTMLElement>('.tree-prompt')!;
      const wasHidden = prompt.hidden;
      applyViewPatch(menu, payload);
      if (wasHidden && !prompt.hidden) {
        prompt.querySelector<HTMLButtonElement>('[data-tree-action=keep]')?.focus({ preventScroll: true });
      } else if (!wasHidden && prompt.hidden) {
        menu.querySelector<HTMLButtonElement>('[data-piece=treeDesk]')?.focus({ preventScroll: true });
      }
    }
    recording = payload.recording;
  }, { target: 'settings' });
  // The menu can read the persisted model itself before the main window sends
  // transient labels, previews and other scene state.
  const stored = await getDesktopSettings().catch(() => ({} as DesktopSettings));
  try {
    const prefs = JSON.parse(stored['mephisto.preferences.v2'] ?? '{}') as Record<string, unknown>;
    for (const [field, dataName] of [
      ['layoutId', 'layout'], ['orientation', 'orient'], ['peckMode', 'peck'],
      ['gazeMode', 'gazeMode'], ['keyboardColorMode', 'kbMode'],
      ['keycapTheme', 'theme'], ['keyboardVariant', 'kbVariant'],
      ['bubbleTheme', 'bubbleTheme'],
    ] as const) {
      app.querySelectorAll<HTMLElement>(`[data-${dataName.replace(/[A-Z]/g, char => `-${char.toLowerCase()}`)}]`).forEach(button => {
        button.classList.toggle('active', button.dataset[dataName] === prefs[field]);
      });
    }
    for (const [id, field] of [
      ['btn-lightweight-mode', 'lightweightMode'], ['btn-always-on-top', 'alwaysOnTop'],
      ['btn-yield-fullscreen', 'yieldFullscreen'], ['btn-privacy-bubbles', 'showKeyBubbles'],
      ['btn-privacy-toggle', 'autoPasswordPrivacy'],
    ] as const) {
      const button = app.querySelector<HTMLElement>(`#${id}`);
      if (button && typeof prefs[field] === 'boolean') {
        button.setAttribute('aria-checked', String(prefs[field]));
        button.classList.toggle('active', prefs[field] === true);
      }
    }
  } catch { /* The main window will publish a fresh view. */ }
  app.addEventListener('click', (event) => {
    const element = (event.target as Element).closest('button, [data-preset-id]');
    if (!element) return;
    if (element === updateButton) {
      void onUpdateClick();
      return;
    }
    if (element instanceof HTMLButtonElement && element.dataset.audioPick) {
      const input = app.querySelector<HTMLInputElement>(`[data-audio-file="${element.dataset.audioPick}"]`);
      if (!input || input.disabled || filePicker) return;
      filePicker = { button: element, scrollTop: app.querySelector('.kuro-body')?.scrollTop ?? 0 };
      input.click();
      return;
    }
    const patch = directPreferencePatch(element);
    if (patch && !(element instanceof HTMLButtonElement && element.disabled)) {
      void updateDesktopSettings(patch, 'menu').catch(error => {
        console.warn('Unable to update desktop setting:', error);
        send({ type: 'click', path: pathFor(element) });
      });
      return;
    }
    send({ type: 'click', path: pathFor(element) });
  });
  for (const type of ['input', 'change'] as const) {
    app.addEventListener(type, async (event) => {
      if (!(event.target instanceof HTMLInputElement)) return;
      const input = event.target;
      const path = pathFor(input);
      if (input.type !== 'file') {
        if (type === 'change') {
          const patch: DesktopSettings = {};
          const value = Number(input.value);
          if (input.id === 'pupil-roundness') patch['preferences.pupilRoundness'] = JSON.stringify(value / 100);
          else if (input.id === 'pet-scale') patch['preferences.petScale'] = JSON.stringify(value / 100);
          else if (input.id === 'pet-opacity') patch['preferences.petOpacity'] = JSON.stringify(value / 100);
          else if (input.id === 'master-volume') patch['audio.volume'] = JSON.stringify(value / 100);
          if (Object.keys(patch).length) {
            void updateDesktopSettings(patch, 'menu').catch(error => {
              console.warn('Unable to update desktop slider:', error);
              send({ type, path, value: input.value });
            });
            return;
          }
        }
        send({ type, path, value: input.value });
      } else if (type === 'change') {
        finishFilePicker();
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        if (file.size > 8 * 1024 * 1024) {
          const message = document.getElementById('audio-message');
          if (message) message.textContent = '音频文件不能超过 8 MB';
          return;
        }
        const reader = new FileReader();
        reader.onload = () => send({ type, path, file: {
          name: file.name, mime: file.type, data: String(reader.result).split(',')[1],
        } });
        reader.readAsDataURL(file);
      }
    });
  }
  app.addEventListener('dragstart', (event) => {
    draggedPreset = (event.target as HTMLElement).closest<HTMLElement>('[data-preset-id]')?.dataset.presetId ?? '';
    if (draggedPreset) event.dataTransfer?.setData('text/plain', draggedPreset);
  });
  app.addEventListener('dragover', (event) => {
    if (draggedPreset && (event.target as Element).closest('[data-preset-id]')) event.preventDefault();
  });
  app.addEventListener('drop', (event) => {
    const preset = (event.target as Element).closest('[data-preset-id]');
    if (!preset || !draggedPreset) return;
    event.preventDefault();
    send({ type: 'reorder', path: pathFor(preset), value: draggedPreset });
  });
  app.addEventListener('dragend', () => { draggedPreset = ''; });
  function finishFilePicker(): void {
    const picker = filePicker;
    if (!picker) return;
    filePicker = null;
    const body = app.querySelector('.kuro-body');
    if (body) body.scrollTop = picker.scrollTop;
    if (document.hasFocus()) picker.button.focus({ preventScroll: true });
  }
  app.addEventListener('cancel', finishFilePicker, true);
  window.addEventListener('contextmenu', event => event.preventDefault());
  window.addEventListener('keydown', (event) => {
    const prompt = app.querySelector('.tree-prompt:not([hidden])');
    if (prompt && event.key === 'Tab') {
      event.preventDefault();
      const target = document.activeElement?.matches('[data-tree-action=keep]') ? 'hide' : 'keep';
      prompt.querySelector<HTMLButtonElement>(`[data-tree-action=${target}]`)?.focus();
      return;
    }
    if (event.key === 'Escape' || recording) {
      event.preventDefault();
      send(recording ? { type: 'key', code: event.code } : { type: 'close' });
    }
  });
  window.addEventListener('blur', () => {
    if (!recording && !filePicker && !choosingColor) send({ type: 'close' });
  });
  window.addEventListener('focus', () => {
    choosingColor = false;
    void emitTo('main', 'settings-ready');
    if (displayedUpdateStatus.state === 'current' || displayedUpdateStatus.state === 'available') {
      void refreshUpdate();
    }
  });
  await getCurrentWindow().onCloseRequested(event => {
    event.preventDefault();
    send({ type: 'close' });
  });
  await emitTo('main', 'settings-ready');
  void initializeUpdateStatus();
}
