import { Lightbulb, ShieldAlert } from 'lucide-react';
import type { Recommendation } from '../engine/types';

interface RecommendationsPanelProps {
  recommendations: Recommendation[];
}

export function RecommendationsPanel({ recommendations }: RecommendationsPanelProps) {
  if (recommendations.length === 0) {
    return (
      <section className="panel">
        <div className="panel-body">
          <p style={{ color: 'var(--text-secondary)' }}>
            No active recommendations — all selected resources are either optimal or toggled off.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="panel" aria-label="Actionable optimization recommendations">
      <div className="panel-header">
        <h3 className="panel-title">
          <Lightbulb size={16} color="var(--accent-amber)" aria-hidden="true" />
          Prioritized Recommendations &amp; Insights
        </h3>
        <span className="badge badge-emerald">{recommendations.length} high-ROI actions</span>
      </div>

      <div className="panel-body">
        <div className="cards-grid">
          {recommendations.map((rec) => {
            const riskClass =
              rec.risk === 'Low' ? 'badge-emerald' : rec.risk === 'Medium' ? 'badge-amber' : 'badge-rose';
            return (
              <article className="rec-card" key={rec.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <span className="badge badge-sky">{rec.category}</span>
                  <span className="mono tabular" style={{ fontWeight: 700, color: 'var(--accent-emerald-bright)' }}>
                    +${Math.round(rec.impactMonthlyUsd).toLocaleString()}/mo
                  </span>
                </div>
                <h4 style={{ fontSize: '0.92rem', fontWeight: 600 }}>{rec.title}</h4>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{rec.rationale}</p>
                <div
                  style={{
                    fontSize: '0.74rem',
                    padding: '0.45rem 0.6rem',
                    borderRadius: 6,
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {rec.benchmarkComparison}
                </div>
                <div className="rec-card-footer">
                  <span className={`badge ${riskClass}`}>
                    <ShieldAlert size={11} aria-hidden="true" />
                    {rec.risk} Risk
                  </span>
                  <span className="tabular">
                    Effort: <strong>{rec.effort}</strong> · {rec.confidence}% conf.
                  </span>
                  <span className="tabular" style={{ color: 'var(--accent-emerald)' }}>
                    -{rec.impactMonthlyCo2Kg.toFixed(1)} kg CO₂e
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
