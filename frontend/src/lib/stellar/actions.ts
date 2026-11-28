import { Address, StrKey, nativeToScVal, type xdr } from '@stellar/stellar-sdk';
import { formatXlm } from './convert';
import type { PaymentRequest, Policy, RejectReason, Role, Status } from './types';

/**
 * F4 action layer: everything the owner/agent dashboards need to build,
 * validate and explain a proposed Guard contract call BEFORE it is
 * simulated (see simulator.ts).
 *
 * This module is pure — it never touches the network, a wallet, or any
 * signing entry point. The contract (contracts/guard/src/lib.rs) remains
 * the authority; the checks here mirror it so the UI can fail fast and
 * explain outcomes in plain language.
 *
 * Contract facts mirrored from lib.rs:
 *  - submit_request: amount must be > 0 (Error #4 InvalidAmount);
 *    reason length must be <= 128 chars (Error #5 ReasonTooLong);
 *    decision order: allowlist -> per-tx limit -> daily limit -> auto-approve.
 *  - cancel_approved: not_executed must be true (Error #8 AttestationRequired);
 *    request must be Approved or AutoApproved (Error #7 InvalidStatus).
 *  - mark_executed: tx_hash length must be 1..=128 (Error #9 InvalidTxHash);
 *    request must be Approved or AutoApproved.
 *  - approve/reject: request must be Pending; approve also enforces expiry
 *    (Error #10 RequestExpired) and revalidates against current policy.
 *  - expire_request: actor must be the owner OR the agent.
 */

export const MAX_REASON_LENGTH = 128;
export const MAX_TX_HASH_LENGTH = 128;

export type ActionKind =
  | 'setPolicy'
  | 'setAgent'
  | 'addRecipient'
  | 'removeRecipient'
  | 'submitRequest'
  | 'approveRequest'
  | 'rejectRequest'
  | 'cancelApproved'
  | 'expireRequest'
  | 'markExecuted';

/** Discriminated union of everything needed to build one contract call. */
export type ActionParams =
  | { kind: 'setPolicy'; actor: string; policy: Policy }
  | { kind: 'setAgent'; actor: string; newAgent: string }
  | { kind: 'addRecipient'; actor: string; recipient: string }
  | { kind: 'removeRecipient'; actor: string; recipient: string }
  | { kind: 'submitRequest'; actor: string; recipient: string; amount: bigint; reason: string }
  | { kind: 'approveRequest'; actor: string; requestId: number }
  | { kind: 'rejectRequest'; actor: string; requestId: number }
  | { kind: 'cancelApproved'; actor: string; requestId: number; notExecuted: boolean }
  | { kind: 'expireRequest'; actor: string; requestId: number }
  | { kind: 'markExecuted'; actor: string; requestId: number; txHash: string };

/** A fully-built proposed contract call, ready for RPC simulation. */
export interface CallSpec {
  kind: ActionKind;
  /** Contract function name, exactly as in lib.rs. */
  fn: string;
  /** Encoded arguments, in the contract's declared order. */
  args: xdr.ScVal[];
  /** Human-readable argument summary for display in the UI. */
  summary: { label: string; value: string }[];
}

/** Which on-chain role each action belongs to ('ownerOrAgent' = expire). */
export const ACTION_ROLES: Record<ActionKind, Role | 'ownerOrAgent'> = {
  setPolicy: 'owner',
  setAgent: 'owner',
  addRecipient: 'owner',
  removeRecipient: 'owner',
  submitRequest: 'agent',
  approveRequest: 'owner',
  rejectRequest: 'owner',
  cancelApproved: 'owner',
  expireRequest: 'ownerOrAgent',
  markExecuted: 'owner',
};

export interface ActionAccess {
  allowed: boolean;
  /** Why the action is unavailable, when it is. */
  reason: string | null;
}

/**
 * Role + wallet gating for an action. This is a UX gate only — the
 * contract re-checks authorization on-chain (require_owner /
 * require_agent) and its decision is authoritative.
 */
export function canPerformAction(input: {
  kind: ActionKind;
  walletConnected: boolean;
  isTestnet: boolean;
  role: Role | null;
}): ActionAccess {
  if (!input.walletConnected) {
    return { allowed: false, reason: 'Connect a Freighter wallet to use actions.' };
  }
  if (!input.isTestnet) {
    return { allowed: false, reason: 'Switch Freighter to Testnet to use actions.' };
  }
  if (!input.role) {
    return { allowed: false, reason: 'Wallet role is still being checked.' };
  }
  const required = ACTION_ROLES[input.kind];
  if (required === 'ownerOrAgent') {
    return input.role === 'owner' || input.role === 'agent'
      ? { allowed: true, reason: null }
      : {
          allowed: false,
          reason: 'Only the contract owner or the registered agent can do this.',
        };
  }
  if (input.role !== required) {
    return {
      allowed: false,
      reason:
        required === 'owner'
          ? 'Only the contract owner wallet can do this.'
          : 'Only the registered agent wallet can do this.',
    };
  }
  return { allowed: true, reason: null };
}

