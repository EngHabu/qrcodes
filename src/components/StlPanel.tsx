import { Layers, Printer } from 'lucide-react';
import type { StlGenerationResult } from '../lib/stlGenerator';
import type { StlBaseShape, StlConfig } from '../lib/types';

interface StlPanelProps {
  config: StlConfig;
  onChange: (next: StlConfig) => void;
  stlResult: StlGenerationResult | null;
}

export function StlPanel({ config, onChange, stlResult }: StlPanelProps) {
  const colorSwapZMm = stlResult?.colorSwapZMm ?? config.baseThicknessMm;
  const totalDepthMm =
    stlResult?.dimensionsMm.depth ??
    config.baseThicknessMm +
      Math.max(config.reliefHeightMm, config.raisedBorder ? config.borderHeightMm : 0);
  const layer020 = Math.round(colorSwapZMm / 0.2) + 1;
  const layer016 = Math.round(colorSwapZMm / 0.16) + 1;
  const smallModuleWarning = stlResult ? stlResult.moduleSizeMm < 0.85 : false;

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
            <span>Module pitch: {stlResult.moduleSizeMm.toFixed(2)} mm</span>
            <span>Triangles: {stlResult.triangleCount.toLocaleString()}</span>
          </div>
        )}
        {smallModuleWarning && (
          <p className="filament-warn">
            <Printer size={14} /> Module pitch is under 0.85 mm — consider increasing physical size or shortening the payload for crisp 0.4 mm nozzle printing.
          </p>
        )}
      </div>

      {/* Physical Dimensions */}
      <div className="control-group">
        <h3>Dimensions (mm)</h3>
        <div className="field">
          <label htmlFor="stl-size">
            Physical Size / Diameter: <strong>{config.sizeMm} mm</strong>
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
            checked={config.keychainHole}
            onChange={(e) => onChange({ ...config, keychainHole: e.target.checked })}
          />
          <span>Add keychain ring hole at top edge</span>
        </label>
        {config.keychainHole && (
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
