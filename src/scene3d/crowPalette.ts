import * as THREE from 'three';
import { CROW_WHITE_LACE, CROW_WHITE_DESK } from '../crowColors';

/**
 * The crow's charcoal plush — the single source of truth for every surface in the scene that is
 * supposed to read as "the same black as the bird".
 *
 * The bird is a `MeshPhysicalMaterial` with a strong, cool sheen on top of a near-black albedo.
 * That sheen is what makes it read as velvet instead of a flat hole cut out of the desktop, and it
 * is also why a plain `MeshStandardMaterial` painted with the same hex still looks like a *different*
 * black: no sheen, no cool rim, so it sits flatter and darker next to the bird.
 *
 * Anything that must match the bird has to use the same colour AND the same finish. Do not "fix" a
 * mismatch by nudging the hex alone.
 */
export const CROW_GREY_HEX = 0x20222a;
export const CROW_SHEEN_HEX = 0x626a7f;

export { CROW_WHITE_LACE, CROW_WHITE_PLUME, CROW_WHITE_DESK, CROW_WHITE_SHADE } from '../crowColors';

/** The white lace ruff around the crow's neck — top of the ramp. */
export const CROW_COLLAR_WHITE = CROW_WHITE_LACE;

/** Keycap tops + mouse body. See the ramp note above for why this sits a full step down. */
export const CROW_DESK_WHITE = CROW_WHITE_DESK;

/** Finish shared by the bird's body and every chassis part that should match it. */
export const CROW_PLUSH_FINISH = {
  roughness: 0.85,
  metalness: 0.0,
  sheen: 0.9,
  sheenRoughness: 0.48,
} as const;

/** Convenience factory so callers cannot accidentally pair the colour with a different finish. */
export function createCrowBlackMaterial(
  extra: THREE.MeshPhysicalMaterialParameters = {}
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: CROW_GREY_HEX,
    sheenColor: new THREE.Color(CROW_SHEEN_HEX),
    ...CROW_PLUSH_FINISH,
    ...extra,
  });
}
