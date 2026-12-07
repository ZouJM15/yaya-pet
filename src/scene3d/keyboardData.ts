import type { KeyboardLayoutId } from '../types';

export type KeyAccent = 'alpha' | 'mod' | 'primary' | 'wasd' | 'space';

export interface KeySpec3D {
  code: string;
  label: string;
  /** Left edge in key-unit coordinates */
  u: number;
  /** Top row edge in key-unit coordinates (0 = top row) */
  v: number;
  /** Width in key units (default 1) */
  w: number;
  /** Height in key units (default 1) */
  h: number;
  accent: KeyAccent;
}

export interface KeyboardLayoutSpec {
  id: KeyboardLayoutId;
  name: string;
  keys: KeySpec3D[];
  totalUnitsW: number;
  totalUnitsH: number;
  /** Physical scale in Three.js world units per 1u key */
  unitSize: number;
  /** Whether to render sleek MacBook unibody chassis + trackpad */
  isMacBook?: boolean;
}

interface RowEntry {
  code?: string;
  label?: string;
  w?: number;
  h?: number;
  gap?: number;
  accent?: KeyAccent;
}

function buildFromRows(rows: RowEntry[][], rowYOffsets?: number[]): {
  keys: KeySpec3D[];
  totalUnitsW: number;
  totalUnitsH: number;
} {
  const keys: KeySpec3D[] = [];
  let maxU = 0;
  let maxV = 0;

  for (let r = 0; r < rows.length; r++) {
    const v = rowYOffsets ? rowYOffsets[r] : r;
    let u = 0;
    for (const item of rows[r]) {
      if (item.gap !== undefined) {
        u += item.gap;
        continue;
      }
      const w = item.w ?? 1;
      const h = item.h ?? 1;
      if (item.code) {
        keys.push({
          code: item.code,
          label: item.label ?? '',
          u,
          v,
          w,
          h,
          accent: item.accent ?? 'alpha',
        });
      }
      u += w;
      if (u > maxU) maxU = u;
      if (v + h > maxV) maxV = v + h;
    }
  }

  return { keys, totalUnitsW: maxU, totalUnitsH: maxV };
}

