import { describe, expect, it } from 'vitest';
import { GuardError } from './errors';
import { MOCK_AGENT, MOCK_OWNER, MOCK_RECIPIENT, MockGuardService } from './mockGuardService';

/** MOCK service tests — these exercise the in-memory simulation only. */
describe('MockGuardService decision matrix', () => {
  it('auto-approves an allowlisted request at/below the auto limit and reserves the daily budget', async () => {
    const svc = new MockGuardService();
    const id = await svc.submitRequest(MOCK_AGENT, MOCK_RECIPIENT, 50_000_000n, 'API credits');
    const req = await svc.getRequest(id);
    expect(req.status).toBe('AutoApproved');
    expect(req.countedAmount).toBe(50_000_000n);
    expect(await svc.spentToday()).toBe(50_000_000n);
  });

  it('leaves above-auto-limit requests Pending with no reservation', async () => {
    const svc = new MockGuardService();
    const id = await svc.submitRequest(MOCK_AGENT, MOCK_RECIPIENT, 60_000_000n, 'Server bill');
    const req = await svc.getRequest(id);
    expect(req.status).toBe('Pending');
    expect(await svc.spentToday()).toBe(0n);
  });

  it('records rejections with reasons instead of throwing', async () => {
    const svc = new MockGuardService();
    const notListed = await svc.submitRequest(MOCK_AGENT, 'GSOMEONEELSE', 10_000_000n, 'x');
    expect((await svc.getRequest(notListed)).rejectReason).toBe('NotAllowlisted');
    const tooBig = await svc.submitRequest(MOCK_AGENT, MOCK_RECIPIENT, 200_000_001n, 'x');
    expect((await svc.getRequest(tooBig)).rejectReason).toBe('PerTxLimitExceeded');
  });

  it('rejects malformed submissions with contract errors', async () => {
    const svc = new MockGuardService();
    await expect(svc.submitRequest(MOCK_AGENT, MOCK_RECIPIENT, 0n, 'x')).rejects.toBeInstanceOf(
      GuardError,
    );
    await expect(svc.submitRequest(MOCK_OWNER, MOCK_RECIPIENT, 1n, 'x')).rejects.toMatchObject({
      code: 2,
    });
  });

  it('Amendment A: approving after recipient removal records Rejected, not an error', async () => {
    const svc = new MockGuardService();
    const id = await svc.submitRequest(MOCK_AGENT, MOCK_RECIPIENT, 60_000_000n, 'Server bill');
    await svc.removeRecipient(MOCK_OWNER, MOCK_RECIPIENT);
    const status = await svc.approveRequest(MOCK_OWNER, id);
    expect(status).toBe('Rejected');
    expect((await svc.getRequest(id)).rejectReason).toBe('NotAllowlisted');
  });

  it('cancel_approved requires attestation and releases the ORIGINAL day bucket', async () => {
    const svc = new MockGuardService();
    const id = await svc.submitRequest(MOCK_AGENT, MOCK_RECIPIENT, 50_000_000n, 'API credits');
    await expect(svc.cancelApproved(MOCK_OWNER, id, false)).rejects.toMatchObject({ code: 8 });
    expect(await svc.cancelApproved(MOCK_OWNER, id, true)).toBe('Cancelled');
    expect(await svc.spentToday()).toBe(0n);
    expect((await svc.getRequest(id)).attestedNotExecuted).toBe(true);
  });

  it('mirrors contract ID/count semantics: IDs start at 1, count = existing requests', async () => {
    const svc = new MockGuardService();
    expect(await svc.requestCount()).toBe(0);
    const first = await svc.submitRequest(MOCK_AGENT, MOCK_RECIPIENT, 10_000_000n, 'one');
    const second = await svc.submitRequest(MOCK_AGENT, MOCK_RECIPIENT, 10_000_000n, 'two');
    expect(first).toBe(1);
    expect(second).toBe(2);
    expect(await svc.requestCount()).toBe(2);
    expect((await svc.listRequests()).map((r) => r.id)).toEqual([1, 2]);
  });

  it('mark_executed only from Approved/AutoApproved, with a valid tx hash', async () => {
    const svc = new MockGuardService();
    const id = await svc.submitRequest(MOCK_AGENT, MOCK_RECIPIENT, 50_000_000n, 'API credits');
    await expect(svc.markExecuted(MOCK_OWNER, id, '')).rejects.toMatchObject({ code: 9 });
    expect(await svc.markExecuted(MOCK_OWNER, id, 'a'.repeat(64))).toBe('Executed');
    expect((await svc.getRequest(id)).txHash).toBe('a'.repeat(64));
  });
});
