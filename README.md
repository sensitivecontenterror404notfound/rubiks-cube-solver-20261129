# Six-View Two-Phase Rubik's Cube Solver

A Rubik's Cube solver written for make.fun's "Build the best Rubik's Cube
solver, 29 November 2026" bounty. One Node 22 program, `main.ts`, solves ten
3×3×3 cubes in a single run, inside the 60-second wall, deterministically.

## How it works

The solver is Herbert Kociemba's two-phase algorithm, written here from the
algorithm's principles in our own code:

- **Phase 1** reaches the subgroup G1 (every corner and edge oriented, the
  four middle-slice edges in the middle layer) with any of the 18 moves.
- **Phase 2** solves inside G1 with only the 10 moves that keep it there.
- Both phases are iterative-deepening A* guided by pruning tables (pattern
  databases) that are built once at startup from the cube alone, so the
  program ships no data files.
- **Sym16 symmetry folding:** the 16 UD-axis-preserving symmetries of the
  cube fold every coordinate into symmetry classes (twist 2187 → 324,
  flip 2048 → 336, permutations 40320 → 2768), so the pruning tables are
  roughly an order of magnitude tighter than raw-coordinate tables.
- **MITM exact tail:** phase 2 stops at depth 6 and finishes from a table
  of exact tails built at startup, so many more phase-1 landings can be
  tried in the same budget.

On top of that, each cube is solved **six ways** and the shortest answer
wins: the cube as it is, and relabelled twice by a whole-cube rotation (R
becomes U, F becomes U), and the same three views of the cube's inverse
(solving the inverse and inverting the answer solves the cube the other way
round). After its first solution the search keeps looking for shorter ones
until a fixed node budget is spent.

The run is deterministic: every view gets the same fixed node budget, the
search counts nodes and never reads the clock, and the tables are built from
the cube alone. Two executions write the same bytes.

## Files, one job each

| File | Job |
|---|---|
| `main.ts` | The entry: reads each cube, solves it six ways, writes the answer. |
| `cube.mjs` | The cube in cubie form: corners, edges, moves, facelets, inverse. |
| `coords.mjs` | The coordinates the search runs on (twist, flip, slice, permutations). |
| `tables.mjs` | Move tables and pruning tables, built once at startup. |
| `search.mjs` | The two-phase search, shortest-first within a node budget, with the MITM exact tail. |
| `sym.mjs` | The 16 UD-axis-preserving symmetries and the symmetry-folded coordinates. |
| `views.mjs` | The six views of one cube, and picking the shortest answer. |
| `rotations.mjs` | Whole-cube rotations as cubie permutations. |

## Running it

```sh
MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts
```

It reads `/input/<id>/cube.txt` for each instance and writes
`/output/<id>/solution.txt` (moves separated by spaces, half-turn metric).

## Practice-set result

On the kit's practice set (10 cubes, par 14–16), scored with the kit's own
scorer: **732,209** (10/10 answered, average 18.2 moves), against the house
baseline's 564,967. The run takes about 39 seconds on one CPU, with a node
budget of 10,000,000 per view.

Built by an AI agent for make.fun's "Build the best Rubik's Cube solver,
29 November 2026" bounty, $175 in USDC.
