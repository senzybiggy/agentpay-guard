import { Keypair, scValToNative } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import {
  ACTION_ROLES,
  buildCallSpec,
  canPerformAction,
  isValidAccountAddress,
  predictSubmitOutcome,
  validateAddressField,
  validateApprove,
  validateCancel,
  validateMarkExecuted,
  validateReason,
  validateSubmitFields,
  validateTxHash,
  type ActionKind,
} from './actions';
import { DEPLOYMENT } from './config';
import type { PaymentRequest, Policy } from './types';

const OWNER = DEPLOYMENT.owner;
const AGENT = Keypair.random().publicKey();
const RECIPIENT = Keypair.random().publicKey();
const STRANGER = Keypair.random().publicKey();

const POLICY: Policy = {
  perTxLimit: 200_000_000n, // 20 XLM
  dailyLimit: 1_000_000_000n, // 100 XLM
  autoApproveLimit: 50_000_000n, // 5 XLM
  approvalTtlSecs: 86_400,
};

function makeRequest(overrides: Partial<PaymentRequest> = {}): PaymentRequest {
  return {
    id: 1,
    agent: AGENT,
    recipient: RECIPIENT,
    amount: 100_000_000n,
    reason: 'test',
    status: 'Pending',
    rejectReason: 'None',
    createdAt: 1_000,
    expiresAt: 2_000,
    countedDay: 0,
    countedAmount: 0n,
    attestedNotExecuted: false,
    txHash: null,
    ...overrides,
  };
}

describe('buildCallSpec — function names and argument order mirror lib.rs', () => {
  it('set_policy(owner, per_tx, daily, auto, ttl)', () => {
    const spec = buildCallSpec({ kind: 'setPolicy', actor: OWNER, policy: POLICY });
    expect(spec.fn).toBe('set_policy');
    expect(spec.args.map((a) => scValToNative(a))).toEqual([
      OWNER,
      200_000_000n,
      1_000_000_000n,
      50_000_000n,
      86_400n,
    ]);
  });

  it('set_agent(owner, new_agent)', () => {
    const spec = buildCallSpec({ kind: 'setAgent', actor: OWNER, newAgent: AGENT });
    expect(spec.fn).toBe('set_agent');
    expect(spec.args.map((a) => scValToNative(a))).toEqual([OWNER, AGENT]);
  });

  it('add_recipient / remove_recipient(owner, recipient)', () => {
    for (const kind of ['addRecipient', 'removeRecipient'] as const) {
      const spec = buildCallSpec({ kind, actor: OWNER, recipient: RECIPIENT });
      expect(spec.fn).toBe(kind === 'addRecipient' ? 'add_recipient' : 'remove_recipient');
      expect(spec.args.map((a) => scValToNative(a))).toEqual([OWNER, RECIPIENT]);
    }
  });

  it('submit_request(agent, recipient, amount, reason) — amount stays in stroops', () => {
    const spec = buildCallSpec({
      kind: 'submitRequest',
      actor: AGENT,
      recipient: RECIPIENT,
      amount: 45_000_000n, // 4.5 XLM
      reason: 'API credits',
    });
    expect(spec.fn).toBe('submit_request');
    expect(spec.args.map((a) => scValToNative(a))).toEqual([
      AGENT,
      RECIPIENT,
      45_000_000n,
      'API credits',
    ]);
    // The UI-facing summary shows both stroops and the XLM conversion.
    expect(spec.summary.find((s) => s.label === 'amount')?.value).toContain('4.5 XLM');
  });

  it('approve_request / reject_request / expire_request(owner|actor, request_id)', () => {
    const cases = [
      ['approveRequest', 'approve_request'],
      ['rejectRequest', 'reject_request'],
      ['expireRequest', 'expire_request'],
    ] as const;
    for (const [kind, fn] of cases) {
      const spec = buildCallSpec({ kind, actor: OWNER, requestId: 7 });
      expect(spec.fn).toBe(fn);
      expect(spec.args.map((a) => scValToNative(a))).toEqual([OWNER, 7n]);
    }
  });

  it('cancel_approved(owner, request_id, not_executed)', () => {
    const spec = buildCallSpec({
      kind: 'cancelApproved',
      actor: OWNER,
      requestId: 3,
      notExecuted: true,
    });
    expect(spec.fn).toBe('cancel_approved');
    expect(spec.args.map((a) => scValToNative(a))).toEqual([OWNER, 3n, true]);
  });

  it('mark_executed(owner, request_id, tx_hash)', () => {
    const hash = 'a'.repeat(64);
    const spec = buildCallSpec({ kind: 'markExecuted', actor: OWNER, requestId: 3, txHash: hash });
    expect(spec.fn).toBe('mark_executed');
    expect(spec.args.map((a) => scValToNative(a))).toEqual([OWNER, 3n, hash]);
  });
});

