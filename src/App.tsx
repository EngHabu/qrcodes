import {
  Box,
  Check,
  Copy,
  Download,
  Globe,
  Palette,
  QrCode,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { createDefaultHostedDraft, HostedPanel } from './components/HostedPanel';
import { PayloadForm } from './components/PayloadForm';
import { StlPanel } from './components/StlPanel';
import { StylePanel } from './components/StylePanel';
import { createDefaultPayloadState, encodeQrPayload, validateQrPayload } from './lib/encoders';
import { getHostedPublicUrl, validateSlug } from './lib/hostedPages';
import { createDefaultStyleConfig, renderQrSvg, renderSvgToPngBlob } from './lib/qrRenderer';
import { createDefaultStlConfig, generateQrStl } from './lib/stlGenerator';
import type { HostedMode } from './lib/types';

const StlPreview3D = lazy(() =>
  import('./components/StlPreview3D').then((m) => ({ default: m.StlPreview3D })),
);

type ControlTab = 'content' | 'style' | 'stl';
type PreviewMode = '2d' | '3d';
type PngResolution = 512 | 1024 | 2048 | 4096;

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const [mode, setMode] = useState<HostedMode>('direct');
  const [activeTab, setActiveTab] = useState<ControlTab>('content');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('2d');
  const [pngResolution, setPngResolution] = useState<PngResolution>(1024);
  const [copiedSvg, setCopiedSvg] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const [payload, setPayload] = useState(createDefaultPayloadState);
  const [hostedDraft, setHostedDraft] = useState(createDefaultHostedDraft);
  const [style, setStyle] = useState(createDefaultStyleConfig);
  const [stlConfig, setStlConfig] = useState(createDefaultStlConfig);

  const directEncoded = useMemo(() => encodeQrPayload(payload), [payload]);
  const directValidation = useMemo(() => validateQrPayload(payload), [payload]);

  const hostedEncoded = useMemo(() => {
    if (validateSlug(hostedDraft.slug).valid) {
      return getHostedPublicUrl(hostedDraft.kind, hostedDraft.slug);
    }
    return 'https://enghabu.github.io/qrcodes/';
  }, [hostedDraft.kind, hostedDraft.slug]);

  const effectivePayload = mode === 'direct' ? directEncoded : hostedEncoded;
  const payloadBytes = useMemo(
    () => new TextEncoder().encode(effectivePayload).length,
    [effectivePayload],
  );

  const rendered2dState = useMemo(() => {
    try {
      return {
        result: renderQrSvg(effectivePayload || ' ', style, 512),
        error: null as string | null,
      };
    } catch (err) {
      return {
        result: null,
        error:
          err instanceof Error
            ? err.message
            : 'Payload is too large for a QR code. Shorten the content or lower the error correction level.',
      };
    }
  }, [effectivePayload, style]);

  const rendered2d = rendered2dState.result;
  const qrRenderError = rendered2dState.error;

  const stlResult = useMemo(() => {
    if (!rendered2d) return null;
    try {
      return generateQrStl(effectivePayload || ' ', style, stlConfig);
    } catch {
      return null;
    }
  }, [effectivePayload, style, stlConfig, rendered2d]);

  const fileStem = useMemo(() => {
    if (mode === 'hosted' && hostedDraft.slug) {
      return `qr-${hostedDraft.kind}-${hostedDraft.slug}`;
    }
    return `qr-${payload.type}`;
  }, [mode, hostedDraft.kind, hostedDraft.slug, payload.type]);

  const handleDownloadSvg = () => {
    if (!rendered2d) return;
    setExportError(null);
    const blob = new Blob([rendered2d.svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `${fileStem}.svg`);
  };

  const handleCopySvg = async () => {
    if (!rendered2d) return;
    setExportError(null);
    try {
      await navigator.clipboard.writeText(rendered2d.svg);
      setCopiedSvg(true);
      setTimeout(() => setCopiedSvg(false), 1800);
    } catch {
      setExportError('Unable to copy SVG to clipboard in this browser.');
    }
  };

  const handleDownloadPng = async () => {
    if (!rendered2d) return;
    setExportingPng(true);
    setExportError(null);
    try {
      const blob = await renderSvgToPngBlob(rendered2d.svg, pngResolution);
      triggerDownload(blob, `${fileStem}-${pngResolution}px.png`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export PNG.');
    } finally {
      setExportingPng(false);
    }
  };

  const handleDownloadStl = () => {
    if (!stlResult) return;
    setExportError(null);
    const blob = new Blob([stlResult.buffer], { type: 'application/octet-stream' });
    triggerDownload(blob, `${fileStem}-${stlConfig.sizeMm}mm.stl`);
  };

  const handleStyleChange = (nextStyle: typeof style) => {
    // When user toggles circular QR on, nicely default STL base shape to circle if still default
    if (nextStyle.circular.enabled && !style.circular.enabled) {
      setStlConfig((prev) => ({ ...prev, baseShape: 'circle' }));
    }
    setStyle(nextStyle);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-icon">
            <QrCode size={22} />
          </div>
          <div>
            <h1>QR Studio</h1>
            <p className="brand-sub">Static QR Generator · PNG, SVG &amp; 3D-Printable STL</p>
          </div>
        </div>

        <div className="mode-switcher" role="group" aria-label="Storage Mode">
          <button
            type="button"
            className={`mode-btn ${mode === 'direct' ? 'active direct' : ''}`}
            onClick={() => {
              setMode('direct');
              setActiveTab('content');
            }}
          >
            <ShieldCheck size={15} />
            <span>Direct / Offline</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${mode === 'hosted' ? 'active hosted' : ''}`}
            onClick={() => {
              setMode('hosted');
              setActiveTab('content');
            }}
          >
            <Globe size={15} />
            <span>Host in Repo</span>
          </button>
        </div>
      </header>

      <main className="studio-grid">
        {/* Left Controls Column */}
        <section className="controls-column" aria-label="QR Code Configuration">
          <div className="privacy-strip">
            {mode === 'direct' ? (
              <span className="privacy-pill direct">
                <ShieldCheck size={14} /> Direct / Offline Mode — encoded 100% in your browser;
                nothing leaves your device.
              </span>
            ) : (
              <span className="privacy-pill hosted">
                <Globe size={14} /> Opt-in Hosted Mode — QR encodes a public GitHub Pages URL on{' '}
                <code>enghabu.github.io/qrcodes</code>.
              </span>
            )}
          </div>

          <nav className="studio-tabs" role="tablist" aria-label="Editor sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'content'}
              className={activeTab === 'content' ? 'active' : ''}
              onClick={() => setActiveTab('content')}
            >
              <Sliders size={15} />
              <span>{mode === 'direct' ? 'Content' : 'Host & Publish'}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'style'}
              className={activeTab === 'style' ? 'active' : ''}
              onClick={() => setActiveTab('style')}
            >
              <Palette size={15} />
              <span>Design &amp; Style</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'stl'}
              className={activeTab === 'stl' ? 'active' : ''}
              onClick={() => {
                setActiveTab('stl');
                setPreviewMode('3d');
              }}
            >
              <Box size={15} />
              <span>3D Print (STL)</span>
            </button>
          </nav>

          <div className="controls-body">
            {activeTab === 'content' && mode === 'direct' && (
              <>
                <PayloadForm
                  value={payload}
                  onChange={setPayload}
                  encodedPreview={directEncoded}
                />
                {!directValidation.valid && (
                  <p className="error-text">{directValidation.error}</p>
                )}
              </>
            )}

            {activeTab === 'content' && mode === 'hosted' && (
              <HostedPanel draft={hostedDraft} onChange={setHostedDraft} />
            )}

            {activeTab === 'style' && <StylePanel style={style} onChange={handleStyleChange} />}

            {activeTab === 'stl' && (
              <StlPanel config={stlConfig} onChange={setStlConfig} stlResult={stlResult} />
            )}
          </div>
        </section>

        {/* Right Sticky Preview & Export Column */}
        <aside className="preview-column" aria-label="Live Preview and Exports">
          <div className="preview-card">
            <div className="preview-header">
              <div className="segmented-2">
                <button
                  type="button"
                  className={previewMode === '2d' ? 'active' : ''}
                  onClick={() => setPreviewMode('2d')}
                >
                  2D Vector Preview
                </button>
                <button
                  type="button"
                  className={previewMode === '3d' ? 'active' : ''}
                  onClick={() => setPreviewMode('3d')}
                >
                  3D STL Preview
                </button>
              </div>
            </div>

            {qrRenderError || !rendered2d ? (
              <div className="stl-preview-fallback" role="alert">
                <strong>Unable to generate QR code</strong>
                <p className="error-text">
                  {qrRenderError ?? 'Payload exceeds maximum QR code capacity.'}
                </p>
              </div>
            ) : previewMode === '2d' ? (
              <div
                className={`qr-stage ${style.transparentBackground ? 'checkerboard' : ''}`}
                data-testid="qr-svg-preview"
                dangerouslySetInnerHTML={{ __html: rendered2d.svg }}
              />
            ) : stlResult ? (
              <Suspense
                fallback={
                  <div className="stl-preview-fallback">Loading interactive 3D preview…</div>
                }
              >
                <StlPreview3D
                  stlResult={stlResult}
                  baseColor={style.transparentBackground ? '#f1f5f9' : style.backgroundColor}
                  reliefColor={style.foreground.color1}
                  inverted={stlConfig.inverted}
                />
              </Suspense>
            ) : (
              <div className="stl-preview-fallback">3D preview unavailable for current payload.</div>
            )}

            {/* Metadata strip */}
            <div className="meta-strip">
              <div>
                <span className="meta-k">Version</span>
                <strong>{rendered2d ? `v${rendered2d.matrix.version}` : '—'}</strong>
              </div>
              <div>
                <span className="meta-k">Grid</span>
                <strong>
                  {rendered2d ? `${rendered2d.matrix.size}×${rendered2d.matrix.size}` : '—'}
                </strong>
              </div>
              <div>
                <span className="meta-k">ECC</span>
                <strong>{rendered2d ? rendered2d.effectiveEcc : style.errorCorrectionLevel}</strong>
              </div>
              <div>
                <span className="meta-k">Payload</span>
                <strong>{payloadBytes} B</strong>
              </div>
            </div>

            {/* Exports */}
            <div className="export-section">
              <div className="export-row-png">
                <select
                  aria-label="PNG Export Resolution"
                  value={pngResolution}
                  onChange={(e) => setPngResolution(Number(e.target.value) as PngResolution)}
                >
                  <option value={512}>512 px</option>
                  <option value={1024}>1024 px</option>
                  <option value={2048}>2048 px</option>
                  <option value={4096}>4096 px</option>
                </select>
                <button
                  type="button"
                  className="btn-primary flex-1"
                  disabled={exportingPng || !rendered2d}
                  onClick={handleDownloadPng}
                >
                  <Download size={15} />
                  <span>{exportingPng ? 'Rendering…' : 'Download PNG'}</span>
                </button>
              </div>

              <div className="export-row">
                <button
                  type="button"
                  className="btn-secondary flex-1"
                  disabled={!rendered2d}
                  onClick={handleDownloadSvg}
                >
                  <Download size={15} />
                  <span>Download SVG</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!rendered2d}
                  onClick={handleCopySvg}
                >
                  {copiedSvg ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copiedSvg ? 'Copied' : 'Copy SVG'}</span>
                </button>
              </div>

              <button
                type="button"
                className="btn-accent full-width"
                disabled={!stlResult}
                onClick={handleDownloadStl}
              >
                <Box size={16} />
                <span>
                  {stlResult
                    ? `Download 3D STL (${stlConfig.sizeMm}mm · ${(stlResult.buffer.byteLength / 1024).toFixed(0)} KB)`
                    : 'Download 3D STL (unavailable)'}
                </span>
              </button>
              {exportError && (
                <p className="error-text" role="alert">
                  {exportError}
                </p>
              )}
              <div className="stl-quick-meta">
                Watertight Binary STL · Filament swap at{' '}
                <strong>
                  Z = {(stlResult?.colorSwapZMm ?? stlConfig.baseThicknessMm).toFixed(2)} mm
                </strong>
              </div>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
export default App;
