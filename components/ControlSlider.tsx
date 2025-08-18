
import React from 'react';

interface ControlSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  isLogarithmic?: boolean;
  onChange: (value: number) => void;
  onReset?: () => void;
  className?: string;
}

export function ControlSlider({
  label,
  value,
  min,
  max,
  isLogarithmic = false,
  onChange,
  onReset,
  className = ''
}: ControlSliderProps) {

  const valueToPercentage = (val: number) => {
    if (isLogarithmic) {
      if (val <= 0) return 0;
      const logMin = Math.log(min);
      const logMax = Math.log(max);
      const logVal = Math.log(val);
      return ((logVal - logMin) / (logMax - logMin)) * 100;
    } else {
      return ((val - min) / (max - min)) * 100;
    }
  };

  const percentageToValue = (percentage: number) => {
    if (isLogarithmic) {
      const logMin = Math.log(min);
      const logMax = Math.log(max);
      const logVal = logMin + (percentage / 100) * (logMax - logMin);
      return Math.exp(logVal);
    } else {
      return min + (percentage / 100) * (max - min);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const percentage = parseFloat(e.target.value);
    onChange(percentageToValue(percentage));
  };
  
  return (
    <div className={`mb-4 ${className}`}>
      <div className="flex justify-between items-center mb-1">
        <label className="text-sm font-medium text-gray-300">{label}</label>
        <div className="flex items-center space-x-2">
          <span className="text-sm text-gray-400 font-mono">
            {value.toFixed(2)}
          </span>
          {onReset && (
            <button
              onClick={onReset}
              className="text-xs bg-gray-700 hover:bg-gray-600 text-gray-200 px-2 py-1 rounded"
            >
              Reset
            </button>
          )}
        </div>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        step="0.1"
        value={valueToPercentage(value)}
        onChange={handleChange}
        className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
      />
      <div className="flex justify-between text-xs text-gray-500 mt-1">
        <span>{min.toFixed(2)}</span>
        <span>{max.toFixed(2)}</span>
      </div>
    </div>
  );
}
