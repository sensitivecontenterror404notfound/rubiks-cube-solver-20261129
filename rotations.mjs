// rotations.mjs — whole-cube rotations as cubie permutations.
//
// A rotation is given by a face mapping: map[old face] = new face, faces in
// U R F D L B order (0..5). The rotation cube it builds moves every cubie to
// the position whose faces are the mapped faces of its own, and twists it by
// the amount the rotation turns its U/D sticker. Built from the facelet
// tables, so the geometry is the cube's own: no hand-written coordinates.
//
// The rotation cube R, as a group element, is the rotation itself: the cube
// C.R (C multiplied by R) is C rotated by R, and conjugating a cube by R
// relabels its faces by R — which is how the six views are made.

import { CORNER_FACELET, Cube, EDGE_FACELET } from './cube.mjs';

const faceOf = (facelet) => (facelet / 9) | 0;

/** The position whose faces are `faces` (as a set), among the corners or edges. */
function positionWithFaces(faces, table) {
  const want = faces.slice().sort().join(',');
  for (let q = 0; q < table.length; q++) {
    const have = table[q].map(faceOf).sort().join(',');
    if (have === want) return q;
  }
  return -1;
}

/**
 * The rotation cube for the face mapping `map` (old face -> new face).
 * Must be a proper rotation (orientation-preserving); a reflection would
 * build a cube no real cube can be in.
 */
export function rotationCube(map) {
  const c = new Cube();

  for (let p = 0; p < 8; p++) {
    const f = [0, 1, 2].map((n) => faceOf(CORNER_FACELET[p][n]));
    const g = f.map((x) => map[x]);
    const q = positionWithFaces(g, CORNER_FACELET);
    c.cp[q] = p;
    // The cubie's U/D sticker (its colour is U or D) moves to the face that
    // sticker's face maps to; the orientation is that facelet's index in q.
    const ud = f.findIndex((x) => x === 0 || x === 3);
    const targetFace = map[f[ud]];
    let co = 0;
    for (let n = 0; n < 3; n++) if (faceOf(CORNER_FACELET[q][n]) === targetFace) co = n;
    c.co[q] = co;
  }

  for (let p = 0; p < 12; p++) {
    const f = [0, 1].map((n) => faceOf(EDGE_FACELET[p][n]));
    const g = f.map((x) => map[x]);
    const q = positionWithFaces(g, EDGE_FACELET);
    c.ep[q] = p;
    // An edge is unflipped exactly when its first sticker lands on the
    // facelet it started from: the sticker that was on the source position's
    // first face moves to the face that face maps to, so the edge is straight
    // only when that face is the target position's first face.
    const g0 = faceOf(EDGE_FACELET[q][0]);
    c.eo[q] = map[f[0]] === g0 ? 0 : 1;
  }
  return c;
}
