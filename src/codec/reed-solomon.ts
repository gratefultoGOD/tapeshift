/**
 * Systematic Reed-Solomon codes over GF(2^8): encoder plus errors-and-erasures decoder
 * (Berlekamp-Massey with Forney syndromes, Chien search, Forney algorithm).
 *
 * Conventions match `reedsolo` 1.7.0: fcr = 0, generator = 2, parity appended after the message,
 * codeword length n <= 255 (shorter codewords are shortened codes). Verified against reedsolo vectors in
 * reed-solomon.test.ts.
 */
import { TapeShiftError } from './errors';
import {
  FIELD_CHARAC,
  gfDiv,
  gfInverse,
  gfMul,
  gfPow,
  polyAdd,
  polyDiv,
  polyEval,
  polyMul,
  polyScale,
} from './gf256';

const GENERATOR = 2;
const FCR = 0;

const generatorCache = new Map<number, number[]>();

export function rsGeneratorPoly(nsym: number): number[] {
  const cached = generatorCache.get(nsym);
  if (cached) return cached;
  let g = [1];
  for (let i = 0; i < nsym; i++) g = polyMul(g, [1, gfPow(GENERATOR, i + FCR)]);
  generatorCache.set(nsym, g);
  return g;
}

/** Returns message || parity (nsym bytes). */
export function rsEncode(msg: Uint8Array, nsym: number): Uint8Array {
  if (nsym < 1 || msg.length + nsym > FIELD_CHARAC) {
    throw new RangeError(`RS codeword too long: ${msg.length} + ${nsym} > ${FIELD_CHARAC}`);
  }
  const gen = rsGeneratorPoly(nsym);
  const out = new Uint8Array(msg.length + nsym);
  out.set(msg);
  for (let i = 0; i < msg.length; i++) {
    const coef = out[i]!;
    if (coef === 0) continue;
    for (let j = 1; j < gen.length; j++) out[i + j]! ^= gfMul(gen[j]!, coef);
  }
  out.set(msg); // restore the systematic part (the loop above overwrote it with the remainder walk)
  return out;
}

/** Syndromes with a leading 0, length nsym + 1 (reedsolo layout). */
function calcSyndromes(cw: readonly number[], nsym: number): number[] {
  const synd = new Array<number>(nsym + 1).fill(0);
  for (let i = 0; i < nsym; i++) synd[i + 1] = polyEval(cw, gfPow(GENERATOR, i + FCR));
  return synd;
}

function findErrataLocator(coefPos: readonly number[]): number[] {
  let loc = [1];
  for (const p of coefPos) loc = polyMul(loc, polyAdd([1], [gfPow(GENERATOR, p), 0]));
  return loc;
}

function findErrorEvaluator(synd: readonly number[], errLoc: readonly number[], nsym: number): number[] {
  const divisor = new Array<number>(nsym + 2).fill(0);
  divisor[0] = 1;
  return polyDiv(polyMul(synd, errLoc), divisor)[1];
}

function correctErrata(cw: number[], synd: readonly number[], errPos: readonly number[]): number[] {
  const n = cw.length;
  const coefPos = errPos.map((p) => n - 1 - p);
  const errLoc = findErrataLocator(coefPos);
  const errEval = findErrorEvaluator(synd.slice().reverse(), errLoc, errLoc.length - 1).reverse();

  const X = coefPos.map((cp) => gfPow(GENERATOR, -(FIELD_CHARAC - cp)));
  const E = new Array<number>(n).fill(0);
  const errEvalRev = errEval.slice().reverse();

  for (let i = 0; i < X.length; i++) {
    const Xi = X[i]!;
    const XiInv = gfInverse(Xi);
    let errLocPrime = 1;
    for (let j = 0; j < X.length; j++) {
      if (j !== i) errLocPrime = gfMul(errLocPrime, 1 ^ gfMul(XiInv, X[j]!));
    }
    if (errLocPrime === 0) throw new TapeShiftError('RS_UNCORRECTABLE', 'Could not find error magnitude.');
    let y = polyEval(errEvalRev, XiInv);
    y = gfMul(gfPow(Xi, 1 - FCR), y);
    E[errPos[i]!] = gfDiv(y, errLocPrime);
  }
  return polyAdd(cw, E);
}

