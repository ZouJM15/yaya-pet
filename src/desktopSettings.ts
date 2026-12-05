import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

export interface SettingsAction {
  path?: number[];
  type: 'click' | 'input' | 'change' | 'key' | 'close' | 'reorder';
  value?: string;
  code?: string;
  file?: { name: string; mime: string; data: string };
}

export const sendSettings = (html: string, recording: boolean, revision: number) =>
  emitTo('settings', 'settings-view', { html, recording, revision });

// Patch in place so slider drags, keyboard focus and the scroll position survive updates.
function syncNode(current: Node, next: Node): void {
  if (current.nodeName !== next.nodeName) {
    current.parentNode?.replaceChild(next.cloneNode(true), current);
    return;
  }
  if (current instanceof Element && next instanceof Element) {
    for (const name of current.getAttributeNames()) {
      if (!next.hasAttribute(name)) current.removeAttribute(name);
    }
    for (const attr of next.attributes) {
      if (current.getAttribute(attr.name) !== attr.value) current.setAttribute(attr.name, attr.value);
    }
    if (current instanceof HTMLInputElement && next instanceof HTMLInputElement &&
        document.activeElement !== current && current.type !== 'file') current.value = next.value;
    for (let i = 0; i < next.childNodes.length; i++) {
      const child = current.childNodes[i];
      if (child) syncNode(child, next.childNodes[i]);
      else current.appendChild(next.childNodes[i].cloneNode(true));
    }
    while (current.childNodes.length > next.childNodes.length) current.lastChild?.remove();
  } else if (current.nodeValue !== next.nodeValue) current.nodeValue = next.nodeValue;
}

export async function mountDesktopSettings(): Promise<void> {
  document.documentElement.classList.add('tauri-desktop');
  document.body.classList.add('desktop-settings-mode');
  const app = document.getElementById('app')!;
  let recording = false;
  let filePicker: { button: HTMLButtonElement; scrollTop: number } | null = null;
  let draggedPreset = '';
  let revision = 0;
  const send = (action: SettingsAction) => void emitTo('main', 'settings-action', action);
  const pathFor = (element: Element) => {
    const path: number[] = [];
    for (let node = element; node.parentElement && node.parentElement !== app; node = node.parentElement) {
      path.unshift(Array.from(node.parentElement.children).indexOf(node));
    }
    return path;
  };
  await listen<{ html: string; recording: boolean; revision: number }>('settings-view', ({ payload }) => {
    if (payload.revision <= revision) return;
    revision = payload.revision;
    const template = document.createElement('template');
    template.innerHTML = payload.html;
    const menu = template.content.firstElementChild;
    if (!menu) return;
    const previous = app.firstElementChild;
    if (previous) syncNode(previous, menu);
    else app.appendChild(menu);
    recording = payload.recording;
  }, { target: 'settings' });
  app.addEventListener('click', (event) => {
    const element = (event.target as Element).closest('button, [data-preset-id]');
    if (!element) return;
    if (element instanceof HTMLButtonElement && element.dataset.audioPick) {
      const input = app.querySelector<HTMLInputElement>(`[data-audio-file="${element.dataset.audioPick}"]`);
      if (!input || input.disabled || filePicker) return;
      filePicker = { button: element, scrollTop: app.querySelector('.kuro-body')?.scrollTop ?? 0 };
      input.click();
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
    if (event.key === 'Escape' || recording) {
      event.preventDefault();
      send(recording ? { type: 'key', code: event.code } : { type: 'close' });
    }
  });
  window.addEventListener('blur', () => {
    if (!recording && !filePicker) send({ type: 'close' });
  });
  window.addEventListener('focus', () => void emitTo('main', 'settings-ready'));
  await getCurrentWindow().onCloseRequested(event => {
    event.preventDefault();
    send({ type: 'close' });
  });
  await emitTo('main', 'settings-ready');
}
