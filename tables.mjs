// tables.mjs — the move tables and pruning tables of the two-phase search.
// A move table says where a coordinate goes under each of the 18 moves; it is
// built by applying real moves to a cube and reading the coordinate back.
// A pruning table says, for a pair of coordinates, the exact minimum number
// of moves to the solved state of that pair; it is built by breadth-first
// search out from 0. Both are built once at startup, from the cube alone,
// so the solver ships no data files and starts the same way every run.
//
// Phase 1 runs on symmetry-folded coordinates (sym.mjs): twist and flip are
// stored as (class, orient index) pairs — 324 twist classes and 336 flip
// classes under the 8 orientation symmetries — and the phase-1 heuristic is
// the max of three class tables: (twist class, flip), (twist class, slice)
// and (flip class, slice). Each is the exact distance of its pair, so the
// heuristic is admissible and roughly 1-2 moves tighter than the raw
// (slice, twist) / (slice, flip) tables it replaces.
//
// Sizes: twist 2187, flip 2048, FRtoBR 11880, slice 495 (FRtoBR/24),
// URFtoDLF 20160, URtoDF 20160, URtoUL 1320, UBtoDF 1320, slice2 24, parity 2.

import { BASIC, Cube } from './cube.mjs';
import { COORD, cornerParity } from './coords.mjs';
import { initSym } from './sym.mjs';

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

/**
 * A pruning table by frontier breadth-first search over a pair of raw
 * coordinates: `tableA`/`tableB` are move tables of sizes sizeA/sizeB.
 * Returns the exact distance of every pair to (0, 0), and its max depth.
 * The search state is the pair itself, which is closed under moves — so
 * this BFS is exact. (A BFS over symmetry classes instead would not be:
 * the successor of a class under a move depends on which conjugate of the
 * representative the cube is at, so a class-only BFS misses edges and
 * overestimates. The class tables below are filled from this raw BFS.)
 */
function pairBFS(tableA, sizeA, tableB, sizeB) {
  const size = sizeA * sizeB;
  const dist = new Uint8Array(size).fill(255);
  dist[0] = 0;
  let frontier = [0];
  let depth = 0;
  while (frontier.length > 0) {
    const nextFrontier = [];
    for (let fi = 0; fi < frontier.length; fi++) {
      const i = frontier[fi];
      const a = (i / sizeB) | 0, b = i % sizeB;
      const baseA = a * 18, baseB = b * 18;
      for (let m = 0; m < 18; m++) {
        const j = tableA[baseA + m] * sizeB + tableB[baseB + m];
        if (dist[j] === 255) {
          dist[j] = depth + 1;
          nextFrontier.push(j);
        }
      }
    }
    frontier = nextFrontier;
    depth++;
  }
  return { dist, maxDepth: depth - 1 };
}

/**
 * A symmetry move table: for every class of a coordinate, its (class,
 * orient index) after each of the 18 moves, packed as class * 8 + oi.
 * Built the same way as a raw move table — set the class representative,
 * apply the real move, read the coordinate back through Raw2Sym — so the
 * move is applied in the representative's frame.
 */
function symMoveTable(nClass, sym2raw, raw2sym, coord) {
  const table = new Int16Array(nClass * 18);
  for (let c = 0; c < nClass; c++) {
    const cc = new Cube();
    COORD[coord].set(cc, sym2raw[c]);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cc.cornerMultiply(BASIC[j]).edgeMultiply(BASIC[j]);
        table[c * 18 + j * 3 + k] = raw2sym[COORD[coord].get(cc)];
      }
      cc.cornerMultiply(BASIC[j]).edgeMultiply(BASIC[j]);
    }
  }
  return table;
}

/**
 * The meet-in-the-middle tail table: every G1 state within 6 moves of
 * solved, mapped to the exact moves that solve it. Built by breadth-first
 * search out from solved over the 10 G1 moves (respecting the phase-2 move
 * order). The key packs the phase-2 state; the value packs the tail moves
 * (from the state to solved) and their count: value = moves * 8 + len,
 * moves in base 32 (move i is the i-th tail move). 146,635 states; built
 * in ~0.1 s.
 */