function build65Layout(): KeyboardLayoutSpec {
  const rows: RowEntry[][] = [
    [
      { code: 'Escape', label: 'ESC', accent: 'primary' },
      { code: 'Digit1', label: '1' },
      { code: 'Digit2', label: '2' },
      { code: 'Digit3', label: '3' },
      { code: 'Digit4', label: '4' },
      { code: 'Digit5', label: '5' },
      { code: 'Digit6', label: '6' },
      { code: 'Digit7', label: '7' },
      { code: 'Digit8', label: '8' },
      { code: 'Digit9', label: '9' },
      { code: 'Digit0', label: '0' },
      { code: 'Minus', label: '-' },
      { code: 'Equal', label: '=' },
      { code: 'Backspace', label: '⌫', w: 2, accent: 'mod' },
      { code: 'Delete', label: 'DEL', accent: 'mod' },
    ],
    [
      { code: 'Tab', label: 'TAB', w: 1.5, accent: 'mod' },
      { code: 'KeyQ', label: 'Q' },
      { code: 'KeyW', label: 'W', accent: 'wasd' },
      { code: 'KeyE', label: 'E' },
      { code: 'KeyR', label: 'R' },
      { code: 'KeyT', label: 'T' },
      { code: 'KeyY', label: 'Y' },
      { code: 'KeyU', label: 'U' },
      { code: 'KeyI', label: 'I' },
      { code: 'KeyO', label: 'O' },
      { code: 'KeyP', label: 'P' },
      { code: 'BracketLeft', label: '[' },
      { code: 'BracketRight', label: ']' },
      { code: 'Backslash', label: '\\', w: 1.5, accent: 'mod' },
      { code: 'PageUp', label: 'PGU', accent: 'mod' },
    ],
    [
      { code: 'CapsLock', label: 'CAPS', w: 1.75, accent: 'mod' },
      { code: 'KeyA', label: 'A', accent: 'wasd' },
      { code: 'KeyS', label: 'S', accent: 'wasd' },
      { code: 'KeyD', label: 'D', accent: 'wasd' },
      { code: 'KeyF', label: 'F' },
      { code: 'KeyG', label: 'G' },
      { code: 'KeyH', label: 'H' },
      { code: 'KeyJ', label: 'J' },
      { code: 'KeyK', label: 'K' },
      { code: 'KeyL', label: 'L' },
      { code: 'Semicolon', label: ';' },
      { code: 'Quote', label: "'" },
      { code: 'Enter', label: '↵', w: 2.25, accent: 'primary' },
      { code: 'PageDown', label: 'PGD', accent: 'mod' },
    ],
    [
      { code: 'ShiftLeft', label: '⇧', w: 2.25, accent: 'mod' },
      { code: 'KeyZ', label: 'Z' },
      { code: 'KeyX', label: 'X' },
      { code: 'KeyC', label: 'C' },
      { code: 'KeyV', label: 'V' },
      { code: 'KeyB', label: 'B' },
      { code: 'KeyN', label: 'N' },
      { code: 'KeyM', label: 'M' },
      { code: 'Comma', label: ',' },
      { code: 'Period', label: '.' },
      { code: 'Slash', label: '/' },
      { code: 'ShiftRight', label: '⇧', w: 1.75, accent: 'mod' },
      { code: 'ArrowUp', label: '↑', accent: 'primary' },
      { code: 'End', label: 'END', accent: 'mod' },
    ],
    [
      { code: 'ControlLeft', label: 'CTRL', w: 1.25, accent: 'mod' },
      { code: 'MetaLeft', label: 'WIN', w: 1.25, accent: 'mod' },
      { code: 'AltLeft', label: 'ALT', w: 1.25, accent: 'mod' },
      { code: 'Space', label: '', w: 6.25, accent: 'space' },
      { code: 'AltRight', label: 'ALT', w: 1, accent: 'mod' },
      { code: 'ControlRight', label: 'FN', w: 1, accent: 'mod' },
      { gap: 1 },
      { code: 'ArrowLeft', label: '←', accent: 'primary' },
      { code: 'ArrowDown', label: '↓', accent: 'primary' },
      { code: 'ArrowRight', label: '→', accent: 'primary' },
    ],
  ];

  const built = buildFromRows(rows);
  return {
    id: '65',
    name: '65% 紧凑',
    ...built,
    unitSize: 0.150,
  };
}

