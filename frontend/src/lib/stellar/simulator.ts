import {
  Contract,
  TransactionBuilder,
  rpc,
  scValToNative,
  type Account,
  type Transaction,
} from '@stellar/stellar-sdk';
import { buildCallSpec, type ActionParams, type CallSpec } from './actions';
import { config } from './config';
import { contractErrorMessage } from './errors';

/**
 * F4 write simulator — SIMULATION ONLY.
 *
 * Every owner/agent action is built into a real Soroban contract call
 * against the deployed Testnet contract and run through the RPC's
 * simulateTransaction endpoint. Simulation executes the contract's own
 * logic (including its authorization checks) against current ledger
 * state and reports the outcome, but it creates no transaction on-chain,
 * costs no fee, and changes nothing.
 *
 * This module deliberately has NO signing or submission capability:
 * nothing here (or anywhere in the F4 action path) calls a Freighter
 * signing function or an RPC send endpoint. A transaction object exists
 * only as the input simulation requires, and it is never signed.
 */

export interface SimulationOutcome {
  kind: 'success' | 'error';
  /** Decoded return value on success (e.g. new request id, or a Status). */
  returnValue: unknown;
  /** Contract error code (lib.rs Error enum) when the failure was one. */
  errorCode: number | null;
  /** Plain-language result for the user. */
  message: string;
}

export interface SimulationReport {
  /** The proposed call that was simulated (function + arguments). */
  spec: CallSpec;
  outcome: SimulationOutcome;
}

export interface CallSimulator {
  /** Always true — implementations of this interface never submit. */
  readonly simulationOnly: true;
  simulate(params: ActionParams): Promise<SimulationReport>;
}

/**
 * Minimal transport the simulator needs. The default implementation is
 * the Soroban RPC server; tests inject a fake. Note there is no send /
 * submit method on this interface — by construction.
 */
export interface SimulateTransport {
  getAccount(address: string): Promise<Account>;
  simulateTransaction(tx: Transaction): Promise<rpc.Api.SimulateTransactionResponse>;
}

class RpcSimulateTransport implements SimulateTransport {
  private readonly server: rpc.Server;
  constructor(rpcUrl: string) {
    this.server = new rpc.Server(rpcUrl);
  }
  getAccount(address: string): Promise<Account> {
    return this.server.getAccount(address);
  }
  simulateTransaction(tx: Transaction): Promise<rpc.Api.SimulateTransactionResponse> {
    return this.server.simulateTransaction(tx);
  }
}

/** Human-friendly rendering of a decoded simulation return value. */
export function formatReturnValue(value: unknown): string {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'bigint') return value.toString();
  // Soroban enum variants decode as single-element arrays, e.g. ["Approved"].
  if (Array.isArray(value) && value.length === 1 && typeof value[0] === 'string') {
    return value[0];
  }
  if (typeof value === 'string') return value;
  return String(value);
}

export class WriteSimulator implements CallSimulator {
  readonly simulationOnly = true as const;

  private readonly transport: SimulateTransport;
  private readonly contract: Contract;
  private readonly networkPassphrase: string;

  constructor(
    transport?: SimulateTransport,
    contractId: string = config.contractId,
    networkPassphrase: string = config.networkPassphrase,
  ) {
    this.transport = transport ?? new RpcSimulateTransport(config.sorobanRpcUrl);
    this.contract = new Contract(contractId);
    this.networkPassphrase = networkPassphrase;
  }

  async simulate(params: ActionParams): Promise<SimulationReport> {
    const spec = buildCallSpec(params);

    let account: Account;
    try {
      account = await this.transport.getAccount(params.actor);
    } catch {
      return {
        spec,
        outcome: {
          kind: 'error',
          returnValue: undefined,
          errorCode: null,
          message:
            'Simulation could not load the connected account on Testnet. ' +
            'Simulation needs the account to exist on-chain; nothing was submitted.',
        },
      };
    }

    const tx = new TransactionBuilder(account, {
      fee: '100',
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(this.contract.call(spec.fn, ...spec.args))
      .setTimeout(30)
      .build();

    let sim: rpc.Api.SimulateTransactionResponse;
    try {
      sim = await this.transport.simulateTransaction(tx);
    } catch (e: unknown) {
      return {
        spec,
        outcome: {
          kind: 'error',
          returnValue: undefined,
          errorCode: null,
          message: `Simulation request failed: ${e instanceof Error ? e.message : String(e)}`,
        },
      };
    }

    if (rpc.Api.isSimulationError(sim)) {
      const match = /Error\(Contract, #(\d+)\)/.exec(sim.error);
      const code = match ? Number(match[1]) : null;
      return {
        spec,
        outcome: {
          kind: 'error',
          returnValue: undefined,
          errorCode: code,
          message:
            code !== null
              ? `Simulation: the contract would reject this call — ${contractErrorMessage(code)}`
              : `Simulation failed: ${sim.error}`,
        },
      };
    }

    if (!sim.result) {
      return {
        spec,
        outcome: {
          kind: 'error',
          returnValue: undefined,
          errorCode: null,
          message: 'Simulation returned no result.',
        },
      };
    }

    const returnValue = scValToNative(sim.result.retval);
    return {
      spec,
      outcome: {
        kind: 'success',
        returnValue,
        errorCode: null,
        message: `Simulation succeeded: the contract accepted this call and returned ${formatReturnValue(returnValue)}. Nothing was submitted on-chain.`,
      },
    };
  }
}

/**
 * Simulator used in MOCK mode (VITE_USE_MOCK=true): there is no network
 * in mock mode, so RPC simulation is unavailable. The proposed call is
 * still built and displayed; the outcome explains the limitation instead
 * of pretending a simulation ran.
 */
export class UnavailableCallSimulator implements CallSimulator {
  readonly simulationOnly = true as const;

  async simulate(params: ActionParams): Promise<SimulationReport> {
    const spec = buildCallSpec(params);
    return {
      spec,
      outcome: {
        kind: 'error',
        returnValue: undefined,
        errorCode: null,
        message:
          'RPC simulation is unavailable in MOCK mode (mock mode never touches the network). ' +
          'The proposed call above is built correctly; unset VITE_USE_MOCK to simulate it against the deployed Testnet contract.',
      },
    };
  }
}
