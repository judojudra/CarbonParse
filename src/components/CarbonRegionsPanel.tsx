import { Check, Globe, Leaf, Sparkles } from 'lucide-react';
import type { AnalysisResult } from '../engine/types';

interface CarbonRegionsPanelProps {
  result: AnalysisResult;
  onSelectTargetRegion: (regionId: string) => void;
}

export function CarbonRegionsPanel({ result, onSelectTargetRegion }: CarbonRegionsPanelProps) {
  const { primaryRegion, targetRegion, regionAlternatives, offsetPortfolios, totals } = result;

  return (
    <div style={{ display: 'grid', gap: '1.25rem' }}>
      <section className="panel" aria-label="Current region energy profile">
        <div className="panel-header">
          <h3 className="panel-title">
            <Globe size={16} color="var(--accent-emerald)" aria-hidden="true" />
            Grid Carbon Intensity &amp; Renewable Alternates
          </h3>
          <span className="badge badge-neutral mono">
            Origin: {primaryRegion.id} ({primaryRegion.gco2PerKwh} gCO₂/kWh)
          </span>
        </div>

        <div className="panel-body">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '1rem',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '0.9rem 1rem',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Active Terraform Target Region</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span className="mono">{targetRegion.id}</span> · {targetRegion.name}
                {targetRegion.carbonNeutral && (
                  <span className="badge badge-emerald">
                    <Sparkles size={11} aria-hidden="true" />
                    Carbon-Neutral / {targetRegion.renewablePct}% Clean
                  </span>
                )}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBlockStart: '0.2rem' }}>
                {targetRegion.energyMix} · PUE {targetRegion.pue}
              </div>
            </div>

            {targetRegion.id !== primaryRegion.id && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onSelectTargetRegion(primaryRegion.id)}
              >
                Reset to {primaryRegion.id}
              </button>
            )}
          </div>

          <div className="table-scroll">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>Alternate Region</th>
                  <th>Energy Mix</th>
                  <th>Grid Intensity</th>
                  <th>Projected CO₂e</th>
                  <th>Cost Impact</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {regionAlternatives.map((alt) => {
                  const isSelected = targetRegion.id === alt.region.id;
                  return (
                    <tr key={alt.region.id}>
                      <td>
                        <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span className="mono">{alt.region.id}</span>
                          {alt.region.carbonNeutral && <span className="badge badge-emerald">100% / Net-Zero</span>}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {alt.region.name} · {alt.tradeoffNote}
                        </div>
                      </td>
                      <td style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', maxInlineSize: '28ch' }}>
                        {alt.region.energyMix}
                      </td>
                      <td className="tabular">
                        <strong>{alt.region.gco2PerKwh}</strong> gCO₂/kWh
                        <div style={{ fontSize: '0.72rem', color: 'var(--accent-emerald)' }}>
                          {alt.region.renewablePct}% renewable
                        </div>
                      </td>
                      <td className="tabular">
                        <strong>{alt.projectedMonthlyCo2Kg.toFixed(1)} kg</strong>/mo
                        <div style={{ fontSize: '0.72rem', color: 'var(--accent-emerald-bright)' }}>
                          -{alt.co2SavedPct.toFixed(0)}% vs origin
                        </div>
                      </td>
                      <td className="tabular">
                        {alt.costDeltaUsd <= 0 ? (
                          <span style={{ color: 'var(--accent-emerald-bright)', fontWeight: 600 }}>
                            -${Math.abs(Math.round(alt.costDeltaUsd))}/mo ({alt.costDeltaPct.toFixed(0)}%)
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-secondary)' }}>
                            +${Math.round(alt.costDeltaUsd)}/mo (+{alt.costDeltaPct.toFixed(0)}%)
                          </span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`btn btn-sm ${isSelected ? 'btn-primary' : ''}`}
                          onClick={() => onSelectTargetRegion(alt.region.id)}
                        >
                          {isSelected ? (
                            <>
                              <Check size={13} aria-hidden="true" />
                              Active in TF
                            </>
                          ) : (
                            'Apply to Plan'
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="panel" aria-label="Residual carbon offset recommendations">
        <div className="panel-header">
          <h3 className="panel-title">
            <Leaf size={16} color="var(--accent-emerald)" aria-hidden="true" />
            Verified Carbon Offsets for Residual Emissions
          </h3>
          <span className="badge badge-neutral tabular">
            Residual: {totals.withRegionShiftCo2Kg.toFixed(1)} kg CO₂e/mo ({(totals.withRegionShiftCo2Kg / 1000).toFixed(3)} t)
          </span>
        </div>

        <div className="panel-body">
          <div className="cards-grid">
            {offsetPortfolios.map((offset) => (
              <article className="rec-card" key={offset.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <span className="badge badge-emerald">{offset.registry}</span>
                  <span className="mono tabular" style={{ fontWeight: 700 }}>
                    ${offset.monthlyOffsetCostUsd.toFixed(2)}/mo
                  </span>
                </div>
                <h4 style={{ fontSize: '0.9rem', fontWeight: 600 }}>{offset.name}</h4>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{offset.coBenefits}</p>
                <div className="rec-card-footer">
                  <span>{offset.permanenceYears}</span>
                  <span className="mono">${offset.pricePerTonUsd}/tCO₂e</span>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
