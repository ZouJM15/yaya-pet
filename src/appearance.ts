import { CROW_WHITE_LACE, CROW_WHITE_PLUME } from './crowColors';
import type { CharacterAppearance, PetPresetItem } from './types';

const coats = [
  ['mephisto-dark', '黑鸦', '#20222a'],
  ['mephisto-gray', '灰鸦', '#626674'],
  ['mephisto-white', '白鸦', CROW_WHITE_PLUME],
] as const;

export const colorLabels = {
  featherColor: '主体', tuftColor: '呆毛', tailColor: '尾羽', scleraColor: '眼白', pupilColor: '瞳孔',
};
export type ColorKey = keyof typeof colorLabels;
export type LinkKey = 'tuftLinked' | 'tailLinked';

export function syncFeathers(a: CharacterAppearance) {
  a.wingColor = a.featherColor;
  if (a.tuftLinked) a.tuftColor = a.featherColor;
  if (a.tailLinked) a.tailColor = a.featherColor;
}

export function createDefaultPresets(): PetPresetItem[] {
  return coats.map(([id, name, color]) => ({
    id, name, builtIn: true,
    appearance: {
      preset: id, featherColor: color, wingColor: color,
      beakColor: id === 'mephisto-white' ? '#3e414d' : '#373a46', beakStyle: 'rounded',
      scleraColor: CROW_WHITE_LACE, pupilColor: id === 'mephisto-gray' ? '#202126' : '#8e1628',
      tuftStyle: 'trio', tuftColor: color, tuftLinked: true,
      tailStyle: 'fan3', tailColor: color, tailLinked: true,
    },
    keyboardColorMode: 'follow', keyboardVariant: 'light', keycapTheme: 'ruby', micColorMode: 'animal',
  }));
}

function readAppearance(base: CharacterAppearance, saved?: Partial<CharacterAppearance>) {
  const a = { ...base };
  if (!saved) return a;
  for (const key of Object.keys(colorLabels) as ColorKey[]) {
    const value = saved[key];
    if (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) a[key] = value.toLowerCase();
  }
  // The old black and white presets used two slightly different white/crimson pairs.
  if (saved.tuftLinked === undefined && saved.tailLinked === undefined &&
      ['#eceae4', CROW_WHITE_LACE].includes(a.scleraColor) && ['#7f1328', '#8e1628'].includes(a.pupilColor)) {
    a.scleraColor = CROW_WHITE_LACE;
    a.pupilColor = '#8e1628';
  }
  if (saved.tuftStyle === 'trio' || saved.tuftStyle === 'none') a.tuftStyle = saved.tuftStyle;
  if (saved.tailStyle === 'fan3' || saved.tailStyle === 'none') a.tailStyle = saved.tailStyle;
  a.tuftLinked = typeof saved.tuftLinked === 'boolean' ? saved.tuftLinked : !saved.tuftColor || a.tuftColor === a.featherColor;
  a.tailLinked = typeof saved.tailLinked === 'boolean' ? saved.tailLinked : !saved.tailColor || a.tailColor === a.featherColor;
  syncFeathers(a);
  return a;
}

export function restorePresets(data: { grayPaletteVersion?: number; presets?: PetPresetItem[]; activePresetId?: string; appearance?: CharacterAppearance }) {
  const presets = createDefaultPresets();
  const saved = Array.isArray(data.presets) ? data.presets : [];
  const order = saved.map(item => item?.id);
  if (order.includes('mephisto-gray')) {
    presets.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  } else if (order[0] === 'mephisto-white') presets.reverse();
  const active = presets.find(item => item.id === (data.activePresetId ?? data.appearance?.preset)) ?? presets[0];
  for (const item of presets) {
    const old = saved.find(entry => entry?.id === item.id);
    const current = item === active && (!data.appearance?.preset || data.appearance.preset === item.id);
    const defaultColor = item.appearance.featherColor;
    item.appearance = readAppearance(item.appearance, current ? { ...old?.appearance, ...data.appearance } : old?.appearance);
    if (item.id === 'mephisto-gray' && (data.grayPaletteVersion ?? 0) < 2 && item.appearance.pupilColor === '#8e1628') {
      item.appearance.pupilColor = '#202126';
    }
    // Only upgrade the original gray once. Later users can deliberately pick the old shade.
    if (item.id === 'mephisto-gray' && !data.grayPaletteVersion && item.appearance.featherColor === '#848896') {
      item.appearance.featherColor = defaultColor;
      syncFeathers(item.appearance);
    }
    if (old) {
      item.keyboardColorMode = old.keyboardColorMode ?? item.keyboardColorMode;
      item.keyboardVariant = old.keyboardVariant ?? item.keyboardVariant;
      item.keycapTheme = 'ruby';
      item.micColorMode = old.micColorMode ?? item.micColorMode;
    }
  }
  return { presets, active };
}
