export type MephistoMood =
  | 'normal'
  | 'privacy'
  | 'angry'
  | 'bored'
  | 'sleep'
  | 'thinking'
  | 'proud'
  | 'elegant'
  | 'alert'
  | 'reject'
  | 'dizzy';

export type DeskTheme = 'obsidian' | 'wood';

export type KeyboardOrientation = 'viewer' | 'mephisto';

export type RenderMode = '3d' | '2d';
export type EyeStyle3D = 'original' | 'ruby' | 'white-ruby' | 'white-crimson';

export type CharacterPresetId = 'chick' | 'mephisto-dark' | 'mephisto-white' | 'custom';
export type HeadTuftStyle = 'trio' | 'split' | 'single' | 'none';
export type TailStyle = 'fan3' | 'split2' | 'plume' | 'none';
export type BeakStyle = 'rounded' | 'sharp' | 'chubby';

export interface CharacterAppearance {
  preset: CharacterPresetId;
  featherColor: string;
  wingColor: string;
  beakColor: string;
  beakStyle: BeakStyle;
  scleraColor: string;
  pupilColor: string;
  tuftStyle: HeadTuftStyle;
  tuftColor: string;
  tailStyle: TailStyle;
  tailColor: string;
}

export interface CustomKeyboardColors {
  caseColor: string;
  alphaBg: string;
  modBg: string;
  primaryBg: string;
  wasdBg: string;
  spaceBg: string;
}

export type BehaviorState3D =
  | 'idle'
  | 'work'
  | 'starry'
  | 'sing'
  | 'sleep'
  | 'waking'
  | 'angry'
  | 'happy'
  | 'grabbed'
  | 'dizzy';

export type CanvasTheme = 'light' | 'dark';

export type KeyboardLayoutId = '65' | '98' | '108' | 'macbook';

export type KeycapThemeId = 'retro' | 'ruby' | 'sylus' | 'obsidian';
export type KeyboardColorMode = 'follow' | 'custom';
export type KeyboardColorVariant = 'light' | 'contrast';
export type MicColorMode = 'animal' | 'keyboard';

export interface PetPresetItem {
  id: string;
  name: string;
  builtIn?: boolean;
  appearance: CharacterAppearance;
  keyboardColorMode: KeyboardColorMode;
  keyboardVariant: KeyboardColorVariant;
  keycapTheme: KeycapThemeId;
  micColorMode: MicColorMode;
}

export type PeckMode = 'off' | 'nearby' | 'custom';

export type EdgeDockSide = 'none' | 'left' | 'right';

export type BubbleTheme = 'light' | 'dark';

export type ControlTabId = 'pet' | 'keyboard' | 'peck' | 'audio' | 'privacy' | 'interact';

export interface KeyEventPayload {
  key: string;
  zone: 'left' | 'right' | 'space';
  pressed: boolean;
}

export interface MouseEventPayload {
  /** Normalized -1..1 horizontal */
  nx: number;
  /** Normalized -1..1 vertical */
  ny: number;
  screenX?: number;
  screenY?: number;
}

export interface MouseClickPayload {
  button: 'left' | 'right' | 'middle';
  pressed: boolean;
}

export interface MouseWheelPayload {
  deltaY: number;
}

export interface McpCommandPayload {
  action: 'set_mood' | 'speak' | 'play_action';
  mood?: MephistoMood;
  text?: string;
  durationMs?: number;
}
