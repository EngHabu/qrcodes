import { Layers, Printer } from 'lucide-react';
import type { StlGenerationResult } from '../lib/stlGenerator';
import type { StlOverlayRelief } from '../lib/stlOverlay';
import type { OverlayType, StlAttachmentType, StlBaseShape, StlConfig } from '../lib/types';

interface StlPanelProps {
  config: StlConfig;
  onChange: (next: StlConfig) => void;
  stlResult: StlGenerationResult | null;
  overlayType: OverlayType;
  overlayRelief: StlOverlayRelief | null;
}

export function StlPanel({
  config,
  onChange,
  stlResult,
  overlayType,
  overlayRelief,
}: StlPanelProps) {
  const colorSwapZMm = stlResult?.colorSwapZMm ?? config.baseThicknessMm;
  const totalDepthMm =
    stlResult?.dimensionsMm.depth ??
    config.baseThicknessMm +
      Math.max(config.reliefHeightMm, config.raisedBorder ? config.borderHeightMm : 0);
  const layer020 = Math.round(colorSwapZMm / 0.2) + 1;
  const layer016 = Math.round(colorSwapZMm / 0.16) + 1;
  const smallModuleWarning = stlResult ? stlResult.moduleSizeMm < 0.85 : false;

  const applyPreset = (preset: 'keychain' | 'luggage' | 'sign') => {
    if (preset === 'keychain') {
      onChange({
        ...config,
        sizeMm: 45,
        baseThicknessMm: 2.2,
        reliefHeightMm: 0.8,
        baseShape: 'rounded',
        cornerRadiusMm: 5,
        raisedBorder: true,
        borderWidthMm: 1.8,
        borderHeightMm: 0.8,
        attachment: 'keychain',
        keychainHole: true,
        keychainHoleDiameterMm: 4.0,
      });
    } else if (preset === 'luggage') {
      onChange({
        ...config,
        sizeMm: 65,
        baseThicknessMm: 2.6,
        reliefHeightMm: 0.8,
        baseShape: 'rounded',
        cornerRadiusMm: 6,
        raisedBorder: true,
        borderWidthMm: 2.0,
        borderHeightMm: 0.8,
        attachment: 'luggage-tag',
        keychainHole: false,
        luggageSlotWidthMm: 16.0,
        luggageSlotHeightMm: 4.5,
        luggageHeaderHeightMm: 15.0,
      });
    } else {
      onChange({
        ...config,
        sizeMm: 90,
        baseThicknessMm: 2.4,
        reliefHeightMm: 1.0,
        baseShape: 'rounded',
        cornerRadiusMm: 6,
        raisedBorder: true,
        borderWidthMm: 2.4,
        borderHeightMm: 1.0,
        attachment: 'none',
        keychainHole: false,
      });
    }
  };

  const handleAttachmentChange = (nextAttachment: StlAttachmentType) => {
    if (nextAttachment === 'luggage-tag' && config.attachment !== 'luggage-tag') {
      onChange({
        ...config,
        attachment: 'luggage-tag',
        keychainHole: false,
        sizeMm: Math.max(config.sizeMm, 65),
        baseThicknessMm: Math.max(config.baseThicknessMm, 2.6),
        baseShape: config.baseShape === 'square' ? 'rounded' : config.baseShape,
        cornerRadiusMm: Math.max(config.cornerRadiusMm, 6),
      });
      return;
    }
    onChange({
      ...config,
      attachment: nextAttachment,
      keychainHole: nextAttachment === 'keychain',
    });
  };

  return (
    <div className="panel-section">
      {/* Filament Swap Callout */}
      <div className="filament-card">
        <div className="filament-header">
          <Layers size={18} />
          <div>
            <strong>Filament Color Swap Height</strong>
            <div className="filament-z">Z = {colorSwapZMm.toFixed(2)} mm</div>
          </div>
        </div>
        <p className="filament-details">
          Pause / M600 at <strong>Layer {layer020}</strong> (0.20mm layers) or{' '}
          <strong>Layer {layer016}</strong> (0.16mm layers). Total height:{' '}
          <strong>{totalDepthMm.toFixed(2)} mm</strong>.
        </p>
        {stlResult && (
          <div className="filament-metrics">
            <span>
              Size: {stlResult.dimensionsMm.width.toFixed(0)}×{stlResult.dimensionsMm.height.toFixed(0)} mm
            </span>
            <span>Pitch: {stlResult.moduleSizeMm.toFixed(2)} mm</span>
            <span>Triangles: {stlResult.triangleCount.toLocaleString()}</span>
          </div>
        )}
        {smallModuleWarning && (
          <p className="filament-warn">
            <Printer size={14} /> Module pitch is under 0.85 mm — consider increasing physical size or shortening the payload for crisp 0.4 mm nozzle printing.
          </p>
        )}
      </div>

      {/* Quick Presets */}
      <div className="control-group">
        <h3>Quick Print Presets</h3>
        <div className="segmented-3">
          <button
            type="button"
            className={config.attachment === 'keychain' && config.sizeMm <= 50 ? 'active' : ''}
            onClick={() => applyPreset('keychain')}
          >
            Keychain (45mm)
          </button>
          <button
            type="button"
            className={config.attachment === 'luggage-tag' ? 'active' : ''}
            onClick={() => applyPreset('luggage')}
          >
            Luggage Tag
          </button>
          <button
            type="button"
            className={config.attachment === 'none' && config.sizeMm >= 85 ? 'active' : ''}
            onClick={() => applyPreset('sign')}
          >
            Sign (90mm)
          </button>
        </div>
      </div>

      {/* Physical Dimensions */}
      <div className="control-group">
        <h3>Dimensions (mm)</h3>
        <div className="field">
          <label htmlFor="stl-size">
            Physical Width / Diameter: <strong>{config.sizeMm} mm</strong>
          </label>
          <input
            id="stl-size"
            type="range"
            min={25}
            max={180}
            step={1}
            value={config.sizeMm}
            onChange={(e) => onChange({ ...config, sizeMm: Number(e.target.value) })}
          />
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="stl-base">
              Base Thickness: <strong>{config.baseThicknessMm.toFixed(1)} mm</strong>
            </label>
            <input
              id="stl-base"
              type="range"
              min={0.8}
              max={6.0}
              step={0.2}
              value={config.baseThicknessMm}
              onChange={(e) => onChange({ ...config, baseThicknessMm: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label htmlFor="stl-relief">
              QR Relief Height: <strong>{config.reliefHeightMm.toFixed(1)} mm</strong>
            </label>
            <input
              id="stl-relief"
              type="range"
              min={0.4}
              max={4.0}
              step={0.2}
              value={config.reliefHeightMm}
              onChange={(e) => onChange({ ...config, reliefHeightMm: Number(e.target.value) })}
            />
          </div>
        </div>
      </div>

      {/* Base Shape */}
      <div className="control-group">
        <h3>Base Plate Shape</h3>
        <div className="segmented-3">
          {(['square', 'rounded', 'circle'] as StlBaseShape[]).map((shape) => (
            <button
              key={shape}
              type="button"
              className={config.baseShape === shape ? 'active' : ''}
              onClick={() => onChange({ ...config, baseShape: shape })}
            >
              {shape === 'square' ? 'Square' : shape === 'rounded' ? 'Rounded' : 'Circle'}
            </button>
          ))}
        </div>
        {config.baseShape === 'rounded' && (
          <div className="field">
            <label htmlFor="stl-cr">
              Corner Radius: <strong>{config.cornerRadiusMm.toFixed(1)} mm</strong>
            </label>
            <input
              id="stl-cr"
              type="range"
              min={1}
              max={20}
              step={0.5}
              value={config.cornerRadiusMm}
              onChange={(e) => onChange({ ...config, cornerRadiusMm: Number(e.target.value) })}
            />
          </div>
        )}
      </div>

      {/* Top Attachment */}
      <div className="control-group">
        <h3>Top Attachment</h3>
        <div className="segmented-3">
          {(
            [
              { id: 'none', label: 'None' },
              { id: 'keychain', label: 'Keychain Hole' },
              { id: 'luggage-tag', label: 'Luggage Slot' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={config.attachment === item.id ? 'active' : ''}
              onClick={() => handleAttachmentChange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {config.attachment === 'keychain' && (
          <div className="field">
            <label htmlFor="stl-khd">
              Hole Diameter: <strong>{config.keychainHoleDiameterMm.toFixed(1)} mm</strong>
            </label>
            <input
              id="stl-khd"
              type="range"
              min={2.5}
              max={8.0}
              step={0.5}
              value={config.keychainHoleDiameterMm}
              onChange={(e) =>
                onChange({ ...config, keychainHoleDiameterMm: Number(e.target.value) })
              }
            />
          </div>
        )}

        {config.attachment === 'luggage-tag' && (
          <>
            <div className="field-row">
              <div className="field">
                <label htmlFor="stl-sw">
                  Slot Width: <strong>{config.luggageSlotWidthMm.toFixed(1)} mm</strong>
                </label>
                <input
                  id="stl-sw"
                  type="range"
                  min={10}
                  max={30}
                  step={0.5}
                  value={config.luggageSlotWidthMm}
                  onChange={(e) =>
                    onChange({ ...config, luggageSlotWidthMm: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="stl-sh">
                  Slot Height: <strong>{config.luggageSlotHeightMm.toFixed(1)} mm</strong>
                </label>
                <input
                  id="stl-sh"
                  type="range"
                  min={3.0}
                  max={8.0}
                  step={0.5}
                  value={config.luggageSlotHeightMm}
                  onChange={(e) =>
                    onChange({ ...config, luggageSlotHeightMm: Number(e.target.value) })
                  }
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="stl-hh">
                Top Strap Header Height: <strong>{config.luggageHeaderHeightMm.toFixed(0)} mm</strong>
              </label>
              <input
                id="stl-hh"
                type="range"
                min={12}
                max={26}
                step={1}
                value={config.luggageHeaderHeightMm}
                onChange={(e) =>
                  onChange({ ...config, luggageHeaderHeightMm: Number(e.target.value) })
                }
              />
            </div>
          </>
        )}
      </div>

      {/* Print Features */}
      <div className="control-group">
        <h3>3D Print Features</h3>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={config.raisedBorder}
            onChange={(e) => onChange({ ...config, raisedBorder: e.target.checked })}
          />
          <span>Raised perimeter border</span>
        </label>
        {config.raisedBorder && (
          <div className="field-row">
            <div className="field">
              <label htmlFor="stl-bw">
                Border Width: <strong>{config.borderWidthMm.toFixed(1)} mm</strong>
              </label>
              <input
                id="stl-bw"
                type="range"
                min={1.0}
                max={6.0}
                step={0.2}
                value={config.borderWidthMm}
                onChange={(e) => onChange({ ...config, borderWidthMm: Number(e.target.value) })}
              />
            </div>
            <div className="field">
              <label htmlFor="stl-bh">
                Border Height: <strong>{config.borderHeightMm.toFixed(1)} mm</strong>
              </label>
              <input
                id="stl-bh"
                type="range"
                min={0.4}
                max={4.0}
                step={0.2}
                value={config.borderHeightMm}
                onChange={(e) => onChange({ ...config, borderHeightMm: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={config.extrudeOverlay}
            onChange={(e) => onChange({ ...config, extrudeOverlay: e.target.checked })}
          />
          <span>Extrude center SVG logo / emoji in 3D relief</span>
        </label>
        {overlayType !== 'none' && config.extrudeOverlay && (
          <p className="hint-text">
            {overlayRelief?.kind === 'polygons'
              ? 'Active: crisp vector SVG paths extruded at QR relief height.'
              : overlayRelief?.kind === 'bitmap'
                ? 'Active: silhouette extruded at QR relief height (upload a clean SVG for sharpest vector edges).'
                : 'Select an emoji or upload an SVG/PNG in Design & Style to extrude in the center.'}
          </p>
        )}

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={config.inverted}
            onChange={(e) => onChange({ ...config, inverted: e.target.checked })}
          />
          <span>Inverted / Recessed QR (dark modules recessed into raised surface)</span>
        </label>
      </div>
    </div>
  );
}
