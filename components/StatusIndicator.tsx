import React from 'react';
import { Status } from '../types';

interface StatusIndicatorProps {
  status: Status;
  className?: string;
}

const statusConfig = {
  idle: { color: 'bg-gray-500', text: 'Idle' },
  ready: { color: 'bg-green-500', text: 'Ready' },
  running: { color: 'bg-yellow-500 animate-pulse', text: 'Running' },
  paused: { color: 'bg-orange-500', text: 'Paused' },
};

export function StatusIndicator({
  status,
  className = '',
}: StatusIndicatorProps) {
  const config = statusConfig[status];

  return (
    <div className={`flex items-center ${className}`}>
      <div className={`w-3 h-3 rounded-full mr-2 ${config.color}`}></div>
      <span className="text-sm text-gray-300">{config.text}</span>
    </div>
  );
}