function build98Layout(): KeyboardLayoutSpec {
  const rows: RowEntry[][] = [
    [
      { code: 'Escape', label: 'ESC', accent: 'primary' },
      { gap: 0.75 },
      { code: 'F1', label: 'F1' },
      { code: 'F2', label: 'F2' },
      { code: 'F3', label: 'F3' },
      { code: 'F4', label: 'F4' },
      { gap: 0.5 },
      { code: 'F5', label: 'F5', accent: 'mod' },
      { code: 'F6', label: 'F6', accent: 'mod' },
      { code: 'F7', label: 'F7', accent: 'mod' },
      { code: 'F8', label: 'F8', accent: 'mod' },
      { gap: 0.5 },
      { code: 'F9', label: 'F9' },
      { code: 'F10', label: 'F10' },
      { code: 'F11', label: 'F11' },
      { code: 'F12', label: 'F12' },
      { gap: 0.5 },
      { code: 'Delete', label: 'DEL', accent: 'mod' },
      { code: 'Home', label: 'HOM', accent: 'mod' },
      { code: 'PageUp', label: 'PGU', accent: 'mod' },
      { code: 'PageDown', label: 'PGD', accent: 'mod' },
    ],
    [
      { code: 'Backquote', label: '~', accent: 'mod' },
      { code: 'Digit1', label: '1' },
      { code: 'Digit2', label: '2' },
      { code: 'Digit3', label: '3' },
      { code: 'Digit4', label: '4' },
      { code: 'Digit5', label: '5' },
      { code: 'Digit6', label: '6' },
      { code: 'Digit7', label: '7' },
      { code: 'Digit8', label: '8' },
      { code: 'Digit9', label: '9' },
      { code: 'Digit0', label: '0' },
      { code: 'Minus', label: '-' },
      { code: 'Equal', label: '=' },
      { code: 'Backspace', label: '⌫', w: 2, accent: 'mod' },
      { gap: 0.25 },
      { code: 'NumLock', label: 'NUM', accent: 'mod' },
      { code: 'NumpadDivide', label: '/', accent: 'mod' },
      { code: 'NumpadMultiply', label: '*', accent: 'mod' },
      { code: 'NumpadSubtract', label: '-', accent: 'mod' },
    ],
    [
      { code: 'Tab', label: 'TAB', w: 1.5, accent: 'mod' },
      { code: 'KeyQ', label: 'Q' },
      { code: 'KeyW', label: 'W', accent: 'wasd' },
      { code: 'KeyE', label: 'E' },
      { code: 'KeyR', label: 'R' },
      { code: 'KeyT', label: 'T' },
      { code: 'KeyY', label: 'Y' },
      { code: 'KeyU', label: 'U' },
      { code: 'KeyI', label: 'I' },
      { code: 'KeyO', label: 'O' },
      { code: 'KeyP', label: 'P' },
      { code: 'BracketLeft', label: '[' },
      { code: 'BracketRight', label: ']' },
      { code: 'Backslash', label: '\\', w: 1.5, accent: 'mod' },
      { gap: 0.25 },
      { code: 'Numpad7', label: '7' },
      { code: 'Numpad8', label: '8' },
      { code: 'Numpad9', label: '9' },
      { code: 'NumpadAdd', label: '+', h: 2, accent: 'mod' },
    ],
    [
      { code: 'CapsLock', label: 'CAPS', w: 1.75, accent: 'mod' },
      { code: 'KeyA', label: 'A', accent: 'wasd' },
      { code: 'KeyS', label: 'S', accent: 'wasd' },
      { code: 'KeyD', label: 'D', accent: 'wasd' },
      { code: 'KeyF', label: 'F' },
      { code: 'KeyG', label: 'G' },
      { code: 'KeyH', label: 'H' },
      { code: 'KeyJ', label: 'J' },
      { code: 'KeyK', label: 'K' },
      { code: 'KeyL', label: 'L' },
      { code: 'Semicolon', label: ';' },
      { code: 'Quote', label: "'" },
      { code: 'Enter', label: '↵', w: 2.25, accent: 'primary' },
      { gap: 0.25 },
      { code: 'Numpad4', label: '4' },
      { code: 'Numpad5', label: '5' },
      { code: 'Numpad6', label: '6' },
    ],
    [
      { code: 'ShiftLeft', label: '⇧', w: 2.25, accent: 'mod' },
      { code: 'KeyZ', label: 'Z' },
      { code: 'KeyX', label: 'X' },
      { code: 'KeyC', label: 'C' },
      { code: 'KeyV', label: 'V' },
      { code: 'KeyB', label: 'B' },
      { code: 'KeyN', label: 'N' },
      { code: 'KeyM', label: 'M' },
      { code: 'Comma', label: ',' },
      { code: 'Period', label: '.' },
      { code: 'Slash', label: '/' },
      { code: 'ShiftRight', label: '⇧', w: 1.75, accent: 'mod' },
      { code: 'ArrowUp', label: '↑', accent: 'primary' },
      { gap: 0.25 },
      { code: 'Numpad1', label: '1' },
      { code: 'Numpad2', label: '2' },
      { code: 'Numpad3', label: '3' },
      { code: 'NumpadEnter', label: '↵', h: 2, accent: 'primary' },
    ],
    [
      { code: 'ControlLeft', label: 'CTRL', w: 1.25, accent: 'mod' },
      { code: 'MetaLeft', label: 'WIN', w: 1.25, accent: 'mod' },
      { code: 'AltLeft', label: 'ALT', w: 1.25, accent: 'mod' },
      { code: 'Space', label: '', w: 6.25, accent: 'space' },
      { code: 'AltRight', label: 'ALT', w: 1, accent: 'mod' },
      { code: 'ControlRight', label: 'FN', w: 1, accent: 'mod' },
      { gap: 1 },
      { code: 'ArrowLeft', label: '←', accent: 'primary' },
      { code: 'ArrowDown', label: '↓', accent: 'primary' },
      { code: 'ArrowRight', label: '→', accent: 'primary' },
      { gap: 0.25 },
      // Standard 98-key 1u Numpad0 + 1u NumpadDecimal sit cleanly beside 2u-tall NumpadEnter (zero overlap!)
      { code: 'Numpad0', label: '0', w: 1 },
      { code: 'NumpadDecimal', label: '.' },
    ],
  ];

  const built = buildFromRows(rows, [0, 1.2, 2.2, 3.2, 4.2, 5.2]);
  return {
    id: '98',
    name: '98 紧凑',
    ...built,
    unitSize: 0.134,
  };
}

