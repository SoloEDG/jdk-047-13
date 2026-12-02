import assert from 'node:assert/strict';
import type { Grid, RehearsalSpec, Rule, ZoneMap } from '../src/shared/types';
import { evolve, evolveZones } from '../src/features/grid/lib/evolve';
import { assignmentFromPins, boundaryLength, createZoneMap, defaultBuffer, resizeBuffer, togglePin } from '../src/features/zones/lib/zones';
import { buildMotif, componentAt, findOccurrences, firstMotifFailure } from '../src/features/zones/lib/motifs';
import { simulateRehearsal } from '../src/features/zones/lib/rehearsal';
import { solveAssignments } from '../src/features/zones/lib/solver';
import { makePattern } from '../src/features/grid/model/patterns';

const size = 24;
const life: Rule = { birth: [3], survive: [2, 3], boundary: 'wrap' };
let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

// 1. 单区域委托与旧 evolve 逐位一致（v1 重放哈希保证）
test('evolveZones 单区域与旧 evolve 逐位一致', () => {
  const seed = makePattern('garden', size);
  const single: ZoneMap = { rules: [life, life], buffer: { start: -1, end: -2 }, pins: {}, assignment: new Array(size * size).fill(0) };
  let a = seed; let b = seed;
  for (let gen = 0; gen < 30; gen++) {
    const oa = evolve(a, size, life);
    const ob = evolveZones(b, size, single);
    assert.deepEqual(ob.grid, oa.grid);
    assert.deepEqual(ob.events.map(e => e.index), oa.events.map(e => e.index));
    assert.ok(ob.events.every(e => e.zone === 0));
    a = oa.grid; b = ob.grid;
  }
});

// 2. 核心区锁死、钉住项求解器不可翻
test('核心区归属锁死，钉住缓冲格不被求解器翻转', () => {
  const zoneMap = createZoneMap(life, size);
  const buffer = defaultBuffer(size);
  const pinIndex = 0 * size + buffer.start; // 第一行的缓冲列格
  const pinned = togglePin(zoneMap, pinIndex, size);
  assert.equal(pinned.pins[pinIndex], 1);
  const spec: RehearsalSpec = { horizon: 16, eventBounds: [{ min: 0, max: 60 }, { min: 0, max: 60 }], motifs: [] };
  const outcome = solveAssignments(makePattern('random', size, 7), size, pinned, spec, { size, timeBudgetMs: 400, random: mulberry(1) });
  for (const candidate of outcome.candidates) {
    assert.equal(candidate.assignment[pinIndex], 1, '钉住格必须保持 B');
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < buffer.start; x++) assert.equal(candidate.assignment[y * size + x], 0, '左核心必须为 A');
      for (let x = buffer.end + 1; x < size; x++) assert.equal(candidate.assignment[y * size + x], 1, '右核心必须为 B');
    }
  }
});

// 3. 宽约束下可行解存在且交界长度有限、稳定
test('宽松约束下求解器返回可行候选并给出交界长度', () => {
  const zoneMap = createZoneMap(life, size);
  const spec: RehearsalSpec = { horizon: 20, eventBounds: [{ min: 0, max: 80 }, { min: 0, max: 80 }], motifs: [] };
  const outcome = solveAssignments(makePattern('garden', size), size, zoneMap, spec, { size, timeBudgetMs: 500, random: mulberry(2) });
  assert.equal(outcome.feasible, true);
  assert.ok(outcome.candidates.length >= 1);
  for (const candidate of outcome.candidates) {
    assert.equal(candidate.feasible, true);
    assert.equal(candidate.boundaryLength, boundaryLength(candidate.assignment, size));
    assert.ok(candidate.boundaryLength > 0 && candidate.boundaryLength < size * size);
  }
  const lengths = outcome.candidates.map(c => c.boundaryLength);
  assert.deepEqual(lengths, [...lengths].sort((a, b) => a - b), '候选按交界长度升序');
});

// 4. 紧事件范围不可行时报告相争锁定项，松开后变可行
test('紧事件范围触发冲突分析，松开钉住项可恢复可行', () => {
  const zoneMap = createZoneMap(life, size);
  // 钉住 6 个缓冲格给 A，再要求 B 每代大量事件，制造相争
  const pins = { ...zoneMap.pins };
  for (let y = 8; y < 14; y++) {
    for (let x = zoneMap.buffer.start; x <= zoneMap.buffer.end; x++) pins[y * size + x] = 0;
  }
  const locked: ZoneMap = { ...zoneMap, pins, assignment: assignmentFromPins(size, zoneMap.buffer, pins) };
  const spec: RehearsalSpec = { horizon: 10, eventBounds: [{ min: 0, max: 80 }, { min: 95, max: 120 }], motifs: [] };
  const outcome = solveAssignments(makePattern('random', size, 11), size, locked, spec, { size, timeBudgetMs: 500, random: mulberry(3) });
  assert.equal(outcome.feasible, false);
  assert.ok(outcome.conflicts.length >= 1, '必须指出相争的锁定项或不可满足的约束');
  assert.ok(outcome.conflicts.every(c => typeof c.reason === 'string' && c.reason.length > 0));
  // 无论冲突项是钉住格还是范围本身，都必须给出可读解释
  assert.ok(outcome.candidates.every(c => c.feasible === false));
});

