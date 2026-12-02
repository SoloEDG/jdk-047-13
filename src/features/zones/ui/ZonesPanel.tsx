import type { RehearsalSpec, Rule, ZoneId, ZoneMap } from '../../../shared/types';
import { ruleLabel } from '../../rules/lib/rule';
import { boundaryLength } from '../lib/zones';
import type { GridTool } from '../lib/useZones';
import type { SolverStatus } from '../lib/useZoneSolver';
import type { SolverOutcome, SolverProgress } from '../lib/solver';
import { RuleEditor } from './RuleEditor';
import { RehearsalPanel } from './RehearsalPanel';

interface Props {
  enabled: boolean;
  zoneMap: ZoneMap | null;
  globalRule: Rule;
  spec: RehearsalSpec;
  tool: GridTool;
  size: number;
  status: SolverStatus;
  progress: SolverProgress | null;
  outcome: SolverOutcome | null;
  previewIndex: number;
  disabled: boolean;
  onEnable: () => void;
  onDisable: () => void;
  onRuleChange: (zone: ZoneId, rule: Rule) => void;
  onBufferWidth: (delta: number) => void;
  onToolChange: (tool: GridTool) => void;
  onHorizon: (value: number) => void;
  onBounds: (zone: ZoneId, field: 'min' | 'max', value: number) => void;
  onRemoveMotif: (id: string) => void;
  onSolve: () => void;
  onCancelSolve: () => void;
  onPreview: (index: number) => void;
  onConfirm: () => void;
  onRestorePreview: () => void;
}

const tools: [GridTool, string, string][] = [
  ['paint', '画笔', '演化细胞'],
  ['pin', '钉归属', '钉住缓冲格'],
  ['motif', '母题', '抓取移动母题'],
];

export function ZonesPanel(props: Props) {
  if (!props.enabled || !props.zoneMap) {
    return <section className="panel zones-panel" aria-label="区域规则">
      <div className="section-heading"><h2>区域规则</h2><span className="small-label">当前：全局单规则</span></div>
      <p className="hint">现有规则对整张网格生效。启用双区域后，两个演化风格可在同一段乐曲中相遇，中间保留重叠缓冲带。</p>
      <button className="enable-zones" disabled={props.disabled} onClick={props.onEnable}>启用双区域 · 带缓冲带</button>
    </section>;
  }
  const zoneMap = props.zoneMap;
  const pinCount = Object.keys(zoneMap.pins).length;
  return <section className="panel zones-panel" aria-label="区域规则">
    <div className="section-heading"><h2>区域规则</h2><button className="leave-zones" disabled={props.disabled} onClick={props.onDisable}>回到单区域</button></div>
    <div className="zone-mode-note"><span className="mono">{ruleLabel(zoneMap.rules[0])} × {ruleLabel(zoneMap.rules[1])}</span><span className="small-label">交界 {boundaryLength(zoneMap.assignment, props.size)} · 钉住 {pinCount} 格</span></div>
    <div className="rule-editor-grid">
      <RuleEditor rule={zoneMap.rules[0]} accent="#367e89" title="区域 A · 左侧锁定" disabled={props.disabled} onChange={rule => props.onRuleChange(0, rule)} />
      <RuleEditor rule={zoneMap.rules[1]} accent="#d77b60" title="区域 B · 右侧锁定" disabled={props.disabled} onChange={rule => props.onRuleChange(1, rule)} />
    </div>
    <div className="buffer-control">
      <span>重叠缓冲带宽度 <strong className="mono">{zoneMap.buffer.end - zoneMap.buffer.start + 1}</strong> 列（x{zoneMap.buffer.start}–x{zoneMap.buffer.end}）</span>
      <span className="buffer-buttons"><button disabled={props.disabled || zoneMap.buffer.end - zoneMap.buffer.start <= 1} onClick={() => props.onBufferWidth(-2)}>−</button><button disabled={props.disabled || zoneMap.buffer.start <= 1 || zoneMap.buffer.end >= props.size - 2} onClick={() => props.onBufferWidth(2)}>＋</button></span>
    </div>
    <div className="tool-row" role="group" aria-label="网格工具">
      {tools.map(([value, label, hint]) => <button key={value} aria-pressed={props.tool === value} className={props.tool === value ? 'active' : ''} disabled={props.disabled} onClick={() => props.onToolChange(value)}><strong>{label}</strong><small>{hint}</small></button>)}
    </div>
    <p className="hint">核心区归属锁死；缓冲格在「钉归属」工具下点击翻转并钉住，再点一次取消。钉住项在求解中永不翻转。</p>
    <RehearsalPanel
      spec={props.spec} zoneMap={zoneMap} size={props.size} status={props.status} progress={props.progress}
      outcome={props.outcome} previewIndex={props.previewIndex} disabled={props.disabled}
      onHorizon={props.onHorizon} onBounds={props.onBounds} onRemoveMotif={props.onRemoveMotif}
      onSolve={props.onSolve} onCancel={props.onCancelSolve} onPreview={props.onPreview}
      onConfirm={props.onConfirm} onRestorePreview={props.onRestorePreview}
    />
  </section>;
}
