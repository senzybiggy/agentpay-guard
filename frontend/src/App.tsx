import { useCallback, useEffect, useState } from 'react';
import { AgentActions } from './components/AgentActions';
import { OwnerActions } from './components/OwnerActions';
import { WalletBar } from './components/WalletBar';
import { useWallet } from './hooks/useWallet';
import {
  config,
  detectRole,
  formatXlm,
  getCallSimulator,
  getGuardService,
  isMockMode,
  REJECT_REASON_TEXT,
  ROLE_DESCRIPTIONS,
  shortAddress,
  type PaymentRequest,
  type Policy,
  type Status,
} from './lib/stellar';

interface Snapshot {
  owner: string;
  agent: string;
  policy: Policy;
  spentToday: bigint;
  requests: PaymentRequest[];
  allowlist: string[];
}

const STATUS_STYLES: Record<Status, string> = {
  Pending: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
  AutoApproved: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/30',
  Approved: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/30',
  Rejected: 'bg-red-400/15 text-red-300 border-red-400/30',
  Cancelled: 'bg-slate-400/15 text-slate-300 border-slate-400/30',
  Expired: 'bg-slate-400/15 text-slate-300 border-slate-400/30',
  Executed: 'bg-sky-400/15 text-sky-300 border-sky-400/30',
};

