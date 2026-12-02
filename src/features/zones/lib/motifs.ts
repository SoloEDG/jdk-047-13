import type { Grid, Motif } from '../../../shared/types';

/** 提取格点所在的活细胞连通分量（八邻接，含对角；环绕边界下跨边相连）。 */
export function componentAt(grid: Grid, size: number, seedIndex: number): number[] {
  if (grid[seedIndex] !== 1) return [];
  const seen = new Set<number>([seedIndex]);
  const queue = [seedIndex];
  const neighbors = (index: number): number[] => {
    const x = index % size;
    const y = Math.floor(index / size);
    const result: number[] = [];
    const push = (nx: number, ny: number) => result.push((((ny + size) % size) * size) + ((nx + size) % size));
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        push(x + dx, y + dy);
      }
    }
    return result;
  };
  while (queue.length) {
    const current = queue.pop()!;
    for (const neighbor of neighbors(current)) {
      if (seen.has(neighbor) || grid[neighbor] !== 1) continue;
      seen.add(neighbor);
      queue.push(neighbor);
    }
  }
  return [...seen];
}

/** 由一组格生成母题：取包围盒并归一化为盒内相对索引。 */
export function buildMotif(cells: number[], size: number, name: string): Motif | null {
  if (cells.length < 2) return null;
  const points = cells.map(index => ({ x: index % size, y: Math.floor(index / size) }));
  const minX = Math.min(...points.map(p => p.x));
  const maxX = Math.max(...points.map(p => p.x));
  const minY = Math.min(...points.map(p => p.y));
  const maxY = Math.max(...points.map(p => p.y));
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const relative = points
    .map(p => (p.y - minY) * width + (p.x - minX))
    .sort((a, b) => a - b);
  return { id: crypto.randomUUID(), name, width, height, cells: [...new Set(relative)] };
}

function motifPoints(motif: Motif) {
  return motif.cells.map(relative => ({ x: relative % motif.width, y: Math.floor(relative / motif.width) }));
}

export interface MotifMatch {
  /** 命中的实际格索引集合。 */
  cells: number[];
  /** 与母题形状的 Jaccard 相似度，0–1。 */
  score: number;
  anchor: { x: number; y: number };
}

/**
 * 在网格中寻找母题的最佳平移实例：枚举所有平移（含环绕），
 * 以母题格与活格的 Jaccard 重合度打分，返回超过阈值的局部最优。
 * 移动母题（如滑翔机）前进时会有相位"呼吸"，允许有限细胞增删。
 */
export function findOccurrences(grid: Grid, size: number, motif: Motif, minScore = 0.6): MotifMatch[] {
  const points = motifPoints(motif);
  const motifSize = points.length;
  const alive = new Set<number>();
  for (let i = 0; i < grid.length; i++) if (grid[i] === 1) alive.add(i);
  const matches: MotifMatch[] = [];
  for (let ay = 0; ay < size; ay++) {
    for (let ax = 0; ax < size; ax++) {
      const placed = new Set<number>();
      let hits = 0;
      for (const point of points) {
        const x = (ax + point.x) % size;
        const y = (ay + point.y) % size;
        const index = y * size + x;
        placed.add(index);
        if (alive.has(index)) hits++;
      }
      // 并集 = 母题格 ∪ 该区域活格；用命中与母题大小近似 Jaccard
      const score = hits / motifSize;
      if (score >= minScore) matches.push({ cells: [...placed], score, anchor: { x: ax, y: ay } });
    }
  }
  // 只保留局部最优：同一批格的多个锚点中取最高分
  const best = new Map<string, MotifMatch>();
  for (const match of matches) {
    const key = match.cells.slice().sort((a, b) => a - b).join(',');
    const existing = best.get(key);
    if (!existing || match.score > existing.score) best.set(key, match);
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

function wrappedDistance(a: number, b: number, size: number): number {
  const direct = Math.abs(a - b);
  return Math.min(direct, size - direct);
}

/**
 * 移动母题跨代追踪：每代在上一代锚点附近取相似度最高且位移最小的实例。
 * 任一代找不到达到阈值的实例即判定该母题在当前代失守；位置允许整体平移（含环绕跨越）。
 */
export function firstMotifFailure(
  grids: Grid[],
  size: number,
  motif: Motif,
  minScore = 0.6,
): { failed: boolean; generation: number } {
  if (grids.length < 2) return { failed: false, generation: -1 };
  const first = findOccurrences(grids[0], size, motif, minScore);
  if (first.length === 0) return { failed: true, generation: 0 };
  let previousAnchor = first[0].anchor;
  for (let generation = 1; generation < grids.length; generation++) {
    const candidates = findOccurrences(grids[generation], size, motif, minScore);
    if (candidates.length === 0) return { failed: true, generation };
    let best = { distance: Number.POSITIVE_INFINITY, match: candidates[0] };
    for (const match of candidates) {
      const distance = wrappedDistance(match.anchor.x, previousAnchor.x, size) + wrappedDistance(match.anchor.y, previousAnchor.y, size);
      if (distance < best.distance) best = { distance, match };
    }
    previousAnchor = best.match.anchor;
  }
  return { failed: false, generation: -1 };
}
