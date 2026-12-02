import type { RehearsalSpec, ZoneId, ZoneMap } from '../../../shared/types';
import {
  assignmentFromPins,
  boundaryLength,
  bufferIndices,
  isBufferIndex,
  pinsSatisfied,
} from './zones';
import { simulateRehearsal, type RehearsalResult } from './rehearsal';

export interface Candidate {
  assignment: ZoneId[];
  feasible: boolean;
  boundaryLength: number;
  motifViolations: number;
  boundsViolations: number;
  firstMotifFailure: RehearsalResult['firstMotifFailure'];
  boundsPreview: { zone: ZoneId; min: number; max: number; observed: { min: number; max: number } }[];
  pinsOk: boolean;
}

export interface SolverProgress {
  attempts: number;
  elapsedMs: number;
  bestBoundary: number;
  feasibleFound: boolean;
}

export interface PinConflict {
  index: number;
  x: number;
  y: number;
  zone: ZoneId;
  reason: string;
}

export interface SolverOutcome {
  candidates: Candidate[];
  feasible: boolean;
  conflicts: PinConflict[];
  progress: SolverProgress;
}

export interface SolverParams {
  size: number;
  timeBudgetMs: number;
  maxCandidates?: number;
  onProgress?: (progress: SolverProgress) => void;
  random?: () => number;
  /** 内部使用：嵌套反事实求解不再递归做冲突分析。 */
  analyzeConflicts?: boolean;
}

interface Score {
  motif: number;
  bounds: number;
  boundary: number;
}

function scoreOf(result: RehearsalResult, assignment: ZoneId[], size: number, pinsOk: boolean): Score {
  return {
    motif: result.motifViolations * 100000 + (result.firstMotifFailure ? (size * 4 - result.firstMotifFailure.generation) * 100 : 0),
    bounds: result.boundsViolations * 1000 + (pinsOk ? 0 : 50000),
    boundary: boundaryLength(assignment, size),
  };
}

function betterScore(a: Score, b: Score): boolean {
  if (a.motif !== b.motif) return a.motif < b.motif;
  if (a.bounds !== b.bounds) return a.bounds < b.bounds;
  return a.boundary < b.boundary;
}

function evaluate(
  assignment: ZoneId[],
  base: ZoneMap,
  seed: number[],
  size: number,
  spec: RehearsalSpec,
): { result: RehearsalResult; candidate: Candidate } {
  const zoneMap: ZoneMap = { ...base, assignment };
  const result = simulateRehearsal(seed, size, zoneMap, spec);
  const observed = ([0, 1] as ZoneId[]).map(zone => {
    const values = result.stats.map(frame => frame.eventCounts[zone]);
    return { zone, min: spec.eventBounds[zone].min, max: spec.eventBounds[zone].max, observed: { min: Math.min(...values), max: Math.max(...values) } };
  });
  const candidate: Candidate = {
    assignment: [...assignment],
    feasible: result.motifViolations === 0 && result.boundsViolations === 0 && pinsSatisfied(zoneMap),
    boundaryLength: boundaryLength(assignment, size),
    motifViolations: result.motifViolations,
    boundsViolations: result.boundsViolations,
    firstMotifFailure: result.firstMotifFailure,
    boundsPreview: observed,
    pinsOk: pinsSatisfied(zoneMap),
  };
  return { result, candidate };
}

function remember(bucket: Candidate[], candidate: Candidate, limit: number) {
  const signature = candidate.assignment.join('');
  if (bucket.some(item => item.assignment.join('') === signature)) return;
  if (bucket.length < limit || betterCandidate(candidate, bucket[bucket.length - 1])) {
    bucket.push(candidate);
    bucket.sort(compareCandidate);
    if (bucket.length > limit) bucket.pop();
  }
}

function compareCandidate(a: Candidate, b: Candidate): number {
  if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
  if (a.motifViolations !== b.motifViolations) return a.motifViolations - b.motifViolations;
  if (a.boundsViolations !== b.boundsViolations) return a.boundsViolations - b.boundsViolations;
  return a.boundaryLength - b.boundaryLength;
}

function betterCandidate(a: Candidate, b: Candidate): boolean {
  return compareCandidate(a, b) < 0;
}

