export interface Tables {
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  e?: Float32Array;
  x?: Float32Array;
  l?: Float32Array;
  w: number;
  h: number;
}

export type Status = 'idle' | 'ready' | 'running' | 'paused';

export type ScanPattern = 'raster' | 'columns' | 'spiral' | 'diagonal';

export type SynthesisMode = 'direct' | 'am_noise' | 'fm';

export type FilterType = 'off' | 'lowpass' | 'highpass' | 'bandpass';

export interface Preset {
  name: string;
  hz: number;
  gain: number;
  centerMix: number;
  edgeMod: number;
  stereoSpread: number;
  fmHarmonicity: number;
  fmDepth: number;
  lfoRate: number;
  lfoGainAmt: number;
  lfoHzAmt: number;
  lfoFMAmt: number;
  filterType: FilterType;
  filterCutoff: number;
  filterQ: number;
  filterModAmt: number;
  wtPos: number;
  wtPosRate: number;
  wtPosLFOAmt: number;
  maxDim: number;
  dcBlock: boolean;
  mode: SynthesisMode;
}

export interface AudioParams {
  hz: number;
  gain: number;
  centerMix: number;
  edgeMod: number;
  stereoSpread: number;
  fmHarmonicity: number;
  fmDepth: number;
  lfoRate: number;
  lfoGainAmt: number;
  lfoHzAmt: number;
  lfoFMAmt: number;
  filterType: FilterType;
  filterCutoff: number;
  filterQ: number;
  filterModAmt: number;
  wtPos: number;
  wtPosRate: number;
  wtPosLFOAmt: number;
}

export interface ImageParams {
  maxDim: number;
  dcBlock: boolean;
  scanPattern: ScanPattern;
  mode: SynthesisMode;
}

export interface AppState {
  status: Status;
  imgURL: string | null;
  tables: Tables | null;
  sr: number | null;
  audioParams: AudioParams;
  imageParams: ImageParams;
  currentPreset: string;
}

export interface GridCell {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
}

export interface ColorGrid {
  width: number;
  height: number;
  cells: GridCell[];
}