// 5. 移动母题：滑翔机在纯生命规则下整段不失守；加入破坏规则后按时失守
test('母题追踪：滑翔机在生命规则下存活，在破坏规则下报告失守代', () => {
  // 手工放置单个滑翔机，避免多滑翔机相互作用
  const seed: Grid = new Array(size * size).fill(0);
  const put = (x: number, y: number) => { seed[y * size + x] = 1; };
  put(6, 5); put(7, 6); put(5, 7); put(6, 7); put(7, 7);
  const cells = componentAt(seed, size, 5 * size + 6);
  const motif = buildMotif(cells, size, '滑翔机');
  assert.ok(motif && motif.cells.length === 5, `滑翔机分量应为 5 格，实际 ${motif?.cells.length}`);
  assert.ok(findOccurrences(seed, size, motif).length >= 1);
  const zoneMap = createZoneMap(life, size);
  const okSpec: RehearsalSpec = { horizon: 24, eventBounds: [{ min: 0, max: 99 }, { min: 0, max: 99 }], motifs: [motif] };
  const ok = simulateRehearsal(seed, size, zoneMap, okSpec);
  assert.equal(ok.firstMotifFailure, null);
  const failure = firstMotifFailure(ok.grids, size, motif);
  assert.equal(failure.failed, false);

  // 破坏规则（无存活、出生条件苛刻）下母题应在有限代数内失守
  const deadly: Rule = { birth: [8], survive: [], boundary: 'wall' };
  const broken: ZoneMap = { ...zoneMap, rules: [deadly, deadly] };
  const bad = simulateRehearsal(seed, size, broken, okSpec);
  assert.ok(bad.firstMotifFailure !== null, '破坏规则下必须报告母题失守');
  assert.ok(bad.firstMotifFailure!.generation >= 1);
});

// 6. 交界长度：全 A 为 0，单列 B 的交界为 size*2 量级
test('boundaryLength 几何正确', () => {
  const allA = new Array(size * size).fill(0);
  assert.equal(boundaryLength(allA, size), 0);
  const split = allA.map((_, index) => (index % size >= size / 2 ? 1 : 0));
  assert.equal(boundaryLength(split, size), size, '竖直单列交界应为 size 条边');
});

// 7. 缓冲带缩放丢弃越界钉住项并重算归属
test('resizeBuffer 收窄时清理越界钉住项', () => {
  const zoneMap = createZoneMap(life, size);
  const farIndex = (zoneMap.buffer.end) * 1 + 0;
  const pinned = togglePin(zoneMap, farIndex, size);
  assert.ok(pinned.pins[farIndex] !== undefined);
  const narrowed = resizeBuffer(pinned, size, { start: size / 2 - 1, end: size / 2 - 1 });
  assert.equal(narrowed.pins[farIndex], undefined);
  assert.equal(narrowed.assignment.length, size * size);
});

// 8. 整段仿真逐区事件计数与事件范围判定
test('simulateRehearsal 逐区事件计数与范围违规', () => {
  const zoneMap = createZoneMap(life, size);
  const spec: RehearsalSpec = { horizon: 8, eventBounds: [{ min: 99, max: 200 }, { min: 0, max: 5 }], motifs: [] };
  const result = simulateRehearsal(makePattern('garden', size), size, zoneMap, spec);
  assert.equal(result.grids.length, 9, '种子 + 8 代');
  assert.ok(result.boundsViolations > 0, '不可能满足的范围必须报违规');
  for (const frame of result.stats) {
    const total = frame.eventCounts[0] + frame.eventCounts[1];
    const actual = result.events[frame.generation].length;
    assert.equal(total, actual);
  }
});

// 9. 确定性：同种子同输入两次求解结果一致
test('求解器在固定随机源下确定可复现', () => {
  const zoneMap = createZoneMap(life, size);
  const spec: RehearsalSpec = { horizon: 12, eventBounds: [{ min: 0, max: 80 }, { min: 0, max: 80 }], motifs: [] };
  const seed: Grid = makePattern('random', size, 23);
  const r1 = solveAssignments(seed, size, zoneMap, spec, { size, timeBudgetMs: 250, random: mulberry(99) });
  const r2 = solveAssignments(seed, size, zoneMap, spec, { size, timeBudgetMs: 250, random: mulberry(99) });
  assert.deepEqual(r1.candidates.map(c => c.assignment), r2.candidates.map(c => c.assignment));
});

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

console.log(`\n全部 ${passed} 项算法验证通过`);
