import * as THREE from 'three';
import { PILOTS, getPilotById, type PilotId } from '../../shared/gameData';

const pilotTextureCache = new Map<string, THREE.Texture>();
const cockpitTextureCache = new Map<
  string,
  {
    tex: THREE.CanvasTexture | null;
    fallbackTex: THREE.Texture;
    aspect: number;
    ready: boolean;
    listeners: Array<(tex: THREE.Texture, aspect: number) => void>;
  }
>();
const textureLoader = new THREE.TextureLoader();

export function getPilotPortraitTexture(pilotId: PilotId): THREE.Texture {
  const cached = pilotTextureCache.get(pilotId);
  if (cached) return cached;
  const pilot = getPilotById(pilotId);
  const tex = textureLoader.load(pilot.portraitUrl);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  pilotTextureCache.set(pilotId, tex);
  return tex;
}

/**
 * Loads the pilot's real unaltered front or back photo into a fixed-size cockpit
 * CanvasTexture (never resized after GPU upload!) and softly trims ONLY the lower
 * outer chopped shirt corners so it seats naturally inside the 3D flight suit.
 */
export function getPilotCockpitTexture(
  pilotId: PilotId,
  side: 'front' | 'back',
  onReady?: (tex: THREE.Texture, aspect: number) => void,
): { tex: THREE.Texture; aspect: number; ready: boolean } {
  const key = `${pilotId}:${side}`;
  const existing = cockpitTextureCache.get(key);
  if (existing) {
    if (existing.ready && existing.tex) {
      return { tex: existing.tex, aspect: existing.aspect, ready: true };
    }
    if (onReady) {
      existing.listeners.push(onReady);
    }
    return { tex: existing.fallbackTex, aspect: existing.aspect, ready: false };
  }

  // Fallback uses the direct PNG immediately so the pilot is ALWAYS visible from frame 1!
  const pilot = getPilotById(pilotId);
  const url = side === 'front' ? pilot.portraitUrl : pilot.backPortraitUrl;
  const fallbackTex = textureLoader.load(url);
  fallbackTex.colorSpace = THREE.SRGBColorSpace;

  const entry: {
    tex: THREE.CanvasTexture | null;
    fallbackTex: THREE.Texture;
    aspect: number;
    ready: boolean;
    listeners: Array<(tex: THREE.Texture, aspect: number) => void>;
  } = {
    tex: null,
    fallbackTex,
    aspect: 320 / 384,
    ready: false,
    listeners: onReady ? [onReady] : [],
  };
  cockpitTextureCache.set(key, entry);

  const img = new Image();
  img.onload = () => {
    if (entry.ready) return;
    const nw = img.naturalWidth || 256;
    const nh = img.naturalHeight || 300;
    // Focus neatly on head + neck + upper collar while keeping 100% of facial features untouched
    const srcH = Math.round(nh * 0.96);
    const srcW = Math.min(nw, Math.round(nh * 0.86));
    const sx = Math.round((nw - srcW) * 0.5);

    const canvasW = 320;
    const canvasH = 384;
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;

    // Fit drawn portrait proportionally inside fixed 320x384 canvas (NEVER resize canvas after Texture creation!)
    const drawScale = Math.min(canvasW / srcW, canvasH / srcH);
    const drawW = srcW * drawScale;
    const drawH = srcH * drawScale;
    const dx = (canvasW - drawW) * 0.5;
    const dy = canvasH - drawH;

    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvasW, canvasH);
    ctx.drawImage(img, sx, 0, srcW, srcH, dx, dy, drawW, drawH);

    // Softly trim ONLY sharp outer bottom shirt corners so portrait enters SOLIDLY into the 3D cockpit collar (zero floating gap!)
    ctx.globalCompositeOperation = 'destination-in';
    const cx = canvasW * 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(canvasW, 0);
    ctx.lineTo(canvasW, canvasH * 0.78);
    ctx.quadraticCurveTo(canvasW * 0.96, canvasH * 0.99, cx, canvasH);
    ctx.quadraticCurveTo(canvasW * 0.04, canvasH * 0.99, 0, canvasH * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';

    // Create CanvasTexture ONLY AFTER drawing pixels so WebGL uploads the full image cleanly!
    const maskedTex = new THREE.CanvasTexture(canvas);
    maskedTex.colorSpace = THREE.SRGBColorSpace;
    maskedTex.minFilter = THREE.LinearFilter;
    maskedTex.magFilter = THREE.LinearFilter;
    maskedTex.generateMipmaps = false;
    maskedTex.needsUpdate = true;

    entry.tex = maskedTex;
    entry.aspect = canvasW / canvasH;
    entry.ready = true;
    const pending = entry.listeners;
    entry.listeners = [];
    for (const cb of pending) cb(maskedTex, entry.aspect);
  };
  img.src = url;
  return { tex: fallbackTex, aspect: entry.aspect, ready: false };
}

