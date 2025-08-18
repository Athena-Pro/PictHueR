
import { GoogleGenAI, Type, GenerateContentResponse } from "@google/genai";
import { Tables, ColorGrid } from '../types';

if (!process.env.API_KEY) {
  throw new Error("API_KEY environment variable not set");
}
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

function gridToAudio(grid: ColorGrid): Tables {
  const size = grid.width * grid.height;
  const rTable = new Float32Array(size);
  const gTable = new Float32Array(size);
  const bTable = new Float32Array(size);
  
  const sortedCells = [...grid.cells].sort((a, b) => {
    return a.y * grid.width + a.x - (b.y * grid.width + b.x);
  });
  
  for (let i = 0; i < sortedCells.length; i++) {
    const cell = sortedCells[i];
    rTable[i] = (cell.r / 127.5) - 1;
    gTable[i] = (cell.g / 127.5) - 1;
    bTable[i] = (cell.b / 127.5) - 1;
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
  
  return { r: rTable, g: gTable, b: bTable, w: grid.width, h: grid.height };
}

async function fetchImageAsBase64(url: string): Promise<{mimeType: string, data: string}> {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Failed to fetch image: ${response.statusText}`);
    }
    const blob = await response.blob();
    const mimeType = blob.type;
    const reader = new FileReader();
    return new Promise((resolve, reject) => {
        reader.onloadend = () => {
            const base64data = (reader.result as string).split(',')[1];
            resolve({ mimeType, data: base64data });
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

export async function imageToAudioViaGemini(imageUrl: string, gridSize: number = 16): Promise<Tables> {
  const prompt = `Analyze this image and create a ${gridSize}x${gridSize} color grid representation. For each cell in the grid, provide the dominant color at that position. The x and y coordinates should range from 0 to ${gridSize - 1}. The r, g, b values should be integers between 0 and 255.`;

  const { mimeType, data } = await fetchImageAsBase64(imageUrl);

  const imagePart = {
    inlineData: {
      data,
      mimeType
    }
  };

  const schema = {
    type: Type.OBJECT,
    properties: {
      width: { type: Type.INTEGER },
      height: { type: Type.INTEGER },
      cells: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            x: { type: Type.INTEGER },
            y: { type: Type.INTEGER },
            r: { type: Type.INTEGER },
            g: { type: Type.INTEGER },
            b: { type: Type.INTEGER },
          },
          required: ["x", "y", "r", "g", "b"]
        }
      }
    },
    required: ["width", "height", "cells"]
  };
  
  const response: GenerateContentResponse = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: { parts: [ {text: prompt}, imagePart ] },
      config: {
          responseMimeType: "application/json",
          responseSchema: schema,
      }
  });

  const jsonText = response.text.trim();
  const grid: ColorGrid = JSON.parse(jsonText);

  if (!grid.width || !grid.height || !grid.cells || grid.cells.length !== gridSize * gridSize) {
    throw new Error('Invalid grid structure from Gemini response');
  }

  return gridToAudio(grid);
}