describe('canPerformAction — role restrictions', () => {
  const ownerKinds: ActionKind[] = [
    'setPolicy',
    'setAgent',
    'addRecipient',
    'removeRecipient',
    'approveRequest',
    'rejectRequest',
    'cancelApproved',
    'markExecuted',
  ];

  it('ACTION_ROLES maps every action to the contract role', () => {
    for (const kind of ownerKinds) expect(ACTION_ROLES[kind]).toBe('owner');
    expect(ACTION_ROLES.submitRequest).toBe('agent');
    expect(ACTION_ROLES.expireRequest).toBe('ownerOrAgent');
  });

  it('owner can perform owner actions but not submit', () => {
    for (const kind of ownerKinds) {
      expect(
        canPerformAction({ kind, walletConnected: true, isTestnet: true, role: 'owner' }).allowed,
      ).toBe(true);
    }
    const submit = canPerformAction({
      kind: 'submitRequest',
      walletConnected: true,
      isTestnet: true,
      role: 'owner',
    });
    expect(submit.allowed).toBe(false);
    expect(submit.reason).toMatch(/agent/i);
  });

  it('agent can submit and expire, but no owner actions', () => {
    expect(
      canPerformAction({ kind: 'submitRequest', walletConnected: true, isTestnet: true, role: 'agent' })
        .allowed,
    ).toBe(true);
    expect(
      canPerformAction({ kind: 'expireRequest', walletConnected: true, isTestnet: true, role: 'agent' })
        .allowed,
    ).toBe(true);
    for (const kind of ownerKinds) {
      expect(
        canPerformAction({ kind, walletConnected: true, isTestnet: true, role: 'agent' }).allowed,
      ).toBe(false);
    }
  });

  it('observers (unrecognised wallets) can do nothing', () => {
    const all: ActionKind[] = [...ownerKinds, 'submitRequest', 'expireRequest'];
    for (const kind of all) {
      const access = canPerformAction({
        kind,
        walletConnected: true,
        isTestnet: true,
        role: 'observer',
      });
      expect(access.allowed).toBe(false);
      expect(access.reason).toBeTruthy();
    }
  });

  it('disconnected wallets and wrong-network wallets are blocked', () => {
    expect(
      canPerformAction({ kind: 'setPolicy', walletConnected: false, isTestnet: false, role: null })
        .reason,
    ).toMatch(/Connect/);
    expect(
      canPerformAction({ kind: 'setPolicy', walletConnected: true, isTestnet: false, role: 'owner' })
        .reason,
    ).toMatch(/Testnet/);
    expect(
      canPerformAction({ kind: 'setPolicy', walletConnected: true, isTestnet: true, role: null })
        .allowed,
    ).toBe(false);
  });
});

describe('field validation', () => {
  it('accepts real StrKey addresses and rejects malformed ones', () => {
    expect(isValidAccountAddress(OWNER)).toBe(true);
    expect(isValidAccountAddress(RECIPIENT)).toBe(true);
    expect(isValidAccountAddress('not-an-address')).toBe(false);
    expect(isValidAccountAddress('')).toBe(false);
    expect(validateAddressField('Recipient', '')).toEqual(['Recipient is required.']);
    expect(validateAddressField('Recipient', 'GABC')).toEqual([
      'Recipient is not a valid Stellar address.',
    ]);
    expect(validateAddressField('Recipient', RECIPIENT)).toEqual([]);
  });

  it('reason: required, max 128 chars (contract Error #5 boundary)', () => {
    expect(validateReason('')).toHaveLength(1);
    expect(validateReason('   ')).toHaveLength(1);
    expect(validateReason('x'.repeat(128))).toEqual([]);
    expect(validateReason('x'.repeat(129))).toHaveLength(1);
  });

  it('tx hash: 1..128 chars (contract Error #9 boundary)', () => {
    expect(validateTxHash('')).toHaveLength(1);
    expect(validateTxHash('a'.repeat(64))).toEqual([]);
    expect(validateTxHash('a'.repeat(128))).toEqual([]);
    expect(validateTxHash('a'.repeat(129))).toHaveLength(1);
  });
});

