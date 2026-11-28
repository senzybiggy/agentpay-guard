import type { PaymentRequest, Policy, Status } from './types';

/**
 * The single interface the UI consumes for everything Guard-related.
 *
 * Implementations:
 *  - RpcGuardService (F2): real Testnet reads via Soroban RPC simulation;
 *    writes signed through Freighter. Write submission stays disabled
 *    unless config.enableWrites is true.
 *  - MockGuardService: in-memory simulation for development and tests.
 *    Always labelled MOCK in the UI; never touches the network.
 *
 * UI components must import ONLY this interface (via getGuardService),
 * never stellar-sdk or an implementation directly.
 */
export interface GuardService {
  /** True for the in-memory mock; the UI must badge mock mode visibly. */
  readonly isMock: boolean;

  // ---- Reads ----
  getOwner(): Promise<string>;
  getAgent(): Promise<string>;
  getPolicy(): Promise<Policy>;
  getRequest(requestId: number): Promise<PaymentRequest>;
  /**
   * Number of existing requests (the contract returns NextId - 1).
   * Request IDs start at 1, so existing ids are 1..requestCount().
   */
  requestCount(): Promise<number>;
  /** All existing requests, in id order (ids are sequential from 1). */
  listRequests(): Promise<PaymentRequest[]>;
  spentToday(): Promise<bigint>;
  isAllowed(recipient: string): Promise<boolean>;
  /** Allowlist reconstructed from RecipientAdded/RecipientRemoved events. */
  getAllowlist(): Promise<string[]>;

  // ---- Writes (actor is the connected account; the contract enforces role) ----
  setPolicy(actor: string, policy: Policy): Promise<void>;
  setAgent(actor: string, newAgent: string): Promise<void>;
  addRecipient(actor: string, recipient: string): Promise<void>;
  removeRecipient(actor: string, recipient: string): Promise<void>;
  /** Returns the new request's id; read its status back with getRequest. */
  submitRequest(
    actor: string,
    recipient: string,
    amount: bigint,
    reason: string,
  ): Promise<number>;
  approveRequest(actor: string, requestId: number): Promise<Status>;
  rejectRequest(actor: string, requestId: number): Promise<Status>;
  cancelApproved(actor: string, requestId: number, notExecuted: boolean): Promise<Status>;
  expireRequest(actor: string, requestId: number): Promise<Status>;
  markExecuted(actor: string, requestId: number, txHash: string): Promise<Status>;
}
