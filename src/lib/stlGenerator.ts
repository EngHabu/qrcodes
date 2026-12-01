import {
  computeCircularLayout,
  generateQrMatrix,
  getEffectiveErrorCorrection,
  isInFinderPattern,
  isModuleExcavated,
  type QrMatrix,
} from './qrMatrix';
import type { StlOverlayRelief } from './stlOverlay';
import type {
  DotStyle,
  EyeDotStyle,
  EyeFrameStyle,
  QrStyleConfig,
  StlAttachmentType,
  StlConfig,
} from './types';

interface Pt2 {
  x: number;
  y: number;
}

class MeshBuilder {
  private tris: number[] = [];
  /** 0 = base plate, 1 = relief / raised features (for dual-color 3D preview) */
  private partIds: number[] = [];

  addTriangle(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    partId: number,
  ): void {
    // Compute cross product to reject degenerate zero-area triangles
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const lenSq = nx * nx + ny * ny + nz * nz;
    if (lenSq < 1e-18) return;

    this.tris.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.partIds.push(partId);
  }

  /**
   * Extrudes a simple convex (or star-shaped around centroid) CCW 2D polygon from z0 to z1.
   * Produces a strictly watertight closed 2-manifold solid.
   */
  addExtrudedConvexPolygon(points: Pt2[], z0: number, z1: number, partId: number): void {
    const n = points.length;
    if (n < 3 || z1 <= z0) return;

    // Centroid for clean fan triangulation
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < n; i++) {
      cx += points[i]!.x;
      cy += points[i]!.y;
    }
    cx /= n;
    cy /= n;

