import { Upload, X } from 'lucide-react';
import { isOverlayActive } from '../lib/qrMatrix';
import type {
  DotStyle,
  ErrorCorrectionLevel,
  EyeDotStyle,
  EyeFrameStyle,
  GradientType,
  OverlayShape,
  OverlayType,
  QrStyleConfig,
} from '../lib/types';

interface StylePanelProps {
  style: QrStyleConfig;
  onChange: (next: QrStyleConfig) => void;
}

const DOT_STYLES: Array<{ id: DotStyle; label: string }> = [
  { id: 'square', label: 'Square' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'dots', label: 'Dots' },
  { id: 'classy', label: 'Classy' },
  { id: 'classy-rounded', label: 'Classy Round' },
  { id: 'extra-rounded', label: 'Extra Round' },
  { id: 'diamond', label: 'Diamond' },
];

const EYE_STYLES: Array<{ id: EyeFrameStyle & EyeDotStyle; label: string }> = [
  { id: 'square', label: 'Square' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'circle', label: 'Circle' },
  { id: 'leaf', label: 'Leaf' },
];

const QUICK_EMOJIS = ['🚀', '⚡', '✨', '🎯', '📶', '☕', '❤️', '🔥', '🎨', '🛠️', '🌍', '🎵'];

const COLOR_PRESETS = [
  { name: 'Ink', fg1: '#0f172a', fg2: '#0f172a', type: 'solid' as GradientType, bg: '#ffffff' },
  { name: 'Ocean', fg1: '#0f172a', fg2: '#0284c7', type: 'linear' as GradientType, bg: '#ffffff' },
  { name: 'Sunset', fg1: '#7c2d12', fg2: '#db2777', type: 'linear' as GradientType, bg: '#fffbeb' },
  { name: 'Forest', fg1: '#064e3b', fg2: '#10b981', type: 'radial' as GradientType, bg: '#ffffff' },
  { name: 'Violet', fg1: '#312e81', fg2: '#9333ea', type: 'linear' as GradientType, bg: '#ffffff' },
];

const ECC_LEVELS: Array<{ id: ErrorCorrectionLevel; label: string; pct: string }> = [
  { id: 'L', label: 'L', pct: '7%' },
  { id: 'M', label: 'M', pct: '15%' },
  { id: 'Q', label: 'Q', pct: '25%' },
  { id: 'H', label: 'H', pct: '30%' },
];

