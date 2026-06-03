import React, { useState } from 'react';
import { Card } from './Card';

interface GenerativePanelProps {
  onProcess: (gridSize: number) => void;
  isProcessing?: boolean;
  hasImage: boolean;
  className?: string;
}

export function GenerativePanel({
  onProcess,
  isProcessing = false,
  hasImage,
  className = '',
}: GenerativePanelProps) {
  const [gridSize, setGridSize] = useState<number>(16);

  const handleProcess = () => {
    onProcess(gridSize);
  };

  const isDisabled = isProcessing || !hasImage;

  return (
    <Card title="Generative Image Processing" className={className}>
      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Grid Size
        </label>
        <select
          value={gridSize}
          onChange={(e) => setGridSize(Number(e.target.value))}
          className="w-full bg-gray-700 border border-gray-600 text-white text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block p-2.5"
        >
          <option value={8}>8x8</option>
          <option value={16}>16x16</option>
          <option value={32}>32x32</option>
        </select>
      </div>

      <button
        onClick={handleProcess}
        disabled={isDisabled}
        className={`w-full py-2 px-4 rounded-md text-white font-medium transition-colors ${
          isDisabled
            ? 'bg-blue-800 text-gray-400 cursor-not-allowed'
            : 'bg-blue-600 hover:bg-blue-700'
        }`}
      >
        {isProcessing ? 'Processing...' : 'Process Image'}
      </button>

      <div className="mt-3 text-xs text-gray-400">
        <p>
          Simplifies the image into a color grid before converting to audio.
          Requires an image to be loaded.
        </p>
      </div>
    </Card>
  );
}
