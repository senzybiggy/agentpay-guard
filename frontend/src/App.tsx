import { useEffect, useState } from 'react';
import {
  config,
  formatXlm,
  getGuardService,
  isMockMode,
  type Policy,
} from './lib/stellar';

/**
 * F1 shell: proves the service layer, configuration and styling pipeline
 * end to end. The full dashboard (owner/agent views, requests, allowlist,
 * history) arrives in F2–F5 and consumes the same GuardService interface.
 */
export default function App() {
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mock = isMockMode();

  useEffect(() => {
    getGuardService()
      .getPolicy()
      .then(setPolicy)
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : 'Failed to load policy'),
      );
  }, []);

  return (
    <div className="mx-auto min-h-screen max-w-5xl px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">AgentPay Guard</h1>
          <p className="mt-1 text-sm text-slate-400">
            Payment authorization &amp; policy enforcement for AI agents — Stellar Testnet
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-guard-border bg-guard-panel px-3 py-1 text-xs font-medium text-guard-accent">
            Testnet
          </span>
          {mock && (
            <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-amber-950">
              MOCK DATA
            </span>
          )}
          {!config.enableWrites && (
            <span className="rounded-full border border-guard-border bg-guard-panel px-3 py-1 text-xs text-slate-300">
              Writes: simulation-only
            </span>
          )}
        </div>
      </header>

      <section className="mt-8 rounded-2xl border border-guard-border bg-guard-panel p-6">
        <h2 className="text-sm font-semibold tracking-wide text-slate-300 uppercase">
          Contract configuration
        </h2>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-400">Contract ID</dt>
            <dd className="font-mono break-all">{config.contractId}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Soroban RPC</dt>
            <dd className="font-mono break-all">{config.sorobanRpcUrl}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Network passphrase</dt>
            <dd className="font-mono">{config.networkPassphrase}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Service mode</dt>
            <dd>{mock ? 'MOCK (in-memory, no blockchain interaction)' : 'Live Testnet reads'}</dd>
          </div>
        </dl>
      </section>

      <section className="mt-6 rounded-2xl border border-guard-border bg-guard-panel p-6">
        <h2 className="text-sm font-semibold tracking-wide text-slate-300 uppercase">
          Policy {mock && <span className="text-amber-400">(MOCK)</span>}
        </h2>
        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
        {!policy && !error && <p className="mt-4 text-sm text-slate-400">Loading policy…</p>}
        {policy && (
          <dl className="mt-4 grid gap-4 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-slate-400">Per-transaction limit</dt>
              <dd className="mt-1 text-lg font-semibold">{formatXlm(policy.perTxLimit)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Daily limit</dt>
              <dd className="mt-1 text-lg font-semibold">{formatXlm(policy.dailyLimit)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Auto-approve up to</dt>
              <dd className="mt-1 text-lg font-semibold">{formatXlm(policy.autoApproveLimit)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Approval TTL</dt>
              <dd className="mt-1 text-lg font-semibold">{policy.approvalTtlSecs}s</dd>
            </div>
          </dl>
        )}
        <p className="mt-6 text-xs text-slate-500">
          Deployed contract verified on Stellar Testnet. Dashboard, wallet connection and
          request management arrive in stages F2–F5.
        </p>
      </section>
    </div>
  );
}
