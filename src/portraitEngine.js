/**
 * Image-to-Text Portrait Engine (English "I Love You" Edition)
 * Converts a portrait image into thousands of positioned "I Love You" text particles
 * with pink monochrome shading, edge-aware detail sizing, and 5-segment sub-sampling.
 */

export const HERO_TEXT = 'I Love You Kajal';
export const PHRASE = 'I Love You';
export const SEGMENTS = ['I ', 'Lo', 've ', 'Yo', 'u'];

const FONT_STACK = '"Inter", -apple-system, BlinkMacSystemFont, sans-serif';

/**
 * Maps normalized luminance [0..1] to a rich pink monochrome RGB + alpha tuple.
 * Preserves true blacks (eyeliner, pupils, deep lashes) by dropping alpha to 0 below black point.
 */
function luminanceToPink(lum, alphaNorm) {
  const t = Math.max(0, Math.min(1, lum));

  // True black threshold for eyeliner, pupils, and deepest shadows
  if (t <= 0.115) {
    return { r: 0, g: 0, b: 0, alpha: 0, css: null };
  }

  // Smooth ramp from black point (0.115 -> 1.0)
  const norm = (t - 0.115) / 0.885;
  const s =
    norm < 0.42
      ? Math.pow(norm / 0.42, 1.55) * 0.42
      : 1 - Math.pow((1 - norm) / 0.58, 1.35) * 0.58;

  let r;
  let g;
  let b;

  if (s < 0.28) {
    const k = s / 0.28;
    r = Math.round(28 + k * (158 - 28));
    g = Math.round(4 + k * (28 - 4));
    b = Math.round(14 + k * (78 - 14));
  } else if (s < 0.60) {
    // Rich rose-pink lips and sculpted cheek shadows (#9E1C4E -> #FF9EC6)
    const k = (s - 0.28) / 0.32;
    r = Math.round(158 + k * (255 - 158));
    g = Math.round(28 + k * (158 - 28));
    b = Math.round(78 + k * (198 - 78));
  } else if (s < 0.82) {
    // Luminous skin highlights (#FF9EC6 -> #FFDCEB)
    const k = (s - 0.60) / 0.22;
    r = 255;
    g = Math.round(158 + k * (220 - 158));
    b = Math.round(198 + k * (235 - 198));
  } else {
    // Crisp bright highlights for teeth & eye catchlights (#FFDCEB -> #FFF7FB)
    const k = (s - 0.82) / 0.18;
    r = 255;
    g = Math.round(220 + k * (248 - 220));
    b = Math.round(235 + k * (252 - 235));
  }

  // Alpha ramps cleanly from 0.12 near black-point up to 1.0 on bright highlights
  const alpha = Math.min(1, (0.12 + Math.pow(s, 0.85) * 0.88) * alphaNorm);
  return {
    r,
    g,
    b,
    alpha,
    css: `rgba(${r},${g},${b},${alpha.toFixed(3)})`,
  };
}

/**
 * Loads an image from URL and returns the HTMLImageElement.
 */
export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Samples the source image, enhances facial detail (eyes, nose, lips, hair),
 * and generates thousands of English "I Love You" particles filling the full screen.
 */
