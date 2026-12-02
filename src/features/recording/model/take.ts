import type { BandDocument, Grid, Performance, ZoneMap } from '../../../shared/types';
import { gridHash } from '../../../shared/grid';
export const MAX_FRAMES = 512;
export function createTake(size: number, zoneMap?: ZoneMap): Performance {
  return { version: zoneMap ? 2 : 1, id: crypto.randomUUID(), name: `演出 ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`, created: new Date().toISOString(), size, frames: [], zoneMap: zoneMap ? structuredClone(zoneMap) : undefined };
}
export function appendFrame(take: Performance, document: BandDocument, input: Grid, generation: number, output: Grid): Performance {
  if (take.frames.length >= MAX_FRAMES) return take;
  return { ...take, frames: [...take.frames, {
    generation, input: [...input], rule: structuredClone(document.rule), voices: structuredClone(document.voices), rhythm: structuredClone(document.rhythm), outputHash: gridHash(output),
  }] };
}
