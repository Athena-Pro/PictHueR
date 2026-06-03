import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from 'react';
import { Card } from './components/Card';
import { ControlSlider } from './components/ControlSlider';
import { PresetSelector } from './components/PresetSelector';
import { StatusIndicator } from './components/StatusIndicator';
import { VisualizationCanvas } from './components/VisualizationCanvas';
import { GenerativePanel } from './components/GenerativePanel';
import { useAudioEngine } from './hooks/useAudioEngine';
import { processImageToAudio } from './services/imageProcessingService';
import {
  analyzeImage,
  generateAudioTablesFromGrid,
} from './services/clientImageAnalyzer';
import { exportToWav } from './services/audioExportService';
import {
  AppState,
  Tables,
  Preset,
  AudioParams,
  ImageParams,
  ScanPattern,
  SynthesisMode,
  FilterType,
} from './types';
import { PRESETS, DEMO_IMAGE_URL } from './constants';

function buildScanToCoord(
  w: number,
  h: number,
  pattern: ScanPattern
): Array<{ x: number; y: number }> {
  const coords: Array<{ x: number; y: number }> = [];
  switch (pattern) {
    case 'raster':
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) coords.push({ x, y });
      break;
    case 'columns':
      for (let x = 0; x < w; x++)
        for (let y = 0; y < h; y++) coords.push({ x, y });
      break;
    case 'diagonal':
      for (let s = 0; s < w + h - 1; s++) {
        const yStart = Math.max(0, s - (w - 1)),
          yEnd = Math.min(h - 1, s);
        for (let y = yStart; y <= yEnd; y++) {
          const x = s - y;
          if (x >= 0 && x < w) coords.push({ x, y });
        }
      }
      break;
    case 'spiral':
      let top = 0,
        left = 0,
        bottom = h - 1,
        right = w - 1;
      while (left <= right && top <= bottom) {
        for (let x = left; x <= right; x++) coords.push({ x, y: top });
        top++;
        for (let y = top; y <= bottom; y++) coords.push({ x: right, y });
        right--;
        if (top <= bottom) {
          for (let x = right; x >= left; x--) coords.push({ x, y: bottom });
          bottom--;
        }
        if (left <= right) {
          for (let y = bottom; y >= top; y--) coords.push({ x: left, y });
          left++;
        }
      }
      break;
  }
  return coords;
}

