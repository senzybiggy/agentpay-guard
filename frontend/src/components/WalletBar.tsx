import { ROLE_LABELS, shortAddress, type Role } from '../lib/stellar';
import type { WalletState } from '../lib/stellar/wallet';

interface WalletBarProps {
  wallet: WalletState;
  probing: boolean;
  /** Role once on-chain owner/agent are loaded; null while unknown. */
  role: Role | null;
  onConnect: () => void;
  onDisconnect: () => void;
}

const ROLE_STYLES: Record<Role, string> = {
  owner: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/40',
  agent: 'bg-sky-400/15 text-sky-300 border-sky-400/40',
  observer: 'bg-slate-400/15 text-slate-300 border-slate-400/40',
};

/**
 * Wallet connection panel covering every Freighter state:
 * probing, unavailable (not installed), disconnected, connecting,
 * connected (with Testnet check + role), and error.
 */
export function WalletBar({ wallet, probing, role, onConnect, onDisconnect }: WalletBarProps) {
  if (probing) {
    return (
      <div className="rounded-2xl border border-guard-border bg-guard-panel px-5 py-4 text-sm text-slate-400">
        Checking for Freighter…
      </div>
    );
  }

  if (wallet.status === 'unavailable') {
    return (
      <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 px-5 py-4 text-sm">
        <span className="font-semibold text-amber-200">Freighter not detected.</span>{' '}
        <span className="text-amber-100/80">
          Install the Freighter browser extension to connect a wallet — the dashboard stays
          fully readable without it.
        </span>{' '}
        <a
          className="font-semibold text-amber-200 underline"
          href="https://www.freighter.app/"
          target="_blank"
          rel="noreferrer"
        >
          Get Freighter
        </a>
      </div>
    );
  }

  if (wallet.status === 'connected' && wallet.address) {
    return (
      <div className="rounded-2xl border border-guard-border bg-guard-panel px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">Wallet connected</span>
          <span className="rounded-full bg-slate-700/60 px-2.5 py-0.5 font-mono text-xs">
            {shortAddress(wallet.address)}
          </span>
          {wallet.isTestnet ? (
            <span className="rounded-full border border-emerald-400/40 bg-emerald-400/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
              Testnet
            </span>
          ) : (
            <span className="rounded-full border border-red-400/40 bg-red-400/15 px-2.5 py-0.5 text-xs font-medium text-red-300">
              Wrong network{wallet.network ? `: ${wallet.network}` : ''} — switch Freighter to
              Testnet
            </span>
          )}
          {role ? (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ROLE_STYLES[role]}`}
            >
              {ROLE_LABELS[role]}
            </span>
          ) : (
            <span className="rounded-full border border-guard-border px-2.5 py-0.5 text-xs text-slate-400">
              Checking role…
            </span>
          )}
          <button
            onClick={onDisconnect}
            className="ml-auto rounded-full border border-guard-border px-3 py-1 text-xs text-slate-300 hover:bg-slate-700/40"
          >
            Disconnect
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Disconnect is local to this page — Freighter may still list this app as connected,
          so reconnecting is instant.
        </p>
      </div>
    );
  }

  // disconnected / connecting / error
  return (
    <div className="rounded-2xl border border-guard-border bg-guard-panel px-5 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-slate-300">No wallet connected</span>
        <button
          onClick={onConnect}
          disabled={wallet.status === 'connecting'}
          className="rounded-full bg-guard-accent px-4 py-1.5 text-xs font-semibold text-slate-950 disabled:opacity-50"
        >
          {wallet.status === 'connecting' ? 'Connecting…' : 'Connect Freighter'}
        </button>
        {wallet.status === 'error' && wallet.error && (
          <span className="text-xs text-red-300">{wallet.error}</span>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Connecting identifies whether you are the contract owner, the agent, or an
        unrecognised wallet. It never submits a transaction.
      </p>
    </div>
  );
}
