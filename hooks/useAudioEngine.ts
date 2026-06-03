import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Tables,
  AudioParams,
  Status,
  SynthesisMode,
  FilterType,
} from '../types';

const audioWorkletCode = `
class ImageTableProcessor extends AudioWorkletProcessor {
  rTable = new Float32Array(0);
  gTable = new Float32Array(0);
  bTable = new Float32Array(0);
  eTable = new Float32Array(0);
  xTable = new Float32Array(0);
  lTable = new Float32Array(0);
  tableLen = 0;
  tableW = 0;
  tableH = 0;
  
  phase = 0;
  lfoPhase = 0;
  wtPos = 0.5;

  // Audio Params
  hz = 2;
  gain = 0.6;
  centerMix = 0.6;
  edgeMod = 0;
  stereoSpread = 1.0;
  fmHarmonicity = 1.0;
  fmDepth = 0;
  lfoRate = 0;
  lfoGainAmt = 0;
  lfoHzAmt = 0;
  lfoFMAmt = 0;
  filterType = 'off';
  filterCutoff = 20000;
  filterQ = 1;
  filterModAmt = 0;
  wtPosRate = 0;
  wtPosLFOAmt = 0;

  // Filter state
  lx1 = 0; lx2 = 0; ly1 = 0; ly2 = 0;
  rx1 = 0; rx2 = 0; ry1 = 0; ry2 = 0;
  
  useNoise = false;
  useFM = false;
  
  visTick = 0;
  lastIdx = -1;
  noiseSeed = Math.random() * 1000000;
  
  constructor() {
    super();
    this.port.onmessage = this.handleMessage.bind(this);
  }

  resetFilterState() {
    this.lx1 = 0; this.lx2 = 0; this.ly1 = 0; this.ly2 = 0;
    this.rx1 = 0; this.rx2 = 0; this.ry1 = 0; this.ry2 = 0;
  }
  
  handleMessage(event) {
    const { type, payload } = event.data;
    
    switch (type) {
      case 'tables':
        this.rTable = payload.r;
        this.gTable = payload.g;
        this.bTable = payload.b;
        this.eTable = payload.e || new Float32Array(0);
        this.xTable = payload.x || new Float32Array(0);
        this.lTable = payload.l || new Float32Array(0);
        this.tableLen = this.rTable.length;
        this.tableW = payload.w;
        this.tableH = payload.h;
        break;
      case 'mode':
        this.useNoise = payload.useNoise;
        this.useFM = payload.useFM;
        break;
      case 'resetPhase':
        this.phase = 0;
        this.lfoPhase = 0;
        this.resetFilterState();
        break;
      case 'hz': this.hz = payload; break;
      case 'gain': this.gain = payload; break;
      case 'centerMix': this.centerMix = payload; break;
      case 'edgeMod': this.edgeMod = payload; break;
      case 'stereoSpread': this.stereoSpread = payload; break;
      case 'fmHarmonicity': this.fmHarmonicity = payload; break;
      case 'fmDepth': this.fmDepth = payload; break;
      case 'lfoRate': this.lfoRate = payload; break;
      case 'lfoGainAmt': this.lfoGainAmt = payload; break;
      case 'lfoHzAmt': this.lfoHzAmt = payload; break;
      case 'lfoFMAmt': this.lfoFMAmt = payload; break;
      case 'filterType': this.filterType = payload; this.resetFilterState(); break;
      case 'filterCutoff': this.filterCutoff = payload; break;
      case 'filterQ': this.filterQ = payload; break;
      case 'filterModAmt': this.filterModAmt = payload; break;
      case 'wtPos': this.wtPos = payload; break;
      case 'wtPosRate': this.wtPosRate = payload; break;
      case 'wtPosLFOAmt': this.wtPosLFOAmt = payload; break;
    }
  }
  
  generateNoise() {
    this.noiseSeed = (this.noiseSeed * 9301 + 49297) % 233280;
    return (this.noiseSeed / 233280) * 2 - 1;
  }

  sampleBilinear(tbl, phase01, pos01) {
    if (!tbl || this.tableW < 2 || this.tableH < 2) return tbl ? tbl[0] || 0 : 0;
    const x = phase01 * (this.tableW - 1);
    const y = pos01   * (this.tableH - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const xf = x - x0,        yf = y - y0;
    const x1 = x0 + 1;
    const y1 = y0 + 1;

    const i00 = y0 * this.tableW + x0;
    const i10 = y0 * this.tableW + x1;
    const i01 = y1 * this.tableW + x0;
    const i11 = y1 * this.tableW + x1;

    const v00 = tbl[i00] || 0, v10 = tbl[i10] || 0, v01 = tbl[i01] || 0, v11 = tbl[i11] || 0;

    const vx0 = v00 + (v10 - v00) * xf;
    const vx1 = v01 + (v11 - v01) * xf;
    return vx0 + (vx1 - vx0) * yf;
  }
  
  process(inputs, outputs, parameters) {
    const output = outputs[0];
    const leftChannel = output[0];
    const rightChannel = output.length > 1 ? output[1] : output[0];
    
    if (this.tableLen === 0) {
      leftChannel.fill(0);
      if (rightChannel !== leftChannel) rightChannel.fill(0);
      return true;
    }
    
    for (let i = 0; i < leftChannel.length; i++) {
      // --- LFO Calculation ---
      this.lfoPhase += this.lfoRate / sampleRate;
      this.lfoPhase %= 1.0;
      const lfoIndex = Math.floor(this.lfoPhase * this.tableLen);
      const lfoValue = this.lTable.length > lfoIndex ? this.lTable[lfoIndex] : 0;

      const effectiveGain = this.gain * (1.0 + lfoValue * this.lfoGainAmt);
      const effectiveHz = this.hz + lfoValue * this.lfoHzAmt;
      const effectiveFmDepth = this.fmDepth + lfoValue * this.lfoFMAmt * this.fmDepth;

      // --- Main Oscillator ---
      this.phase += effectiveHz / sampleRate;
      this.phase %= 1.0;
      
      const index = Math.floor(this.phase * this.tableLen);
      let left = 0, right = 0;

      // --- Wavetable Position ---
      this.wtPos += this.wtPosRate / sampleRate;
      this.wtPos = ((this.wtPos % 1.0) + 1.0) % 1.0;
      const wtPosMod = this.wtPos + this.wtPosLFOAmt * lfoValue;
      const finalWtPos = Math.max(0, Math.min(1, wtPosMod));

      if (this.useFM) {
        // --- FM Synthesis Logic ---
        const modPhase = (this.phase * this.fmHarmonicity);
        const modPhase01 = ((modPhase % 1.0) + 1.0) % 1.0;
        const modValue = this.sampleBilinear(this.rTable, modPhase01, finalWtPos);

        const baseModAmount = (this.sampleBilinear(this.bTable, this.phase, finalWtPos) + 1) * 0.5;
        const totalModIndex = baseModAmount * effectiveFmDepth;

        const carrierPhaseOffset = modValue * totalModIndex;
        const carrierPhase = this.phase + carrierPhaseOffset;
        const positiveCarrierPhase = ((carrierPhase % 1.0) + 1.0) % 1.0;
        
        const sample = this.sampleBilinear(this.gTable, positiveCarrierPhase, finalWtPos);

        const panX = this.xTable.length > index ? this.xTable[index] : 0.5;
        const pan = (panX - 0.5) * 2 * this.stereoSpread;
        const clampedPan = Math.max(-1, Math.min(1, pan));
        const panAngle = (clampedPan + 1) * 0.78539816339;
        
        left = sample * Math.cos(panAngle);
        right = sample * Math.sin(panAngle);

      } else {
        // --- Direct/AM Synthesis Logic ---
        const r = this.sampleBilinear(this.rTable, this.phase, finalWtPos);
        const g = this.sampleBilinear(this.gTable, this.phase, finalWtPos);
        const b = this.sampleBilinear(this.bTable, this.phase, finalWtPos);

        const panX = this.xTable.length > index ? this.xTable[index] : 0.5;
        const pan = (panX - 0.5) * 2 * this.stereoSpread;
        const clampedPan = Math.max(-1, Math.min(1, pan));
        
        const panAngle = (clampedPan + 1) * 0.78539816339;
        const r_pan_left = Math.cos(panAngle);
        const r_pan_right = Math.sin(panAngle);
        const b_pan_left = Math.sin(panAngle);
        const b_pan_right = Math.cos(panAngle);

        const center = g * this.centerMix;
        
        left = r * r_pan_left + b * b_pan_left + center;
        right = r * r_pan_right + b * b_pan_right + center;
      }
      
      // --- Spectral Filter ---
      let filteredLeft = left;
      let filteredRight = right;

      if (this.filterType !== 'off' && this.lTable.length > index) {
        const filterModValue = this.lTable[index];
        const cutoffMod = Math.pow(2, filterModValue * this.filterModAmt);
        const effectiveCutoff = Math.max(20, Math.min(sampleRate / 2 - 1, this.filterCutoff * cutoffMod));
        
        const w0 = 2 * Math.PI * effectiveCutoff / sampleRate;
        const alpha = Math.sin(w0) / (2 * this.filterQ);
        const cos_w0 = Math.cos(w0);

        let b0, b1, b2, a0, a1, a2;
        a0 = 1 + alpha;
        a1 = -2 * cos_w0;
        a2 = 1 - alpha;

        switch (this.filterType) {
          case 'lowpass':
            b0 = (1 - cos_w0) / 2;
            b1 = 1 - cos_w0;
            b2 = (1 - cos_w0) / 2;
            break;
          case 'highpass':
            b0 = (1 + cos_w0) / 2;
            b1 = -(1 + cos_w0);
            b2 = (1 + cos_w0) / 2;
            break;
          case 'bandpass':
            b0 = alpha;
            b1 = 0;
            b2 = -alpha;
            break;
          default: // 'off' or unknown
             b0=a0; b1=b2=a1=a2=0; // Pass-through
        }
        
        const norm_b0 = b0 / a0, norm_b1 = b1 / a0, norm_b2 = b2 / a0;
        const norm_a1 = a1 / a0, norm_a2 = a2 / a0;

        filteredLeft = norm_b0 * left + norm_b1 * this.lx1 + norm_b2 * this.lx2 - norm_a1 * this.ly1 - norm_a2 * this.ly2;
        this.lx2 = this.lx1; this.lx1 = left; this.ly2 = this.ly1; this.ly1 = filteredLeft;

        filteredRight = norm_b0 * right + norm_b1 * this.rx1 + norm_b2 * this.rx2 - norm_a1 * this.ry1 - norm_a2 * this.ry2;
        this.rx2 = this.rx1; this.rx1 = right; this.ry2 = this.ry1; this.ry1 = filteredRight;
      }
      
      const edge = this.eTable[index] || 0;
      const gainMod = 1.0 + edge * this.edgeMod;

      leftChannel[i] = filteredLeft * effectiveGain * gainMod;
      rightChannel[i] = filteredRight * effectiveGain * gainMod;
      
      if (this.useNoise) {
        const noise = this.generateNoise();
        leftChannel[i] *= noise;
        rightChannel[i] *= noise;
      }
      
      if (++this.visTick >= 128) {
        this.visTick = 0;
        const idx = this.tableLen ? Math.floor(this.phase * this.tableLen) % this.tableLen : 0;
        if (idx !== this.lastIdx) {
          this.port.postMessage({ type: 'vis', index: idx });
          this.lastIdx = idx;
        }
      }
    }
    
    return true;
  }
}

registerProcessor('image-table-processor', ImageTableProcessor);
`;

