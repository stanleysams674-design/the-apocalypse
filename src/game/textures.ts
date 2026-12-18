import * as THREE from 'three';
import { CharacterDefinition } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

// Converts a grayscale height canvas into a true tangent-space RGB normal map
function heightCanvasToNormalCanvas(src: HTMLCanvasElement, strength = 2.2): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const sCtx = src.getContext('2d')!;
  const srcData = sCtx.getImageData(0, 0, w, h).data;

  const [out, oCtx] = makeCanvas(w, h);
  const outImg = oCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    const idx = (wy * w + wx) * 4;
    return (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  oCtx.putImageData(outImg, 0, 0);
  return out;
}

function shadeHex(hex: string, factor: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(factor);
  return `#${c.getHexString()}`;
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const a = new THREE.Color(hexA);
  const b = new THREE.Color(hexB);
  a.lerp(b, t);
  return `#${a.getHexString()}`;
}

export interface FaceTextureOptions {
  characterId?: string;
  skinColor: string;
  gender: 'male' | 'female';
  hairColor: string;
  isZombie?: boolean;
  eyeColor?: string;
  facialHair?: 'none' | 'stubble' | 'beard' | 'mature_stubble';
  ageLines?: boolean;
  faceShape?: string;
  zombieTier?: 'normal' | 'fast' | 'strong' | 'armoured' | 'special' | 'bloater' | 'boss';
}

const faceTextureCache = new Map<string, THREE.CanvasTexture>();
const limbSkinTextureCache = new Map<string, THREE.CanvasTexture>();
let sharedFaceRoughnessTex: THREE.CanvasTexture | null = null;

/**
 * Generates a linear facial dermal roughness map simulating realistic human T-zone oiliness
 * (forehead, nose bridge, lips & upper cheeks catch softer specular daylight; outer cheeks/jaw stay matte).
 */
