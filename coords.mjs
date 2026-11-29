// coords.mjs — the coordinates Kociemba's two-phase search runs on.
// Each coordinate is a single number that names part of a cube's state:
//   twist  0..2186  corner orientations (3^7; the 8th follows from the sum)
//   flip   0..2047  edge orientations (2^11; the 12th follows from the sum)
//   slice  0..494   where the 4 middle-slice edges sit (FRtoBR / 24)
//   URFtoDLF, URtoDF, URtoUL, UBtoDF, FRtoBR — permutation indices of a
//   chosen set of cubies: which positions they occupy (a combination) and
//   in what order (a Lehmer code), packed as a * (n!) + b.
// A coordinate's get() reads it from a cube; set() writes it into one.
// The two together let the move tables be built by applying real moves.

import { Cube } from './cube.mjs';

const Cnk = (n, k) => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};

const factorial = (n) => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};

const rotateLeft = (a, l, r) => {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
};
const rotateRight = (a, l, r) => {
  const t = a[r];
  for (let i = r; i > l; i--) a[i] = a[i - 1];
  a[l] = t;
};

/**
 * A permutation index for the cubies start..end of the corners (corners=true)
 * or the edges. fromEnd flips which end the combination counts from (used for
 * the FR..BR edges). The index packs the combination a and the Lehmer code b:
 * index = a * (n+1)! + b, where n = end - start.
 */
export function permutationIndex(corners, start, end, fromEnd = false) {
  const n = end - start; // our cubies are start..end, count n+1
  const factN = factorial(n + 1);
  const top = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array(n + 1).fill(0);

  return {
    set(cube, index) {
      for (let i = 0; i <= n; i++) our[i] = i + start;
      let b = index % factN;
      let a = (index / factN) | 0;
      const perm = cube[name];
      for (let i = 0; i <= top; i++) perm[i] = -1;
      // b, read as a Lehmer code, orders our cubies.
      for (let j = 1; j <= n; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) {
          rotateRight(our, 0, j);
          k--;
        }
      }
      // a, read through binomial coefficients, places them.
      let x = n;
      if (fromEnd) {
        for (let j = 0; j <= top; j++) {
          const c = Cnk(top - j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[n - x];
            a -= c;
            x--;
          }
        }
      } else {
        for (let j = top; j >= 0; j--) {
          const c = Cnk(j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[x];
            a -= c;
            x--;
          }
        }
      }
      return cube;
    },

    get(cube) {
      const perm = cube[name];
      for (let i = 0; i <= n; i++) our[i] = -1;
      let a = 0;
      let b = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = top; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(top - j, x + 1);
            our[n - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= top; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(j, x + 1);
            our[x] = perm[j];
            x++;
          }
        }
      }
      for (let j = n; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) {
          rotateLeft(our, 0, j);
          k++;
        }
        b = (j + 1) * b + k;
      }
      return a * factN + b;
    },
  };
}

export const COORD = {
  twist: {
    set(cube, twist) {
      let parity = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = twist % 3;
        twist = (twist / 3) | 0;
        cube.co[i] = ori;
        parity += ori;
      }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
      return v;
    },
  },
  flip: {
    set(cube, flip) {
      let parity = 0;
      for (let i = 10; i >= 0; i--) {
        const ori = flip % 2;
        flip = (flip / 2) | 0;
        cube.eo[i] = ori;
        parity += ori;
      }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
      return v;
    },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

/** Parity of the corner permutation: 0 even, 1 odd. */
export const cornerParity = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};
