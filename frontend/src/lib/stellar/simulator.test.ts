import { readFileSync } from 'node:fs';
import {
  Account,
  Address,
  Keypair,
  Transaction,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import { DEPLOYMENT } from './config';
import {
  UnavailableCallSimulator,
  WriteSimulator,
  formatReturnValue,
  type SimulateTransport,
} from './simulator';

const OWNER = DEPLOYMENT.owner;
const AGENT = Keypair.random().publicKey();
const RECIPIENT = Keypair.random().publicKey();

type SimResponse = rpc.Api.SimulateTransactionResponse;

class FakeTransport implements SimulateTransport {
  readonly calls: string[] = [];
  lastTx: Transaction | null = null;
  accountError: Error | null = null;
  response: SimResponse | null = null;

  async getAccount(address: string): Promise<Account> {
    this.calls.push('getAccount');
    if (this.accountError) throw this.accountError;
    return new Account(address, '7');
  }

  async simulateTransaction(tx: Transaction): Promise<SimResponse> {
    this.calls.push('simulateTransaction');
    this.lastTx = tx;
    if (!this.response) throw new Error('FakeTransport: no response configured');
    return this.response;
  }
}

function successResponse(retval: xdr.ScVal): SimResponse {
  return {
    result: {
      retval,
      auth: [],
      footprint: new xdr.LedgerFootprint({ readOnly: [], readWrite: [] }),
    },
    latestLedger: 123,
    events: [],
  } as unknown as SimResponse;
}

function errorResponse(error: string): SimResponse {
  return { error, latestLedger: 123 } as unknown as SimResponse;
}

/** Decode the contract invocation carried by the simulated transaction. */
function invocationOf(tx: Transaction) {
  const op = tx.operations[0];
  if (op.type !== 'invokeHostFunction') throw new Error('expected invokeHostFunction op');
  // stellar-sdk v17: op.func is the HostFunctionInvokeContract wrapper;
  // its `value` is the InvokeContractArgs, whose fields are properties.
  const invoke = (op.func as unknown as { value: xdr.InvokeContractArgs }).value;
  return {
    contract: Address.fromScAddress(invoke.contractAddress).toString(),
    fn: invoke.functionName.toString(),
    args: invoke.args.map((a: xdr.ScVal) => scValToNative(a)),
  };
}

describe('WriteSimulator — simulation flows', () => {
  it('builds and simulates a submit_request call with exact contract args', async () => {
    const transport = new FakeTransport();
    transport.response = successResponse(nativeToScVal(3, { type: 'u64' }));
    const sim = new WriteSimulator(transport);

    const report = await sim.simulate({
      kind: 'submitRequest',
      actor: AGENT,
      recipient: RECIPIENT,
      amount: 45_000_000n,
      reason: 'API credits',
    });

    expect(report.spec.fn).toBe('submit_request');
    expect(report.outcome.kind).toBe('success');
    expect(report.outcome.returnValue).toBe(3n);
    expect(report.outcome.message).toMatch(/Nothing was submitted/);

    // The transaction handed to the RPC is an unsigned simulation input
    // carrying exactly one invocation of the deployed contract.
    const invocation = invocationOf(transport.lastTx!);
    expect(invocation.contract).toBe(
      'CAK3WXSMIVH7X6BSOJ2DUOSL5INU2BLNBRSW3PHMSBGXHWNYXBYBH5S2',
    );
    expect(invocation.fn).toBe('submit_request');
    expect(invocation.args).toEqual([AGENT, RECIPIENT, 45_000_000n, 'API credits']);
    expect(transport.lastTx!.signatures).toHaveLength(0);
  });

  it('builds cancel_approved with the attestation flag', async () => {
    const transport = new FakeTransport();
    const statusRetval = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Cancelled')]);
    transport.response = successResponse(statusRetval);
    const sim = new WriteSimulator(transport);

    const report = await sim.simulate({
      kind: 'cancelApproved',
      actor: OWNER,
      requestId: 5,
      notExecuted: true,
    });

    expect(report.outcome.kind).toBe('success');
    expect(formatReturnValue(report.outcome.returnValue)).toBe('Cancelled');
    const invocation = invocationOf(transport.lastTx!);
    expect(invocation.fn).toBe('cancel_approved');
    expect(invocation.args).toEqual([OWNER, 5n, true]);
  });

  it('surfaces contract errors with their decoded message (attestation, #8)', async () => {
    const transport = new FakeTransport();
    transport.response = errorResponse('HostError: Error(Contract, #8)');
    const sim = new WriteSimulator(transport);

    const report = await sim.simulate({
      kind: 'cancelApproved',
      actor: OWNER,
      requestId: 5,
      notExecuted: false,
    });

    expect(report.outcome.kind).toBe('error');
    expect(report.outcome.errorCode).toBe(8);
    expect(report.outcome.message).toMatch(/attesting that it was never executed/i);
  });

  it('surfaces authorization failures from simulation (#2 Unauthorized)', async () => {
    const transport = new FakeTransport();
    transport.response = errorResponse('HostError: Error(Contract, #2)');
    const sim = new WriteSimulator(transport);

    const report = await sim.simulate({ kind: 'setPolicy', actor: AGENT, policy: {
      perTxLimit: 1n, dailyLimit: 1n, autoApproveLimit: 1n, approvalTtlSecs: 1,
    } });

    expect(report.outcome.kind).toBe('error');
    expect(report.outcome.errorCode).toBe(2);
  });

  it('surfaces non-contract simulation errors without a code', async () => {
    const transport = new FakeTransport();
    transport.response = errorResponse('rpc internal error');
    const sim = new WriteSimulator(transport);

    const report = await sim.simulate({ kind: 'approveRequest', actor: OWNER, requestId: 1 });
    expect(report.outcome.kind).toBe('error');
    expect(report.outcome.errorCode).toBeNull();
    expect(report.outcome.message).toContain('rpc internal error');
  });

  it('reports when the actor account cannot be loaded on Testnet', async () => {
    const transport = new FakeTransport();
    transport.accountError = new Error('Account not found');
    const sim = new WriteSimulator(transport);

    const report = await sim.simulate({ kind: 'approveRequest', actor: OWNER, requestId: 1 });
    expect(report.outcome.kind).toBe('error');
    expect(report.outcome.message).toMatch(/could not load the connected account/);
    expect(transport.calls).toEqual(['getAccount']); // simulation never attempted
  });

  it('only ever calls getAccount + simulateTransaction on its transport', async () => {
    const transport = new FakeTransport();
    transport.response = successResponse(nativeToScVal(1, { type: 'u64' }));
    const sim = new WriteSimulator(transport);
    await sim.simulate({ kind: 'rejectRequest', actor: OWNER, requestId: 2 });
    expect(transport.calls).toEqual(['getAccount', 'simulateTransaction']);
    // The transport exposes no send/submit method by construction.
    expect('sendTransaction' in transport).toBe(false);
    expect('submitTransaction' in transport).toBe(false);
    expect('signTransaction' in transport).toBe(false);
  });
});

describe('simulation-only guarantee (source scan)', () => {
  const forbidden = ['signTransaction', 'sendTransaction', 'signXdr', 'submitTransaction'];

  for (const file of ['simulator.ts', 'actions.ts']) {
    it(`${file} contains no signing or submission entry point`, () => {
      const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
      for (const token of forbidden) {
        expect(source).not.toContain(token);
      }
    });
  }
});

describe('UnavailableCallSimulator (mock mode)', () => {
  it('still builds the proposed call but reports simulation as unavailable', async () => {
    const sim = new UnavailableCallSimulator();
    const report = await sim.simulate({ kind: 'approveRequest', actor: OWNER, requestId: 9 });
    expect(report.spec.fn).toBe('approve_request');
    expect(report.outcome.kind).toBe('error');
    expect(report.outcome.message).toMatch(/MOCK mode/);
    expect(sim.simulationOnly).toBe(true);
  });
});

describe('formatReturnValue', () => {
  it('renders enum variants, bigints and strings plainly', () => {
    expect(formatReturnValue(['Approved'])).toBe('Approved');
    expect(formatReturnValue(42n)).toBe('42');
    expect(formatReturnValue('x')).toBe('x');
    expect(formatReturnValue(null)).toBe('—');
  });
});