export function StylePanel({ style, onChange }: StylePanelProps) {
  const overlayEnabled = isOverlayActive(style.overlay);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({
          ...style,
          overlay: {
            ...style.overlay,
            type: 'image',
            imageDataUrl: reader.result,
          },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="panel-section">
      {/* Dot Style */}
      <div className="control-group">
        <h3>Module / Dot Style</h3>
        <div className="pill-grid">
          {DOT_STYLES.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`pill-btn ${style.dotStyle === d.id ? 'active' : ''}`}
              onClick={() => onChange({ ...style, dotStyle: d.id })}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Finder Eye Styles */}
      <div className="control-group">
        <h3>Finder Pattern ("Eye") Style</h3>
        <div className="sub-label">Outer Frame</div>
        <div className="pill-grid-4">
          {EYE_STYLES.map((e) => (
            <button
              key={e.id}
              type="button"
              className={`pill-btn ${style.eyeFrameStyle === e.id ? 'active' : ''}`}
              onClick={() => onChange({ ...style, eyeFrameStyle: e.id })}
            >
              {e.label}
            </button>
          ))}
        </div>
        <div className="sub-label">Inner Dot</div>
        <div className="pill-grid-4">
          {EYE_STYLES.map((e) => (
            <button
              key={e.id}
              type="button"
              className={`pill-btn ${style.eyeDotStyle === e.id ? 'active' : ''}`}
              onClick={() => onChange({ ...style, eyeDotStyle: e.id })}
            >
              {e.label}
            </button>
          ))}
        </div>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={style.useCustomEyeColors}
            onChange={(e) => onChange({ ...style, useCustomEyeColors: e.target.checked })}
          />
          <span>Use custom eye colors</span>
        </label>
        {style.useCustomEyeColors && (
          <div className="field-row">
            <div className="field">
              <label htmlFor="eye-frame-color">Eye Frame</label>
              <div className="color-input-wrap">
                <input
                  id="eye-frame-color"
                  type="color"
                  value={style.eyeFrameColor}
                  onChange={(e) => onChange({ ...style, eyeFrameColor: e.target.value })}
                />
                <span>{style.eyeFrameColor}</span>
              </div>
            </div>
            <div className="field">
              <label htmlFor="eye-dot-color">Eye Dot</label>
              <div className="color-input-wrap">
                <input
                  id="eye-dot-color"
                  type="color"
                  value={style.eyeDotColor}
                  onChange={(e) => onChange({ ...style, eyeDotColor: e.target.value })}
                />
                <span>{style.eyeDotColor}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Colors & Gradients */}
      <div className="control-group">
        <h3>Colors &amp; Gradients</h3>
        <div className="preset-row">
          {COLOR_PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              className="preset-swatch"
              title={p.name}
              onClick={() =>
                onChange({
                  ...style,
                  foreground: { ...style.foreground, type: p.type, color1: p.fg1, color2: p.fg2 },
                  backgroundColor: p.bg,
                })
              }
            >
              <span
                className="swatch-dot"
                style={{
                  background:
                    p.type === 'solid'
                      ? p.fg1
                      : `linear-gradient(135deg, ${p.fg1}, ${p.fg2})`,
                }}
              />
              <span>{p.name}</span>
            </button>
          ))}
        </div>

        <div className="segmented-3">
          {(['solid', 'linear', 'radial'] as GradientType[]).map((gt) => (
            <button
              key={gt}
              type="button"
              className={style.foreground.type === gt ? 'active' : ''}
              onClick={() =>
                onChange({ ...style, foreground: { ...style.foreground, type: gt } })
              }
            >
              {gt === 'solid' ? 'Solid' : gt === 'linear' ? 'Linear' : 'Radial'}
            </button>
          ))}
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="fg-color-1">
              {style.foreground.type === 'solid' ? 'Foreground' : 'Color Start'}
            </label>
            <div className="color-input-wrap">
              <input
                id="fg-color-1"
                type="color"
                value={style.foreground.color1}
                onChange={(e) =>
                  onChange({
                    ...style,
                    foreground: { ...style.foreground, color1: e.target.value },
                  })
                }
              />
              <span>{style.foreground.color1}</span>
            </div>
          </div>

          {style.foreground.type !== 'solid' && (
            <div className="field">
              <label htmlFor="fg-color-2">Color End</label>
              <div className="color-input-wrap">
                <input
                  id="fg-color-2"
                  type="color"
                  value={style.foreground.color2}
                  onChange={(e) =>
                    onChange({
                      ...style,
                      foreground: { ...style.foreground, color2: e.target.value },
                    })
                  }
                />
                <span>{style.foreground.color2}</span>
              </div>
            </div>
          )}
        </div>

        {style.foreground.type === 'linear' && (
          <div className="field">
            <label htmlFor="grad-rot">
              Gradient Angle: <strong>{style.foreground.rotation}°</strong>
            </label>
            <input
              id="grad-rot"
              type="range"
              min={0}
              max={360}
              value={style.foreground.rotation}
              onChange={(e) =>
                onChange({
                  ...style,
                  foreground: { ...style.foreground, rotation: Number(e.target.value) },
                })
              }
            />
          </div>
        )}

        <div className="field-row align-center">
          <div className="field">
            <label htmlFor="bg-color">Background</label>
            <div className="color-input-wrap">
              <input
                id="bg-color"
                type="color"
                disabled={style.transparentBackground}
                value={style.backgroundColor}
                onChange={(e) => onChange({ ...style, backgroundColor: e.target.value })}
              />
              <span>{style.transparentBackground ? 'Transparent' : style.backgroundColor}</span>
            </div>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={style.transparentBackground}
              onChange={(e) => onChange({ ...style, transparentBackground: e.target.checked })}
            />
            <span>Transparent BG</span>
          </label>
        </div>
      </div>

      {/* Center Logo or Emoji */}
      <div className="control-group">
        <div className="group-header">
          <h3>Center Logo or Emoji</h3>
          {overlayEnabled && <span className="badge-info">ECC auto-set to H (30%)</span>}
        </div>
        <div className="segmented-3">
          {(['none', 'emoji', 'image'] as OverlayType[]).map((ot) => (
            <button
              key={ot}
              type="button"
              className={style.overlay.type === ot ? 'active' : ''}
              onClick={() => onChange({ ...style, overlay: { ...style.overlay, type: ot } })}
            >
              {ot === 'none' ? 'None' : ot === 'emoji' ? 'Emoji' : 'Logo Image'}
            </button>
          ))}
        </div>

        {style.overlay.type === 'emoji' && (
          <div className="overlay-controls">
            <div className="emoji-picker-row">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  className={`emoji-btn ${style.overlay.emoji === em ? 'active' : ''}`}
                  onClick={() =>
                    onChange({ ...style, overlay: { ...style.overlay, emoji: em } })
                  }
                >
                  {em}
                </button>
              ))}
            </div>
            <div className="field">
              <label htmlFor="custom-emoji">Custom Emoji or Symbol</label>
              <input
                id="custom-emoji"
                maxLength={8}
                value={style.overlay.emoji}
                onChange={(e) =>
                  onChange({ ...style, overlay: { ...style.overlay, emoji: e.target.value } })
                }
              />
              <span className="hint-text">
                Extrudes as a single-color silhouette in 3D STL (upload an SVG for sharpest 3D vector detail).
              </span>
            </div>
          </div>
        )}

        {style.overlay.type === 'image' && (
          <div className="overlay-controls">
            <div className="upload-row">
              <label className="upload-btn">
                <Upload size={15} />
                <span>{style.overlay.imageDataUrl ? 'Replace Logo' : 'Upload PNG / SVG / JPG'}</span>
                <input
                  type="file"
                  accept="image/png,image/svg+xml,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  hidden
                />
              </label>
              {style.overlay.imageDataUrl && (
                <button
                  type="button"
                  className="btn-ghost-xs"
                  onClick={() =>
                    onChange({ ...style, overlay: { ...style.overlay, imageDataUrl: '' } })
                  }
                >
                  <X size={14} /> Clear
                </button>
              )}
            </div>
          </div>
        )}

        {style.overlay.type !== 'none' && (
          <div className="overlay-controls">
            <div className="field-row">
              <div className="field">
                <label htmlFor="ov-size">
                  Size: <strong>{Math.round(style.overlay.sizeRatio * 100)}%</strong>
                </label>
                <input
                  id="ov-size"
                  type="range"
                  min={0.14}
                  max={0.28}
                  step={0.01}
                  value={style.overlay.sizeRatio}
                  onChange={(e) =>
                    onChange({
                      ...style,
                      overlay: { ...style.overlay, sizeRatio: Number(e.target.value) },
                    })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="ov-pad">
                  Padding: <strong>{style.overlay.padding.toFixed(2)}</strong>
                </label>
                <input
                  id="ov-pad"
                  type="range"
                  min={0.25}
                  max={1.4}
                  step={0.05}
                  value={style.overlay.padding}
                  onChange={(e) =>
                    onChange({
                      ...style,
                      overlay: { ...style.overlay, padding: Number(e.target.value) },
                    })
                  }
                />
              </div>
            </div>

            <div className="field-row align-center">
              <div className="field">
                <label htmlFor="ov-shape">Badge Shape</label>
                <select
                  id="ov-shape"
                  value={style.overlay.shape}
                  onChange={(e) =>
                    onChange({
                      ...style,
                      overlay: { ...style.overlay, shape: e.target.value as OverlayShape },
                    })
                  }
                >
                  <option value="rounded-square">Rounded Square</option>
                  <option value="circle">Circle</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="ov-bg">Badge Fill</label>
                <div className="color-input-wrap">
                  <input
                    id="ov-bg"
                    type="color"
                    value={style.overlay.bgColor}
                    onChange={(e) =>
                      onChange({
                        ...style,
                        overlay: { ...style.overlay, bgColor: e.target.value },
                      })
                    }
                  />
                  <span>{style.overlay.bgColor}</span>
                </div>
              </div>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={style.overlay.excavate}
                onChange={(e) =>
                  onChange({
                    ...style,
                    overlay: { ...style.overlay, excavate: e.target.checked },
                  })
                }
              />
              <span>Excavate modules behind logo (recommended for clean scanning)</span>
            </label>
          </div>
        )}
      </div>

      {/* Circular QR Mode */}
      <div className="control-group">
        <h3>Circular QR Code Mode</h3>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={style.circular.enabled}
            onChange={(e) =>
              onChange({
                ...style,
                circular: { ...style.circular, enabled: e.target.checked },
              })
            }
          />
          <span>Enable scannable circular frame with decorative outer ring dots</span>
        </label>

        {style.circular.enabled && (
          <div className="overlay-controls">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={style.circular.showOuterRing}
                onChange={(e) =>
                  onChange({
                    ...style,
                    circular: { ...style.circular, showOuterRing: e.target.checked },
                  })
                }
              />
              <span>Show circular outer border ring</span>
            </label>
            <div className="field-row">
              {style.circular.showOuterRing && (
                <div className="field">
                  <label htmlFor="circ-ring-w">
                    Ring Width: <strong>{style.circular.ringWidth.toFixed(2)}</strong>
                  </label>
                  <input
                    id="circ-ring-w"
                    type="range"
                    min={0.35}
                    max={1.6}
                    step={0.05}
                    value={style.circular.ringWidth}
                    onChange={(e) =>
                      onChange({
                        ...style,
                        circular: { ...style.circular, ringWidth: Number(e.target.value) },
                      })
                    }
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor="circ-density">
                  Outer Dot Density: <strong>{Math.round(style.circular.decorativeDensity * 100)}%</strong>
                </label>
                <input
                  id="circ-density"
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.05}
                  value={style.circular.decorativeDensity}
                  onChange={(e) =>
                    onChange({
                      ...style,
                      circular: { ...style.circular, decorativeDensity: Number(e.target.value) },
                    })
                  }
                />
              </div>
            </div>
            <p className="hint-text">
              The standard QR square and quiet zone remain intact inside the circle so iOS &amp; Android cameras decode reliably.
            </p>
          </div>
        )}
      </div>

      {/* Error Correction & Quiet Zone */}
      <div className="control-group">
        <h3>Error Correction &amp; Quiet Zone</h3>
        <div className="pill-grid-4">
          {ECC_LEVELS.map((ec) => {
            const isEffective = overlayEnabled
              ? ec.id === 'H'
              : style.errorCorrectionLevel === ec.id;
            return (
              <button
                key={ec.id}
                type="button"
                disabled={overlayEnabled && ec.id !== 'H'}
                className={`pill-btn ${isEffective ? 'active' : ''}`}
                onClick={() => onChange({ ...style, errorCorrectionLevel: ec.id })}
              >
                {ec.label} ({ec.pct})
              </button>
            );
          })}
        </div>
        <div className="field">
          <label htmlFor="quiet-zone">
            Quiet Zone Margin: <strong>{style.quietZone} modules</strong>
          </label>
          <input
            id="quiet-zone"
            type="range"
            min={1}
            max={8}
            step={1}
            value={style.quietZone}
            onChange={(e) => onChange({ ...style, quietZone: Number(e.target.value) })}
          />
        </div>
      </div>
    </div>
  );
}
