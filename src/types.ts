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
export type EyeStyle3D = 'original' | 'ruby';

export type BehaviorState3D =
  | 'idle'
  | 'work'
  | 'starry'
  | 'sing'
  | 'sleep'
  | 'angry'
  | 'happy'
  | 'grabbed'
  | 'dizzy';

export type CanvasTheme = 'light' | 'dark';

export type KeyboardLayoutId = '65' | '98' | '108' | 'macbook';

export type KeycapThemeId = 'sylus' | 'retro' | 'obsidian';

export type PeckMode = 'off' | 'nearby' | 'custom';

export type ControlTabId = 'interact' | 'keyboard' | 'peck' | 'privacy';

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
