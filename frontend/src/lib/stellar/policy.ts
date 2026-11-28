import type { Policy } from './types';

/**
 * Client-side mirror of the contract's policy validation
 * (__constructor / set_policy in lib.rs):
 *   0 < auto_approve_limit <= per_tx_limit <= daily_limit
 *   approval_ttl_secs > 0
 * Returns a list of human-readable problems; empty means valid.
 * The contract remains the final authority — this only fails fast in the UI.
 */
export function validatePolicy(policy: Policy): string[] {
  const problems: string[] = [];
  if (policy.autoApproveLimit <= 0n) {
    problems.push('Auto-approve limit must be greater than zero.');
  }
  if (policy.perTxLimit < policy.autoApproveLimit) {
    problems.push('Per-transaction limit must be at least the auto-approve limit.');
  }
  if (policy.dailyLimit < policy.perTxLimit) {
    problems.push('Daily limit must be at least the per-transaction limit.');
  }
  if (!Number.isFinite(policy.approvalTtlSecs) || policy.approvalTtlSecs <= 0) {
    problems.push('Approval TTL must be greater than zero seconds.');
  }
  return problems;
}

export function isValidPolicy(policy: Policy): boolean {
  return validatePolicy(policy).length === 0;
}
