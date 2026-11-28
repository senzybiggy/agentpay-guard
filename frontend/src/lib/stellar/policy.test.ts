import { describe, expect, it } from 'vitest';
import { isValidPolicy, validatePolicy } from './policy';
import type { Policy } from './types';

const deployed: Policy = {
  perTxLimit: 200_000_000n,
  dailyLimit: 1_000_000_000n,
  autoApproveLimit: 50_000_000n,
  approvalTtlSecs: 86_400,
};

describe('validatePolicy', () => {
  it('accepts the deployed policy', () => {
    expect(validatePolicy(deployed)).toEqual([]);
    expect(isValidPolicy(deployed)).toBe(true);
  });
  it('accepts equal limits (auto == per-tx == daily)', () => {
    const p: Policy = { perTxLimit: 10n, dailyLimit: 10n, autoApproveLimit: 10n, approvalTtlSecs: 1 };
    expect(isValidPolicy(p)).toBe(true);
  });
  it('rejects zero auto-approve limit', () => {
    expect(validatePolicy({ ...deployed, autoApproveLimit: 0n }).length).toBeGreaterThan(0);
  });
  it('rejects auto-approve above per-tx', () => {
    expect(
      validatePolicy({ ...deployed, autoApproveLimit: 300_000_000n }).length,
    ).toBeGreaterThan(0);
  });
  it('rejects per-tx above daily', () => {
    expect(validatePolicy({ ...deployed, perTxLimit: 2_000_000_000n }).length).toBeGreaterThan(0);
  });
  it('rejects zero TTL', () => {
    expect(validatePolicy({ ...deployed, approvalTtlSecs: 0 }).length).toBeGreaterThan(0);
  });
});
