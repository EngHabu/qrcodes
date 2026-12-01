import QRCode from 'qrcode';
import type { CenterOverlay, CircularOptions, ErrorCorrectionLevel } from './types';

export interface FinderOrigin {
  row: number;
  col: number;
  id: 'top-left' | 'top-right' | 'bottom-left';
}

export interface QrMatrix {
  size: number;
  version: number;
  errorCorrectionLevel: ErrorCorrectionLevel;
  modules: boolean[][];
  finders: FinderOrigin[];
}

export interface DecorativeDot {
  /** Grid coordinate in module units relative to QR origin (0,0) = top-left of QR matrix */
  x: number;
  y: number;
}

export interface CircularLayout {
  /** Center of the QR matrix (and circle) in QR module coordinates */
  centerX: number;
  centerY: number;
  /** Inner clear square half-size (QR half-size + quietZone) */
  clearHalfSize: number;
  /** Radius where decorative dots can live */
  dotsMaxRadius: number;
  /** Outer ring centerline radius */
  ringRadius: number;
  /** Total circle radius including ring and outer margin */
  totalRadius: number;
  /** Total viewBox side length in module units */
  viewSize: number;
  /** Offset added to QR module coords to place them in [0, viewSize] */
  offset: number;
  decorativeDots: DecorativeDot[];
}

export function isInFinderPattern(row: number, col: number, size: number): boolean {
  const topLeft = row >= 0 && row < 7 && col >= 0 && col < 7;
  const topRight = row >= 0 && row < 7 && col >= size - 7 && col < size;
  const bottomLeft = row >= size - 7 && row < size && col >= 0 && col < 7;
  return topLeft || topRight || bottomLeft;
}

export function generateQrMatrix(
  data: string,
  errorCorrectionLevel: ErrorCorrectionLevel,
): QrMatrix {
  const safeData = data.length > 0 ? data : ' ';
  const qr = QRCode.create(safeData, { errorCorrectionLevel });
  const size = qr.modules.size;
  const modules: boolean[][] = [];

  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      row.push(Boolean(qr.modules.get(r, c)));
    }
    modules.push(row);
  }

  return {
    size,
    version: qr.version,
    errorCorrectionLevel,
    modules,
    finders: [
      { row: 0, col: 0, id: 'top-left' },
      { row: 0, col: size - 7, id: 'top-right' },
      { row: size - 7, col: 0, id: 'bottom-left' },
    ],
  };
}

export function isOverlayActive(overlay: CenterOverlay): boolean {
  if (overlay.type === 'image') return overlay.imageDataUrl.trim().length > 0;
  if (overlay.type === 'emoji') return overlay.emoji.trim().length > 0;
  return false;
}

export function getEffectiveErrorCorrection(
  requested: ErrorCorrectionLevel,
  overlay: CenterOverlay,
): ErrorCorrectionLevel {
  return isOverlayActive(overlay) ? 'H' : requested;
}

export interface OverlayBox {
  /** Center X in QR module coordinates */
  cx: number;
  /** Center Y in QR module coordinates */
  cy: number;
  /** Diameter / width of the badge in module units */
  badgeSize: number;
  /** Inner content size (logo/emoji) in module units */
  contentSize: number;
  /** Radius for excavation check */
  halfExcavate: number;
}

export function getOverlayBox(matrixSize: number, overlay: CenterOverlay): OverlayBox | null {
  if (!isOverlayActive(overlay)) return null;
  const clampedRatio = Math.max(0.12, Math.min(0.3, overlay.sizeRatio));
  const contentSize = matrixSize * clampedRatio;
  const padding = Math.max(0.2, Math.min(1.8, overlay.padding));
  const badgeSize = contentSize + padding * 2;
  return {
    cx: matrixSize / 2,
    cy: matrixSize / 2,
    badgeSize,
    contentSize,
    halfExcavate: badgeSize / 2,
  };
}

