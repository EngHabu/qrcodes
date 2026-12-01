import {
  computeCircularLayout,
  generateQrMatrix,
  getEffectiveErrorCorrection,
  getOverlayBox,
  isInFinderPattern,
  isModuleExcavated,
  isOverlayActive,
  type CircularLayout,
  type QrMatrix,
} from './qrMatrix';
import type {
  DotStyle,
  EyeDotStyle,
  EyeFrameStyle,
  FillStyle,
  QrStyleConfig,
} from './types';

function fmt(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Builds an SVG path for a rectangle with independent corner radii [tl, tr, br, bl].
 */
export function roundedRectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  radii: [number, number, number, number],
): string {
  const maxR = Math.min(w, h) / 2;
  const tl = Math.max(0, Math.min(radii[0], maxR));
  const tr = Math.max(0, Math.min(radii[1], maxR));
  const br = Math.max(0, Math.min(radii[2], maxR));
  const bl = Math.max(0, Math.min(radii[3], maxR));

  const parts: string[] = [];
  parts.push(`M${fmt(x + tl)} ${fmt(y)}`);
  parts.push(`H${fmt(x + w - tr)}`);
  if (tr > 0) parts.push(`A${fmt(tr)} ${fmt(tr)} 0 0 1 ${fmt(x + w)} ${fmt(y + tr)}`);
  parts.push(`V${fmt(y + h - br)}`);
  if (br > 0) parts.push(`A${fmt(br)} ${fmt(br)} 0 0 1 ${fmt(x + w - br)} ${fmt(y + h)}`);
  parts.push(`H${fmt(x + bl)}`);
  if (bl > 0) parts.push(`A${fmt(bl)} ${fmt(bl)} 0 0 1 ${fmt(x)} ${fmt(y + h - bl)}`);
  parts.push(`V${fmt(y + tl)}`);
  if (tl > 0) parts.push(`A${fmt(tl)} ${fmt(tl)} 0 0 1 ${fmt(x + tl)} ${fmt(y)}`);
  parts.push('Z');
  return parts.join('');
}

function circlePath(cx: number, cy: number, r: number): string {
  return `M${fmt(cx - r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)}Z`;
}

