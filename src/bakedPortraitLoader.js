import { BAKED_PORTRAIT } from './bakedPortrait';

/**
 * Decodes BAKED_PORTRAIT into an offscreen canvas that can be passed directly
 * to buildPortraitParticles() without modifying portraitEngine.js or needing any image file.
 */
export function createBakedPortraitCanvas() {
  const { width, height, lumBase64 } = BAKED_PORTRAIT;
  const bin = atob(lumBase64);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(width, height);
  const pixels = imgData.data;

  const total = width * height;
  for (let i = 0; i < total; i++) {
    const v = bin.charCodeAt(i);
    const o = i * 4;
    pixels[o] = v;
    pixels[o + 1] = v;
    pixels[o + 2] = v;
    pixels[o + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}