function formatTime(secs: number): string {
  return new Date(secs * 1000).toLocaleString('en-GB', {
    timeZone: 'Africa/Lagos',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function explorerTx(hash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${hash}`;
}

export default function App() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const mock = isMockMode();
  const walletHook = useWallet();
  const role =
    walletHook.state.status === 'connected' && data
      ? detectRole(walletHook.state.address, data.owner, data.agent)
      : null;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const svc = getGuardService();
      const [owner, agent, policy, spentToday, requests, allowlist] = await Promise.all([
        svc.getOwner(),
        svc.getAgent(),
        svc.getPolicy(),
        svc.spentToday(),
        svc.listRequests(),
        svc.getAllowlist(),
      ]);
      setData({ owner, agent, policy, spentToday, requests, allowlist });
      setUpdatedAt(new Date());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load on-chain data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const spentPct =
    data && data.policy.dailyLimit > 0n
      ? Math.min(100, Number((data.spentToday * 10000n) / data.policy.dailyLimit) / 100)
      : 0;

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">AgentPay Guard</h1>
          <p className="mt-1 text-sm text-slate-400">
            Payment authorization &amp; policy enforcement for AI agents — Stellar Testnet
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mock ? (
            <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-amber-950">
              MOCK DATA
            </span>
          ) : (
            <span className="rounded-full bg-emerald-400 px-3 py-1 text-xs font-bold text-emerald-950">
              LIVE TESTNET DATA
            </span>
          )}
          <span className="rounded-full border border-guard-border bg-guard-panel px-3 py-1 text-xs text-slate-300">
            Read-only · writes simulation-only
          </span>
          <button
            onClick={() => void load()}
            disabled={loading}
            className="rounded-full bg-guard-accent px-4 py-1.5 text-xs font-semibold text-slate-950 disabled:opacity-50"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      <div className="mt-6">
        <WalletBar
          wallet={walletHook.state}
          probing={walletHook.probing}
          role={role}
          onConnect={() => void walletHook.connect()}
          onDisconnect={walletHook.disconnect}
        />
      </div>
      {walletHook.state.status === 'connected' && role && (
        <p className="mt-3 rounded-xl border border-guard-border bg-guard-panel px-4 py-3 text-sm text-slate-300">
          {ROLE_DESCRIPTIONS[role]}
        </p>
      )}

      {updatedAt && (
        <p className="mt-3 text-xs text-slate-500">
          Last updated {updatedAt.toLocaleTimeString('en-GB', { timeZone: 'Africa/Lagos' })} WAT
          {mock ? ' — simulated data, no blockchain interaction' : ' — read live from the deployed contract via Soroban RPC simulation'}
        </p>
      )}
      {error && (
        <div className="mt-6 rounded-xl border border-red-400/40 bg-red-400/10 p-4 text-sm text-red-200">
          Could not load contract data: {error}
        </div>
      )}
      {!data && !error && <p className="mt-10 text-sm text-slate-400">Loading on-chain data…</p>}

      {data && (
        <>
          <section className="mt-8 grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-guard-border bg-guard-panel p-6">
              <h2 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
                Policy {mock && <span className="text-amber-400">(MOCK)</span>}
              </h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-400">Per-transaction limit</dt>
                  <dd className="font-semibold">{formatXlm(data.policy.perTxLimit)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Daily limit</dt>
                  <dd className="font-semibold">{formatXlm(data.policy.dailyLimit)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Auto-approve up to</dt>
                  <dd className="font-semibold">{formatXlm(data.policy.autoApproveLimit)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Approval TTL</dt>
                  <dd className="font-semibold">{data.policy.approvalTtlSecs}s</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-2xl border border-guard-border bg-guard-panel p-6">
              <h2 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
                Spending today
              </h2>
              <p className="mt-4 text-2xl font-bold">
                {formatXlm(data.spentToday)}
                <span className="ml-2 text-sm font-normal text-slate-400">
                  of {formatXlm(data.policy.dailyLimit)}
                </span>
              </p>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-700/60">
                <div
                  className="h-full rounded-full bg-guard-accent"
                  style={{ width: `${spentPct}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-slate-400">
                {spentPct.toFixed(1)}% of daily limit reserved ·{' '}
                {formatXlm(data.policy.dailyLimit - data.spentToday)} remaining
              </p>
              <p className="mt-4 text-xs text-slate-500">
                Reserved at approval time against today&apos;s budget, per the contract&apos;s
                daily accounting.
              </p>
            </div>

            <div className="rounded-2xl border border-guard-border bg-guard-panel p-6">
              <h2 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
                Contract
              </h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div>
                  <dt className="text-slate-400">Contract ID</dt>
                  <dd>
                    <a
                      className="font-mono text-guard-accent hover:underline"
                      href={`https://stellar.expert/explorer/testnet/contract/${config.contractId}`}
                      target="_blank"
                      rel="noreferrer"
                      title={config.contractId}
                    >
                      {shortAddress(config.contractId)}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Owner</dt>
                  <dd className="font-mono" title={data.owner}>{shortAddress(data.owner)}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Agent</dt>
                  <dd className="font-mono" title={data.agent}>{shortAddress(data.agent)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Total requests</dt>
                  <dd className="font-semibold">{data.requests.length}</dd>
                </div>
              </dl>
            </div>
          </section>

          <section className="mt-6 rounded-2xl border border-guard-border bg-guard-panel p-6">
            <h2 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
              Payment requests {mock && <span className="text-amber-400">(MOCK)</span>}
            </h2>
            {data.requests.length === 0 ? (
              <p className="mt-4 text-sm text-slate-400">No payment requests recorded yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-guard-border text-xs text-slate-400">
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Recipient</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Reason</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Submitted</th>
                      <th className="py-2">Payment tx</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.requests.map((r) => (
                      <tr key={r.id} className="border-b border-guard-border/50 align-top">
                        <td className="py-2.5 pr-3 font-mono">{r.id}</td>
                        <td className="py-2.5 pr-3 font-mono" title={r.recipient}>
                          {shortAddress(r.recipient)}
                        </td>
                        <td className="py-2.5 pr-3 font-semibold">{formatXlm(r.amount)}</td>
                        <td className="py-2.5 pr-3">{r.reason}</td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[r.status]}`}
                          >
                            {r.status}
                          </span>
                          {r.status === 'Rejected' && (
                            <span className="mt-1 block text-xs text-red-300">
                              {REJECT_REASON_TEXT[r.rejectReason]}
                            </span>
                          )}
                          {r.status === 'Cancelled' && r.attestedNotExecuted && (
                            <span className="mt-1 block text-xs text-slate-400">
                              Owner attested: not executed
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">{formatTime(r.createdAt)}</td>
                        <td className="py-2.5">
                          {r.txHash ? (
                            <a
                              className="font-mono text-guard-accent hover:underline"
                              href={explorerTx(r.txHash)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {shortAddress(r.txHash)}
                            </a>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="mt-6 rounded-2xl border border-guard-border bg-guard-panel p-6">
            <h2 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
              Recipient allowlist {mock && <span className="text-amber-400">(MOCK)</span>}
            </h2>
            {data.allowlist.length === 0 ? (
              <p className="mt-4 text-sm text-slate-400">
                Allowlist is empty — the contract rejects every request until the owner adds a
                recipient.
              </p>
            ) : (
              <ul className="mt-4 space-y-2">
                {data.allowlist.map((addr) => (
                  <li key={addr} className="font-mono text-sm break-all">
                    {addr}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-xs text-slate-500">
              Reconstructed from the contract&apos;s RecipientAdded / RecipientRemoved events
              (the contract intentionally has no allowlist enumeration function).
            </p>
          </section>

          {walletHook.state.status === 'connected' ? (
            <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
              <OwnerActions
                wallet={walletHook.state}
                role={role}
                owner={data.owner}
                agent={data.agent}
                policy={data.policy}
                allowlist={data.allowlist}
                requests={data.requests}
                simulator={getCallSimulator()}
              />
              <AgentActions
                wallet={walletHook.state}
                role={role}
                policy={data.policy}
                spentToday={data.spentToday}
                allowlist={data.allowlist}
                simulator={getCallSimulator()}
              />
            </div>
          ) : (
            <p className="mt-6 rounded-xl border border-guard-border bg-guard-panel px-4 py-3 text-sm text-slate-400">
              Connect a Freighter wallet on Testnet to unlock owner and agent actions. Actions
              in this build are simulation only — proposed calls are previewed against the
              deployed contract and nothing is signed or submitted.
            </p>
          )}

          <footer className="mt-8 text-xs text-slate-500">
            AgentPay Guard is a payment authorization and policy enforcement registry — it does
            not custody funds. Approved payments are signed separately by the owner and recorded
            on-chain. F4 actions are simulation-only: every proposed call is previewed via
            Soroban RPC simulation, role gating in the UI is a UX aid, and the contract&apos;s
            own authorization checks remain authoritative.
          </footer>
        </>
      )}
    </div>
  );
}
