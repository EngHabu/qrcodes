import { describe, expect, it } from 'vitest';
import { createDefaultStyleConfig, renderQrSvg } from '../qrRenderer';
import { createDefaultStlConfig, generateQrStl } from '../stlGenerator';
import type { StlOverlayRelief } from '../stlOverlay';
import type { DotStyle, StlConfig } from '../types';

/**
 * Inspects a Binary STL ArrayBuffer for:
 * - Exact binary byte length (84 + 50 * triCount)
 * - Finite vertices and unit normals matching cross product orientation
 * - Strictly watertight manifold edge topology (every directed edge (A->B) matched by (B->A))
 * - Positive signed volume (outward normals)
 */
function inspectBinaryStl(buffer: ArrayBuffer) {
  expect(buffer.byteLength).toBeGreaterThanOrEqual(84);
  const view = new DataView(buffer);
  const headerBytes = new Uint8Array(buffer, 0, 80);
  const headerText = new TextDecoder().decode(headerBytes);
  expect(headerText.startsWith('solid ')).toBe(false);

  const triCount = view.getUint32(80, true);
  expect(triCount).toBeGreaterThan(0);
  expect(buffer.byteLength).toBe(84 + triCount * 50);

  const q = (n: number) => Math.round(n * 10000); // 0.0001 mm quantization
  const directedEdges = new Map<string, number>();

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let signedVolume6 = 0;

  let nonFiniteCount = 0;
  let badNormalCount = 0;

  let offset = 84;
  for (let t = 0; t < triCount; t++) {
    const nx = view.getFloat32(offset, true);
    const ny = view.getFloat32(offset + 4, true);
    const nz = view.getFloat32(offset + 8, true);

    const ax = view.getFloat32(offset + 12, true);
    const ay = view.getFloat32(offset + 16, true);
    const az = view.getFloat32(offset + 20, true);

    const bx = view.getFloat32(offset + 24, true);
    const by = view.getFloat32(offset + 28, true);
    const bz = view.getFloat32(offset + 32, true);

    const cx = view.getFloat32(offset + 36, true);
    const cy = view.getFloat32(offset + 40, true);
    const cz = view.getFloat32(offset + 44, true);

    if (
      !Number.isFinite(nx) ||
      !Number.isFinite(ny) ||
      !Number.isFinite(nz) ||
      !Number.isFinite(ax) ||
      !Number.isFinite(ay) ||
      !Number.isFinite(az) ||
      !Number.isFinite(bx) ||
      !Number.isFinite(by) ||
      !Number.isFinite(bz) ||
      !Number.isFinite(cx) ||
      !Number.isFinite(cy) ||
      !Number.isFinite(cz)
    ) {
      nonFiniteCount++;
    }

    // Verify normal direction aligns with (b-a) x (c-a)
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    const cnx = uy * vz - uz * vy;
    const cny = uz * vx - ux * vz;
    const cnz = ux * vy - uy * vx;
    const dot = nx * cnx + ny * cny + nz * cnz;
    if (!(dot > 0)) {
      badNormalCount++;
    }

    // Accumulate 6 * signed volume
    signedVolume6 +=
      ax * (by * cz - bz * cy) +
      ay * (bz * cx - bx * cz) +
      az * (bx * cy - by * cx);

    for (const [x, y, z] of [
      [ax, ay, az],
      [bx, by, bz],
      [cx, cy, cz],
    ] as const) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    const va = `${q(ax)},${q(ay)},${q(az)}`;
    const vb = `${q(bx)},${q(by)},${q(bz)}`;
    const vc = `${q(cx)},${q(cy)},${q(cz)}`;

    for (const edge of [
      `${va}|${vb}`,
      `${vb}|${vc}`,
      `${vc}|${va}`,
    ]) {
      directedEdges.set(edge, (directedEdges.get(edge) ?? 0) + 1);
    }

    offset += 50;
  }

  expect(nonFiniteCount).toBe(0);
  expect(badNormalCount).toBe(0);

  // Every directed edge (u -> v) must have an exact opposite (v -> u) with matching multiplicity
  let unmatchedEdges = 0;
  let nonManifoldEdges = 0;
  const sampleDupes: string[] = [];
  for (const [edge, count] of directedEdges.entries()) {
    const [u, v] = edge.split('|');
    const revCount = directedEdges.get(`${v}|${u}`) ?? 0;
    if (revCount !== count) {
      unmatchedEdges++;
    }
    if (count > 1) {
      nonManifoldEdges++;
      if (sampleDupes.length < 5) sampleDupes.push(`${edge} (x${count})`);
    }
  }

  return {
    triCount,
    unmatchedEdges,
    nonManifoldEdges,
    sampleDupes,
    signedVolume: signedVolume6 / 6,
    bounds: {
      width: maxX - minX,
      height: maxY - minY,
      minZ,
      maxZ,
    },
  };
}

