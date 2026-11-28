/**
 * TypeScript mirrors of the Guard contract's on-chain types.
 *
 * Source of truth: contracts/guard/src/lib.rs (Spec v2.1, commit 9f4b462).
 * Soroban `i128` amounts are represented as `bigint` (stroops) so no
 * precision is ever lost; `u64` fields are `number` (safe range for this app).
 */

export interface Policy {
  /** Maximum amount for a single request, in stroops. */
  perTxLimit: bigint;
  /** Maximum total reserved per day, in stroops. */
  dailyLimit: bigint;
  /** Requests at or below this amount auto-approve, in stroops. */
  autoApproveLimit: bigint;
  /** Seconds a Pending request stays approvable. */
  approvalTtlSecs: number;
}

export type Status =
  | 'Pending'
  | 'AutoApproved'
  | 'Approved'
  | 'Rejected'
  | 'Cancelled'
  | 'Expired'
  | 'Executed';

export type RejectReason =
  | 'None'
  | 'NotAllowlisted'
  | 'PerTxLimitExceeded'
  | 'DailyLimitExceeded'
  | 'OwnerRejected';

export interface PaymentRequest {
  id: number;
  agent: string;
  recipient: string;
  /** Amount in stroops. */
  amount: bigint;
  reason: string;
  status: Status;
  rejectReason: RejectReason;
  /** Ledger timestamp (seconds) when the request was submitted. */
  createdAt: number;
  /** createdAt + policy.approvalTtlSecs at submission time. */
  expiresAt: number;
  /** Day bucket (ledger timestamp / 86400) the reservation counted against. */
  countedDay: number;
  /** Reserved amount in stroops (0 while Pending / never approved). */
  countedAmount: bigint;
  /** Owner attestation recorded by cancel_approved. */
  attestedNotExecuted: boolean;
  /** Payment transaction hash recorded by mark_executed, if any. */
  txHash: string | null;
}

export type Role = 'owner' | 'agent' | 'observer';

/** Human-readable explanations for each reject reason (UI copy). */
export const REJECT_REASON_TEXT: Record<RejectReason, string> = {
  None: '—',
  NotAllowlisted: 'Recipient is not on the allowlist',
  PerTxLimitExceeded: 'Amount exceeds the per-transaction limit',
  DailyLimitExceeded: 'Amount would exceed the daily limit',
  OwnerRejected: 'Rejected by the owner',
};
