import {
  getAddress,
  getNetwork,
  isAllowed,
  isConnected,
  requestAccess,
} from '@stellar/freighter-api';
import { config } from './config';

/**
 * Freighter wallet integration (F3: connection + identity only).
 *
 * Signing is intentionally NOT exposed here — contract writes arrive in
 * F4 behind the simulation-only gate. This module answers three things:
 * is Freighter installed, which account is connected, and is it on
 * Testnet.
 *
 * The WalletService depends on the small FreighterLike interface so unit
 * tests can inject a fake; `freighterApi` is the real adapter over
 * @stellar/freighter-api v6.
 */

export interface FreighterLike {
  isConnected(): Promise<boolean>;
  isAllowed(): Promise<boolean>;
  getAddress(): Promise<{ address: string; error: string | null }>;
  requestAccess(): Promise<{ address: string; error: string | null }>;
  getNetwork(): Promise<{ network: string; networkPassphrase: string; error: string | null }>;
}

function errorMessage(error: unknown): string | null {
  if (!error) return null;
  if (typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}

/** Real adapter over @stellar/freighter-api (browser extension). */
export const freighterApi: FreighterLike = {
  async isConnected() {
    const res = await isConnected();
    return res.isConnected;
  },
  async isAllowed() {
    const res = await isAllowed();
    return res.isAllowed;
  },
  async getAddress() {
    const res = await getAddress();
    return { address: res.address, error: errorMessage(res.error) };
  },
  async requestAccess() {
    const res = await requestAccess();
    return { address: res.address, error: errorMessage(res.error) };
  },
  async getNetwork() {
    const res = await getNetwork();
    return {
      network: res.network,
      networkPassphrase: res.networkPassphrase,
      error: errorMessage(res.error),
    };
  },
};

export type WalletStatus =
  | 'unavailable' // Freighter extension not detected
  | 'disconnected' // installed, no account shared with this app
  | 'connecting' // requestAccess in flight
  | 'connected'
  | 'error';

export interface WalletState {
  status: WalletStatus;
  address: string | null;
  network: string | null;
  networkPassphrase: string | null;
  /** True when the connected network is Stellar Testnet. */
  isTestnet: boolean;
  error: string | null;
}

export const DISCONNECTED_STATE: WalletState = {
  status: 'disconnected',
  address: null,
  network: null,
  networkPassphrase: null,
  isTestnet: false,
  error: null,
};

export class WalletService {
  private readonly api: FreighterLike;

  constructor(api: FreighterLike = freighterApi) {
    this.api = api;
  }

  /** Detect Freighter and any already-authorised account (no popup). */
  async probe(): Promise<WalletState> {
    try {
      if (!(await this.api.isConnected())) {
        return { ...DISCONNECTED_STATE, status: 'unavailable' };
      }
      if (await this.api.isAllowed()) {
        const { address, error } = await this.api.getAddress();
        if (!error && address) return this.connectedState(address);
      }
      return { ...DISCONNECTED_STATE };
    } catch (e: unknown) {
      return {
        ...DISCONNECTED_STATE,
        status: 'error',
        error: e instanceof Error ? e.message : 'Failed to detect Freighter.',
      };
    }
  }

  /** Ask Freighter to share an account (opens the extension popup). */
  async connect(): Promise<WalletState> {
    try {
      if (!(await this.api.isConnected())) {
        return { ...DISCONNECTED_STATE, status: 'unavailable' };
      }
      const { address, error } = await this.api.requestAccess();
      if (error) {
        return { ...DISCONNECTED_STATE, status: 'error', error };
      }
      if (!address) {
        return {
          ...DISCONNECTED_STATE,
          status: 'error',
          error: 'Freighter did not return an address.',
        };
      }
      return this.connectedState(address);
    } catch (e: unknown) {
      return {
        ...DISCONNECTED_STATE,
        status: 'error',
        error: e instanceof Error ? e.message : 'Failed to connect to Freighter.',
      };
    }
  }

  /**
   * Local disconnect only. Freighter offers no programmatic revoke; the
   * extension may still list this app as connected, and reconnecting is
   * instant. The UI says exactly this.
   */
  disconnect(): WalletState {
    return { ...DISCONNECTED_STATE };
  }

  private async connectedState(address: string): Promise<WalletState> {
    const net = await this.api.getNetwork();
    return {
      status: 'connected',
      address,
      network: net.network || null,
      networkPassphrase: net.networkPassphrase || null,
      isTestnet: net.networkPassphrase === config.networkPassphrase,
      error: net.error,
    };
  }
}

let walletInstance: WalletService | null = null;

export function getWalletService(): WalletService {
  if (!walletInstance) walletInstance = new WalletService();
  return walletInstance;
}
