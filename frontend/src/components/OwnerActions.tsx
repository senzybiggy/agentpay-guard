import { useEffect, useMemo, useState } from 'react';
import {
  buildCallSpec,
  canPerformAction,
  formatXlm,
  shortAddress,
  stroopsToXlm,
  validateAddressField,
  validateApprove,
  validateCancel,
  validateMarkExecuted,
  validatePolicy,
  xlmToStroops,
  type ActionKind,
  type CallSimulator,
  type PaymentRequest,
  type Policy,
  type Role,
} from '../lib/stellar';
import type { WalletState } from '../lib/stellar/wallet';
import { useSimulation } from '../hooks/useSimulation';
import {
  ProblemList,
  ProposedCall,
  SimulationBadge,
  SimulationResult,
  inputClass,
  simulateButtonClass,
} from './SimulationResult';

interface OwnerActionsProps {
  wallet: WalletState;
  role: Role | null;
  owner: string;
  agent: string;
  policy: Policy;
  allowlist: string[];
  requests: PaymentRequest[];
  simulator: CallSimulator;
}

/**
 * Owner dashboard (F4). Every action builds the real contract call and
 * runs it through RPC simulation only — nothing is signed or submitted.
 * Controls are enabled only for the connected owner wallet on Testnet;
 * the role gate here is UX, and the contract's own authorization checks
 * (exercised by the simulation itself) remain authoritative.
 */
