import * as THREE from 'three';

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

/**
 * ── The white family ────────────────────────────────────────────────────────────────────────────
 *
 * Every white surface in the scene is sampled from this one ramp. The point is that they should
 * read as the *same* material under different exposure, not as four unrelated whites.
 *
 * The rule that keeps them together: **one cool-neutral hue (~226–228°) and one blue bias ratio**,
 * with lightness as the only real variable. The white crow used to sit at `#f5f4f2`, which is
 *      R > G > B — a *warm* white — while the ruff (`#f5f6fa`) and the keycaps (`#dde1ec`) are
 *      R < G < B, i.e. cool. That's why the bird looked like it came from a different drawing:
 *      it was the only warm white in a cool scene, and the mismatch got worse as the surface
 *      brightened toward clipping.
 *
 * Steps are deliberately spaced so each surface still reads as a distinct tone:
 *   1. lace   96%  — small curved highlight (the ruff), the brightest thing in frame
 *   2. plume  94%  — the white crow's large plumage, a hair under the ruff so it doesn't bloom
 *   3. desk   87%  — keycap tops / mouse shell: flat plates facing straight up catch the whole
 *                    hemisphere term, so they need the extra drop or the bevel and side walls clip
 *                    to flat 255 and the keys lose all their form
 *   4. shade  80%  — keycap side walls and the darker cap variant
 *
 * Anything new that wants to be "white" should pick a step from here rather than invent a hex.
 */
export const CROW_WHITE_LACE = '#f5f6fa';
export const CROW_WHITE_PLUME = '#eef0f7';
export const CROW_WHITE_DESK = '#dde1ec';
export const CROW_WHITE_SHADE = '#ccd1e2';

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
