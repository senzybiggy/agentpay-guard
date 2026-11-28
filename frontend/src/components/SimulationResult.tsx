import type { CallSpec, SimulationReport } from '../lib/stellar';

/**
 * Shared display for a proposed contract call and its simulation
 * outcome. Everything rendered here is simulation-only by construction
 * (see lib/stellar/simulator.ts) and is labelled as such.
 */

export const inputClass =
  'w-full rounded-lg border border-guard-border bg-slate-900/60 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:ring-1 focus:ring-guard-accent focus:outline-none disabled:opacity-50';

export const simulateButtonClass =
  'rounded-full bg-guard-accent px-4 py-1.5 text-xs font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50';

export function SimulationBadge() {
  return (
    <span className="rounded-full border border-sky-400/40 bg-sky-400/15 px-2.5 py-0.5 text-xs font-bold text-sky-300">
      SIMULATION ONLY
    </span>
  );
}

/** The proposed contract call: function name + decoded arguments. */
export function ProposedCall({ spec }: { spec: CallSpec }) {
  return (
    <div className="rounded-xl border border-guard-border bg-slate-900/50 p-4">
      <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
        Proposed contract call
      </p>
      <p className="mt-2 font-mono text-sm text-guard-accent">{spec.fn}(…)</p>
      <dl className="mt-2 space-y-1 text-xs">
        {spec.summary.map((row) => (
          <div key={row.label} className="flex gap-2">
            <dt className="shrink-0 font-mono text-slate-500">{row.label}</dt>
            <dd className="font-mono break-all text-slate-300">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Outcome of the most recent simulation run for an action. */
export function SimulationResult({ report, running }: { report: SimulationReport | null; running: boolean }) {
  if (running) {
    return <p className="text-sm text-slate-400">Simulating against the Testnet contract…</p>;
  }
  if (!report) return null;
  const { outcome } = report;
  return (
    <div
      className={`rounded-xl border p-4 text-sm ${
        outcome.kind === 'success'
          ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200'
          : 'border-red-400/40 bg-red-400/10 text-red-200'
      }`}
    >
      <p className="flex flex-wrap items-center gap-2 font-semibold">
        {outcome.kind === 'success' ? 'Simulation succeeded' : 'Simulation rejected / failed'}
        <SimulationBadge />
      </p>
      <p className="mt-1">{outcome.message}</p>
      <p className="mt-2 text-xs opacity-80">
        Simulation only — no transaction was signed or submitted, and no on-chain state changed.
      </p>
    </div>
  );
}

/** Problem list rendered under a form (client-side validation mirror). */
export function ProblemList({ problems }: { problems: string[] }) {
  if (problems.length === 0) return null;
  return (
    <ul className="space-y-1 text-xs text-red-300">
      {problems.map((p) => (
        <li key={p}>• {p}</li>
      ))}
    </ul>
  );
}
