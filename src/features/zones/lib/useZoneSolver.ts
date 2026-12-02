import { useCallback, useEffect, useRef, useState } from 'react';
import type { Grid, RehearsalSpec, ZoneMap } from '../../../shared/types';
import type { SolverOutcome, SolverProgress } from './solver';
import type { SolveRequest, SolveResponse } from './solver.worker';

export type SolverStatus = 'idle' | 'running' | 'done' | 'failed';

export function useZoneSolver() {
  const workerRef = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const [status, setStatus] = useState<SolverStatus>('idle');
  const [outcome, setOutcome] = useState<SolverOutcome | null>(null);
  const [progress, setProgress] = useState<SolverProgress | null>(null);

  useEffect(() => () => { workerRef.current?.terminate(); }, []);

  const solve = useCallback((seed: Grid, size: number, base: ZoneMap, spec: RehearsalSpec, timeBudgetMs = 1600) => {
    workerRef.current?.terminate();
    const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const id = ++requestId.current;
    setStatus('running');
    setOutcome(null);
    setProgress({ attempts: 0, elapsedMs: 0, bestBoundary: 0, feasibleFound: false });
    worker.onmessage = (event: MessageEvent<SolveResponse>) => {
      if (event.data.requestId !== id) return;
      if (event.data.progress) setProgress(event.data.progress);
      if (event.data.done) {
        setOutcome(event.data.outcome ?? null);
        setStatus(event.data.outcome?.feasible ? 'done' : 'failed');
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      }
    };
    const message: SolveRequest = { requestId: id, seed: [...seed], size, base: structuredClone(base), spec: structuredClone(spec), timeBudgetMs };
    worker.postMessage(message);
  }, []);

  const cancel = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setStatus('idle');
  }, []);

  return { status, outcome, progress, solve, cancel };
}
