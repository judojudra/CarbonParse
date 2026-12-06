import {
  Activity,
  Download,
  Globe,
  Lightbulb,
  Moon,
  Rocket,
  Sun,
  Terminal,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CarbonRegionsPanel } from './components/CarbonRegionsPanel';
import { CostCarbonCharts } from './components/CostCarbonCharts';
import { DeployGuide } from './components/DeployGuide';
import { InputStudio } from './components/InputStudio';
import { KpiStrip } from './components/KpiStrip';
import { RecommendationsPanel } from './components/RecommendationsPanel';
import { ResourceAuditTable } from './components/ResourceAuditTable';
import { TerraformViewer } from './components/TerraformViewer';
import { runAnalysis } from './engine/optimizer';
import { parseInfrastructure } from './engine/parser';
import { INFRA_PRESETS, type InfraPreset } from './engine/presets';
import type { OptimizationMode } from './engine/types';

type ActiveTab = 'overview' | 'recommendations' | 'carbon' | 'terraform' | 'deploy';

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [activePresetId, setActivePresetId] = useState<string>(INFRA_PRESETS[0].id);
  const [presetName, setPresetName] = useState<string>(INFRA_PRESETS[0].name);
  const [rawCode, setRawCode] = useState<string>(INFRA_PRESETS[0].code);
  const [mode, setMode] = useState<OptimizationMode>('balanced');
  const [cpuScale, setCpuScale] = useState<number>(1.0);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const [targetRegionId, setTargetRegionId] = useState<string | undefined>(undefined);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const parsed = useMemo(() => {
    const base = parseInfrastructure(rawCode);
    if (cpuScale === 1) return base;
    return {
      ...base,
      resources: base.resources.map((r) => ({
        ...r,
        cpuUtilization: Math.min(98, Math.round(r.cpuUtilization * cpuScale)),
        memUtilization: Math.min(98, Math.round(r.memUtilization * cpuScale)),
      })),
    };
  }, [rawCode, cpuScale]);

  const analysis = useMemo(
    () => runAnalysis(parsed, presetName, mode, excludedIds, targetRegionId),
    [parsed, presetName, mode, excludedIds, targetRegionId]
  );

  const handleSelectPreset = (preset: InfraPreset) => {
    setActivePresetId(preset.id);
    setPresetName(preset.name);
    setRawCode(preset.code);
    setExcludedIds(new Set());
    setTargetRegionId(undefined);
    setCpuScale(1.0);
  };

  const handleChangeCode = (code: string) => {
    setActivePresetId('custom');
    setPresetName('Custom Infrastructure');
    setRawCode(code);
    setTargetRegionId(undefined);
  };

  const handleToggleResource = (id: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDownloadTf = () => {
    const blob = new Blob([analysis.terraformOutput], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'carbonparse-optimized.tf';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 32 32" fill="none">
                <path
                  d="M16 5.5C10.2 5.5 5.5 10.2 5.5 16C5.5 21.8 10.2 26.5 16 26.5C19.6 26.5 22.8 24.7 24.7 21.9L21.3 19.6C20.1 21.3 18.2 22.4 16 22.4C12.5 22.4 9.6 19.5 9.6 16C9.6 12.5 12.5 9.6 16 9.6C18.2 9.6 20.1 10.7 21.3 12.4L24.7 10.1C22.8 7.3 19.6 5.5 16 5.5Z"
                  fill="#10B981"
                />
                <circle cx="23.5" cy="16" r="2.75" fill="#F59E0B" />
              </svg>
            </div>
            <div>
              <div className="brand-title">
                CarbonParse
                <span className="domain-pill">carbonparse.com</span>
              </div>
            </div>
          </div>

          <nav className="nav-tabs" role="tablist" aria-label="Workspace views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'overview'}
              className="nav-tab"
              onClick={() => setActiveTab('overview')}
            >
              <Activity size={14} aria-hidden="true" />
              Overview &amp; Audit
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'recommendations'}
              className="nav-tab"
              onClick={() => setActiveTab('recommendations')}
            >
              <Lightbulb size={14} aria-hidden="true" />
              Recommendations ({analysis.recommendations.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'carbon'}
              className="nav-tab"
              onClick={() => setActiveTab('carbon')}
            >
              <Globe size={14} aria-hidden="true" />
              Carbon &amp; Regions
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'terraform'}
              className="nav-tab"
              onClick={() => setActiveTab('terraform')}
            >
              <Terminal size={14} aria-hidden="true" />
              Terraform Output
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'deploy'}
              className="nav-tab"
              onClick={() => setActiveTab('deploy')}
            >
              <Rocket size={14} aria-hidden="true" />
              Deploy
            </button>
          </nav>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={handleDownloadTf}>
              <Download size={14} aria-hidden="true" />
              Export .tf
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        <KpiStrip result={analysis} />

        <div className="workspace-split">
          <InputStudio
            activePresetId={activePresetId}
            rawCode={rawCode}
            mode={mode}
            cpuScale={cpuScale}
            parseWarnings={analysis.parseWarnings}
            detectedFormat={analysis.detectedFormat}
            resourceCount={analysis.resources.length}
            onSelectPreset={handleSelectPreset}
            onChangeCode={handleChangeCode}
            onChangeMode={setMode}
            onChangeCpuScale={setCpuScale}
          />

          <div style={{ display: 'grid', gap: '1.25rem', minInlineSize: 0 }}>
            {activeTab === 'overview' && (
              <>
                <CostCarbonCharts result={analysis} />
                <ResourceAuditTable resources={analysis.resources} onToggleResource={handleToggleResource} />
              </>
            )}

            {activeTab === 'recommendations' && (
              <RecommendationsPanel recommendations={analysis.recommendations} />
            )}

            {activeTab === 'carbon' && (
              <CarbonRegionsPanel result={analysis} onSelectTargetRegion={setTargetRegionId} />
            )}

            {activeTab === 'terraform' && <TerraformViewer result={analysis} />}

            {activeTab === 'deploy' && <DeployGuide />}
          </div>
        </div>
      </main>

      <footer className="footer">
        CarbonParse Prototype · Cloud FinOps + GreenOps Engine for <span className="mono">carbonparse.com</span> · Client-side HCL / K8s / JSON parser
      </footer>
    </div>
  );
}

export default App;
