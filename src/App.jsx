import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { PHRASE, SEGMENTS, buildPortraitParticles, loadImage } from './portraitEngine';
import { createBakedPortraitCanvas } from './bakedPortraitLoader';
import { PerfectMusicPlayer } from './perfectPlayer';

const PORTRAIT_SRC = './portrait.png';
const HERO_LINES = [
  'If love had a thousand beginnings,',
  "I'd choose you in every one",
];
const SCALE_BUCKETS = [0.85, 1.0, 1.22, 1.5, 1.85];
const SPLASH_PINKS = [
  [255, 182, 210],
  [255, 145, 190],
  [255, 212, 230],
  [244, 114, 168],
  [255, 166, 204],
];

function createSplashElements(w, h) {
  const items = [];
  // Subtle amount of "Love" text alongside pink petals, hearts, flowers, and glowing orbs
  const types = ['petal', 'petal', 'heart', 'flower', 'orb', 'petal', 'heart', 'flower', 'orb', 'love'];
  const count = w < 640 ? 72 : 104;

  for (let i = 0; i < count; i++) {
    const type = types[i % types.length];
    const col = SPLASH_PINKS[i % SPLASH_PINKS.length];
    const cx = w * 0.5;
    const cy = h * 0.5;
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.pow(Math.random(), 0.62) * Math.hypot(w, h) * 0.56;
    const targetX = cx + Math.cos(angle) * dist * ((w / Math.max(w, h)) * 1.15);
    const targetY = cy + Math.sin(angle) * dist * ((h / Math.max(w, h)) * 1.15);

    items.push({
      type,
      col,
      startX: cx + (Math.random() - 0.5) * 40,
      startY: cy + (Math.random() - 0.5) * 40,
      targetX,
      targetY,
      size:
        type === 'flower'
          ? 9 + Math.random() * 11
          : type === 'heart'
          ? 8 + Math.random() * 10
          : type === 'petal'
          ? 7 + Math.random() * 11
          : type === 'love'
          ? 11 + Math.random() * 13
          : 2.5 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.9,
      swayAmp: 10 + Math.random() * 22,
      swayFreq: 0.7 + Math.random() * 1.1,
      driftY: (Math.random() - 0.5) * 28,
      phase: Math.random() * Math.PI * 2,
      alpha: type === 'orb' ? 0.35 + Math.random() * 0.45 : 0.5 + Math.random() * 0.45,
      delay: Math.random() * 0.35,
    });
  }
  return items;
}

function createAmbientMotes(count, w, h) {
  const motes = [];
  for (let i = 0; i < count; i++) {
    motes.push({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.24,
      vy: -0.12 - Math.random() * 0.22,
      r: 1.2 + Math.random() * 2.4,
      phase: Math.random() * Math.PI * 2,
      baseAlpha: 0.16 + Math.random() * 0.26,
    });
  }
  return motes;
}

function drawHeart(ctx, size) {
  const s = size * 0.55;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.4);
  ctx.bezierCurveTo(s * 0.15, -s * 0.55, s * 1.35, -s * 0.4, s * 1.1, s * 0.45);
  ctx.bezierCurveTo(s * 0.9, s * 1.05, s * 0.2, s * 1.35, 0, s * 1.6);
  ctx.bezierCurveTo(-s * 0.2, s * 1.35, -s * 0.9, s * 1.05, -s * 1.1, s * 0.45);
  ctx.bezierCurveTo(-s * 1.35, -s * 0.4, -s * 0.15, -s * 0.55, 0, s * 0.4);
  ctx.closePath();
  ctx.fill();
}

function drawPetal(ctx, size) {
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.7);
  ctx.bezierCurveTo(size * 0.65, -size * 0.35, size * 0.55, size * 0.55, 0, size * 0.75);
  ctx.bezierCurveTo(-size * 0.55, size * 0.55, -size * 0.65, -size * 0.35, 0, -size * 0.7);
  ctx.closePath();
  ctx.fill();
}