export function preloadAllPilotCockpitTextures(): void {
  for (const pilot of PILOTS) {
    getPilotCockpitTexture(pilot.id, 'front');
    getPilotCockpitTexture(pilot.id, 'back');
  }
}

export function createRunwayTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Asphalt base
  ctx.fillStyle = '#1e2430';
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle asphalt grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 1024;
    const v = 26 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Outer shoulder lines
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(26, 0, 10, 1024);
  ctx.fillRect(476, 0, 10, 1024);

  // Amber side edge glow guide
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(14, 0, 5, 1024);
  ctx.fillRect(493, 0, 5, 1024);

  // Center dashed line
  ctx.fillStyle = '#f8fafc';
  for (let y = 130; y < 900; y += 84) {
    ctx.fillRect(250, y, 12, 48);
  }

  // Threshold piano keys (both ends)
  ctx.fillStyle = '#f8fafc';
  for (let i = 0; i < 8; i++) {
    const x = 58 + i * 52;
    ctx.fillRect(x, 28, 30, 76);
    ctx.fillRect(x, 920, 30, 76);
  }

  // Touchdown rubber streaks
  ctx.fillStyle = 'rgba(10, 12, 16, 0.35)';
  ctx.fillRect(185, 140, 36, 220);
  ctx.fillRect(291, 140, 36, 220);
  ctx.fillRect(185, 650, 36, 220);
  ctx.fillRect(291, 650, 36, 220);

  // Runway number "09"
  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('09', 256, 860);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createTerrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Warm Arabian desert sand tone with subtle coastal stone patches
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#c29b6d');
  grad.addColorStop(0.5, '#b88e5f');
  grad.addColorStop(1, '#c8a378');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Wind-swept dune ripples
  ctx.strokeStyle = 'rgba(255, 238, 210, 0.14)';
  ctx.lineWidth = 3;
  for (let y = 0; y < 512; y += 16) {
    ctx.beginPath();
    for (let x = 0; x <= 512; x += 32) {
      const yy = y + Math.sin(x * 0.03 + y * 0.12) * 5;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(95, 65, 38, 0.12)' : 'rgba(245, 224, 195, 0.12)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCrateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Rich golden Crash-style crate wood/alloy
  const bg = ctx.createRadialGradient(128, 128, 12, 128, 128, 170);
  bg.addColorStop(0, '#fcd34d');
  bg.addColorStop(0.7, '#d97706');
  bg.addColorStop(1, '#92400e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal planks
  ctx.strokeStyle = 'rgba(69, 26, 3, 0.45)';
  ctx.lineWidth = 4;
  for (let y = 44; y < 230; y += 44) {
    ctx.beginPath();
    ctx.moveTo(22, y);
    ctx.lineTo(234, y);
    ctx.stroke();
  }

  // Heavy bevel border frame
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, 234, 234);

  // Inner bright cyan/amber trim
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 208, 208);

  // Corner bolts
  const corners = [
    [32, 32],
    [224, 32],
    [32, 224],
    [224, 224],
  ];
  ctx.fillStyle = '#fde68a';
  corners.forEach(([cx, cy]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fill();
  });

  // Bold "?" question mark in center
  ctx.save();
  ctx.font = '900 156px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#451a03';
  ctx.fillText('?', 133, 142);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('?', 128, 136);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createEarthTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Deep ocean gradient
  const ocean = ctx.createLinearGradient(0, 0, 0, 512);
  ocean.addColorStop(0, '#1e3a8a');
  ocean.addColorStop(0.25, '#0369a1');
  ocean.addColorStop(0.5, '#0284c7');
  ocean.addColorStop(0.75, '#0369a1');
  ocean.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, 1024, 512);

  // Stylized landmass silhouettes (Arabian peninsula, Africa, Eurasia, Americas)
  ctx.fillStyle = '#3f6212';
  const landBlobs = [
    [520, 210, 95, 70],
    [590, 250, 62, 52],
    [480, 300, 88, 95],
    [660, 165, 165, 72],
    [250, 185, 110, 68],
    [300, 315, 65, 92],
    [820, 340, 62, 42],
  ];
  landBlobs.forEach(([x, y, rx, ry]) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // Golden desert belt
  ctx.fillStyle = '#ca8a04';
  ctx.beginPath();
  ctx.ellipse(545, 240, 72, 34, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(475, 255, 58, 28, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Polar ice caps
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, 1024, 24);
  ctx.fillRect(0, 488, 1024, 24);

  // Soft swirling cloud bands
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  for (let i = 0; i < 42; i++) {
    const cx = Math.random() * 1024;
    const cy = 35 + Math.random() * 440;
    const rx = 35 + Math.random() * 85;
    const ry = 8 + Math.random() * 18;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, (Math.random() - 0.5) * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlanetRingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, 'rgba(251, 191, 36, 0)');
  grad.addColorStop(0.18, 'rgba(253, 230, 138, 0.65)');
  grad.addColorStop(0.4, 'rgba(217, 119, 6, 0.3)');
  grad.addColorStop(0.6, 'rgba(254, 243, 199, 0.8)');
  grad.addColorStop(0.82, 'rgba(180, 83, 9, 0.45)');
  grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function createShieldHexTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
  ctx.lineWidth = 2;
  const step = 32;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      ctx.beginPath();
      const ox = (y / step) % 2 === 0 ? 0 : step / 2;
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = x + ox + Math.cos(a) * 14;
        const py = y + Math.sin(a) * 14;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

export function createPropBlurTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Subtle translucent motion-blur ring matching the spinning prop disc
  const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 122);
  grad.addColorStop(0, 'rgba(30, 41, 59, 0.55)');
  grad.addColorStop(0.55, 'rgba(226, 232, 240, 0.22)');
  grad.addColorStop(0.92, 'rgba(255, 255, 255, 0.36)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  // Dynamic blade blur arcs
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate((i * Math.PI * 2) / 3);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.quadraticCurveTo(85, -28, 118, -6);
    ctx.lineTo(118, 8);
    ctx.quadraticCurveTo(85, 24, 0, 14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNebulaSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Clean, deep obsidian cosmos — zero loud cartoon neon clutter
  const base = ctx.createLinearGradient(0, 0, 0, 512);
  base.addColorStop(0, '#02040a');
  base.addColorStop(0.5, '#050914');
  base.addColorStop(1, '#02040a');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle milky-way dust band (very delicate)
  const mw = ctx.createRadialGradient(512, 240, 20, 512, 240, 420);
  mw.addColorStop(0, 'rgba(148, 163, 184, 0.08)');
  mw.addColorStop(0.6, 'rgba(30, 58, 138, 0.05)');
  mw.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mw;
  ctx.fillRect(0, 0, 1024, 512);

  // Crisp realistic stars
  for (let i = 0; i < 820; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 512;
    const rad = Math.random() > 0.94 ? 1.5 : 0.75;
    const alpha = 0.35 + Math.random() * 0.65;
    ctx.fillStyle =
      Math.random() > 0.85
        ? `rgba(186, 230, 253, ${alpha})`
        : Math.random() > 0.75
        ? `rgba(254, 243, 199, ${alpha})`
        : `rgba(255, 255, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlanetBandsTexture(colors: string[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  colors.forEach((col, i) => {
    grad.addColorStop(i / Math.max(1, colors.length - 1), col);
  });
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Delicate horizontal storm swirls
  for (let i = 0; i < 18; i++) {
    const y = (i / 18) * 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, y, 512, 6 + (i % 4) * 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMuzzleFlashTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Soft outer plasma glow
  const glow = ctx.createRadialGradient(c, c, 4, c, c, c);
  glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
  glow.addColorStop(0.22, 'rgba(186, 230, 253, 0.92)');
  glow.addColorStop(0.5, 'rgba(56, 189, 248, 0.45)');
  glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Crisp starburst spikes
  ctx.save();
  ctx.translate(c, c);
  const rays = 8;
  for (let i = 0; i < rays; i++) {
    ctx.rotate((Math.PI * 2) / rays);
    const len = i % 2 === 0 ? c * 0.95 : c * 0.62;
    const width = i % 2 === 0 ? 18 : 11;
    const rg = ctx.createLinearGradient(0, 0, len, 0);
    rg.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    rg.addColorStop(0.45, 'rgba(224, 242, 254, 0.65)');
    rg.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(0, -width * 0.5);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, width * 0.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSmokePuffTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(c, c, 6, c, c, c);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.45, 'rgba(203, 213, 225, 0.48)');
  grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createShockRingTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(c, c, c * 0.58, c, c, c);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  grad.addColorStop(0.48, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.75, 'rgba(251, 191, 36, 0.42)');
  grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c, c, c, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
