
import React, { useEffect, useRef } from 'react';

interface VisualizationCanvasProps {
  isRunning?: boolean;
  draw?: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  className?: string;
}

export function VisualizationCanvas({ isRunning, draw: drawProp, className = '' }: VisualizationCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>(0);
  
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);
    
    const width = rect.width;
    const height = rect.height;
    let time = 0;
    
    const genericDrawLoop = () => {
        if (!canvasRef.current) return;
        ctx.clearRect(0, 0, width, height);
        if (drawProp) {
          drawProp(ctx, width, height);
        }
        animationRef.current = requestAnimationFrame(genericDrawLoop);
    };

    const sineWaveLoop = () => {
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(0, 0, width, height);
      
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      
      for (let x = 0; x < width; x++) {
        const y = height / 2 + Math.sin(x * 0.05 + time) * (height / 4) * Math.sin(time * 0.5);
        ctx.lineTo(x, y);
      }
      
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 2;
      ctx.stroke();
      
      time += 0.05;
      animationRef.current = requestAnimationFrame(sineWaveLoop);
    };

    cancelAnimationFrame(animationRef.current);

    if (drawProp) {
        animationRef.current = requestAnimationFrame(genericDrawLoop);
    } else if (isRunning) {
        animationRef.current = requestAnimationFrame(sineWaveLoop);
    } else {
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(0, 0, width, height);
    }
    
    return () => {
      cancelAnimationFrame(animationRef.current);
    };
  }, [isRunning, drawProp]);
  
  return (
    <div className={`bg-gray-900 rounded-lg p-2 ${className}`}>
      <canvas 
        ref={canvasRef} 
        className="w-full h-full bg-transparent rounded"
      />
    </div>
  );
}