describe('SVG Output Structure', () => {
  it('generates valid SVG with gradients, transparency, logo, emoji, and circular elements', () => {
    const style = createDefaultStyleConfig();
    style.foreground = { type: 'linear', color1: '#111827', color2: '#2563eb', rotation: 30 };
    style.transparentBackground = true;
    style.circular.enabled = true;
    style.circular.showOuterRing = true;
    style.overlay = {
      ...style.overlay,
      type: 'emoji',
      emoji: '🚀',
    };

    const res = renderQrSvg('https://enghabu.github.io/qrcodes/', style, 512);
    expect(res.effectiveEcc).toBe('H');
    expect(res.svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(res.svg).toContain('<linearGradient id="qr-fg-grad"');
    expect(res.svg).toContain('<path d="');
    expect(res.svg).toContain('🚀');
    expect(res.svg).not.toContain('<rect x="0" y="0"'); // transparent background
    expect(res.circularLayout).not.toBeNull();
  });

  it('embeds image data URL with clipPath for center logos', () => {
    const style = createDefaultStyleConfig();
    style.overlay = {
      ...style.overlay,
      type: 'image',
      imageDataUrl: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      shape: 'circle',
    };
    const res = renderQrSvg('https://example.com', style, 512);
    expect(res.effectiveEcc).toBe('H');
    expect(res.svg).toContain('<clipPath id="qr-logo-clip">');
    expect(res.svg).toContain('<image href="data:image/svg+xml');
  });
});

describe('Binary STL Watertight Manifold Generation', () => {
  const testCases: Array<{ name: string; dotStyle: DotStyle; stlPatch: Partial<StlConfig>; circular?: boolean }> = [
    {
      name: 'default rounded square with raised border',
      dotStyle: 'rounded',
      stlPatch: { sizeMm: 60, baseThicknessMm: 2.0, reliefHeightMm: 0.8, baseShape: 'rounded', raisedBorder: true },
    },
    {
      name: 'square dots on square plate with keychain hole',
      dotStyle: 'square',
      stlPatch: {
        sizeMm: 50,
        baseThicknessMm: 2.2,
        reliefHeightMm: 0.8,
        baseShape: 'square',
        attachment: 'keychain',
      },
    },
    {
      name: 'luggage tag with top strap slot on rounded plate',
      dotStyle: 'rounded',
      stlPatch: {
        sizeMm: 65,
        baseThicknessMm: 2.6,
        reliefHeightMm: 0.8,
        baseShape: 'rounded',
        cornerRadiusMm: 6,
        attachment: 'luggage-tag',
        luggageSlotWidthMm: 16,
        luggageSlotHeightMm: 4.5,
        luggageHeaderHeightMm: 15,
      },
    },
    {
      name: 'luggage tag with top strap slot on circular plate',
      dotStyle: 'dots',
      stlPatch: {
        sizeMm: 70,
        baseThicknessMm: 2.6,
        reliefHeightMm: 0.8,
        baseShape: 'circle',
        attachment: 'luggage-tag',
        luggageSlotWidthMm: 16,
        luggageSlotHeightMm: 4.5,
        luggageHeaderHeightMm: 15,
      },
      circular: true,
    },
    {
      name: 'circular dots on circular plate with circular QR mode',
      dotStyle: 'dots',
      stlPatch: { sizeMm: 70, baseThicknessMm: 1.8, reliefHeightMm: 1.0, baseShape: 'circle', raisedBorder: true },
      circular: true,
    },
    {
      name: 'diamond dots with leaf eyes',
      dotStyle: 'diamond',
      stlPatch: { sizeMm: 55, baseThicknessMm: 2.0, reliefHeightMm: 0.6, baseShape: 'rounded', raisedBorder: false },
    },
    {
      name: 'inverted / recessed mode on square plate',
      dotStyle: 'square',
      stlPatch: { sizeMm: 60, baseThicknessMm: 2.0, reliefHeightMm: 0.8, baseShape: 'square', inverted: true },
    },
  ];

  for (const tc of testCases) {
    it(`produces a strictly watertight Binary STL for: ${tc.name}`, () => {
      const style = createDefaultStyleConfig();
      style.dotStyle = tc.dotStyle;
      style.eyeFrameStyle = tc.dotStyle === 'diamond' ? 'leaf' : tc.dotStyle === 'dots' ? 'circle' : 'rounded';
      style.eyeDotStyle = tc.dotStyle === 'diamond' ? 'leaf' : tc.dotStyle === 'dots' ? 'circle' : 'rounded';
      if (tc.circular) {
        style.circular.enabled = true;
      }

      const stlConfig: StlConfig = { ...createDefaultStlConfig(), ...tc.stlPatch };
      const result = generateQrStl('https://enghabu.github.io/qrcodes/', style, stlConfig);

      expect(result.colorSwapZMm).toBeCloseTo(stlConfig.baseThicknessMm, 4);
      const report = inspectBinaryStl(result.buffer);

      expect(report.unmatchedEdges).toBe(0);
      expect(report.nonManifoldEdges, `Dupes: ${report.sampleDupes.join('; ')}`).toBe(0);
      expect(report.signedVolume).toBeGreaterThan(0);
      expect(report.bounds.minZ).toBeCloseTo(0, 3);
      expect(report.bounds.maxZ).toBeCloseTo(
        stlConfig.baseThicknessMm +
          Math.max(stlConfig.reliefHeightMm, stlConfig.raisedBorder ? stlConfig.borderHeightMm : 0),
        2,
      );
      expect(report.bounds.width).toBeCloseTo(stlConfig.sizeMm, 0);
    });
  }

  it('does not shrink inverted STL module pitch when circular mode is enabled', () => {
    const squareStyle = createDefaultStyleConfig();
    squareStyle.circular.enabled = false;
    const circularStyle = createDefaultStyleConfig();
    circularStyle.circular.enabled = true;

    const stlConfig: StlConfig = {
      ...createDefaultStlConfig(),
      baseShape: 'square',
      inverted: true,
    };

    const resSquare = generateQrStl('https://enghabu.github.io/qrcodes/', squareStyle, stlConfig);
    const resCircular = generateQrStl('https://enghabu.github.io/qrcodes/', circularStyle, stlConfig);

    expect(resCircular.moduleSizeMm).toBeCloseTo(resSquare.moduleSizeMm, 4);
  });

  it('extrudes strictly watertight center vector polygon relief (with hole) and bitmap silhouette relief', () => {
    const style = createDefaultStyleConfig();
    style.overlay = {
      ...style.overlay,
      type: 'emoji',
      emoji: '✈️',
    };
    const stlConfig: StlConfig = {
      ...createDefaultStlConfig(),
      attachment: 'luggage-tag',
      sizeMm: 65,
      baseThicknessMm: 2.6,
      extrudeOverlay: true,
    };

    const baseline = generateQrStl('https://enghabu.github.io/qrcodes/p/luggage/#AbCdEfGhIjKlMnOpQrStUv', style, stlConfig, null);

    // 1. Vector polygon with an inner hole (hollow square frame)
    const vectorRelief: StlOverlayRelief = {
      kind: 'polygons',
      shapes: [
        {
          vertices: [
            // Outer CCW (0..3)
            { x: -0.45, y: -0.45 },
            { x: 0.45, y: -0.45 },
            { x: 0.45, y: 0.45 },
            { x: -0.45, y: 0.45 },
            // Inner hole CW (4..7)
            { x: -0.2, y: -0.2 },
            { x: -0.2, y: 0.2 },
            { x: 0.2, y: 0.2 },
            { x: 0.2, y: -0.2 },
          ],
          triangles: [
            [0, 1, 7],
            [0, 7, 4],
            [1, 2, 6],
            [1, 6, 7],
            [2, 3, 5],
            [2, 5, 6],
            [3, 0, 4],
            [3, 4, 5],
          ],
          loops: [
            [0, 1, 2, 3],
            [4, 5, 6, 7],
          ],
        },
      ],
    };

    const withVector = generateQrStl(
      'https://enghabu.github.io/qrcodes/p/luggage/#AbCdEfGhIjKlMnOpQrStUv',
      style,
      stlConfig,
      vectorRelief,
    );
    expect(withVector.triangleCount).toBeGreaterThan(baseline.triangleCount);
    expect(withVector.dimensionsMm.height).toBeCloseTo(80, 1);
    const vecReport = inspectBinaryStl(withVector.buffer);
    expect(vecReport.unmatchedEdges).toBe(0);
    expect(vecReport.nonManifoldEdges).toBe(0);
    expect(vecReport.signedVolume).toBeGreaterThan(0);

    // 2. Bitmap silhouette (12x12 ring/cross pattern simulating an emoji/PNG)
    const size = 12;
    const cells = new Uint8Array(size * size);
    for (let r = 2; r < 10; r++) {
      for (let c = 2; c < 10; c++) {
        if (r === 2 || r === 9 || c === 2 || c === 9 || r === c) {
          cells[r * size + c] = 1;
        }
      }
    }
    const bitmapRelief: StlOverlayRelief = { kind: 'bitmap', width: size, height: size, cells };
    const withBitmap = generateQrStl(
      'https://enghabu.github.io/qrcodes/p/luggage/#AbCdEfGhIjKlMnOpQrStUv',
      style,
      stlConfig,
      bitmapRelief,
    );
    expect(withBitmap.triangleCount).toBeGreaterThan(baseline.triangleCount);
    const bmpReport = inspectBinaryStl(withBitmap.buffer);
    expect(bmpReport.unmatchedEdges).toBe(0);
    expect(bmpReport.nonManifoldEdges).toBe(0);
    expect(bmpReport.signedVolume).toBeGreaterThan(0);
  });
});