function build108Layout(): KeyboardLayoutSpec {
  const rows: RowEntry[][] = [
    [
      { code: 'Escape', label: 'ESC', accent: 'primary' },
      { gap: 1 },
      { code: 'F1', label: 'F1' },
      { code: 'F2', label: 'F2' },
      { code: 'F3', label: 'F3' },
      { code: 'F4', label: 'F4' },
      { gap: 0.5 },
      { code: 'F5', label: 'F5', accent: 'mod' },
      { code: 'F6', label: 'F6', accent: 'mod' },
      { code: 'F7', label: 'F7', accent: 'mod' },
      { code: 'F8', label: 'F8', accent: 'mod' },
      { gap: 0.5 },
      { code: 'F9', label: 'F9' },
      { code: 'F10', label: 'F10' },
      { code: 'F11', label: 'F11' },
      { code: 'F12', label: 'F12' },
      { gap: 0.35 },
      { code: 'PrintScreen', label: 'PRT', accent: 'mod' },
      { code: 'ScrollLock', label: 'SCR', accent: 'mod' },
      { code: 'Pause', label: 'PAU', accent: 'mod' },
      { gap: 0.35 },
      { code: 'AudioVolumeMute', label: '♪', accent: 'primary' },
      { code: 'AudioVolumeDown', label: '−', accent: 'mod' },
      { code: 'AudioVolumeUp', label: '+', accent: 'mod' },
      { code: 'Calc', label: '✦', accent: 'primary' },
    ],
    [
      { code: 'Backquote', label: '~', accent: 'mod' },
      { code: 'Digit1', label: '1' },
      { code: 'Digit2', label: '2' },
      { code: 'Digit3', label: '3' },
      { code: 'Digit4', label: '4' },
      { code: 'Digit5', label: '5' },
      { code: 'Digit6', label: '6' },
      { code: 'Digit7', label: '7' },
      { code: 'Digit8', label: '8' },
      { code: 'Digit9', label: '9' },
      { code: 'Digit0', label: '0' },
      { code: 'Minus', label: '-' },
      { code: 'Equal', label: '=' },
      { code: 'Backspace', label: '⌫', w: 2, accent: 'mod' },
      { gap: 0.35 },
      { code: 'Insert', label: 'INS', accent: 'mod' },
      { code: 'Home', label: 'HOM', accent: 'mod' },
      { code: 'PageUp', label: 'PGU', accent: 'mod' },
      { gap: 0.35 },
      { code: 'NumLock', label: 'NUM', accent: 'mod' },
      { code: 'NumpadDivide', label: '/', accent: 'mod' },
      { code: 'NumpadMultiply', label: '*', accent: 'mod' },
      { code: 'NumpadSubtract', label: '-', accent: 'mod' },
    ],
    [
      { code: 'Tab', label: 'TAB', w: 1.5, accent: 'mod' },
      { code: 'KeyQ', label: 'Q' },
      { code: 'KeyW', label: 'W', accent: 'wasd' },
      { code: 'KeyE', label: 'E' },
      { code: 'KeyR', label: 'R' },
      { code: 'KeyT', label: 'T' },
      { code: 'KeyY', label: 'Y' },
      { code: 'KeyU', label: 'U' },
      { code: 'KeyI', label: 'I' },
      { code: 'KeyO', label: 'O' },
      { code: 'KeyP', label: 'P' },
      { code: 'BracketLeft', label: '[' },
      { code: 'BracketRight', label: ']' },
      { code: 'Backslash', label: '\\', w: 1.5, accent: 'mod' },
      { gap: 0.35 },
      { code: 'Delete', label: 'DEL', accent: 'mod' },
      { code: 'End', label: 'END', accent: 'mod' },
      { code: 'PageDown', label: 'PGD', accent: 'mod' },
      { gap: 0.35 },
      { code: 'Numpad7', label: '7' },
      { code: 'Numpad8', label: '8' },
      { code: 'Numpad9', label: '9' },
      { code: 'NumpadAdd', label: '+', h: 2, accent: 'mod' },
    ],
    [
      { code: 'CapsLock', label: 'CAPS', w: 1.75, accent: 'mod' },
      { code: 'KeyA', label: 'A', accent: 'wasd' },
      { code: 'KeyS', label: 'S', accent: 'wasd' },
      { code: 'KeyD', label: 'D', accent: 'wasd' },
      { code: 'KeyF', label: 'F' },
      { code: 'KeyG', label: 'G' },
      { code: 'KeyH', label: 'H' },
      { code: 'KeyJ', label: 'J' },
      { code: 'KeyK', label: 'K' },
      { code: 'KeyL', label: 'L' },
      { code: 'Semicolon', label: ';' },
      { code: 'Quote', label: "'" },
      { code: 'Enter', label: '↵', w: 2.25, accent: 'primary' },
      { gap: 3.7 },
      { code: 'Numpad4', label: '4' },
      { code: 'Numpad5', label: '5' },
      { code: 'Numpad6', label: '6' },
    ],
    [
      { code: 'ShiftLeft', label: '⇧', w: 2.25, accent: 'mod' },
      { code: 'KeyZ', label: 'Z' },
      { code: 'KeyX', label: 'X' },
      { code: 'KeyC', label: 'C' },
      { code: 'KeyV', label: 'V' },
      { code: 'KeyB', label: 'B' },
      { code: 'KeyN', label: 'N' },
      { code: 'KeyM', label: 'M' },
      { code: 'Comma', label: ',' },
      { code: 'Period', label: '.' },
      { code: 'Slash', label: '/' },
      { code: 'ShiftRight', label: '⇧', w: 2.75, accent: 'mod' },
      { gap: 1.35 },
      { code: 'ArrowUp', label: '↑', accent: 'primary' },
      { gap: 1.35 },
      { code: 'Numpad1', label: '1' },
      { code: 'Numpad2', label: '2' },
      { code: 'Numpad3', label: '3' },
      { code: 'NumpadEnter', label: '↵', h: 2, accent: 'primary' },
    ],
    [
      { code: 'ControlLeft', label: 'CTRL', w: 1.25, accent: 'mod' },
      { code: 'MetaLeft', label: 'WIN', w: 1.25, accent: 'mod' },
      { code: 'AltLeft', label: 'ALT', w: 1.25, accent: 'mod' },
      { code: 'Space', label: '', w: 6.25, accent: 'space' },
      { code: 'AltRight', label: 'ALT', w: 1.25, accent: 'mod' },
      { code: 'MetaRight', label: 'FN', w: 1.25, accent: 'mod' },
      { code: 'ContextMenu', label: '≡', w: 1.25, accent: 'mod' },
      { code: 'ControlRight', label: 'CTRL', w: 1.25, accent: 'mod' },
      { gap: 0.35 },
      { code: 'ArrowLeft', label: '←', accent: 'primary' },
      { code: 'ArrowDown', label: '↓', accent: 'primary' },
      { code: 'ArrowRight', label: '→', accent: 'primary' },
      { gap: 0.35 },
      { code: 'Numpad0', label: '0', w: 2 },
      { code: 'NumpadDecimal', label: '.' },
    ],
  ];

  const built = buildFromRows(rows, [0, 1.25, 2.25, 3.25, 4.25, 5.25]);
  return {
    id: '108',
    name: '108 全尺寸',
    ...built,
    unitSize: 0.122,
  };
}

