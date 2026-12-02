import { useEffect, useRef, useState } from 'react';
import type { Performance, Grid, BandDocument, ZoneMap, ZoneId } from '../shared/types';
import { frameDocument } from '../shared/copy';
import { gridHash } from '../shared/grid';
import { GridPanel, evolve, evolveZones, makePattern, paintLine } from '../features/grid';
import type { PatternName } from '../features/grid';
import { MappingPanel, createAudioEngine, mapEvents } from '../features/mapping';
import { RhythmPanel, gateNotes, stepDuration } from '../features/rhythm';
import { RecordingPanel, appendFrame, createTake, exportPerformance, MAX_FRAMES } from '../features/recording';
import { RulesPanel } from '../features/rules';
import { ZonesPanel, useZones, boundaryEdges, isBufferIndex, buildMotif, componentAt, resizeBuffer } from '../features/zones';
import { useBand } from './useBand';
import { useArchive } from './useArchive';
import { useTransport } from './useTransport';
import { TransportBar } from './TransportBar';

export function App() {
  const band = useBand();
  const archive = useArchive();
  const engine = useRef<ReturnType<typeof createAudioEngine> | null>(null);
  engine.current ??= createAudioEngine();
  const [sound, setSound] = useState(false);
  const audible = useRef(false);
  const [busy, setBusy] = useState(false);
  const operation = useRef(0);
  const [recording, setRecording] = useState(false);
  const take = useRef<Performance | null>(null);
  const [frameCount, setFrameCount] = useState(0);
  const [replaying, setReplaying] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const replay = useRef<{ take: Performance; index: number; saved: { document: BandDocument; grid: Grid; generation: number } } | null>(null);
  const randomSeed = useRef(47);
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const zones = useZones(band.document.size, band.document.rule);
  const [previewIndex, setPreviewIndex] = useState(-1);
  const [motifHighlight, setMotifHighlight] = useState<Set<number>>(new Set());
  useEffect(() => () => { engine.current?.dispose(); }, []);

  const activeZoneMap: ZoneMap | null = zones.zoneMap;
  const effectiveAssignment: ZoneId[] | null = activeZoneMap ? (zones.previewAssignment ?? activeZoneMap.assignment) : null;
  const effectiveZoneMap: ZoneMap | null = activeZoneMap && effectiveAssignment
    ? { ...activeZoneMap, assignment: effectiveAssignment }
    : null;

  function finishRecording() {
    if (take.current?.frames.length) archive.store(take.current);
    else archive.setStatus('录制尚未包含演化，可单步或开始演奏。');
    take.current = null;
    setRecording(false);
  }
  function endReplay() {
    const active = replay.current;
    if (active) band.restore(active.saved);
    replay.current = null;
    setReplaying(false);
    archive.setStatus('重放结束，已回到演出前的工作区。');
  }
  function publish(document: BandDocument, input: Grid, generation: number, liveZoneMap?: ZoneMap | null) {
    const output = liveZoneMap
      ? evolveZones(input, document.size, liveZoneMap)
      : evolve(input, document.size, document.rule);
    const notes = gateNotes(mapEvents(output.events, document.voices, document.size), document.rhythm, generation);
    band.updateGrid(output.grid, generation + 1);
    band.setEvents(output.events);
    band.setNotes(notes);
    if (audible.current) engine.current?.play(notes);
    return output;
  }
  function tick(): number | null {
    const active = replay.current;
    if (active) {
      const frame = active.take.frames[active.index];
      if (!frame) { endReplay(); return null; }
      const document = frameDocument(frame, active.take.size, active.take.zoneMap);
      const verified = document.zoneMap
        ? evolveZones(frame.input, document.size, document.zoneMap)
        : evolve(frame.input, document.size, document.rule);
      if (gridHash(verified.grid) !== frame.outputHash) {
        endReplay(); archive.setStatus('录制校验失败，已恢复工作区。'); return null;
      }
      band.updateDocument(document);
      publish(document, frame.input, frame.generation, document.zoneMap);
      active.index++;
      setReplayIndex(active.index);
      return stepDuration(frame.rhythm);
    }
    const { document, grid, generation } = band.current.current;
    const output = publish(document, grid, generation, effectiveZoneMap);
    if (take.current) {
      const recording = appendFrame(take.current, document, grid, generation, output.grid);
      take.current = recording;
      setFrameCount(recording.frames.length);
      if (recording.frames.length === MAX_FRAMES) finishRecording();
    }
    return stepDuration(document.rhythm);
  }
  const transport = useTransport(tick, () => engine.current?.stop());
  async function enableSound(): Promise<boolean> {
    try { await engine.current?.unlock(); return true; }
    catch { archive.setStatus('浏览器未能启动声音，可继续无声演化。'); return false; }
  }
  async function play() {
    if (transport.running) { transport.stop(); return; }
    const token = ++operation.current;
    setBusy(true);
    if (soundRef.current) audible.current = await enableSound();
    if (token === operation.current) transport.start();
    setBusy(false);
  }
  function reset() {
    operation.current++;
    transport.stop();
    if (replay.current) endReplay();
    else { band.updateGrid([...band.current.current.document.seed], 0); band.setEvents([]); band.setNotes([]); }
  }
  function pattern(name: PatternName) {
    transport.stop();
    const document = band.current.current.document;
    const grid = makePattern(name, document.size, randomSeed.current++);
    band.updateDocument({ ...document, seed: [...grid] });
    band.updateGrid(grid, 0); band.setEvents([]); band.setNotes([]);
    zones.clearPreview();
  }
  function paint(from: number, to: number, value: number) {
    const document = band.current.current.document;
    const grid = paintLine(band.current.current.grid, document.size, from, to, value);
    band.updateGrid(grid);
    if (band.current.current.generation === 0) band.updateDocument({ ...document, seed: [...grid] });
  }
  function pinCell(index: number) {
    if (!zones.zoneMap || !isBufferIndex(index, band.document.size, zones.zoneMap.buffer)) {
      archive.setStatus('只有缓冲带内的格可以钉归属，核心区已被区域规则锁定。');
      return;
    }
    zones.pinAt(index);
  }
  function pickMotif(index: number) {
    const grid = band.current.current.grid;
    const cells = componentAt(grid, band.document.size, index);
    const motif = buildMotif(cells, band.document.size, `母题 ${zones.spec.motifs.length + 1}`);
    if (!motif) { archive.setStatus('请点在至少包含两个活细胞的连通分量上。'); return; }
    zones.addMotif(motif);
    setMotifHighlight(new Set(cells));
    archive.setStatus(`已抓取移动母题「${motif.name}」，求解时会要求它在整段排演中存活。`);
  }

  function enableZones() {
    // zoneMap 的建立与文档同步由下方 effect 统一处理，避免读到 setState 前的旧值。
    zones.enable();
  }
  useEffect(() => {
    if (!zones.zoneMap) return;
    band.updateDocument({ ...band.current.current.document, zoneMap: zones.zoneMap, rehearsal: zones.spec });
  }, [zones.zoneMap, zones.spec]);
  function changeZoneRule(zone: ZoneId, rule: BandDocument['rule']) {
    if (!zones.zoneMap) return;
    const rules: [BandDocument['rule'], BandDocument['rule']] = [zones.zoneMap.rules[0], zones.zoneMap.rules[1]];
    rules[zone] = rule;
    zones.updateMap({ ...zones.zoneMap, rules });
  }
  function changeBufferWidth(delta: number) {
    if (!zones.zoneMap) return;
    const buffer = { start: zones.zoneMap.buffer.start - delta / 2, end: zones.zoneMap.buffer.end + delta / 2 };
    zones.updateMap(resizeBuffer(zones.zoneMap, band.document.size, buffer));
  }
  function runSolve() {
    if (!zones.zoneMap) return;
    setPreviewIndex(-1);
    zones.solver.solve(band.current.current.document.seed, band.document.size, zones.zoneMap, zones.spec, 1800);
  }
  function previewCandidate(index: number) {
    const candidate = zones.solver.outcome?.candidates[index];
    if (!candidate || !zones.zoneMap) return;
    const boundary = boundaryEdges(candidate.assignment, band.document.size);
    zones.previewCandidate(candidate.assignment, boundary);
    setPreviewIndex(index);
    archive.setStatus(candidate.feasible
      ? `预览候选 ${index + 1}：规则交界总长度 ${candidate.boundaryLength}，可单步或播放试听，确认后全链路应用。`
      : `该候选仍不可行：母题最早第 ${candidate.firstMotifFailure?.generation ?? '—'} 代失守，试听仅作比较，旧归属保持不变。`);
  }
  function confirmCandidate() {
    const candidate = zones.solver.outcome?.candidates[previewIndex];
    if (!candidate || !zones.zoneMap) return;
    zones.confirmAssignment(candidate.assignment);
    archive.setStatus(`归属图已确认：交界长度 ${candidate.boundaryLength}，画笔演化、声部事件与录制共用同一份归属。`);
  }
  function leaveZones() {
    zones.disable();
    const document = band.current.current.document;
    const { zoneMap: _zoneMap, rehearsal: _rehearsal, ...single } = document;
    void _zoneMap; void _rehearsal;
    band.updateDocument(single);
    setMotifHighlight(new Set());
    setPreviewIndex(-1);
  }
  function beginReplay(selected: Performance) {
    transport.stop();
    replay.current = { take: selected, index: 0, saved: structuredClone(band.current.current) };
    setReplaying(true); setReplayIndex(0); transport.start();
  }

  const zonesPanel = (
    <ZonesPanel enabled={zones.zoneMap !== null} zoneMap={zones.zoneMap} globalRule={band.document.rule} spec={zones.spec} tool={zones.tool} size={band.document.size} status={zones.solver.status} progress={zones.solver.progress} outcome={zones.solver.outcome} previewIndex={previewIndex} disabled={replaying} onEnable={enableZones} onDisable={leaveZones} onRuleChange={changeZoneRule} onBufferWidth={changeBufferWidth} onToolChange={zones.setTool} onHorizon={zones.setHorizon} onBounds={zones.setBounds} onRemoveMotif={id => { zones.removeMotif(id); setMotifHighlight(new Set()); }} onSolve={runSolve} onCancelSolve={zones.solver.cancel} onPreview={previewCandidate} onConfirm={confirmCandidate} onRestorePreview={() => { zones.clearPreview(); setPreviewIndex(-1); archive.setStatus('已回到求解前的归属，可继续试听旧方案。'); }} />
  );

  return <main>
    <header className="page-header"><div className="brand-mark" aria-hidden="true"><span/><span/><span/><span/></div><div className="brand"><span className="eyebrow">CELLULAR BAND</span><h1>细胞自动机乐队</h1></div><p>让规则生长，让变化发声。</p><span className="studio-label">演奏工作台</span></header>
    <TransportBar running={transport.running} replaying={replaying} generation={band.generation} sound={sound} busy={busy} onPlay={() => { void play(); }} onStep={() => { tick(); }} onReset={reset} onSound={() => {
      const next = !sound;
      soundRef.current = next;
      setSound(next);
      if (!next) { audible.current = false; engine.current?.stop(); }
      else { void enableSound().then(ok => { if (soundRef.current) audible.current = ok; }); }
    }}/>
    <div className="workspace"><GridPanel grid={band.grid} size={band.document.size} generation={band.generation} events={band.events} disabled={replaying} zoneMap={zones.zoneMap} effectiveAssignment={effectiveAssignment} tool={zones.tool} previewBoundary={zones.previewBoundary} motifHighlight={motifHighlight} onPaint={paint} onPin={pinCell} onMotif={pickMotif} onPattern={pattern}/><aside>
      {zonesPanel}
      {!zones.zoneMap && <RulesPanel rule={band.document.rule} disabled={replaying} onChange={rule => band.updateDocument({ ...band.current.current.document, rule })} />}
      <MappingPanel voices={band.document.voices} notes={band.notes} disabled={replaying} onChange={voices => band.updateDocument({ ...band.current.current.document, voices })} />
    </aside></div>
    <RhythmPanel rhythm={band.document.rhythm} voices={band.document.voices} generation={band.generation} disabled={replaying} onChange={rhythm => band.updateDocument({ ...band.current.current.document, rhythm })} />
    <RecordingPanel takes={archive.takes} recording={recording} frameCount={frameCount} replaying={replaying} replayIndex={replayIndex} status={archive.status} onRecord={() => {
      if (take.current) finishRecording();
      else {
        // 录制固化当前实际生效的归属图（含正在试听的预览候选），与每代演化严格同源。
        take.current = createTake(band.document.size, effectiveZoneMap ?? undefined);
        setRecording(true); setFrameCount(0);
        archive.setStatus(effectiveZoneMap ? '录制中，归属图随演出固定保存，画笔演化与声部事件共用同一份。' : '录制中，演奏或单步以写入每一代。');
      }
    }} onReplay={beginReplay} onExport={exportPerformance} onDelete={archive.remove} onImport={archive.importTake}/>
    <footer className="page-footer"><span>出生与消亡，都是一次演奏。</span><span className="mono">BAND / JDK–047</span></footer>
  </main>;
}
