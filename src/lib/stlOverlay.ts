import type { CenterOverlay } from './types';

export interface ReliefPt2 {
  x: number;
  y: number;
}

export interface StlTriangulatedShape {
  /** Normalized coordinates in [-0.5, 0.5] x [-0.5, 0.5], +Y up */
  vertices: ReliefPt2[];
  /** CCW triangles indexing into vertices */
  triangles: Array<[number, number, number]>;
  /** Boundary loops indexing into vertices (outer CCW, holes CW) */
  loops: number[][];
}

export type StlOverlayRelief =
  | {
      kind: 'polygons';
      shapes: StlTriangulatedShape[];
    }
  | {
      kind: 'bitmap';
      width: number;
      height: number;
      /** Row-major 0/1 mask (row 0 = top) */
      cells: Uint8Array;
    };

function signedArea(pts: ReliefPt2[]): number {
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    area2 += a.x * b.y - b.x * a.y;
  }
  return area2 / 2;
}

function cleanLoop(raw: ReliefPt2[], minDist: number): ReliefPt2[] {
  const dedup: ReliefPt2[] = [];
  for (const pt of raw) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > minDist) {
      dedup.push({ x: pt.x, y: pt.y });
    }
  }
  while (
    dedup.length > 1 &&
    Math.hypot(
      dedup[0]!.x - dedup[dedup.length - 1]!.x,
      dedup[0]!.y - dedup[dedup.length - 1]!.y,
    ) <= minDist
  ) {
    dedup.pop();
  }
  if (dedup.length < 3) return [];

  // Remove nearly collinear intermediate vertices to prevent zero-area cap triangles
  const simplified: ReliefPt2[] = [];
  const n = dedup.length;
  for (let i = 0; i < n; i++) {
    const prev = dedup[(i - 1 + n) % n]!;
    const curr = dedup[i]!;
    const next = dedup[(i + 1) % n]!;
    const ux = curr.x - prev.x;
    const uy = curr.y - prev.y;
    const vx = next.x - curr.x;
    const vy = next.y - curr.y;
    const cross = Math.abs(ux * vy - uy * vx);
    const segLen = Math.hypot(next.x - prev.x, next.y - prev.y) || 1;
    if (cross / segLen > minDist * 0.25) {
      simplified.push(curr);
    }
  }
  return simplified.length >= 3 ? simplified : dedup;
}

function decodeSvgDataUrl(dataUrl: string): string | null {
  const match = dataUrl.match(/^data:image\/svg\+xml([^,]*),(.*)$/is);
  if (!match) return null;
  const meta = match[1] ?? '';
  const payload = match[2] ?? '';
  try {
    if (/;base64/i.test(meta)) {
      const binary = atob(payload.replace(/\s+/g, ''));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new TextDecoder().decode(bytes);
    }
    return decodeURIComponent(payload);
  } catch {
    return null;
  }
}

function isNearlyWhiteColor(color: string | undefined): boolean {
  if (!color) return false;
  const c = color.trim().toLowerCase();
  return c === '#fff' || c === '#ffffff' || c === 'white' || c === 'rgb(255,255,255)' || c === 'rgb(255, 255, 255)';
}

/**
 * Parses an SVG string into normalized, strictly manifold-verified triangulated 2D shapes.
 * Returns null if the SVG is stroke-only, unparseable, or contains self-intersecting paths
 * (in which case callers can seamlessly fall back to canvas silhouette extraction).
 */
