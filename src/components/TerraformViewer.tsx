import { Check, Copy, Download, Terminal } from 'lucide-react';
import { useState } from 'react';
import type { AnalysisResult } from '../engine/types';

interface TerraformViewerProps {
  result: AnalysisResult;
}

function highlightHclLine(line: string): React.ReactNode {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('#')) {
    return <span className="hcl-comment">{line}</span>;
  }

  // Highlight resource/provider keywords & quoted strings cleanly
  const parts = line.split(/("[^"]*")/g);
  return parts.map((part, idx) => {
    if (part.startsWith('"') && part.endsWith('"')) {
      return (
        <span key={idx} className="hcl-string">
          {part}
        </span>
      );
    }
    const kwFormatted = part.replace(/\b(resource|provider|tags|labels|lifecycle|scheduling|instance_market_options)\b/g, '§§$1§§');
    if (kwFormatted.includes('§§')) {
      return kwFormatted.split('§§').map((seg, sIdx) =>
        sIdx % 2 === 1 ? (
          <span key={`${idx}-${sIdx}`} className="hcl-keyword">
            {seg}
          </span>
        ) : (
          seg
        )
      );
    }
    return part;
  });
}

function computeSimpleDiff(original: string, optimized: string): Array<{ type: 'add' | 'del' | 'ctx'; text: string }> {
  const origLines = original.split('\n');
  const optLines = optimized.split('\n');
  const origSet = new Set(origLines);
  const optSet = new Set(optLines);

  const output: Array<{ type: 'add' | 'del' | 'ctx'; text: string }> = [];
  for (const line of origLines) {
    if (line.trim() && !optSet.has(line)) {
      output.push({ type: 'del', text: `- ${line}` });
    }
  }
  for (const line of optLines) {
    if (line.trim() && !origSet.has(line)) {
      output.push({ type: 'add', text: `+ ${line}` });
    } else {
      output.push({ type: 'ctx', text: `  ${line}` });
    }
  }
  return output;
}

export function TerraformViewer({ result }: TerraformViewerProps) {
  const [viewMode, setViewMode] = useState<'hcl' | 'diff' | 'plan'>('hcl');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(result.terraformOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([result.terraformOutput], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'carbonparse-optimized.tf';
    a.click();
    URL.revokeObjectURL(url);
  };

  const diffLines = viewMode === 'diff' ? computeSimpleDiff(result.terraformOriginal, result.terraformOutput) : [];

  return (
    <section className="panel" aria-label="Generated Terraform optimization output">
      <div className="panel-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <h3 className="panel-title">
            <Terminal size={16} color="var(--accent-emerald)" aria-hidden="true" />
            Ready-to-Apply Terraform Output
          </h3>
          <div className="mode-group" style={{ gridTemplateColumns: 'repeat(3, auto)' }}>
            <button
              type="button"
              className={`mode-btn ${viewMode === 'hcl' ? 'is-active' : ''}`}
              onClick={() => setViewMode('hcl')}
            >
              Optimized .tf
            </button>
            <button
              type="button"
              className={`mode-btn ${viewMode === 'diff' ? 'is-active' : ''}`}
              onClick={() => setViewMode('diff')}
            >
              Before / After Diff
            </button>
            <button
              type="button"
              className={`mode-btn ${viewMode === 'plan' ? 'is-active' : ''}`}
              onClick={() => setViewMode('plan')}
            >
              Plan Summary
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-sm" onClick={handleCopy}>
            {copied ? <Check size={13} color="var(--accent-emerald)" aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
            {copied ? 'Copied' : 'Copy HCL'}
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={handleDownload}>
            <Download size={13} aria-hidden="true" />
            Download .tf
          </button>
        </div>
      </div>

      <div className="panel-body">
        {viewMode === 'hcl' && (
          <pre className="hcl-pre">
            <code>
              {result.terraformOutput.split('\n').map((line, i) => (
                <div key={i}>{highlightHclLine(line)}</div>
              ))}
            </code>
          </pre>
        )}

        {viewMode === 'diff' && (
          <pre className="hcl-pre">
            <code>
              {diffLines.map((d, i) => (
                <span
                  key={i}
                  className={d.type === 'add' ? 'diff-line-add' : d.type === 'del' ? 'diff-line-del' : ''}
                  style={{ display: 'block' }}
                >
                  {d.text}
                </span>
              ))}
            </code>
          </pre>
        )}

        {viewMode === 'plan' && (
          <pre className="hcl-pre">
            <code>{`# CarbonParse Terraform Execution Preview
$ terraform plan -out=carbonparse.tfplan

Target Provider Region : ${result.targetRegion.id} (${result.targetRegion.renewablePct}% clean grid)
Monthly Cost Delta     : $${Math.round(result.totals.currentMonthlyCost)} -> $${Math.round(result.totals.optimizedMonthlyCost)} (-$${Math.round(Math.max(0, result.totals.monthlySavings))}/mo)
Monthly Carbon Delta   : ${result.totals.currentMonthlyCo2Kg.toFixed(1)} kg -> ${result.totals.withRegionShiftCo2Kg.toFixed(1)} kg CO2e (-${result.totals.co2SavedPct.toFixed(0)}%)

Resource Actions:
${result.resources
  .map((r) => {
    if (!r.enabled) return `  ~ ${r.resource.id} (skipped by user)`;
    if (r.verdict === 'Eliminate') return `  - destroy ${r.resource.id}   # saves $${Math.round(r.monthlySavings)}/mo`;
    if (r.verdict === 'Optimal') return `  = no-op   ${r.resource.id}`;
    return `  ~ update  ${r.resource.id}   # ${r.actionSummary} (-$${Math.round(r.monthlySavings)}/mo)`;
  })
  .join('\n')}

Plan: 0 to add, ${result.totals.rightsizedCount} to change, ${result.totals.eliminatedCount} to destroy.`}</code>
          </pre>
        )}
      </div>
    </section>
  );
}
