import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = resolve(__dirname, '..', 'public');
const ICONS_DIR = resolve(PUBLIC_DIR, 'icons');

/**
 * IEEE 802.3 CRC32 lookup table for valid PNG chunks.
 */
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function blendPixel(rgba, width, x, y, r, g, b, alpha) {
  if (alpha <= 0) return;
  const a = alpha > 1 ? 1 : alpha;
  const idx = (y * width + x) * 4;
  const dstR = rgba[idx];
  const dstG = rgba[idx + 1];
  const dstB = rgba[idx + 2];
  const inv = 1 - a;
  rgba[idx] = Math.round(r * a + dstR * inv);
  rgba[idx + 1] = Math.round(g * a + dstG * inv);
  rgba[idx + 2] = Math.round(b * a + dstB * inv);
  rgba[idx + 3] = 255;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function sdfRoundedRect(px, py, halfW, halfH, radius) {
  const qx = Math.abs(px) - halfW + radius;
  const qy = Math.abs(py) - halfH + radius;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return out + inside - radius;
}

const SEGMENTS = [
  // Trunk from LUCA to primary bifurcation
  { x1: 0.5, y1: 0.8, x2: 0.5, y2: 0.57, r: 0.032, c1: '#F59E0B', c2: '#10B981' },
  // Primary left & right clades
  { x1: 0.5, y1: 0.57, x2: 0.31, y2: 0.39, r: 0.028, c1: '#10B981', c2: '#10B981' },
  { x1: 0.5, y1: 0.57, x2: 0.69, y2: 0.39, r: 0.028, c1: '#10B981', c2: '#06B6D4' },
  // Secondary branches
  { x1: 0.31, y1: 0.39, x2: 0.2, y2: 0.23, r: 0.023, c1: '#10B981', c2: '#34D399' },
  { x1: 0.31, y1: 0.39, x2: 0.42, y2: 0.21, r: 0.023, c1: '#10B981', c2: '#10B981' },
  { x1: 0.69, y1: 0.39, x2: 0.58, y2: 0.21, r: 0.023, c1: '#06B6D4', c2: '#22D3EE' },
  { x1: 0.69, y1: 0.39, x2: 0.8, y2: 0.24, r: 0.023, c1: '#06B6D4', c2: '#F59E0B' },
];

const NODES = [
  { x: 0.5, y: 0.8, r: 0.068, color: '#F59E0B', core: '#FDE68A', coreR: 0.032, halo: 0.12 },
  { x: 0.5, y: 0.57, r: 0.048, color: '#10B981', core: '#0B1410', coreR: 0.02, halo: 0.09 },
  { x: 0.31, y: 0.39, r: 0.04, color: '#10B981', core: '#0B1410', coreR: 0.017, halo: 0.075 },
  { x: 0.69, y: 0.39, r: 0.04, color: '#06B6D4', core: '#0B1410', coreR: 0.017, halo: 0.075 },
  { x: 0.2, y: 0.23, r: 0.048, color: '#34D399', core: '#D1FAE5', coreR: 0.02, halo: 0.09 },
  { x: 0.42, y: 0.21, r: 0.046, color: '#10B981', core: '#D1FAE5', coreR: 0.019, halo: 0.09 },
  { x: 0.58, y: 0.21, r: 0.046, color: '#22D3EE', core: '#CFFAFE', coreR: 0.019, halo: 0.09 },
  { x: 0.8, y: 0.24, r: 0.048, color: '#F59E0B', core: '#FEF3C7', coreR: 0.02, halo: 0.09 },
];

const BG_DARK = hexToRgb('#0B1410');
const BG_GLOW = hexToRgb('#163829');
const BORDER_COLOR = hexToRgb('#245440');
const RING_COLOR = hexToRgb('#1F4D3B');

function renderIconPng(size, { maskable = false, showFrame = true } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = maskable ? 0.72 : 0.86;
  const aa = 1.3 / size;

  const transform = (v) => 0.5 + (v - 0.5) * scale;
  const scaledSegments = SEGMENTS.map((s) => ({
    x1: transform(s.x1),
    y1: transform(s.y1),
    x2: transform(s.x2),
    y2: transform(s.y2),
    r: s.r * scale,
    rgb1: hexToRgb(s.c1),
    rgb2: hexToRgb(s.c2),
  }));

  const scaledNodes = NODES.map((n) => ({
    x: transform(n.x),
    y: transform(n.y),
    r: n.r * scale,
    rgb: hexToRgb(n.color),
    coreRgb: hexToRgb(n.core),
    coreR: n.coreR * scale,
    halo: n.halo * scale,
  }));

  for (let y = 0; y < size; y += 1) {
    const py = (y + 0.5) / size;
    for (let x = 0; x < size; x += 1) {
      const px = (x + 0.5) / size;
      const idx = (y * size + x) * 4;

      // Subtle radial bio-emerald glow on #0B1410 base
      const gd = Math.hypot(px - 0.5, py - 0.44);
      const glow = Math.max(0, 1 - gd / 0.62);
      const g2 = glow * glow;
      rgba[idx] = Math.round(BG_DARK[0] + (BG_GLOW[0] - BG_DARK[0]) * g2);
      rgba[idx + 1] = Math.round(BG_DARK[1] + (BG_GLOW[1] - BG_DARK[1]) * g2);
      rgba[idx + 2] = Math.round(BG_DARK[2] + (BG_GLOW[2] - BG_DARK[2]) * g2);
      rgba[idx + 3] = 255;

      // Subtle deep-time orbital ring behind the tree
      const ringDist = Math.abs(Math.hypot(px - 0.5, py - 0.5) - 0.36 * scale);
      if (ringDist < 0.008 * scale + aa) {
        const ringAlpha = Math.max(0, Math.min(1, (0.006 * scale - ringDist) / aa + 0.5)) * 0.45;
        blendPixel(rgba, size, x, y, RING_COLOR[0], RING_COLOR[1], RING_COLOR[2], ringAlpha);
      }

      // Optional subtle inner rounded frame for non-maskable icons
      if (showFrame && !maskable) {
        const dFrame = sdfRoundedRect(px - 0.5, py - 0.5, 0.455, 0.455, 0.14);
        const frameBand = Math.abs(dFrame);
        if (frameBand < 0.012 + aa) {
          const a = Math.max(0, Math.min(1, (0.007 - frameBand) / aa + 0.5)) * 0.72;
          blendPixel(rgba, size, x, y, BORDER_COLOR[0], BORDER_COLOR[1], BORDER_COLOR[2], a);
        }
      }

      // Soft node halos behind branches
      for (let i = 0; i < scaledNodes.length; i += 1) {
        const n = scaledNodes[i];
        const d = Math.hypot(px - n.x, py - n.y);
        if (d < n.halo) {
          const t = 1 - d / n.halo;
          blendPixel(rgba, size, x, y, n.rgb[0], n.rgb[1], n.rgb[2], t * t * 0.24);
        }
      }

      // Anti-aliased phylogenetic branches with color gradient along segment
      for (let i = 0; i < scaledSegments.length; i += 1) {
        const s = scaledSegments[i];
        const d = distToSegment(px, py, s.x1, s.y1, s.x2, s.y2);
        if (d < s.r + aa) {
          const dx = s.x2 - s.x1;
          const dy = s.y2 - s.y1;
          const lenSq = dx * dx + dy * dy;
          let t = lenSq === 0 ? 0 : ((px - s.x1) * dx + (py - s.y1) * dy) / lenSq;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const r = s.rgb1[0] + (s.rgb2[0] - s.rgb1[0]) * t;
          const g = s.rgb1[1] + (s.rgb2[1] - s.rgb1[1]) * t;
          const b = s.rgb1[2] + (s.rgb2[2] - s.rgb1[2]) * t;
          const alpha = Math.max(0, Math.min(1, (s.r - d) / aa + 0.5));
          blendPixel(rgba, size, x, y, r, g, b, alpha);
        }
      }

      // Anti-aliased node discs & cores
      for (let i = 0; i < scaledNodes.length; i += 1) {
        const n = scaledNodes[i];
        const d = Math.hypot(px - n.x, py - n.y);
        if (d < n.r + aa) {
          const outerA = Math.max(0, Math.min(1, (n.r - d) / aa + 0.5));
          blendPixel(rgba, size, x, y, n.rgb[0], n.rgb[1], n.rgb[2], outerA);
        }
        if (d < n.coreR + aa) {
          const innerA = Math.max(0, Math.min(1, (n.coreR - d) / aa + 0.5));
          blendPixel(rgba, size, x, y, n.coreRgb[0], n.coreRgb[1], n.coreRgb[2], innerA);
        }
      }
    }
  }

  return encodePngRgba(size, size, rgba);
}

function renderIconSvg({ rounded = true } = {}) {
  const rx = rounded ? '112' : '0';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="Clade Explorer icon">
  <defs>
    <radialGradient id="ce-bg-glow" cx="50%" cy="44%" r="62%">
      <stop offset="0%" stop-color="#163829"/>
      <stop offset="100%" stop-color="#0B1410"/>
    </radialGradient>
    <linearGradient id="ce-stem" x1="256" y1="388" x2="256" y2="286" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F59E0B"/>
      <stop offset="100%" stop-color="#10B981"/>
    </linearGradient>
    <linearGradient id="ce-right" x1="256" y1="286" x2="340" y2="207" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#10B981"/>
      <stop offset="100%" stop-color="#06B6D4"/>
    </linearGradient>
    <linearGradient id="ce-tip-amber" x1="340" y1="207" x2="388" y2="141" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#06B6D4"/>
      <stop offset="100%" stop-color="#F59E0B"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rx}" fill="url(#ce-bg-glow)"/>
  ${rounded ? '<rect x="24" y="24" width="464" height="464" rx="88" fill="none" stroke="#245440" stroke-width="6" stroke-opacity="0.72"/>' : ''}
  <circle cx="256" cy="256" r="158" fill="none" stroke="#1F4D3B" stroke-width="5" stroke-opacity="0.48"/>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <line x1="256" y1="388" x2="256" y2="286" stroke="url(#ce-stem)" stroke-width="28"/>
    <line x1="256" y1="286" x2="172" y2="207" stroke="#10B981" stroke-width="24"/>
    <line x1="256" y1="286" x2="340" y2="207" stroke="url(#ce-right)" stroke-width="24"/>
    <line x1="172" y1="207" x2="124" y2="137" stroke="#34D399" stroke-width="20"/>
    <line x1="172" y1="207" x2="221" y2="128" stroke="#10B981" stroke-width="20"/>
    <line x1="340" y1="207" x2="291" y2="128" stroke="#22D3EE" stroke-width="20"/>
    <line x1="340" y1="207" x2="388" y2="141" stroke="url(#ce-tip-amber)" stroke-width="20"/>
  </g>
  <g>
    <circle cx="256" cy="388" r="30" fill="#F59E0B"/>
    <circle cx="256" cy="388" r="14" fill="#FDE68A"/>
    <circle cx="256" cy="286" r="21" fill="#10B981"/>
    <circle cx="256" cy="286" r="9" fill="#0B1410"/>
    <circle cx="172" cy="207" r="18" fill="#10B981"/>
    <circle cx="172" cy="207" r="7.5" fill="#0B1410"/>
    <circle cx="340" cy="207" r="18" fill="#06B6D4"/>
    <circle cx="340" cy="207" r="7.5" fill="#0B1410"/>
    <circle cx="124" cy="137" r="21" fill="#34D399"/>
    <circle cx="124" cy="137" r="9" fill="#D1FAE5"/>
    <circle cx="221" cy="128" r="20" fill="#10B981"/>
    <circle cx="221" cy="128" r="8.5" fill="#D1FAE5"/>
    <circle cx="291" cy="128" r="20" fill="#22D3EE"/>
    <circle cx="291" cy="128" r="8.5" fill="#CFFAFE"/>
    <circle cx="388" cy="141" r="21" fill="#F59E0B"/>
    <circle cx="388" cy="141" r="9" fill="#FEF3C7"/>
  </g>
</svg>
`;
}

mkdirSync(ICONS_DIR, { recursive: true });

writeFileSync(resolve(ICONS_DIR, 'icon-192.png'), renderIconPng(192, { maskable: false, showFrame: true }));
writeFileSync(resolve(ICONS_DIR, 'icon-512.png'), renderIconPng(512, { maskable: false, showFrame: true }));
writeFileSync(resolve(ICONS_DIR, 'icon-maskable-512.png'), renderIconPng(512, { maskable: true, showFrame: false }));
writeFileSync(resolve(PUBLIC_DIR, 'apple-touch-icon.png'), renderIconPng(180, { maskable: false, showFrame: false }));
writeFileSync(resolve(PUBLIC_DIR, 'favicon.svg'), renderIconSvg({ rounded: true }), 'utf8');
writeFileSync(resolve(ICONS_DIR, 'icon.svg'), renderIconSvg({ rounded: true }), 'utf8');

console.log('Generated 6 first-party Clade Explorer PWA icons in public/.');