export async function extractSvgVectorRelief(svgText: string): Promise<StlOverlayRelief | null> {
  if (typeof DOMParser === 'undefined') return null;
  try {
    const [{ SVGLoader }, THREE] = await Promise.all([
      import('three/examples/jsm/loaders/SVGLoader.js'),
      import('three'),
    ]);

    const loader = new SVGLoader();
    const parsed = loader.parse(svgText);
    if (!parsed.paths || parsed.paths.length === 0) return null;

    interface RawPoly {
      outer: ReliefPt2[];
      holes: ReliefPt2[][];
      fill?: string;
    }

    const rawPolys: RawPoly[] = [];
    let hasStrokeOnly = false;

    for (const shapePath of parsed.paths) {
      const style = (shapePath.userData?.style ?? {}) as Record<string, string | undefined>;
      const fill = style.fill;
      const stroke = style.stroke;
      const fillOpacity = style.fillOpacity !== undefined ? Number(style.fillOpacity) : 1;
      const opacity = style.opacity !== undefined ? Number(style.opacity) : 1;

      if (opacity === 0) continue;
      if (fill === 'none' || fillOpacity === 0) {
        if (stroke && stroke !== 'none') {
          hasStrokeOnly = true;
        }
        continue;
      }

      const shapes = SVGLoader.createShapes(shapePath);
      for (const shape of shapes) {
        const extracted = shape.extractPoints(10);
        const outer = extracted.shape.map((v) => ({ x: v.x, y: v.y }));
        const holes = extracted.holes.map((h) => h.map((v) => ({ x: v.x, y: v.y })));
        if (outer.length >= 3) {
          rawPolys.push({ outer, holes, fill });
        }
      }
    }

    // If the SVG relies on strokes (e.g. outline icons) or has no filled paths, use raster fallback
    if (rawPolys.length === 0 || (hasStrokeOnly && rawPolys.length === 0)) {
      return null;
    }

    // Compute overall bounds
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const poly of rawPolys) {
      for (const pt of poly.outer) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const totalArea = spanX * spanY;
    if (!(spanX > 1e-6 && spanY > 1e-6)) return null;

    // Filter out full-canvas white background rectangles if other foreground paths exist
    const filteredPolys =
      rawPolys.length > 1
        ? rawPolys.filter((poly) => {
            if (!isNearlyWhiteColor(poly.fill)) return true;
            const area = Math.abs(signedArea(poly.outer));
            return area < totalArea * 0.85;
          })
        : rawPolys;

    // Recompute tight bounds on foreground polygons
    minX = Infinity;
    maxX = -Infinity;
    minY = Infinity;
    maxY = -Infinity;
    for (const poly of filteredPolys) {
      for (const pt of poly.outer) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
    const fgSpan = Math.max(maxX - minX, maxY - minY);
    if (!(fgSpan > 1e-6)) return null;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const scale = 0.92 / fgSpan; // Slight margin inside excavated window

    // Flip Y from SVG (+Y down) to STL (+Y up)
    const normPt = (p: ReliefPt2): ReliefPt2 => ({
      x: (p.x - cx) * scale,
      y: -(p.y - cy) * scale,
    });

    const triangulated: StlTriangulatedShape[] = [];
    for (const poly of filteredPolys) {
      const outerRaw = cleanLoop(poly.outer.map(normPt), 0.002);
      if (outerRaw.length < 3) continue;
      const outerArea = signedArea(outerRaw);
      if (Math.abs(outerArea) < 1e-5) continue;
      // Enforce CCW outer loop (+area)
      const outer = outerArea > 0 ? outerRaw : [...outerRaw].reverse();

      const holes: ReliefPt2[][] = [];
      for (const h of poly.holes) {
        const cleaned = cleanLoop(h.map(normPt), 0.002);
        if (cleaned.length < 3) continue;
        const hArea = signedArea(cleaned);
        if (Math.abs(hArea) < 1e-5) continue;
        // Enforce CW hole loop (-area)
        holes.push(hArea < 0 ? cleaned : [...cleaned].reverse());
      }

      const outerVecs = outer.map((p) => new THREE.Vector2(p.x, p.y));
      const holeVecs = holes.map((h) => h.map((p) => new THREE.Vector2(p.x, p.y)));
      const faces = THREE.ShapeUtils.triangulateShape(outerVecs, holeVecs);

      const vertices: ReliefPt2[] = [...outer];
      const loops: number[][] = [outer.map((_, i) => i)];
      for (const h of holes) {
        const start = vertices.length;
        for (const pt of h) vertices.push(pt);
        loops.push(h.map((_, i) => start + i));
      }

      const validTris: Array<[number, number, number]> = [];
      let allTrisValid = faces.length > 0;
      for (const face of faces) {
        const [a, b, c] = face;
        if (a === undefined || b === undefined || c === undefined) {
          allTrisValid = false;
          break;
        }
        const pa = vertices[a]!;
        const pb = vertices[b]!;
        const pc = vertices[c]!;
        const cross = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x);
        if (cross <= 1e-9) {
          allTrisValid = false;
          break;
        }
        validTris.push([a, b, c]);
      }

      if (!allTrisValid) {
        // Fall back to raster silhouette if a complex SVG path yields degenerate triangles
        return null;
      }

      triangulated.push({ vertices, triangles: validTris, loops });
    }

    if (triangulated.length === 0) return null;
    // If stroke-only elements exist alongside fills, rasterize so strokes are preserved too
    if (hasStrokeOnly) return null;

    return { kind: 'polygons', shapes: triangulated };
  } catch {
    return null;
  }
}