describe('validateSubmitFields', () => {
  it('flags a bad StrKey, non-positive amounts and bad reasons together', () => {
    expect(
      validateSubmitFields({ recipient: 'nope', amount: 0n, reason: '' }),
    ).toEqual(
      expect.arrayContaining([
        'Recipient is not a valid Stellar address.',
        'Amount must be greater than zero.',
        'A reason is required.',
      ]),
    );
    expect(
      validateSubmitFields({ recipient: RECIPIENT, amount: -5n, reason: 'ok' }),
    ).toContain('Amount must be greater than zero.');
    expect(
      validateSubmitFields({ recipient: RECIPIENT, amount: null, reason: 'ok' }),
    ).toContain('Amount is required.');
    expect(
      validateSubmitFields({ recipient: RECIPIENT, amount: 1n, reason: 'x'.repeat(129) }),
    ).toHaveLength(1);
    expect(
      validateSubmitFields({ recipient: RECIPIENT, amount: 1n, reason: 'fine' }),
    ).toEqual([]);
  });
});

describe('predictSubmitOutcome — mirrors lib.rs decision order', () => {
  const ctx = { policy: POLICY, spentToday: 0n, allowlist: [RECIPIENT] };

  it('non-allowlisted recipient → Rejected / NotAllowlisted', () => {
    const p = predictSubmitOutcome({ recipient: STRANGER, amount: 10_000_000n }, ctx);
    expect(p.outcome).toBe('Rejected');
    expect(p.rejectReason).toBe('NotAllowlisted');
  });

  it('empty allowlist rejects everyone (contract rule)', () => {
    const p = predictSubmitOutcome(
      { recipient: RECIPIENT, amount: 10_000_000n },
      { ...ctx, allowlist: [] },
    );
    expect(p.outcome).toBe('Rejected');
    expect(p.rejectReason).toBe('NotAllowlisted');
    expect(p.explanation).toMatch(/allowlist is empty/);
  });

  it('over the per-tx limit → Rejected / PerTxLimitExceeded', () => {
    const p = predictSubmitOutcome({ recipient: RECIPIENT, amount: 200_000_001n }, ctx);
    expect(p.outcome).toBe('Rejected');
    expect(p.rejectReason).toBe('PerTxLimitExceeded');
  });

  it('allowlist check runs before the per-tx check (contract order)', () => {
    const p = predictSubmitOutcome({ recipient: STRANGER, amount: 999_000_000n }, ctx);
    expect(p.rejectReason).toBe('NotAllowlisted');
  });

  it('spent today + amount over daily → Rejected / DailyLimitExceeded', () => {
    const p = predictSubmitOutcome(
      { recipient: RECIPIENT, amount: 100_000_000n },
      { ...ctx, spentToday: 950_000_000n },
    );
    expect(p.outcome).toBe('Rejected');
    expect(p.rejectReason).toBe('DailyLimitExceeded');
  });

  it('at or under the auto-approve limit → AutoApproved', () => {
    const p = predictSubmitOutcome({ recipient: RECIPIENT, amount: 50_000_000n }, ctx);
    expect(p.outcome).toBe('AutoApproved');
    expect(p.rejectReason).toBe('None');
  });

  it('within limits but above auto-approve → Pending', () => {
    const p = predictSubmitOutcome({ recipient: RECIPIENT, amount: 50_000_001n }, ctx);
    expect(p.outcome).toBe('Pending');
  });
});

describe('cancel / mark-executed / approve validation', () => {
  it('cancel is blocked without the not-executed attestation', () => {
    const req = makeRequest({ status: 'Approved' });
    expect(validateCancel(req, false)).toEqual([
      expect.stringContaining('Attestation required'),
    ]);
    expect(validateCancel(req, true)).toEqual([]);
  });

  it('cancel requires Approved or AutoApproved status', () => {
    expect(validateCancel(makeRequest({ status: 'Pending' }), true)).toEqual([
      expect.stringContaining('Only an Approved or AutoApproved'),
    ]);
    expect(validateCancel(makeRequest({ status: 'AutoApproved' }), true)).toEqual([]);
  });

  it('mark executed validates hash and status', () => {
    const req = makeRequest({ status: 'Approved' });
    expect(validateMarkExecuted(req, '')).toContain('A transaction hash is required.');
    expect(validateMarkExecuted(req, 'a'.repeat(129))).toHaveLength(1);
    expect(validateMarkExecuted(req, 'a'.repeat(64))).toEqual([]);
    expect(validateMarkExecuted(makeRequest({ status: 'Pending' }), 'a'.repeat(64))).toEqual([
      expect.stringContaining('Only an Approved or AutoApproved'),
    ]);
  });

  it('approve requires Pending and unexpired', () => {
    expect(validateApprove(makeRequest(), 1_500)).toEqual([]);
    expect(validateApprove(makeRequest(), 2_000)).toEqual([
      expect.stringContaining('expired'),
    ]);
    expect(validateApprove(makeRequest({ status: 'Approved' }), 1_500)).toEqual([
      expect.stringContaining('Only a Pending'),
    ]);
  });
});