export interface NeighborFlags {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

export function buildModulePath(
  x: number,
  y: number,
  style: DotStyle,
  neighbors: NeighborFlags,
): string {
  // Subtle bleed on connected edges eliminates hairline subpixel gaps in SVG renderers
  const bleed = 0.012;
  switch (style) {
    case 'square': {
      const rx = x - (neighbors.left ? bleed : 0);
      const ry = y - (neighbors.top ? bleed : 0);
      const rw = 1 + (neighbors.left ? bleed : 0) + (neighbors.right ? bleed : 0);
      const rh = 1 + (neighbors.top ? bleed : 0) + (neighbors.bottom ? bleed : 0);
      return `M${fmt(rx)} ${fmt(ry)}H${fmt(rx + rw)}V${fmt(ry + rh)}H${fmt(rx)}Z`;
    }
    case 'dots': {
      return circlePath(x + 0.5, y + 0.5, 0.47);
    }
    case 'diamond': {
      // Faceted diamond-cut modules: isolated dots form sharp 4-point diamonds while
      // orthogonally connected runs bridge cleanly so alignment patterns scan reliably.
      const rx = x - (neighbors.left ? bleed : 0);
      const ry = y - (neighbors.top ? bleed : 0);
      const rw = 1 + (neighbors.left ? bleed : 0) + (neighbors.right ? bleed : 0);
      const rh = 1 + (neighbors.top ? bleed : 0) + (neighbors.bottom ? bleed : 0);

      const isolated = !neighbors.top && !neighbors.right && !neighbors.bottom && !neighbors.left;
      if (isolated) {
        const pad = 0.02;
        return `M${fmt(x + 0.5)} ${fmt(y + pad)}L${fmt(x + 1 - pad)} ${fmt(y + 0.5)}L${fmt(
          x + 0.5,
        )} ${fmt(y + 1 - pad)}L${fmt(x + pad)} ${fmt(y + 0.5)}Z`;
      }

      const b = 0.42;
      const tl = !neighbors.top && !neighbors.left ? b : 0;
      const tr = !neighbors.top && !neighbors.right ? b : 0;
      const br = !neighbors.bottom && !neighbors.right ? b : 0;
      const bl = !neighbors.bottom && !neighbors.left ? b : 0;

      return `M${fmt(rx + tl)} ${fmt(ry)}H${fmt(rx + rw - tr)}L${fmt(rx + rw)} ${fmt(
        ry + tr,
      )}V${fmt(ry + rh - br)}L${fmt(rx + rw - br)} ${fmt(ry + rh)}H${fmt(rx + bl)}L${fmt(
        rx,
      )} ${fmt(ry + rh - bl)}V${fmt(ry + tl)}Z`;
    }
    case 'rounded':
    case 'extra-rounded':
    case 'classy':
    case 'classy-rounded': {
      const rx = x - (neighbors.left ? bleed : 0);
      const ry = y - (neighbors.top ? bleed : 0);
      const rw = 1 + (neighbors.left ? bleed : 0) + (neighbors.right ? bleed : 0);
      const rh = 1 + (neighbors.top ? bleed : 0) + (neighbors.bottom ? bleed : 0);

      const tlExposed = !neighbors.top && !neighbors.left;
      const trExposed = !neighbors.top && !neighbors.right;
      const brExposed = !neighbors.bottom && !neighbors.right;
      const blExposed = !neighbors.bottom && !neighbors.left;

      let radii: [number, number, number, number];
      if (style === 'rounded') {
        const r = 0.34;
        radii = [
          tlExposed ? r : 0,
          trExposed ? r : 0,
          brExposed ? r : 0,
          blExposed ? r : 0,
        ];
      } else if (style === 'extra-rounded') {
        const r = 0.5;
        radii = [
          tlExposed ? r : 0,
          trExposed ? r : 0,
          brExposed ? r : 0,
          blExposed ? r : 0,
        ];
      } else if (style === 'classy') {
        const r = 0.48;
        radii = [tlExposed ? r : 0, 0, brExposed ? r : 0, 0];
      } else {
        // classy-rounded
        radii = [
          tlExposed ? 0.48 : 0,
          trExposed ? 0.2 : 0,
          brExposed ? 0.48 : 0,
          blExposed ? 0.2 : 0,
        ];
      }
      return roundedRectPath(rx, ry, rw, rh, radii);
    }
  }
}

export function buildEyeFramePath(
  x: number,
  y: number,
  style: EyeFrameStyle,
): string {
  switch (style) {
    case 'square': {
      const outer = `M${fmt(x)} ${fmt(y)}H${fmt(x + 7)}V${fmt(y + 7)}H${fmt(x)}Z`;
      const inner = `M${fmt(x + 1)} ${fmt(y + 1)}H${fmt(x + 6)}V${fmt(y + 6)}H${fmt(x + 1)}Z`;
      return `${outer}${inner}`;
    }
    case 'rounded': {
      const outer = roundedRectPath(x, y, 7, 7, [1.75, 1.75, 1.75, 1.75]);
      const inner = roundedRectPath(x + 1, y + 1, 5, 5, [1.0, 1.0, 1.0, 1.0]);
      return `${outer}${inner}`;
    }
    case 'circle': {
      const outer = circlePath(x + 3.5, y + 3.5, 3.5);
      const inner = circlePath(x + 3.5, y + 3.5, 2.5);
      return `${outer}${inner}`;
    }
    case 'leaf': {
      const outer = roundedRectPath(x, y, 7, 7, [2.5, 0.35, 2.5, 0.35]);
      const inner = roundedRectPath(x + 1, y + 1, 5, 5, [1.65, 0.2, 1.65, 0.2]);
      return `${outer}${inner}`;
    }
  }
}

export function buildEyeDotPath(
  x: number,
  y: number,
  style: EyeDotStyle,
): string {
  const dx = x + 2;
  const dy = y + 2;
  switch (style) {
    case 'square':
      return `M${fmt(dx)} ${fmt(dy)}H${fmt(dx + 3)}V${fmt(dy + 3)}H${fmt(dx)}Z`;
    case 'rounded':
      return roundedRectPath(dx, dy, 3, 3, [0.85, 0.85, 0.85, 0.85]);
    case 'circle':
      return circlePath(dx + 1.5, dy + 1.5, 1.5);
    case 'leaf':
      return roundedRectPath(dx, dy, 3, 3, [1.2, 0.2, 1.2, 0.2]);
  }
}

function buildFillDef(fill: FillStyle, viewSize: number, gradId: string): { def: string; attr: string } {
  if (fill.type === 'solid') {
    return { def: '', attr: escapeXml(fill.color1) };
  }
  if (fill.type === 'linear') {
    const rad = ((fill.rotation % 360) * Math.PI) / 180;
    const cx = viewSize / 2;
    const cy = viewSize / 2;
    const r = viewSize / 2;
    const x1 = cx - Math.cos(rad) * r;
    const y1 = cy - Math.sin(rad) * r;
    const x2 = cx + Math.cos(rad) * r;
    const y2 = cy + Math.sin(rad) * r;
    const def = `<linearGradient id="${gradId}" gradientUnits="userSpaceOnUse" x1="${fmt(x1)}" y1="${fmt(
      y1,
    )}" x2="${fmt(x2)}" y2="${fmt(y2)}"><stop offset="0%" stop-color="${escapeXml(
      fill.color1,
    )}"/><stop offset="100%" stop-color="${escapeXml(fill.color2)}"/></linearGradient>`;
    return { def, attr: `url(#${gradId})` };
  }
  const c = viewSize / 2;
  const def = `<radialGradient id="${gradId}" gradientUnits="userSpaceOnUse" cx="${fmt(
    c,
  )}" cy="${fmt(c)}" r="${fmt(c)}"><stop offset="0%" stop-color="${escapeXml(
    fill.color1,
  )}"/><stop offset="100%" stop-color="${escapeXml(fill.color2)}"/></radialGradient>`;
  return { def, attr: `url(#${gradId})` };
}

export interface RenderedQrResult {
  svg: string;
  matrix: QrMatrix;
  effectiveEcc: 'L' | 'M' | 'Q' | 'H';
  viewSize: number;
  offset: number;
  circularLayout: CircularLayout | null;
}

export function renderQrSvg(
  data: string,
  style: QrStyleConfig,
  pixelSize = 512,
): RenderedQrResult {
  const effectiveEcc = getEffectiveErrorCorrection(style.errorCorrectionLevel, style.overlay);
  const matrix = generateQrMatrix(data, effectiveEcc);
  const N = matrix.size;
  const quiet = Math.max(1, Math.min(8, Math.round(style.quietZone)));

  const circularLayout = style.circular.enabled
    ? computeCircularLayout(matrix, quiet, style.circular)
    : null;

  const viewSize = circularLayout ? circularLayout.viewSize : N + quiet * 2;
  const offset = circularLayout ? circularLayout.offset : quiet;

  const gradId = 'qr-fg-grad';
  const clipId = 'qr-logo-clip';
  const fillInfo = buildFillDef(style.foreground, viewSize, gradId);

  const defs: string[] = [];
  if (fillInfo.def) defs.push(fillInfo.def);

  const overlayBox = getOverlayBox(N, style.overlay);
  if (overlayBox && style.overlay.type === 'image' && isOverlayActive(style.overlay)) {
    const cx = offset + overlayBox.cx;
    const cy = offset + overlayBox.cy;
    const half = overlayBox.contentSize / 2;
    if (style.overlay.shape === 'circle') {
      defs.push(
        `<clipPath id="${clipId}"><circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(half)}"/></clipPath>`,
      );
    } else {
      const r = overlayBox.contentSize * 0.18;
      defs.push(
        `<clipPath id="${clipId}"><rect x="${fmt(cx - half)}" y="${fmt(cy - half)}" width="${fmt(
          overlayBox.contentSize,
        )}" height="${fmt(overlayBox.contentSize)}" rx="${fmt(r)}" ry="${fmt(r)}"/></clipPath>`,
      );
    }
  }

  // Build data module paths (excluding finder patterns and excavated center)
  const isActiveData = (r: number, c: number): boolean => {
    if (r < 0 || c < 0 || r >= N || c >= N) return false;
    if (isInFinderPattern(r, c, N)) return false;
    if (isModuleExcavated(r, c, N, style.overlay)) return false;
    return Boolean(matrix.modules[r]?.[c]);
  };

  const dataPaths: string[] = [];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (!isActiveData(r, c)) continue;
      const neighbors: NeighborFlags = {
        top: isActiveData(r - 1, c),
        right: isActiveData(r, c + 1),
        bottom: isActiveData(r + 1, c),
        left: isActiveData(r, c - 1),
      };
      dataPaths.push(buildModulePath(offset + c, offset + r, style.dotStyle, neighbors));
    }
  }

  // Decorative dots in circular mode
  if (circularLayout && circularLayout.decorativeDots.length > 0) {
    const decSet = new Set<string>();
    for (const d of circularLayout.decorativeDots) {
      decSet.add(`${d.x},${d.y}`);
    }
    for (const d of circularLayout.decorativeDots) {
      const neighbors: NeighborFlags = {
        top: decSet.has(`${d.x},${d.y - 1}`),
        right: decSet.has(`${d.x + 1},${d.y}`),
        bottom: decSet.has(`${d.x},${d.y + 1}`),
        left: decSet.has(`${d.x - 1},${d.y}`),
      };
      dataPaths.push(buildModulePath(offset + d.x, offset + d.y, style.dotStyle, neighbors));
    }
  }

  // Finder eye paths
  const eyeFramePaths: string[] = [];
  const eyeDotPaths: string[] = [];
  for (const finder of matrix.finders) {
    const fx = offset + finder.col;
    const fy = offset + finder.row;
    eyeFramePaths.push(buildEyeFramePath(fx, fy, style.eyeFrameStyle));
    eyeDotPaths.push(buildEyeDotPath(fx, fy, style.eyeDotStyle));
  }

  const eyeFrameFill = style.useCustomEyeColors ? escapeXml(style.eyeFrameColor) : fillInfo.attr;
  const eyeDotFill = style.useCustomEyeColors ? escapeXml(style.eyeDotColor) : fillInfo.attr;

  const layers: string[] = [];

  // Background layer
  if (!style.transparentBackground) {
    const bg = escapeXml(style.backgroundColor);
    if (circularLayout) {
      const c = viewSize / 2;
      layers.push(`<circle cx="${fmt(c)}" cy="${fmt(c)}" r="${fmt(circularLayout.totalRadius)}" fill="${bg}"/>`);
    } else {
      layers.push(`<rect x="0" y="0" width="${fmt(viewSize)}" height="${fmt(viewSize)}" fill="${bg}"/>`);
    }
  }

  // Circular outer ring
  if (circularLayout && style.circular.showOuterRing) {
    const c = viewSize / 2;
    const sw = Math.max(0.3, Math.min(2, style.circular.ringWidth));
    layers.push(
      `<circle cx="${fmt(c)}" cy="${fmt(c)}" r="${fmt(
        circularLayout.ringRadius,
      )}" fill="none" stroke="${fillInfo.attr}" stroke-width="${fmt(sw)}"/>`,
    );
  }

  // Data modules
  if (dataPaths.length > 0) {
    layers.push(`<path d="${dataPaths.join('')}" fill="${fillInfo.attr}"/>`);
  }

  // Finder eyes
  if (eyeFramePaths.length > 0) {
    layers.push(`<path d="${eyeFramePaths.join('')}" fill="${eyeFrameFill}" fill-rule="evenodd"/>`);
  }
  if (eyeDotPaths.length > 0) {
    layers.push(`<path d="${eyeDotPaths.join('')}" fill="${eyeDotFill}"/>`);
  }

  // Center overlay (logo image or emoji)
  if (overlayBox && isOverlayActive(style.overlay)) {
    const cx = offset + overlayBox.cx;
    const cy = offset + overlayBox.cy;
    const halfBadge = overlayBox.badgeSize / 2;
    const badgeFill = escapeXml(
      style.overlay.bgColor || (style.transparentBackground ? '#ffffff' : style.backgroundColor),
    );

    if (style.overlay.shape === 'circle') {
      layers.push(`<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(halfBadge)}" fill="${badgeFill}"/>`);
    } else {
      const br = overlayBox.badgeSize * 0.22;
      layers.push(
        `<rect x="${fmt(cx - halfBadge)}" y="${fmt(cy - halfBadge)}" width="${fmt(
          overlayBox.badgeSize,
        )}" height="${fmt(overlayBox.badgeSize)}" rx="${fmt(br)}" ry="${fmt(br)}" fill="${badgeFill}"/>`,
      );
    }

    if (style.overlay.type === 'image') {
      const halfImg = overlayBox.contentSize / 2;
      layers.push(
        `<image href="${escapeXml(style.overlay.imageDataUrl)}" x="${fmt(cx - halfImg)}" y="${fmt(
          cy - halfImg,
        )}" width="${fmt(overlayBox.contentSize)}" height="${fmt(
          overlayBox.contentSize,
        )}" preserveAspectRatio="xMidYMid meet" clip-path="url(#${clipId})"/>`,
      );
    } else if (style.overlay.type === 'emoji') {
      const fontSize = overlayBox.contentSize * 0.82;
      layers.push(
        `<text x="${fmt(cx)}" y="${fmt(cy)}" text-anchor="middle" dominant-baseline="central" font-size="${fmt(
          fontSize,
        )}" font-family="'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif">${escapeXml(
          style.overlay.emoji,
        )}</text>`,
      );
    }
  }

  const defsBlock = defs.length > 0 ? `<defs>${defs.join('')}</defs>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmt(viewSize)} ${fmt(
    viewSize,
  )}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="QR Code">${defsBlock}${layers.join(
    '',
  )}</svg>`;

  return {
    svg,
    matrix,
    effectiveEcc,
    viewSize,
    offset,
    circularLayout,
  };
}

