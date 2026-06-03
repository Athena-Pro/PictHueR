import { Tables, GridCell } from '../types';

function rgbToHsl(
  r: number,
  g: number,
  b: number
): { h: number; s: number; l: number } {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0,
    s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

export async function analyzeImage(
  imageUrl: string,
  gridSize: number
): Promise<{
  width: number;
  height: number;
  cells: Array<GridCell & { h: number; s: number; l: number }>;
}> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = gridSize;
      canvas.height = gridSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context not available'));
        return;
      }

      ctx.drawImage(img, 0, 0, gridSize, gridSize);
      const imgData = ctx.getImageData(0, 0, gridSize, gridSize);
      const data = imgData.data;

      const cells = [];
      for (let y = 0; y < gridSize; y++) {
        for (let x = 0; x < gridSize; x++) {
          const i = (y * gridSize + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const { h, s, l } = rgbToHsl(r, g, b);
          cells.push({ x, y, r, g, b, h, s, l });
        }
      }

      resolve({ width: gridSize, height: gridSize, cells });
    };
    img.onerror = reject;
    img.src = imageUrl;
  });
}

export function generateAudioTablesFromGrid(grid: {
  width: number;
  height: number;
  cells: Array<GridCell & { h: number; s: number; l: number }>;
}): Tables {
  const size = grid.width * grid.height;
  const rTable = new Float32Array(size);
  const gTable = new Float32Array(size);
  const bTable = new Float32Array(size);
  const xTable = new Float32Array(size);
  const lTable = new Float32Array(size);

  const sortedCells = [...grid.cells].sort((a, b) => {
    return a.y * grid.width + a.x - (b.y * grid.width + b.x);
  });

  for (let i = 0; i < sortedCells.length; i++) {
    const cell = sortedCells[i];

    rTable[i] = cell.l / 50 - 1;
    gTable[i] = Math.sin((cell.h / 360) * Math.PI * 2);
    bTable[i] = cell.s / 50 - 1;

    lTable[i] = cell.l / 50 - 1;
    xTable[i] = cell.x / (grid.width > 1 ? grid.width - 1 : 1);
  }

  const rMean = rTable.reduce((sum, val) => sum + val, 0) / size;
  const gMean = gTable.reduce((sum, val) => sum + val, 0) / size;
  const bMean = bTable.reduce((sum, val) => sum + val, 0) / size;

  for (let i = 0; i < size; i++) {
    rTable[i] -= rMean;
    gTable[i] -= gMean;
    bTable[i] -= bMean;
  }

  const rMax = rTable.reduce((max, val) => Math.max(max, Math.abs(val)), 0);
  const gMax = gTable.reduce((max, val) => Math.max(max, Math.abs(val)), 0);
  const bMax = bTable.reduce((max, val) => Math.max(max, Math.abs(val)), 0);
  const maxAbs = Math.max(rMax, gMax, bMax);

  if (maxAbs > 0) {
    for (let i = 0; i < size; i++) {
      rTable[i] /= maxAbs;
      gTable[i] /= maxAbs;
      bTable[i] /= maxAbs;
    }
  }

  return {
    r: rTable,
    g: gTable,
    b: bTable,
    x: xTable,
    l: lTable,
    w: grid.width,
    h: grid.height,
  };
}