/** 仅翻转未钉住的缓冲格，保证钉住项与核心区归属永不被求解器改动。 */
export function solveAssignments(
  seed: number[],
  size: number,
  base: ZoneMap,
  spec: RehearsalSpec,
  params: SolverParams,
): SolverOutcome {
  const random = params.random ?? Math.random;
  const limit = params.maxCandidates ?? 3;
  const movable = bufferIndices(size, base.buffer).filter(index => base.pins[index] === undefined);
  const startedAt = Date.now();
  const deadline = startedAt + params.timeBudgetMs;
  const feasible: Candidate[] = [];
  const infeasible: Candidate[] = [];
  let attempts = 0;

  const initialAssignment = assignmentFromPins(size, base.buffer, base.pins);
  let current = evaluate(initialAssignment, base, seed, size, spec);
  remember(current.candidate.feasible ? feasible : infeasible, current.candidate, limit);
  let bestScore = scoreOf(current.result, initialAssignment, size, current.candidate.pinsOk);

  // 重启循环：每轮从最近区域初解出发做退火，耗尽时间预算为止。
  let restart = 0;
  const flipsPerRestart = 260;
  while (Date.now() < deadline) {
    if (movable.length === 0) break;
    if (restart > 0) {
      const shuffled = [...initialAssignment];
      const shuffleCount = Math.min(movable.length, 3 + Math.floor(random() * movable.length));
      for (let i = 0; i < shuffleCount; i++) {
        const index = movable[Math.floor(random() * movable.length)];
        shuffled[index] = (shuffled[index] === 0 ? 1 : 0) as ZoneId;
      }
      current = evaluate(shuffled, base, seed, size, spec);
      bestScore = scoreOf(current.result, shuffled, size, current.candidate.pinsOk);
    }
    let assignment = [...current.candidate.assignment];
    for (let step = 0; step < flipsPerRestart && Date.now() < deadline; step++) {
      const index = movable[Math.floor(random() * movable.length)];
      const trial = [...assignment];
      trial[index] = (trial[index] === 0 ? 1 : 0) as ZoneId;
      const tried = evaluate(trial, base, seed, size, spec);
      const trialScore = scoreOf(tried.result, trial, size, tried.candidate.pinsOk);
      const temperature = Math.max(1, (1 - step / flipsPerRestart) * 400);
      const hardHeld = trialScore.motif === bestScore.motif && trialScore.bounds === bestScore.bounds;
      // 硬约束（母题 + 事件范围 + 钉住）恶化一律拒绝；仅在硬约束持平时对交界长度做退火接受。
      const accept = betterScore(trialScore, bestScore)
        || (hardHeld && random() < Math.exp(-Math.max(0, trialScore.boundary - bestScore.boundary) / temperature));
      if (accept) {
        assignment = trial;
        current = tried;
        bestScore = trialScore;
        remember(tried.candidate.feasible ? feasible : infeasible, tried.candidate, limit);
      }
      attempts++;
      if (attempts % 25 === 0) {
        params.onProgress?.({
          attempts,
          elapsedMs: Date.now() - startedAt,
          bestBoundary: feasible[0]?.boundaryLength ?? infeasible[0]?.boundaryLength ?? boundaryLength(assignment, size),
          feasibleFound: feasible.length > 0,
        });
      }
    }
    restart++;
  }

  const candidates = feasible.length ? feasible : infeasible;
  const analyze = params.analyzeConflicts ?? true;
  const conflicts = analyze && feasible.length === 0
    ? explainConflicts(seed, size, base, spec, params, infeasible[0])
    : [];
  return {
    candidates,
    feasible: feasible.length > 0,
    conflicts,
    progress: {
      attempts,
      elapsedMs: Date.now() - startedAt,
      bestBoundary: candidates[0]?.boundaryLength ?? boundaryLength(initialAssignment, size),
      feasibleFound: feasible.length > 0,
    },
  };
}

/** 不可行时的反事实分析：逐个松开钉住项复测，能让方案变可行的即相争锁定项。 */
function explainConflicts(
  seed: number[],
  size: number,
  base: ZoneMap,
  spec: RehearsalSpec,
  params: SolverParams,
  bestInfeasible: Candidate | undefined,
): PinConflict[] {
  const conflicts: PinConflict[] = [];
  const pinnedEntries = Object.entries(base.pins)
    .map(([index, zone]) => ({ index: Number(index), zone }))
    .filter(item => isBufferIndex(item.index, size, base.buffer))
    .slice(0, 8);
  const shortBudget = Math.max(120, Math.floor(params.timeBudgetMs / Math.max(2, pinnedEntries.length * 2)));
  for (const item of pinnedEntries) {
    const pins = { ...base.pins };
    delete pins[item.index];
    const relaxed: ZoneMap = { ...base, pins, assignment: assignmentFromPins(size, base.buffer, pins) };
    const outcome = solveAssignments(seed, size, relaxed, spec, { ...params, timeBudgetMs: shortBudget, onProgress: undefined, analyzeConflicts: false });
    if (outcome.feasible) {
      conflicts.push({
        index: item.index,
        x: item.index % size,
        y: Math.floor(item.index / size),
        zone: item.zone,
        reason: `松开该钉住项后可得到可行归属（交界 ${outcome.candidates[0].boundaryLength}）`,
      });
    }
  }
  if (conflicts.length === 0 && bestInfeasible) {
    const violation = bestInfeasible.boundsPreview.find(item => item.observed.min < item.min || item.observed.max > item.max);
    if (violation) {
      conflicts.push({
        index: -1,
        x: -1,
        y: -1,
        zone: violation.zone,
        reason: `区域 ${violation.zone === 0 ? 'A' : 'B'} 事件数实际落在 ${violation.observed.min}–${violation.observed.max}，要求 ${violation.min}–${violation.max}；钉住项之外没有缓冲格可调整，请放宽范围或母题`,
      });
    } else if (bestInfeasible.firstMotifFailure) {
      const failure = bestInfeasible.firstMotifFailure;
      conflicts.push({
        index: -1,
        x: -1,
        y: -1,
        zone: 0,
        reason: `母题「${failure.name}」在第 ${failure.generation} 代首次失守，现有钉住项都无法兼顾；请调整母题或事件范围`,
      });
    }
  }
  return conflicts;
}
