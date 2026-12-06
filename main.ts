// makefun anchor 6af3302ccd134a1145380f6003ae412b37894476 round 34571282
// Rubik's Cube solver for make.fun's rubiks-cube-solver-01-run-20261206.
// A two-phase solver in the style of Kociemba, written from scratch for this
// entry. It reads each scrambled cube from $MAKEFUN_INPUT_DIR/<id>/cube.txt
// and writes the shortest solution it finds within a fixed node budget to
// $MAKEFUN_OUTPUT_DIR/<id>/solution.txt. The search is budgeted in nodes,
// never in wall-clock time, so two runs answer byte for byte alike.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';

// ---------------------------------------------------------------- the cube
// Corners: 0 URF, 1 UFL, 2 ULB, 3 UBR, 4 DFR, 5 DLF, 6 DBL, 7 DRB.
// Edges: 0 UR, 1 UF, 2 UL, 3 UB, 4 DR, 5 DF, 6 DL, 7 DB, 8 FR, 9 FL, 10 BL, 11 BR.
// A facelet index is face * 9 + (n - 1) with faces U R F D L B and n 1..9,
// read row by row as the face is seen from outside with U up. The solved cube
// is U*9 + R*9 + F*9 + D*9 + L*9 + B*9.
const CORNER_SPOTS: number[][] = [
  [8, 9, 20], // URF: U9 R1 F3
  [6, 18, 38], // UFL: U7 F1 L3
  [0, 36, 47], // ULB: U1 L1 B3
  [2, 45, 11], // UBR: U3 B1 R3
  [29, 26, 15], // DFR: D3 F9 R7
  [27, 44, 24], // DLF: D1 L9 F7
  [33, 53, 42], // DBL: D7 B9 L7
  [35, 17, 51], // DRB: D9 R9 B7
];
const EDGE_SPOTS: number[][] = [
  [5, 10], // UR: U6 R2
  [7, 19], // UF: U8 F2
  [3, 37], // UL: U4 L2
  [1, 46], // UB: U2 B2
  [32, 16], // DR: D6 R8
  [28, 25], // DF: D2 F8
  [30, 43], // DL: D4 L8
  [34, 52], // DB: D8 B8
  [23, 12], // FR: F6 R4
  [21, 41], // FL: F4 L6
  [50, 39], // BL: B6 L4
  [48, 14], // BR: B4 R6
];
const CORNER_NAMES = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_NAMES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// One quarter turn of a face, clockwise as seen looking at that face.
// corners: the four corner positions in the order their cubies travel, with
// the corner-twist added at each destination (indexed by position).
// edges: the same for the four edge positions, with the edge-flip added.
const FACE_TURNS = [
  { corners: [0, 1, 2, 3], twist: [0, 0, 0, 0, 0, 0, 0, 0], edges: [0, 1, 2, 3], flip: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { corners: [0, 3, 7, 4], twist: [2, 0, 0, 1, 1, 0, 0, 2], edges: [0, 11, 4, 8], flip: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { corners: [0, 4, 5, 1], twist: [1, 2, 0, 0, 2, 1, 0, 0], edges: [9, 1, 8, 5], flip: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { corners: [5, 4, 7, 6], twist: [0, 0, 0, 0, 0, 0, 0, 0], edges: [5, 4, 7, 6], flip: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { corners: [2, 1, 5, 6], twist: [0, 1, 2, 0, 0, 2, 1, 0], edges: [10, 2, 9, 6], flip: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { corners: [3, 2, 6, 7], twist: [0, 0, 1, 2, 0, 0, 2, 1], edges: [11, 3, 10, 7], flip: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

type CubeState = { cp: number[]; co: number[]; ep: number[]; eo: number[] };

function solvedCube(): CubeState {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

// Applies one quarter turn of face f to the cube in place. Positions the
// turn does not touch keep their cubies; a -1 entry (an untracked cubie in
// a coordinate scratch cube) travels as -1, orientations stay numeric.
function quarterTurn(c: CubeState, f: number): void {
  const t = FACE_TURNS[f];
  const cp = c.cp.slice();
  const co = c.co.slice();
  const ep = c.ep.slice();
  const eo = c.eo.slice();
  for (let i = 0; i < 4; i++) {
    const from = t.corners[i];
    const to = t.corners[(i + 1) % 4];
    cp[to] = c.cp[from];
    co[to] = (c.co[from] + t.twist[to]) % 3;
  }
  for (let i = 0; i < 4; i++) {
    const from = t.edges[i];
    const to = t.edges[(i + 1) % 4];
    ep[to] = c.ep[from];
    eo[to] = (c.eo[from] + t.flip[to]) % 2;
  }
  c.cp = cp;
  c.co = co;
  c.ep = ep;
  c.eo = eo;
}

// Move numbers are face * 3 + power: 0 a quarter turn, 1 a half turn,
// 2 a counter-clockwise quarter turn.
function applyMove(c: CubeState, m: number): void {
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) quarterTurn(c, (m / 3) | 0);
}

function applyMoves(c: CubeState, moves: number[]): void {
  for (const m of moves) applyMove(c, m);
}

function isSolved(c: CubeState): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// The cube a 54-letter facelet string names, or null when it names no cube
// a real cube can be in. A corner's orientation is the index of its U/D
// facelet among its three spots; an edge is flipped when its two facelets
// read in the reverse order of its colour pair.
function parseFacelets(s: string): CubeState | null {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCube();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_SPOTS[i][ori]] !== 'U' && s[CORNER_SPOTS[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const first = s[CORNER_SPOTS[i][ori]];
    const second = s[CORNER_SPOTS[i][(ori + 1) % 3]];
    const third = s[CORNER_SPOTS[i][(ori + 2) % 3]];
    const j = CORNER_NAMES.findIndex((name) => name[0] === first && name[1] === second && name[2] === third);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_SPOTS[i][0]];
    const b = s[EDGE_SPOTS[i][1]];
    let j = EDGE_NAMES.findIndex((name) => name[0] === a && name[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_NAMES.findIndex((name) => name[0] === b && name[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}

// ---------------------------------------------------------------- coordinates
// A coordinate ranks a small piece of the cube state as one integer, so a
// whole search state is a handful of integers and every move is a table
// lookup. Two shapes are used:
//  * an orientation coordinate: the orientations of the first n-1 cubies,
//    read as a base-3 (corners) or base-2 (edges) number;
//  * a placement coordinate: which positions a chosen set of cubies sits on
//    (combinadic rank of the sorted position list) times k! plus the Lehmer
//    rank of their order. The placement coordinate only tracks its set; a
//    scratch cube holds -1 for every cubie outside the set.
function binom(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
}

function factorial(n: number): number {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

// Rank of the sorted position list p[0..k-1]: sum of C(p[j], j+1).
function combRank(positions: number[]): number {
  let r = 0;
  for (let j = 0; j < positions.length; j++) r += binom(positions[j], j + 1);
  return r;
}

// The inverse: the unique sorted list of k positions with the given rank.
function combUnrank(rank: number, k: number): number[] {
  const out = new Array<number>(k);
  for (let j = k - 1; j >= 0; j--) {
    let p = 0;
    while (binom(p + 1, j + 1) <= rank) p++;
    out[j] = p;
    rank -= binom(p, j + 1);
  }
  return out;
}

// Lehmer rank of `order`, a permutation of the sorted list `items`.
function lehmerRank(order: number[], items: number[]): number {
  const rest = items.slice();
  let r = 0;
  const k = order.length;
  for (let j = 0; j < k; j++) {
    const idx = rest.indexOf(order[j]);
    r = r * (k - j) + idx;
    rest.splice(idx, 1);
  }
  return r;
}

// The inverse: the permutation of `items` with the given Lehmer rank.
function lehmerUnrank(rank: number, items: number[]): number[] {
  const rest = items.slice();
  const out = new Array<number>(items.length);
  const k = items.length;
  for (let j = 0; j < k; j++) {
    const f = factorial(k - 1 - j);
    const idx = (rank / f) | 0;
    rank %= f;
    out[j] = rest[idx];
    rest.splice(idx, 1);
  }
  return out;
}

// Rank of a placement coordinate: positions of `items` in `perm` (ascending)
// give the combinadic part, the cubies in that order give the Lehmer part.
function placementRank(perm: number[], items: number[]): number {
  const positions: number[] = [];
  const order: number[] = [];
  for (let i = 0; i < perm.length; i++) {
    if (items.includes(perm[i])) {
      positions.push(i);
      order.push(perm[i]);
    }
  }
  return combRank(positions) * factorial(items.length) + lehmerRank(order, items);
}

// Writes a placement coordinate into a scratch permutation: every position
// not holding a tracked cubie is -1.
function placementSet(rank: number, items: number[], perm: number[]): void {
  const k = items.length;
  const f = factorial(k);
  const comb = (rank / f) | 0;
  const leh = rank % f;
  const positions = combUnrank(comb, k);
  const order = lehmerUnrank(leh, items);
  for (let i = 0; i < perm.length; i++) perm[i] = -1;
  for (let j = 0; j < k; j++) perm[positions[j]] = order[j];
}

// Corner twist: base-3 number of co[0..6]; co[7] follows from the sum rule.
function twistOf(c: CubeState): number {
  let r = 0;
  for (let i = 0; i < 7; i++) r = r * 3 + c.co[i];
  return r;
}
function twistSet(c: CubeState, v: number): void {
  let s = 0;
  for (let i = 6; i >= 0; i--) {
    c.co[i] = v % 3;
    s += c.co[i];
    v = (v / 3) | 0;
  }
  c.co[7] = (3 - (s % 3)) % 3;
}

// Edge flip: base-2 number of eo[0..10]; eo[11] follows from the parity rule.
function flipOf(c: CubeState): number {
  let r = 0;
  for (let i = 0; i < 11; i++) r = r * 2 + c.eo[i];
  return r;
}
function flipSet(c: CubeState, v: number): void {
  let s = 0;
  for (let i = 10; i >= 0; i--) {
    c.eo[i] = v % 2;
    s += c.eo[i];
    v = (v / 2) | 0;
  }
  c.eo[11] = s % 2;
}

// The four slice edges FR FL BL BR are items 8..11 of the edge permutation.
// Their combination rank runs 0..494; the phase-1 slice coordinate is that
// rank counted down from the top, so 0 means the slice edges sit on the
// slice positions themselves, which is exactly the phase-2 subgroup.
const SLICE_ITEMS = [8, 9, 10, 11];
const FRTOBR = (c: CubeState): number => placementRank(c.ep, SLICE_ITEMS);
const SLICE_OF = (c: CubeState): number => 494 - ((FRTOBR(c) / 24) | 0);

// In phase 2 the slice edges sit on the slice positions, so their
// combination rank is the top value 494 and the FRtoBR value is
// 494 * 24 + the permutation of the four slice edges among themselves.
// That permutation (0..23) is the phase-2 slice coordinate.
const FRTOBR_SLICE_BASE = 494 * 24;

// Corner parity: a quarter turn is one 4-cycle, an odd permutation, so it
// flips parity; a half turn does not.
function cornerParity(c: CubeState): number {
  let inv = 0;
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if (c.cp[i] > c.cp[j]) inv++;
  return inv % 2;
}

// ---------------------------------------------------------------- tables
// A move table maps (coordinate, move) to the coordinate after the move. It
// is built by setting a scratch cube to each coordinate value, turning once,
// and reading the coordinate back.
function buildMoveTable(
  size: number,
  set: (c: CubeState, v: number) => void,
  get: (c: CubeState) => number,
): Int32Array {
  const table = new Int32Array(size * 18);
  for (let v = 0; v < size; v++) {
    for (let m = 0; m < 18; m++) {
      const d = solvedCube();
      set(d, v);
      applyMove(d, m);
      table[v * 18 + m] = get(d);
    }
  }
  return table;
}

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_FRTOBR = 11880;
const N_SLICE1 = 495;
const N_URFTODLF = 20160;
const N_URTODF = 20160;
const N_URTOUL = 1320;
const N_UBTODF = 1320;
const N_SLICE2 = 24;

type Tables = {
  twistMove: Int32Array;
  flipMove: Int32Array;
  frtobrMove: Int32Array;
  urftodlfMove: Int32Array;
  urtodfMove: Int32Array;
  urtoulMove: Int32Array;
  ubtodfMove: Int32Array;
  merge: Int16Array;
  sliceTwist: Uint8Array;
  sliceFlip: Uint8Array;
  sliceUrftodlfParity: Uint8Array;
  sliceUrtodfParity: Uint8Array;
};

// The slice coordinate after a move depends only on which positions hold
// slice edges, not on which slice edge sits where, so the FRtoBR move table
// is read at the value with permutation 0. The coordinate is counted down
// from 494 (see SLICE_OF), so the table's combination rank is translated
// both ways.
function sliceAfter(T: Tables, slice: number, m: number): number {
  const comb = 494 - slice;
  const nextComb = (T.frtobrMove[comb * 24 * 18 + m] / 24) | 0;
  return 494 - nextComb;
}

// Breadth-first distances from 0 over a coordinate graph. A queue walk is
// enough: every entry is settled the first time it is reached.
function bfsDist(size: number, moves: number[], next: (i: number, m: number) => number): Uint8Array {
  const dist = new Uint8Array(size).fill(255);
  dist[0] = 0;
  const queue = [0];
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const d = dist[i];
    for (const m of moves) {
      const j = next(i, m);
      if (dist[j] === 255) {
        dist[j] = d + 1;
        queue.push(j);
      }
    }
  }
  return dist;
}

function buildTables(): Tables {
  const twistMove = buildMoveTable(N_TWIST, twistSet, twistOf);
  const flipMove = buildMoveTable(N_FLIP, flipSet, flipOf);
  const frtobrMove = buildMoveTable(N_FRTOBR, (c, v) => placementSet(v, SLICE_ITEMS, c.ep), FRTOBR);
  const urftodlfMove = buildMoveTable(
    N_URFTODLF,
    (c, v) => placementSet(v, [0, 1, 2, 3, 4, 5], c.cp),
    (c) => placementRank(c.cp, [0, 1, 2, 3, 4, 5]),
  );
  const urtodfMove = buildMoveTable(
    N_URTODF,
    (c, v) => placementSet(v, [0, 1, 2, 3, 4, 5], c.ep),
    (c) => placementRank(c.ep, [0, 1, 2, 3, 4, 5]),
  );
  const urtoulMove = buildMoveTable(
    N_URTOUL,
    (c, v) => placementSet(v, [0, 1, 2], c.ep),
    (c) => placementRank(c.ep, [0, 1, 2]),
  );
  const ubtodfMove = buildMoveTable(
    N_UBTODF,
    (c, v) => placementSet(v, [3, 4, 5], c.ep),
    (c) => placementRank(c.ep, [3, 4, 5]),
  );

  // Merging the two 3-edge coordinates gives the 6-edge coordinate: place
  // edges 0..2 from one cube and edges 3..5 from another, then read the
  // combined rank. A -1 marks a pair of coordinates that cannot occur
  // together in phase 2.
  const merge = new Int16Array(336 * 336);
  for (let x = 0; x < 336; x++) {
    const a = solvedCube();
    placementSet(x, [0, 1, 2], a.ep);
    for (let y = 0; y < 336; y++) {
      const b = solvedCube();
      placementSet(y, [3, 4, 5], b.ep);
      let bad = false;
      for (let i = 0; i < 12; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            bad = true;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      merge[x * 336 + y] = bad ? -1 : placementRank(b.ep, [0, 1, 2, 3, 4, 5]);
    }
  }

  const T: Tables = {
    twistMove,
    flipMove,
    frtobrMove,
    urftodlfMove,
    urtodfMove,
    urtoulMove,
    ubtodfMove,
    merge,
    sliceTwist: new Uint8Array(0),
    sliceFlip: new Uint8Array(0),
    sliceUrftodlfParity: new Uint8Array(0),
    sliceUrtodfParity: new Uint8Array(0),
  };

  const ALL_MOVES = Array.from({ length: 18 }, (_, i) => i);
  // Phase-1 pruning: how far a (slice, twist) or (slice, flip) state is from
  // the phase-2 subgroup. Indexed [coordinate * 495 + slice].
  T.sliceTwist = bfsDist(N_TWIST * N_SLICE1, ALL_MOVES, (i, m) => {
    const twist = (i / N_SLICE1) | 0;
    const slice = i % N_SLICE1;
    return twistMove[twist * 18 + m] * N_SLICE1 + sliceAfter(T, slice, m);
  });
  T.sliceFlip = bfsDist(N_FLIP * N_SLICE1, ALL_MOVES, (i, m) => {
    const flip = (i / N_SLICE1) | 0;
    const slice = i % N_SLICE1;
    return flipMove[flip * 18 + m] * N_SLICE1 + sliceAfter(T, slice, m);
  });

  // Phase-2 pruning: (coordinate, slice permutation, parity). A phase-2 move
  // keeps the slice edges on the slice, so the FRtoBR value stays in
  // 494*24..494*24+23 and the slice permutation is the value minus the base.
  const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
  const parityAfter = (p: number, m: number): number => p ^ (m % 3 === 1 ? 0 : 1);
  const slice2After = (s: number, m: number): number =>
    frtobrMove[(FRTOBR_SLICE_BASE + s) * 18 + m] - FRTOBR_SLICE_BASE;
  T.sliceUrftodlfParity = bfsDist(N_URFTODLF * N_SLICE2 * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (
      (urftodlfMove[c * 18 + m] * N_SLICE2 + slice2After(slice, m)) * 2 + parityAfter(parity, m)
    );
  });
  T.sliceUrtodfParity = bfsDist(N_URTODF * N_SLICE2 * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (urtodfMove[c * 18 + m] * N_SLICE2 + slice2After(slice, m)) * 2 + parityAfter(parity, m);
  });

  return T;
}

// ---------------------------------------------------------------- search
// Moves a face may follow: never the same face twice, and an opposite face
// only in the order U before D, R before L, F before B. A move list is built
// per previous face (6 means "no previous move").
function nextMoves(allowed: number[], last: number): number[] {
  const out: number[] = [];
  for (const m of allowed) {
    const face = (m / 3) | 0;
    if (last === 6 || (face !== last && face !== last - 3)) out.push(m);
  }
  return out;
}

const ALL18 = Array.from({ length: 18 }, (_, i) => i);
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const NEXT1: number[][] = Array.from({ length: 7 }, (_, last) => nextMoves(ALL18, last));
const NEXT2: number[][] = Array.from({ length: 7 }, (_, last) => nextMoves(MOVES2, last));
const IN_MOVES2 = new Set(MOVES2);

type Solver = {
  T: Tables;
  nodes: number;
  nodeLimit: number;
  stop: boolean;
  first: boolean;
  best: number[] | null;
  bestLen: number;
  path: number[];
  // start coordinates of the cube being solved
  flip0: number;
  twist0: number;
  slice0: number;
  frtobr0: number;
  parity0: number;
  urftodlf0: number;
  urtoul0: number;
  ubtodf0: number;
};

function dist1(s: Solver, flip: number, twist: number, slice: number): number {
  const dFlip = s.T.sliceFlip[flip * N_SLICE1 + slice];
  const dTwist = s.T.sliceTwist[twist * N_SLICE1 + slice];
  return dFlip > dTwist ? dFlip : dTwist;
}

function dist2(s: Solver, urtodf: number, urftodlf: number, frtobr: number, parity: number): number {
  const slice = frtobr - FRTOBR_SLICE_BASE;
  const a = s.T.sliceUrtodfParity[(urtodf * N_SLICE2 + slice) * 2 + parity];
  const b = s.T.sliceUrftodlfParity[(urftodlf * N_SLICE2 + slice) * 2 + parity];
  return a > b ? a : b;
}

function phase2(s: Solver, depth: number, togo: number, urtodf: number, urftodlf: number, frtobr: number, parity: number, last: number): boolean {
  if (s.stop) return false;
  s.nodes++;
  if (s.nodes > s.nodeLimit) {
    s.stop = true;
    return false;
  }
  if (togo === 0) return dist2(s, urtodf, urftodlf, frtobr, parity) === 0;
  if (dist2(s, urtodf, urftodlf, frtobr, parity) > togo) return false;
  for (const m of NEXT2[last]) {
    s.path[depth] = m;
    const ok = phase2(
      s,
      depth + 1,
      togo - 1,
      s.T.urtodfMove[urtodf * 18 + m],
      s.T.urftodlfMove[urftodlf * 18 + m],
      s.T.frtobrMove[frtobr * 18 + m],
      parity ^ (m % 3 === 1 ? 0 : 1),
      (m / 3) | 0,
    );
    if (ok) return true;
    if (s.stop) return false;
  }
  return false;
}

function startPhase2(s: Solver, d1: number): void {
  // Walk the phase-1 path through the coordinate tables to get the phase-2
  // start state. The 6-edge coordinate comes from merging the two 3-edge
  // coordinates; a phase-1 end state always merges cleanly.
  let urftodlf = s.urftodlf0;
  let frtobr = s.frtobr0;
  let parity = s.parity0;
  let urtoul = s.urtoul0;
  let ubtodf = s.ubtodf0;
  let last = 6;
  for (let i = 0; i < d1; i++) {
    const m = s.path[i];
    urftodlf = s.T.urftodlfMove[urftodlf * 18 + m];
    frtobr = s.T.frtobrMove[frtobr * 18 + m];
    parity ^= m % 3 === 1 ? 0 : 1;
    urtoul = s.T.urtoulMove[urtoul * 18 + m];
    ubtodf = s.T.ubtodfMove[ubtodf * 18 + m];
    last = (m / 3) | 0;
  }
  const urtodf = s.T.merge[urtoul * 336 + ubtodf];
  if (urtodf < 0) return;
  const d2min = dist2(s, urtodf, urftodlf, frtobr, parity);
  for (let d2 = d2min; d1 + d2 < s.bestLen; d2++) {
    const ok = phase2(s, d1, d2, urtodf, urftodlf, frtobr, parity, last);
    if (ok || s.stop) {
      if (ok) {
        s.best = s.path.slice(0, d1 + d2);
        s.bestLen = d1 + d2;
        if (s.first) s.stop = true;
      }
      return;
    }
  }
}

function phase1(s: Solver, depth: number, togo: number, flip: number, twist: number, slice: number, last: number): void {
  if (s.stop) return;
  s.nodes++;
  if (s.nodes > s.nodeLimit) {
    s.stop = true;
    return;
  }
  if (togo === 0) {
    if (dist1(s, flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2.has(s.path[depth - 1]))) {
      startPhase2(s, depth);
    }
    return;
  }
  if (dist1(s, flip, twist, slice) > togo) return;
  for (const m of NEXT1[last]) {
    s.path[depth] = m;
    phase1(
      s,
      depth + 1,
      togo - 1,
      s.T.flipMove[flip * 18 + m],
      s.T.twistMove[twist * 18 + m],
      sliceAfter(s.T, slice, m),
      (m / 3) | 0,
    );
    if (s.stop) return;
  }
}

// Searches for a solution of at most maxLen moves. With first=true it stops
// at the first solution found; otherwise it keeps searching until the node
// budget is spent, keeping the shortest solution seen. Returns the moves, or
// null when the budget ran out before any solution was found.
function solveCube(T: Tables, c: CubeState, maxLen: number, nodeLimit: number, first: boolean): { moves: number[] | null; nodes: number } {
  const s: Solver = {
    T,
    nodes: 0,
    nodeLimit,
    stop: false,
    first,
    best: null,
    bestLen: maxLen + 1,
    path: new Array<number>(maxLen),
    flip0: flipOf(c),
    twist0: twistOf(c),
    slice0: SLICE_OF(c),
    frtobr0: FRTOBR(c),
    parity0: cornerParity(c),
    urftodlf0: placementRank(c.cp, [0, 1, 2, 3, 4, 5]),
    urtoul0: placementRank(c.ep, [0, 1, 2]),
    ubtodf0: placementRank(c.ep, [3, 4, 5]),
  };
  for (let d1 = 0; d1 < s.bestLen && !s.stop; d1++) {
    phase1(s, 0, d1, s.flip0, s.twist0, s.slice0, 6);
  }
  return { moves: s.best, nodes: s.nodes };
}

// ---------------------------------------------------------------- driver
// Per-cube node budgets, fixed numbers so the run is deterministic. The
// first call finds any solution up to 22 moves; the second spends the rest
// of the budget looking for a shorter one. Measured on the practice set
// (FIRST 3M + IMPROVE 30M per cube): score 667,388/1,000,000, 10/10 solved,
// whole run about 19 s, well inside the 60 s wall. A first solution takes
// up to about a million nodes; the tables take a few seconds to build once.
const FIRST_NODES = 3_000_000;
const IMPROVE_NODES = 30_000_000;

function main(): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? 'input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? 'output';
  const T = buildTables();
  const ids = readdirSync(inputDir).sort();
  for (const id of ids) {
    const inFile = join(inputDir, id, 'cube.txt');
    const outDir = join(outputDir, id);
    const outFile = join(outDir, 'solution.txt');
    let cube: CubeState | null = null;
    try {
      cube = parseFacelets(readFileSync(inFile, 'utf8').trim());
    } catch {
      cube = null;
    }
    let moves: number[] | null = null;
    if (cube !== null) {
      const first = solveCube(T, cube, 22, FIRST_NODES, true);
      if (first.moves !== null) {
        moves = first.moves;
        const better = solveCube(T, cube, moves.length - 1, IMPROVE_NODES, false);
        if (better.moves !== null) moves = better.moves;
      }
    }
    mkdirSync(outDir, { recursive: true });
    writeFileSync(outFile, (moves ?? []).map(moveName).join(' ') + '\n', 'utf8');
  }
}

main();