export function isModuleExcavated(
  row: number,
  col: number,
  matrixSize: number,
  overlay: CenterOverlay,
): boolean {
  if (!overlay.excavate) return false;
  if (isInFinderPattern(row, col, matrixSize)) return false;
  const box = getOverlayBox(matrixSize, overlay);
  if (!box) return false;

  // Check if any part of module [col, col+1] x [row, row+1] intersects the badge
  const mx = col + 0.5;
  const my = row + 0.5;
  const dx = Math.abs(mx - box.cx);
  const dy = Math.abs(my - box.cy);
  const margin = 0.45; // clear modules touching the badge edge cleanly

  if (overlay.shape === 'circle') {
    const dist = Math.hypot(dx, dy);
    return dist < box.halfExcavate + margin;
  }
  return dx < box.halfExcavate + margin && dy < box.halfExcavate + margin;
}

/** Deterministic PRNG (mulberry32) so circular decorative dots are stable across renders & exports */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashMatrix(matrix: QrMatrix): number {
  let h = 2166136261;
  for (let r = 0; r < matrix.size; r++) {
    const row = matrix.modules[r];
    if (!row) continue;
    for (let c = 0; c < matrix.size; c++) {
      h ^= row[c] ? 1 : 0;
      h = Math.imul(h, 16777619);
    }
  }
  return h >>> 0;
}

/**
 * Computes a scannable circular QR layout:
 * - Preserves an untouched axis-aligned square quiet zone around the QR matrix
 *   so standard iOS/Android camera scanners and jsQR decode reliably.
 * - Fills the four outer crescents between the clear quiet-zone square and the circular boundary
 *   with deterministic decorative dots matching the QR grid pitch.
 */
export function computeCircularLayout(
  matrix: QrMatrix,
  quietZone: number,
  circular: CircularOptions,
): CircularLayout {
  const N = matrix.size;
  const centerX = N / 2;
  const centerY = N / 2;
  // Minimum 2 modules quiet zone around QR matrix inside circle to guarantee scannability
  const safeQuiet = Math.max(2, quietZone);
  const clearHalfSize = N / 2 + safeQuiet;

  // Radius that circumscribes the clear quiet-zone square, plus decorative margin
  const cornerDist = clearHalfSize * Math.SQRT2;
  const dotsMaxRadius = cornerDist + 1.2;
  const ringWidth = circular.showOuterRing ? Math.max(0.3, Math.min(2, circular.ringWidth)) : 0;
  const ringGap = circular.showOuterRing ? 0.9 : 0;
  const ringRadius = dotsMaxRadius + ringGap + ringWidth / 2;
  const outerPad = Math.max(1.5, ringWidth + 1.2);
  const totalRadius = (circular.showOuterRing ? ringRadius + ringWidth / 2 : dotsMaxRadius) + outerPad;
  const viewSize = totalRadius * 2;
  const offset = totalRadius - N / 2;

  const decorativeDots: DecorativeDot[] = [];
  const density = Math.max(0, Math.min(1, circular.decorativeDensity));
  if (density > 0) {
    const rand = mulberry32(hashMatrix(matrix) ^ (N * 2654435761));
    const minCoord = Math.floor(centerX - dotsMaxRadius - 1);
    const maxCoord = Math.ceil(centerX + dotsMaxRadius + 1);

    for (let row = minCoord; row <= maxCoord; row++) {
      for (let col = minCoord; col <= maxCoord; col++) {
        const cx = col + 0.5;
        const cy = row + 0.5;
        const dx = Math.abs(cx - centerX);
        const dy = Math.abs(cy - centerY);

        // Strictly outside the clear quiet-zone square (with 0.5 module buffer for full dot clearance)
        const outsideClearSquare = dx > clearHalfSize + 0.5 || dy > clearHalfSize + 0.5;
        if (!outsideClearSquare) continue;

        // Strictly inside the decorative dot circle
        const dist = Math.hypot(dx, dy);
        if (dist + 0.55 > dotsMaxRadius) continue;

        // Slight radial taper near the very edge for organic balance
        const edgeRatio = dist / dotsMaxRadius;
        const prob = edgeRatio > 0.9 ? density * 0.72 : density;
        if (rand() < prob) {
          decorativeDots.push({ x: col, y: row });
        }
      }
    }
  }

  return {
    centerX,
    centerY,
    clearHalfSize,
    dotsMaxRadius,
    ringRadius,
    totalRadius,
    viewSize,
    offset,
    decorativeDots,
  };
}
