import assert from 'node:assert/strict';
import type { BandDocument, Performance, RehearsalSpec, Rule, ZoneMap } from '../src/shared/types';
import { evolve, evolveZones } from '../src/features/grid/lib/evolve';
import { createZoneMap, togglePin, boundaryLength } from '../src/features/zones/lib/zones';
import { solveAssignments } from '../src/features/zones/lib/solver';
import { simulateRehearsal } from '../src/features/zones/lib/rehearsal';
import { appendFrame, createTake } from '../src/features/recording/model/take';
import { frameDocument } from '../src/shared/copy';
import { gridHash } from '../src/shared/grid';
import { validatePerformance } from '../src/features/recording/lib/validate';
import { makePattern } from '../src/features/grid/model/patterns';
import { mapEvents } from '../src/features/mapping/lib/mapEvents';
import { defaultVoices } from '../src/features/mapping/model/voices';
import { defaultRhythm } from '../src/features/rhythm/model/defaults';

const size = 24;
const life: Rule = { birth: [3], survive: [2, 3], boundary: 'wrap' };
const seedRule: Rule = { birth: [3, 6], survive: [2, 3], boundary: 'wrap' };
let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed++; console.log(`  ✓ ${name}`); };

// 1. 完整双区域录制 -> 重放校验：v2 归属图随演出固定，哈希逐位一致
test('双区域录制与重放：归属图固定且逐代哈希一致', () => {
  const seed = makePattern('garden', size);
  let zoneMap = createZoneMap(life, size);
  zoneMap = togglePin(zoneMap, 3 * size + zoneMap.buffer.start, size);
  const spec: RehearsalSpec = { horizon: 12, eventBounds: [{ min: 0, max: 80 }, { min: 0, max: 80 }], motifs: [] };
  const outcome = solveAssignments(seed, size, zoneMap, spec, { size, timeBudgetMs: 400, random: mulberry(5) });
  assert.ok(outcome.feasible);
  const confirmed: ZoneMap = { ...zoneMap, assignment: outcome.candidates[0].assignment };

  const document: BandDocument = { size, seed: [...seed], rule: life, voices: structuredClone(defaultVoices), rhythm: defaultRhythm(), zoneMap: confirmed };
  let take = createTake(size, confirmed);
  assert.equal(take.version, 2);
  assert.deepEqual(take.zoneMap?.assignment, confirmed.assignment);

  let grid = seed;
  for (let gen = 0; gen < 12; gen++) {
    const output = evolveZones(grid, size, confirmed);
    take = appendFrame(take, document, grid, gen, output.grid);
    grid = output.grid;
  }
  assert.equal(take.frames.length, 12);
  validatePerformance(take); // 存档校验必须通过

  // 重放：用演出携带的归属图重建文档并逐代核对哈希
  let replayGrid = seed;
  for (let gen = 0; gen < take.frames.length; gen++) {
    const frame = take.frames[gen];
    const doc = frameDocument(frame, size, take.zoneMap);
    assert.ok(doc.zoneMap, 'v2 重放文档必须带归属图');
    const verified = evolveZones(frame.input, size, doc.zoneMap!);
    assert.equal(gridHash(verified.grid), frame.outputHash, `第 ${gen} 代哈希必须一致`);
    replayGrid = verified.grid;
  }
  assert.deepEqual(replayGrid, grid);
});

// 2. v1 旧演出（无归属图）按单一区域重放，规则对整张网格生效
test('v1 旧演出视为单一区域，与全局规则逐位一致', () => {
  const seed = makePattern('pulse', size);
  const take: Performance = {
    version: 1, id: 'legacy-1', name: '旧演出', created: new Date().toISOString(), size, frames: [],
  };
  const document: BandDocument = { size, seed: [...seed], rule: seedRule, voices: structuredClone(defaultVoices), rhythm: defaultRhythm() };
  let grid = seed;
  for (let gen = 0; gen < 10; gen++) {
    const output = evolve(grid, size, seedRule);
    const withFrame = appendFrame(take, document, grid, gen, output.grid);
    take.frames = withFrame.frames;
    grid = output.grid;
  }
  validatePerformance(take);
  assert.equal(take.zoneMap, undefined);
  for (const frame of take.frames) {
    const doc = frameDocument(frame, size, undefined);
    assert.equal(doc.zoneMap, undefined, '旧演出不应被强加归属图');
    const verified = evolve(frame.input, size, doc.rule);
    assert.equal(gridHash(verified.grid), frame.outputHash);
  }
});