// ---- Call building ----

function addr(value: string): xdr.ScVal {
  return new Address(value).toScVal();
}

export function buildCallSpec(params: ActionParams): CallSpec {
  switch (params.kind) {
    case 'setPolicy':
      return {
        kind: params.kind,
        fn: 'set_policy',
        args: [
          addr(params.actor),
          nativeToScVal(params.policy.perTxLimit, { type: 'i128' }),
          nativeToScVal(params.policy.dailyLimit, { type: 'i128' }),
          nativeToScVal(params.policy.autoApproveLimit, { type: 'i128' }),
          nativeToScVal(params.policy.approvalTtlSecs, { type: 'u64' }),
        ],
        summary: [
          { label: 'owner', value: params.actor },
          { label: 'per_tx_limit', value: `${params.policy.perTxLimit} stroops (${formatXlm(params.policy.perTxLimit)})` },
          { label: 'daily_limit', value: `${params.policy.dailyLimit} stroops (${formatXlm(params.policy.dailyLimit)})` },
          { label: 'auto_approve_limit', value: `${params.policy.autoApproveLimit} stroops (${formatXlm(params.policy.autoApproveLimit)})` },
          { label: 'approval_ttl_secs', value: String(params.policy.approvalTtlSecs) },
        ],
      };
    case 'setAgent':
      return {
        kind: params.kind,
        fn: 'set_agent',
        args: [addr(params.actor), addr(params.newAgent)],
        summary: [
          { label: 'owner', value: params.actor },
          { label: 'new_agent', value: params.newAgent },
        ],
      };
    case 'addRecipient':
      return {
        kind: params.kind,
        fn: 'add_recipient',
        args: [addr(params.actor), addr(params.recipient)],
        summary: [
          { label: 'owner', value: params.actor },
          { label: 'recipient', value: params.recipient },
        ],
      };
    case 'removeRecipient':
      return {
        kind: params.kind,
        fn: 'remove_recipient',
        args: [addr(params.actor), addr(params.recipient)],
        summary: [
          { label: 'owner', value: params.actor },
          { label: 'recipient', value: params.recipient },
        ],
      };
    case 'submitRequest':
      return {
        kind: params.kind,
        fn: 'submit_request',
        args: [
          addr(params.actor),
          addr(params.recipient),
          nativeToScVal(params.amount, { type: 'i128' }),
          nativeToScVal(params.reason, { type: 'string' }),
        ],
        summary: [
          { label: 'agent', value: params.actor },
          { label: 'recipient', value: params.recipient },
          { label: 'amount', value: `${params.amount} stroops (${formatXlm(params.amount)})` },
          { label: 'reason', value: params.reason },
        ],
      };
    case 'approveRequest':
      return {
        kind: params.kind,
        fn: 'approve_request',
        args: [addr(params.actor), nativeToScVal(params.requestId, { type: 'u64' })],
        summary: [
          { label: 'owner', value: params.actor },
          { label: 'request_id', value: String(params.requestId) },
        ],
      };
    case 'rejectRequest':
      return {
        kind: params.kind,
        fn: 'reject_request',
        args: [addr(params.actor), nativeToScVal(params.requestId, { type: 'u64' })],
        summary: [
          { label: 'owner', value: params.actor },
          { label: 'request_id', value: String(params.requestId) },
        ],
      };
    case 'cancelApproved':
      return {
        kind: params.kind,
        fn: 'cancel_approved',
        args: [
          addr(params.actor),
          nativeToScVal(params.requestId, { type: 'u64' }),
          nativeToScVal(params.notExecuted, { type: 'bool' }),
        ],
        summary: [
          { label: 'owner', value: params.actor },
          { label: 'request_id', value: String(params.requestId) },
          { label: 'not_executed (attestation)', value: String(params.notExecuted) },
        ],
      };
    case 'expireRequest':
      return {
        kind: params.kind,
        fn: 'expire_request',
        args: [addr(params.actor), nativeToScVal(params.requestId, { type: 'u64' })],
        summary: [
          { label: 'actor', value: params.actor },
          { label: 'request_id', value: String(params.requestId) },
        ],
      };
    case 'markExecuted':
      return {
        kind: params.kind,
        fn: 'mark_executed',
        args: [
          addr(params.actor),
          nativeToScVal(params.requestId, { type: 'u64' }),
          nativeToScVal(params.txHash, { type: 'string' }),
        ],
        summary: [
          { label: 'owner', value: params.actor },
          { label: 'request_id', value: String(params.requestId) },
          { label: 'tx_hash', value: params.txHash },
        ],
      };
  }
}

// ---- Validation (mirrors lib.rs; the contract stays authoritative) ----

/** True when the value is a well-formed Stellar account address (G…). */
export function isValidAccountAddress(value: string): boolean {
  return StrKey.isValidEd25519PublicKey(value.trim());
}

export function validateAddressField(label: string, value: string): string[] {
  const trimmed = value.trim();
  if (trimmed === '') return [`${label} is required.`];
  if (!isValidAccountAddress(trimmed)) {
    return [`${label} is not a valid Stellar address.`];
  }
  return [];
}

