// views.mjs — the six views of one cube.
//
// The two-phase search is tied to one axis: U and D are the faces whose
// quarter turns phase 2 allows, and the middle slice is theirs. A cube that
// is awkward on that axis can be easy on another. So each cube is solved
// six ways and the shortest answer wins:
//
//   the cube as it is, and conjugated by a whole-cube rotation —
//     R becomes U (a quarter turn of the whole cube about the F-B axis), and
//     F becomes U (a quarter turn about the R-L axis);
//   and the same three views of the cube's inverse (solving the inverse and
//   inverting the answer solves the cube the other way round).
//
// Conjugating by a rotation B relabels the faces by B: a face turn of face f
// in the cube becomes a face turn of face B(f) in the conjugated cube. So
// the answer's faces are mapped back by B, and an inverse view's answer is
// inverted as well. Every view gets the same fixed node budget, so the whole
// run is a pure function of the cube: deterministic, no clock anywhere.

import { Cube, invertMoves, moveName } from './cube.mjs';
import { rotationCube } from './rotations.mjs';
import { solve } from './search.mjs';

// A rotation as old-face-index -> new-face-index, faces in U R F D L B.
// [4,0,2,1,3,5]: U->L, R->U, F->F, D->R, L->D, B->B (R becomes the new U).
// [5,1,0,2,4,3]: U->B, R->R, F->U, D->F, L->L, B->D (F becomes the new U).
export const AXIS_MAPS = [
  [0, 1, 2, 3, 4, 5],
  [4, 0, 2, 1, 3, 5],
  [5, 1, 0, 2, 4, 3],
];

/** A move with its face renamed by the face mapping `map`. */
const mapMove = (m, map) => (map[(m / 3) | 0] * 3 + (m % 3));
const mapMoves = (moves, map) => moves.map((m) => mapMove(m, map));

/** The inverse of a face mapping: inv[map[i]] = i. */
const invertMap = (map) => {
  const inv = new Array(6);
  for (let i = 0; i < 6; i++) inv[map[i]] = i;
  return inv;
};

/** The cube conjugated by rotation B: B^-1 . cube . B. */
function conjugate(cube, B) {
  const Binv = B.inverse();
  return Binv.clone().cornerMultiply(cube).edgeMultiply(cube).cornerMultiply(B).edgeMultiply(B);
}

/**
 * Solve one cube six ways and return the shortest answer.
 * `nodesPerView` is the fixed search budget of each view; `maxLength` the
 * longest answer worth looking for. Returns {moves, perView} where perView
 * names each view's length (or null) for the log.
 */
export function solveSixViews(cube, nodesPerView, maxLength = 22) {
  let best = null;
  let bestLen = maxLength + 1;
  const perView = [];
  for (let axis = 0; axis < 3; axis++) {
    const map = AXIS_MAPS[axis];
    const B = rotationCube(map);
    for (const inverse of [false, true]) {
      const target = inverse ? cube.inverse() : cube;
      const viewCube = conjugate(target, B);
      // Only a strictly shorter answer than the best so far is worth finding.
      const r = solve(viewCube, { maxLength: bestLen - 1, nodes: nodesPerView, first: false });
      if (r.moves === null) {
        perView.push(null);
        continue;
      }
      let moves = mapMoves(r.moves, invertMap(map));
      if (inverse) moves = invertMoves(moves);
      perView.push(moves.length);
      if (moves.length < bestLen) {
        best = moves;
        bestLen = moves.length;
      }
    }
  }
  return { moves: best, perView };
}

export { moveName };
