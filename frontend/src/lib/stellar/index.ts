import { config } from './config';
import type { GuardService } from './guardService';
import { MockGuardService } from './mockGuardService';
import { RpcGuardService } from './rpcGuardService';
import {
  UnavailableCallSimulator,
  WriteSimulator,
  type CallSimulator,
} from './simulator';

export * from './actions';
export * from './config';
export * from './convert';
export * from './decode';
export * from './errors';
export * from './guardService';
export * from './policy';
export * from './role';
export * from './simulator';
export * from './types';
export * from './wallet';

let instance: GuardService | null = null;

/**
 * The app's single entry point to the Guard service layer.
 *
 * Live RpcGuardService (Testnet reads via RPC simulation) is the default.
 * The in-memory MockGuardService is used only when VITE_USE_MOCK=true,
 * and the UI badges that mode as MOCK.
 */
export function getGuardService(): GuardService {
  if (!instance) {
    instance = config.useMock ? new MockGuardService() : new RpcGuardService();
  }
  return instance;
}

export function isMockMode(): boolean {
  return getGuardService().isMock;
}

let simulatorInstance: CallSimulator | null = null;

/**
 * The app's single entry point to the F4 write simulator.
 *
 * Live mode: WriteSimulator runs proposed calls through Soroban RPC
 * simulation against the deployed contract — simulation only, never
 * signed, never submitted. Mock mode: simulation is unavailable (no
 * network), and the simulator says so while still building the call.
 */
export function getCallSimulator(): CallSimulator {
  if (!simulatorInstance) {
    simulatorInstance = config.useMock
      ? new UnavailableCallSimulator()
      : new WriteSimulator();
  }
  return simulatorInstance;
}