export function validateReason(reason: string): string[] {
  if (reason.trim() === '') return ['A reason is required.'];
  if (reason.length > MAX_REASON_LENGTH) {
    return [`Reason is too long: ${reason.length} of max ${MAX_REASON_LENGTH} characters.`];
  }
  return [];
}

export function validateTxHash(txHash: string): string[] {
  const trimmed = txHash.trim();
  if (trimmed === '') return ['A transaction hash is required.'];
  if (trimmed.length > MAX_TX_HASH_LENGTH) {
    return [`Transaction hash is too long: ${trimmed.length} of max ${MAX_TX_HASH_LENGTH} characters.`];
  }
  return [];
}

/**
 * Cancel requires the request to be Approved/AutoApproved AND the owner
 * to attest the payment was never executed (contract Error #8 otherwise).
 */
export function validateCancel(request: PaymentRequest, notExecuted: boolean): string[] {
  const problems: string[] = [];
  if (request.status !== 'Approved' && request.status !== 'AutoApproved') {
    problems.push('Only an Approved or AutoApproved request can be cancelled.');
  }
  if (!notExecuted) {
    problems.push(
      'Attestation required: confirm the payment was never executed before cancelling.',
    );
  }
  return problems;
}

export function validateMarkExecuted(request: PaymentRequest, txHash: string): string[] {
  const problems = validateTxHash(txHash);
  if (request.status !== 'Approved' && request.status !== 'AutoApproved') {
    problems.push('Only an Approved or AutoApproved request can be marked executed.');
  }
  return problems;
}

export function validateApprove(request: PaymentRequest, nowSecs: number): string[] {
  const problems: string[] = [];
  if (request.status !== 'Pending') {
    problems.push('Only a Pending request can be approved or rejected.');
  } else if (nowSecs >= request.expiresAt) {
    problems.push('This request has expired and can no longer be approved.');
  }
  return problems;
}

// ---- submit_request outcome prediction ----

export interface SubmitPrediction {
  /** The status the contract would record for this submission. */
  outcome: Status;
  rejectReason: RejectReason;
  /** Plain-language explanation of the prediction. */
  explanation: string;
}

export interface SubmitContext {
  policy: Policy;
  /** Amount already reserved against today's budget, in stroops. */
  spentToday: bigint;
  /** Current allowlist (from the dashboard's event reconstruction). */
  allowlist: string[];
}

/**
 * Predict exactly what lib.rs submit_request would do with these inputs,
 * in the contract's own decision order. Assumes basic field validation
 * (address shape, amount > 0, reason length) has already passed.
 */
export function predictSubmitOutcome(
  input: { recipient: string; amount: bigint },
  ctx: SubmitContext,
): SubmitPrediction {
  const { policy, spentToday, allowlist } = ctx;
  if (!allowlist.includes(input.recipient)) {
    return {
      outcome: 'Rejected',
      rejectReason: 'NotAllowlisted',
      explanation:
        'Would be recorded as Rejected: the recipient is not on the allowlist' +
        (allowlist.length === 0 ? ' (the allowlist is empty, so every request is rejected)' : '') +
        '.',
    };
  }
  if (input.amount > policy.perTxLimit) {
    return {
      outcome: 'Rejected',
      rejectReason: 'PerTxLimitExceeded',
      explanation: `Would be recorded as Rejected: ${formatXlm(input.amount)} exceeds the per-transaction limit of ${formatXlm(policy.perTxLimit)}.`,
    };
  }
  if (spentToday + input.amount > policy.dailyLimit) {
    return {
      outcome: 'Rejected',
      rejectReason: 'DailyLimitExceeded',
      explanation: `Would be recorded as Rejected: ${formatXlm(spentToday)} already reserved today plus ${formatXlm(input.amount)} exceeds the daily limit of ${formatXlm(policy.dailyLimit)}.`,
    };
  }
  if (input.amount <= policy.autoApproveLimit) {
    return {
      outcome: 'AutoApproved',
      rejectReason: 'None',
      explanation: `Would be AutoApproved immediately: at or under the auto-approve limit of ${formatXlm(policy.autoApproveLimit)}, and the amount is reserved against today's budget.`,
    };
  }
  return {
    outcome: 'Pending',
    rejectReason: 'None',
    explanation: `Would stay Pending for owner approval: above the auto-approve limit of ${formatXlm(policy.autoApproveLimit)} but within all limits.`,
  };
}

/**
 * Full pre-simulation validation for the agent's submit form: field
 * problems that would make the contract call itself fail (bad address,
 * non-positive amount, overlong reason).
 */
export function validateSubmitFields(input: {
  recipient: string;
  amount: bigint | null;
  reason: string;
}): string[] {
  const problems: string[] = [];
  problems.push(...validateAddressField('Recipient', input.recipient));
  if (input.amount === null) {
    problems.push('Amount is required.');
  } else if (input.amount <= 0n) {
    problems.push('Amount must be greater than zero.');
  }
  problems.push(...validateReason(input.reason));
  return problems;
}