/**
 * Renders an SVG string to a high-resolution PNG Blob in the browser using Canvas 2D.
 */
export async function renderSvgToPngBlob(svg: string, resolutionPx: number): Promise<Blob> {
  const sizedSvg = svg
    .replace(/width="\d+"/, `width="${resolutionPx}"`)
    .replace(/height="\d+"/, `height="${resolutionPx}"`);

  const svgBlob = new Blob([sizedSvg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to rasterize SVG to PNG.'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = resolutionPx;
    canvas.height = resolutionPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, resolutionPx, resolutionPx);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas PNG export failed.'));
      }, 'image/png');
    });

    return pngBlob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function createDefaultStyleConfig(): QrStyleConfig {
  return {
    dotStyle: 'rounded',
    eyeFrameStyle: 'rounded',
    eyeDotStyle: 'rounded',
    foreground: {
      type: 'solid',
      color1: '#0f172a',
      color2: '#2563eb',
      rotation: 45,
    },
    eyeFrameColor: '#0f172a',
    eyeDotColor: '#2563eb',
    useCustomEyeColors: false,
    backgroundColor: '#ffffff',
    transparentBackground: false,
    errorCorrectionLevel: 'M',
    quietZone: 4,
    overlay: {
      type: 'none',
      imageDataUrl: '',
      emoji: '🚀',
      sizeRatio: 0.22,
      padding: 0.65,
      shape: 'rounded-square',
      bgColor: '#ffffff',
      excavate: true,
    },
    circular: {
      enabled: false,
      showOuterRing: true,
      ringWidth: 0.75,
      decorativeDensity: 0.48,
    },
  };
}
