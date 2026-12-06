import { CheckCircle2, Globe2, Rocket, Server } from 'lucide-react';

export function DeployGuide() {
  return (
    <section className="panel" aria-label="Deploy CarbonParse to Spaceship">
      <div className="panel-header">
        <h3 className="panel-title">
          <Rocket size={16} color="var(--accent-emerald)" aria-hidden="true" />
          Deploying to <span className="mono">carbonparse.com</span> on Spaceship
        </h3>
        <span className="badge badge-emerald">Static Build Ready</span>
      </div>

      <div className="panel-body">
        <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', maxInlineSize: '72ch' }}>
          This prototype is packaged as a zero-backend static Vite/React bundle in <code>dist/</code> with{' '}
          <code>CNAME</code> (<code>carbonparse.com</code>) and Apache SPA routing (<code>.htaccess</code>) included for
          immediate upload to Spaceship Web Hosting.
        </p>

        <div className="cards-grid">
          <article className="rec-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Server size={16} color="var(--accent-emerald)" aria-hidden="true" />
              <h4 style={{ fontSize: '0.92rem', fontWeight: 600 }}>1. Build Static Bundle</h4>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Run <code>npm run build</code> in the project root. Everything needed to serve the live app is output to{' '}
              <code>dist/</code> (including <code>index.html</code>, hashed assets, <code>.htaccess</code>, and{' '}
              <code>CNAME</code>).
            </p>
          </article>

          <article className="rec-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Globe2 size={16} color="var(--accent-sky)" aria-hidden="true" />
              <h4 style={{ fontSize: '0.92rem', fontWeight: 600 }}>2. Upload to Spaceship Hosting</h4>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              In Spaceship Launchpad → <strong>Hosting Manager / cPanel File Manager</strong>, open{' '}
              <code>public_html/</code> (or your <code>carbonparse.com</code> document root) and upload the contents of{' '}
              <code>dist/</code> (ensure dotfiles like <code>.htaccess</code> are visible &amp; uploaded).
            </p>
          </article>

          <article className="rec-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CheckCircle2 size={16} color="var(--accent-emerald-bright)" aria-hidden="true" />
              <h4 style={{ fontSize: '0.92rem', fontWeight: 600 }}>3. Verify Domain &amp; SSL</h4>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Confirm <code>carbonparse.com</code> points to your Spaceship hosting nameservers / A record in Domain
              Manager, then enable AutoSSL so <code>https://carbonparse.com</code> serves with TLS.
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}
