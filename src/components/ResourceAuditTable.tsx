import { CheckCircle2, Layers, Trash2, ArrowRight } from 'lucide-react';
import type { ResourceAnalysis } from '../engine/types';

interface ResourceAuditTableProps {
  resources: ResourceAnalysis[];
  onToggleResource: (id: string) => void;
}

function verdictBadgeClass(verdict: ResourceAnalysis['verdict']): string {
  switch (verdict) {
    case 'Eliminate':
      return 'badge-rose';
    case 'Rearchitect':
      return 'badge-sky';
    case 'Rightsize':
    case 'Schedule':
      return 'badge-amber';
    default:
      return 'badge-emerald';
  }
}

export function ResourceAuditTable({ resources, onToggleResource }: ResourceAuditTableProps) {
  return (
    <section className="panel" aria-label="Resource necessity and rightsizing audit">
      <div className="panel-header">
        <h3 className="panel-title">
          <Layers size={16} color="var(--accent-emerald)" aria-hidden="true" />
          Resource Necessity &amp; Rightsizing Audit
        </h3>
        <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
          Toggle changes to customize Terraform output
        </span>
      </div>

      <div className="table-scroll">
        <table className="audit-table">
          <thead>
            <tr>
              <th>Apply</th>
              <th>Resource</th>
              <th>Utilization</th>
              <th>Is It Needed? / Verdict</th>
              <th>Optimal Spec</th>
              <th>Monthly Spend</th>
              <th>CO₂e / mo</th>
            </tr>
          </thead>
          <tbody>
            {resources.map((item) => {
              const { resource } = item;
              return (
                <tr key={resource.id} className={!item.enabled ? 'is-disabled' : ''}>
                  <td>
                    <label className="switch" aria-label={`Apply optimization for ${resource.tfName}`}>
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={() => onToggleResource(resource.id)}
                      />
                      <span className="slider" />
                    </label>
                  </td>
                  <td>
                    <div className="mono" style={{ fontWeight: 600 }}>
                      {resource.tfName}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {resource.tfType} · <span className="badge badge-neutral">{resource.environment}</span>
                    </div>
                  </td>
                  <td className="tabular">
                    {resource.vcpu > 0 ? (
                      <>
                        <div>CPU {resource.cpuUtilization}%</div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                          Mem {resource.memUtilization}% · {resource.hoursPerDay}h/d
                        </div>
                      </>
                    ) : (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {resource.storageGb > 0 ? `${resource.storageGb} GB` : `${resource.count} gateways`} ·{' '}
                        {resource.attached ? 'Attached' : 'Unattached'}
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBlockEnd: '0.2rem' }}>
                      <span className={`badge ${verdictBadgeClass(item.verdict)}`}>
                        {item.verdict === 'Eliminate' && <Trash2 size={11} aria-hidden="true" />}
                        {item.verdict === 'Optimal' && <CheckCircle2 size={11} aria-hidden="true" />}
                        {item.verdict}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', maxInlineSize: '26ch' }}>
                      {item.verdictReason}
                    </div>
                  </td>
                  <td className="mono" style={{ fontSize: '0.76rem' }}>
                    {item.verdict === 'Eliminate' && item.enabled ? (
                      <span style={{ color: 'var(--accent-rose)' }}>Remove resource</span>
                    ) : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                        <span style={{ color: 'var(--text-muted)' }}>
                          {resource.count}×{resource.instanceSpec}
                        </span>
                        <ArrowRight size={12} aria-hidden="true" />
                        <strong style={{ color: 'var(--accent-emerald-bright)' }}>
                          {item.recommendedCount}×{item.recommendedSpec}
                        </strong>
                      </span>
                    )}
                  </td>
                  <td className="tabular">
                    <div>
                      <span style={{ textDecoration: item.monthlySavings > 0 ? 'line-through' : 'none', color: 'var(--text-muted)' }}>
                        ${Math.round(item.currentMonthlyCost).toLocaleString()}
                      </span>{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>
                        ${Math.round(item.optimizedMonthlyCost).toLocaleString()}
                      </strong>
                    </div>
                    {item.monthlySavings > 0 && (
                      <div style={{ fontSize: '0.73rem', color: 'var(--accent-emerald-bright)' }}>
                        -${Math.round(item.monthlySavings).toLocaleString()} (-{item.savingsPct.toFixed(0)}%)
                      </div>
                    )}
                  </td>
                  <td className="tabular">
                    <div>{item.optimizedMonthlyCo2Kg.toFixed(1)} kg</div>
                    {item.co2ReductionKg > 0.2 && (
                      <div style={{ fontSize: '0.73rem', color: 'var(--accent-emerald)' }}>
                        -{item.co2ReductionPct.toFixed(0)}%
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
