import type { Evolution, Grid, Rule, ZoneId, ZoneMap } from '../../../shared/types';

function neighborCount(grid: Grid, size: number, x: number, y: number, boundary: Rule['boundary']): number {
  let count = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      let nx = x + dx;
      let ny = y + dy;
      if (boundary === 'wrap') {
        nx = (nx + size) % size;
        ny = (ny + size) % size;
      }
      if (nx >= 0 && nx < size && ny >= 0 && ny < size) count += grid[ny * size + nx];
    }
  }
  return count;
}

/** 按整段固定的归属图演化：每个格只使用自己所属区域的规则（含其边界策略）。 */
export function evolveZones(grid: Grid, size: number, zoneMap: ZoneMap): Evolution {
  const next = Array<number>(grid.length).fill(0);
  const events: Evolution['events'] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = y * size + x;
      const zone: ZoneId = zoneMap.assignment[index];
      const rule = zoneMap.rules[zone];
      const count = neighborCount(grid, size, x, y, rule.boundary);
      const alive = grid[index] === 1;
      next[index] = (alive ? rule.survive : rule.birth).includes(count) ? 1 : 0;
      if (next[index] !== grid[index]) events.push({ index, x, y, kind: next[index] ? 'birth' : 'death', zone });
    }
  }
  return { grid: next, events };
}

/** 旧的全局规则演化，与 v1 演出逐位一致。 */
export function evolve(grid: Grid, size: number, rule: Rule): Evolution {
  const assignment: ZoneId[] = Array<ZoneId>(grid.length).fill(0);
  const zoneMap: ZoneMap = {
    rules: [rule, rule],
    buffer: { start: -1, end: -2 },
    pins: {},
    assignment,
  };
  return evolveZones(grid, size, zoneMap);
}