    // Top cap (+Z, CCW) and bottom cap (-Z, CW)
    for (let i = 0; i < n; i++) {
      const a = points[i]!;
      const b = points[(i + 1) % n]!;
      this.addTriangle(cx, cy, z1, a.x, a.y, z1, b.x, b.y, z1, partId);
      this.addTriangle(cx, cy, z0, b.x, b.y, z0, a.x, a.y, z0, partId);
      // Side quad (outward normal)
      this.addTriangle(a.x, a.y, z0, b.x, b.y, z0, b.x, b.y, z1, partId);
      this.addTriangle(a.x, a.y, z0, b.x, b.y, z1, a.x, a.y, z1, partId);
    }
  }

  /**
   * Extrudes an annular ring defined by matching CCW outer and inner loops of equal length.
   * Produces a strictly watertight closed 2-manifold solid with a hollow center.
   */
  addExtrudedAnnulus(
    outer: Pt2[],
    inner: Pt2[],
    z0: number,
    z1: number,
    partId: number,
  ): void {
    const n = outer.length;
    if (n < 3 || inner.length !== n || z1 <= z0) return;

    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const o0 = outer[i]!;
      const o1 = outer[next]!;
      const i0 = inner[i]!;
      const i1 = inner[next]!;

      // Top annular quad (+Z, CCW: o0 -> o1 -> i1 -> i0)
      this.addTriangle(o0.x, o0.y, z1, o1.x, o1.y, z1, i1.x, i1.y, z1, partId);
      this.addTriangle(o0.x, o0.y, z1, i1.x, i1.y, z1, i0.x, i0.y, z1, partId);

      // Bottom annular quad (-Z, CW: o0 -> i0 -> i1 -> o1)
      this.addTriangle(o0.x, o0.y, z0, i0.x, i0.y, z0, i1.x, i1.y, z0, partId);
      this.addTriangle(o0.x, o0.y, z0, i1.x, i1.y, z0, o1.x, o1.y, z0, partId);

      // Outer side wall (outward normal)
      this.addTriangle(o0.x, o0.y, z0, o1.x, o1.y, z0, o1.x, o1.y, z1, partId);
      this.addTriangle(o0.x, o0.y, z0, o1.x, o1.y, z1, o0.x, o0.y, z1, partId);

      // Inner hole side wall (inward normal toward hole center)
      this.addTriangle(i1.x, i1.y, z0, i0.x, i0.y, z0, i0.x, i0.y, z1, partId);
      this.addTriangle(i1.x, i1.y, z0, i0.x, i0.y, z1, i1.x, i1.y, z1, partId);
    }
  }

  /**
   * Extrudes an arbitrary triangulated 2D polygon (with optional holes) from z0 to z1.
   * Boundary loops must be CCW for outer contours and CW for holes, matching triangle winding.
   * Produces a strictly watertight closed 2-manifold solid.
   */
  addExtrudedTriangulatedShape(
    vertices: Pt2[],
    triangles: ReadonlyArray<[number, number, number]>,
    loops: ReadonlyArray<ReadonlyArray<number>>,
    z0: number,
    z1: number,
    partId: number,
  ): void {
    if (vertices.length < 3 || triangles.length === 0 || z1 <= z0) return;

    // Top cap (+Z, CCW) and bottom cap (-Z, CW)
    for (const [ai, bi, ci] of triangles) {
      const a = vertices[ai]!;
      const b = vertices[bi]!;
      const c = vertices[ci]!;
      this.addTriangle(a.x, a.y, z1, b.x, b.y, z1, c.x, c.y, z1, partId);
      this.addTriangle(a.x, a.y, z0, c.x, c.y, z0, b.x, b.y, z0, partId);
    }

    // Side walls around outer contour (CCW -> outward) and holes (CW -> inward)
    for (const loop of loops) {
      const n = loop.length;
      if (n < 3) continue;
      for (let i = 0; i < n; i++) {
        const u = vertices[loop[i]!]!;
        const v = vertices[loop[(i + 1) % n]!]!;
        this.addTriangle(u.x, u.y, z0, v.x, v.y, z0, v.x, v.y, z1, partId);
        this.addTriangle(u.x, u.y, z0, v.x, v.y, z1, u.x, u.y, z1, partId);
      }
    }
  }

  get triangleCount(): number {
    return this.tris.length / 9;
  }

  get vertices(): Float32Array {
    return new Float32Array(this.tris);
  }

  get parts(): Uint8Array {
    return new Uint8Array(this.partIds);
  }

  toBinaryStl(headerText: string): ArrayBuffer {
    const triCount = this.triangleCount;
    const buffer = new ArrayBuffer(84 + triCount * 50);
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);

    // 80-byte ASCII header (never starting with "solid " to avoid ASCII STL misdetection)
    const cleanHeader = headerText.slice(0, 79);
    for (let i = 0; i < cleanHeader.length; i++) {
      bytes[i] = cleanHeader.charCodeAt(i) & 0x7f;
    }

    view.setUint32(80, triCount, true);

    let offset = 84;
    for (let t = 0; t < triCount; t++) {
      const base = t * 9;
      const ax = this.tris[base]!;
      const ay = this.tris[base + 1]!;
      const az = this.tris[base + 2]!;
      const bx = this.tris[base + 3]!;
      const by = this.tris[base + 4]!;
      const bz = this.tris[base + 5]!;
      const cx = this.tris[base + 6]!;
      const cy = this.tris[base + 7]!;
      const cz = this.tris[base + 8]!;

      const ux = bx - ax;
      const uy = by - ay;
      const uz = bz - az;
      const vx = cx - ax;
      const vy = cy - ay;
      const vz = cz - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      view.setFloat32(offset, nx, true);
      view.setFloat32(offset + 4, ny, true);
      view.setFloat32(offset + 8, nz, true);
      view.setFloat32(offset + 12, ax, true);
      view.setFloat32(offset + 16, ay, true);
      view.setFloat32(offset + 20, az, true);
      view.setFloat32(offset + 24, bx, true);
      view.setFloat32(offset + 28, by, true);
      view.setFloat32(offset + 32, bz, true);
      view.setFloat32(offset + 36, cx, true);
      view.setFloat32(offset + 40, cy, true);
      view.setFloat32(offset + 44, cz, true);
      view.setUint16(offset + 48, 0, true);
      offset += 50;
    }

    return buffer;
  }
}

/**
 * Generates a CCW rounded rectangle loop in XY coordinates centered at (cx, cy).
 * Corner radii order in XY (+Y up): [topRight, topLeft, bottomLeft, bottomRight].
 */