function build87Layout(): KeyboardLayoutSpec {
  // A standard tenkeyless board keeps the 108-key alphanumeric, function,
  // navigation and arrow blocks, but omits the numpad and four extra media keys.
  const fullSize = build108Layout();
  const keys = fullSize.keys.filter(({ code }) =>
    code !== 'NumLock' && !code.startsWith('Numpad') &&
    !['AudioVolumeMute', 'AudioVolumeDown', 'AudioVolumeUp', 'Calc'].includes(code));
  return {
    id: '87',
    name: '87 键 TKL',
    keys,
    totalUnitsW: Math.max(...keys.map(({ u, w }) => u + w)),
    totalUnitsH: fullSize.totalUnitsH,
    unitSize: 0.140,
  };
}

function buildMacBookLayout(): KeyboardLayoutSpec {
  const rows: RowEntry[][] = [
    [
      { code: 'Escape', label: 'esc', w: 1.5, h: 0.72, accent: 'primary' },
      { code: 'F1', label: 'F1', h: 0.72 },
      { code: 'F2', label: 'F2', h: 0.72 },
      { code: 'F3', label: 'F3', h: 0.72 },
      { code: 'F4', label: 'F4', h: 0.72 },
      { code: 'F5', label: 'F5', h: 0.72 },
      { code: 'F6', label: 'F6', h: 0.72 },
      { code: 'F7', label: 'F7', h: 0.72 },
      { code: 'F8', label: 'F8', h: 0.72 },
      { code: 'F9', label: 'F9', h: 0.72 },
      { code: 'F10', label: 'F10', h: 0.72 },
      { code: 'F11', label: 'F11', h: 0.72 },
      { code: 'F12', label: 'F12', h: 0.72 },
      { code: 'Power', label: '◉', w: 1, h: 0.72, accent: 'mod' },
    ],
    [
      { code: 'Backquote', label: '~' },
      { code: 'Digit1', label: '1' },
      { code: 'Digit2', label: '2' },
      { code: 'Digit3', label: '3' },
      { code: 'Digit4', label: '4' },
      { code: 'Digit5', label: '5' },
      { code: 'Digit6', label: '6' },
      { code: 'Digit7', label: '7' },
      { code: 'Digit8', label: '8' },
      { code: 'Digit9', label: '9' },
      { code: 'Digit0', label: '0' },
      { code: 'Minus', label: '-' },
      { code: 'Equal', label: '=' },
      { code: 'Backspace', label: '⌫', w: 1.5, accent: 'mod' },
    ],
    [
      { code: 'Tab', label: '⇥', w: 1.5, accent: 'mod' },
      { code: 'KeyQ', label: 'Q' },
      { code: 'KeyW', label: 'W', accent: 'wasd' },
      { code: 'KeyE', label: 'E' },
      { code: 'KeyR', label: 'R' },
      { code: 'KeyT', label: 'T' },
      { code: 'KeyY', label: 'Y' },
      { code: 'KeyU', label: 'U' },
      { code: 'KeyI', label: 'I' },
      { code: 'KeyO', label: 'O' },
      { code: 'KeyP', label: 'P' },
      { code: 'BracketLeft', label: '[' },
      { code: 'BracketRight', label: ']' },
      { code: 'Backslash', label: '\\', w: 1 },
    ],
    [
      { code: 'CapsLock', label: '⇪', w: 1.75, accent: 'mod' },
      { code: 'KeyA', label: 'A', accent: 'wasd' },
      { code: 'KeyS', label: 'S', accent: 'wasd' },
      { code: 'KeyD', label: 'D', accent: 'wasd' },
      { code: 'KeyF', label: 'F' },
      { code: 'KeyG', label: 'G' },
      { code: 'KeyH', label: 'H' },
      { code: 'KeyJ', label: 'J' },
      { code: 'KeyK', label: 'K' },
      { code: 'KeyL', label: 'L' },
      { code: 'Semicolon', label: ';' },
      { code: 'Quote', label: "'" },
      { code: 'Enter', label: '↵', w: 1.75, accent: 'primary' },
    ],
    [
      { code: 'ShiftLeft', label: '⇧', w: 2.25, accent: 'mod' },
      { code: 'KeyZ', label: 'Z' },
      { code: 'KeyX', label: 'X' },
      { code: 'KeyC', label: 'C' },
      { code: 'KeyV', label: 'V' },
      { code: 'KeyB', label: 'B' },
      { code: 'KeyN', label: 'N' },
      { code: 'KeyM', label: 'M' },
      { code: 'Comma', label: ',' },
      { code: 'Period', label: '.' },
      { code: 'Slash', label: '/' },
      { code: 'ShiftRight', label: '⇧', w: 2.25, accent: 'mod' },
    ],
    [
      { code: 'Function', label: 'fn', w: 1, accent: 'mod' },
      { code: 'ControlLeft', label: '⌃', w: 1, accent: 'mod' },
      { code: 'AltLeft', label: '⌥', w: 1, accent: 'mod' },
      { code: 'MetaLeft', label: '⌘', w: 1.25, accent: 'mod' },
      { code: 'Space', label: '', w: 5.0, accent: 'space' },
      { code: 'MetaRight', label: '⌘', w: 1.25, accent: 'mod' },
      { code: 'AltRight', label: '⌥', w: 1, accent: 'mod' },
      { code: 'ArrowLeft', label: '←', w: 1, accent: 'mod' },
      { code: 'ArrowDown', label: '↕', w: 1, accent: 'mod' },
      { code: 'ArrowRight', label: '→', w: 1, accent: 'mod' },
    ],
  ];

  const built = buildFromRows(rows, [0, 0.85, 1.85, 2.85, 3.85, 4.85]);
  return {
    id: 'macbook',
    name: 'MacBook',
    ...built,
    unitSize: 0.150,
    isMacBook: true,
  };
}

