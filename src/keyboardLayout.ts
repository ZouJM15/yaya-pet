import type { KeyboardOrientation } from './types';

export interface KeyDef {
  code: string;
  label: string;
  w?: number; // width in units (default 1)
  accent?: 'primary' | 'wasd';
}

export interface ComputedKey {
  code: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  accent?: 'primary' | 'wasd';
}

// Compact 65% mechanical keyboard layout (15 units wide, 5 rows)
const ROWS: KeyDef[][] = [
  [
    { code: 'Escape', label: 'Esc', accent: 'primary' },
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
    { code: 'Backspace', label: '⌫', w: 2, accent: 'primary' },
  ],
  [
    { code: 'Tab', label: 'Tab', w: 1.5 },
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
    { code: 'Backslash', label: '\\', w: 1.5 },
  ],
  [
    { code: 'CapsLock', label: 'Caps', w: 1.75 },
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
  ],
  [
    { code: 'ShiftLeft', label: '⇧', w: 2.25 },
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
    { code: 'ShiftRight', label: '⇧', w: 1.75 },
    { code: 'ArrowUp', label: '↑' },
  ],
  [
    { code: 'ControlLeft', label: 'Ctrl', w: 1.25 },
    { code: 'MetaLeft', label: 'Win', w: 1.25 },
    { code: 'AltLeft', label: 'Alt', w: 1.25 },
    { code: 'Space', label: '', w: 6.25 },
    { code: 'AltRight', label: 'Alt', w: 1 },
    { code: 'ControlRight', label: 'Fn', w: 1 },
    { code: 'ArrowLeft', label: '←' },
    { code: 'ArrowDown', label: '↓' },
    { code: 'ArrowRight', label: '→' },
  ],
];

// Keyboard bounding area in SVG coordinates (viewBox 0 0 460 368)
export const KB_ORIGIN_X = 110;
export const KB_ORIGIN_Y = 236;
export const KB_INNER_W = 296;
export const KB_INNER_H = 74;

const TOTAL_UNITS = 15;
const GAP = 2.2;
const ROW_H = (KB_INNER_H - GAP * 4) / 5;

export function computeKeyboardKeys(orientation: KeyboardOrientation): Map<string, ComputedKey> {
  const map = new Map<string, ComputedKey>();
  const unitW = KB_INNER_W / TOTAL_UNITS;

  for (let r = 0; r < ROWS.length; r++) {
    let col = 0;
    for (const def of ROWS[r]) {
      const units = def.w ?? 1;
      const rawX = col * unitW + GAP * 0.5;
      const rawY = r * (ROW_H + GAP);
      const w = units * unitW - GAP;
      const h = ROW_H;

      let x = KB_ORIGIN_X + rawX;
      let y = KB_ORIGIN_Y + rawY;

      // Flip 180° when facing Mephisto (just like KuroCat's 面向猫咪 mode!)
      if (orientation === 'mephisto') {
        x = KB_ORIGIN_X + KB_INNER_W - rawX - w;
        y = KB_ORIGIN_Y + KB_INNER_H - rawY - h;
      }

      map.set(def.code, {
        code: def.code,
        label: def.label,
        x,
        y,
        w,
        h,
        cx: x + w / 2,
        cy: y + h / 2,
        accent: def.accent,
      });

      col += units;
    }
  }

  return map;
}

export function renderKeyboardSVG(
  keys: Map<string, ComputedKey>,
  orientation: KeyboardOrientation
): string {
  const parts: string[] = [];

  for (const k of keys.values()) {
    const cls =
      k.accent === 'primary'
        ? 'keycap key-accent'
        : k.accent === 'wasd'
        ? 'keycap key-wasd'
        : 'keycap';

    const textTransform =
      orientation === 'mephisto' ? ` transform="rotate(180 ${k.cx.toFixed(1)} ${k.cy.toFixed(1)})"` : '';

    parts.push(`
      <g class="kb-key" data-code="${k.code}">
        <rect class="${cls}" x="${k.x.toFixed(1)}" y="${k.y.toFixed(1)}" width="${k.w.toFixed(1)}" height="${k.h.toFixed(1)}" rx="2.6" />
        ${
          k.label
            ? `<text class="key-label" x="${k.cx.toFixed(1)}" y="${(k.cy + 2.4).toFixed(1)}" text-anchor="middle"${textTransform}>${k.label}</text>`
            : ''
        }
      </g>
    `);
  }

  return parts.join('');
}

/**
 * Normalize Rust `rdev` Debug key names (e.g., "KeyW", "Num1", "Return")
 * to standard browser KeyboardEvent.code names.
 */
export function normalizeKeyCode(raw: string): string {
  if (raw === 'Return') return 'Enter';
  if (raw === 'BackQuote') return 'Escape';
  if (raw === 'Alt') return 'AltLeft';
  if (raw === 'AltGr') return 'AltRight';
  if (raw === 'LeftArrow') return 'ArrowLeft';
  if (raw === 'RightArrow') return 'ArrowRight';
  if (raw === 'UpArrow') return 'ArrowUp';
  if (raw === 'DownArrow') return 'ArrowDown';
  if (raw.startsWith('Num') && raw.length === 4) {
    return `Digit${raw[3]}`;
  }
  return raw;
}