function makeRoundedRectLoop(
  cx: number,
  cy: number,
  w: number,
  h: number,
  radii: [number, number, number, number],
  arcSteps = 4,
): Pt2[] {
  const hw = w / 2;
  const hh = h / 2;
  const maxR = Math.min(hw, hh) * 0.99;

  // Four corners in CCW order starting at top-right (+x, +y)
  const corners: Array<{ sx: number; sy: number; r: number; startAngle: number }> = [
    { sx: 1, sy: 1, r: Math.max(0, Math.min(radii[0], maxR)), startAngle: 0 },
    { sx: -1, sy: 1, r: Math.max(0, Math.min(radii[1], maxR)), startAngle: Math.PI / 2 },
    { sx: -1, sy: -1, r: Math.max(0, Math.min(radii[2], maxR)), startAngle: Math.PI },
    { sx: 1, sy: -1, r: Math.max(0, Math.min(radii[3], maxR)), startAngle: (3 * Math.PI) / 2 },
  ];

  const pts: Pt2[] = [];
  for (const corner of corners) {
    const { sx, sy, r, startAngle } = corner;
    if (r < 1e-4) {
      // Emit arcSteps+1 points? Keep uniform count only when matching outer/inner loops;
      // use a small bevel or exact corner points with parameter sampling for annulus compatibility
      const px = cx + sx * hw;
      const py = cy + sy * hh;
      pts.push({ x: px, y: py });
    } else {
      const acx = cx + sx * (hw - r);
      const acy = cy + sy * (hh - r);
      for (let s = 0; s <= arcSteps; s++) {
        const angle = startAngle + (s / arcSteps) * (Math.PI / 2);
        pts.push({
          x: acx + Math.cos(angle) * r,
          y: acy + Math.sin(angle) * r,
        });
      }
    }
  }
  return pts;
}

/**
 * Generates a CCW rounded rectangle with a FIXED vertex count (4 * (arcSteps + 1)),
 * so outer and inner loops always have identical vertex counts for watertight annular extrusions.
 */
function makeUniformRoundedRectLoop(
  cx: number,
  cy: number,
  w: number,
  h: number,
  radii: [number, number, number, number],
  arcSteps = 5,
): Pt2[] {
  const hw = w / 2;
  const hh = h / 2;
  const maxR = Math.min(hw, hh) * 0.99;

  const corners: Array<{ sx: number; sy: number; r: number; startAngle: number }> = [
    { sx: 1, sy: 1, r: Math.max(1e-3, Math.min(radii[0], maxR)), startAngle: 0 },
    { sx: -1, sy: 1, r: Math.max(1e-3, Math.min(radii[1], maxR)), startAngle: Math.PI / 2 },
    { sx: -1, sy: -1, r: Math.max(1e-3, Math.min(radii[2], maxR)), startAngle: Math.PI },
    { sx: 1, sy: -1, r: Math.max(1e-3, Math.min(radii[3], maxR)), startAngle: (3 * Math.PI) / 2 },
  ];

  const pts: Pt2[] = [];
  for (const corner of corners) {
    const { sx, sy, r, startAngle } = corner;
    const acx = cx + sx * (hw - r);
    const acy = cy + sy * (hh - r);
    for (let s = 0; s <= arcSteps; s++) {
      const angle = startAngle + (s / arcSteps) * (Math.PI / 2);
      pts.push({
        x: acx + Math.cos(angle) * r,
        y: acy + Math.sin(angle) * r,
      });
    }
  }
  return pts;
}

