import React, { useEffect, useRef } from 'react';

interface PreviewProps {
  imgURL: string | null;
  className?: string;
}

export function Preview({ imgURL, className = '' }: PreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!imgURL) return;
    
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => {
      const canvasWidth = canvas.width;
      const canvasHeight = canvas.height;
      const imgAspectRatio = img.width / img.height;
      const canvasAspectRatio = canvasWidth / canvasHeight;

      let renderWidth, renderHeight, x, y;

      if (imgAspectRatio > canvasAspectRatio) {
        renderWidth = canvasWidth;
        renderHeight = canvasWidth / imgAspectRatio;
        x = 0;
        y = (canvasHeight - renderHeight) / 2;
      } else {
        renderHeight = canvasHeight;
        renderWidth = canvasHeight * imgAspectRatio;
        y = 0;
        x = (canvasWidth - renderWidth) / 2;
      }
      
      ctx.drawImage(img, x, y, renderWidth, renderHeight);
    };
    
    img.src = imgURL;

  }, [imgURL]);
  
  return (
    <div className={`bg-gray-900 rounded-lg p-2 flex justify-center items-center relative aspect-[3/2] ${className}`}>
      <canvas 
        ref={canvasRef} 
        width={300} 
        height={200}
        className="bg-gray-800 rounded w-full h-full"
      />
      {!imgURL && (
        <div className="absolute text-gray-500 text-sm pointer-events-none">
          No image loaded
        </div>
      )}
    </div>
  );
}