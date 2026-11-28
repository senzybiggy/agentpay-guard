import { describe, expect, it } from 'vitest';
import { DEPLOYMENT } from './config';
import { RpcGuardService } from './rpcGuardService';

/**
 * LIVE integration test against the deployed Testnet contract.
 * Skipped unless LIVE_READS=1 (it performs real RPC reads — simulation
 * only, never transactions). Run: LIVE_READS=1 npm test
 */
const live = process.env.LIVE_READS === '1';

describe.skipIf(!live)('RpcGuardService (live Testnet reads)', () => {
  const svc = new RpcGuardService();

  it('reads the deployed policy', async () => {
    const policy = await svc.getPolicy();
    expect(policy.perTxLimit).toBe(200_000_000n);
    expect(policy.dailyLimit).toBe(1_000_000_000n);
    expect(policy.autoApproveLimit).toBe(50_000_000n);
    expect(policy.approvalTtlSecs).toBe(86_400);
  });

  it('reads owner and agent from instance storage', async () => {
    expect(await svc.getOwner()).toBe(DEPLOYMENT.owner);
    expect(await svc.getAgent()).toMatch(/^G[A-Z2-7]{55}$/);
  });

  it('lists existing requests consistently with requestCount', async () => {
    const count = await svc.requestCount();
    const requests = await svc.listRequests();
    expect(requests.length).toBe(count);
    expect(requests.map((r) => r.id)).toEqual(
      Array.from({ length: count }, (_, i) => i + 1),
    );
  });

  it('spentToday is a non-negative bigint within the daily limit', async () => {
    const spent = await svc.spentToday();
    expect(spent).toBeGreaterThanOrEqual(0n);
    expect(spent).toBeLessThanOrEqual(1_000_000_000n);
  });

  it('reconstructs a consistent allowlist from events', async () => {
    const allowlist = await svc.getAllowlist();
    for (const addr of allowlist) {
      expect(await svc.isAllowed(addr)).toBe(true);
    }
  });

  it('writes are disabled in the read-only build', async () => {
    await expect(svc.submitRequest()).rejects.toThrow(/Writes are disabled/);
  });
});
