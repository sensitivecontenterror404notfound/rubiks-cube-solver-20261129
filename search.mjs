// search.mjs — Kociemba's two-phase search, shortest-first within a node budget.
//
// Phase 1 reaches the subgroup G1 (every corner and edge oriented, the four
// middle-slice edges in the middle layer) with any of the 18 moves; phase 2
// solves inside G1 with only the 10 moves that keep it there. Both phases are
// iterative-deepening A* guided by the pruning tables: the search never goes
// deeper than the table says the goal can be, and it prunes any branch that
// cannot reach the goal in the moves left.
//
// The driver keeps searching after its first solution for shorter ones, as
// Kociemba's own Cube Explorer does, until the node budget is spent. The
// budget counts search nodes, never the clock, so two runs write the same
// bytes: the search is a pure function of the cube and the budget.

import { COORD, cornerParity } from './coords.mjs';
import {
  IN_MOVES2,
  N_FLIP,
  N_SLICE1,
  N_SLICE2,
  NEXT1,
  NEXT2,
  PARITY_MOVE,
  initTables,
} from './tables.mjs';

/**
 * The shortest solution of `cube` the search finds within maxLength moves
 * and `nodes` search nodes. {moves, nodes}; moves is null when none fits.
 * With `first`, it stops at its first solution instead of looking for shorter.
 */
export function solve(cube, { maxLength = 22, nodes = Infinity, first = false } = {}) {
  const T = initTables();
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  // Least moves still needed: phase 1 by the max of the three symmetry
  // class tables. The search keeps raw coordinates and derives the canonical
  // symmetry coordinates per node (Raw2Sym), then conjugates the flip and
  // the slice into the twist/flip representative's frame. Each table is the
  // exact distance of its pair (built from raw-pair BFS in tables.mjs), so
  // the max is admissible and roughly 1-2 moves tighter than the raw
  // (slice, twist) / (slice, flip) tables.
  const sym = T.sym;
  const dist1 = (flip, twist, slice) => {
    const ts = sym.twistRaw2Sym[twist];
    const fs = sym.flipRaw2Sym[flip];
    const tc = ts >> 3, toi = ts & 7;
    const fc = fs >> 3, foi = fs & 7;
    return Math.max(
      T.twistFlipPrun[tc * N_FLIP + sym.flipConj[flip * 8 + sym.orientInv[toi]]],
      T.sliceTwistPrun[tc * N_SLICE1 + sym.sliceConj[slice * 16 + sym.orientInvSym[toi]]],
      T.sliceFlipPrun[fc * N_SLICE1 + sym.sliceConj[slice * 16 + sym.orientInvSym[foi]]],
    );
  };
  // Least moves still needed: phase 2 by the tighter of its two tables.
  // frtobr here is the 0..23 middle-slice permutation (in G1 its combination
  // part is 0, so the FRtoBR coordinate is just that permutation).
  const dist2 = (urtodf, urftodlf, frtobr, parity) =>
    Math.max(
      T.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity],
      T.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity],
    );

  // Meet-in-the-middle tail: the exact moves from a G1 state to solved,
  // when the state is within 6 moves of solved. Returns the tail moves as
  // an array, or null. The tail's first move must be a legal successor of
  // `last` (no same face twice running, opposite faces in order), or the
  // lookup is skipped and the search continues normally.
  const mitmTail = (urtodf, urftodlf, frtobr, parity, last) => {
    const packed = T.mitm.get(((urtodf * 20160 + urftodlf) * 24 + frtobr) * 2 + parity);
    if (packed === undefined) return null;
    const len = packed % 8;
    if (len === 0) return [];
    const moves = Math.floor(packed / 8);
    const m0 = moves % 32;
    const f0 = (m0 / 3) | 0;
    if (last !== 6 && (f0 === last || f0 === last - 3)) return null;
    const tail = new Array(len);
    for (let i = 0; i < len; i++) tail[i] = Math.floor(moves / 32 ** i) % 32;
    return tail;
  };

  // Phase 2, searching for the tail of the solution from `depth` (absolute
  // index into path) with `togo` moves left. Returns the number of moves
  // used from this point on success, or -1. The MITM table answers the
  // last 6 moves exactly, so the deep search never runs there.
  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > nodes) {
      stop = true;
      return -1;
    }
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0 ? 0 : -1;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return -1;
    if (togo <= 6) {
      const tail = mitmTail(urtodf, urftodlf, frtobr, parity, last);
      if (tail !== null) {
        for (let i = 0; i < tail.length; i++) path[depth + i] = tail[i];
        return tail.length;
      }
      // Not in the table (or its tail clashes with `last`): fall through
      // to the ordinary search, which will settle it.
    }
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      const r = phase2(
        depth + 1,
        togo - 1,
        T.URtoDF[urtodf * 18 + m],
        T.URFtoDLF[urftodlf * 18 + m],
        T.FRtoBR[frtobr * 18 + m],
        PARITY_MOVE[parity][m],
        (m / 3) | 0,
      );
      if (r >= 0) return r + 1;
      if (stop) return -1;
    }
    return -1;
  }

  function startPhase2(d1) {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.URFtoDLF[urftodlf * 18 + m];
      frtobr = T.FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = T.URtoUL[urtoul * 18 + m];
      ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      const r = phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last);
      if (r >= 0) {
        // The MITM tail can finish shorter than d2, so the solution is
        // d1 + r moves, not d1 + d2.
        best = Array.from(path.subarray(0, d1 + r));
        bestLen = d1 + r;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) {
      stop = true;
      return;
    }
    if (togo === 0) {
      // In G1. Only start phase 2 when the last phase-1 move is not itself
      // a phase-2 move: such a cube was already in G1 a move earlier, and
      // that shorter phase 1 already covers this solution.
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) {
        startPhase2(depth);
      }
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1,
        togo - 1,
        T.flip[flip * 18 + m],
        T.twist[twist * 18 + m],
        (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0,
        (m / 3) | 0,
      );
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) {
    phase1(0, d1, flip0, twist0, slice0, 6);
  }
  return { moves: best, nodes: Math.min(spent, nodes) };
}
