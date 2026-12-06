import { DollarSign, Leaf, ShieldCheck, TrendingDown } from 'lucide-react';
import type { AnalysisResult } from '../engine/types';

interface KpiStripProps {
  result: AnalysisResult;
}

function fmtUsd(val: number): string {
  return '$' + Math.round(val).toLocaleString('en-US');
}

export function KpiStrip({ result }: KpiStripProps) {
  const { totals, primaryRegion, targetRegion } = result;
  const regionChanged = primaryRegion.id !== targetRegion.id;

  return (
    <section className="kpi-grid" aria-label="Optimization summary metrics">
      <div className="kpi-card kpi-card--hero">
        <div className="kpi-label">
          <span>Projected Monthly Savings</span>
          <DollarSign size={16} color="var(--accent-emerald-bright)" aria-hidden="true" />
        </div>
        <div className="kpi-value tabular" style={{ color: 'var(--accent-emerald-bright)' }}>
          {fmtUsd(Math.max(0, totals.monthlySavings))}
          <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-secondary)' }}>/mo</span>
        </div>
        <div className="kpi-sub tabular">
          <span className="badge badge-emerald">-{totals.savingsPct.toFixed(1)}% spend</span>
          <span>
            {fmtUsd(totals.currentMonthlyCost)} → <strong>{fmtUsd(totals.optimizedMonthlyCost)}</strong>/mo
          </span>
        </div>
      </div>

      <div className="kpi-card">
        <div className="kpi-label">
          <span>Annualized Cost Reduction</span>
          <TrendingDown size={16} color="var(--accent-sky)" aria-hidden="true" />
        </div>
        <div className="kpi-value tabular">{fmtUsd(Math.max(0, totals.annualSavings))}</div>
        <div className="kpi-sub tabular">
          <span className="badge badge-sky">
            {totals.totalVcpuBefore} → {totals.totalVcpuAfter} vCPU
          </span>
          <span>12-month projected cash saved</span>
        </div>
      </div>

      <div className="kpi-card">
        <div className="kpi-label">
          <span>Infra Necessity Index</span>
          <ShieldCheck size={16} color="var(--accent-amber)" aria-hidden="true" />
        </div>
        <div className="kpi-value tabular">{totals.necessityScore}%</div>
        <div className="kpi-sub">
          {totals.eliminatedCount > 0 ? (
            <span className="badge badge-rose">{totals.eliminatedCount} unneeded</span>
          ) : (
            <span className="badge badge-emerald">0 zombies</span>
          )}
          <span className="badge badge-amber">{totals.rightsizedCount} rightsizable</span>
        </div>
      </div>

      <div className="kpi-card">
        <div className="kpi-label">
          <span>Monthly Carbon Output</span>
          <Leaf size={16} color="var(--accent-emerald)" aria-hidden="true" />
        </div>
        <div className="kpi-value tabular">
          {totals.withRegionShiftCo2Kg.toFixed(0)}{' '}
          <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-secondary)' }}>kg CO₂e</span>
        </div>
        <div className="kpi-sub tabular">
          <span className="badge badge-emerald">-{totals.co2SavedPct.toFixed(0)}% CO₂e</span>
          <span>
            {totals.currentMonthlyCo2Kg.toFixed(0)} → {totals.withRegionShiftCo2Kg.toFixed(0)} kg
            {regionChanged ? ` (${targetRegion.id})` : ''}
          </span>
        </div>
      </div>
    </section>
  );
}
