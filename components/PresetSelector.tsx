import React from 'react';
import { Preset } from '../types';

interface PresetSelectorProps {
  presets: Preset[];
  currentPreset: string;
  onSelect: (preset: Preset) => void;
  className?: string;
}

export function PresetSelector({
  presets,
  currentPreset,
  onSelect,
  className = '',
}: PresetSelectorProps) {
  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const presetName = e.target.value;
    const preset = presets.find((p) => p.name === presetName);
    if (preset) {
      onSelect(preset);
    }
  };

  return (
    <div className={className}>
      <label className="block text-sm font-medium text-gray-300 mb-1">
        Presets
      </label>
      <select
        value={currentPreset}
        onChange={handleChange}
        className="w-full bg-gray-700 border border-gray-600 text-white text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block p-2.5"
      >
        {presets.map((preset) => (
          <option key={preset.name} value={preset.name}>
            {preset.name}
          </option>
        ))}
      </select>
    </div>
  );
}
