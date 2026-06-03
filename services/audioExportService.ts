import { Tables, AudioParams, SynthesisMode } from '../types';

// Helper to write a string to a DataView
function writeString(view: DataView, offset: number, string: string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

// Simple pseudo-random noise generator (same as in worklet)
function createNoiseGenerator() {
  let seed = Math.random() * 1000000;
  return () => {
    seed = (seed * 9301 + 49297) % 233280;
    return (seed / 233280) * 2 - 1;
  };
}

function sampleBilinear(
  tbl: Float32Array,
  phase01: number,
  pos01: number,
  tableW: number,
  tableH: number
): number {
  if (!tbl || tableW < 2 || tableH < 2) return tbl ? tbl[0] || 0 : 0;
  const x = phase01 * (tableW - 1);
  const y = pos01 * (tableH - 1);
  const x0 = Math.floor(x),
    y0 = Math.floor(y);
  const xf = x - x0,
    yf = y - y0;
  const x1 = x0 + 1;
  const y1 = y0 + 1;

  const i00 = y0 * tableW + x0;
  const i10 = y0 * tableW + x1;
  const i01 = y1 * tableW + x0;
  const i11 = y1 * tableW + x1;

  const v00 = tbl[i00] || 0,
    v10 = tbl[i10] || 0,
    v01 = tbl[i01] || 0,
    v11 = tbl[i11] || 0;

  const vx0 = v00 + (v10 - v00) * xf;
  const vx1 = v01 + (v11 - v01) * xf;
  return vx0 + (vx1 - vx0) * yf;
}

export async function exportToWav(
  tables: Tables,
  duration: number,
  sampleRate: number,
  audioParams: AudioParams,
  mode: SynthesisMode
): Promise<Blob> {
  const numChannels = 2;
  const bitsPerSample = 16;
  const numSamples = Math.floor(duration * sampleRate);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF header
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');

  // "fmt " sub-chunk
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // Sub-chunk size
  view.setUint16(20, 1, true); // Audio format (1 for PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // "data" sub-chunk
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // Audio data
  const { r, g, b, e, x, l, w, h } = tables;
  const {
    hz,
    gain,
    centerMix,
    edgeMod,
    stereoSpread,
    fmHarmonicity,
    fmDepth,
    lfoRate,
    lfoGainAmt,
    lfoHzAmt,
    lfoFMAmt,
    filterType,
    filterCutoff,
    filterQ,
    filterModAmt,
    wtPos,
    wtPosRate,
    wtPosLFOAmt,
  } = audioParams;
  const tableLen = r.length;
  let phase = 0;
  let lfoPhase = 0;
  let currentWtPos = wtPos;
  const generateNoise = createNoiseGenerator();

  // Filter state
  let lx1 = 0,
    lx2 = 0,
    ly1 = 0,
    ly2 = 0;
  let rx1 = 0,
    rx2 = 0,
    ry1 = 0,
    ry2 = 0;

  for (let i = 0; i < numSamples; i++) {
    // LFO Calculation
    lfoPhase += lfoRate / sampleRate;
    lfoPhase %= 1.0;
    const lfoIndex = Math.floor(lfoPhase * tableLen);
    const lfoValue = l && l.length > lfoIndex ? l[lfoIndex] : 0;

    const effectiveGain = gain * (1.0 + lfoValue * lfoGainAmt);
    const effectiveHz = hz + lfoValue * lfoHzAmt;
    const effectiveFmDepth = fmDepth + lfoValue * lfoFMAmt * fmDepth;

    // Main Oscillator
    phase += effectiveHz / sampleRate;
    phase %= 1.0;

    const index = Math.floor(phase * tableLen);
    let left = 0,
      right = 0;

    // Wavetable Position
    currentWtPos += wtPosRate / sampleRate;
    currentWtPos = ((currentWtPos % 1.0) + 1.0) % 1.0;
    const wtPosMod = currentWtPos + wtPosLFOAmt * lfoValue;
    const finalWtPos = Math.max(0, Math.min(1, wtPosMod));

    if (mode === 'fm') {
      const modPhase = phase * fmHarmonicity;
      const modPhase01 = ((modPhase % 1.0) + 1.0) % 1.0;
      const modValue = sampleBilinear(r, modPhase01, finalWtPos, w, h);

      const baseModAmount =
        (sampleBilinear(b, phase, finalWtPos, w, h) + 1) * 0.5;
      const totalModIndex = baseModAmount * effectiveFmDepth;

      const carrierPhaseOffset = modValue * totalModIndex;
      const carrierPhase = phase + carrierPhaseOffset;
      const positiveCarrierPhase = ((carrierPhase % 1.0) + 1.0) % 1.0;

      const sample = sampleBilinear(g, positiveCarrierPhase, finalWtPos, w, h);

      const panX = x && x.length > index ? x[index] : 0.5;
      const pan = (panX - 0.5) * 2 * stereoSpread;
      const clampedPan = Math.max(-1, Math.min(1, pan));
      const panAngle = (clampedPan + 1) * 0.78539816339;

      left = sample * Math.cos(panAngle);
      right = sample * Math.sin(panAngle);
    } else {
      const rVal = sampleBilinear(r, phase, finalWtPos, w, h);
      const gVal = sampleBilinear(g, phase, finalWtPos, w, h);
      const bVal = sampleBilinear(b, phase, finalWtPos, w, h);

      const panX = x && x.length > index ? x[index] : 0.5;
      const pan = (panX - 0.5) * 2 * stereoSpread;
      const clampedPan = Math.max(-1, Math.min(1, pan));

      const panAngle = (clampedPan + 1) * 0.78539816339; // (pan + 1) * PI / 4
      const r_pan_left = Math.cos(panAngle);
      const r_pan_right = Math.sin(panAngle);
      const b_pan_left = Math.sin(panAngle); // Inverted
      const b_pan_right = Math.cos(panAngle); // Inverted

      const center = gVal * centerMix;

      left = rVal * r_pan_left + bVal * b_pan_left + center;
      right = rVal * r_pan_right + bVal * b_pan_right + center;
    }

    // Spectral Filter
    let filteredLeft = left;
    let filteredRight = right;

    if (filterType !== 'off' && l && l.length > index) {
      const filterModValue = l[index];
      const cutoffMod = Math.pow(2, filterModValue * filterModAmt);
      const effectiveCutoff = Math.max(
        20,
        Math.min(sampleRate / 2 - 1, filterCutoff * cutoffMod)
      );

      const w0 = (2 * Math.PI * effectiveCutoff) / sampleRate;
      const alpha = Math.sin(w0) / (2 * filterQ);
      const cos_w0 = Math.cos(w0);

      let b0, b1, b2, a0, a1, a2;
      a0 = 1 + alpha;
      a1 = -2 * cos_w0;
      a2 = 1 - alpha;

      switch (filterType) {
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
        default:
          b0 = a0;
          b1 = b2 = a1 = a2 = 0;
      }

      const norm_b0 = b0 / a0,
        norm_b1 = b1 / a0,
        norm_b2 = b2 / a0;
      const norm_a1 = a1 / a0,
        norm_a2 = a2 / a0;

      filteredLeft =
        norm_b0 * left +
        norm_b1 * lx1 +
        norm_b2 * lx2 -
        norm_a1 * ly1 -
        norm_a2 * ly2;
      lx2 = lx1;
      lx1 = left;
      ly2 = ly1;
      ly1 = filteredLeft;

      filteredRight =
        norm_b0 * right +
        norm_b1 * rx1 +
        norm_b2 * rx2 -
        norm_a1 * ry1 -
        norm_a2 * ry2;
      rx2 = rx1;
      rx1 = right;
      ry2 = ry1;
      ry1 = filteredRight;
    }

    const edgeVal = e ? e[index] : 0;
    const gainMod = 1.0 + edgeVal * edgeMod;

    let finalLeft = filteredLeft * effectiveGain * gainMod;
    let finalRight = filteredRight * effectiveGain * gainMod;

    if (mode === 'am_noise') {
      const noise = generateNoise();
      finalLeft *= noise;
      finalRight *= noise;
    }

    finalLeft = Math.max(-1, Math.min(1, finalLeft));
    finalRight = Math.max(-1, Math.min(1, finalRight));

    const offset = 44 + i * blockAlign;
    view.setInt16(offset, finalLeft * 32767, true);
    view.setInt16(offset + 2, finalRight * 32767, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}
