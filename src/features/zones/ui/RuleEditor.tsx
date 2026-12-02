import type { Rule } from '../../../shared/types';
import { rulePresets } from '../../rules/model/presets';
import { ruleLabel, toggleCount } from '../../rules/lib/rule';

interface Props {
  rule: Rule;
  accent: string;
  title: string;
  disabled: boolean;
  onChange: (rule: Rule) => void;
}

export function RuleEditor({ rule, accent, title, disabled, onChange }: Props) {
  return <div className="rule-editor" style={{ '--zone-accent': accent } as React.CSSProperties}>
    <div className="rule-editor-head"><i className="zone-swatch" style={{ background: accent }} /> <strong>{title}</strong><span className="mono rule-code">{ruleLabel(rule)}</span></div>
    <div className="preset-row compact">{rulePresets.map(preset => <button key={preset.name} disabled={disabled} className={ruleLabel(preset.rule) === ruleLabel(rule) ? 'active' : ''} onClick={() => onChange({ ...preset.rule, boundary: rule.boundary })}>{preset.name}</button>)}</div>
    <fieldset className="count-field" disabled={disabled}>
      <legend>出生 · 相邻存活数</legend>
      <div className="count-buttons">{Array.from({ length: 9 }, (_, count) =>
        <button key={count} aria-pressed={rule.birth.includes(count)} className={rule.birth.includes(count) ? 'selected' : ''} onClick={() => onChange(toggleCount(rule, 'birth', count))}>{count}</button>)}
      </div>
    </fieldset>
    <fieldset className="count-field" disabled={disabled}>
      <legend>存活 · 相邻存活数</legend>
      <div className="count-buttons">{Array.from({ length: 9 }, (_, count) =>
        <button key={count} aria-pressed={rule.survive.includes(count)} className={rule.survive.includes(count) ? 'selected' : ''} onClick={() => onChange(toggleCount(rule, 'survive', count))}>{count}</button>)}
      </div>
    </fieldset>
    <label className="inline-label">边界<select aria-label="边界" disabled={disabled} value={rule.boundary} onChange={event => onChange({ ...rule, boundary: event.target.value as Rule['boundary'] })}><option value="wrap">环绕相接</option><option value="wall">边缘外全为空</option></select></label>
  </div>;
}
