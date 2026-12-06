import { BarChart3, Gauge } from 'lucide-react';
import type { AnalysisResult } from '../engine/types';

interface CostCarbonChartsProps {
  result: AnalysisResult;
}

export function CostCarbonCharts({ result }: CostCarbonChartsProps) {
  const maxCost = Math.max(1, ...result.resources.map((r) => r.currentMonthlyCost));

  return (
    <div className="charts-grid">
      <section className="panel" aria-label="Cost optimization breakdown by resource">
        <div className="panel-header">
          <h3 className="panel-title">
            <BarChart3 size={16} color="var(--accent-emerald)" aria-hidden="true" />
            Monthly Spend: Current vs. Optimized
          </h3>
          <span className="badge badge-emerald tabular">
            Save ${Math.round(Math.max(0, result.totals.monthlySavings)).toLocaleString()}/mo
          </span>
        </div>
        <div className="panel-body">
          {result.resources.map((item) => {
            const beforePct = (item.currentMonthlyCost / maxCost) * 100;
            const afterPct = (item.optimizedMonthlyCost / maxCost) * 100;
            return (
              <div className="bar-row" key={item.resource.id}>
                <div className="bar-meta">
                  <span className="mono" style={{ fontWeight: 500 }}>
                    {item.resource.tfName}
                  </span>
                  <span className="tabular" style={{ color: 'var(--text-secondary)' }}>
                    ${Math.round(item.currentMonthlyCost).toLocaleString()} →{' '}
                    <strong style={{ color: 'var(--accent-emerald-bright)' }}>
                      ${Math.round(item.optimizedMonthlyCost).toLocaleString()}
                    </strong>
                  </span>
                </div>
                <div className="bar-track" aria-hidden="true">
                  <div className="bar-fill-before" style={{ inlineSize: `${beforePct}%` }} />
                  <div className="bar-fill-after" style={{ inlineSize: `${afterPct}%` }} />
                </div>
              </div>
            );
          })}
          <div style={{ display: 'flex', gap: '1rem', fontSize: '0.73rem', color: 'var(--text-muted)', paddingBlockStart: '0.25rem' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ inlineSize: 10, blockSize: 10, borderRadius: 3, background: 'rgba(148,163,184,0.38)', display: 'inline-block' }} />
              Current Spend
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ inlineSize: 10, blockSize: 10, borderRadius: 3, background: 'var(--accent-emerald)', display: 'inline-block' }} />
              Optimized Spend
            </span>
          </div>
        </div>
      </section>

      <section className="panel" aria-label="Optimal benchmark comparison">
        <div className="panel-header">
          <h3 className="panel-title">
            <Gauge size={16} color="var(--accent-sky)" aria-hidden="true" />
            Workload vs. Optimal Benchmarks
          </h3>
          <span className="badge badge-neutral">Target Band: 60–80%</span>
        </div>
        <div className="panel-body">
          {result.benchmarks.map((b) => {
            const pct = b.unit === '%' ? Math.min(100, b.yours) : Math.min(100, Math.round((b.yours / 650) * 100));
            const statusClass =
              b.status === 'Optimal' ? 'badge-emerald' : b.status === 'Underutilized' ? 'badge-amber' : 'badge-rose';

            return (
              <div className="bar-row" key={b.metric}>
                <div className="bar-meta">
                  <span>{b.metric}</span>
                  <span className="tabular" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                    <strong>
                      {b.yours}
                      {b.unit === '%' ? '%' : ` ${b.unit}`}
                    </strong>
                    <span style={{ color: 'var(--text-muted)' }}>
                      (target {b.optimal}
                      {b.unit === '%' ? '%' : ` ${b.unit}`})
                    </span>
                    <span className={`badge ${statusClass}`}>{b.status}</span>
                  </span>
                </div>
                <div className="bar-track" aria-hidden="true">
                  {b.unit === '%' && <div className="benchmark-band" />}
                  <div
                    className="bar-fill-after"
                    style={{
                      inlineSize: `${pct}%`,
                      background:
                        b.status === 'Optimal'
                          ? 'var(--accent-emerald)'
                          : b.status === 'Underutilized'
                            ? 'var(--accent-amber)'
                            : 'var(--accent-rose)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