export function buildPortraitParticles(img, viewportWidth, viewportHeight) {
  const sampleMaxDim = 960;
  const imgAspect = img.width / img.height;
  const sampleW = imgAspect >= 1 ? sampleMaxDim : Math.round(sampleMaxDim * imgAspect);
  const sampleH = imgAspect >= 1 ? Math.round(sampleMaxDim / imgAspect) : sampleMaxDim;

  const offCanvas = document.createElement('canvas');
  offCanvas.width = sampleW;
  offCanvas.height = sampleH;
  const offCtx = offCanvas.getContext('2d', { willReadFrequently: true });
  offCtx.clearRect(0, 0, sampleW, sampleH);
  offCtx.drawImage(img, 0, 0, sampleW, sampleH);

  const { data } = offCtx.getImageData(0, 0, sampleW, sampleH);

  let minX = sampleW;
  let minY = sampleH;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const a = data[(y * sampleW + x) * 4 + 3];
      if (a > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    minX = 0;
    minY = 0;
    maxX = sampleW - 1;
    maxY = sampleH - 1;
  }

  const fgW = maxX - minX + 1;
  const fgH = maxY - minY + 1;

  const lumGrid = new Float32Array(fgW * fgH);
  const alphaGrid = new Float32Array(fgW * fgH);

  for (let y = 0; y < fgH; y++) {
    for (let x = 0; x < fgW; x++) {
      const idx = ((y + minY) * sampleW + (x + minX)) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3] / 255;

      lumGrid[y * fgW + x] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      alphaGrid[y * fgW + x] = a;
    }
  }

  const enhancedLum = new Float32Array(fgW * fgH);
  const edgeGrid = new Float32Array(fgW * fgH);
  const hasTransparency = fgW < sampleW * 0.96 || fgH < sampleH * 0.96;

  for (let y = 0; y < fgH; y++) {
    const nyNorm = y / fgH - 0.42;
    for (let x = 0; x < fgW; x++) {
      const center = lumGrid[y * fgW + x];
      let sum = 0;
      let count = 0;
      for (let dy = -2; dy <= 2; dy += 2) {
        for (let dx = -2; dx <= 2; dx += 2) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < fgW && ny >= 0 && ny < fgH) {
            sum += lumGrid[ny * fgW + nx];
            count++;
          }
        }
      }
      const localAvg = sum / count;
      const detail = center - localAvg;

      const lx0 = x > 0 ? lumGrid[y * fgW + (x - 1)] : center;
      const lx1 = x < fgW - 1 ? lumGrid[y * fgW + (x + 1)] : center;
      const ly0 = y > 0 ? lumGrid[(y - 1) * fgW + x] : center;
      const ly1 = y < fgH - 1 ? lumGrid[(y + 1) * fgW + x] : center;
      edgeGrid[y * fgW + x] = Math.hypot(lx1 - lx0, ly1 - ly0);

      let val = center + detail * 1.55;

      if (!hasTransparency) {
        const nxNorm = x / fgW - 0.56;
        const radial = Math.sqrt(nxNorm * nxNorm * 1.15 + nyNorm * nyNorm * 1.35);
        const vignette = Math.max(0.28, 1 - Math.pow(Math.max(0, radial - 0.26), 1.55) * 0.88);
        val *= vignette;
      }

      // Preserve true blacks & rich lip tones without washing out; gently brighten skin/teeth highlights
      val = Math.max(0, Math.min(1, val));
      enhancedLum[y * fgW + x] =
        val < 0.18 ? val * 0.72 : val < 0.62 ? val * 0.96 : Math.pow(val, 0.86);
    }
  }

  // Full-screen cover scaling centered on the face
  const scale = Math.max(viewportWidth / fgW, viewportHeight / fgH);
  const drawW = fgW * scale;
  const drawH = fgH * scale;
  const originX = Math.max(viewportWidth - drawW, Math.min(0, viewportWidth / 2 - drawW * 0.56));
  const originY = Math.max(viewportHeight - drawH, Math.min(0, viewportHeight / 2 - drawH * 0.42));

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  const isMobile = viewportWidth < 640;

  const rowPitch = isMobile
    ? Math.max(3.8, viewportHeight / 145)
    : Math.max(3.8, viewportHeight / 185);
  const baseFontSize = rowPitch * 1.16;
  const detailFontSize = baseFontSize * 0.86;

  mCtx.font = `800 ${baseFontSize}px ${FONT_STACK}`;
  const baseSegWidths = SEGMENTS.map((s) => mCtx.measureText(s).width);
  const basePhraseW = baseSegWidths.reduce((acc, w) => acc + w, 0);

  mCtx.font = `800 ${detailFontSize}px ${FONT_STACK}`;
  const detailSegWidths = SEGMENTS.map((s) => mCtx.measureText(s).width);
  const detailPhraseW = detailSegWidths.reduce((acc, w) => acc + w, 0);

  const sampleAt = (vx, vy) => {
    const gx = Math.floor(((vx - originX) / drawW) * fgW);
    const gy = Math.floor(((vy - originY) / drawH) * fgH);
    if (gx < 0 || gx >= fgW || gy < 0 || gy >= fgH) {
      return { lum: 0, alpha: 0, edge: 0 };
    }
    const i = gy * fgW + gx;
    return { lum: enhancedLum[i], alpha: alphaGrid[i], edge: edgeGrid[i] };
  };

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const particles = [];
  const centerX = viewportWidth / 2;
  const centerY = viewportHeight / 2;

  const rows = Math.floor(drawH / rowPitch);
  const gapSpace = baseFontSize * 0.42;

  for (let row = 0; row < rows; row++) {
    const ty = originY + row * rowPitch + rowPitch * 0.5;
    let cursorX = originX - ((row * 0.381966) % 1) * basePhraseW;
    const endX = originX + drawW + basePhraseW * 0.5;

    while (cursorX < endX) {
      const probe = sampleAt(cursorX + basePhraseW * 0.5, ty);
      const isDetail = probe.edge > 0.065;
      const segWidths = isDetail ? detailSegWidths : baseSegWidths;
      const phraseW = isDetail ? detailPhraseW : basePhraseW;
      const tx = cursorX + phraseW * 0.5;

      let curX = cursorX;
      let anyVisible = false;
      let lumSum = 0;
      let alphaMax = 0;
      const subColors = new Array(SEGMENTS.length);

      for (let s = 0; s < SEGMENTS.length; s++) {
        const sw = segWidths[s];
        const sample = sampleAt(curX + sw * 0.5, ty);
        if (sample.alpha >= 0.14) anyVisible = true;
        if (sample.alpha > alphaMax) alphaMax = sample.alpha;
        lumSum += sample.lum;
        subColors[s] = luminanceToPink(sample.lum, sample.alpha).css;
        curX += sw;
      }

      cursorX += phraseW + gapSpace;
      if (!anyVisible) continue;

      const avgLum = lumSum / SEGMENTS.length;
      const mainColor = luminanceToPink(avgLum, alphaMax);
      if (!mainColor.css && subColors.every((c) => !c)) continue;

      // Organic elliptical origin inside "I Love You Kajal" center area
      const heroAngle = rand() * Math.PI * 2;
      const heroRad = Math.sqrt(rand());
      const heroSpanX = Math.min(viewportWidth * 0.36, 360);
      const heroSpanY = Math.min(viewportHeight * 0.08, 56);
      const originStartX = centerX + Math.cos(heroAngle) * heroSpanX * heroRad;
      const originStartY = centerY + Math.sin(heroAngle) * heroSpanY * heroRad;

      const angle = rand() * Math.PI * 2;
      const swirlTwist = (rand() - 0.5) * 1.4;
      const spreadRadius =
        (0.14 + Math.pow(rand(), 0.72) * 0.94) * Math.hypot(viewportWidth, viewportHeight) * 0.56;
      const scatterX =
        centerX +
        Math.cos(angle) * spreadRadius * ((viewportWidth / Math.max(viewportWidth, viewportHeight)) * 1.15);
      const scatterY =
        centerY +
        Math.sin(angle) * spreadRadius * ((viewportHeight / Math.max(viewportWidth, viewportHeight)) * 1.15);

      const dx = tx - scatterX;
      const dy = ty - scatterY;
      const perpAngle = Math.atan2(dy, dx) + (rand() > 0.5 ? Math.PI / 2 : -Math.PI / 2);
      const arcAmount = (0.18 + rand() * 0.34) * Math.hypot(dx, dy);
      const ctrlX = (scatterX + tx) / 2 + Math.cos(perpAngle) * arcAmount;
      const ctrlY = (scatterY + ty) / 2 + Math.sin(perpAngle) * arcAmount;

      const distNorm = Math.min(
        1,
        Math.hypot(tx - centerX, ty - centerY) / (Math.max(viewportWidth, viewportHeight) * 0.65)
      );

      const scatterColor = luminanceToPink(0.45 + rand() * 0.5, 1);
      const midR = Math.round((scatterColor.r + mainColor.r) * 0.5);
      const midG = Math.round((scatterColor.g + mainColor.g) * 0.5);
      const midB = Math.round((scatterColor.b + mainColor.b) * 0.5);
      const midA = Math.min(1, (0.55 + mainColor.alpha) * 0.5);

      particles.push({
        tx,
        ty,
        originStartX,
        originStartY,
        scatterX,
        scatterY,
        swirlTwist,
        ctrlX,
        ctrlY,
        scatterScale: 0.8 + rand() * 1.25,
        scatterColor,
        midCss: `rgba(${midR},${midG},${midB},${midA.toFixed(3)})`,
        distNorm,
        phaseOffset: rand() * 0.14,
        lum: avgLum,
        shimmerPhase: rand() * Math.PI * 2,
        isDetail,
        phraseW,
        segWidths,
        mainColor,
        subColors,
      });
    }
  }

  return {
    particles,
    baseFontSize,
    detailFontSize,
    fontFamily: FONT_STACK,
    bounds: { originX, originY, drawW, drawH },
  };
}