function drawFlower(ctx, size, r, g, b, alpha) {
  const petalCount = 5;
  const petalLen = size * 0.72;
  ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
  for (let p = 0; p < petalCount; p++) {
    ctx.save();
    ctx.rotate((p * Math.PI * 2) / petalCount);
    ctx.beginPath();
    ctx.ellipse(0, -petalLen * 0.52, size * 0.26, petalLen * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = `rgba(255, 240, 248, ${Math.min(1, alpha * 1.15).toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

export default function App() {
  const canvasRef = useRef(null);
  const ytHostRef = useRef(null);
  const musicPlayerRef = useRef(null);
  const replayFnRef = useRef(null);
  const resetViewFnRef = useRef(null);

  const [isFinale, setIsFinale] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    // Play Ed Sheeran - "Perfect" automatically by default
    const musicPlayer = new PerfectMusicPlayer(ytHostRef.current);
    musicPlayerRef.current = musicPlayer;
    musicPlayer.start();

    const ctx = canvas.getContext('2d', { alpha: false });
    let isDisposed = false;
    let timeline = null;
    let rafId = null;
    let needsRender = true;
    let portraitData = null;
    let staticCanvas = null;
    let shimmerNodes = [];
    let ambientMotes = [];
    let splashItems = [];

    const buildStaticCache = (data, ratio) => {
      const { bounds, particles, baseFontSize, detailFontSize, fontFamily } = data;
      const { originX, originY, drawW, drawH } = bounds;
      const off = document.createElement('canvas');
      off.width = Math.ceil(drawW * ratio);
      off.height = Math.ceil(drawH * ratio);
      const oCtx = off.getContext('2d', { alpha: false });
      oCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
      oCtx.fillStyle = '#000000';
      oCtx.fillRect(0, 0, drawW, drawH);

      oCtx.textAlign = 'left';
      oCtx.textBaseline = 'middle';

      let lastDetail = null;
      const highlights = [];

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (p.isDetail !== lastDetail) {
          oCtx.font = `800 ${p.isDetail ? detailFontSize : baseFontSize}px ${fontFamily}`;
          lastDetail = p.isDetail;
        }
        let curX = p.tx - originX - p.phraseW * 0.5;
        const y = p.ty - originY;
        for (let s = 0; s < SEGMENTS.length; s++) {
          const col = p.subColors[s];
          if (col) {
            oCtx.fillStyle = col;
            oCtx.fillText(SEGMENTS[s], curX, y);
          }
          curX += p.segWidths[s];
        }
        if (p.lum > 0.56 && i % 10 === 0 && highlights.length < 160) {
          highlights.push(p);
        }
      }
      shimmerNodes = highlights;
      return off;
    };

    const camera = {
      zoom: 1,
      panX: 0,
      panY: 0,
      isDragging: false,
      dragMoved: false,
      lastX: 0,
      lastY: 0,
      interactive: false,
    };

    const glowCursor = {
      active: false,
      targetX: 0,
      targetY: 0,
      x: 0,
      y: 0,
      intensity: 0,
    };

    const ripples = [];

    const anim = {
      dotOpacity: 0,
      dotScale: 0.4,
      splashBloom: 0,     // 0 -> 1 expansion of petals, hearts, flowers, and "Love" motes
      splashOpacity: 0,   // overall visibility of the opening pink splash
      heroOpacity: 0,
      heroScale: 1.04,
      heroGlow: 20,
      scatterMix: 0,
      particleAlpha: 0,
      gatherProgress: 0,
      portraitSettle: 0,
    };

    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resizeCanvas = () => {
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      ambientMotes = createAmbientMotes(40, viewW, viewH);
      splashItems = createSplashElements(viewW, viewH);
      needsRender = true;
    };

    resizeCanvas();

    const clampCamera = () => {
      camera.zoom = Math.max(1, Math.min(12, camera.zoom));
      if (!portraitData) {
        camera.panX = 0;
        camera.panY = 0;
        return;
      }
      const { originX, originY, drawW, drawH } = portraitData.bounds;
      const z = camera.zoom;

      const maxPanX = -viewW / 2 - (originX - viewW / 2) * z;
      const minPanX = viewW / 2 - (originX + drawW - viewW / 2) * z;
      const maxPanY = -viewH / 2 - (originY - viewH / 2) * z;
      const minPanY = viewH / 2 - (originY + drawH - viewH / 2) * z;

      camera.panX = Math.max(minPanX, Math.min(maxPanX, camera.panX));
      camera.panY = Math.max(minPanY, Math.min(maxPanY, camera.panY));
    };

    const bucketQueues = SCALE_BUCKETS.map(() => []);
    const startTime = performance.now();

    const runTimeline = () => {
      if (timeline) timeline.kill();

      camera.zoom = 1;
      camera.panX = 0;
      camera.panY = 0;
      camera.isDragging = false;
      camera.interactive = false;
      canvas.classList.remove('interactive', 'dragging');
      ripples.length = 0;
      setIsFinale(false);

      anim.dotOpacity = 0;
      anim.dotScale = 0.4;
      anim.splashBloom = 0;
      anim.splashOpacity = 0;
      anim.heroOpacity = 0;
      anim.heroScale = 1.04;
      anim.heroGlow = 20;
      anim.scatterMix = 0;
      anim.particleAlpha = 0;
      anim.gatherProgress = 0;
      anim.portraitSettle = 0;
      needsRender = true;

      const markDirty = () => {
        needsRender = true;
      };

      timeline = gsap.timeline({
        onUpdate: markDirty,
        onComplete: () => {
          camera.interactive = true;
          canvas.classList.add('interactive');
          setIsFinale(true);
          needsRender = true;
        },
      });

      // Scene 1: Black screen -> Glowing pink center dot -> Full pink splash (petals, hearts, flowers, "Love")
      timeline.to({}, { duration: 0.45 });
      timeline.to(anim, {
        dotOpacity: 1,
        dotScale: 1,
        duration: 0.85,
        ease: 'power2.out',
      });

      timeline.to(
        anim,
        {
          dotScale: 2.6,
          dotOpacity: 0,
          duration: 1.1,
          ease: 'power2.inOut',
        },
        'splash'
      );

      timeline.to(
        anim,
        {
          splashOpacity: 1,
          splashBloom: 1,
          duration: 2.6,
          ease: 'power2.out',
        },
        'splash'
      );

      // Scene 2: Opening quote slowly fades in amid the pink splash
      timeline.to(
        anim,
        {
          heroOpacity: 1,
          heroScale: 1,
          heroGlow: 16,
          duration: 2.0,
          ease: 'power2.out',
        },
        'splash+=0.9'
      );

      timeline.to({}, { duration: 3.0 });

      // Scene 3: Splash & opening quote zoom/swirl into thousands of "I Love You" particles
      timeline.to(
        anim,
        {
          heroScale: 0.16,
          heroOpacity: 0,
          heroGlow: 2,
          splashOpacity: 0,
          duration: 1.8,
          ease: 'power3.inOut',
        },
        'scatter'
      );

      timeline.to(
        anim,
        {
          particleAlpha: 1,
          duration: 0.95,
          ease: 'power2.out',
        },
        'scatter+=0.3'
      );

      timeline.to(
        anim,
        {
          scatterMix: 1,
          duration: 2.7,
          ease: 'power2.out',
        },
        'scatter+=0.25'
      );

      // Scene 4: Smooth organic Bezier formation into the portrait
      timeline.to(
        anim,
        {
          gatherProgress: 1,
          duration: 4.2,
          ease: 'power2.inOut',
        },
        'scatter+=2.5'
      );

      // Scene 5: Crisp 5-segment English "I Love You" portrait lock-in
      timeline.to(
        anim,
        {
          portraitSettle: 1,
          duration: 0.3,
          ease: 'power1.out',
        },
        '-=0.22'
      );
    };

    replayFnRef.current = () => {
      if (portraitData) runTimeline();
    };

    resetViewFnRef.current = () => {
      if (!camera.interactive) return;
      gsap.to(camera, {
        zoom: 1,
        panX: 0,
        panY: 0,
        duration: 0.75,
        ease: 'power3.out',
        onUpdate: () => {
          needsRender = true;
        },
      });
    };

    let lastElapsedSec = 0;

    const renderFrame = (now) => {
      if (isDisposed) return;
      try {
      const elapsedSec = Math.max(0, (now - startTime) * 0.001);
      lastElapsedSec = elapsedSec;
      const inScene5 = portraitData && anim.portraitSettle >= 0.99 && anim.gatherProgress >= 0.999;

      if (inScene5 && camera.interactive) {
        glowCursor.x += (glowCursor.targetX - glowCursor.x) * 0.14;
        glowCursor.y += (glowCursor.targetY - glowCursor.y) * 0.14;
        const targetInt = glowCursor.active && !camera.isDragging ? 1 : 0;
        glowCursor.intensity += (targetInt - glowCursor.intensity) * 0.1;
      }

      if (!needsRender && !inScene5) {
        return;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, viewW, viewH);

      if (camera.zoom !== 1 || camera.panX !== 0 || camera.panY !== 0) {
        ctx.translate(viewW / 2 + camera.panX, viewH / 2 + camera.panY);
        ctx.scale(camera.zoom, camera.zoom);
        ctx.translate(-viewW / 2, -viewH / 2);
      }

      // Scene 1: Tiny glowing pink center particle
      if (anim.dotOpacity > 0.005) {
        const pulse = 1 + Math.sin(elapsedSec * 4.2) * 0.14;
        const rCore = 2.6 * anim.dotScale * pulse;
        const rGlow = 24 * anim.dotScale * pulse;
        const cx = viewW / 2;
        const cy = viewH / 2;

        ctx.save();
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rGlow);
        grad.addColorStop(0, `rgba(255, 224, 238, ${anim.dotOpacity.toFixed(3)})`);
        grad.addColorStop(0.25, `rgba(255, 182, 210, ${(anim.dotOpacity * 0.65).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 182, 210, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, rGlow, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(255, 235, 245, ${anim.dotOpacity.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, rCore, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Opening Pink Splash: soft pink glow + petals, flowers, hearts, particles, and "Love" whispers
      if (anim.splashOpacity > 0.005) {
        const cx = viewW / 2;
        const cy = viewH / 2;

        // Soft warm pink ambient aura behind the splash
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const auraR = Math.max(viewW, viewH) * 0.55;
        const aura = ctx.createRadialGradient(cx, cy, 0, cx, cy, auraR);
        aura.addColorStop(0, `rgba(255, 140, 190, ${(0.14 * anim.splashOpacity).toFixed(3)})`);
        aura.addColorStop(0.5, `rgba(255, 105, 168, ${(0.05 * anim.splashOpacity).toFixed(3)})`);
        aura.addColorStop(1, 'rgba(255, 105, 168, 0)');
        ctx.fillStyle = aura;
        ctx.fillRect(0, 0, viewW, viewH);

        for (let i = 0; i < splashItems.length; i++) {
          const it = splashItems[i];
          const localBloom = Math.max(0, Math.min(1, (anim.splashBloom - it.delay * 0.5) / (1 - it.delay * 0.5)));
          const eased = 1 - Math.pow(1 - localBloom, 3);
          const px =
            it.startX +
            (it.targetX - it.startX) * eased +
            Math.sin(elapsedSec * it.swayFreq + it.phase) * it.swayAmp * eased;
          const py =
            it.startY +
            (it.targetY - it.startY) * eased +
            Math.cos(elapsedSec * it.swayFreq * 0.8 + it.phase) * (it.swayAmp * 0.5) +
            it.driftY * eased;

          const a = it.alpha * anim.splashOpacity * Math.min(1, localBloom * 2.2);
          if (a <= 0.01) continue;

          const [r, g, b] = it.col;
          const rot = it.rot + elapsedSec * it.rotSpeed;

          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(rot);

          if (it.type === 'orb') {
            const gOrb = ctx.createRadialGradient(0, 0, 0, 0, 0, it.size * 2.6);
            gOrb.addColorStop(0, `rgba(${r},${g},${b},${a.toFixed(3)})`);
            gOrb.addColorStop(1, `rgba(${r},${g},${b},0)`);
            ctx.fillStyle = gOrb;
            ctx.beginPath();
            ctx.arc(0, 0, it.size * 2.6, 0, Math.PI * 2);
            ctx.fill();
          } else if (it.type === 'heart') {
            ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(3)})`;
            drawHeart(ctx, it.size * (0.4 + 0.6 * eased));
          } else if (it.type === 'petal') {
            ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(3)})`;
            drawPetal(ctx, it.size * (0.4 + 0.6 * eased));
          } else if (it.type === 'flower') {
            drawFlower(ctx, it.size * (0.4 + 0.6 * eased), r, g, b, a);
          } else if (it.type === 'love') {
            ctx.rotate(-rot * 0.75);
            ctx.font = `italic 500 ${it.size}px "Cormorant Garamond", Georgia, serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = `rgba(${r},${g},${b},${(a * 0.75).toFixed(3)})`;
            ctx.fillText('Love', 0, 0);
          }
          ctx.restore();
        }
        ctx.restore();
      }

      // Scene 2 & 3: Center opening quote in pure white (2 centered lines)
      if (anim.heroOpacity > 0.005) {
        const heroFontSize = Math.max(22, Math.min(viewW * 0.044, 52));
        const lineHeight = heroFontSize * 1.32;
        ctx.save();
        ctx.translate(viewW / 2, viewH / 2);
        ctx.scale(anim.heroScale, anim.heroScale);
        ctx.font = `500 ${heroFontSize}px "Cormorant Garamond", Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(255, 255, 255, 0.75)';
        ctx.shadowBlur = anim.heroGlow;
        ctx.fillStyle = `rgba(255, 255, 255, ${anim.heroOpacity.toFixed(4)})`;
        ctx.fillText(HERO_LINES[0], 0, -lineHeight * 0.5);
        ctx.fillText(HERO_LINES[1], 0, lineHeight * 0.5);
        ctx.restore();
      }

      // Scene 3, 4 & 5: English "I Love You" particles
      if (portraitData && anim.particleAlpha > 0.005) {
        const { particles, baseFontSize, detailFontSize, fontFamily } = portraitData;
        const gProg = anim.gatherProgress;
        const sMix = anim.scatterMix;
        const settled = anim.portraitSettle;

        ctx.textBaseline = 'middle';
        ctx.shadowBlur = 0;

        if (inScene5) {
          const { originX, originY, drawW, drawH } = portraitData.bounds;

          if (camera.zoom <= 1.35 && staticCanvas) {
            ctx.drawImage(staticCanvas, originX, originY, drawW, drawH);
          } else {
            const halfW = viewW / (2 * camera.zoom);
            const halfH = viewH / (2 * camera.zoom);
            const cx = viewW / 2 - camera.panX / camera.zoom;
            const cy = viewH / 2 - camera.panY / camera.zoom;
            const minX = cx - halfW - 60;
            const maxX = cx + halfW + 60;
            const minY = cy - halfH - 20;
            const maxY = cy + halfH + 20;

            ctx.textAlign = 'left';
            let lastDetail = null;

            for (let i = 0; i < particles.length; i++) {
              const p = particles[i];
              if (p.tx < minX || p.tx > maxX || p.ty < minY || p.ty > maxY) continue;
              if (p.isDetail !== lastDetail) {
                ctx.font = `800 ${p.isDetail ? detailFontSize : baseFontSize}px ${fontFamily}`;
                lastDetail = p.isDetail;
              }
              let curX = p.tx - p.phraseW * 0.5;
              const y = p.ty;
              for (let s = 0; s < SEGMENTS.length; s++) {
                const col = p.subColors[s];
                if (col) {
                  ctx.fillStyle = col;
                  ctx.fillText(SEGMENTS[s], curX, y);
                }
                curX += p.segWidths[s];
              }
            }
          }

          // Subtle living highlight shimmer on sparse bright phrases
          if (shimmerNodes.length > 0) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.textAlign = 'center';
            let lastDetail = null;

            for (let i = 0; i < shimmerNodes.length; i++) {
              const p = shimmerNodes[i];
              const wave = Math.sin(elapsedSec * 1.45 + p.shimmerPhase);
              if (wave <= 0.15) continue;
              if (p.isDetail !== lastDetail) {
                ctx.font = `800 ${p.isDetail ? detailFontSize : baseFontSize}px ${fontFamily}`;
                lastDetail = p.isDetail;
              }
              const alpha = ((wave - 0.15) / 0.85) * 0.22;
              ctx.fillStyle = `rgba(255, 224, 240, ${alpha.toFixed(3)})`;
              ctx.fillText(PHRASE, p.tx, p.ty);
            }
            ctx.restore();
          }

          // Bright pink glow following the cursor
          if (glowCursor.intensity > 0.01) {
            const worldX = (glowCursor.x - viewW / 2 - camera.panX) / camera.zoom + viewW / 2;
            const worldY = (glowCursor.y - viewH / 2 - camera.panY) / camera.zoom + viewH / 2;
            const rOuter = (Math.min(viewW, viewH) * 0.28) / Math.max(1, camera.zoom * 0.7);

            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const grad = ctx.createRadialGradient(worldX, worldY, 0, worldX, worldY, rOuter);
            const peak = (0.36 * glowCursor.intensity).toFixed(3);
            const mid = (0.16 * glowCursor.intensity).toFixed(3);
            grad.addColorStop(0, `rgba(255, 206, 230, ${peak})`);
            grad.addColorStop(0.5, `rgba(255, 148, 198, ${mid})`);
            grad.addColorStop(1, 'rgba(255, 148, 198, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(worldX, worldY, rOuter, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Click-triggered concentric rose pulse wave
          if (ripples.length > 0) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            for (let i = ripples.length - 1; i >= 0; i--) {
              const rp = ripples[i];
              const age = Math.max(0, elapsedSec - rp.start);
              if (age > 1.6) {
                ripples.splice(i, 1);
                continue;
              }
              const prog = age / 1.6;
              const eased = 1 - Math.pow(1 - prog, 3);
              const radius = Math.max(0.5, eased * Math.min(viewW, viewH) * 0.42);
              const fade = (1 - prog) * (1 - prog) * 0.22;
              ctx.strokeStyle = `rgba(255, 192, 222, ${fade.toFixed(3)})`;
              ctx.lineWidth = (16 * (1 - prog * 0.6)) / Math.max(1, camera.zoom * 0.7);
              ctx.beginPath();
              ctx.arc(rp.x, rp.y, radius, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Slow-moving glowing pink ambient motes in screen space
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < ambientMotes.length; i++) {
            const m = ambientMotes[i];
            m.x += m.vx + Math.sin(elapsedSec * 0.6 + m.phase) * 0.12;
            m.y += m.vy;
            if (m.y < -12) {
              m.y = viewH + 12;
              m.x = Math.random() * viewW;
            }
            if (m.x < -12) m.x = viewW + 12;
            if (m.x > viewW + 12) m.x = -12;

            const pulse = 0.55 + 0.45 * Math.sin(elapsedSec * 1.3 + m.phase);
            const alpha = (m.baseAlpha * pulse).toFixed(3);
            const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 3.2);
            grad.addColorStop(0, `rgba(255, 210, 232, ${alpha})`);
            grad.addColorStop(1, 'rgba(255, 182, 210, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.r * 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else {
          // Scenes 3 & 4: Swirling "I Love You" flight pass with bucketed fonts
          for (let b = 0; b < bucketQueues.length; b++) {
            bucketQueues[b].length = 0;
          }

          const span = 0.82;
          const invSpan = 1 / span;
          const swirlEnvelope = Math.sin(sMix * Math.PI) * (1 - gProg);

          for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            const baseSx = p.originStartX + (p.scatterX - p.originStartX) * sMix;
            const baseSy = p.originStartY + (p.scatterY - p.originStartY) * sMix;

            let sx = baseSx;
            let sy = baseSy;
            if (swirlEnvelope > 0.002) {
              const relX = baseSx - viewW / 2;
              const relY = baseSy - viewH / 2;
              const ang = p.swirlTwist * swirlEnvelope;
              const cosA = Math.cos(ang);
              const sinA = Math.sin(ang);
              sx = viewW / 2 + relX * cosA - relY * sinA;
              sy = viewH / 2 + relX * sinA + relY * cosA;
            }

            let x = sx;
            let y = sy;
            let localT = 0;

            if (gProg > 0) {
              const delay = p.phaseOffset * 0.6 + p.distNorm * 0.14;
              const rawT = Math.max(0, Math.min(1, (gProg - delay * (1 - span)) * invSpan));
              localT = 1 - Math.pow(1 - rawT, 3);

              const inv = 1 - localT;
              x = inv * inv * sx + 2 * inv * localT * p.ctrlX + localT * localT * p.tx;
              y = inv * inv * sy + 2 * inv * localT * p.ctrlY + localT * localT * p.ty;
            }

            const currentScale = p.scatterScale * (1 - localT) + localT;
            let bucketIdx = 1;
            if (currentScale < 0.92) bucketIdx = 0;
            else if (currentScale < 1.11) bucketIdx = 1;
            else if (currentScale < 1.36) bucketIdx = 2;
            else if (currentScale < 1.67) bucketIdx = 3;
            else bucketIdx = 4;

            const cssColor =
              localT > 0.72
                ? p.mainColor.css || 'rgba(0,0,0,0)'
                : localT > 0.35
                ? p.midCss
                : p.scatterColor.css;

            bucketQueues[bucketIdx].push(x, y, cssColor);
          }

          const flightAlpha = anim.particleAlpha * (settled > 0.01 ? 1 - settled : 1);
          if (flightAlpha > 0.01) {
            ctx.globalAlpha = flightAlpha;
            ctx.textAlign = 'center';

            for (let b = 0; b < bucketQueues.length; b++) {
              const q = bucketQueues[b];
              if (q.length === 0) continue;
              const fSize = Math.max(3.5, baseFontSize * SCALE_BUCKETS[b]);
              ctx.font = `800 ${fSize}px ${fontFamily}`;

              for (let j = 0; j < q.length; j += 3) {
                ctx.fillStyle = q[j + 2];
                ctx.fillText(PHRASE, q[j], q[j + 1]);
              }
            }
            ctx.globalAlpha = 1;
          }

          if (settled > 0.01 && staticCanvas) {
            const { originX, originY, drawW, drawH } = portraitData.bounds;
            ctx.globalAlpha = settled;
            ctx.drawImage(staticCanvas, originX, originY, drawW, drawH);
            ctx.globalAlpha = 1;
          }
        }
      }

      needsRender = false;
      } catch (err) {
        console.error('Render frame error:', err);
      } finally {
        if (!isDisposed) {
          rafId = requestAnimationFrame(renderFrame);
        }
      }
    };

    const loadPortraitSource = async () => {
      try {
        return await loadImage(PORTRAIT_SRC);
      } catch {
        // Use separate baked luminance canvas when no image file is deployed
        return createBakedPortraitCanvas();
      }
    };

    const startExperience = async () => {
      try {
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
        const source = await loadPortraitSource();
        if (isDisposed) return;

        portraitData = buildPortraitParticles(source, viewW, viewH);
        staticCanvas = buildStaticCache(portraitData, dpr);
        runTimeline();
      } catch (err) {
        console.error('Failed to initialize portrait experience:', err);
      }
    };

    const handleWheel = (e) => {
      if (!camera.interactive) return;
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.14 : 0.88;
      const nextZoom = Math.max(1, Math.min(12, camera.zoom * zoomFactor));

      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left - viewW / 2;
      const my = e.clientY - rect.top - viewH / 2;

      const scaleChange = nextZoom / camera.zoom;
      camera.panX = mx - (mx - camera.panX) * scaleChange;
      camera.panY = my - (my - camera.panY) * scaleChange;
      camera.zoom = nextZoom;
      clampCamera();
      needsRender = true;
    };

    const handlePointerDown = (e) => {
      if (!camera.interactive) return;
      camera.isDragging = true;
      camera.dragMoved = false;
      camera.lastX = e.clientX;
      camera.lastY = e.clientY;
      canvas.classList.add('dragging');
    };

    const handlePointerMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      if (!glowCursor.active) {
        glowCursor.x = mx;
        glowCursor.y = my;
      }
      glowCursor.targetX = mx;
      glowCursor.targetY = my;
      glowCursor.active = true;

      if (camera.isDragging) {
        const dx = e.clientX - camera.lastX;
        const dy = e.clientY - camera.lastY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
          camera.dragMoved = true;
        }
        camera.panX += dx;
        camera.panY += dy;
        clampCamera();
        camera.lastX = e.clientX;
        camera.lastY = e.clientY;
        needsRender = true;
      }
    };

    const handlePointerLeave = () => {
      glowCursor.active = false;
      camera.isDragging = false;
      canvas.classList.remove('dragging');
    };

    const handlePointerUp = (e) => {
      if (camera.isDragging && !camera.dragMoved && camera.interactive) {
        const rect = canvas.getBoundingClientRect();
        const worldX = (e.clientX - rect.left - viewW / 2 - camera.panX) / camera.zoom + viewW / 2;
        const worldY = (e.clientY - rect.top - viewH / 2 - camera.panY) / camera.zoom + viewH / 2;
        if (ripples.length > 24) ripples.shift();
        ripples.push({ x: worldX, y: worldY, start: lastElapsedSec });
        needsRender = true;
      }
      camera.isDragging = false;
      canvas.classList.remove('dragging');
    };

    let lastPinchDist = 0;
    const handleTouchStart = (e) => {
      if (!camera.interactive) return;
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        lastPinchDist = Math.hypot(dx, dy);
      }
    };

    const handleTouchMove = (e) => {
      if (!camera.interactive) return;
      if (e.touches.length === 2 && lastPinchDist > 0) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        const factor = dist / lastPinchDist;
        lastPinchDist = dist;

        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - viewW / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - viewH / 2;
        const nextZoom = Math.max(1, Math.min(12, camera.zoom * factor));
        const scaleChange = nextZoom / camera.zoom;

        camera.panX = midX - (midX - camera.panX) * scaleChange;
        camera.panY = midY - (midY - camera.panY) * scaleChange;
        camera.zoom = nextZoom;
        clampCamera();
        needsRender = true;
      }
    };

    const handleDoubleClick = () => {
      if (resetViewFnRef.current) resetViewFnRef.current();
    };

    let resizeTimer = null;
    const handleResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(async () => {
        resizeCanvas();
        if (portraitData) {
          try {
            const source = await loadPortraitSource();
            if (!isDisposed) {
              portraitData = buildPortraitParticles(source, viewW, viewH);
              staticCanvas = buildStaticCache(portraitData, dpr);
              clampCamera();
              needsRender = true;
            }
          } catch {
            // ignore resize reload failure
          }
        }
      }, 160);
    };

    window.addEventListener('resize', handleResize);
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerleave', handlePointerLeave);
    window.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('touchstart', handleTouchStart, { passive: true });
    canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
    canvas.addEventListener('dblclick', handleDoubleClick);

    rafId = requestAnimationFrame(renderFrame);
    startExperience();

    return () => {
      isDisposed = true;
      clearTimeout(resizeTimer);
      if (timeline) timeline.kill();
      if (rafId) cancelAnimationFrame(rafId);
      if (musicPlayerRef.current) {
        musicPlayerRef.current.dispose();
        musicPlayerRef.current = null;
      }
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('wheel', handleWheel);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('touchstart', handleTouchStart);
      canvas.removeEventListener('touchmove', handleTouchMove);
      canvas.removeEventListener('dblclick', handleDoubleClick);
    };
  }, []);

  return (
    <main className="stage">
      <div className="yt-audio-host" aria-hidden="true">
        <div ref={ytHostRef} />
      </div>

      <canvas
        ref={canvasRef}
        className="portrait-canvas"
        aria-label="English I Love You typography portrait"
      />

      <div className={`finale-overlay ${isFinale ? 'visible' : ''}`} aria-hidden={!isFinale}>
        <div className="finale-actions">
          <button
            type="button"
            className="ghost-btn"
            onClick={() => replayFnRef.current && replayFnRef.current()}
          >
            Experience Again
          </button>
        </div>
      </div>
    </main>
  );
}
