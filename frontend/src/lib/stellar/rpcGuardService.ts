import {
  Address,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
  type Account,
} from '@stellar/stellar-sdk';
import { config, DEPLOYMENT } from './config';
import { nativeToDataKey, nativeToPolicy, nativeToRequest } from './decode';
import { GuardError, WritesDisabledError } from './errors';
import type { GuardService } from './guardService';
import type { PaymentRequest, Policy, Status } from './types';

/**
 * Live Testnet implementation of GuardService (F2: READ-ONLY).
 *
 * Reads are performed by *simulating* contract calls against the Soroban
 * RPC — simulation never submits a transaction and costs no fees.
 * Owner/Agent have no contract getters, so they are read from the
 * contract's instance storage via getLedgerEntries. The allowlist has no
 * on-chain enumeration, so it is reconstructed from RecipientAdded /
 * RecipientRemoved events starting at the deployment ledger.
 *
 * All write methods throw WritesDisabledError in this build.
 */
export class RpcGuardService implements GuardService {
  readonly isMock = false;

  private readonly server: rpc.Server;
  private readonly contract: Contract;
  private sourceAccount: Promise<Account> | null = null;

  constructor() {
    this.server = new rpc.Server(config.sorobanRpcUrl);
    this.contract = new Contract(config.contractId);
  }

  // ---- transport ----

  private getSource(): Promise<Account> {
    // Simulation needs any funded source account; the contract owner works.
    if (!this.sourceAccount) {
      this.sourceAccount = this.server.getAccount(DEPLOYMENT.owner);
    }
    return this.sourceAccount;
  }

  /** Simulate one contract call and return its raw return value (native form). */
  private async simulate(fn: string, args: xdr.ScVal[] = []): Promise<unknown> {
    const account = await this.getSource();
    const tx = new TransactionBuilder(account, {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(this.contract.call(fn, ...args))
      .setTimeout(30)
      .build();
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      const match = /Error\(Contract, #(\d+)\)/.exec(sim.error);
      if (match) throw new GuardError(Number(match[1]));
      throw new Error(`Simulation failed for ${fn}: ${sim.error}`);
    }
    if (!sim.result) throw new Error(`No simulation result for ${fn}`);
    return scValToNative(sim.result.retval);
  }

  // ---- reads ----

  async getPolicy(): Promise<Policy> {
    return nativeToPolicy(await this.simulate('get_policy'));
  }

  async getRequest(requestId: number): Promise<PaymentRequest> {
    const native = await this.simulate('get_request', [
      nativeToScVal(requestId, { type: 'u64' }),
    ]);
    return nativeToRequest(native);
  }

  /**
   * The contract's request_count returns NextId - 1 (lib.rs), i.e. the
   * number of existing requests. IDs start at 1, so existing requests
   * are ids 1..requestCount().
   */
  async requestCount(): Promise<number> {
    return Number(await this.simulate('request_count'));
  }

  async listRequests(): Promise<PaymentRequest[]> {
    const count = await this.requestCount();
    const out: PaymentRequest[] = [];
    for (let id = 1; id <= count; id++) {
      out.push(await this.getRequest(id));
    }
    return out;
  }

  async spentToday(): Promise<bigint> {
    return BigInt(await this.simulate('spent_today') as bigint);
  }

  async isAllowed(recipient: string): Promise<boolean> {
    return Boolean(
      await this.simulate('is_allowed', [new Address(recipient).toScVal()]),
    );
  }

  /** Read one entry from the contract's instance storage (Owner/Agent/…). */
  private async instanceStorage(): Promise<Map<string, unknown>> {
    const key = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: Address.fromString(config.contractId).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyContractInstance(),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
    const res = await this.server.getLedgerEntries(key);
    if (res.entries.length === 0) {
      throw new Error('Contract instance not found on this network.');
    }
    // The SDK returns parsed XDR objects; navigate defensively.
    const entry = res.entries[0] as unknown as Record<string, any>;
    const contractData = entry.val?.contractData ?? entry.val;
    const scVal = typeof contractData?.val === 'function' ? contractData.val() : contractData?.val;
    const instance = typeof scVal?.instance === 'function' ? scVal.instance() : scVal?.instance;
    const storage = typeof instance?.storage === 'function' ? instance.storage() : instance?.storage;
    const map = new Map<string, unknown>();
    for (const item of storage ?? []) {
      const k = typeof item.key === 'function' ? item.key() : item.key;
      const v = typeof item.val === 'function' ? item.val() : item.val;
      map.set(nativeToDataKey(scValToNative(k)), scValToNative(v));
    }
    return map;
  }

  async getOwner(): Promise<string> {
    const owner = (await this.instanceStorage()).get('Owner');
    if (typeof owner !== 'string') throw new Error('Owner not found in instance storage.');
    return owner;
  }

  async getAgent(): Promise<string> {
    const agent = (await this.instanceStorage()).get('Agent');
    if (typeof agent !== 'string') throw new Error('Agent not found in instance storage.');
    return agent;
  }

  /**
   * Reconstruct the allowlist from events. Starts at the deployment
   * ledger; note the Soroban RPC only retains a limited window of
   * history (~120k ledgers), which is a documented F2 limitation.
   */
  async getAllowlist(): Promise<string[]> {
    const allowed = new Set<string>();
    const filters: rpc.Api.EventFilter[] = [
      { type: 'contract', contractIds: [config.contractId] },
    ];
    let cursor: string | undefined;
    for (;;) {
      const page = cursor
        ? await this.server.getEvents({ filters, limit: 100, cursor })
        : await this.server.getEvents({
            filters,
            limit: 100,
            startLedger: DEPLOYMENT.deployLedger,
          });
      for (const event of page.events) {
        const name = scValToNative(event.topic[0]);
        if (name !== 'recipient_added' && name !== 'recipient_removed') continue;
        const recipient = scValToNative(event.topic[1]);
        if (typeof recipient !== 'string') continue;
        if (name === 'recipient_added') allowed.add(recipient);
        else allowed.delete(recipient);
      }
      if (page.events.length < 100 || !page.cursor) break;
      cursor = page.cursor;
    }
    return [...allowed];
  }

  // ---- writes: disabled in the read-only F2 build ----

  async setPolicy(): Promise<void> {
    throw new WritesDisabledError();
  }
  async setAgent(): Promise<void> {
    throw new WritesDisabledError();
  }
  async addRecipient(): Promise<void> {
    throw new WritesDisabledError();
  }
  async removeRecipient(): Promise<void> {
    throw new WritesDisabledError();
  }
  async submitRequest(): Promise<number> {
    throw new WritesDisabledError();
  }
  async approveRequest(): Promise<Status> {
    throw new WritesDisabledError();
  }
  async rejectRequest(): Promise<Status> {
    throw new WritesDisabledError();
  }
  async cancelApproved(): Promise<Status> {
    throw new WritesDisabledError();
  }
  async expireRequest(): Promise<Status> {
    throw new WritesDisabledError();
  }
  async markExecuted(): Promise<Status> {
    throw new WritesDisabledError();
  }
}