export function useAudioEngine(onMessage?: (event: MessageEvent) => void) {
  const audioContextRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [sampleRate, setSampleRate] = useState<number | null>(null);
  const onMessageRef = useRef(onMessage);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  const initAudio = useCallback(async () => {
    if (audioContextRef.current) return true;
    try {
      const AudioContext =
        window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioContext();

      if (ctx.state === 'running') {
        await ctx.suspend();
      }

      audioContextRef.current = ctx;
      setSampleRate(ctx.sampleRate);

      const blob = new Blob([audioWorkletCode], {
        type: 'application/javascript',
      });
      const url = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);

      const workletNode = new AudioWorkletNode(ctx, 'image-table-processor');
      workletNodeRef.current = workletNode;
      if (onMessageRef.current) {
        workletNode.port.onmessage = (event) => onMessageRef.current?.(event);
      }
      workletNode.connect(ctx.destination);

      setStatus('ready');
      return true;
    } catch (error) {
      console.error('Failed to initialize audio:', error);
      setStatus('idle');
      return false;
    }
  }, []);

  const start = useCallback(async () => {
    if (!audioContextRef.current || status === 'running') return;
    try {
      if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume();
      }
      setStatus('running');
    } catch (error) {
      console.error('Failed to start audio:', error);
    }
  }, [status]);

  const pause = useCallback(() => {
    if (status === 'running' && audioContextRef.current) {
      audioContextRef.current.suspend();
      setStatus('paused');
    }
  }, [status]);

  const resume = useCallback(async () => {
    if (status === 'paused' && audioContextRef.current) {
      try {
        await audioContextRef.current.resume();
        setStatus('running');
      } catch (error) {
        console.error('Failed to resume audio:', error);
      }
    }
  }, [status]);

  const stop = useCallback(() => {
    if (
      (status === 'running' || status === 'paused') &&
      audioContextRef.current
    ) {
      audioContextRef.current.suspend();
      if (workletNodeRef.current) {
        workletNodeRef.current.port.postMessage({ type: 'resetPhase' });
      }
      setStatus('ready');
    }
  }, [status]);

  const sendTables = useCallback((tables: Tables) => {
    if (workletNodeRef.current) {
      workletNodeRef.current.port.postMessage({
        type: 'tables',
        payload: tables,
      });
    }
  }, []);

  const updateAudioParams = useCallback((params: AudioParams) => {
    if (workletNodeRef.current) {
      workletNodeRef.current.port.postMessage({
        type: 'hz',
        payload: params.hz,
      });
      workletNodeRef.current.port.postMessage({
        type: 'gain',
        payload: params.gain,
      });
      workletNodeRef.current.port.postMessage({
        type: 'centerMix',
        payload: params.centerMix,
      });
      workletNodeRef.current.port.postMessage({
        type: 'edgeMod',
        payload: params.edgeMod,
      });
      workletNodeRef.current.port.postMessage({
        type: 'stereoSpread',
        payload: params.stereoSpread,
      });
      workletNodeRef.current.port.postMessage({
        type: 'fmHarmonicity',
        payload: params.fmHarmonicity,
      });
      workletNodeRef.current.port.postMessage({
        type: 'fmDepth',
        payload: params.fmDepth,
      });
      workletNodeRef.current.port.postMessage({
        type: 'lfoRate',
        payload: params.lfoRate,
      });
      workletNodeRef.current.port.postMessage({
        type: 'lfoGainAmt',
        payload: params.lfoGainAmt,
      });
      workletNodeRef.current.port.postMessage({
        type: 'lfoHzAmt',
        payload: params.lfoHzAmt,
      });
      workletNodeRef.current.port.postMessage({
        type: 'lfoFMAmt',
        payload: params.lfoFMAmt,
      });
      workletNodeRef.current.port.postMessage({
        type: 'filterType',
        payload: params.filterType,
      });
      workletNodeRef.current.port.postMessage({
        type: 'filterCutoff',
        payload: params.filterCutoff,
      });
      workletNodeRef.current.port.postMessage({
        type: 'filterQ',
        payload: params.filterQ,
      });
      workletNodeRef.current.port.postMessage({
        type: 'filterModAmt',
        payload: params.filterModAmt,
      });
      workletNodeRef.current.port.postMessage({
        type: 'wtPos',
        payload: params.wtPos,
      });
      workletNodeRef.current.port.postMessage({
        type: 'wtPosRate',
        payload: params.wtPosRate,
      });
      workletNodeRef.current.port.postMessage({
        type: 'wtPosLFOAmt',
        payload: params.wtPosLFOAmt,
      });
    }
  }, []);

  const updateMode = useCallback((mode: SynthesisMode) => {
    if (workletNodeRef.current) {
      workletNodeRef.current.port.postMessage({
        type: 'mode',
        payload: {
          useNoise: mode === 'am_noise',
          useFM: mode === 'fm',
        },
      });
    }
  }, []);

  useEffect(() => {
    return () => {
      audioContextRef.current?.close().catch(console.error);
    };
  }, []);

  return {
    status,
    sampleRate,
    initAudio,
    start,
    pause,
    resume,
    stop,
    sendTables,
    updateAudioParams,
    updateMode,
  };
}
