export type Grid = number[];
export type Boundary = 'wrap' | 'wall';
export interface Rule { birth: number[]; survive: number[]; boundary: Boundary }
export type Instrument = 'bell' | 'pluck' | 'bass' | 'drum';
export type EventKind = 'birth' | 'death';
export type ZoneId = 0 | 1;
export interface CellEvent { index: number; x: number; y: number; kind: EventKind; zone: ZoneId }
export interface Voice {
  name: string;
  birth: Instrument;
  death: Instrument;
  root: number;
  gain: number;
  muted: boolean;
}
export interface Rhythm { bpm: number; gates: boolean[][] }
/** 重叠缓冲带：列为 [start, end] 的闭区间，核心区在缓冲带两侧，归属各自锁死。 */
export interface BufferBand { start: number; end: number }
/** 钉住的缓冲格归属：格索引 -> 区域，求解器不得翻转。 */
export type PinMap = Record<number, ZoneId>;
/** 双区域规则与整段固定的归属图。 */
export interface ZoneMap {
  rules: [Rule, Rule];
  buffer: BufferBand;
  pins: PinMap;
  assignment: ZoneId[];
}
/** 必须保全的移动母题：以包围盒内相对索引记录形状，追踪时允许整体平移。 */
export interface Motif {
  id: string;
  name: string;
  width: number;
  height: number;
  cells: number[];
}
export interface EventBounds { min: number; max: number }
/** 一段排演的约束：演化代数、每区每代事件数量范围、必保母题。 */
export interface RehearsalSpec {
  horizon: number;
  eventBounds: [EventBounds, EventBounds];
  motifs: Motif[];
}
export interface BandDocument {
  size: number;
  seed: Grid;
  rule: Rule;
  voices: Voice[];
  rhythm: Rhythm;
  /** 缺省即为旧的单一区域演出，rule 对整张网格生效。 */
  zoneMap?: ZoneMap;
  rehearsal?: RehearsalSpec;
}
export interface Note {
  index: number;
  region: number;
  zone: ZoneId;
  kind: EventKind;
  instrument: Instrument;
  midi: number;
  pan: number;
  gain: number;
  duration: number;
}
export interface PerformanceFrame {
  generation: number;
  input: Grid;
  rule: Rule;
  voices: Voice[];
  rhythm: Rhythm;
  outputHash: string;
}
export interface Performance {
  version: 1 | 2;
  id: string;
  name: string;
  created: string;
  size: number;
  frames: PerformanceFrame[];
  /** v2：整段固定的归属图，重放、校验与发声共用；v1 缺省视为单一区域。 */
  zoneMap?: ZoneMap;
}
export interface Evolution {
  grid: Grid;
  events: CellEvent[];
}