export function OwnerActions(props: OwnerActionsProps) {
  const { wallet, role, policy, allowlist, requests, simulator } = props;
  const actor = wallet.address ?? '';
  const access = (kind: ActionKind) =>
    canPerformAction({
      kind,
      walletConnected: wallet.status === 'connected',
      isTestnet: wallet.isTestnet,
      role,
    });
  const ownerAccess = access('setPolicy');

  // ---- policy form ----
  const [perTx, setPerTx] = useState(stroopsToXlm(policy.perTxLimit));
  const [daily, setDaily] = useState(stroopsToXlm(policy.dailyLimit));
  const [auto, setAuto] = useState(stroopsToXlm(policy.autoApproveLimit));
  const [ttl, setTtl] = useState(String(policy.approvalTtlSecs));
  useEffect(() => {
    setPerTx(stroopsToXlm(policy.perTxLimit));
    setDaily(stroopsToXlm(policy.dailyLimit));
    setAuto(stroopsToXlm(policy.autoApproveLimit));
    setTtl(String(policy.approvalTtlSecs));
  }, [policy]);
  const policySim = useSimulation(simulator);

  const parsedPolicy = useMemo(() => {
    try {
      const ttlNum = Number(ttl);
      if (!Number.isInteger(ttlNum)) return null;
      return {
        perTxLimit: xlmToStroops(perTx),
        dailyLimit: xlmToStroops(daily),
        autoApproveLimit: xlmToStroops(auto),
        approvalTtlSecs: ttlNum,
      } satisfies Policy;
    } catch {
      return null;
    }
  }, [perTx, daily, auto, ttl]);
  const policyProblems = parsedPolicy
    ? validatePolicy(parsedPolicy)
    : ['Enter valid XLM amounts and an integer TTL in seconds.'];

  // ---- change agent ----
  const [newAgent, setNewAgent] = useState('');
  const agentSim = useSimulation(simulator);
  const agentProblems = [
    ...validateAddressField('New agent', newAgent),
    ...(newAgent.trim() === props.owner && isPlausible(newAgent)
      ? ['The agent cannot be the owner — the contract rejects agent == owner.']
      : []),
    ...(newAgent.trim() === props.agent && isPlausible(newAgent)
      ? ['That address is already the registered agent.']
      : []),
  ];

  // ---- allowlist ----
  const [newRecipient, setNewRecipient] = useState('');
  const allowlistSim = useSimulation(simulator);
  const recipientProblems = validateAddressField('Recipient', newRecipient);

  // ---- request review / execution ----
  const reviewSim = useSimulation(simulator);
  const executionSim = useSimulation(simulator);
  const [attestations, setAttestations] = useState<Record<number, boolean>>({});
  const [txHashes, setTxHashes] = useState<Record<number, string>>({});
  const nowSecs = Math.floor(Date.now() / 1000);
  const pending = requests.filter((r) => r.status === 'Pending');
  const approved = requests.filter(
    (r) => r.status === 'Approved' || r.status === 'AutoApproved',
  );

  const disabled = !ownerAccess.allowed;

  return (
    <section className="rounded-2xl border border-guard-border bg-guard-panel p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
          Owner actions
        </h2>
        <SimulationBadge />
      </div>
      {!ownerAccess.allowed && (
        <p className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
          {ownerAccess.reason} Role gating here is a UX aid — the contract&apos;s own
          authorization checks are authoritative and are exercised by every simulation.
        </p>
      )}

      {/* ---- Update policy ---- */}
      <div className="mt-6">
        <h3 className="text-sm font-semibold">Update policy</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-slate-400">
            Per-transaction limit (XLM)
            <input className={inputClass} value={perTx} disabled={disabled}
              onChange={(e) => setPerTx(e.target.value)} inputMode="decimal" />
          </label>
          <label className="text-xs text-slate-400">
            Daily limit (XLM)
            <input className={inputClass} value={daily} disabled={disabled}
              onChange={(e) => setDaily(e.target.value)} inputMode="decimal" />
          </label>
          <label className="text-xs text-slate-400">
            Auto-approve limit (XLM)
            <input className={inputClass} value={auto} disabled={disabled}
              onChange={(e) => setAuto(e.target.value)} inputMode="decimal" />
          </label>
          <label className="text-xs text-slate-400">
            Approval TTL (seconds)
            <input className={inputClass} value={ttl} disabled={disabled}
              onChange={(e) => setTtl(e.target.value)} inputMode="numeric" />
          </label>
        </div>
        <div className="mt-3 space-y-3">
          <ProblemList problems={disabled ? [] : policyProblems} />
          {parsedPolicy && policyProblems.length === 0 && !disabled && (
            <ProposedCall
              spec={buildCallSpec({ kind: 'setPolicy', actor, policy: parsedPolicy })}
            />
          )}
          <button
            className={simulateButtonClass}
            disabled={disabled || policyProblems.length > 0 || policySim.running}
            onClick={() =>
              parsedPolicy &&
              void policySim.run({ kind: 'setPolicy', actor, policy: parsedPolicy })
            }
          >
            Simulate policy update
          </button>
          <SimulationResult report={policySim.report} running={policySim.running} />
        </div>
      </div>

      {/* ---- Change agent ---- */}
      <div className="mt-8">
        <h3 className="text-sm font-semibold">Change agent</h3>
        <p className="mt-1 text-xs text-slate-500">
          Current agent: <span className="font-mono">{shortAddress(props.agent)}</span>
        </p>
        <div className="mt-3 space-y-3">
          <input
            className={inputClass}
            placeholder="New agent address (G…)"
            value={newAgent}
            disabled={disabled}
            onChange={(e) => setNewAgent(e.target.value)}
          />
          <ProblemList problems={disabled ? [] : agentProblems} />
          {agentProblems.length === 0 && !disabled && (
            <ProposedCall spec={buildCallSpec({ kind: 'setAgent', actor, newAgent: newAgent.trim() })} />
          )}
          <button
            className={simulateButtonClass}
            disabled={disabled || agentProblems.length > 0 || agentSim.running}
            onClick={() => void agentSim.run({ kind: 'setAgent', actor, newAgent: newAgent.trim() })}
          >
            Simulate agent change
          </button>
          <SimulationResult report={agentSim.report} running={agentSim.running} />
        </div>
      </div>

      {/* ---- Allowlist ---- */}
      <div className="mt-8">
        <h3 className="text-sm font-semibold">Allowlist recipients</h3>
        <div className="mt-3 space-y-3">
          <input
            className={inputClass}
            placeholder="Recipient address to add (G…)"
            value={newRecipient}
            disabled={disabled}
            onChange={(e) => setNewRecipient(e.target.value)}
          />
          <ProblemList problems={disabled ? [] : recipientProblems} />
          {recipientProblems.length === 0 && !disabled && (
            <ProposedCall
              spec={buildCallSpec({ kind: 'addRecipient', actor, recipient: newRecipient.trim() })}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className={simulateButtonClass}
              disabled={disabled || recipientProblems.length > 0 || allowlistSim.running}
              onClick={() =>
                void allowlistSim.run({ kind: 'addRecipient', actor, recipient: newRecipient.trim() })
              }
            >
              Simulate add recipient
            </button>
          </div>
          {allowlist.length > 0 && (
            <ul className="space-y-2">
              {allowlist.map((addr) => (
                <li key={addr} className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs break-all">{addr}</span>
                  <button
                    className="rounded-full border border-red-400/40 px-3 py-1 text-xs text-red-300 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={disabled || allowlistSim.running}
                    onClick={() =>
                      void allowlistSim.run({ kind: 'removeRecipient', actor, recipient: addr })
                    }
                  >
                    Simulate remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <SimulationResult report={allowlistSim.report} running={allowlistSim.running} />
        </div>
      </div>

      {/* ---- Review pending requests ---- */}
      <div className="mt-8">
        <h3 className="text-sm font-semibold">Review pending requests</h3>
        {pending.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">No pending requests.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {pending.map((r) => {
              const problems = validateApprove(r, nowSecs);
              const expired = nowSecs >= r.expiresAt;
              return (
                <li key={r.id} className="rounded-xl border border-guard-border p-4">
                  <p className="text-sm">
                    <span className="font-mono">#{r.id}</span> · {formatXlm(r.amount)} →{' '}
                    <span className="font-mono" title={r.recipient}>{shortAddress(r.recipient)}</span>{' '}
                    · {r.reason}
                  </p>
                  <ProblemList problems={disabled ? [] : problems} />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      className={simulateButtonClass}
                      disabled={disabled || problems.length > 0 || reviewSim.running}
                      onClick={() => void reviewSim.run({ kind: 'approveRequest', actor, requestId: r.id })}
                    >
                      Simulate approve
                    </button>
                    <button
                      className="rounded-full border border-red-400/40 px-4 py-1.5 text-xs font-semibold text-red-300 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={disabled || r.status !== 'Pending' || reviewSim.running}
                      onClick={() => void reviewSim.run({ kind: 'rejectRequest', actor, requestId: r.id })}
                    >
                      Simulate reject
                    </button>
                    {expired && (
                      <button
                        className="rounded-full border border-guard-border px-4 py-1.5 text-xs font-semibold text-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={!access('expireRequest').allowed || reviewSim.running}
                        onClick={() => void reviewSim.run({ kind: 'expireRequest', actor, requestId: r.id })}
                      >
                        Simulate expire
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-3">
          <SimulationResult report={reviewSim.report} running={reviewSim.running} />
        </div>
      </div>

      {/* ---- Cancel / record execution ---- */}
      <div className="mt-8">
        <h3 className="text-sm font-semibold">Cancel approved &amp; record executions</h3>
        <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 text-xs text-amber-100/90">
          <span className="font-semibold text-amber-200">Owner attestation warning:</span>{' '}
          recording an execution hash is an owner attestation. AgentPay Guard is a registry —
          it cannot verify that the payment actually happened or that this hash corresponds to
          it (a documented Phase 1 limitation). Only record a hash for a payment you made and
          verified yourself.
        </div>
        {approved.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">No approved requests awaiting execution.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {approved.map((r) => {
              const attested = attestations[r.id] ?? false;
              const hash = txHashes[r.id] ?? '';
              const cancelProblems = validateCancel(r, attested);
              const execProblems = validateMarkExecuted(r, hash);
              return (
                <li key={r.id} className="rounded-xl border border-guard-border p-4">
                  <p className="text-sm">
                    <span className="font-mono">#{r.id}</span> · {formatXlm(r.amount)} →{' '}
                    <span className="font-mono" title={r.recipient}>{shortAddress(r.recipient)}</span>{' '}
                    · {r.status}
                  </p>
                  <label className="mt-3 flex items-start gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={attested}
                      disabled={disabled}
                      onChange={(e) =>
                        setAttestations((s) => ({ ...s, [r.id]: e.target.checked }))
                      }
                    />
                    I attest that payment #{r.id} was <strong>not executed</strong> — cancelling
                    releases its reserved amount back into the daily budget.
                  </label>
                  <div className="mt-2 space-y-2">
                    <ProblemList problems={disabled ? [] : cancelProblems} />
                    <button
                      className="rounded-full border border-red-400/40 px-4 py-1.5 text-xs font-semibold text-red-300 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={disabled || cancelProblems.length > 0 || executionSim.running}
                      onClick={() =>
                        void executionSim.run({
                          kind: 'cancelApproved',
                          actor,
                          requestId: r.id,
                          notExecuted: attested,
                        })
                      }
                    >
                      Simulate cancel (with attestation)
                    </button>
                  </div>
                  <div className="mt-4 space-y-2">
                    <input
                      className={inputClass}
                      placeholder="Payment transaction hash (1–128 chars)"
                      value={hash}
                      disabled={disabled}
                      onChange={(e) => setTxHashes((s) => ({ ...s, [r.id]: e.target.value }))}
                    />
                    <ProblemList problems={disabled || hash === '' ? [] : execProblems} />
                    <button
                      className={simulateButtonClass}
                      disabled={disabled || execProblems.length > 0 || executionSim.running}
                      onClick={() =>
                        void executionSim.run({
                          kind: 'markExecuted',
                          actor,
                          requestId: r.id,
                          txHash: hash.trim(),
                        })
                      }
                    >
                      Simulate record execution
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-3">
          <SimulationResult report={executionSim.report} running={executionSim.running} />
        </div>
      </div>
    </section>
  );
}

function isPlausible(value: string): boolean {
  return validateAddressField('Address', value).length === 0;
}
