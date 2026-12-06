import { FileCode2, SlidersHorizontal, Upload, AlertTriangle } from 'lucide-react';
import { useRef } from 'react';
import { INFRA_PRESETS, type InfraPreset } from '../engine/presets';
import type { OptimizationMode } from '../engine/types';

interface InputStudioProps {
  activePresetId: string;
  rawCode: string;
  mode: OptimizationMode;
  cpuScale: number;
  parseWarnings: string[];
  detectedFormat: string;
  resourceCount: number;
  onSelectPreset: (preset: InfraPreset) => void;
  onChangeCode: (code: string) => void;
  onChangeMode: (mode: OptimizationMode) => void;
  onChangeCpuScale: (scale: number) => void;
}

export function InputStudio({
  activePresetId,
  rawCode,
  mode,
  cpuScale,
  parseWarnings,
  detectedFormat,
  resourceCount,
  onSelectPreset,
  onChangeCode,
  onChangeMode,
  onChangeCpuScale,
}: InputStudioProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeCode(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <aside className="panel" aria-label="Infrastructure input studio">
      <div className="panel-header">
        <h2 className="panel-title">
          <FileCode2 size={17} color="var(--accent-emerald)" aria-hidden="true" />
          Infrastructure &amp; Workload Input
        </h2>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={13} aria-hidden="true" />
          Upload .tf / .json / .yaml
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".tf,.hcl,.json,.yaml,.yml,.txt"
          style={{ display: 'none' }}
          onChange={handleFileUpload}
        />
      </div>

      <div className="panel-body">
        <div>
          <div
            style={{
              fontSize: '0.74rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              marginBlockEnd: '0.45rem',
            }}
          >
            Company Infra Presets
          </div>
          <div className="preset-list">
            {INFRA_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`preset-chip ${activePresetId === preset.id ? 'is-active' : ''}`}
                onClick={() => onSelectPreset(preset)}
                title={preset.subtitle}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        <div className="code-editor-wrap">
          <div className="code-editor-bar">
            <span className="mono">
              format: <strong style={{ color: '#34d399' }}>{detectedFormat.toUpperCase()}</strong> ·{' '}
              {resourceCount} resources parsed
            </span>
            <span>Supports Terraform HCL, K8s YAML, JSON</span>
          </div>
          <textarea
            className="code-input"
            aria-label="Infrastructure definition code"
            spellCheck={false}
            value={rawCode}
            onChange={(e) => onChangeCode(e.target.value)}
          />
        </div>

        {parseWarnings.length > 0 && (
          <div className="alert-banner" role="status">
            <AlertTriangle size={16} color="var(--accent-amber)" aria-hidden="true" />
            <span>{parseWarnings[0]}</span>
          </div>
        )}

        <div style={{ display: 'grid', gap: '0.65rem' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.8rem',
              fontWeight: 600,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <SlidersHorizontal size={14} color="var(--accent-emerald)" aria-hidden="true" />
              Optimization Aggressiveness
            </span>
            <span className="badge badge-neutral" style={{ textTransform: 'capitalize' }}>
              {mode}
            </span>
          </div>

          <div className="mode-group" role="group" aria-label="Optimization mode">
            {(['conservative', 'balanced', 'aggressive'] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={`mode-btn ${mode === m ? 'is-active' : ''}`}
                onClick={() => onChangeMode(m)}
              >
                {m === 'conservative' ? 'Conservative' : m === 'balanced' ? 'Balanced (Rec)' : 'Zero-Waste'}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'grid', gap: '0.35rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
            <span style={{ color: 'var(--text-secondary)' }}>Workload Load Simulation Multiplier</span>
            <strong className="mono">{cpuScale.toFixed(1)}×</strong>
          </div>
          <input
            type="range"
            min="0.5"
            max="2.5"
            step="0.1"
            value={cpuScale}
            aria-label="Workload load simulation multiplier"
            onChange={(e) => onChangeCpuScale(Number(e.target.value))}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
            <span>0.5× Low Traffic</span>
            <span>1.0× Baseline</span>
            <span>2.5× Peak Surge</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