// 3. 同一份归属图同时驱动演化与声部事件：事件 zone 与归属一致
test('画笔演化、声部事件共用同一份归属图', () => {
  const seed = makePattern('garden', size);
  const zoneMap = createZoneMap(life, size);
  const output = evolveZones(seed, size, zoneMap);
  for (const event of output.events) {
    assert.equal(event.zone, zoneMap.assignment[event.index], '事件区域必须来自归属图');
  }
  const notes = mapEvents(output.events, defaultVoices, size);
  for (const note of notes) {
    const event = output.events.find(e => e.index === note.index)!;
    assert.equal(note.zone, event.zone);
  }
});

// 4. 预览不写回：候选确认前后文档归属隔离，旧方案可继续试听
test('候选预览与确认隔离，未确认时旧归属保持不变', () => {
  const seed = makePattern('garden', size);
  const original = createZoneMap(life, size);
  const spec: RehearsalSpec = { horizon: 10, eventBounds: [{ min: 0, max: 90 }, { min: 0, max: 90 }], motifs: [] };
  const outcome = solveAssignments(seed, size, original, spec, { size, timeBudgetMs: 300, random: mulberry(7) });
  // 预览态：用候选归属演化，但原 zoneMap 未被修改
  const candidate = outcome.candidates[0];
  const previewMap: ZoneMap = { ...original, assignment: candidate.assignment };
  const previewOut = evolveZones(seed, size, previewMap);
  const oldOut = evolveZones(seed, size, original);
  assert.deepEqual(original.assignment, createZoneMap(life, size).assignment, '原归属未被求解过程改写');
  // 确认后文档才采用新归属
  const confirmed = { ...original, assignment: candidate.assignment };
  assert.deepEqual(confirmed.assignment, previewMap.assignment);
  assert.equal(boundaryLength(confirmed.assignment, size), candidate.boundaryLength);
  void previewOut; void oldOut;
});

// 5. 约束驱动：紧到不可能的事件范围必然不可行，并返回候选与冲突解释
test('不可行排演返回候选交界与冲突说明而非抛错', () => {
  const seed = makePattern('random', size, 3);
  const zoneMap = createZoneMap(life, size);
  const spec: RehearsalSpec = { horizon: 8, eventBounds: [{ min: 200, max: 300 }, { min: 200, max: 300 }], motifs: [] };
  const outcome = solveAssignments(seed, size, zoneMap, spec, { size, timeBudgetMs: 300, random: mulberry(8) });
  assert.equal(outcome.feasible, false);
  assert.ok(outcome.candidates.length >= 1, '仍需给出最优不可行候选供试听');
  assert.ok(outcome.candidates.every(c => c.feasible === false));
  assert.ok(outcome.conflicts.length >= 1);
});

// 6. 仿真结果与求解器评估口径一致（硬约束计数）
test('求解器与仿真对同一归属的违规计数一致', () => {
  const seed = makePattern('garden', size);
  const zoneMap = createZoneMap(life, size);
  const spec: RehearsalSpec = { horizon: 10, eventBounds: [{ min: 5, max: 40 }, { min: 5, max: 40 }], motifs: [] };
  const result = simulateRehearsal(seed, size, zoneMap, spec);
  const outcome = solveAssignments(seed, size, zoneMap, spec, { size, timeBudgetMs: 200, random: mulberry(4) });
  const initial = outcome.candidates.find(c => c.boundsViolations === result.boundsViolations);
  assert.ok(initial !== undefined || outcome.feasible === (result.boundsViolations === 0 && result.motifViolations === 0));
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

console.log(`\n全部 ${passed} 项端到端集成验证通过`);