export default function App() {
  const [state, setState] = useState<AppState>(() => {
    const firstPreset = PRESETS[0];
    return {
      status: 'idle',
      imgURL: null,
      tables: null,
      sr: null,
      audioParams: {
        hz: firstPreset.hz,
        gain: firstPreset.gain,
        centerMix: firstPreset.centerMix,
        edgeMod: firstPreset.edgeMod,
        stereoSpread: firstPreset.stereoSpread,
        fmHarmonicity: firstPreset.fmHarmonicity,
        fmDepth: firstPreset.fmDepth,
        lfoRate: firstPreset.lfoRate,
        lfoGainAmt: firstPreset.lfoGainAmt,
        lfoHzAmt: firstPreset.lfoHzAmt,
        lfoFMAmt: firstPreset.lfoFMAmt,
        filterType: firstPreset.filterType,
        filterCutoff: firstPreset.filterCutoff,
        filterQ: firstPreset.filterQ,
        filterModAmt: firstPreset.filterModAmt,
        wtPos: firstPreset.wtPos,
        wtPosRate: firstPreset.wtPosRate,
        wtPosLFOAmt: firstPreset.wtPosLFOAmt,
      },
      imageParams: {
        maxDim: firstPreset.maxDim,
        dcBlock: firstPreset.dcBlock,
        mode: firstPreset.mode,
        scanPattern: 'raster',
      },
      currentPreset: firstPreset.name,
    };
  });

  const [isProcessing, setIsProcessing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportDuration, setExportDuration] = useState(10);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Playhead visualization state
  const [visIndex, setVisIndex] = useState(-1);
  const [trail, setTrail] = useState<number[]>([]);
  const [scanCoords, setScanCoords] = useState<Array<{
    x: number;
    y: number;
  }> | null>(null);

  const handleWorkletMessage = useCallback((ev: MessageEvent) => {
    if (ev.data?.type === 'vis' && typeof ev.data.index === 'number') {
      setVisIndex(ev.data.index);
    }
  }, []);

  const {
    status: audioStatus,
    sampleRate,
    initAudio,
    start,
    pause,
    resume,
    stop,
    sendTables,
    updateAudioParams,
    updateMode,
  } = useAudioEngine(handleWorkletMessage);

  useEffect(() => {
    setState((prev) => ({ ...prev, status: audioStatus }));
    if (audioStatus !== 'running') {
      setVisIndex(-1);
      setTrail([]);
    }
  }, [audioStatus]);

  useEffect(() => {
    if (sampleRate) {
      setState((prev) => ({ ...prev, sr: sampleRate }));
    }
  }, [sampleRate]);

  useEffect(() => {
    if (!state.tables) {
      setScanCoords(null);
      return;
    }
    setScanCoords(
      buildScanToCoord(
        state.tables.w,
        state.tables.h,
        state.imageParams.scanPattern
      )
    );
  }, [state.tables, state.imageParams.scanPattern]);

  useEffect(() => {
    if (visIndex < 0) return;
    setTrail((t) => {
      const next = t.length > 256 ? t.slice(-256) : t.slice();
      next.push(visIndex);
      return next;
    });
  }, [visIndex]);

  const visCoord = useMemo(() => {
    if (!scanCoords || visIndex < 0 || visIndex >= scanCoords.length)
      return null;
    return scanCoords[visIndex];
  }, [scanCoords, visIndex]);

  const trailCoords = useMemo(() => {
    if (!scanCoords) return [];
    return trail.map((i) => scanCoords[i]).filter(Boolean) as Array<{
      x: number;
      y: number;
    }>;
  }, [trail, scanCoords]);

  const handleImageUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
        const url = URL.createObjectURL(file);
        setState((prev) => ({ ...prev, imgURL: url, tables: null }));
      }
    },
    []
  );

  const loadDemoImage = useCallback(() => {
    setState((prev) => ({ ...prev, imgURL: DEMO_IMAGE_URL, tables: null }));
  }, []);

  const processImage = useCallback(
    async (useGenerative = false, gridSize = 16) => {
      if (!state.imgURL) return;
      setIsProcessing(true);
      try {
        let newTables: Tables | null = null;
        if (useGenerative) {
          const grid = await analyzeImage(state.imgURL, gridSize);
          newTables = generateAudioTablesFromGrid(grid);
        } else {
          const img = new Image();
          img.crossOrigin = 'Anonymous';
          await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = state.imgURL as string;
          });
          newTables = await processImageToAudio(
            img,
            state.imageParams.maxDim,
            state.imageParams.scanPattern,
            state.imageParams.dcBlock
          );
        }
        if (newTables) {
          setState((prev) => ({ ...prev, tables: newTables }));
          sendTables(newTables);
        }
      } catch (error) {
        console.error('Error processing image:', error);
        alert(
          `Error processing image: ${error instanceof Error ? error.message : String(error)}`
        );
      } finally {
        setIsProcessing(false);
      }
    },
    [state.imgURL, state.imageParams, sendTables]
  );

  const handlePresetSelect = useCallback(
    (preset: Preset) => {
      const newAudioParams: AudioParams = {
        hz: preset.hz,
        gain: preset.gain,
        centerMix: preset.centerMix,
        edgeMod: preset.edgeMod,
        stereoSpread: preset.stereoSpread,
        fmHarmonicity: preset.fmHarmonicity,
        fmDepth: preset.fmDepth,
        lfoRate: preset.lfoRate,
        lfoGainAmt: preset.lfoGainAmt,
        lfoHzAmt: preset.lfoHzAmt,
        lfoFMAmt: preset.lfoFMAmt,
        filterType: preset.filterType,
        filterCutoff: preset.filterCutoff,
        filterQ: preset.filterQ,
        filterModAmt: preset.filterModAmt,
        wtPos: preset.wtPos,
        wtPosRate: preset.wtPosRate,
        wtPosLFOAmt: preset.wtPosLFOAmt,
      };
      const newImageParams = {
        ...state.imageParams,
        maxDim: preset.maxDim,
        dcBlock: preset.dcBlock,
        mode: preset.mode,
      };

      setState((prev) => ({
        ...prev,
        audioParams: newAudioParams,
        imageParams: newImageParams,
        currentPreset: preset.name,
      }));
      updateAudioParams(newAudioParams);
      updateMode(preset.mode);
    },
    [state.imageParams, updateAudioParams, updateMode]
  );

  const handleAudioParamChange = useCallback(
    (params: Partial<AudioParams>) => {
      const newAudioParams = { ...state.audioParams, ...params };
      setState((prev) => ({ ...prev, audioParams: newAudioParams }));
      updateAudioParams(newAudioParams);
    },
    [state.audioParams, updateAudioParams]
  );

  const handleImageParamChange = useCallback((params: Partial<ImageParams>) => {
    setState((prev) => ({
      ...prev,
      imageParams: { ...prev.imageParams, ...params },
      tables: null,
    }));
  }, []);

  const handleModeChange = useCallback(
    (mode: SynthesisMode) => {
      handleImageParamChange({ mode });
      updateMode(mode);
    },
    [handleImageParamChange, updateMode]
  );

  const handleFirstInteraction = useCallback(async () => {
    if (state.status === 'idle') {
      await initAudio();
    }
  }, [state.status, initAudio]);

  const handleExport = useCallback(async () => {
    if (!state.tables || !state.sr) {
      alert('Please process an image first to generate audio data.');
      return;
    }
    setIsExporting(true);
    try {
      const wavBlob = await exportToWav(
        state.tables,
        exportDuration,
        state.sr,
        state.audioParams,
        state.imageParams.mode
      );

      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = 'picthuer-export.wav';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();
    } catch (error) {
      console.error('Error exporting WAV:', error);
      alert(
        `Failed to export WAV: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      setIsExporting(false);
    }
  }, [
    state.tables,
    state.sr,
    state.audioParams,
    state.imageParams.mode,
    exportDuration,
  ]);

  const playheadDraw = useCallback(
    (ctx: CanvasRenderingContext2D, W: number, H: number) => {
      if (!visCoord || !state.tables) return;
      const { w: imgW, h: imgH } = state.tables;

      const sx = W / imgW,
        sy = H / imgH;

      if (trailCoords.length) {
        ctx.save();
        ctx.lineWidth = Math.max(1, Math.min(sx, sy) * 0.5);
        ctx.strokeStyle = 'rgba(0, 200, 255, 0.5)';
        ctx.beginPath();
        for (let i = 0; i < trailCoords.length; i++) {
          const { x, y } = trailCoords[i];
          const cx = (x + 0.5) * sx;
          const cy = (y + 0.5) * sy;
          if (i === 0) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        }
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 0, 0.8)';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 1;

      const x = visCoord.x * sx;
      const y = visCoord.y * sy;

      ctx.fillRect(x, y, sx, sy);
      ctx.strokeRect(x, y, sx, sy);
      ctx.restore();
    },
    [visCoord, state.tables, trailCoords]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleFirstInteraction().then(() => {
          if (state.status === 'running') pause();
          else if (state.status === 'paused') resume();
          else if (state.tables) start();
        });
      } else if (e.code === 'KeyS') {
        e.preventDefault();
        stop();
      } else if (e.shiftKey && e.code === 'KeyR') {
        e.preventDefault();
        loadDemoImage();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    state.status,
    state.tables,
    pause,
    resume,
    start,
    stop,
    loadDemoImage,
    handleFirstInteraction,
  ]);

  useEffect(() => {
    if (state.imgURL && state.status !== 'idle' && state.tables === null) {
      processImage();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state.imgURL,
    state.imageParams.maxDim,
    state.imageParams.scanPattern,
    state.imageParams.dcBlock,
  ]);

  return (
    <div className="min-h-screen bg-gray-900 text-white p-4 md:p-8 font-sans">
      <div className="max-w-7xl mx-auto">
        <header className="mb-8 text-center">
          <h1 className="text-3xl md:text-4xl font-bold mb-2 bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">
            PictHueR (Image → Audio)
          </h1>
          <p className="text-gray-400 max-w-2xl mx-auto">
            Transform images into stereo audio by mapping RGB pixel data to
            wavetable oscillators.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 space-y-6">
            <Card title="Controls">
              <div className="grid grid-cols-3 gap-2 mb-4">
                <input
                  type="file"
                  accept="image/*"
                  ref={fileInputRef}
                  onChange={handleImageUpload}
                  hidden
                />
                <button
                  onClick={() => {
                    handleFirstInteraction();
                    fileInputRef.current?.click();
                  }}
                  className="py-2 px-3 bg-blue-600 hover:bg-blue-700 rounded-md text-sm"
                >
                  Load Image
                </button>
                <button
                  onClick={loadDemoImage}
                  className="py-2 px-3 bg-purple-600 hover:bg-purple-700 rounded-md text-sm"
                >
                  Demo
                </button>
                <button
                  onClick={() => {
                    handleFirstInteraction().then(start);
                  }}
                  disabled={state.status === 'running' || !state.tables}
                  className="py-2 px-3 rounded-md text-sm disabled:bg-gray-700 disabled:cursor-not-allowed bg-green-600 hover:bg-green-700"
                >
                  Start
                </button>
                <button
                  onClick={pause}
                  disabled={state.status !== 'running'}
                  className="py-2 px-3 rounded-md text-sm disabled:bg-gray-700 disabled:cursor-not-allowed bg-yellow-600 hover:bg-yellow-700"
                >
                  Pause
                </button>
                <button
                  onClick={resume}
                  disabled={state.status !== 'paused'}
                  className="py-2 px-3 rounded-md text-sm disabled:bg-gray-700 disabled:cursor-not-allowed bg-green-600 hover:bg-green-700"
                >
                  Resume
                </button>
                <button
                  onClick={stop}
                  disabled={state.status === 'idle' || state.status === 'ready'}
                  className="py-2 px-3 rounded-md text-sm disabled:bg-gray-700 disabled:cursor-not-allowed bg-red-600 hover:bg-red-700"
                >
                  Stop
                </button>
              </div>
              <div className="flex justify-between items-center">
                <StatusIndicator status={state.status} />
                <div className="text-xs text-gray-400">
                  {state.sr && `SR: ${state.sr}Hz`}
                </div>
              </div>
              <div className="mt-4 text-xs text-gray-400">
                <p>
                  <b>Shortcuts:</b> Space: Play/Pause | S: Stop | Shift+R: Demo
                </p>
              </div>
              <div className="border-t border-gray-700 mt-4 pt-4">
                <h4 className="text-md font-semibold text-white mb-2">
                  Export Audio
                </h4>
                <div className="mb-3">
                  <label
                    htmlFor="duration"
                    className="block text-sm font-medium text-gray-300 mb-1"
                  >
                    Duration (seconds)
                  </label>
                  <input
                    type="number"
                    id="duration"
                    value={exportDuration}
                    onChange={(e) =>
                      setExportDuration(Math.max(1, Number(e.target.value)))
                    }
                    min="1"
                    className="w-full bg-gray-700 border border-gray-600 text-white text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block p-2.5"
                  />
                </div>
                <button
                  onClick={handleExport}
                  disabled={!state.tables || isExporting}
                  className="w-full py-2 px-3 rounded-md text-sm font-medium disabled:bg-gray-700 disabled:cursor-not-allowed bg-indigo-600 hover:bg-indigo-700"
                >
                  {isExporting ? 'Exporting...' : 'Export WAV'}
                </button>
              </div>
            </Card>
            <Card title="Image Processing">
              <ControlSlider
                label="Max Dimension"
                value={state.imageParams.maxDim}
                min={32}
                max={1024}
                onChange={(v) =>
                  handleImageParamChange({ maxDim: Math.round(v) })
                }
              />
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-300 mb-1">
                  Scan Pattern
                </label>
                <select
                  value={state.imageParams.scanPattern}
                  onChange={(e) =>
                    handleImageParamChange({
                      scanPattern: e.target.value as any,
                    })
                  }
                  className="w-full bg-gray-700 border border-gray-600 text-white text-sm rounded-lg p-2.5"
                >
                  <option value="raster">Raster</option>
                  <option value="columns">Columns</option>
                  <option value="spiral">Spiral</option>
                  <option value="diagonal">Diagonal</option>
                </select>
              </div>
              <div className="mb-4">
                <label className="flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={state.imageParams.dcBlock}
                    onChange={(e) =>
                      handleImageParamChange({ dcBlock: e.target.checked })
                    }
                  />
                  <div className="relative w-11 h-6 bg-gray-600 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                  <span className="ms-3 text-sm font-medium text-gray-300">
                    DC Block & Normalize
                  </span>
                </label>
              </div>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-300 mb-1">
                  Synthesis Mode
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={() => handleModeChange('direct')}
                    className={`py-2 px-3 rounded-md text-sm ${state.imageParams.mode === 'direct' ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                  >
                    Direct
                  </button>
                  <button
                    onClick={() => handleModeChange('am_noise')}
                    className={`py-2 px-3 rounded-md text-sm ${state.imageParams.mode === 'am_noise' ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                  >
                    AM Noise
                  </button>
                  <button
                    onClick={() => handleModeChange('fm')}
                    className={`py-2 px-3 rounded-md text-sm ${state.imageParams.mode === 'fm' ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                  >
                    FM
                  </button>
                </div>
              </div>
            </Card>
            <GenerativePanel
              onProcess={(gridSize) => processImage(true, gridSize)}
              isProcessing={isProcessing}
              hasImage={!!state.imgURL}
            />
          </div>

          <div className="lg:col-span-1 space-y-6">
            <Card title="Image Preview">
              <div className="relative aspect-[3/2] bg-gray-800 rounded overflow-hidden">
                {state.imgURL ? (
                  <img
                    src={state.imgURL}
                    className="w-full h-full object-contain"
                    alt="Selected for audio conversion"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-500">
                    No Image Loaded
                  </div>
                )}
                {state.status === 'running' && state.tables && (
                  <div className="absolute inset-0 pointer-events-none">
                    <VisualizationCanvas
                      draw={playheadDraw}
                      className="!p-0 !bg-transparent"
                    />
                  </div>
                )}
              </div>
            </Card>
            <Card title="Audio Parameters">
              <PresetSelector
                presets={PRESETS}
                currentPreset={state.currentPreset}
                onSelect={handlePresetSelect}
                className="mb-4"
              />
              <ControlSlider
                label="Frequency (Hz)"
                value={state.audioParams.hz}
                min={0.1}
                max={40}
                isLogarithmic={true}
                onChange={(v) => handleAudioParamChange({ hz: v })}
              />
              <ControlSlider
                label="Gain"
                value={state.audioParams.gain}
                min={0}
                max={2}
                onChange={(v) => handleAudioParamChange({ gain: v })}
              />
              {state.imageParams.mode !== 'fm' && (
                <ControlSlider
                  label="Center Mix"
                  value={state.audioParams.centerMix}
                  min={0}
                  max={1}
                  onChange={(v) => handleAudioParamChange({ centerMix: v })}
                />
              )}
              <ControlSlider
                label="Edge Modulation"
                value={state.audioParams.edgeMod}
                min={0}
                max={5}
                onChange={(v) => handleAudioParamChange({ edgeMod: v })}
              />
              <ControlSlider
                label="Stereo Spread"
                value={state.audioParams.stereoSpread}
                min={0}
                max={2}
                onChange={(v) => handleAudioParamChange({ stereoSpread: v })}
              />
              {state.imageParams.mode === 'fm' && (
                <>
                  <ControlSlider
                    label="FM Harmonicity"
                    value={state.audioParams.fmHarmonicity}
                    min={0.01}
                    max={8}
                    isLogarithmic
                    onChange={(v) =>
                      handleAudioParamChange({ fmHarmonicity: v })
                    }
                  />
                  <ControlSlider
                    label="FM Depth"
                    value={state.audioParams.fmDepth}
                    min={0}
                    max={32}
                    onChange={(v) => handleAudioParamChange({ fmDepth: v })}
                  />
                </>
              )}
            </Card>
            <Card title="Wavetable Motion">
              <ControlSlider
                label="WT Position"
                value={state.audioParams.wtPos}
                min={0}
                max={1}
                onChange={(v) => handleAudioParamChange({ wtPos: v })}
              />
              <ControlSlider
                label="WT Scan Rate (Hz)"
                value={state.audioParams.wtPosRate}
                min={-2}
                max={2}
                onChange={(v) => handleAudioParamChange({ wtPosRate: v })}
              />
              <ControlSlider
                label="LFO → WT Pos"
                value={state.audioParams.wtPosLFOAmt}
                min={-1}
                max={1}
                onChange={(v) => handleAudioParamChange({ wtPosLFOAmt: v })}
              />
            </Card>
          </div>

          <div className="lg:col-span-1 space-y-6">
            <Card title="LFO Modulation (from Brightness)">
              <ControlSlider
                label="LFO Rate (Hz)"
                value={state.audioParams.lfoRate}
                min={0.01}
                max={20}
                isLogarithmic
                onChange={(v) => handleAudioParamChange({ lfoRate: v })}
              />
              <ControlSlider
                label="Modulate Gain"
                value={state.audioParams.lfoGainAmt}
                min={0}
                max={1}
                onChange={(v) => handleAudioParamChange({ lfoGainAmt: v })}
              />
              <ControlSlider
                label="Modulate Freq"
                value={state.audioParams.lfoHzAmt}
                min={-40}
                max={40}
                onChange={(v) => handleAudioParamChange({ lfoHzAmt: v })}
              />
              {state.imageParams.mode === 'fm' && (
                <ControlSlider
                  label="Modulate FM Depth"
                  value={state.audioParams.lfoFMAmt}
                  min={-1}
                  max={1}
                  onChange={(v) => handleAudioParamChange({ lfoFMAmt: v })}
                />
              )}
            </Card>
            <Card title="Spectral Filter">
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-300 mb-1">
                  Filter Type
                </label>
                <select
                  value={state.audioParams.filterType}
                  onChange={(e) =>
                    handleAudioParamChange({
                      filterType: e.target.value as FilterType,
                    })
                  }
                  className="w-full bg-gray-700 border border-gray-600 text-white text-sm rounded-lg p-2.5"
                >
                  <option value="off">Off</option>
                  <option value="lowpass">Low-pass</option>
                  <option value="highpass">High-pass</option>
                  <option value="bandpass">Band-pass</option>
                </select>
              </div>
              {state.audioParams.filterType !== 'off' && (
                <>
                  <ControlSlider
                    label="Cutoff Freq (Hz)"
                    value={state.audioParams.filterCutoff}
                    min={20}
                    max={20000}
                    isLogarithmic
                    onChange={(v) =>
                      handleAudioParamChange({ filterCutoff: v })
                    }
                  />
                  <ControlSlider
                    label="Resonance (Q)"
                    value={state.audioParams.filterQ}
                    min={0.1}
                    max={20}
                    onChange={(v) => handleAudioParamChange({ filterQ: v })}
                  />
                  <ControlSlider
                    label="Brightness → Cutoff"
                    value={state.audioParams.filterModAmt}
                    min={-12}
                    max={12}
                    onChange={(v) =>
                      handleAudioParamChange({ filterModAmt: v })
                    }
                  />
                </>
              )}
            </Card>
            <Card title="Audio Visualization">
              <VisualizationCanvas
                isRunning={state.status === 'running'}
                className="h-32"
              />
            </Card>
            <Card title="How It Works">
              <div className="text-sm text-gray-300 space-y-2">
                <p>
                  <b>Wavetable Motion:</b> Scans image rows as wavetable frames
                  (Y-axis). Best with Raster scan pattern.
                </p>
                <p>
                  <b>Direct:</b> R/B channels pan based on image X-position.
                </p>
                <p>
                  <b>AM Noise:</b> Direct mode multiplied by white noise.
                </p>
                <p>
                  <b>FM Synthesis:</b> G=Carrier, R=Modulator, B=FM Index.
                </p>
                <p>
                  <b>LFO:</b> Image brightness modulates gain, freq, and FM
                  depth.
                </p>
                <p>
                  <b>Filter:</b> Image brightness modulates a spectral filter's
                  cutoff.
                </p>
                <p>
                  <b>Edge Mod:</b> Gain is boosted by image contours.
                </p>
                <p>
                  <b>Generative:</b> Simplifies the image into a color grid.
                </p>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