function cropAndNormalizeMask(
  src: Uint8Array,
  srcSize: number,
  outSize = 48,
): StlOverlayRelief | null {
  let minX = srcSize;
  let maxX = -1;
  let minY = srcSize;
  let maxY = -1;
  for (let y = 0; y < srcSize; y++) {
    for (let x = 0; x < srcSize; x++) {
      if (src[y * srcSize + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const maxDim = Math.max(cropW, cropH);
  const pad = 2;
  const targetSpan = outSize - pad * 2;
  const out = new Uint8Array(outSize * outSize);
  let count = 0;

  for (let oy = pad; oy < outSize - pad; oy++) {
    for (let ox = pad; ox < outSize - pad; ox++) {
      const nx = (ox - pad + 0.5) / targetSpan;
      const ny = (oy - pad + 0.5) / targetSpan;
      const sx = Math.floor(minX + (nx * maxDim - (maxDim - cropW) / 2));
      const sy = Math.floor(minY + (ny * maxDim - (maxDim - cropH) / 2));
      if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY && src[sy * srcSize + sx]) {
        out[oy * outSize + ox] = 1;
        count++;
      }
    }
  }
  if (count === 0) return null;
  return { kind: 'bitmap', width: outSize, height: outSize, cells: out };
}

function extractEmojiBitmapRelief(emoji: string): StlOverlayRelief | null {
  if (typeof document === 'undefined') return null;
  const trimmed = emoji.trim();
  if (!trimmed) return null;

  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000000';
  ctx.font = `${Math.round(size * 0.72)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.fillText(trimmed, size / 2, size / 2 + 2);

  const img = ctx.getImageData(0, 0, size, size).data;
  const raw = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const a = img[i * 4 + 3]!;
    raw[i] = a > 72 ? 1 : 0;
  }
  return cropAndNormalizeMask(raw, size, 48);
}

async function extractImageBitmapRelief(dataUrl: string): Promise<StlOverlayRelief | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  const imgEl = await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
  if (!imgEl) return null;

  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  const nw = imgEl.naturalWidth || size;
  const nh = imgEl.naturalHeight || size;
  const scale = Math.min((size - 4) / nw, (size - 4) / nh);
  const dw = nw * scale;
  const dh = nh * scale;
  ctx.drawImage(imgEl, (size - dw) / 2, (size - dh) / 2, dw, dh);

  const data = ctx.getImageData(0, 0, size, size).data;
  let transparentPixels = 0;
  for (let i = 0; i < size * size; i++) {
    if (data[i * 4 + 3]! < 30) transparentPixels++;
  }

  const raw = new Uint8Array(size * size);
  const hasTransparency = transparentPixels > size * size * 0.05;

  if (hasTransparency) {
    // Check if the opaque region has bright background fill (e.g. icon on a solid circle)
    for (let i = 0; i < size * size; i++) {
      raw[i] = data[i * 4 + 3]! > 80 ? 1 : 0;
    }
  } else {
    // Sample corners to detect solid background color (e.g. white JPG background)
    const corners = [
      0,
      size - 1,
      (size - 1) * size,
      size * size - 1,
    ];
    let bgR = 0;
    let bgG = 0;
    let bgB = 0;
    for (const idx of corners) {
      bgR += data[idx * 4]!;
      bgG += data[idx * 4 + 1]!;
      bgB += data[idx * 4 + 2]!;
    }
    bgR /= 4;
    bgG /= 4;
    bgB /= 4;

    for (let i = 0; i < size * size; i++) {
      const dr = data[i * 4]! - bgR;
      const dg = data[i * 4 + 1]! - bgG;
      const db = data[i * 4 + 2]! - bgB;
      const dist = Math.hypot(dr, dg, db);
      raw[i] = dist > 45 ? 1 : 0;
    }
  }

  return cropAndNormalizeMask(raw, size, 48);
}

/**
 * Extracts 3D-extrudable relief geometry from the current center overlay
 * (SVG vector shapes when possible, otherwise a crisp silhouette bitmap).
 */
export async function extractOverlayRelief(
  overlay: CenterOverlay,
): Promise<StlOverlayRelief | null> {
  if (overlay.type === 'none') return null;

  if (overlay.type === 'emoji') {
    return extractEmojiBitmapRelief(overlay.emoji);
  }

  if (overlay.type === 'image' && overlay.imageDataUrl) {
    if (/^data:image\/svg\+xml/i.test(overlay.imageDataUrl)) {
      const svgText = decodeSvgDataUrl(overlay.imageDataUrl);
      if (svgText) {
        const vectorRelief = await extractSvgVectorRelief(svgText);
        if (vectorRelief) return vectorRelief;
      }
    }
    return extractImageBitmapRelief(overlay.imageDataUrl);
  }

  return null;
}