function buildMitm(T) {
  const key = (e, c, s, p) => ((e * 20160 + c) * 24 + s) * 2 + p;
  // Inverse move: power 0 (quarter) <-> power 2, power 1 (half) <-> itself.
  const invMove = (m) => {
    const f = (m / 3) | 0, p = m % 3;
    return f * 3 + (p === 0 ? 2 : p === 2 ? 0 : 1);
  };
  const table = new Map();
  table.set(key(0, 0, 0, 0), 0); // solved: empty tail
  // Frontier entries carry the forward path from solved (packed 5 bits/move).
  let frontier = [{ e: 0, c: 0, s: 0, p: 0, last: 6, path: 0, len: 0 }];
  for (let depth = 0; depth < 6; depth++) {
    const next = [];
    for (const st of frontier) {
      for (const m of NEXT2[st.last]) {
        const e2 = T.URtoDF[st.e * 18 + m];
        const c2 = T.URFtoDLF[st.c * 18 + m];
        const s2 = T.FRtoBR[st.s * 18 + m];
        const p2 = PARITY_MOVE[st.p][m];
        const k = key(e2, c2, s2, p2);
        if (table.has(k)) continue;
        // Forward path to this state: st.path + m. The tail (state to
        // solved) is its inverse, in reverse order. Packed arithmetically
        // (not with bit shifts) so 6-move tails stay exact: value =
        // moves * 8 + len, moves in base 32.
        const fwd = st.path | (m << (5 * st.len));
        const len = st.len + 1;
        let moves = 0;
        for (let i = 0; i < len; i++) {
          const fm = (fwd >> (5 * (len - 1 - i))) & 31;
          moves += invMove(fm) * 32 ** i;
        }
        table.set(k, moves * 8 + len);
        next.push({ e: e2, c: c2, s: s2, p: p2, last: (m / 3) | 0, path: fwd, len });
      }
    }
    frontier = next;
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

  // Symmetry-folded phase-1 tables.
  const sym = initSym();
  T.sym = sym;
  T.nTwistClass = sym.nTwistClass;
  T.nFlipClass = sym.nFlipClass;
  T.twistMove = symMoveTable(sym.nTwistClass, sym.twistSym2Raw, sym.twistRaw2Sym, 'twist');
  T.flipMove = symMoveTable(sym.nFlipClass, sym.flipSym2Raw, sym.flipRaw2Sym, 'flip');
  // Raw slice move table (495 x 18), for the pair BFS below.
  const sliceMoveTable = new Int16Array(N_SLICE1 * 18);
  for (let s = 0; s < N_SLICE1; s++) {
    for (let m = 0; m < 18; m++) sliceMoveTable[s * 18 + m] = (T.FRtoBR[s * 24 * 18 + m] / 24) | 0;
  }
  T.sliceMove = sliceMoveTable;
  // The three class tables, filled from exact raw-pair BFS distances.
  // (twist class, flip): the exact distance to orient every corner and
  // edge. A cube with twist class c and flip f (in its representative's
  // frame) is a conjugate of the cube (rep[c], f), so it shares that
  // cube's distance — the table entry is the raw distance of (rep[c], f).
  const tfRaw = pairBFS(T.twist, N_TWIST, T.flip, N_FLIP);
  T.twistFlipPrun = new Uint8Array(sym.nTwistClass * N_FLIP);
  for (let c = 0; c < sym.nTwistClass; c++) {
    const rep = sym.twistSym2Raw[c];
    for (let f = 0; f < N_FLIP; f++) T.twistFlipPrun[c * N_FLIP + f] = tfRaw.dist[rep * N_FLIP + f];
  }
  T.twistFlipMax = tfRaw.maxDepth;
  // (twist class, slice) and (flip class, slice), the same way.
  const ttRaw = pairBFS(T.twist, N_TWIST, sliceMoveTable, N_SLICE1);
  T.sliceTwistPrun = new Uint8Array(sym.nTwistClass * N_SLICE1);
  for (let c = 0; c < sym.nTwistClass; c++) {
    const rep = sym.twistSym2Raw[c];
    for (let s = 0; s < N_SLICE1; s++) T.sliceTwistPrun[c * N_SLICE1 + s] = ttRaw.dist[rep * N_SLICE1 + s];
  }
  T.sliceTwistMax = ttRaw.maxDepth;
  const ffRaw = pairBFS(T.flip, N_FLIP, sliceMoveTable, N_SLICE1);
  T.sliceFlipPrun = new Uint8Array(sym.nFlipClass * N_SLICE1);
  for (let c = 0; c < sym.nFlipClass; c++) {
    const rep = sym.flipSym2Raw[c];
    for (let s = 0; s < N_SLICE1; s++) T.sliceFlipPrun[c * N_SLICE1 + s] = ffRaw.dist[rep * N_SLICE1 + s];
  }
  T.sliceFlipMax = ffRaw.maxDepth;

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

  // Meet-in-the-middle tail table for phase 2.
  T.mitm = buildMitm(T);
  T.ready = true;
  return T;
}

export { PARITY_MOVE, cornerParity };
export const tables = () => T;
