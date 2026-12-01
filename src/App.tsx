import {
  Box,
  Check,
  Copy,
  Download,
  Globe,
  Lock,
  Palette,
  QrCode,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { HostedPagePreview } from './components/HostedPagePreview';
import { createDefaultHostedDraft, HostedPanel } from './components/HostedPanel';
import { PayloadForm } from './components/PayloadForm';
import { StlPanel } from './components/StlPanel';
import { StylePanel } from './components/StylePanel';
import { createDefaultPayloadState, encodeQrPayload, validateQrPayload } from './lib/encoders';
import { buildEncryptedPublicUrl, isValidEncryptionKey } from './lib/hostedCrypto';
import {
  getHostedPublicUrl,
  parseEditQueryFromLocation,
  validateSlug,
  type ParsedHostedTarget,
} from './lib/hostedPages';
import { createDefaultStyleConfig, renderQrSvg, renderSvgToPngBlob } from './lib/qrRenderer';
import { createDefaultStlConfig, generateQrStl, type StlGenerationResult } from './lib/stlGenerator';
import { extractOverlayRelief, type StlOverlayRelief } from './lib/stlOverlay';
import type { HostedMode } from './lib/types';

const StlPreview3D = lazy(() =>
  import('./components/StlPreview3D').then((m) => ({ default: m.StlPreview3D })),
);

type ControlTab = 'content' | 'style' | 'stl';
type PreviewMode = '2d' | '3d' | 'page';
type PngResolution = 512 | 1024 | 2048 | 4096;

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readInitialEditTarget(): ParsedHostedTarget | null {
  if (typeof window === 'undefined') return null;
  return parseEditQueryFromLocation(window.location.search, window.location.hash);
}

export function App() {
  const [initialEditTarget, setInitialEditTarget] = useState<ParsedHostedTarget | null>(
    readInitialEditTarget,
  );
  const [mode, setMode] = useState<HostedMode>(() => (initialEditTarget ? 'hosted' : 'direct'));
  const [activeTab, setActiveTab] = useState<ControlTab>('content');
  const [previewMode, setPreviewMode] = useState<PreviewMode>(() =>
    initialEditTarget ? 'page' : '2d',
  );
  const [editingHostedPath, setEditingHostedPath] = useState<string | null>(null);
  const [pngResolution, setPngResolution] = useState<PngResolution>(1024);
  const [copiedSvg, setCopiedSvg] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [exportingStl, setExportingStl] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const [payload, setPayload] = useState(createDefaultPayloadState);
  const [hostedDraft, setHostedDraft] = useState(createDefaultHostedDraft);
  const [style, setStyle] = useState(createDefaultStyleConfig);
  const [stlConfig, setStlConfig] = useState(createDefaultStlConfig);
  const [overlayRelief, setOverlayRelief] = useState<StlOverlayRelief | null>(null);
  const [stlResult, setStlResult] = useState<StlGenerationResult | null>(null);

  // Scrub ?edit=...#<key> from address bar after reading into memory
  useEffect(() => {
    if (!initialEditTarget || typeof window === 'undefined') return;
    try {
      window.history.replaceState(null, '', window.location.pathname);
    } catch {
      // Ignore history restriction
    }
  }, [initialEditTarget]);

  const activePreviewMode: PreviewMode =
    mode === 'direct' && previewMode === 'page' ? '2d' : previewMode;
  const stlActive = activeTab === 'stl' || activePreviewMode === '3d';

  useEffect(() => {
    let cancelled = false;
    if (style.overlay.type === 'none') {
      setOverlayRelief(null);
      return;
    }
    extractOverlayRelief(style.overlay)
      .then((relief) => {
        if (!cancelled) setOverlayRelief(relief);
      })
      .catch(() => {
        if (!cancelled) setOverlayRelief(null);
      });
    return () => {
      cancelled = true;
    };
  }, [style.overlay.type, style.overlay.emoji, style.overlay.imageDataUrl]);

  const directEncoded = useMemo(() => encodeQrPayload(payload), [payload]);
  const directValidation = useMemo(() => validateQrPayload(payload), [payload]);

  const hostedEncoded = useMemo(() => {
    if (validateSlug(hostedDraft.slug).valid) {
      const baseUrl = getHostedPublicUrl(hostedDraft.kind, hostedDraft.slug);
      if (hostedDraft.encrypted && isValidEncryptionKey(hostedDraft.encryptionKey)) {
        return buildEncryptedPublicUrl(baseUrl, hostedDraft.encryptionKey);
      }
      return baseUrl;
    }
    return 'https://enghabu.github.io/qrcodes/';
  }, [hostedDraft.kind, hostedDraft.slug, hostedDraft.encrypted, hostedDraft.encryptionKey]);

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

  // Lazy & debounced 3D STL generation: never blocks typing on 2D / Page Preview tabs!
  useEffect(() => {
    if (!rendered2d) {
      setStlResult(null);
      return;
    }
    if (!stlActive) {
      // Clear stale cached mesh when inputs change off the 3D tab; on-demand export builds fresh
      setStlResult(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      try {
        const result = generateQrStl(effectivePayload || ' ', style, stlConfig, overlayRelief);
        if (!cancelled) setStlResult(result);
      } catch {
        if (!cancelled) setStlResult(null);
      }
    }, 100);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [stlActive, effectivePayload, style, stlConfig, overlayRelief, rendered2d]);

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
    if (!rendered2d) return;
    setExportingStl(true);
    setExportError(null);
    try {
      const result =
        stlResult ?? generateQrStl(effectivePayload || ' ', style, stlConfig, overlayRelief);
      if (!stlResult) setStlResult(result);
      const blob = new Blob([result.buffer], { type: 'application/octet-stream' });
      triggerDownload(blob, `${fileStem}-${stlConfig.sizeMm}mm.stl`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to generate 3D STL.');
    } finally {
      setExportingStl(false);
    }
  };

  const handleStyleChange = (nextStyle: typeof style) => {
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
              if (previewMode === 'page') setPreviewMode('2d');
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
              setPreviewMode('page');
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
                <Lock size={14} /> Hosted Mode —{' '}
                {hostedDraft.encrypted
                  ? 'encrypted in repo; decryption #key stays only in the QR code.'
                  : 'unencrypted static page on enghabu.github.io/qrcodes.'}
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
              <span>{mode === 'direct' ? 'Content' : 'Host & Edit'}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'style'}
              className={activeTab === 'style' ? 'active' : ''}
              onClick={() => {
                setActiveTab('style');
                if (previewMode === 'page') setPreviewMode('2d');
              }}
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
              <HostedPanel
                draft={hostedDraft}
                onChange={setHostedDraft}
                initialEditTarget={initialEditTarget}
                onClearInitialEditTarget={() => setInitialEditTarget(null)}
                onEditingPathChange={setEditingHostedPath}
              />
            )}

            {activeTab === 'style' && <StylePanel style={style} onChange={handleStyleChange} />}

            {activeTab === 'stl' && (
              <StlPanel
                config={stlConfig}
                onChange={setStlConfig}
                stlResult={stlResult}
                overlayType={style.overlay.type}
                overlayRelief={overlayRelief}
              />
            )}
          </div>
        </section>

        {/* Right Sticky Preview & Export Column */}
        <aside className="preview-column" aria-label="Live Preview and Exports">
          <div className="preview-card">
            <div className="preview-header">
              <div className={mode === 'hosted' ? 'segmented-3' : 'segmented-2'}>
                <button
                  type="button"
                  className={activePreviewMode === '2d' ? 'active' : ''}
                  onClick={() => setPreviewMode('2d')}
                >
                  {mode === 'hosted' ? '2D QR' : '2D Vector Preview'}
                </button>
                <button
                  type="button"
                  className={activePreviewMode === '3d' ? 'active' : ''}
                  onClick={() => setPreviewMode('3d')}
                >
                  {mode === 'hosted' ? '3D STL' : '3D STL Preview'}
                </button>
                {mode === 'hosted' && (
                  <button
                    type="button"
                    className={activePreviewMode === 'page' ? 'active' : ''}
                    onClick={() => setPreviewMode('page')}
                  >
                    Page Preview
                  </button>
                )}
              </div>
            </div>

            {activePreviewMode === 'page' ? (
              <HostedPagePreview
                draft={hostedDraft}
                editingExistingPath={editingHostedPath}
              />
            ) : qrRenderError || !rendered2d ? (
              <div className="stl-preview-fallback" role="alert">
                <strong>Unable to generate QR code</strong>
                <p className="error-text">
                  {qrRenderError ?? 'Payload exceeds maximum QR code capacity.'}
                </p>
              </div>
            ) : activePreviewMode === '2d' ? (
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
              <div className="stl-preview-fallback">Generating 3D STL geometry…</div>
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
                disabled={!rendered2d || exportingStl}
                onClick={handleDownloadStl}
              >
                <Box size={16} />
                <span>
                  {exportingStl
                    ? 'Generating Binary STL…'
                    : stlResult
                      ? `Download 3D STL (${stlResult.dimensionsMm.width.toFixed(0)}×${stlResult.dimensionsMm.height.toFixed(0)}mm · ${(stlResult.buffer.byteLength / 1024).toFixed(0)} KB)`
                      : `Download 3D STL (${stlConfig.sizeMm}mm)`}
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
