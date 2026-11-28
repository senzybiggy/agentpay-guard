import { DEPLOYMENT } from './config';
import { GuardError } from './errors';
import type { GuardService } from './guardService';
import { validatePolicy } from './policy';
import type { PaymentRequest, Policy, Status } from './types';

/**
 * MOCK — in-memory simulation of the Guard contract. NO blockchain
 * interaction of any kind. It faithfully mirrors the contract's decision
 * rules (Spec v2.1, lib.rs @ 9f4b462) so the UI can be developed and
 * tested offline:
 *
 *  - submit_request decision order: allowlist -> per-tx -> daily -> auto
 *  - daily reservations counted once, at (auto-)approval, against the
 *    ORIGINAL day bucket; released only from that bucket
 *  - approve_request revalidates against CURRENT policy (Amendment A):
 *    on failure the request is recorded Rejected and Status::Rejected
 *    is returned (not an error)
 *  - Approved/AutoApproved reservations are never released by TTL;
 *    cancel_approved requires the not-executed attestation
 *  - Pending requests may expire after their TTL
 *
 * Fixture identities are illustrative test addresses, not real accounts.
 */
export const MOCK_OWNER = DEPLOYMENT.owner;
export const MOCK_AGENT = 'GMOCKAGENTAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
export const MOCK_RECIPIENT = 'GMOCKRECIPIENTAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const DAY_SECONDS = 86_400;

function dayOf(timestampSecs: number): number {
  return Math.floor(timestampSecs / DAY_SECONDS);
}

export class MockGuardService implements GuardService {
  readonly isMock = true;

  private owner = MOCK_OWNER;
  private agent = MOCK_AGENT;
  private policy: Policy = {
    perTxLimit: 200_000_000n, // 20 XLM — matches the deployed constructor args
    dailyLimit: 1_000_000_000n, // 100 XLM
    autoApproveLimit: 50_000_000n, // 5 XLM
    approvalTtlSecs: 86_400,
  };
  private allowlist = new Set<string>([MOCK_RECIPIENT]);
  private requests = new Map<number, PaymentRequest>();
  private spentOnDay = new Map<number, bigint>();
  /** Mirrors the contract: NextId starts at 1 (request IDs start at 1)
   *  and request_count returns NextId - 1, the number of existing requests. */
  private nextId = 1;

  /** Test/dev hook: override the mock clock (seconds). */
  nowSecs = () => Math.floor(Date.now() / 1000);

  // ---- Reads ----
  async getOwner() {
    return this.owner;
  }
  async getAgent() {
    return this.agent;
  }
  async getPolicy() {
    return { ...this.policy };
  }
  async getRequest(requestId: number) {
    const req = this.requests.get(requestId);
    if (!req) throw new GuardError(6);
    return { ...req };
  }
  async requestCount() {
    return this.nextId - 1;
  }
  async listRequests() {
    return [...this.requests.values()]
      .sort((a, b) => a.id - b.id)
      .map((r) => ({ ...r }));
  }
  async spentToday() {
    return this.spentOnDay.get(dayOf(this.nowSecs())) ?? 0n;
  }
  async isAllowed(recipient: string) {
    return this.allowlist.has(recipient);
  }
  async getAllowlist() {
    return [...this.allowlist];
  }

  // ---- Writes ----
  private requireOwner(actor: string) {
    if (actor !== this.owner) throw new GuardError(2);
  }
  private requireAgent(actor: string) {
    if (actor !== this.agent) throw new GuardError(2);
  }

  async setPolicy(actor: string, policy: Policy) {
    this.requireOwner(actor);
    if (validatePolicy(policy).length > 0) throw new GuardError(3);
    this.policy = { ...policy };
  }

  async setAgent(actor: string, newAgent: string) {
    this.requireOwner(actor);
    if (newAgent === this.owner) throw new GuardError(2);
    this.agent = newAgent;
  }

  async addRecipient(actor: string, recipient: string) {
    this.requireOwner(actor);
    this.allowlist.add(recipient);
  }

  async removeRecipient(actor: string, recipient: string) {
    this.requireOwner(actor);
    this.allowlist.delete(recipient);
  }

