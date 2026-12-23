import { invoke } from '@tauri-apps/api/core';

const STORAGE_KEYS = [
  'mephisto.preferences.v2',
  'mephisto.audio.master.v1',
  'mephisto.audio.volume.v1',
  'mephisto.audio.channels.v1',
  'mephisto.audio.enabled.v1',
  'mephisto.audio.fixed.v1',
] as const;

let hydrated = false;
let saveTimer = 0;
let savedValue = '';
let writeTask: Promise<void> = Promise.resolve();
let writeGeneration = 0;

export type DesktopSettings = Record<string, string>;

function snapshot(): DesktopSettings {
  const values: Record<string, string> = {};
  for (const key of STORAGE_KEYS) {
    const value = localStorage.getItem(key);
    if (value !== null) values[key] = value;
  }
  return values;
}

export const getDesktopSettings = () => invoke<DesktopSettings>('get_settings');
export const updateDesktopSettings = (patch: DesktopSettings, source: 'main' | 'menu') =>
  invoke<DesktopSettings>('update_settings', { patch, source });

export function acceptDesktopSettings(settings: DesktopSettings): boolean {
  const before = JSON.stringify(snapshot());
  writeGeneration++;
  window.clearTimeout(saveTimer);
  for (const key of STORAGE_KEYS) {
    const value = settings[key];
    if (typeof value === 'string') localStorage.setItem(key, value);
  }
  savedValue = JSON.stringify(snapshot());
  return before !== savedValue;
}

export function applyDesktopSettingsPatch(patch: DesktopSettings): boolean {
  const raw = localStorage.getItem('mephisto.preferences.v2');
  let preferences: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      preferences = parsed as Record<string, unknown>;
    }
  } catch { /* A corrupt legacy value is replaced by the first valid update. */ }
  let changed = false;
  for (const [key, value] of Object.entries(patch)) {
    if (!key.startsWith('preferences.')) continue;
    const field = key.slice('preferences.'.length);
    const parsed: unknown = JSON.parse(value);
    const nested = field.startsWith('appearance.');
    const target = nested
      ? ((preferences.appearance && typeof preferences.appearance === 'object'
        ? preferences.appearance : (preferences.appearance = {})) as Record<string, unknown>)
      : preferences;
    const name = nested ? field.slice('appearance.'.length) : field;
    if (target[name] !== parsed) {
      target[name] = parsed;
      changed = true;
    }
  }
  if (changed) {
    writeGeneration++;
    window.clearTimeout(saveTimer);
    localStorage.setItem('mephisto.preferences.v2', JSON.stringify(preferences));
  }
  return changed;
}

export async function hydrateDesktopPreferences(): Promise<void> {
  if (!('__TAURI_INTERNALS__' in window)) return;
  try {
    const stored = await getDesktopSettings();
    if (Object.keys(stored).length > 0) acceptDesktopSettings(stored);
    else savedValue = '';
    hydrated = true;
    if (Object.keys(stored).length === 0) queueDesktopPreferencesSave();
  } catch (error) {
    console.warn('Unable to load desktop settings; using existing local preferences:', error);
    hydrated = true;
  }
}

export function queueDesktopPreferencesSave(): void {
  if (!hydrated || !('__TAURI_INTERNALS__' in window)) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const patch = snapshot();
    const value = JSON.stringify(patch);
    if (value === savedValue) return;
    const generation = ++writeGeneration;
    writeTask = writeTask.catch(() => {}).then(async () => {
      if (generation !== writeGeneration) return;
      await updateDesktopSettings(patch, 'main');
      savedValue = value;
    }).catch(error => console.warn('Unable to save desktop settings:', error));
  }, 150);
}
