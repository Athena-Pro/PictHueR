import { Tables, ScanPattern } from '../types';

export function resizeImage(
  img: HTMLImageElement,
  maxDim: number
): { width: number; height: number } {
  let width = img.width;
  let height = img.height;

  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.floor(width * ratio);
    height = Math.floor(height * ratio);
  }

  return { width, height };
}

export function extractImageData(
  img: HTMLImageElement,
  width: number,
  height: number
): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not get canvas context');
  }

  ctx.drawImage(img, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}

// New: Sobel Edge Detection
function getGray(
  data: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  height: number
): number {
  x = Math.max(0, Math.min(width - 1, x));
  y = Math.max(0, Math.min(height - 1, y));
  const idx = (y * width + x) * 4;
  return data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
}

export function sobelEdgeDetection(imageData: ImageData): Float32Array {
  const { width, height, data } = imageData;
  const edgeData = new Float32Array(width * height);
  let maxMagnitude = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const g_x =
        -1 * getGray(data, width, x - 1, y - 1, height) +
        1 * getGray(data, width, x + 1, y - 1, height) +
        -2 * getGray(data, width, x - 1, y, height) +
        2 * getGray(data, width, x + 1, y, height) +
        -1 * getGray(data, width, x - 1, y + 1, height) +
        1 * getGray(data, width, x + 1, y + 1, height);

      const g_y =
        -1 * getGray(data, width, x - 1, y - 1, height) +
        -2 * getGray(data, width, x, y - 1, height) +
        -1 * getGray(data, width, x + 1, y - 1, height) +
        1 * getGray(data, width, x - 1, y + 1, height) +
        2 * getGray(data, width, x, y + 1, height) +
        1 * getGray(data, width, x + 1, y + 1, height);

      const magnitude = Math.sqrt(g_x * g_x + g_y * g_y);
      edgeData[y * width + x] = magnitude;
      if (magnitude > maxMagnitude) {
        maxMagnitude = magnitude;
      }
    }
  }

  // Normalize
  if (maxMagnitude > 0) {
    for (let i = 0; i < edgeData.length; i++) {
      edgeData[i] /= maxMagnitude;
    }
  }

  return edgeData;
}

export function scanImageData(
  imageData: ImageData,
  pattern: ScanPattern
): {
  r: number[];
  g: number[];
  b: number[];
  l: number[];
  coordinates: { x: number; y: number }[];
} {
  const { width, height, data } = imageData;
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  const l: number[] = [];

  const coordinates: { x: number; y: number }[] = [];

  switch (pattern) {
    case 'raster':
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          coordinates.push({ x, y });
        }
      }
      break;

    case 'columns':
      for (let x = 0; x < width; x++) {
        for (let y = 0; y < height; y++) {
          coordinates.push({ x, y });
        }
      }
      break;

    case 'spiral':
      let top = 0,
        left = 0,
        bottom = height - 1,
        right = width - 1;
      while (left <= right && top <= bottom) {
        for (let x = left; x <= right; x++) coordinates.push({ x, y: top });
        top++;
        for (let y = top; y <= bottom; y++) coordinates.push({ x: right, y });
        right--;
        if (top <= bottom) {
          for (let x = right; x >= left; x--)
            coordinates.push({ x, y: bottom });
          bottom--;
        }
        if (left <= right) {
          for (let y = bottom; y >= top; y--) coordinates.push({ x: left, y });
          left++;
        }
      }
      break;

    case 'diagonal':
      for (let s = 0; s < width + height - 1; s++) {
        const xStart = Math.max(0, s - height + 1);
        const xEnd = Math.min(width - 1, s);
        for (let x = xStart; x <= xEnd; x++) {
          const y = s - x;
          coordinates.push({ x, y });
        }
      }
      break;
  }

  for (const { x, y } of coordinates) {
    const idx = (y * width + x) * 4;
    const rVal = data[idx];
    const gVal = data[idx + 1];
    const bVal = data[idx + 2];
    r.push(rVal);
    g.push(gVal);
    b.push(bVal);
    l.push(rVal * 0.299 + gVal * 0.587 + bVal * 0.114);
  }

  return { r, g, b, l, coordinates };
}

export function valuesToTables(
  data: { [key: string]: number[] },
  dcBlock: boolean
): { [key: string]: Float32Array } {
  const tables: { [key: string]: Float32Array } = {};
  const keys = Object.keys(data);
  if (keys.length === 0) return {};

  const size = data[keys[0]].length;

  for (const key of keys) {
    tables[key] = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      tables[key][i] = data[key][i] / 127.5 - 1;
    }
  }

  if (dcBlock) {
    const means: { [key: string]: number } = {};
    for (const key of keys) {
      means[key] = tables[key].reduce((sum, val) => sum + val, 0) / size;
    }

    for (let i = 0; i < size; i++) {
      for (const key of keys) {
        tables[key][i] -= means[key];
      }
    }

    let maxAbs = 0;
    for (const key of keys) {
      const keyMax = tables[key].reduce(
        (max, val) => Math.max(max, Math.abs(val)),
        0
      );
      if (keyMax > maxAbs) maxAbs = keyMax;
    }

    if (maxAbs > 0) {
      for (let i = 0; i < size; i++) {
        for (const key of keys) {
          tables[key][i] /= maxAbs;
        }
      }
    }
  }

  return tables;
}

export async function processImageToAudio(
  img: HTMLImageElement,
  maxDim: number,
  scanPattern: ScanPattern,
  dcBlock: boolean
): Promise<Tables> {
  const { width, height } = resizeImage(img, maxDim);
  const imageData = extractImageData(img, width, height);

  const edgeMap = sobelEdgeDetection(imageData);

  const { r, g, b, l, coordinates } = scanImageData(imageData, scanPattern);
  const {
    r: rTable,
    g: gTable,
    b: bTable,
    l: lTable,
  } = valuesToTables({ r, g, b, l }, dcBlock);

  const scannedEdgeTable = new Float32Array(coordinates.length);
  const xTable = new Float32Array(coordinates.length);

  for (let i = 0; i < coordinates.length; i++) {
    const { x, y } = coordinates[i];
    const intX = Math.floor(x);
    const intY = Math.floor(y);
    if (intX >= 0 && intX < width && intY >= 0 && intY < height) {
      scannedEdgeTable[i] = edgeMap[intY * width + intX];
    }
    if (width > 1) {
      xTable[i] = x / (width - 1);
    } else {
      xTable[i] = 0.5;
    }
  }

  return {
    r: rTable,
    g: gTable,
    b: bTable,
    l: lTable,
    w: width,
    h: height,
    e: scannedEdgeTable,
    x: xTable,
  };
}
