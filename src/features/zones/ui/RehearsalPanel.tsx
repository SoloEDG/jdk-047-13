import type { RehearsalSpec, ZoneId, ZoneMap } from '../../../shared/types';
import type { SolverOutcome, SolverProgress } from '../lib/solver';
import type { SolverStatus } from '../lib/useZoneSolver';
import { boundaryLength } from '../lib/zones';

interface Props {
  spec: RehearsalSpec;
  zoneMap: ZoneMap;
  size: number;
  status: SolverStatus;
  progress: SolverProgress | null;
  outcome: SolverOutcome | null;
  previewIndex: number;
  disabled: boolean;
  onHorizon: (value: number) => void;
  onBounds: (zone: ZoneId, field: 'min' | 'max', value: number) => void;
  onRemoveMotif: (id: string) => void;
  onSolve: () => void;
  onCancel: () => void;
  onPreview: (index: number) => void;
  onConfirm: () => void;
  onRestorePreview: () => void;
}

const zoneName = (zone: ZoneId) => zone === 0 ? '区域 A' : '区域 B';

export function RehearsalPanel(props: Props) {
  const { spec, outcome, status } = props;
  const running = status === 'running';
  return <div className="rehearsal-card">
    <div className="rehearsal-head"><h3>排演约束与求解</h3><span className="small-label">归属图整段固定 · 先硬约束后交界长度</span></div>
    <label className="constraint-row">演化代数 horizon
      <input type="number" min={4} max={120} disabled={props.disabled || running} value={spec.horizon} onChange={event => props.onHorizon(Number(event.target.value))} />
    </label>
    {([0, 1] as ZoneId[]).map(zone => <div className="constraint-row bounds-row" key={zone}>
      <span><i className="zone-swatch" style={{ background: zone === 0 ? '#367e89' : '#d77b60' }} />{zoneName(zone)} 每代事件数</span>
      <span className="bounds-inputs">
        <input type="number" min={0} max={576} disabled={props.disabled || running} value={spec.eventBounds[zone].min} onChange={event => props.onBounds(zone, 'min', Number(event.target.value))} />
        <em>–</em>
        <input type="number" min={0} max={576} disabled={props.disabled || running} value={spec.eventBounds[zone].max} onChange={event => props.onBounds(zone, 'max', Number(event.target.value))} />
      </span>
    </div>)}
    <div className="motif-list">
      <div className="motif-head"><span>必须保全的移动母题</span><strong>{spec.motifs.length}</strong></div>
      {spec.motifs.length === 0 ? <p className="hint">选「母题」工具后点网格中的活细胞，可抓取连通分量。</p> : spec.motifs.map((motif, index) => <div className="motif-row" key={motif.id}>
        <span className="motif-index">{index + 1}</span>
        <div><strong>{motif.name}</strong><small>{motif.cells.length} 细胞 · {motif.width}×{motif.height}</small></div>
        <button disabled={props.disabled || running} aria-label={`移除${motif.name}`} onClick={() => props.onRemoveMotif(motif.id)}>×</button>
      </div>)}
    </div>
    <div className="solver-actions">
      <button className="solve-button" disabled={props.disabled || running} onClick={props.onSolve}>求解整段归属</button>
      {running && <button onClick={props.onCancel}>停止</button>}
    </div>
    {running && <div className="solver-progress" role="status">
      <span>整段仿真 {props.progress?.attempts ?? 0} 次 · {props.progress?.elapsedMs ?? 0} ms</span>
      <span>当前最短交界 {props.progress?.bestBoundary ?? boundaryLength(props.zoneMap.assignment, props.size)}{props.progress?.feasibleFound ? ' · 已有可行解' : ''}</span>
    </div>}
    {outcome && !running && <div className="candidate-card">
      <div className="candidate-head">
        <strong className={outcome.feasible ? 'ok' : 'warn'}>{outcome.feasible ? `找到 ${outcome.candidates.length} 个可行候选` : '没有可行归属'}</strong>
        <span className="small-label">按规则交界总长度排序</span>
      </div>
      {outcome.candidates.map((candidate, index) => <div className={`candidate-row ${index === props.previewIndex ? 'active' : ''}`} key={index}>
        <button className="candidate-select" disabled={props.disabled} onClick={() => props.onPreview(index)}>
          <span>候选 {index + 1}</span>
          <span className="mono">交界 {candidate.boundaryLength}{candidate.feasible ? '' : ` · 母题失守第 ${candidate.firstMotifFailure?.generation ?? '—'} 代`}</span>
        </button>
      </div>)}
      {!outcome.feasible && outcome.candidates[0] && <div className="bounds-preview">
        {outcome.candidates[0].boundsPreview.map(item => <p key={item.zone} className={item.observed.min < item.min || item.observed.max > item.max ? 'warn' : 'ok'}>
          {zoneName(item.zone)} 实际每代 {item.observed.min}–{item.observed.max}（要求 {item.min}–{item.max}）
        </p>)}
        {outcome.candidates[0].firstMotifFailure && <p className="warn">母题「{outcome.candidates[0].firstMotifFailure.name}」第 {outcome.candidates[0].firstMotifFailure.generation} 代首次失守</p>}
      </div>}
      {!outcome.feasible && outcome.conflicts.length > 0 && <div className="conflict-card">
        <strong>相争的锁定项</strong>
        {outcome.conflicts.map((conflict, index) => <p key={index} className="warn">
          {conflict.index >= 0 ? `缓冲格 (x${conflict.x}, y${conflict.y}) 钉在 ${zoneName(conflict.zone)}：` : '约束冲突：'}{conflict.reason}
        </p>)}
      </div>}
      <div className="candidate-footer">
        <button disabled={props.disabled || !outcome.feasible} className="confirm-button" onClick={props.onConfirm}>确认候选并全链路应用</button>
        <button disabled={props.disabled} onClick={props.onRestorePreview}>回到旧归属继续试听</button>
      </div>
    </div>}
  </div>;
}