export function getOrCreateFaceRoughnessTexture(): THREE.CanvasTexture {
  if (sharedFaceRoughnessTex) return sharedFaceRoughnessTex;
  const w = 512;
  const h = 256;
  const [c, ctx] = makeCanvas(w, h);

  // Matte dermal base (~0.62 roughness -> rgb 158)
  ctx.fillStyle = 'rgb(160,160,160)';
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const paintGlossZone = (x: number, y: number, rx: number, ry: number, value: number, alpha: number) => {
    const g = ctx.createRadialGradient(x, y, 2, x, y, Math.max(rx, ry));
    g.addColorStop(0, `rgba(${value},${value},${value},${alpha})`);
    g.addColorStop(1, `rgba(${value},${value},${value},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };

  // Forehead soft sheen
  paintGlossZone(cx, h * 0.32, 48, 22, 110, 0.72);
  // Nose bridge & tip natural sebum highlight
  paintGlossZone(cx, h * 0.51, 13, 30, 92, 0.85);
  // Cheekbone highlights
  paintGlossZone(cx - 34, h * 0.55, 22, 15, 116, 0.65);
  paintGlossZone(cx + 34, h * 0.55, 22, 15, 116, 0.65);
  // Wet cornea / eyelid area
  paintGlossZone(cx - 26, h * 0.455, 13, 8, 56, 0.85);
  paintGlossZone(cx + 26, h * 0.455, 13, 8, 56, 0.85);
  // Natural lip moisture sheen
  paintGlossZone(cx, h * 0.695, 19, 8, 76, 0.9);
  // Chin subtle highlight
  paintGlossZone(cx, h * 0.80, 14, 9, 118, 0.55);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  sharedFaceRoughnessTex = tex;
  return tex;
}

/**
 * Generates an organic subtle skin albedo map for bare neck/arms/hands/legs so skin never looks flat or plastic.
 */
export function getOrCreateSkinTexture(skinColor: string, isZombie = false): THREE.CanvasTexture {
  const key = `v3_${skinColor}_${isZombie ? 'z' : 'h'}`;
  const cached = limbSkinTextureCache.get(key);
  if (cached) return cached;

  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const warmSubsurface = mixHex(skinColor, isZombie ? '#3c4538' : '#c65845', isZombie ? 0.16 : 0.16);
  const warmOchre = mixHex(skinColor, isZombie ? '#4f543a' : '#d6a468', isZombie ? 0.1 : 0.08);
  const coolShadow = shadeHex(skinColor, isZombie ? 0.72 : 0.88);
  const hiTone = mixHex(skinColor, '#fff4ea', isZombie ? 0.04 : 0.12);

  ctx.fillStyle = skinColor;
  ctx.fillRect(0, 0, size, size);

  let seed = 9187;
  for (let i = 0; i < key.length; i++) {
    seed = (seed * 33 + key.charCodeAt(i)) >>> 0;
  }
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Soft organic subsurface hemoglobin blotches & warm/cool dermal mottling
  for (let i = 0; i < 64; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 16 + rand() * 44;
    const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
    const tint = i % 4 === 0 ? warmSubsurface : i % 4 === 1 ? coolShadow : i % 4 === 2 ? warmOchre : hiTone;
    g.addColorStop(0, tint);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = isZombie ? 0.16 : 0.09;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine natural skin pores & faint freckles
  const speckCount = isZombie ? 1000 : 760;
  for (let i = 0; i < speckCount; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    ctx.globalAlpha = isZombie ? 0.11 : 0.04;
    ctx.fillStyle = i % 2 === 0 ? shadeHex(skinColor, 0.74) : hiTone;
    ctx.fillRect(sx, sy, 1.5, 1.5);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  limbSkinTextureCache.set(key, tex);
  return tex;
}

/**
 * Paints a high-resolution (1024x512) photorealistic human or undead face mapped to a sculpted head mesh
 * rotated by -PI/2 on Y (so UV center u=0.5 aligns directly with +Z front face).
 */
export function getOrCreateFaceTexture(opts: FaceTextureOptions): THREE.CanvasTexture {
  const key = `v3_${opts.characterId || ''}_${opts.skinColor}_${opts.gender}_${opts.hairColor}_${Boolean(opts.isZombie)}_${opts.eyeColor || ''}_${opts.facialHair || 'none'}_${Boolean(opts.ageLines)}_${opts.faceShape || ''}_${opts.zombieTier || ''}`;
  const cached = faceTextureCache.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);

  const baseSkin = opts.skinColor;
  const shadowSkin = shadeHex(baseSkin, opts.isZombie ? 0.44 : 0.72);
  const midShadow = shadeHex(baseSkin, opts.isZombie ? 0.62 : 0.85);
  const warmBlush = mixHex(baseSkin, opts.isZombie ? '#4b2d2c' : '#c44d3e', opts.isZombie ? 0.25 : 0.26);
  const goldenZone = mixHex(baseSkin, '#d9aa6c', 0.14);
  const coolJawZone = mixHex(baseSkin, '#5a6370', opts.gender === 'male' ? 0.12 : 0.06);
  const highlightSkin = mixHex(baseSkin, '#fff5ec', opts.isZombie ? 0.05 : 0.2);

  ctx.fillStyle = baseSkin;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical cranial AO & jawline ambient shadow
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0, shadowSkin);
  vGrad.addColorStop(0.22, baseSkin);
  vGrad.addColorStop(0.76, baseSkin);
  vGrad.addColorStop(0.92, midShadow);
  vGrad.addColorStop(1, shadowSkin);
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  let seed = 1337;
  for (let i = 0; i < key.length; i++) {
    seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
  }
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Multi-zone natural subsurface skin variation (warm blood-flow areas + subtle undertone)
  for (let i = 0; i < 42; i++) {
    const px = w * 0.2 + rand() * (w * 0.6);
    const py = h * 0.15 + rand() * (h * 0.7);
    const rad = 24 + rand() * 58;
    const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, i % 2 === 0 ? warmBlush : midShadow);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = opts.isZombie ? 0.14 : 0.07;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine natural skin micro-pores (subtle, non-noisy)
  const poreCount = opts.isZombie ? 4600 : opts.faceShape === 'youthful' ? 1200 : 2100;
  for (let i = 0; i < poreCount; i++) {
    const px = rand() * w;
    const py = rand() * h;
    ctx.globalAlpha = opts.isZombie ? 0.14 : 0.032;
    ctx.fillStyle = i % 2 === 0 ? '#180f0a' : '#fff2e6';
    ctx.fillRect(px, py, 1.8, 1.8);
  }
  ctx.globalAlpha = 1;

  const cx = w * 0.5;
  const eyeY = opts.faceShape === 'youthful' ? h * 0.464 : h * 0.452;
  const eyeOffsetX = opts.faceShape === 'broad' ? 56 : opts.faceShape === 'youthful' ? 49 : 52;

  // Classic portrait 3-zone human skin color theory (golden forehead -> warm rosy mid-face -> cooler jaw undertone)
  if (!opts.isZombie) {
    const fZone = ctx.createRadialGradient(cx, h * 0.31, 14, cx, h * 0.31, 130);
    fZone.addColorStop(0, goldenZone);
    fZone.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = fZone;
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.31, 135, 58, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle rosy capillary glow across nose tip & mid-face bridge
    const noseGlow = ctx.createRadialGradient(cx, h * 0.56, 6, cx, h * 0.56, 48);
    noseGlow.addColorStop(0, warmBlush);
    noseGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = noseGlow;
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.56, 46, 30, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cooler subtle lower-jaw / chin undertone
    const jZone = ctx.createRadialGradient(cx, h * 0.79, 12, cx, h * 0.79, 118);
    jZone.addColorStop(0, coolJawZone);
    jZone.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = opts.gender === 'male' ? 0.2 : 0.1;
    ctx.fillStyle = jZone;
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.79, 110, 56, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Forehead, nose-bridge & cheekbone soft light + warm dermal flush
  const browLight = ctx.createRadialGradient(cx, h * 0.34, 8, cx, h * 0.34, 88);
  browLight.addColorStop(0, highlightSkin);
  browLight.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = opts.isZombie ? 0.14 : 0.34;
  ctx.fillStyle = browLight;
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.34, 92, 42, 0, 0, Math.PI * 2);
  ctx.fill();

  const cheekSpread = opts.faceShape === 'round' || opts.faceShape === 'broad' ? 76 : 68;
  [-cheekSpread, cheekSpread].forEach((ox) => {
    const cheek = ctx.createRadialGradient(cx + ox, h * 0.565, 6, cx + ox, h * 0.565, 58);
    cheek.addColorStop(
      0,
      opts.isZombie
        ? '#352b2a'
        : opts.gender === 'female'
          ? mixHex(warmBlush, '#c45b5a', 0.3)
          : warmBlush
    );
    cheek.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = opts.isZombie ? 0.28 : 0.38;
    ctx.fillStyle = cheek;
    ctx.beginPath();
    ctx.ellipse(cx + ox, h * 0.565, 56, 40, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle upper cheekbone daylight catch
    if (!opts.isZombie) {
      const zHi = ctx.createRadialGradient(cx + ox * 0.96, h * 0.52, 4, cx + ox * 0.96, h * 0.52, 34);
      zHi.addColorStop(0, highlightSkin);
      zHi.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = zHi;
      ctx.beginPath();
      ctx.ellipse(cx + ox * 0.96, h * 0.52, 34, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Subtle natural temple, hollow cheek & sub-jaw contour shadows
  [-132, 132].forEach((tx) => {
    const temple = ctx.createRadialGradient(cx + tx, h * 0.48, 8, cx + tx, h * 0.48, 74);
    temple.addColorStop(0, shadowSkin);
    temple.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = temple;
    ctx.beginPath();
    ctx.ellipse(cx + tx, h * 0.48, 60, 88, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  // Subtle mature expression lines & crow's feet (Lewis)
  if (!opts.isZombie && opts.ageLines) {
    ctx.strokeStyle = shadowSkin;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 2.0;
    for (let l = 0; l < 2; l++) {
      ctx.beginPath();
      ctx.moveTo(cx - 56, h * (0.305 + l * 0.032));
      ctx.quadraticCurveTo(cx, h * (0.298 + l * 0.032), cx + 56, h * (0.305 + l * 0.032));
      ctx.stroke();
    }
    [-1, 1].forEach((s) => {
      ctx.beginPath();
      ctx.moveTo(cx + s * (eyeOffsetX + 26), eyeY + 2);
      ctx.lineTo(cx + s * (eyeOffsetX + 42), eyeY - 6);
      ctx.moveTo(cx + s * (eyeOffsetX + 26), eyeY + 7);
      ctx.lineTo(cx + s * (eyeOffsetX + 40), eyeY + 12);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  // Zombie sunken cheek hollows & necrotic veins
  if (opts.isZombie) {
    const isBossOrSpecial =
      opts.zombieTier === 'boss' || opts.zombieTier === 'special' || opts.zombieTier === 'bloater';
    [-68, 68].forEach((ox) => {
      const hollow = ctx.createRadialGradient(cx + ox, h * 0.62, 4, cx + ox, h * 0.62, 50);
      hollow.addColorStop(0, 'rgba(18, 14, 16, 0.8)');
      hollow.addColorStop(1, 'rgba(18, 14, 16, 0)');
      ctx.fillStyle = hollow;
      ctx.beginPath();
      ctx.ellipse(cx + ox, h * 0.62, 46, 54, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.strokeStyle = isBossOrSpecial
      ? opts.zombieTier === 'boss'
        ? 'rgba(120, 20, 20, 0.66)'
        : opts.zombieTier === 'bloater'
          ? 'rgba(145, 130, 24, 0.64)'
          : 'rgba(18, 120, 110, 0.6)'
      : 'rgba(28, 18, 22, 0.54)';
    ctx.lineWidth = isBossOrSpecial ? 3.2 : 2.2;
    for (let v = 0; v < (isBossOrSpecial ? 16 : 10); v++) {
      let vx = cx + (rand() - 0.5) * 230;
      let vy = h * 0.24 + rand() * (h * 0.52);
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      for (let s = 0; s < 4; s++) {
        vx += (rand() - 0.5) * 32;
        vy += 12 + rand() * 18;
        ctx.lineTo(vx, vy);
      }
      ctx.stroke();
    }
  }

  // Deep soft orbital socket & tear-trough shading
  [-eyeOffsetX, eyeOffsetX].forEach((ox) => {
    const sock = ctx.createRadialGradient(cx + ox, eyeY + 3, 6, cx + ox, eyeY + 3, 42);
    sock.addColorStop(0, opts.isZombie ? 'rgba(12, 10, 14, 0.9)' : 'rgba(28, 16, 12, 0.26)');
    sock.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sock;
    ctx.beginPath();
    ctx.ellipse(cx + ox, eyeY + 3, 42, 28, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // Realistic Proportioned Human Eyes (subtle almond aperture, natural warm sclera, limbal ring iris, feathered lashes)
  const eyeWidth = opts.gender === 'female' ? 22.5 : 21.5;
  const eyeOpenH = opts.faceShape === 'youthful' ? 16.5 : opts.gender === 'female' ? 15.2 : 13.8;
  const irisPalette: Record<string, string> = {
    swisha: '#2c1b10',
    victor: '#4d321c',
    vincent: '#35505e',
    maryjane: '#5a341c',
    shiesty: '#241710',
    patrice: '#21140d',
    pranyx: '#382214',
    mk: '#4b5a3c',
    lewis: '#445363',
    abigail: '#3e2315',
    samantha: '#341f12',
  };

  [-1, 1].forEach((side) => {
    const ex = cx + side * eyeOffsetX;
    const innerX = ex - side * eyeWidth;
    const outerX = ex + side * eyeWidth;

    // Soft eyelid shadow halo around socket (replaces harsh cartoon outline)
    const lidHalo = ctx.createRadialGradient(ex, eyeY, eyeWidth * 0.45, ex, eyeY, eyeWidth * 1.32);
    lidHalo.addColorStop(0, 'rgba(22, 12, 10, 0.28)');
    lidHalo.addColorStop(1, 'rgba(22, 12, 10, 0)');
    ctx.fillStyle = lidHalo;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeWidth * 1.28, eyeOpenH * 1.35, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(innerX, eyeY + 0.8);
    ctx.quadraticCurveTo(ex, eyeY - eyeOpenH, outerX, eyeY);
    ctx.quadraticCurveTo(ex, eyeY + eyeOpenH * 0.72, innerX, eyeY + 0.8);
    ctx.closePath();

    // Natural sclera gradient (warmer & subtly shaded at corners, never flat paper white)
    const scleraGrad = ctx.createRadialGradient(ex, eyeY, 4, ex, eyeY, eyeWidth);
    scleraGrad.addColorStop(0, opts.isZombie ? '#8c836c' : '#ebe5dc');
    scleraGrad.addColorStop(0.75, opts.isZombie ? '#6e6652' : '#d8cec4');
    scleraGrad.addColorStop(1, opts.isZombie ? '#4a3f34' : '#b89f96');
    ctx.fillStyle = scleraGrad;
    ctx.fill();
    ctx.clip();

    // Pinkish inner caruncle corner
    if (!opts.isZombie) {
      ctx.fillStyle = 'rgba(175, 92, 86, 0.45)';
      ctx.beginPath();
      ctx.arc(innerX, eyeY + 0.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    const irisColor = opts.isZombie
      ? opts.eyeColor || '#eab308'
      : (opts.characterId && irisPalette[opts.characterId]) || '#3a2618';
    const irisRadius = opts.faceShape === 'youthful' ? 10.6 : 9.8;
    const irisGrad = ctx.createRadialGradient(ex, eyeY, 2.5, ex, eyeY, irisRadius);
    irisGrad.addColorStop(0, shadeHex(irisColor, 1.38));
    irisGrad.addColorStop(0.45, irisColor);
    irisGrad.addColorStop(0.84, shadeHex(irisColor, 0.52));
    irisGrad.addColorStop(1, opts.isZombie ? '#241005' : '#0f0906');
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(ex, eyeY, irisRadius, 0, Math.PI * 2);
    ctx.fill();

    // Fine iris radial fibers
    ctx.strokeStyle = opts.isZombie ? 'rgba(255,210,120,0.2)' : 'rgba(255,235,205,0.14)';
    ctx.lineWidth = 1.0;
    for (let f = 0; f < 16; f++) {
      const ang = (f / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(ang) * 4.2, eyeY + Math.sin(ang) * 4.2);
      ctx.lineTo(ex + Math.cos(ang) * (irisRadius - 1.2), eyeY + Math.sin(ang) * (irisRadius - 1.2));
      ctx.stroke();
    }

    // Pupil
    ctx.fillStyle = opts.isZombie ? '#180c08' : '#060608';
    ctx.beginPath();
    ctx.arc(ex, eyeY, opts.isZombie ? 3.5 : 4.6, 0, Math.PI * 2);
    ctx.fill();

    // Soft upper-eyelid ambient shadow gradient across top of eyeball
    const lidShade = ctx.createLinearGradient(0, eyeY - eyeOpenH, 0, eyeY - 1);
    lidShade.addColorStop(0, 'rgba(14, 9, 8, 0.52)');
    lidShade.addColorStop(1, 'rgba(14, 9, 8, 0)');
    ctx.fillStyle = lidShade;
    ctx.fillRect(ex - eyeWidth, eyeY - eyeOpenH, eyeWidth * 2, eyeOpenH);

    // Subtle corneal catchlights
    ctx.fillStyle = opts.isZombie ? 'rgba(255,230,190,0.42)' : 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.arc(ex - 3.2, eyeY - 3.0, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.arc(ex + 2.8, eyeY + 2.2, 1.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Soft feathered lash margin (natural anatomical upper lid, zero comic ink stroke)
    ctx.strokeStyle = opts.isZombie ? 'rgba(20, 14, 16, 0.72)' : 'rgba(24, 15, 12, 0.68)';
    ctx.lineWidth = opts.gender === 'female' ? 2.8 : 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(innerX, eyeY + 0.8);
    ctx.quadraticCurveTo(ex, eyeY - eyeOpenH - 0.5, outerX + side * (opts.gender === 'female' ? 2 : 0.5), eyeY + 0.2);
    ctx.stroke();

    // Soft upper eyelid fold shadow
    ctx.strokeStyle = shadowSkin;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ex - 20, eyeY - 11);
    ctx.quadraticCurveTo(ex, eyeY - 22, ex + 20, eyeY - 11);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Natural feathered eyebrow (soft brow shadow + fine hair strokes instead of flat solid bar)
    const browColor = opts.isZombie ? '#24211d' : opts.hairColor;
    const browBaseY = eyeY - (opts.isZombie ? 19 : 24);
    const browArchY =
      eyeY +
      (opts.isZombie
        ? -21
        : opts.gender === 'female'
          ? -33
          : opts.characterId === 'vincent'
            ? -31
            : -28.5);
    ctx.strokeStyle = browColor;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = opts.gender === 'female' ? 4.4 : 7.0;
    ctx.beginPath();
    ctx.moveTo(ex - side * 24, browBaseY);
    ctx.quadraticCurveTo(ex, browArchY, ex + side * 24, eyeY - 26);
    ctx.stroke();

    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 1.25;
    const hairCount = 26;
    for (let hIdx = 0; hIdx < hairCount; hIdx++) {
      const t = hIdx / (hairCount - 1);
      const bx = (1 - t) * (ex - side * 24) + t * (ex + side * 24);
      const by = (1 - t) * (1 - t) * browBaseY + 2 * (1 - t) * t * browArchY + t * t * (eyeY - 26);
      const thick = (opts.gender === 'female' ? 3.2 : 5.4) * Math.sin(Math.pow(t, 0.75) * Math.PI * 0.92 + 0.12);
      ctx.beginPath();
      ctx.moveTo(bx, by + thick * 0.5);
      ctx.lineTo(bx + side * 3.5, by - thick * 0.6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });

  // Soft anatomical nose bridge highlight + sculpted nostril shadows (works seamlessly with 3D sculpted nose!)
  const noseHi = ctx.createLinearGradient(cx, eyeY + 4, cx, h * 0.59);
  noseHi.addColorStop(0, highlightSkin);
  noseHi.addColorStop(0.8, highlightSkin);
  noseHi.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.strokeStyle = noseHi;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = opts.gender === 'female' ? 6.5 : 8.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, eyeY + 4);
  ctx.lineTo(cx, h * 0.58);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Soft sub-nasal shadow & nostrils
  const subNose = ctx.createRadialGradient(cx, h * 0.605, 4, cx, h * 0.605, 24);
  subNose.addColorStop(0, 'rgba(20, 10, 8, 0.34)');
  subNose.addColorStop(1, 'rgba(20, 10, 8, 0)');
  ctx.fillStyle = subNose;
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.605, 24, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  const nostrilSpan = opts.faceShape === 'broad' ? 13 : opts.gender === 'female' ? 9.5 : 11;
  ctx.fillStyle = 'rgba(18, 9, 7, 0.62)';
  ctx.beginPath();
  ctx.ellipse(cx - nostrilSpan, h * 0.602, 5.2, 3.0, 0.25, 0, Math.PI * 2);
  ctx.ellipse(cx + nostrilSpan, h * 0.602, 5.2, 3.0, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Soft philtrum dimple & subtle feathered nasolabial shadows (never hard inked lines!)
  if (!opts.isZombie) {
    ctx.fillStyle = midShadow;
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.642, 5.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.strokeStyle = midShadow;
  ctx.globalAlpha = opts.ageLines ? 0.32 : opts.faceShape === 'youthful' ? 0.1 : 0.18;
  ctx.lineWidth = opts.ageLines ? 3.2 : 2.2;
  [-1, 1].forEach((side) => {
    ctx.beginPath();
    ctx.moveTo(cx + side * 20, h * 0.59);
    ctx.quadraticCurveTo(cx + side * 35, h * 0.66, cx + side * 32, h * 0.725);
    ctx.stroke();
  });
  ctx.globalAlpha = 1;

  // Facial hair / stubble tailored by character
  if (!opts.isZombie && opts.gender === 'male' && opts.facialHair && opts.facialHair !== 'none') {
    const isFullBeard = opts.facialHair === 'beard';
    const isMature = opts.facialHair === 'mature_stubble';
    const beardGrad = ctx.createRadialGradient(cx, h * 0.78, 12, cx, h * 0.78, isFullBeard ? 94 : 84);
    beardGrad.addColorStop(0, opts.hairColor);
    beardGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = isFullBeard ? 0.42 : isMature ? 0.22 : 0.16;
    ctx.fillStyle = beardGrad;
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.78, isFullBeard ? 90 : 80, isFullBeard ? 58 : 48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = isFullBeard ? 0.48 : 0.26;
    for (let i = 0; i < (isFullBeard ? 1500 : 900); i++) {
      const a = rand() * Math.PI * 2;
      const rx = Math.cos(a) * rand() * 88;
      const ry = Math.sin(a) * rand() * 54;
      ctx.fillStyle = isMature && i % 5 === 0 ? '#9ca3af' : opts.hairColor;
      ctx.fillRect(cx + rx, h * 0.76 + ry, 2.0, 2.2);
    }
    ctx.globalAlpha = 1;
  }

  // Natural Realistic Lips (feathered skin-blended tone + subtle lower-lip moisture highlight)
  const mouthY = h * 0.695;
  if (opts.isZombie) {
    const mouthW = opts.zombieTier === 'boss' || opts.zombieTier === 'bloater' ? 50 : 42;
    const mouthH = opts.zombieTier === 'boss' || opts.zombieTier === 'bloater' ? 24 : 19;
    ctx.fillStyle = '#18080a';
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 3, mouthW, mouthH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#bfb496';
    for (let t = -3; t <= 3; t++) {
      ctx.fillRect(cx + t * 9.5 - 3.0, mouthY - 10, 6.0, 9.0);
      ctx.fillRect(cx + t * 9.0 - 2.6, mouthY + 6.5, 5.2, 7.8);
    }
    ctx.strokeStyle = '#361d1f';
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 3, mouthW + 2, mouthH + 1, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const lipTint =
      opts.characterId === 'abigail'
        ? '#7d202e'
        : opts.characterId === 'maryjane'
          ? '#8f333a'
          : opts.gender === 'female'
            ? '#8a3f44'
            : '#6d3c36';
    const lipBase = mixHex(baseSkin, lipTint, opts.gender === 'female' ? 0.42 : 0.28);
    const lipUpper = shadeHex(lipBase, 0.84);
    const lipW = opts.gender === 'female' ? 32 : 34;

    ctx.globalAlpha = 0.86;
    ctx.fillStyle = lipUpper;
    ctx.beginPath();
    ctx.moveTo(cx - lipW, mouthY);
    ctx.quadraticCurveTo(cx - 14, mouthY - 11, cx, mouthY - 5.5);
    ctx.quadraticCurveTo(cx + 14, mouthY - 11, cx + lipW, mouthY);
    ctx.quadraticCurveTo(cx, mouthY + 2.5, cx - lipW, mouthY);
    ctx.fill();

    const lipGrad = ctx.createLinearGradient(0, mouthY, 0, mouthY + 18);
    lipGrad.addColorStop(0, lipBase);
    lipGrad.addColorStop(0.75, mixHex(lipBase, baseSkin, 0.35));
    lipGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lipGrad;
    ctx.beginPath();
    ctx.moveTo(cx - (lipW - 2), mouthY);
    ctx.quadraticCurveTo(cx, mouthY + (opts.gender === 'female' ? 18 : 15), cx + (lipW - 2), mouthY);
    ctx.quadraticCurveTo(cx, mouthY + 2.5, cx - (lipW - 2), mouthY);
    ctx.fill();

    // Soft natural lip parting shadow
    ctx.strokeStyle = 'rgba(20, 8, 6, 0.44)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(cx - lipW + 2, mouthY);
    ctx.quadraticCurveTo(cx, mouthY + 2.5, cx + lipW - 2, mouthY);
    ctx.stroke();

    // Soft lower-lip specular sheen & chin highlight
    ctx.fillStyle = highlightSkin;
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 6.5, 11, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.8, 26, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  faceTextureCache.set(key, tex);
  return tex;
}

const portraitDataUrlCache = new Map<string, string>();

/**
 * Generates a realistic, golden-hour lit portrait avatar data URL for any of the 11 survivors
 * matching their exact build, gender, hairstyle, facial hair, glasses, and outfit collar.
 */
export function getCharacterPortraitDataUrl(char: CharacterDefinition): string {
  const cached = portraitDataUrlCache.get(char.id);
  if (cached) return cached;

  const size = 96;
  const [c, ctx] = makeCanvas(size, size);

  // Atmospheric dark apocalyptic backdrop with warm golden rim glow
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#1e242c');
  bg.addColorStop(0.55, '#17191d');
  bg.addColorStop(1, '#3d2616');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const rim = ctx.createRadialGradient(size * 0.75, size * 0.42, 4, size * 0.72, size * 0.42, 48);
  rim.addColorStop(0, 'rgba(245, 158, 66, 0.42)');
  rim.addColorStop(1, 'rgba(245, 158, 66, 0)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, size, size);

  const outfit = char.outfitPresets[0];
  const skin = char.skinColor;
  const skinShadow = shadeHex(skin, 0.65);
  const skinHi = mixHex(skin, '#ffd9b3', 0.28);
  const ap = char.appearanceProfile;

  const isHeavyBuild =
    char.build === 'heavy_muscular' ||
    char.build === 'muscular' ||
    char.build === 'overweight' ||
    char.build === 'mature_overweight';
  const shoulderW =
    char.build === 'heavy_muscular'
      ? 48
      : char.build === 'muscular' || char.build === 'overweight' || char.build === 'mature_overweight'
        ? 45
        : char.gender === 'female'
          ? 36
          : 41;

  // Shoulders & character-accurate collar
  ctx.fillStyle = outfit.torso;
  ctx.beginPath();
  ctx.ellipse(48, 99, shoulderW, 27, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  if (ap?.signatureOutfitDetail === 'business_suit') {
    // White dress shirt & loosened crimson tie for Lewis
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(39, 76);
    ctx.lineTo(57, 76);
    ctx.lineTo(48, 96);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(45.5, 80, 5, 16);
  } else {
    ctx.strokeStyle = outfit.accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(26, 78);
    ctx.lineTo(44, 96);
    ctx.moveTo(70, 78);
    ctx.lineTo(52, 96);
    ctx.stroke();
  }

  // Neck width matching build
  const neckW = isHeavyBuild ? 21 : char.gender === 'female' ? 14 : 17;
  ctx.fillStyle = skinShadow;
  ctx.fillRect(48 - neckW / 2, 60, neckW, 19);

  // Back hair layer for long hairstyles
  ctx.fillStyle = char.hairColor;
  if (
    char.defaultHair === 'braids' ||
    char.defaultHair === 'locs' ||
    char.defaultHair === 'wavy' ||
    char.defaultHair === 'bob' ||
    char.defaultHair === 'ponytail'
  ) {
    ctx.beginPath();
    ctx.ellipse(48, 50, 29, 31, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (char.defaultHair === 'bun') {
    ctx.beginPath();
    ctx.arc(48, 15, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distinct per-character head oval width
  const faceW =
    ap?.faceShape === 'round' || ap?.faceShape === 'broad' || ap?.faceShape === 'round_square'
      ? 22.5
      : ap?.faceShape === 'square'
        ? 21
        : ap?.faceShape === 'youthful'
          ? 18
          : char.gender === 'female'
            ? 18.5
            : 19.5;
  const faceH = ap?.faceShape === 'youthful' ? 22.5 : 24.5;

  const faceGrad = ctx.createLinearGradient(28, 22, 68, 64);
  faceGrad.addColorStop(0, skinShadow);
  faceGrad.addColorStop(0.55, skin);
  faceGrad.addColorStop(1, skinHi);
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.ellipse(48, 45, faceW, faceH, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ears
  ctx.fillStyle = skinShadow;
  ctx.beginPath();
  ctx.ellipse(48 - faceW - 1, 46, 3.2, 5.5, 0, 0, Math.PI * 2);
  ctx.ellipse(48 + faceW + 1, 46, 3.2, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hair crown / bangs / cap
  ctx.fillStyle = char.hairColor;
  if (char.defaultHair === 'afro') {
    ctx.beginPath();
    ctx.arc(48, 30, 25, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fill();
  } else if (char.defaultHair === 'spiky') {
    ctx.beginPath();
    ctx.moveTo(30, 28);
    ctx.lineTo(36, 14);
    ctx.lineTo(43, 21);
    ctx.lineTo(49, 12);
    ctx.lineTo(55, 21);
    ctx.lineTo(62, 15);
    ctx.lineTo(66, 28);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(48, 26, faceW + 2, 13.5, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(48 - faceW, 24, 4, 13);
    ctx.fillRect(48 + faceW - 4, 24, 4, 13);
  }

  if (char.defaultAccessory === 'cap') {
    ctx.fillStyle = outfit.accent;
    ctx.beginPath();
    ctx.ellipse(48, 24, faceW + 2, 11, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shadeHex(outfit.accent, 0.72);
    ctx.fillRect(26, 23, 44, 4.5);
  } else if (char.defaultAccessory === 'headband') {
    ctx.fillStyle = outfit.accent;
    ctx.fillRect(28, 26, 40, 4.5);
  }

  // Brows & realistic eyes
  ctx.strokeStyle = char.hairColor;
  ctx.lineWidth = char.gender === 'female' ? 1.8 : 2.6;
  ctx.beginPath();
  ctx.moveTo(35, 39);
  ctx.quadraticCurveTo(40, 36.8, 45, 39.5);
  ctx.moveTo(51, 39.5);
  ctx.quadraticCurveTo(56, 36.8, 61, 39);
  ctx.stroke();

  [40, 56].forEach((ex) => {
    ctx.fillStyle = '#e5e0d8';
    ctx.beginPath();
    ctx.ellipse(ex, 43.5, 3.8, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1410';
    ctx.beginPath();
    ctx.arc(ex, 43.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ex - 1, 42.4, 1, 1);
  });

  // Nose bridge + nostrils
  ctx.strokeStyle = skinShadow;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(48, 43);
  ctx.lineTo(47, 51);
  ctx.lineTo(50, 51.5);
  ctx.stroke();

  // Facial hair matching appearanceProfile
  if (char.gender === 'male' && ap && ap.facialHair !== 'none') {
    ctx.fillStyle =
      ap.facialHair === 'beard'
        ? 'rgba(18, 14, 12, 0.45)'
        : ap.facialHair === 'mature_stubble'
          ? 'rgba(72, 72, 78, 0.36)'
          : 'rgba(18, 14, 12, 0.24)';
    ctx.beginPath();
    ctx.ellipse(48, 60, faceW * 0.78, 10, 0, 0, Math.PI);
    ctx.fill();
  }

  // Lips
  ctx.fillStyle =
    char.gender === 'female' ? mixHex(skin, '#8c343c', 0.52) : mixHex(skin, '#5f322c', 0.4);
  ctx.beginPath();
  ctx.ellipse(48, 57, 6.2, 2.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glasses (Vincent), Sunglasses (Shiesty/Abigail), or Optic Visor (Prany X)
  if (ap?.glasses) {
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(33.5, 40, 12.5, 7);
    ctx.strokeRect(50, 40, 12.5, 7);
    ctx.beginPath();
    ctx.moveTo(46, 43.5);
    ctx.lineTo(50, 43.5);
    ctx.stroke();
  } else if (char.defaultAccessory === 'sunglasses') {
    ctx.fillStyle = 'rgba(10, 12, 16, 0.9)';
    ctx.fillRect(33, 40, 13, 6.5);
    ctx.fillRect(50, 40, 13, 6.5);
    ctx.fillRect(46, 42, 4, 1.8);
  } else if (char.defaultAccessory === 'visor') {
    ctx.fillStyle = 'rgba(6, 182, 212, 0.65)';
    ctx.fillRect(32, 40.5, 32, 5.5);
  }

  // Subtle dark vignette frame
  const vig = ctx.createRadialGradient(48, 48, 28, 48, 48, 66);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.48)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);

  const url = c.toDataURL('image/png');
  portraitDataUrlCache.set(char.id, url);
  return url;
}

export interface ProceduralTextures {
  asphalt: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  terrain: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  facadeConcrete: THREE.CanvasTexture;
  facadeConcreteNormal: THREE.CanvasTexture;
  facadeConcreteRoughness: THREE.CanvasTexture;
  facadeHospital: THREE.CanvasTexture;
  facadeHospitalNormal: THREE.CanvasTexture;
  facadeBrick: THREE.CanvasTexture;
  facadeBrickNormal: THREE.CanvasTexture;
  metalCorrugated: THREE.CanvasTexture;
  metalCorrugatedNormal: THREE.CanvasTexture;
  fabricNormal: THREE.CanvasTexture;
  skinNormal: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  barkNormal: THREE.CanvasTexture;
  foliageLeaf: THREE.CanvasTexture;
  rock: THREE.CanvasTexture;
  rockNormal: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  bloodMoon: THREE.CanvasTexture;
  sunsetSky: THREE.CanvasTexture;
  welcomeSign: THREE.CanvasTexture;
  surviveBanner: THREE.CanvasTexture;
  stayAliveBanner: THREE.CanvasTexture;
  hospitalSign: THREE.CanvasTexture;
  hazardBarrier: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  const created: THREE.CanvasTexture[] = [];

  const finalize = (canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, isColor = true) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.needsUpdate = true;
    created.push(tex);
    return tex;
  };

  // 1. Cracked Wet-Capable Asphalt (Albedo + Normal + Roughness)
  const [ac, actx] = makeCanvas(512, 512);
  const [ahc, ahctx] = makeCanvas(512, 512);
  const [arc, arctx] = makeCanvas(512, 512);

  actx.fillStyle = '#202327';
  actx.fillRect(0, 0, 512, 512);
  ahctx.fillStyle = '#808080';
  ahctx.fillRect(0, 0, 512, 512);
  arctx.fillStyle = '#d4d4d4'; // Rough dry base (0.83)
  arctx.fillRect(0, 0, 512, 512);

  // Subtle tire wear tracks (slightly smoother roughness)
  arctx.fillStyle = '#a8a8a8';
  arctx.fillRect(105, 0, 68, 512);
  arctx.fillRect(340, 0, 68, 512);
  actx.fillStyle = 'rgba(12,14,16,0.28)';
  actx.fillRect(105, 0, 68, 512);
  actx.fillRect(340, 0, 68, 512);

  // Mineral stone aggregate speckles
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 22 + Math.floor(Math.random() * 34);
    actx.fillStyle = `rgb(${v},${v},${v + 2})`;
    actx.fillRect(x, y, 2, 2);

    const hv = 100 + Math.floor(Math.random() * 64);
    ahctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    ahctx.fillRect(x, y, 2, 2);
  }

  // Large rain puddle basins (ultra-glossy low roughness = golden sunset sky reflections!)
  for (let p = 0; p < 12; p++) {
    const px = 36 + Math.random() * 440;
    const py = 36 + Math.random() * 440;
    const pr = 34 + Math.random() * 64;
    const angle = Math.random() * Math.PI;
    const pGrad = arctx.createRadialGradient(px, py, 6, px, py, pr);
    pGrad.addColorStop(0, 'rgba(14,14,14,0.96)');
    pGrad.addColorStop(0.65, 'rgba(32,32,32,0.85)');
    pGrad.addColorStop(1, 'rgba(210,210,210,0)');
    arctx.fillStyle = pGrad;
    arctx.beginPath();
    arctx.ellipse(px, py, pr, pr * 0.62, angle, 0, Math.PI * 2);
    arctx.fill();

    // Subtle darkened wet asphalt rim around each puddle
    const darkGrad = actx.createRadialGradient(px, py, 4, px, py, pr * 1.12);
    darkGrad.addColorStop(0, 'rgba(10, 13, 18, 0.55)');
    darkGrad.addColorStop(0.8, 'rgba(14, 16, 20, 0.25)');
    darkGrad.addColorStop(1, 'rgba(14, 16, 20, 0)');
    actx.fillStyle = darkGrad;
    actx.beginPath();
    actx.ellipse(px, py, pr * 1.12, pr * 0.68, angle, 0, Math.PI * 2);
    actx.fill();
  }

  // Deep tar-filled fractures & potholes
  for (let c = 0; c < 18; c++) {
    let cx = Math.random() * 512;
    let cy = Math.random() * 512;
    actx.strokeStyle = 'rgba(8,10,12,0.88)';
    actx.lineWidth = 2.0;
    ahctx.strokeStyle = '#181818';
    ahctx.lineWidth = 3.0;
    actx.beginPath();
    ahctx.beginPath();
    actx.moveTo(cx, cy);
    ahctx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (Math.random() - 0.5) * 46;
      cy += (Math.random() - 0.5) * 46;
      actx.lineTo(cx, cy);
      ahctx.lineTo(cx, cy);
    }
    actx.stroke();
    ahctx.stroke();
  }

  // Faded weathered double-yellow centerline & white curb lines
  actx.fillStyle = 'rgba(182, 134, 34, 0.78)';
  actx.fillRect(244, 18, 8, 120);
  actx.fillRect(260, 18, 8, 120);
  actx.fillRect(244, 188, 8, 120);
  actx.fillRect(260, 188, 8, 120);
  actx.fillRect(244, 358, 8, 120);
  actx.fillRect(260, 358, 8, 120);
  actx.fillStyle = 'rgba(186,192,198,0.42)';
  actx.fillRect(14, 0, 8, 512);
  actx.fillRect(490, 0, 8, 512);

  const asphalt = finalize(ac, 1, 1, true);
  const asphaltNormal = finalize(heightCanvasToNormalCanvas(ahc, 2.6), 1, 1, false);
  const asphaltRoughness = finalize(arc, 1, 1, false);

  // 2. Natural Sunlit Meadow Grass, Mossy Earth & Wild Trail Terrain (Albedo + Normal)
  const [tc, tctx] = makeCanvas(512, 512);
  const [thc, thctx] = makeCanvas(512, 512);
  tctx.fillStyle = '#475c35';
  tctx.fillRect(0, 0, 512, 512);
  thctx.fillStyle = '#7c7c7c';
  thctx.fillRect(0, 0, 512, 512);

  // Soft overlapping natural meadow turf, sunlit clover & rich loam earth patches
  for (let p = 0; p < 78; p++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    const rad = 22 + Math.random() * 58;
    const mode = p % 4;
    const g = tctx.createRadialGradient(px, py, 4, px, py, rad);
    if (mode === 0) g.addColorStop(0, 'rgba(84, 114, 52, 0.56)');
    else if (mode === 1) g.addColorStop(0, 'rgba(56, 78, 40, 0.52)');
    else if (mode === 2) g.addColorStop(0, 'rgba(104, 96, 62, 0.36)');
    else g.addColorStop(0, 'rgba(72, 62, 46, 0.4)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    tctx.fillStyle = g;
    tctx.beginPath();
    tctx.arc(px, py, rad, 0, Math.PI * 2);
    tctx.fill();
  }
  // Fine grass blade strokes & sunlit soil grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const gBase = 62 + Math.floor(Math.random() * 44);
    const isDry = i % 9 === 0;
    tctx.fillStyle = isDry
      ? `rgb(${gBase + 26},${gBase + 16},${gBase - 16})`
      : `rgb(${gBase - 8 + Math.floor(Math.random() * 14)},${gBase + 18},${gBase - 22 + Math.floor(Math.random() * 10)})`;
    tctx.fillRect(x, y, 2, 4);
    const hv = 88 + Math.floor(Math.random() * 88);
    thctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    thctx.fillRect(x, y, 2, 3);
  }
  const terrain = finalize(tc, 44, 44, true);
  const terrainNormal = finalize(heightCanvasToNormalCanvas(thc, 1.9), 44, 44, false);

  // 3. Sunlit Architectural Precast Concrete & Sky-Reflecting Glass Facade (Albedo + Normal + Roughness)
  const [fc, fctx] = makeCanvas(512, 512);
  const [fhc, fhctx] = makeCanvas(512, 512);
  const [frc, frctx] = makeCanvas(512, 512);

  fctx.fillStyle = '#a8b0b8';
  fctx.fillRect(0, 0, 512, 512);
  fhctx.fillStyle = '#c8c8c8'; // raised concrete panels
  fhctx.fillRect(0, 0, 512, 512);
  frctx.fillStyle = '#d4d4d4'; // crisp matte architectural stone
  frctx.fillRect(0, 0, 512, 512);

  // Subtle architectural precast concrete grain & sunlit patina
  for (let i = 0; i < 2600; i++) {
    const v = 148 + Math.floor(Math.random() * 34);
    fctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.26)`;
    fctx.fillRect(Math.random() * 512, Math.random() * 512, 5, 5);
  }

  // Crisp horizontal floor-slab cornice bands & vertical precast joints
  for (let y = 0; y < 512; y += 128) {
    fctx.fillStyle = '#737c86';
    fctx.fillRect(0, y, 512, 5);
    fctx.fillStyle = '#c8cfd6';
    fctx.fillRect(0, y + 5, 512, 8);
    fhctx.fillStyle = '#525252';
    fhctx.fillRect(0, y, 512, 5);
    fhctx.fillStyle = '#f2f2f2';
    fhctx.fillRect(0, y + 5, 512, 8);
  }
  for (let x = 0; x < 512; x += 128) {
    fctx.fillStyle = 'rgba(58, 66, 74, 0.32)';
    fctx.fillRect(x, 0, 3, 512);
    fhctx.fillStyle = '#787878';
    fhctx.fillRect(x, 0, 3, 512);
  }

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 20 + col * 124;
      const wy = 24 + row * 128;

      // Subtle architectural shadow under window sill
      const streak = fctx.createLinearGradient(0, wy + 84, 0, wy + 112);
      streak.addColorStop(0, 'rgba(38, 46, 56, 0.34)');
      streak.addColorStop(1, 'rgba(38, 46, 56, 0)');
      fctx.fillStyle = streak;
      fctx.fillRect(wx + 2, wy + 84, 80, 28);

      // Raised sunlit concrete sill & top lintel
      fctx.fillStyle = '#d4dbe2';
      fctx.fillRect(wx - 5, wy + 81, 94, 9);
      fctx.fillStyle = '#cfd6de';
      fctx.fillRect(wx - 4, wy - 6, 92, 6);
      fhctx.fillStyle = '#ffffff';
      fhctx.fillRect(wx - 5, wy + 81, 94, 9);
      fhctx.fillRect(wx - 4, wy - 6, 92, 6);

      // Recessed dark aluminum window casing
      fctx.fillStyle = '#252e38';
      fctx.fillRect(wx, wy, 84, 82);
      fhctx.fillStyle = '#222222';
      fhctx.fillRect(wx, wy, 84, 82);

      const seed = row * 7 + col * 13;
      const warmInterior = seed % 9 === 0;
      const weathered = seed % 7 === 0;

      // Crisp daylight sky-reflecting glass panes with interior depth
      const gGrad = fctx.createLinearGradient(wx, wy, wx + 74, wy + 74);
      if (warmInterior) {
        gGrad.addColorStop(0, '#c8b088');
        gGrad.addColorStop(0.55, '#6a7482');
        gGrad.addColorStop(1, '#394654');
      } else if (weathered) {
        gGrad.addColorStop(0, '#2a3644');
        gGrad.addColorStop(1, '#1b242e');
      } else {
        gGrad.addColorStop(0, '#89b4d6');
        gGrad.addColorStop(0.42, '#4f7698');
        gGrad.addColorStop(1, '#263c52');
      }
      fctx.fillStyle = gGrad;
      fctx.fillRect(wx + 5, wy + 5, 74, 72);

      // Subtle diagonal daylight specular streak across glass
      if (!weathered) {
        fctx.fillStyle = 'rgba(235, 247, 255, 0.24)';
        fctx.beginPath();
        fctx.moveTo(wx + 8, wy + 5);
        fctx.lineTo(wx + 32, wy + 5);
        fctx.lineTo(wx + 14, wy + 77);
        fctx.lineTo(wx + 5, wy + 77);
        fctx.closePath();
        fctx.fill();
      }

      // Glossy glass roughness vs matte concrete
      frctx.fillStyle = weathered ? '#8e8e8e' : '#1e1e1e';
      frctx.fillRect(wx + 5, wy + 5, 74, 72);

      // Crisp architectural aluminum mullion crossbars
      fctx.fillStyle = '#2c3642';
      fctx.fillRect(wx + 40, wy + 5, 4, 72);
      fctx.fillRect(wx + 5, wy + 39, 74, 4);
      fhctx.fillStyle = '#9a9a9a';
      fhctx.fillRect(wx + 40, wy + 5, 4, 72);
      fhctx.fillRect(wx + 5, wy + 39, 74, 4);
    }
  }

  const facadeConcrete = finalize(fc, 2, 2, true);
  const facadeConcreteNormal = finalize(heightCanvasToNormalCanvas(fhc, 3.0), 2, 2, false);
  const facadeConcreteRoughness = finalize(frc, 2, 2, false);

  // 4. St. Mercy Hospital Crisp Daylight Clinical Concrete & Teal-Glass Facade
  const [hc, hctx] = makeCanvas(512, 512);
  const [hhc, hhctx] = makeCanvas(512, 512);
  hctx.fillStyle = '#d4dcd9';
  hctx.fillRect(0, 0, 512, 512);
  hhctx.fillStyle = '#c4c4c4';
  hhctx.fillRect(0, 0, 512, 512);

  // Subtle architectural stone finish
  for (let i = 0; i < 2400; i++) {
    const v = 196 + Math.floor(Math.random() * 28);
    hctx.fillStyle = `rgba(${v},${v + 2},${v + 1},0.28)`;
    hctx.fillRect(Math.random() * 512, Math.random() * 512, 6, 6);
  }
  // Clean floor-slab concrete ledges & medical teal accent band
  for (let y = 0; y < 512; y += 128) {
    hctx.fillStyle = '#8d9b98';
    hctx.fillRect(0, y, 512, 5);
    hctx.fillStyle = '#eef3f2';
    hctx.fillRect(0, y + 5, 512, 10);
    hctx.fillStyle = 'rgba(13, 148, 136, 0.34)';
    hctx.fillRect(0, y + 15, 512, 4);
    hhctx.fillStyle = '#ffffff';
    hhctx.fillRect(0, y + 5, 512, 10);
  }
  // Crisp clinical hospital window bays with daylight reflections
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 18 + col * 124;
      const wy = 26 + row * 128;

      hctx.fillStyle = '#e5ecea';
      hctx.fillRect(wx - 4, wy + 78, 96, 8);
      hhctx.fillStyle = '#ffffff';
      hhctx.fillRect(wx - 4, wy + 78, 96, 8);

      hctx.fillStyle = '#24323b';
      hctx.fillRect(wx, wy, 88, 78);
      hhctx.fillStyle = '#242424';
      hhctx.fillRect(wx, wy, 88, 78);

      const lit = (row + col) % 5 === 0;
      const g = hctx.createLinearGradient(wx, wy, wx + 80, wy + 70);
      if (lit) {
        g.addColorStop(0, '#5eead4');
        g.addColorStop(1, '#0f766e');
      } else {
        g.addColorStop(0, '#96c5dc');
        g.addColorStop(0.5, '#4b7a94');
        g.addColorStop(1, '#264559');
      }
      hctx.fillStyle = g;
      hctx.fillRect(wx + 4, wy + 4, 80, 70);
      // Bright reflection streak
      hctx.fillStyle = 'rgba(240, 253, 255, 0.25)';
      hctx.fillRect(wx + 10, wy + 4, 16, 70);
      // Mullions
      hctx.fillStyle = '#d1dcd9';
      hctx.fillRect(wx + 42, wy + 4, 4, 70);
      hctx.fillRect(wx + 4, wy + 38, 80, 4);
    }
  }
  // Tasteful natural ivy accents along lower corners
  for (let v = 0; v < 22; v++) {
    const vx = Math.random() * 512;
    const vy = 320 + Math.random() * 192;
    hctx.fillStyle = v % 2 === 0 ? 'rgba(54, 96, 42, 0.34)' : 'rgba(72, 118, 48, 0.28)';
    hctx.beginPath();
    hctx.ellipse(vx, vy, 7 + Math.random() * 11, 11 + Math.random() * 18, 0.2, 0, Math.PI * 2);
    hctx.fill();
  }
  const facadeHospital = finalize(hc, 2, 1, true);
  const facadeHospitalNormal = finalize(heightCanvasToNormalCanvas(hhc, 2.8), 2, 1, false);

  // 5. Crisp Sunlit Residential Brick Masonry + Framed Sash Windows (Albedo + Normal)
  const [bc, bctx] = makeCanvas(512, 512);
  const [bhc, bhctx] = makeCanvas(512, 512);
  bctx.fillStyle = '#c8bfb4'; // bright clean mortar lines
  bctx.fillRect(0, 0, 512, 512);
  bhctx.fillStyle = '#383838';
  bhctx.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 16; row++) {
    const offset = (row % 2) * 32;
    for (let col = -1; col < 9; col++) {
      const shade = 116 + Math.floor(Math.random() * 34);
      const r = Math.min(220, shade + 44 + Math.floor(Math.random() * 18));
      const g = Math.min(180, shade - 14 + Math.floor(Math.random() * 10));
      const b = Math.min(155, shade - 30 + Math.floor(Math.random() * 8));
      bctx.fillStyle = `rgb(${r},${g},${b})`;
      bctx.fillRect(col * 64 + offset + 3, row * 32 + 3, 58, 26);

      const hv = 192 + Math.floor(Math.random() * 48);
      bhctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      bhctx.fillRect(col * 64 + offset + 3, row * 32 + 3, 58, 26);
    }
  }
  // Add crisp recessed residential sash windows into the brick pattern
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 2; col++) {
      const wx = 66 + col * 256;
      const wy = 54 + row * 256;
      // Stone lintel & bright white window sill
      bctx.fillStyle = '#ddd6cc';
      bctx.fillRect(wx - 8, wy - 12, 140, 12);
      bctx.fillRect(wx - 8, wy + 132, 140, 14);
      bhctx.fillStyle = '#ffffff';
      bhctx.fillRect(wx - 8, wy - 12, 140, 12);
      bhctx.fillRect(wx - 8, wy + 132, 140, 14);

      // White painted wood sash frame
      bctx.fillStyle = '#ece9e2';
      bctx.fillRect(wx, wy, 124, 132);
      bhctx.fillStyle = '#282828';
      bhctx.fillRect(wx + 8, wy + 8, 108, 116);

      // Sky-reflecting glass + interior curtain hint
      const wg = bctx.createLinearGradient(wx + 8, wy + 8, wx + 116, wy + 124);
      wg.addColorStop(0, '#8cc0e0');
      wg.addColorStop(0.5, '#4c7696');
      wg.addColorStop(1, '#2a4258');
      bctx.fillStyle = wg;
      bctx.fillRect(wx + 8, wy + 8, 108, 116);

      // Curtain drapery edges
      bctx.fillStyle = 'rgba(236, 232, 224, 0.32)';
      bctx.fillRect(wx + 8, wy + 8, 18, 116);
      bctx.fillRect(wx + 98, wy + 8, 18, 116);

      // Sash divider bars
      bctx.fillStyle = '#ece9e2';
      bctx.fillRect(wx + 59, wy + 8, 6, 116);
      bctx.fillRect(wx + 8, wy + 63, 108, 6);
    }
  }
  const facadeBrick = finalize(bc, 2, 2, true);
  const facadeBrickNormal = finalize(heightCanvasToNormalCanvas(bhc, 3.0), 2, 2, false);

  // 6. Crisp Industrial Ribbed Galvanized Steel Panels (Albedo + Normal)
  const [mc, mctx] = makeCanvas(256, 256);
  const [mhc, mhctx] = makeCanvas(256, 256);
  for (let x = 0; x < 256; x += 16) {
    const g = mctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, '#5a6572');
    g.addColorStop(0.45, '#9eaab6');
    g.addColorStop(0.55, '#b2bec9');
    g.addColorStop(1, '#525d69');
    mctx.fillStyle = g;
    mctx.fillRect(x, 0, 16, 256);

    const hg = mhctx.createLinearGradient(x, 0, x + 16, 0);
    hg.addColorStop(0, '#242424');
    hg.addColorStop(0.5, '#f0f0f0');
    hg.addColorStop(1, '#242424');
    mhctx.fillStyle = hg;
    mhctx.fillRect(x, 0, 16, 256);
  }
  // Horizontal riveted panel seam
  mctx.fillStyle = '#3e4752';
  mctx.fillRect(0, 126, 256, 4);
  for (let x = 8; x < 256; x += 16) {
    mctx.fillStyle = '#d4dde6';
    mctx.fillRect(x - 1, 122, 3, 3);
    mctx.fillRect(x - 1, 131, 3, 3);
  }
  // Subtle industrial weathering patina
  for (let i = 0; i < 32; i++) {
    mctx.fillStyle = 'rgba(138, 74, 38, 0.2)';
    mctx.fillRect(Math.random() * 256, Math.random() * 256, 14, 20);
  }
  const metalCorrugated = finalize(mc, 3, 2, true);
  const metalCorrugatedNormal = finalize(heightCanvasToNormalCanvas(mhc, 2.8), 3, 2, false);

  // 7. Woven Tactical Cloth Micro-Normal Map (gives realistic fabric sheen to clothing)
  const [fnhc, fnhctx] = makeCanvas(128, 128);
  fnhctx.fillStyle = '#808080';
  fnhctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      const bright = ((x + y) / 4) % 2 === 0;
      fnhctx.fillStyle = bright ? '#b8b8b8' : '#585858';
      fnhctx.fillRect(x, y, 3, 2);
      fnhctx.fillStyle = bright ? '#686868' : '#a8a8a8';
      fnhctx.fillRect(x, y + 2, 2, 2);
    }
  }
  const fabricNormal = finalize(heightCanvasToNormalCanvas(fnhc, 1.4), 6, 6, false);

  // 7b. Smooth Organic Human Dermal Micro-Pore & Fine Grain Normal Map
  const [snhc, snhctx] = makeCanvas(128, 128);
  snhctx.fillStyle = '#808080';
  snhctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 420; i++) {
    const sx = Math.random() * 128;
    const sy = Math.random() * 128;
    const r = 2 + Math.random() * 6;
    const sg = snhctx.createRadialGradient(sx, sy, 0.5, sx, sy, r);
    sg.addColorStop(0, i % 2 === 0 ? 'rgba(116,116,116,0.45)' : 'rgba(140,140,140,0.45)');
    sg.addColorStop(1, 'rgba(128,128,128,0)');
    snhctx.fillStyle = sg;
    snhctx.beginPath();
    snhctx.arc(sx, sy, r, 0, Math.PI * 2);
    snhctx.fill();
  }
  const skinNormal = finalize(heightCanvasToNormalCanvas(snhc, 0.48), 5, 5, false);

  // 8. Natural Furrowed Oak & Pine Tree Bark with Moss Accents (Albedo + Normal)
  const [bkc, bkctx] = makeCanvas(256, 256);
  const [bkhc, bkhctx] = makeCanvas(256, 256);
  bkctx.fillStyle = '#4a3b2e';
  bkctx.fillRect(0, 0, 256, 256);
  bkhctx.fillStyle = '#707070';
  bkhctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 240; i++) {
    const bx = Math.random() * 256;
    const by = Math.random() * 256;
    const bw = 3 + Math.random() * 6;
    const bh = 28 + Math.random() * 92;
    const dark = i % 2 === 0;
    bkctx.fillStyle = dark ? '#2d2219' : '#63503f';
    bkctx.fillRect(bx, by, bw, bh);
    bkhctx.fillStyle = dark ? '#262626' : '#d6d6d6';
    bkhctx.fillRect(bx, by, bw, bh);
  }
  // Subtle natural bark moss lichen patches
  for (let m = 0; m < 18; m++) {
    bkctx.fillStyle = 'rgba(72, 98, 52, 0.34)';
    bkctx.beginPath();
    bkctx.ellipse(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 12, 10 + Math.random() * 18, 0, 0, Math.PI * 2);
    bkctx.fill();
  }
  const bark = finalize(bkc, 2, 2, true);
  const barkNormal = finalize(heightCanvasToNormalCanvas(bkhc, 2.8), 2, 2, false);

  // 8b. Sun-Dappled Organic Leafy Foliage Canopy Texture
  const [flc, flctx] = makeCanvas(256, 256);
  flctx.fillStyle = '#4e6f3a';
  flctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 520; i++) {
    const lx = Math.random() * 256;
    const ly = Math.random() * 256;
    const rx = 5 + Math.random() * 9;
    const ry = 3 + Math.random() * 6;
    const ang = Math.random() * Math.PI;
    const tone = i % 4;
    flctx.fillStyle =
      tone === 0
        ? 'rgba(122, 158, 74, 0.72)'
        : tone === 1
          ? 'rgba(76, 112, 52, 0.75)'
          : tone === 2
            ? 'rgba(46, 74, 34, 0.68)'
            : 'rgba(148, 174, 84, 0.48)';
    flctx.beginPath();
    flctx.ellipse(lx, ly, rx, ry, ang, 0, Math.PI * 2);
    flctx.fill();
  }
  const foliageLeaf = finalize(flc, 2, 2, true);

  // 8c. Weathered Natural Granite & Moss Boulder Texture (Albedo + Normal)
  const [rkc, rkctx] = makeCanvas(256, 256);
  const [rkhc, rkhctx] = makeCanvas(256, 256);
  rkctx.fillStyle = '#6c706a';
  rkctx.fillRect(0, 0, 256, 256);
  rkhctx.fillStyle = '#808080';
  rkhctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const rad = 8 + Math.random() * 24;
    const v = 86 + Math.floor(Math.random() * 54);
    rkctx.fillStyle = i % 7 === 0 ? 'rgba(78, 102, 54, 0.36)' : `rgba(${v},${v + 2},${v - 2},0.35)`;
    rkctx.beginPath();
    rkctx.arc(rx, ry, rad, 0, Math.PI * 2);
    rkctx.fill();
    const hv = 60 + Math.floor(Math.random() * 135);
    rkhctx.fillStyle = `rgba(${hv},${hv},${hv},0.4)`;
    rkhctx.beginPath();
    rkhctx.arc(rx, ry, rad * 0.8, 0, Math.PI * 2);
    rkhctx.fill();
  }
  const rock = finalize(rkc, 2, 2, true);
  const rockNormal = finalize(heightCanvasToNormalCanvas(rkhc, 2.4), 2, 2, false);

  // 9. Soft Radial Contact Shadow
  const [sc, sctx] = makeCanvas(128, 128);
  const grad = sctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.58, 'rgba(0,0,0,0.24)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 128, 128);
  const contactShadow = finalize(sc, 1, 1, true);
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  // 10. Giant Crimson Blood Moon Texture (matching official app icon)
  const [moonC, moonCtx] = makeCanvas(512, 512);
  const mGrad = moonCtx.createRadialGradient(220, 210, 25, 256, 256, 256);
  mGrad.addColorStop(0, '#ff6a33');
  mGrad.addColorStop(0.45, '#dc2626');
  mGrad.addColorStop(0.85, '#8f1212');
  mGrad.addColorStop(1, '#450a0a');
  moonCtx.fillStyle = mGrad;
  moonCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 95; i++) {
    const cx = Math.random() * 512;
    const cy = Math.random() * 512;
    const rad = 10 + Math.random() * 44;
    const cGrad = moonCtx.createRadialGradient(cx, cy, 2, cx, cy, rad);
    cGrad.addColorStop(0, 'rgba(72, 8, 8, 0.56)');
    cGrad.addColorStop(0.7, 'rgba(120, 14, 12, 0.28)');
    cGrad.addColorStop(1, 'rgba(255, 110, 55, 0)');
    moonCtx.fillStyle = cGrad;
    moonCtx.beginPath();
    moonCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    moonCtx.fill();
  }
  const bloodMoon = finalize(moonC, 1, 1, true);
  bloodMoon.wrapS = THREE.ClampToEdgeWrapping;
  bloodMoon.wrapT = THREE.ClampToEdgeWrapping;

  // 11. Weathered Highway Sign: "WELCOME TO THE APOCALYPSE"
  const [signC, signCtx] = makeCanvas(512, 256);
  signCtx.fillStyle = '#183324';
  signCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 750; i++) {
    signCtx.fillStyle =
      i % 3 === 0 ? 'rgba(110, 54, 24, 0.3)' : 'rgba(15, 20, 16, 0.28)';
    signCtx.fillRect(Math.random() * 512, Math.random() * 256, 12, 8);
  }
  signCtx.strokeStyle = '#cbd5c0';
  signCtx.lineWidth = 8;
  signCtx.strokeRect(14, 14, 484, 228);
  signCtx.fillStyle = '#dde5d4';
  signCtx.textAlign = 'center';
  signCtx.font = '700 44px "Barlow Condensed", sans-serif';
  signCtx.fillText('WELCOME TO', 256, 102);
  signCtx.font = '800 66px "Barlow Condensed", sans-serif';
  signCtx.fillText('THE APOCALYPSE', 256, 184);
  const welcomeSign = finalize(signC, 1, 1, true);
  welcomeSign.wrapS = THREE.ClampToEdgeWrapping;
  welcomeSign.wrapT = THREE.ClampToEdgeWrapping;

  // 12. Torn Crimson Banner: "SURVIVE TOGETHER"
  const [banC, banCtx] = makeCanvas(512, 512);
  banCtx.clearRect(0, 0, 512, 512);
  banCtx.fillStyle = '#991b1b';
  banCtx.beginPath();
  banCtx.moveTo(16, 12);
  banCtx.lineTo(496, 12);
  banCtx.lineTo(486, 468);
  banCtx.lineTo(430, 412);
  banCtx.lineTo(382, 488);
  banCtx.lineTo(318, 424);
  banCtx.lineTo(256, 496);
  banCtx.lineTo(192, 416);
  banCtx.lineTo(132, 482);
  banCtx.lineTo(74, 426);
  banCtx.lineTo(26, 472);
  banCtx.closePath();
  banCtx.fill();

  for (let x = 32; x < 480; x += 64) {
    const fGrad = banCtx.createLinearGradient(x, 0, x + 50, 0);
    fGrad.addColorStop(0, 'rgba(0,0,0,0.24)');
    fGrad.addColorStop(0.5, 'rgba(255,255,255,0.06)');
    fGrad.addColorStop(1, 'rgba(0,0,0,0.24)');
    banCtx.fillStyle = fGrad;
    banCtx.fillRect(x, 12, 50, 440);
  }
  banCtx.fillStyle = '#f1f5f9';
  banCtx.textAlign = 'center';
  banCtx.font = '800 96px "Barlow Condensed", sans-serif';
  banCtx.fillText('SURVIVE', 256, 200);
  banCtx.font = '800 84px "Barlow Condensed", sans-serif';
  banCtx.fillText('TOGETHER', 256, 305);
  const surviveBanner = finalize(banC, 1, 1, true);
  surviveBanner.wrapS = THREE.ClampToEdgeWrapping;
  surviveBanner.wrapT = THREE.ClampToEdgeWrapping;

  // 13. Natural Clear Daylight Sky Dome Panorama (cerulean zenith, sunlit cumulus clouds & warm horizon)
  const [skyC, skyCtx] = makeCanvas(1024, 512);
  const skyGrad = skyCtx.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0.0, '#2a66ac');
  skyGrad.addColorStop(0.2, '#4f8ec9');
  skyGrad.addColorStop(0.38, '#87bce2');
  skyGrad.addColorStop(0.49, '#c7e2f2');
  skyGrad.addColorStop(0.54, '#e6f0f5');
  skyGrad.addColorStop(0.6, '#b8cfcc');
  skyGrad.addColorStop(0.75, '#6d826c');
  skyGrad.addColorStop(1.0, '#3d4d3a');
  skyCtx.fillStyle = skyGrad;
  skyCtx.fillRect(0, 0, 1024, 512);

  // Natural bright sun disc + soft Rayleigh atmospheric halo high in the sky
  const sunGlow = skyCtx.createRadialGradient(512, 165, 10, 512, 165, 195);
  sunGlow.addColorStop(0, 'rgba(255, 253, 240, 1.0)');
  sunGlow.addColorStop(0.14, 'rgba(255, 245, 212, 0.85)');
  sunGlow.addColorStop(0.42, 'rgba(255, 232, 185, 0.34)');
  sunGlow.addColorStop(1, 'rgba(255, 232, 185, 0)');
  skyCtx.fillStyle = sunGlow;
  skyCtx.fillRect(280, 0, 464, 360);

  // Layered soft sunlit cumulus clouds across the natural sky
  for (let i = 0; i < 62; i++) {
    const cx = Math.random() * 1024;
    const cy = 85 + Math.random() * 155;
    const rx = 42 + Math.random() * 95;
    const ry = 10 + Math.random() * 20;
    const cGrad = skyCtx.createLinearGradient(cx, cy - ry, cx, cy + ry);
    cGrad.addColorStop(0, 'rgba(255, 254, 250, 0.72)');
    cGrad.addColorStop(0.58, 'rgba(235, 244, 252, 0.48)');
    cGrad.addColorStop(1, 'rgba(155, 178, 202, 0.34)');
    skyCtx.fillStyle = cGrad;
    skyCtx.beginPath();
    skyCtx.ellipse(cx, cy, rx, ry, (Math.random() - 0.5) * 0.08, 0, Math.PI * 2);
    skyCtx.fill();
  }
  const sunsetSky = finalize(skyC, 1, 1, true);
  sunsetSky.wrapS = THREE.RepeatWrapping;
  sunsetSky.wrapT = THREE.ClampToEdgeWrapping;

  // 14. Tattered Weathered Canvas Banner: "STAY ALIVE" (draped on St. Mercy Hospital)
  const [stayC, stayCtx] = makeCanvas(512, 512);
  stayCtx.clearRect(0, 0, 512, 512);
  stayCtx.fillStyle = '#c5bfb4';
  stayCtx.beginPath();
  stayCtx.moveTo(14, 18);
  stayCtx.lineTo(498, 12);
  stayCtx.lineTo(486, 445);
  stayCtx.lineTo(426, 476);
  stayCtx.lineTo(364, 412);
  stayCtx.lineTo(306, 488);
  stayCtx.lineTo(246, 428);
  stayCtx.lineTo(182, 478);
  stayCtx.lineTo(118, 416);
  stayCtx.lineTo(66, 466);
  stayCtx.lineTo(22, 434);
  stayCtx.closePath();
  stayCtx.fill();

  // Grime, mud splatters & vertical cloth folds
  for (let i = 0; i < 650; i++) {
    stayCtx.fillStyle =
      i % 2 === 0 ? 'rgba(42, 36, 28, 0.18)' : 'rgba(85, 32, 22, 0.14)';
    stayCtx.fillRect(Math.random() * 512, Math.random() * 480, 14, 18);
  }
  for (let x = 24; x < 480; x += 58) {
    const fold = stayCtx.createLinearGradient(x, 0, x + 48, 0);
    fold.addColorStop(0, 'rgba(0,0,0,0.22)');
    fold.addColorStop(0.5, 'rgba(255,255,255,0.08)');
    fold.addColorStop(1, 'rgba(0,0,0,0.22)');
    stayCtx.fillStyle = fold;
    stayCtx.fillRect(x, 14, 48, 445);
  }
  stayCtx.fillStyle = '#7f1616';
  stayCtx.textAlign = 'center';
  stayCtx.font = '800 132px "Barlow Condensed", sans-serif';
  stayCtx.fillText('STAY', 256, 200);
  stayCtx.font = '800 138px "Barlow Condensed", sans-serif';
  stayCtx.fillText('ALIVE', 256, 342);
  const stayAliveBanner = finalize(stayC, 1, 1, true);
  stayAliveBanner.wrapS = THREE.ClampToEdgeWrapping;
  stayAliveBanner.wrapT = THREE.ClampToEdgeWrapping;

  // 15. "+ HOSPITAL" Architectural Facade Signboard
  const [hospSignC, hospSignCtx] = makeCanvas(512, 128);
  hospSignCtx.fillStyle = '#4e5559';
  hospSignCtx.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 350; i++) {
    hospSignCtx.fillStyle = 'rgba(20,24,26,0.25)';
    hospSignCtx.fillRect(Math.random() * 512, Math.random() * 128, 8, 8);
  }
  // Bold Crimson Medical Cross
  hospSignCtx.fillStyle = '#dc2626';
  hospSignCtx.fillRect(58, 22, 26, 84);
  hospSignCtx.fillRect(29, 51, 84, 26);
  // Crisp weathered architectural HOSPITAL letters
  hospSignCtx.fillStyle = '#e5e7eb';
  hospSignCtx.font = '800 76px "Barlow Condensed", sans-serif';
  hospSignCtx.textAlign = 'left';
  hospSignCtx.fillText('HOSPITAL', 136, 90);
  const hospitalSign = finalize(hospSignC, 1, 1, true);
  hospitalSign.wrapS = THREE.ClampToEdgeWrapping;
  hospitalSign.wrapT = THREE.ClampToEdgeWrapping;

  // 16. Weathered Concrete Jersey Barrier with Yellow/Black Quarantine Hazard Stripes
  const [hbC, hbCtx] = makeCanvas(256, 256);
  hbCtx.fillStyle = '#5e6368';
  hbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const v = 65 + Math.floor(Math.random() * 35);
    hbCtx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    hbCtx.fillRect(Math.random() * 256, Math.random() * 256, 5, 5);
  }
  // Yellow & black quarantine hazard band along upper edge
  hbCtx.save();
  hbCtx.beginPath();
  hbCtx.rect(0, 12, 256, 56);
  hbCtx.clip();
  hbCtx.fillStyle = '#c89b24';
  hbCtx.fillRect(0, 12, 256, 56);
  hbCtx.fillStyle = '#1b1d20';
  for (let x = -64; x < 320; x += 48) {
    hbCtx.beginPath();
    hbCtx.moveTo(x, 68);
    hbCtx.lineTo(x + 24, 68);
    hbCtx.lineTo(x + 48, 12);
    hbCtx.lineTo(x + 24, 12);
    hbCtx.closePath();
    hbCtx.fill();
  }
  hbCtx.restore();
  // Chipped paint grime over stripes
  for (let i = 0; i < 120; i++) {
    hbCtx.fillStyle = 'rgba(72, 74, 70, 0.55)';
    hbCtx.fillRect(Math.random() * 256, 12 + Math.random() * 56, 7, 5);
  }
  const hazardBarrier = finalize(hbC, 1, 1, true);

  return {
    asphalt,
    asphaltNormal,
    asphaltRoughness,
    terrain,
    terrainNormal,
    facadeConcrete,
    facadeConcreteNormal,
    facadeConcreteRoughness,
    facadeHospital,
    facadeHospitalNormal,
    facadeBrick,
    facadeBrickNormal,
    metalCorrugated,
    metalCorrugatedNormal,
    fabricNormal,
    skinNormal,
    bark,
    barkNormal,
    foliageLeaf,
    rock,
    rockNormal,
    contactShadow,
    bloodMoon,
    sunsetSky,
    welcomeSign,
    surviveBanner,
    stayAliveBanner,
    hospitalSign,
    hazardBarrier,
    dispose: () => {
      created.forEach((t) => t.dispose());
      faceTextureCache.forEach((t) => t.dispose());
      faceTextureCache.clear();
      limbSkinTextureCache.forEach((t) => t.dispose());
      limbSkinTextureCache.clear();
      buildingSignTextureCache.forEach((t) => t.dispose());
      buildingSignTextureCache.clear();
      if (sharedFaceRoughnessTex) {
        sharedFaceRoughnessTex.dispose();
        sharedFaceRoughnessTex = null;
      }
    },
  };
}

const buildingSignTextureCache = new Map<string, THREE.CanvasTexture>();

export function getOrCreateBuildingSignTexture(
  title: string,
  accentHex: string
): THREE.CanvasTexture {
  const key = `${title}|${accentHex}`;
  const existing = buildingSignTextureCache.get(key);
  if (existing) return existing;

  const [c, ctx] = makeCanvas(512, 112);
  // Crisp architectural dark-slate fascia sign plate with metallic rim & accent bar
  ctx.fillStyle = '#18212b';
  ctx.fillRect(0, 0, 512, 112);
  ctx.fillStyle = accentHex || '#f59e0b';
  ctx.fillRect(0, 0, 512, 12);
  ctx.fillRect(0, 102, 512, 10);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 14, 504, 86);

  // Crisp high-contrast signage typography
  const label = title.toUpperCase();
  const fontSize = label.length > 20 ? 30 : label.length > 14 ? 36 : 42;
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 58, 474);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  buildingSignTextureCache.set(key, tex);
  return tex;
}

