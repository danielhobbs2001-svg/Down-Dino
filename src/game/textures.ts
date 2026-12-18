import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface ProceduralTextureLibrary {
  bark: PBRTextureSet;
  basalt: PBRTextureSet;
  ruinStone: PBRTextureSet;
  scale: PBRTextureSet;
  fernMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  landingRingMap: THREE.CanvasTexture;
  sparkMap: THREE.CanvasTexture;
  dispose: () => void;
}

// Fast deterministic hash noise for procedural canvas PBR generation
function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number, periodX: number, periodY: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % periodX) + periodX) % periodX;
  const x1 = (x0 + 1) % periodX;
  const y0 = ((yi % periodY) + periodY) % periodY;
  const y1 = (y0 + 1) % periodY;

  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function tileableFbm(u: number, v: number, freqX: number, freqY: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = freqX;
  let fy = freqY;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(u * fx, v * fy, fx, fy, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return sum / norm;
}

function buildNormalFromHeight(height: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = height[y * size + xm];
      const hR = height[y * size + xp];
      const hD = height[ym * size + x];
      const hU = height[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      d[idx] = Math.floor((dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.floor((dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.floor((dz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function generateBarkPBR(size: number, maxAniso: number): PBRTextureSet {
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const diffCtx = diffCanvas.getContext('2d')!;
  const diffImg = diffCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Deep vertical bark furrows + organic moss veins
      const warp = tileableFbm(u, v, 4, 4, 3, 11) * 0.14;
      const ridge = tileableFbm((u + warp + 1) % 1, v, 18, 4, 4, 3);
      const fine = tileableFbm(u, v, 32, 16, 3, 27);
      const mossMask = tileableFbm(u, v, 6, 6, 3, 91);

      const furrow = Math.pow(ridge, 1.35);
      const h = furrow * 0.78 + fine * 0.22;
      height[y * size + x] = h;

      const isMoss = mossMask > 0.62 && h < 0.56 ? Math.min(1, (mossMask - 0.62) * 4.5) : 0;

      // Rich ironwood bark brown with golden-ochre highlights & emerald moss
      let r = 56 + h * 76 + (fine - 0.5) * 18;
      let g = 40 + h * 54 + (fine - 0.5) * 14;
      let b = 27 + h * 34;

      if (isMoss > 0) {
        r = r * (1 - isMoss) + (38 + fine * 28) * isMoss;
        g = g * (1 - isMoss) + (98 + fine * 42) * isMoss;
        b = b * (1 - isMoss) + (42 + fine * 20) * isMoss;
      }

      const idx = (y * size + x) * 4;
      diffImg.data[idx] = Math.max(0, Math.min(255, r));
      diffImg.data[idx + 1] = Math.max(0, Math.min(255, g));
      diffImg.data[idx + 2] = Math.max(0, Math.min(255, b));
      diffImg.data[idx + 3] = 255;

      const rough = Math.floor((0.68 + (1 - h) * 0.26 + isMoss * 0.08) * 255);
      roughImg.data[idx] = rough;
      roughImg.data[idx + 1] = rough;
      roughImg.data[idx + 2] = rough;
      roughImg.data[idx + 3] = 255;
    }
  }
  diffCtx.putImageData(diffImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = buildNormalFromHeight(height, size, 4.2);

  return {
    map: finalizeTexture(diffCanvas, true, maxAniso, 2, 2),
    normalMap: finalizeTexture(normCanvas, false, maxAniso, 2, 2),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAniso, 2, 2),
  };
}

function generateBasaltPBR(size: number, maxAniso: number): PBRTextureSet {
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const diffCtx = diffCanvas.getContext('2d')!;
  const diffImg = diffCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const strata = tileableFbm(u, v, 8, 16, 4, 41);
      const cracks = Math.abs(tileableFbm(u, v, 10, 10, 3, 53) - 0.5) * 2;
      const wetStreak = tileableFbm(u, v, 12, 3, 3, 67);
      const h = strata * 0.68 + Math.min(1, cracks * 1.4) * 0.32;
      height[y * size + x] = h;

      const isWet = wetStreak > 0.5;
      const base = 30 + h * 46;
      const idx = (y * size + x) * 4;
      diffImg.data[idx] = base * 0.86;
      diffImg.data[idx + 1] = base * 0.96;
      diffImg.data[idx + 2] = base * 1.1;
      diffImg.data[idx + 3] = 255;

      // Wet obsidian basalt has glistening low-roughness streaks
      const roughVal = isWet ? 0.16 + h * 0.16 : 0.48 + (1 - h) * 0.32;
      const rByte = Math.floor(Math.min(1, roughVal) * 255);
      roughImg.data[idx] = rByte;
      roughImg.data[idx + 1] = rByte;
      roughImg.data[idx + 2] = rByte;
      roughImg.data[idx + 3] = 255;
    }
  }
  diffCtx.putImageData(diffImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = buildNormalFromHeight(height, size, 3.8);

  return {
    map: finalizeTexture(diffCanvas, true, maxAniso, 2, 2),
    normalMap: finalizeTexture(normCanvas, false, maxAniso, 2, 2),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAniso, 2, 2),
  };
}

function generateRuinStonePBR(size: number, maxAniso: number): PBRTextureSet {
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const diffCtx = diffCanvas.getContext('2d')!;
  const diffImg = diffCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * 6);
    const seamY = Math.min((v * 6) % 1, 1 - ((v * 6) % 1));
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const uShift = (u * 3 + (row % 2) * 0.5) % 1;
      const seamX = Math.min(uShift, 1 - uShift);
      const mortar = Math.min(seamX * 14, seamY * 14, 1);

      const grain = tileableFbm(u, v, 14, 14, 4, 121);
      const moss = tileableFbm(u, v, 7, 7, 3, 137);
      const h = mortar * (0.65 + grain * 0.35);
      height[y * size + x] = h;

      const mossAmt = Math.max(0, Math.min(1, (moss - 0.55) * 3.8 + (1 - mortar) * 0.7));
      let r = 92 + grain * 58;
      let g = 94 + grain * 54;
      let b = 82 + grain * 44;

      r = r * (1 - mossAmt) + 42 * mossAmt;
      g = g * (1 - mossAmt) + 92 * mossAmt;
      b = b * (1 - mossAmt) + 46 * mossAmt;

      const idx = (y * size + x) * 4;
      diffImg.data[idx] = Math.floor(r * (0.45 + 0.55 * mortar));
      diffImg.data[idx + 1] = Math.floor(g * (0.45 + 0.55 * mortar));
      diffImg.data[idx + 2] = Math.floor(b * (0.45 + 0.55 * mortar));
      diffImg.data[idx + 3] = 255;

      const rough = Math.floor((0.72 + (1 - grain) * 0.24) * 255);
      roughImg.data[idx] = rough;
      roughImg.data[idx + 1] = rough;
      roughImg.data[idx + 2] = rough;
      roughImg.data[idx + 3] = 255;
    }
  }
  diffCtx.putImageData(diffImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = buildNormalFromHeight(height, size, 3.6);

  return {
    map: finalizeTexture(diffCanvas, true, maxAniso, 2, 2),
    normalMap: finalizeTexture(normCanvas, false, maxAniso, 2, 2),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAniso, 2, 2),
  };
}

function generateReptilianScalePBR(size: number, maxAniso: number): PBRTextureSet {
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const diffCtx = diffCanvas.getContext('2d')!;
  const diffImg = diffCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  const cols = 22;
  const rows = 22;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const gy = v * rows;
    const row = Math.floor(gy);
    const fy = gy - row;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const gx = u * cols + (row % 2) * 0.5;
      const fx = gx - Math.floor(gx);

      // Pebbled diamond/hexagonal reptilian scale dome
      const dx = (fx - 0.5) * 2.0;
      const dy = (fy - 0.5) * 2.0;
      const dist = Math.sqrt(dx * dx * 1.15 + dy * dy * 0.92);
      const dome = Math.max(0, 1 - dist * dist);
      const micro = tileableFbm(u, v, 24, 24, 2, 77);
      const tigerBand = Math.sin(u * Math.PI * 6 + tileableFbm(u, v, 5, 5, 2, 19) * 3.5) * 0.5 + 0.5;

      const h = Math.pow(dome, 0.72) * 0.85 + micro * 0.15;
      height[y * size + x] = h;

      // Neutral high-value grayscale+subtle warm pattern so material.color tints cleanly
      const lum = 158 + h * 86 - (1 - tigerBand) * 32;
      const idx = (y * size + x) * 4;
      diffImg.data[idx] = Math.max(0, Math.min(255, lum));
      diffImg.data[idx + 1] = Math.max(0, Math.min(255, lum));
      diffImg.data[idx + 2] = Math.max(0, Math.min(255, lum * 0.98));
      diffImg.data[idx + 3] = 255;

      // Raised scale crowns are sleeker, crevices rougher
      const rough = Math.floor((0.36 + (1 - h) * 0.52) * 255);
      roughImg.data[idx] = rough;
      roughImg.data[idx + 1] = rough;
      roughImg.data[idx + 2] = rough;
      roughImg.data[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = buildNormalFromHeight(height, size, 4.5);

  return {
    map: finalizeTexture(diffCanvas, true, maxAniso, 3, 3),
    normalMap: finalizeTexture(normCanvas, false, maxAniso, 3, 3),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAniso, 3, 3),
  };
}

function generateFernTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Central rachis stem
  ctx.strokeStyle = '#386b2c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.98);
  ctx.quadraticCurveTo(size * 0.51, size * 0.5, size * 0.5, size * 0.04);
  ctx.stroke();

  // Paired Tasmanian tree fern pinnae leaflets
  const pairs = 15;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const y = size * (0.92 - t * 0.84);
    const span = size * 0.44 * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92 + 0.14);
    const leafletW = 10 * (1 - t * 0.55);

    for (const dir of [-1, 1]) {
      const grad = ctx.createLinearGradient(size * 0.5, y, size * 0.5 + dir * span, y - 14);
      grad.addColorStop(0, '#2a5f27');
      grad.addColorStop(0.65, '#468a34');
      grad.addColorStop(1, '#79b84a');
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(size * 0.5, y);
      ctx.quadraticCurveTo(
        size * 0.5 + dir * span * 0.55,
        y - leafletW * 1.4,
        size * 0.5 + dir * span,
        y - 12 - t * 6,
      );
      ctx.quadraticCurveTo(
        size * 0.5 + dir * span * 0.5,
        y + leafletW * 0.5,
        size * 0.5,
        y + 3,
      );
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function generateContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function generateLandingRingTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  // Outer crisp landing ring + subtle claw-placement ticks
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.92)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 240, 196, 0.65)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.arc(c, c, c * 0.54, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 4 directional claw markers
  ctx.fillStyle = 'rgba(251, 191, 36, 0.95)';
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    ctx.save();
    ctx.translate(c + Math.cos(ang) * c * 0.78, c + Math.sin(ang) * c * 0.78);
    ctx.rotate(ang);
    ctx.fillRect(-7, -3, 14, 6);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function generateSparkTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 250, 220, 1)');
  grad.addColorStop(0.35, 'rgba(255, 195, 70, 0.8)');
  grad.addColorStop(1, 'rgba(255, 150, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureLibrary(renderer: THREE.WebGLRenderer): ProceduralTextureLibrary {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  // 256px for rapid cold start while remaining ultra-crisp with normal maps + CAS luma sharpening
  const texSize = 256;

  const bark = generateBarkPBR(texSize, maxAniso);
  const basalt = generateBasaltPBR(texSize, maxAniso);
  const ruinStone = generateRuinStonePBR(texSize, maxAniso);
  const scale = generateReptilianScalePBR(texSize, maxAniso);
  const fernMap = generateFernTexture(maxAniso);
  const contactShadowMap = generateContactShadowTexture();
  const landingRingMap = generateLandingRingTexture();
  const sparkMap = generateSparkTexture();

  return {
    bark,
    basalt,
    ruinStone,
    scale,
    fernMap,
    contactShadowMap,
    landingRingMap,
    sparkMap,
    dispose: () => {
      for (const set of [bark, basalt, ruinStone, scale]) {
        set.map.dispose();
        set.normalMap.dispose();
        set.roughnessMap.dispose();
      }
      fernMap.dispose();
      contactShadowMap.dispose();
      landingRingMap.dispose();
      sparkMap.dispose();
    },
  };
}
