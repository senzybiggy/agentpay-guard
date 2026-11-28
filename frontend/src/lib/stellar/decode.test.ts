import { describe, expect, it } from 'vitest';
import { nativeToPolicy, nativeToRequest } from './decode';

/**
 * Fixtures use the exact shapes returned by scValToNative for the
 * deployed contract (captured live during F2 verification).
 */
describe('nativeToPolicy', () => {
  it('decodes the deployed policy', () => {
    const policy = nativeToPolicy({
      approval_ttl_secs: 86400n,
      auto_approve_limit: 50000000n,
      daily_limit: 1000000000n,
      per_tx_limit: 200000000n,
    });
    expect(policy).toEqual({
      perTxLimit: 200000000n,
      dailyLimit: 1000000000n,
      autoApproveLimit: 50000000n,
      approvalTtlSecs: 86400,
    });
  });
});

describe('nativeToRequest', () => {
  it('decodes an AutoApproved request (enum arrays, null tx_hash)', () => {
    const req = nativeToRequest({
      agent: 'GCPQWSDGUP5XBHNPHVL2KYGULDSZXH2N5HMNIL4JBROPWMT32SH4NRRR',
      amount: 10000000n,
      attested_not_executed: false,
      counted_amount: 10000000n,
      counted_day: 20785n,
      created_at: 1795870709n,
      expires_at: 1795957109n,
      id: 1n,
      reason: 'Test payment request',
      recipient: 'GCPQWSDGUP5XBHNPHVL2KYGULDSZXH2N5HMNIL4JBROPWMT32SH4NRRR',
      reject_reason: ['None'],
      status: ['AutoApproved'],
      tx_hash: null,
    });
    expect(req.id).toBe(1);
    expect(req.status).toBe('AutoApproved');
    expect(req.rejectReason).toBe('None');
    expect(req.amount).toBe(10000000n);
    expect(req.countedDay).toBe(20785);
    expect(req.txHash).toBeNull();
  });

  it('decodes a Cancelled request with attestation and a tx hash string', () => {
    const req = nativeToRequest({
      agent: 'GAGENT',
      amount: 100000000n,
      attested_not_executed: true,
      counted_amount: 100000000n,
      counted_day: 20785n,
      created_at: 1795871054n,
      expires_at: 1795957454n,
      id: 2n,
      reason: 'Manual approval test',
      recipient: 'GRECIPIENT',
      reject_reason: ['OwnerRejected'],
      status: ['Cancelled'],
      tx_hash: 'abc123',
    });
    expect(req.status).toBe('Cancelled');
    expect(req.attestedNotExecuted).toBe(true);
    expect(req.txHash).toBe('abc123');
  });
});
