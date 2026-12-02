import { useCallback, useRef, useState } from 'react';
import type { Motif, RehearsalSpec, ZoneId, ZoneMap } from '../../../shared/types';
import { createZoneMap, togglePin } from './zones';
import { useZoneSolver } from './useZoneSolver';

export type GridTool = 'paint' | 'pin' | 'motif';

const defaultBounds: RehearsalSpec['eventBounds'] = [
  { min: 0, max: 24 },
  { min: 0, max: 24 },
];

export function useZones(size: number, seedRule: { birth: number[]; survive: number[]; boundary: 'wrap' | 'wall' }) {
  const [zoneMap, setZoneMap] = useState<ZoneMap | null>(null);
  const [spec, setSpec] = useState<RehearsalSpec>(() => ({ horizon: 24, eventBounds: structuredClone(defaultBounds), motifs: [] }));
  const [tool, setTool] = useState<GridTool>('paint');
  /** 预览中的候选归属；确认或离开双区域前不会写回文档。 */
  const [previewAssignment, setPreviewAssignment] = useState<ZoneId[] | null>(null);
  const [previewBoundary, setPreviewBoundary] = useState<number[]>([]);
  const lastCandidate = useRef<{ assignment: ZoneId[]; boundary: number[] } | null>(null);
  const solver = useZoneSolver();

  const enable = useCallback(() => {
    setZoneMap(current => current ?? createZoneMap(seedRule, size));
    setTool('paint');
  }, [seedRule, size]);

  const disable = useCallback(() => {
    solver.cancel();
    setZoneMap(null);
    setPreviewAssignment(null);
    setPreviewBoundary([]);
    lastCandidate.current = null;
    setTool('paint');
  }, [solver]);

  const updateMap = useCallback((next: ZoneMap) => {
    setZoneMap(next);
    setPreviewAssignment(null);
    setPreviewBoundary([]);
  }, []);

  const pinAt = useCallback((index: number) => {
    setZoneMap(current => (current ? togglePin(current, index, size) : current));
    setPreviewAssignment(null);
    setPreviewBoundary([]);
  }, [size]);

  const addMotif = useCallback((motif: Motif) => {
    setSpec(current => ({ ...current, motifs: [...current.motifs, motif] }));
  }, []);

  const removeMotif = useCallback((id: string) => {
    setSpec(current => ({ ...current, motifs: current.motifs.filter(motif => motif.id !== id) }));
  }, []);

  const setBounds = useCallback((zone: ZoneId, field: 'min' | 'max', value: number) => {
    setSpec(current => {
      const eventBounds = current.eventBounds.map((bound, index) => index === zone ? { ...bound, [field]: value } : bound) as RehearsalSpec['eventBounds'];
      if (field === 'min' && eventBounds[zone].min > eventBounds[zone].max) eventBounds[zone].max = eventBounds[zone].min;
      if (field === 'max' && eventBounds[zone].max < eventBounds[zone].min) eventBounds[zone].min = eventBounds[zone].max;
      return { ...current, eventBounds };
    });
  }, []);

  const setHorizon = useCallback((horizon: number) => {
    setSpec(current => ({ ...current, horizon: Math.max(4, Math.min(120, horizon)) }));
  }, []);

  const previewCandidate = useCallback((assignment: ZoneId[], boundary: number[]) => {
    lastCandidate.current = { assignment, boundary };
    setPreviewAssignment(assignment);
    setPreviewBoundary(boundary);
  }, []);

  const clearPreview = useCallback(() => {
    setPreviewAssignment(null);
    setPreviewBoundary([]);
  }, []);

  const confirmAssignment = useCallback((assignment: ZoneId[]) => {
    setZoneMap(current => current ? { ...current, assignment: [...assignment] } : current);
    setPreviewAssignment(null);
    setPreviewBoundary([]);
    lastCandidate.current = null;
  }, []);

  return {
    zoneMap, spec, tool, previewAssignment, previewBoundary, solver,
    setTool, enable, disable, updateMap, pinAt, addMotif, removeMotif,
    setBounds, setHorizon, previewCandidate, clearPreview, confirmAssignment,
  };
}