export const KEYBOARD_LAYOUTS: Record<KeyboardLayoutId, KeyboardLayoutSpec> = {
  '65': build65Layout(),
  '87': build87Layout(),
  '98': build98Layout(),
  '108': build108Layout(),
  macbook: buildMacBookLayout(),
};

/**
 * Normalize Rust `rdev` Debug key strings and browser KeyboardEvent.code
 * into unified layout key codes.
 */
export function normalizeKeyCode3D(raw: string): string {
  const map: Record<string, string> = {
    Return: 'Enter',
    BackQuote: 'Backquote',
    Alt: 'AltLeft',
    AltGr: 'AltRight',
    LeftArrow: 'ArrowLeft',
    RightArrow: 'ArrowRight',
    UpArrow: 'ArrowUp',
    DownArrow: 'ArrowDown',
    KpReturn: 'NumpadEnter',
    KpMinus: 'NumpadSubtract',
    KpPlus: 'NumpadAdd',
    KpMultiply: 'NumpadMultiply',
    KpDivide: 'NumpadDivide',
    KpDelete: 'NumpadDecimal',
    LeftBracket: 'BracketLeft',
    RightBracket: 'BracketRight',
    SemiColon: 'Semicolon',
    BackSlash: 'Backslash',
    IntlBackslash: 'Backslash',
    Dot: 'Period',
  };
  if (map[raw]) return map[raw];
  if (raw.startsWith('Num') && raw.length === 4) {
    return `Digit${raw[3]}`;
  }
  if (raw.startsWith('Kp') && raw.length === 3 && /\d/.test(raw[2])) {
    return `Numpad${raw[2]}`;
  }
  return raw;
}

/** Human-friendly short bubble text for floating keycap popups (like C, B, F, N in reference) */
export function formatKeyBubbleLabel(code: string): string {
  if (code.startsWith('Key') && code.length === 4) return code[3];
  if (code.startsWith('Digit') && code.length === 6) return code[5];
  if (code.startsWith('Numpad') && code.length === 7) return code[6];
  const pretty: Record<string, string> = {
    Space: 'SPACE',
    Enter: '↵',
    NumpadEnter: '↵',
    Backspace: '⌫',
    Escape: 'ESC',
    Tab: 'TAB',
    CapsLock: 'CAPS',
    ShiftLeft: '⇧',
    ShiftRight: '⇧',
    ControlLeft: 'CTRL',
    ControlRight: 'CTRL',
    AltLeft: 'ALT',
    AltRight: 'ALT',
    MetaLeft: 'WIN',
    MetaRight: 'WIN',
    Function: 'FN',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: '\\',
    Backquote: '`',
    Delete: 'DEL',
  };
  return pretty[code] ?? code.slice(0, 4).toUpperCase();
}
