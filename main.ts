// main.ts — the entry. Reads every cube of the set, solves it six ways and
// writes the shortest answer.
//
// The run is deterministic: every view gets the same fixed node budget, the
// search counts nodes and never reads the clock, and the tables are built
// from the cube alone. Two executions write the same bytes.
//
// Budget: the wall is 60 seconds for the whole set of 10 cubes on 1 CPU.
// NODES_PER_VIEW is the fixed search budget of one view; the whole run spends
// at most 6 views x 10 cubes x NODES_PER_VIEW nodes, plus the one-time table
// build. Tune it by measuring the practice set: more nodes, shorter answers,
// slower run. If a cube ever comes back with no answer, the fallback solves
// it the plain way (first solution of at most 22 moves) so no instance is
// left unanswered.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { solve } from './search.mjs';
import { solveSixViews } from './views.mjs';

const NODES_PER_VIEW = 10000000;
const FALLBACK_NODES = 20000000;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

for (const id of readdirSync(I).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  let { moves } = solveSixViews(cube, NODES_PER_VIEW, 22);
  if (moves === null) {
    // Fallback: the plain first solution, so the instance is still answered.
    const r = solve(cube, { maxLength: 22, nodes: FALLBACK_NODES, first: true });
    moves = r.moves ?? [];
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
