import type { PaymentRequest, Policy, RejectReason, Status } from './types';

/**
 * Decoders from `scValToNative` output (stellar-sdk) to our domain types.
 *
 * Observed native shapes from the deployed contract (verified live, F2):
 *  - structs  -> plain objects with snake_case keys, bigint for i128/u64
 *  - enums    -> single-element arrays, e.g. status: ["AutoApproved"]
 *  - Option<String> -> string | null
 *  - Address  -> string
 */

type Native = Record<string, unknown>;

function enumVariant(value: unknown): string {
  if (Array.isArray(value)) return String(value[0]);
  return String(value);
}

function asBigInt(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') return BigInt(value);
  if (typeof value === 'string') return BigInt(value);
  throw new Error(`Expected integer value, got ${typeof value}`);
}

function asNumber(value: unknown): number {
  return Number(asBigInt(value));
}

export function nativeToPolicy(native: unknown): Policy {
  const p = native as Native;
  return {
    perTxLimit: asBigInt(p.per_tx_limit),
    dailyLimit: asBigInt(p.daily_limit),
    autoApproveLimit: asBigInt(p.auto_approve_limit),
    approvalTtlSecs: asNumber(p.approval_ttl_secs),
  };
}

export function nativeToRequest(native: unknown): PaymentRequest {
  const r = native as Native;
  return {
    id: asNumber(r.id),
    agent: String(r.agent),
    recipient: String(r.recipient),
    amount: asBigInt(r.amount),
    reason: String(r.reason),
    status: enumVariant(r.status) as Status,
    rejectReason: enumVariant(r.reject_reason) as RejectReason,
    createdAt: asNumber(r.created_at),
    expiresAt: asNumber(r.expires_at),
    countedDay: asNumber(r.counted_day),
    countedAmount: asBigInt(r.counted_amount),
    attestedNotExecuted: Boolean(r.attested_not_executed),
    txHash: r.tx_hash == null ? null : String(r.tx_hash),
  };
}

/** Contract IDs / addresses arrive as plain strings. */
export function nativeToAddress(native: unknown): string {
  return String(native);
}

/** DataKey unit variants decode as single-element arrays, e.g. ["Owner"]. */
export function nativeToDataKey(native: unknown): string {
  return enumVariant(native);
}
