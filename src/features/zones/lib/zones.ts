import type { BufferBand, PinMap, Rule, ZoneId, ZoneMap } from '../../../shared/types';

/** 格是否落在重叠缓冲带内（按列划分，整列同属缓冲带）。 */
export function isBufferColumn(x: number, buffer: BufferBand): boolean {
  return x >= buffer.start && x <= buffer.end;
}

export function columnOf(index: number, size: number): number {
  return index % size;
}

/** 核心区归属：缓冲带左侧锁 A，右侧锁 B；缓冲带返回 -1。 */
export function coreZone(x: number, buffer: BufferBand): ZoneId | -1 {
  if (x < buffer.start) return 0;
  if (x > buffer.end) return 1;
  return -1;
}

export function isBufferIndex(index: number, size: number, buffer: BufferBand): boolean {
  return isBufferColumn(columnOf(index, size), buffer);
}

/** 默认缓冲带：网格中线两侧各一列。 */
export function defaultBuffer(size: number): BufferBand {
  const mid = size / 2;
  return { start: Math.floor(mid) - 1, end: Math.ceil(mid) };
}

/** 只按最近核心区分配的兜底初解（钉住项优先），用于对照与求解起点。 */
export function nearestZone(index: number, size: number, buffer: BufferBand): ZoneId {
  const x = columnOf(index, size);
  const center = (buffer.start + buffer.end) / 2;
  return x <= center ? 0 : 1;
}

export function bufferIndices(size: number, buffer: BufferBand): number[] {
  const result: number[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = buffer.start; x <= buffer.end; x++) result.push(y * size + x);
  }
  return result;
}

/** 由钉住项生成完整归属：核心区锁死，钉住缓冲格按钉，其余按最近区域。 */
export function assignmentFromPins(size: number, buffer: BufferBand, pins: PinMap): ZoneId[] {
  const assignment = Array<ZoneId>(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = y * size + x;
      const core = coreZone(x, buffer);
      if (core !== -1) assignment[index] = core;
      else if (pins[index] !== undefined) assignment[index] = pins[index];
      else assignment[index] = nearestZone(index, size, buffer);
    }
  }
  return assignment;
}

export function createZoneMap(rule: Rule, size: number): ZoneMap {
  const buffer = defaultBuffer(size);
  const pins: PinMap = {};
  return {
    rules: [structuredClone(rule), structuredClone(rule)],
    buffer,
    pins,
    assignment: assignmentFromPins(size, buffer, pins),
  };
}

export function ruleAt(zoneMap: ZoneMap, index: number): Rule {
  return zoneMap.rules[zoneMap.assignment[index]];
}

/** 翻转一个缓冲格的钉住归属；已钉在目标区域则取消钉住。 */
export function togglePin(zoneMap: ZoneMap, index: number, size: number, zone?: ZoneId): ZoneMap {
  if (!isBufferIndex(index, size, zoneMap.buffer)) return zoneMap;
  const target: ZoneId = zone ?? (zoneMap.assignment[index] === 0 ? 1 : 0);
  const pins: PinMap = { ...zoneMap.pins };
  if (pins[index] === target) delete pins[index];
  else pins[index] = target;
  return { ...zoneMap, pins, assignment: assignmentFromPins(size, zoneMap.buffer, pins) };
}

/** 钉住项必须与求解出的归属一致，求解完成后用该函数校验。 */
export function pinsSatisfied(zoneMap: ZoneMap): boolean {
  return Object.entries(zoneMap.pins).every(([index, zone]) => zoneMap.assignment[Number(index)] === zone);
}

/** 规则交界总长度：四邻接中归属不同的边数（每条边只统计一次）。 */
export function boundaryLength(assignment: ZoneId[], size: number): number {
  let length = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = y * size + x;
      if (x + 1 < size && assignment[index] !== assignment[index + 1]) length++;
      if (y + 1 < size && assignment[index] !== assignment[index + size]) length++;
    }
  }
  return length;
}

/** 缓冲带内部归属出现变化的边，用于预览时高亮候选交界。 */
export function boundaryEdges(assignment: ZoneId[], size: number): number[] {
  const edges: number[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = y * size + x;
      if (x + 1 < size && assignment[index] !== assignment[index + 1]) edges.push(index, index + 1);
      if (y + 1 < size && assignment[index] !== assignment[index + size]) edges.push(index, index + size);
    }
  }
  return [...new Set(edges)];
}

export function normalizeBuffer(buffer: BufferBand, size: number): BufferBand {
  const start = Math.max(1, Math.min(size - 2, Math.floor(buffer.start)));
  const end = Math.max(start, Math.min(size - 1, Math.floor(buffer.end)));
  return { start, end };
}

/** 缓冲带宽度变化后重算归属，丢弃已不在缓冲带内的钉住项。 */
export function resizeBuffer(zoneMap: ZoneMap, size: number, next: BufferBand): ZoneMap {
  const buffer = normalizeBuffer(next, size);
  const pins: PinMap = {};
  for (const [index, zone] of Object.entries(zoneMap.pins)) {
    const i = Number(index);
    if (isBufferIndex(i, size, buffer)) pins[i] = zone;
  }
  return { ...zoneMap, buffer, pins, assignment: assignmentFromPins(size, buffer, pins) };
}
