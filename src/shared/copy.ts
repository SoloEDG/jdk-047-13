import type { BandDocument, PerformanceFrame, ZoneMap } from './types';
export function copyDocument(document: BandDocument): BandDocument {
  return structuredClone(document);
}
export function frameDocument(frame: PerformanceFrame, size: number, zoneMap?: ZoneMap): BandDocument {
  return {
    size,
    seed: [...frame.input],
    rule: structuredClone(frame.rule),
    voices: structuredClone(frame.voices),
    rhythm: structuredClone(frame.rhythm),
    zoneMap: zoneMap ? structuredClone(zoneMap) : undefined,
  };
}