function findErrorLocator(synd: readonly number[], nsym: number, eraseCount: number): number[] {
  let errLoc = [1];
  let oldLoc = [1];
  const syndShift = synd.length > nsym ? synd.length - nsym : 0;
  for (let i = 0; i < nsym - eraseCount; i++) {
    const K = i + syndShift;
    let delta = synd[K]!;
    for (let j = 1; j < errLoc.length; j++) {
      // K - j < 0 only happens for leading-zero coefficients, whose product is 0.
      if (K - j >= 0) delta ^= gfMul(errLoc[errLoc.length - (j + 1)]!, synd[K - j]!);
    }
    oldLoc = [...oldLoc, 0];
    if (delta !== 0) {
      if (oldLoc.length > errLoc.length) {
        const newLoc = polyScale(oldLoc, delta);
        oldLoc = polyScale(errLoc, gfInverse(delta));
        errLoc = newLoc;
      }
      errLoc = polyAdd(errLoc, polyScale(oldLoc, delta));
    }
  }
  let lead = 0;
  while (lead < errLoc.length && errLoc[lead] === 0) lead++;
  errLoc = errLoc.slice(lead);
  const errs = errLoc.length - 1;
  if ((errs - eraseCount) * 2 + eraseCount > nsym) {
    throw new TapeShiftError('RS_UNCORRECTABLE', 'Too many errors to correct.');
  }
  return errLoc;
}

function forneySyndromes(synd: readonly number[], erasePos: readonly number[], n: number): number[] {
  const fsynd = synd.slice(1);
  for (const p of erasePos) {
    const x = gfPow(GENERATOR, n - 1 - p);
    for (let j = 0; j < fsynd.length - 1; j++) fsynd[j] = gfMul(fsynd[j]!, x) ^ fsynd[j + 1]!;
  }
  return fsynd;
}

/** Chien search restricted to the n positions that exist (detects miscorrection in shortened codes). */
function findErrors(errLocRev: readonly number[], n: number): number[] {
  const errs = errLocRev.length - 1;
  const pos: number[] = [];
  for (let i = 0; i < n; i++) {
    if (polyEval(errLocRev, gfPow(GENERATOR, i)) === 0) pos.push(n - 1 - i);
  }
  if (pos.length !== errs) {
    throw new TapeShiftError('RS_UNCORRECTABLE', 'Chien search found the wrong number of roots.');
  }
  return pos;
}

export interface RsDecodeResult {
  /** Corrected message part (without parity). */
  message: Uint8Array;
  /** Positions (0-based in the codeword) that were changed or erased. */
  errataPositions: number[];
  /** Number of byte positions whose value actually changed. */
  correctedCount: number;
}

/**
 * Decodes a codeword (message || nsym parity). `erasures` are known-bad positions.
 * Corrects e errors and f erasures when 2e + f <= nsym, otherwise throws RS_UNCORRECTABLE.
 * When `onlyErasures` is set, no unknown errors are searched for (used for outer parity rebuilds).
 */
export function rsDecode(
  codeword: Uint8Array,
  nsym: number,
  erasures: readonly number[] = [],
  onlyErasures = false,
): RsDecodeResult {
  const n = codeword.length;
  if (n > FIELD_CHARAC || nsym < 1 || nsym >= n) throw new RangeError('Invalid RS codeword size.');
  if (erasures.length > nsym) throw new TapeShiftError('RS_UNCORRECTABLE', 'Too many erasures to correct.');
  const erase = [...new Set(erasures)].filter((p) => p >= 0 && p < n);

  let cw = Array.from(codeword);
  for (const p of erase) cw[p] = 0;

  let synd = calcSyndromes(cw, nsym);
  let errata: number[] = erase;
  if (synd.some((s) => s !== 0)) {
    let errPos: number[] = [];
    if (!onlyErasures) {
      const fsynd = forneySyndromes(synd, erase, n);
      const errLoc = findErrorLocator(fsynd, nsym, erase.length);
      errPos = findErrors(errLoc.slice().reverse(), n);
    }
    errata = [...erase, ...errPos];
    if (errata.length === 0) throw new TapeShiftError('RS_UNCORRECTABLE', 'Could not locate errors.');
    cw = correctErrata(cw, synd, errata);
    synd = calcSyndromes(cw, nsym);
    if (synd.some((s) => s !== 0)) throw new TapeShiftError('RS_UNCORRECTABLE', 'Could not correct codeword.');
  }

  let correctedCount = 0;
  for (let i = 0; i < n; i++) if (cw[i] !== codeword[i]) correctedCount++;
  return { message: Uint8Array.from(cw.slice(0, n - nsym)), errataPositions: errata, correctedCount };
}
