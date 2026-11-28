import { useMemo, useState } from 'react';
import {
  MAX_REASON_LENGTH,
  buildCallSpec,
  canPerformAction,
  predictSubmitOutcome,
  validateSubmitFields,
  xlmToStroops,
  type CallSimulator,
  type Policy,
} from '../lib/stellar';
import type { WalletState } from '../lib/stellar/wallet';
import type { Role } from '../lib/stellar';
import { useSimulation } from '../hooks/useSimulation';
import {
  ProblemList,
  ProposedCall,
  SimulationBadge,
  SimulationResult,
  inputClass,
  simulateButtonClass,
} from './SimulationResult';

interface AgentActionsProps {
  wallet: WalletState;
  role: Role | null;
  policy: Policy;
  spentToday: bigint;
  allowlist: string[];
  simulator: CallSimulator;
}

const PREDICTION_STYLES: Record<string, string> = {
  AutoApproved: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200',
  Pending: 'border-amber-400/40 bg-amber-400/10 text-amber-200',
  Rejected: 'border-red-400/40 bg-red-400/10 text-red-200',
};

/**
 * Agent dashboard (F4): submit payment requests with full client-side
 * policy feedback before simulating. The prediction mirrors the
 * contract's decision rules; the RPC simulation then runs the real
 * contract logic. Simulation only — nothing is signed or submitted.
 */
export function AgentActions(props: AgentActionsProps) {
  const { wallet, role, policy, spentToday, allowlist, simulator } = props;
  const actor = wallet.address ?? '';
  const access = canPerformAction({
    kind: 'submitRequest',
    walletConnected: wallet.status === 'connected',
    isTestnet: wallet.isTestnet,
    role,
  });
  const disabled = !access.allowed;

  const [recipient, setRecipient] = useState('');
  const [amountXlm, setAmountXlm] = useState('');
  const [reason, setReason] = useState('');
  const sim = useSimulation(simulator);

  const amount = useMemo(() => {
    if (amountXlm.trim() === '') return null;
    try {
      return xlmToStroops(amountXlm);
    } catch {
      return null;
    }
  }, [amountXlm]);

  const problems = validateSubmitFields({
    recipient,
    amount,
    reason,
  });
  // validateSubmitFields reports "Amount is required" for unparseable
  // input too; when the user typed something invalid, say so precisely.
  const displayProblems =
    amountXlm.trim() !== '' && amount === null
      ? problems.map((p) => (p === 'Amount is required.' ? 'Amount is not a valid XLM amount.' : p))
      : problems;

  const prediction =
    problems.length === 0 && amount !== null
      ? predictSubmitOutcome(
          { recipient: recipient.trim(), amount },
          { policy, spentToday, allowlist },
        )
      : null;

  return (
    <section className="rounded-2xl border border-guard-border bg-guard-panel p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
          Agent actions — submit payment request
        </h2>
        <SimulationBadge />
      </div>
      {!access.allowed && (
        <p className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
          {access.reason} Role gating here is a UX aid — the contract&apos;s own authorization
          checks are authoritative and are exercised by every simulation.
        </p>
      )}

      <div className="mt-5 space-y-3">
        <label className="block text-xs text-slate-400">
          Recipient (must be on the allowlist)
          <input
            className={inputClass}
            placeholder="Recipient address (G…)"
            value={recipient}
            disabled={disabled}
            onChange={(e) => setRecipient(e.target.value)}
          />
        </label>
        <label className="block text-xs text-slate-400">
          Amount (XLM)
          <input
            className={inputClass}
            placeholder="e.g. 4.5"
            value={amountXlm}
            disabled={disabled}
            onChange={(e) => setAmountXlm(e.target.value)}
            inputMode="decimal"
          />
        </label>
        <label className="block text-xs text-slate-400">
          Reason ({reason.length}/{MAX_REASON_LENGTH})
          <input
            className={inputClass}
            placeholder="What is this payment for?"
            value={reason}
            disabled={disabled}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>

        <ProblemList problems={disabled ? [] : displayProblems} />

        {prediction && !disabled && (
          <div
            className={`rounded-xl border p-4 text-sm ${PREDICTION_STYLES[prediction.outcome]}`}
          >
            <p className="font-semibold">
              Policy feedback: would be {prediction.outcome}
              {prediction.outcome === 'Rejected' ? ` (${prediction.rejectReason})` : ''}
            </p>
            <p className="mt-1">{prediction.explanation}</p>
            <p className="mt-2 text-xs opacity-80">
              This prediction mirrors the contract&apos;s rules client-side. The simulation
              below runs the real contract logic and is the authoritative preview.
            </p>
          </div>
        )}

        {problems.length === 0 && amount !== null && !disabled && (
          <ProposedCall
            spec={buildCallSpec({
              kind: 'submitRequest',
              actor,
              recipient: recipient.trim(),
              amount,
              reason,
            })}
          />
        )}

        <button
          className={simulateButtonClass}
          disabled={disabled || problems.length > 0 || sim.running}
          onClick={() =>
            amount !== null &&
            void sim.run({
              kind: 'submitRequest',
              actor,
              recipient: recipient.trim(),
              amount,
              reason,
            })
          }
        >
          Simulate submit request
        </button>
        <SimulationResult report={sim.report} running={sim.running} />
      </div>
    </section>
  );
}