function makeCircleLoop(cx: number, cy: number, r: number, segments = 24): Pt2[] {
  const pts: Pt2[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

function makeDiamondLoop(cx: number, cy: number, halfSize: number): Pt2[] {
  return [
    { x: cx + halfSize, y: cy },
    { x: cx, y: cy + halfSize },
    { x: cx - halfSize, y: cy },
    { x: cx, y: cy - halfSize },
  ];
}

function addModuleSolid(
  mesh: MeshBuilder,
  cx: number,
  cy: number,
  pitch: number,
  style: DotStyle,
  neighbors: { top: boolean; right: boolean; bottom: boolean; left: boolean },
  z0: number,
  z1: number,
  partId: number,
): void {
  if (style === 'dots') {
    const pts = makeCircleLoop(cx, cy, pitch * 0.43, 14);
    mesh.addExtrudedConvexPolygon(pts, z0, z1, partId);
    return;
  }

  if (style === 'diamond') {
    const pts = makeDiamondLoop(cx, cy, pitch * 0.46);
    mesh.addExtrudedConvexPolygon(pts, z0, z1, partId);
    return;
  }

  // Asymmetric overlap on connected edges vs inset on unconnected edges ensures
  // connected modules fuse seamlessly in slicers while preventing any L-corner vertex collisions.
  const overlap = pitch * 0.021;
  const inset = pitch * 0.011;
  const xMin = cx - pitch / 2 + (neighbors.left ? -overlap : inset);
  const xMax = cx + pitch / 2 + (neighbors.right ? overlap : -inset);
  // Note: in 3D XY (+Y is UP, whereas QR row 0 is at TOP = +Y)
  const yMax = cy + pitch / 2 + (neighbors.top ? overlap : -inset);
  const yMin = cy - pitch / 2 + (neighbors.bottom ? -overlap : inset);

  const w = xMax - xMin;
  const h = yMax - yMin;
  const mcx = (xMin + xMax) / 2;
  const mcy = (yMin + yMax) / 2;

  if (style === 'square') {
    const pts: Pt2[] = [
      { x: xMax, y: yMax },
      { x: xMin, y: yMax },
      { x: xMin, y: yMin },
      { x: xMax, y: yMin },
    ];
    mesh.addExtrudedConvexPolygon(pts, z0, z1, partId);
    return;
  }

  const tlExposed = !neighbors.top && !neighbors.left;
  const trExposed = !neighbors.top && !neighbors.right;
  const brExposed = !neighbors.bottom && !neighbors.right;
  const blExposed = !neighbors.bottom && !neighbors.left;

  // Corner radii order for makeRoundedRectLoop: [topRight, topLeft, bottomLeft, bottomRight]
  let radii: [number, number, number, number];
  if (style === 'rounded') {
    const r = pitch * 0.32;
    radii = [trExposed ? r : 0, tlExposed ? r : 0, blExposed ? r : 0, brExposed ? r : 0];
  } else if (style === 'extra-rounded') {
    const r = pitch * 0.46;
    radii = [trExposed ? r : 0, tlExposed ? r : 0, blExposed ? r : 0, brExposed ? r : 0];
  } else if (style === 'classy') {
    const r = pitch * 0.45;
    radii = [0, tlExposed ? r : 0, 0, brExposed ? r : 0];
  } else {
    // classy-rounded
    radii = [
      trExposed ? pitch * 0.18 : 0,
      tlExposed ? pitch * 0.45 : 0,
      blExposed ? pitch * 0.18 : 0,
      brExposed ? pitch * 0.45 : 0,
    ];
  }

  const pts = makeRoundedRectLoop(mcx, mcy, w, h, radii, 3);
  mesh.addExtrudedConvexPolygon(pts, z0, z1, partId);
}

function addEyeFrameSolid(
  mesh: MeshBuilder,
  cx: number,
  cy: number,
  pitch: number,
  style: EyeFrameStyle,
  z0: number,
  z1: number,
  partId: number,
): void {
  const outerSize = 7 * pitch;
  const innerSize = 5 * pitch;

  if (style === 'circle') {
    const outer = makeCircleLoop(cx, cy, outerSize / 2, 28);
    const inner = makeCircleLoop(cx, cy, innerSize / 2, 28);
    mesh.addExtrudedAnnulus(outer, inner, z0, z1, partId);
    return;
  }

  if (style === 'square') {
    const outer = makeUniformRoundedRectLoop(cx, cy, outerSize, outerSize, [0, 0, 0, 0], 1);
    const inner = makeUniformRoundedRectLoop(cx, cy, innerSize, innerSize, [0, 0, 0, 0], 1);
    mesh.addExtrudedAnnulus(outer, inner, z0, z1, partId);
    return;
  }

  if (style === 'rounded') {
    const or = 1.7 * pitch;
    const ir = 1.0 * pitch;
    const outer = makeUniformRoundedRectLoop(cx, cy, outerSize, outerSize, [or, or, or, or], 4);
    const inner = makeUniformRoundedRectLoop(cx, cy, innerSize, innerSize, [ir, ir, ir, ir], 4);
    mesh.addExtrudedAnnulus(outer, inner, z0, z1, partId);
    return;
  }

  // leaf: [topRight, topLeft, bottomLeft, bottomRight]
  const outer = makeUniformRoundedRectLoop(
    cx,
    cy,
    outerSize,
    outerSize,
    [0.35 * pitch, 2.4 * pitch, 0.35 * pitch, 2.4 * pitch],
    4,
  );
  const inner = makeUniformRoundedRectLoop(
    cx,
    cy,
    innerSize,
    innerSize,
    [0.2 * pitch, 1.55 * pitch, 0.2 * pitch, 1.55 * pitch],
    4,
  );
  mesh.addExtrudedAnnulus(outer, inner, z0, z1, partId);
}

function addEyeDotSolid(
  mesh: MeshBuilder,
  cx: number,
  cy: number,
  pitch: number,
  style: EyeDotStyle,
  z0: number,
  z1: number,
  partId: number,
): void {
  const size = 3 * pitch;
  if (style === 'circle') {
    mesh.addExtrudedConvexPolygon(makeCircleLoop(cx, cy, size / 2, 20), z0, z1, partId);
    return;
  }
  if (style === 'square') {
    const pts = makeRoundedRectLoop(cx, cy, size, size, [0, 0, 0, 0], 1);
    mesh.addExtrudedConvexPolygon(pts, z0, z1, partId);
    return;
  }
  if (style === 'rounded') {
    const r = 0.85 * pitch;
    const pts = makeRoundedRectLoop(cx, cy, size, size, [r, r, r, r], 4);
    mesh.addExtrudedConvexPolygon(pts, z0, z1, partId);
    return;
  }
  // leaf
  const pts = makeRoundedRectLoop(
    cx,
    cy,
    size,
    size,
    [0.2 * pitch, 1.15 * pitch, 0.2 * pitch, 1.15 * pitch],
    4,
  );
  mesh.addExtrudedConvexPolygon(pts, z0, z1, partId);
}

function addOverlayReliefSolids(
  mesh: MeshBuilder,
  relief: StlOverlayRelief,
  spanMm: number,
  z0: number,
  z1: number,
  partId: number,
): void {
  if (spanMm <= 0.5 || z1 <= z0) return;

  if (relief.kind === 'polygons') {
    for (const shape of relief.shapes) {
      const scaledVerts: Pt2[] = shape.vertices.map((pt) => ({
        x: pt.x * spanMm,
        y: pt.y * spanMm,
      }));
      mesh.addExtrudedTriangulatedShape(scaledVerts, shape.triangles, shape.loops, z0, z1, partId);
    }
    return;
  }

  // Bitmap silhouette relief: horizontal run-length merged boxes with connected Y-overlap
  const { width, height, cells } = relief;
  if (width <= 0 || height <= 0) return;
  const pxW = spanMm / width;
  const pxH = spanMm / height;
  const insetX = pxW * 0.015;
  const insetY = pxH * 0.012;
  const overlapY = pxH * 0.04;

  const isSolid = (r: number, c: number): boolean => {
    if (r < 0 || r >= height || c < 0 || c >= width) return false;
    return cells[r * width + c] === 1;
  };

  for (let r = 0; r < height; r++) {
    let c = 0;
    while (c < width) {
      if (!isSolid(r, c)) {
        c++;
        continue;
      }
      const cStart = c;
      while (c < width && isSolid(r, c)) {
        c++;
      }
      const cEnd = c - 1;

      let touchesTop = false;
      let touchesBottom = false;
      for (let k = cStart; k <= cEnd; k++) {
        if (isSolid(r - 1, k)) touchesTop = true;
        if (isSolid(r + 1, k)) touchesBottom = true;
      }

      const xMin = (cStart - width / 2) * pxW + insetX;
      const xMax = (cEnd + 1 - width / 2) * pxW - insetX;
      // Row 0 is TOP (+Y), row height-1 is BOTTOM (-Y)
      const yMax = (height / 2 - r) * pxH + (touchesTop ? overlapY : -insetY);
      const yMin = (height / 2 - (r + 1)) * pxH - (touchesBottom ? overlapY : -insetY);

      if (xMax <= xMin || yMax <= yMin) continue;

      mesh.addExtrudedConvexPolygon(
        [
          { x: xMax, y: yMax },
          { x: xMin, y: yMax },
          { x: xMin, y: yMin },
          { x: xMax, y: yMin },
        ],
        z0,
        z1,
        partId,
      );
    }
  }
}

export interface StlGenerationResult {
  buffer: ArrayBuffer;
  triangleCount: number;
  vertices: Float32Array;
  parts: Uint8Array;
  matrix: QrMatrix;
  dimensionsMm: {
    width: number;
    height: number;
    depth: number;
  };
  colorSwapZMm: number;
  moduleSizeMm: number;
}

export function generateQrStl(
  data: string,
  style: QrStyleConfig,
  stlConfig: StlConfig,
  overlayRelief?: StlOverlayRelief | null,
): StlGenerationResult {
  const effectiveEcc = getEffectiveErrorCorrection(style.errorCorrectionLevel, style.overlay);
  const matrix = generateQrMatrix(data, effectiveEcc);
  const N = matrix.size;
  const quiet = Math.max(1, Math.min(8, Math.round(style.quietZone)));

  const sizeMm = Math.max(20, Math.min(250, stlConfig.sizeMm));
  const baseZ = Math.max(0.6, Math.min(15, stlConfig.baseThicknessMm));
  const reliefH = Math.max(0.2, Math.min(8, stlConfig.reliefHeightMm));
  const borderW = stlConfig.raisedBorder ? Math.max(0.8, Math.min(sizeMm * 0.15, stlConfig.borderWidthMm)) : 0;
  const borderH = stlConfig.raisedBorder ? Math.max(0.2, Math.min(8, stlConfig.borderHeightMm)) : 0;

  const circularLayout =
    style.circular.enabled && !stlConfig.inverted
      ? computeCircularLayout(matrix, quiet, style.circular)
      : null;

  const effectiveShape = stlConfig.baseShape;
  const mesh = new MeshBuilder();

  // 1. Base plate (z: 0 .. baseZ)
  const cornerR = Math.max(0.5, Math.min(sizeMm * 0.45, stlConfig.cornerRadiusMm));
  if (effectiveShape === 'circle') {
    const baseLoop = makeCircleLoop(0, 0, sizeMm / 2, 64);
    mesh.addExtrudedConvexPolygon(baseLoop, 0, baseZ, 0);
  } else if (effectiveShape === 'rounded') {
    const baseLoop = makeUniformRoundedRectLoop(0, 0, sizeMm, sizeMm, [cornerR, cornerR, cornerR, cornerR], 8);
    mesh.addExtrudedConvexPolygon(baseLoop, 0, baseZ, 0);
  } else {
    const baseLoop = makeUniformRoundedRectLoop(0, 0, sizeMm, sizeMm, [0, 0, 0, 0], 1);
    mesh.addExtrudedConvexPolygon(baseLoop, 0, baseZ, 0);
  }

  // 2. Optional Top Attachment: Keychain Ring Hole OR Luggage Tag Slot at top (+Y)
  let totalHeightMm = sizeMm;
  const attachment: StlAttachmentType =
    stlConfig.attachment ?? (stlConfig.keychainHole ? 'keychain' : 'none');

  if (attachment === 'keychain') {
    const holeD = Math.max(2, Math.min(12, stlConfig.keychainHoleDiameterMm));
    const wall = Math.max(1.8, Math.min(6, (stlConfig.keychainTabWidthMm - holeD) / 2 || 2.5));
    const innerR = holeD / 2;
    const outerR = innerR + wall;
    // Center the ring just outside the top edge so it merges solidly into the base plate
    const tabCy = sizeMm / 2 + outerR * 0.62;
    const outerLoop = makeCircleLoop(0, tabCy, outerR, 32);
    const innerLoop = makeCircleLoop(0, tabCy, innerR, 32);
    // Slight inset in Z (0.005..baseZ-0.005) avoids coplanar face fighting while remaining solid
    mesh.addExtrudedAnnulus(outerLoop, innerLoop, 0.005, baseZ - 0.005, 0);
    totalHeightMm = sizeMm / 2 + tabCy + outerR;
  } else if (attachment === 'luggage-tag') {
    const slotW = Math.max(8, Math.min(sizeMm - 12, stlConfig.luggageSlotWidthMm || 16));
    const slotH = Math.max(2.5, Math.min(10, stlConfig.luggageSlotHeightMm || 4.5));
    const headerExtraH = Math.max(
      slotH + 8,
      Math.min(32, stlConfig.luggageHeaderHeightMm || 15),
    );
    const overlapY =
      effectiveShape === 'circle'
        ? Math.min(sizeMm * 0.16, 10)
        : Math.max(4, Math.min(cornerR + 1.5, sizeMm * 0.22));
    const headerTotalH = headerExtraH + overlapY;
    const headerW =
      effectiveShape === 'circle'
        ? Math.max(slotW + 12, Math.min(sizeMm * 0.72, slotW + 22))
        : sizeMm;
    const headerTopY = sizeMm / 2 + headerExtraH;
    const headerCy = headerTopY - headerTotalH / 2;
    const slotCy = sizeMm / 2 + headerExtraH / 2;

    const topR = Math.min(
      effectiveShape === 'square' ? 2.5 : Math.max(cornerR, 5),
      headerTotalH * 0.42,
      headerW * 0.35,
    );
    const botR = Math.min(2, overlapY * 0.4);
    const slotR = slotH / 2;

    const outerLoop = makeUniformRoundedRectLoop(
      0,
      headerCy,
      headerW,
      headerTotalH,
      [topR, topR, botR, botR],
      8,
    );
    const innerLoop = makeUniformRoundedRectLoop(
      0,
      slotCy,
      slotW,
      slotH,
      [slotR, slotR, slotR, slotR],
      8,
    );
    mesh.addExtrudedAnnulus(outerLoop, innerLoop, 0.005, baseZ - 0.005, 0);
    totalHeightMm = sizeMm + headerExtraH;
  }

  // Embed relief bottoms slightly into the base plate (0.04mm) for guaranteed slicer union
  const reliefZ0 = Math.max(0.05, baseZ - 0.04);
  const reliefZ1 = baseZ + reliefH;

  // 3. Optional Raised Border
  if (stlConfig.raisedBorder && borderW > 0 && borderH > 0) {
    const bZ1 = baseZ + borderH;
    const outerInset = 0.02;
    if (effectiveShape === 'circle') {
      const oR = sizeMm / 2 - outerInset;
      const iR = Math.max(oR * 0.5, oR - borderW);
      mesh.addExtrudedAnnulus(
        makeCircleLoop(0, 0, oR, 64),
        makeCircleLoop(0, 0, iR, 64),
        reliefZ0,
        bZ1,
        1,
      );
    } else if (effectiveShape === 'rounded') {
      const oSize = sizeMm - outerInset * 2;
      const iSize = Math.max(oSize * 0.5, oSize - borderW * 2);
      const oR = Math.min(cornerR, oSize * 0.45);
      const iR = Math.max(0.4, oR - borderW);
      mesh.addExtrudedAnnulus(
        makeUniformRoundedRectLoop(0, 0, oSize, oSize, [oR, oR, oR, oR], 8),
        makeUniformRoundedRectLoop(0, 0, iSize, iSize, [iR, iR, iR, iR], 8),
        reliefZ0,
        bZ1,
        1,
      );
    } else {
      const oSize = sizeMm - outerInset * 2;
      const iSize = Math.max(oSize * 0.5, oSize - borderW * 2);
      mesh.addExtrudedAnnulus(
        makeUniformRoundedRectLoop(0, 0, oSize, oSize, [0, 0, 0, 0], 1),
        makeUniformRoundedRectLoop(0, 0, iSize, iSize, [0, 0, 0, 0], 1),
        reliefZ0,
        bZ1,
        1,
      );
    }
  }

  // Compute physical module pitch in mm so QR fits cleanly inside the base plate (and border)
  const usableSpan = sizeMm - borderW * 2 - (effectiveShape === 'circle' ? 1.0 : 0.6);
  const viewModules = circularLayout
    ? circularLayout.viewSize
    : effectiveShape === 'circle'
      ? (N + quiet * 2) * Math.SQRT2
      : N + quiet * 2;
  const pitch = usableSpan / viewModules;

  // Map QR module coordinate (col, row) where col in [0..N), row in [0..N) to 3D XY centered at (0,0)
  // Row 0 is at TOP (+Y), row N-1 is at BOTTOM (-Y)
  const toX = (moduleCol: number): number => (moduleCol + 0.5 - N / 2) * pitch;
  const toY = (moduleRow: number): number => (N / 2 - (moduleRow + 0.5)) * pitch;

  if (stlConfig.inverted) {
    // Inverted / Recessed Mode: raise the LIGHT modules & quiet-zone grid cells so dark modules form crisp recessed pockets
    const padCells = Math.max(1, Math.min(4, quiet));
    const minIdx = -padCells;
    const maxIdx = N + padCells - 1;
    const maxRadius = effectiveShape === 'circle' ? usableSpan / 2 - pitch * 0.5 : Infinity;

    const isRaisedLightCell = (r: number, c: number): boolean => {
      if (r < minIdx || r > maxIdx || c < minIdx || c > maxIdx) return false;
      const cx = toX(c);
      const cy = toY(r);
      if (effectiveShape === 'circle' && Math.hypot(cx, cy) > maxRadius) return false;
      if (r < 0 || r >= N || c < 0 || c >= N) return true; // quiet zone is light -> raised
      if (isModuleExcavated(r, c, N, style.overlay)) return true;
      return !matrix.modules[r]?.[c];
    };

    for (let r = minIdx; r <= maxIdx; r++) {
      for (let c = minIdx; c <= maxIdx; c++) {
        if (!isRaisedLightCell(r, c)) continue;
        const neighbors = {
          top: isRaisedLightCell(r - 1, c),
          right: isRaisedLightCell(r, c + 1),
          bottom: isRaisedLightCell(r + 1, c),
          left: isRaisedLightCell(r, c - 1),
        };
        addModuleSolid(mesh, toX(c), toY(r), pitch, 'square', neighbors, reliefZ0, reliefZ1, 1);
      }
    }
  } else {
    // Standard Raised Mode: extrude dark data modules + finder eyes + circular decorative elements
    const isActiveData = (r: number, c: number): boolean => {
      if (r < 0 || c < 0 || r >= N || c >= N) return false;
      if (isInFinderPattern(r, c, N)) return false;
      if (isModuleExcavated(r, c, N, style.overlay)) return false;
      return Boolean(matrix.modules[r]?.[c]);
    };

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (!isActiveData(r, c)) continue;
        const neighbors = {
          top: isActiveData(r - 1, c),
          right: isActiveData(r, c + 1),
          bottom: isActiveData(r + 1, c),
          left: isActiveData(r, c - 1),
        };
        addModuleSolid(mesh, toX(c), toY(r), pitch, style.dotStyle, neighbors, reliefZ0, reliefZ1, 1);
      }
    }

    // Finder eyes
    for (const finder of matrix.finders) {
      const fcx = (finder.col + 3.5 - N / 2) * pitch;
      const fcy = (N / 2 - (finder.row + 3.5)) * pitch;
      addEyeFrameSolid(mesh, fcx, fcy, pitch, style.eyeFrameStyle, reliefZ0, reliefZ1, 1);
      addEyeDotSolid(mesh, fcx, fcy, pitch, style.eyeDotStyle, reliefZ0, reliefZ1, 1);
    }

    // Circular decorative dots & outer ring
    if (circularLayout) {
      if (circularLayout.decorativeDots.length > 0) {
        const decSet = new Set<string>();
        for (const d of circularLayout.decorativeDots) {
          decSet.add(`${d.x},${d.y}`);
        }
        for (const d of circularLayout.decorativeDots) {
          const neighbors = {
            top: decSet.has(`${d.x},${d.y - 1}`),
            right: decSet.has(`${d.x + 1},${d.y}`),
            bottom: decSet.has(`${d.x},${d.y + 1}`),
            left: decSet.has(`${d.x - 1},${d.y}`),
          };
          addModuleSolid(
            mesh,
            toX(d.x),
            toY(d.y),
            pitch,
            style.dotStyle,
            neighbors,
            reliefZ0,
            reliefZ1,
            1,
          );
        }
      }

      if (style.circular.showOuterRing) {
        const ringW = Math.max(0.3, Math.min(2, style.circular.ringWidth)) * pitch;
        const ringR = circularLayout.ringRadius * pitch;
        const oR = ringR + ringW / 2;
        const iR = Math.max(0.5, ringR - ringW / 2);
        mesh.addExtrudedAnnulus(
          makeCircleLoop(0, 0, oR, 64),
          makeCircleLoop(0, 0, iR, 64),
          reliefZ0,
          reliefZ1,
          1,
        );
      }
    }
    // Center overlay 3D relief extrusion (uploaded SVG vector or emoji/image silhouette)
    if (
      stlConfig.extrudeOverlay !== false &&
      overlayRelief &&
      style.overlay.type !== 'none'
    ) {
      const overlaySpanMm = N * style.overlay.sizeRatio * pitch;
      addOverlayReliefSolids(mesh, overlayRelief, overlaySpanMm, reliefZ0, reliefZ1, 1);
    }
  }

  const maxZ = baseZ + Math.max(reliefH, borderH);
  const header = `QR Studio Binary STL ${sizeMm.toFixed(1)}mm base=${baseZ.toFixed(2)}mm relief=${reliefH.toFixed(2)}mm`;

  return {
    buffer: mesh.toBinaryStl(header),
    triangleCount: mesh.triangleCount,
    vertices: mesh.vertices,
    parts: mesh.parts,
    matrix,
    dimensionsMm: {
      width: sizeMm,
      height: totalHeightMm,
      depth: maxZ,
    },
    colorSwapZMm: baseZ,
    moduleSizeMm: pitch,
  };
}

export function createDefaultStlConfig(): StlConfig {
  return {
    sizeMm: 60,
    baseThicknessMm: 2.0,
    reliefHeightMm: 0.8,
    baseShape: 'rounded',
    cornerRadiusMm: 5,
    raisedBorder: true,
    borderWidthMm: 2.0,
    borderHeightMm: 0.8,
    attachment: 'none',
    keychainHole: false,
    keychainHoleDiameterMm: 4.0,
    keychainTabWidthMm: 10.0,
    luggageSlotWidthMm: 16.0,
    luggageSlotHeightMm: 4.5,
    luggageHeaderHeightMm: 15.0,
    extrudeOverlay: true,
    inverted: false,
  };
}
