import type { BehaviorState3D } from '../types';

/** Every expression the face canvas can draw. */
export type FaceMood3D =
  | 'aloof'
  | 'idle'
  | 'work'
  | 'sing'
  | 'sleep'
  | 'waking'
  | 'angry'
  | 'happy'
  | 'grabbed'
  | 'dizzy'
  | 'privacy'
  | 'caw';

export interface FaceMoodInput {
  /** Behaviour controller state for this frame. */
  behaviorState: BehaviorState3D;
  /** Explicit override set via setFaceMood (privacy watchdog, etc.). */
  faceMood: FaceMood3D;
  /** True while the bird is shaken in hand and therefore dizzy. */
  heldDizzy: boolean;
  /** A caw is still playing. */
  cawing: boolean;
  /** 0..1 petting pressure this frame. */
  petFactor: number;
  /** Starry sparkle amount computed from the petting charge/timer. */
  starryAlpha: number;
}

export interface FaceMoodResult {
  mood: FaceMood3D;
  /** Sparkle amount after suppression. */
  starryAlpha: number;
}

/**
 * Decide which expression wins this frame.
 *
 * Priority, highest first: privacy → held-dizzy → caw → petting smile → starry → behaviour state.
 *
 * Held-dizzy has to sit above starry: being grabbed and shaken is exactly when the swirl eyes must
 * show, but a starry charge earned by petting beforehand used to leak through and repaint the face
 * as a sparkly idle — the bird came out of a shake looking delighted instead of stunned.
 */
export function resolveFaceMood(input: FaceMoodInput): FaceMoodResult {
  const starryAlpha = input.heldDizzy ? 0 : input.starryAlpha;

  let mood: FaceMood3D = input.behaviorState === 'starry' ? 'idle' : input.behaviorState;
  if (input.faceMood === 'privacy') {
    mood = 'privacy';
  } else if (input.heldDizzy) {
    mood = 'dizzy';
  } else if (input.cawing) {
    mood = 'caw';
  } else if (
    input.petFactor > 0.25 &&
    (input.behaviorState === 'idle' || input.behaviorState === 'work' || input.behaviorState === 'happy')
  ) {
    // Happy = the closed-eye smile (like KuroCat's chin-rub squint). While actively being petted
    // the smile takes priority; the starry charge shows through once petting stops.
    mood = 'happy';
  } else if (
    starryAlpha > 0.015 &&
    (input.behaviorState === 'idle' || input.behaviorState === 'work' ||
      input.behaviorState === 'happy' || input.behaviorState === 'starry')
  ) {
    // Starry sparkle keeps the round open eye (star highlights on the pupil) — but only in states
    // whose face *is* an open eye. A lingering charge must never repaint sleep/angry/sing.
    mood = 'idle';
  }
  return { mood, starryAlpha };
}