  async submitRequest(actor: string, recipient: string, amount: bigint, reason: string) {
    this.requireAgent(actor);
    if (amount <= 0n) throw new GuardError(4);
    if (reason.length > 128) throw new GuardError(5);

    const now = this.nowSecs();
    const req: PaymentRequest = {
      id: this.nextId,
      agent: actor,
      recipient,
      amount,
      reason,
      status: 'Pending',
      rejectReason: 'None',
      createdAt: now,
      expiresAt: now + this.policy.approvalTtlSecs,
      countedDay: 0,
      countedAmount: 0n,
      attestedNotExecuted: false,
      txHash: null,
    };

    // Decision order mirrors lib.rs submit_request exactly.
    if (!this.allowlist.has(recipient)) {
      req.status = 'Rejected';
      req.rejectReason = 'NotAllowlisted';
    } else if (amount > this.policy.perTxLimit) {
      req.status = 'Rejected';
      req.rejectReason = 'PerTxLimitExceeded';
    } else if ((this.spentOnDay.get(dayOf(now)) ?? 0n) + amount > this.policy.dailyLimit) {
      req.status = 'Rejected';
      req.rejectReason = 'DailyLimitExceeded';
    } else if (amount <= this.policy.autoApproveLimit) {
      req.status = 'AutoApproved';
      this.reserve(req, now);
    }

    this.requests.set(req.id, req);
    this.nextId += 1;
    return req.id;
  }

  async approveRequest(actor: string, requestId: number): Promise<Status> {
    this.requireOwner(actor);
    const req = await this.getRequest(requestId);
    if (req.status !== 'Pending') throw new GuardError(7);
    const now = this.nowSecs();
    if (now > req.expiresAt) throw new GuardError(10);

    // Amendment A: revalidate against CURRENT policy + allowlist.
    if (!this.allowlist.has(req.recipient)) {
      return this.recordRejection(req, 'NotAllowlisted');
    }
    if (req.amount > this.policy.perTxLimit) {
      return this.recordRejection(req, 'PerTxLimitExceeded');
    }
    if ((this.spentOnDay.get(dayOf(now)) ?? 0n) + req.amount > this.policy.dailyLimit) {
      return this.recordRejection(req, 'DailyLimitExceeded');
    }
    req.status = 'Approved';
    this.reserve(req, now);
    this.requests.set(req.id, req);
    return req.status;
  }

  async rejectRequest(actor: string, requestId: number): Promise<Status> {
    this.requireOwner(actor);
    const req = await this.getRequest(requestId);
    if (req.status !== 'Pending') throw new GuardError(7);
    return this.recordRejection(req, 'OwnerRejected');
  }

  async cancelApproved(actor: string, requestId: number, notExecuted: boolean): Promise<Status> {
    this.requireOwner(actor);
    const req = await this.getRequest(requestId);
    if (req.status !== 'Approved' && req.status !== 'AutoApproved') throw new GuardError(7);
    if (!notExecuted) throw new GuardError(8);
    // Release from the ORIGINAL counted day bucket, never today's.
    const spent = this.spentOnDay.get(req.countedDay) ?? 0n;
    this.spentOnDay.set(req.countedDay, spent - req.countedAmount);
    req.status = 'Cancelled';
    req.attestedNotExecuted = true;
    this.requests.set(req.id, req);
    return req.status;
  }

  async expireRequest(actor: string, requestId: number): Promise<Status> {
    if (actor !== this.owner && actor !== this.agent) throw new GuardError(2);
    const req = await this.getRequest(requestId);
    if (req.status !== 'Pending') throw new GuardError(7);
    if (this.nowSecs() <= req.expiresAt) throw new GuardError(7);
    req.status = 'Expired';
    this.requests.set(req.id, req);
    return req.status;
  }

  async markExecuted(actor: string, requestId: number, txHash: string): Promise<Status> {
    this.requireOwner(actor);
    if (txHash.length === 0 || txHash.length > 128) throw new GuardError(9);
    const req = await this.getRequest(requestId);
    if (req.status !== 'Approved' && req.status !== 'AutoApproved') throw new GuardError(7);
    req.status = 'Executed';
    req.txHash = txHash;
    this.requests.set(req.id, req);
    return req.status;
  }

  // ---- Internals ----
  private reserve(req: PaymentRequest, now: number) {
    const day = dayOf(now);
    req.countedDay = day;
    req.countedAmount = req.amount;
    this.spentOnDay.set(day, (this.spentOnDay.get(day) ?? 0n) + req.amount);
  }

  private recordRejection(req: PaymentRequest, reason: PaymentRequest['rejectReason']): Status {
    req.status = 'Rejected';
    req.rejectReason = reason;
    this.requests.set(req.id, req);
    return req.status;
  }
}
