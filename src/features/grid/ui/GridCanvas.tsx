import { useEffect, useRef } from 'react';
import type { CellEvent, Grid, ZoneId, ZoneMap } from '../../../shared/types';
import { regionAt } from '../../../shared/grid';
import { isBufferColumn } from '../../zones/lib/zones';

interface Props {
  grid: Grid;
  size: number;
  events: CellEvent[];
  disabled: boolean;
  zoneMap: ZoneMap | null;
  effectiveAssignment: ZoneId[] | null;
  tool: 'paint' | 'pin' | 'motif';
  previewBoundary: number[];
  motifHighlight: Set<number>;
  onPaint: (from: number, to: number, value: number) => void;
  onPin: (index: number) => void;
  onMotif: (index: number) => void;
}

const regionColors = ['#367e89', '#d77b60', '#7472a3', '#af8d4e'];
const zoneTint = ['rgba(54,126,137,0.10)', 'rgba(215,123,96,0.10)'];

export function GridCanvas({ grid, size, events, disabled, zoneMap, effectiveAssignment, tool, previewBoundary, motifHighlight, onPaint, onPin, onMotif }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<{ last: number; value: number } | null>(null);
  const boundarySet = new Set(previewBoundary);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!context || !canvas) return;
    const step = canvas.width / size;
    context.clearRect(0, 0, canvas.width, canvas.height);
    const changed = new Map(events.map(event => [event.index, event.kind]));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = y * size + x;
        const region = regionAt(x, y, size);
        const inBuffer = zoneMap ? isBufferColumn(x, zoneMap.buffer) : false;
        const zone: ZoneId = effectiveAssignment?.[index] ?? 0;
        context.fillStyle = grid[index]
          ? regionColors[zoneMap ? zone : region]
          : changed.get(index) === 'death' ? '#dfbfb4' : '#e7e9eb';
        const inset = grid[index] ? 2.4 : 1.8;
        context.beginPath();
        context.roundRect(x * step + inset, y * step + inset, step - inset * 2, step - inset * 2, grid[index] ? 4 : 2);
        context.fill();
        if (zoneMap) {
          context.fillStyle = zoneTint[zone];
          context.fillRect(x * step, y * step, step, step);
          if (inBuffer) {
            context.strokeStyle = 'rgba(120,134,146,0.55)';
            context.lineWidth = 1;
            context.setLineDash([3, 4]);
            context.strokeRect(x * step + 1.5, y * step + 1.5, step - 3, step - 3);
            context.setLineDash([]);
          }
        }
        if (zoneMap?.pins[index] !== undefined) {
          context.fillStyle = zoneMap.pins[index] === 0 ? '#1f5c66' : '#a8543c';
          context.beginPath();
          context.arc(x * step + step - 4, y * step + 4, 2.1, 0, Math.PI * 2);
          context.fill();
        }
        if (motifHighlight.has(index)) {
          context.strokeStyle = '#e0a93b';
          context.lineWidth = 1.6;
          context.strokeRect(x * step + 1, y * step + 1, step - 2, step - 2);
        }
        if (boundarySet.has(index)) {
          context.strokeStyle = '#f0c25b';
          context.lineWidth = 2;
          context.strokeRect(x * step + 0.8, y * step + 0.8, step - 1.6, step - 1.6);
        }
        if (changed.get(index) === 'birth') {
          context.fillStyle = '#fff6df';
          context.beginPath();
          context.arc(x * step + step / 2, y * step + step / 2, 2.3, 0, Math.PI * 2);
          context.fill();
        }
      }
    }
    context.strokeStyle = '#bcc4ce';
    context.setLineDash([4, 6]);
    context.beginPath();
    context.moveTo(canvas.width / 2, 0); context.lineTo(canvas.width / 2, canvas.height);
    context.moveTo(0, canvas.height / 2); context.lineTo(canvas.width, canvas.height / 2);
    context.stroke();
    context.setLineDash([]);
    if (zoneMap) {
      context.strokeStyle = 'rgba(54,126,137,0.9)';
      context.setLineDash([6, 5]);
      context.beginPath();
      context.moveTo(zoneMap.buffer.start * step, 0); context.lineTo(zoneMap.buffer.start * step, canvas.height);
      context.moveTo((zoneMap.buffer.end + 1) * step, 0); context.lineTo((zoneMap.buffer.end + 1) * step, canvas.height);
      context.stroke();
      context.setLineDash([]);
    }
  }, [grid, size, events, zoneMap, effectiveAssignment, previewBoundary, motifHighlight, boundarySet]);

  function locate(event: React.PointerEvent<HTMLCanvasElement>): number {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.min(size - 1, Math.max(0, Math.floor((event.clientX - box.left) / box.width * size)));
    const y = Math.min(size - 1, Math.max(0, Math.floor((event.clientY - box.top) / box.height * size)));
    return y * size + x;
  }

  function handleDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled || event.button !== 0) return;
    const index = locate(event);
    if (tool === 'pin') { onPin(index); return; }
    if (tool === 'motif') { onMotif(index); return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    stroke.current = { last: index, value: grid[index] ? 0 : 1 };
    onPaint(stroke.current.last, index, stroke.current.value);
  }

  function handleMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled || tool !== 'paint' || !stroke.current) return;
    const index = locate(event);
    onPaint(stroke.current.last, index, stroke.current.value);
    stroke.current.last = index;
  }

  return <canvas ref={canvasRef} width={624} height={624} aria-label="24乘24演化网格" role="img"
    style={{ cursor: tool === 'paint' ? 'crosshair' : 'pointer' }}
    onPointerDown={handleDown}
    onPointerMove={handleMove}
    onPointerUp={() => { stroke.current = null; }} onPointerCancel={() => { stroke.current = null; }} onLostPointerCapture={() => { stroke.current = null; }} />;
}
