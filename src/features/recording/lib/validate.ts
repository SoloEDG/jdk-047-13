import type { Performance } from '../../../shared/types';
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const integer = (value: unknown, low: number, high: number) => typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high;
const finite = (value: unknown, low: number, high: number) => typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;
function counts(value: unknown): boolean {
  return Array.isArray(value) && value.length <= 9 && value.every(n => integer(n, 0, 8)) && new Set(value).size === value.length;
}
function rule(value: unknown): boolean {
  return object(value) && counts(value.birth) && counts(value.survive) && ['wrap', 'wall'].includes(String(value.boundary));
}
function zoneMap(value: unknown, size: number): boolean {
  if (!object(value) || !Array.isArray(value.rules) || value.rules.length !== 2 || !value.rules.every(rule)) return false;
  const buffer = value.buffer;
  if (!object(buffer) || !integer(buffer.start, 1, size - 2) || !integer(buffer.end, Number(buffer.start), size - 1)) return false;
  const start = Number(buffer.start);
  const end = Number(buffer.end);
  if (!object(value.pins)) return false;
  for (const [key, zone] of Object.entries(value.pins)) {
    const index = Number(key);
    if (!integer(index, 0, size * size - 1) || (zone !== 0 && zone !== 1)) return false;
    const x = index % size;
    if (x < start || x > end) return false;
  }
  if (!Array.isArray(value.assignment) || value.assignment.length !== size * size || !value.assignment.every(zone => zone === 0 || zone === 1)) return false;
  // 核心区归属必须与缓冲带布局一致，钉住项必须落在归属上。
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = y * size + x;
      const zone = value.assignment[index];
      if (x < start && zone !== 0) return false;
      if (x > end && zone !== 1) return false;
      const pinned = value.pins[String(index)];
      if (pinned !== undefined && pinned !== zone) return false;
    }
  }
  return true;
}
export function validatePerformance(value: unknown): asserts value is Performance {
  if (!object(value) || (value.version !== 1 && value.version !== 2) || value.size !== 24 || typeof value.id !== 'string' || value.id.length > 100 || !value.id || typeof value.name !== 'string' || value.name.length > 100 || typeof value.created !== 'string' || !Number.isFinite(Date.parse(value.created)) || !Array.isArray(value.frames) || value.frames.length < 1 || value.frames.length > 512) throw new Error('演出文件的版本、尺寸或帧数不受支持');
  if (value.version === 2) {
    if (!zoneMap(value.zoneMap, value.size)) throw new Error('演出包含非法区域归属图');
  } else if (value.zoneMap !== undefined) throw new Error('旧版演出不应携带区域归属图');
  for (const frame of value.frames) {
    if (!object(frame) || !integer(frame.generation, 0, Number.MAX_SAFE_INTEGER) || !Array.isArray(frame.input) || frame.input.length !== 576 || !frame.input.every(n => n === 0 || n === 1) || typeof frame.outputHash !== 'string' || !/^[a-f0-9]{8}$/.test(frame.outputHash)) throw new Error('演出包含损坏的网格或校验值');
    if (!rule(frame.rule)) throw new Error('演出包含非法演化规则');
    if (!Array.isArray(frame.voices) || frame.voices.length !== 4) throw new Error('演出必须包含四个声部');
    for (const voice of frame.voices) {
      if (!object(voice) || typeof voice.name !== 'string' || voice.name.length > 20 || !['bell', 'pluck', 'bass', 'drum'].includes(String(voice.birth)) || !['bell', 'pluck', 'bass', 'drum'].includes(String(voice.death)) || !integer(voice.root, 24, 84) || !finite(voice.gain, 0, 1) || typeof voice.muted !== 'boolean') throw new Error('演出包含非法声部');
    }
    const rhythm = frame.rhythm;
    if (!object(rhythm) || !finite(rhythm.bpm, 40, 200) || !Array.isArray(rhythm.gates) || rhythm.gates.length !== 4 || !rhythm.gates.every(row => Array.isArray(row) && row.length === 16 && row.every(n => typeof n === 'boolean'))) throw new Error('演出包含非法节奏');
  }
}
