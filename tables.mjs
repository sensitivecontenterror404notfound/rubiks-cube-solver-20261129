// tables.mjs — the move tables and pruning tables of the two-phase search.
// A move table says where a coordinate goes under each of the 18 moves; it is
// built by applying real moves to a cube and reading the coordinate back.
// A pruning table says, for a pair of coordinates, the exact minimum number
// of moves to the solved state of that pair; it is built by breadth-first
// search out from 0. Both are built once at startup, from the cube alone,
// so the solver ships no data files and starts the same way every run.
//
// Sizes: twist 2187, flip 2048, FRtoBR 11880, slice 495 (FRtoBR/24),
// URFtoDLF 20160, URtoDF 20160, URtoUL 1320, UBtoDF 1320, slice2 24, parity 2.

import { BASIC, Cube } from './cube.mjs';
import { COORD, cornerParity } from './coords.mjs';

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_FRtoBR = 11880;
export const N_SLICE1 = 495;
export const N_SLICE2 = 24;
export const N_URFtoDLF = 20160;
export const N_URtoDF = 20160;
export const N_URtoUL = 1320;
export const N_UBtoDF = 1320;
export const N_PARITY = 2;

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
export const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
export const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** Parity change of the corner permutation under each of the 18 moves. */
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

/**
 * The moves allowed after a move of face `last` (last = 6 means no move yet):
 * never the same face twice running, and two opposite faces only in the
 * order U D, R L, F B — so no U D U and no wasted back-and-forth.
 */
function allowedMoves(moves2) {
  return Array.from({ length: 7 }, (_, last) => {
    const out = [];
    const pool = moves2 || Array.from({ length: 18 }, (_, m) => m);
    for (const m of pool) {
      const face = (m / 3) | 0;
      if (last === 6 || (face !== last && face !== last - 3)) out.push(m);
    }
    return Int8Array.from(out);
  });
}
export const NEXT1 = allowedMoves(null);
export const NEXT2 = allowedMoves(MOVES2);

const T = {};

/** A move table: for every value of a coordinate, its value after each move. */
function moveTable(corners, coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube[apply](BASIC[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      cube[apply](BASIC[j]);
    }
  }
  return table;
}

/**
 * A pruning table: exact minimum depths from 0, filled by breadth-first
 * search. `next(i, m)` gives the neighbour of state i under move m.
 */
function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) {
        const j = next(i, m);
        if (table[j] === 255) {
          table[j] = depth + 1;
          done++;
        }
      }
    }
  }
  return table;
}

/** Builds every table once. */
export function initTables() {
  if (T.ready) return T;
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  T.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);

  // merge: the URtoDF coordinate of the cube that has the UR..UL edges of
  // one cube and the UB..DF edges of another. In G1 both indices are under
  // 336 (the 3 edges sit among the 8 U/D positions), so the table is 336x336.
  T.merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let clash = false;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            clash = true;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = clash ? -1 : COORD.URtoDF.get(b);
    }
  }

  const allMoves = Array.from({ length: 18 }, (_, m) => m);
  // Phase 1: (slice, twist) and (slice, flip). slice = FRtoBR / 24.
  T.sliceTwist = pruningTable(N_SLICE1 * N_TWIST, allMoves, (i, m) => {
    const slice = i % N_SLICE1;
    const twist = (i / N_SLICE1) | 0;
    return T.twist[twist * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceFlip = pruningTable(N_SLICE1 * N_FLIP, allMoves, (i, m) => {
    const slice = i % N_SLICE1;
    const flip = (i / N_SLICE1) | 0;
    return T.flip[flip * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  // Phase 2: (slice2, URFtoDLF, parity) and (slice2, URtoDF, parity).
  // In G1 the middle edges sit in the middle layer, so FRtoBR is just its
  // 0..23 Lehmer part and the slice2 transition reads straight from its table.
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.ready = true;
  return T;
}

export { PARITY_MOVE, cornerParity };
export const tables = () => T;
