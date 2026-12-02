import type { CellEvent, Grid, RehearsalSpec, ZoneId, ZoneMap } from '../../../shared/types';
import { evolveZones } from '../../grid/lib/evolve';
import { firstMotifFailure } from './motifs';

export interface ZoneFrameStats {
  generation: number;
  eventCounts: [number, number];
  violations: { zone: ZoneId; generation: number; count: number; min: number; max: number }[];
}

export interface RehearsalResult {
  grids: Grid[];
  events: CellEvent[][];
  stats: ZoneFrameStats[];
  /** 每个必保母题首次失守的代数；未失守为 -1。 */
  motifFailures: { id: string; name: string; generation: number }[];
  firstMotifFailure: { id: string; name: string; generation: number } | null;
  boundsViolations: number;
  motifViolations: number;
}

/** 用给定归属图跑完整段演化，返回逐代网格、事件与约束命中情况。 */
export function simulateRehearsal(seed: Grid, size: number, zoneMap: ZoneMap, spec: RehearsalSpec): RehearsalResult {
  const grids: Grid[] = [[...seed]];
  const events: CellEvent[][] = [];
  const stats: ZoneFrameStats[] = [];
  let boundsViolations = 0;
  let grid = seed;
  for (let generation = 0; generation < spec.horizon; generation++) {
    const output = evolveZones(grid, size, zoneMap);
    const counts: [number, number] = [0, 0];
    for (const event of output.events) counts[event.zone]++;
    const violations: ZoneFrameStats['violations'] = [];
    for (const zone of [0, 1] as ZoneId[]) {
      const bound = spec.eventBounds[zone];
      const count = counts[zone];
      if (count < bound.min || count > bound.max) {
        violations.push({ zone, generation, count, min: bound.min, max: bound.max });
        boundsViolations++;
      }
    }
    events.push(output.events);
    stats.push({ generation, eventCounts: counts, violations });
    grid = output.grid;
    grids.push([...grid]);
  }
  const motifFailures = spec.motifs.map(motif => {
    const outcome = firstMotifFailure(grids, size, motif);
    return { id: motif.id, name: motif.name, generation: outcome.generation };
  });
  const failed = motifFailures.filter(item => item.generation >= 0);
  failed.sort((a, b) => a.generation - b.generation);
  return {
    grids,
    events,
    stats,
    motifFailures,
    firstMotifFailure: failed[0] ?? null,
    boundsViolations,
    motifViolations: failed.length,
  };
}
