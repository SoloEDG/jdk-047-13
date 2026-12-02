import type { Grid, RehearsalSpec, ZoneMap } from '../../../shared/types';
import { solveAssignments, type SolverOutcome, type SolverProgress } from '../lib/solver';

export interface SolveRequest {
  requestId: number;
  seed: Grid;
  size: number;
  base: ZoneMap;
  spec: RehearsalSpec;
  timeBudgetMs: number;
}

export interface SolveResponse {
  requestId: number;
  done: boolean;
  progress?: SolverProgress;
  outcome?: SolverOutcome;
}

const workerScope = self as unknown as {
  postMessage: (message: SolveResponse) => void;
  onmessage: ((event: MessageEvent<SolveRequest>) => void) | null;
};

workerScope.onmessage = (event: MessageEvent<SolveRequest>) => {
  const { requestId, seed, size, base, spec, timeBudgetMs } = event.data;
  try {
    const outcome = solveAssignments(seed, size, structuredClone(base), structuredClone(spec), {
      size,
      timeBudgetMs,
      onProgress: progress => workerScope.postMessage({ requestId, done: false, progress }),
    });
    workerScope.postMessage({ requestId, done: true, outcome });
  } catch (error) {
    workerScope.postMessage({
      requestId,
      done: true,
      outcome: {
        candidates: [],
        feasible: false,
        conflicts: [{ index: -1, x: -1, y: -1, zone: 0, reason: error instanceof Error ? error.message : '求解器异常' }],
        progress: { attempts: 0, elapsedMs: 0, bestBoundary: 0, feasibleFound: false },
      },
    });
  }
};
