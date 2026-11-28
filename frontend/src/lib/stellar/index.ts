import { config } from './config';
import type { GuardService } from './guardService';
import { MockGuardService } from './mockGuardService';

export * from './config';
export * from './convert';
export * from './errors';
export * from './guardService';
export * from './policy';
export * from './types';

let instance: GuardService | null = null;

/**
 * The app's single entry point to the Guard service layer.
 *
 * F1: returns the MOCK service so the foundation can be built and tested
 * offline. F2 adds RpcGuardService (live Testnet reads) and selects it
 * whenever config.useMock is false.
 */
export function getGuardService(): GuardService {
  if (!instance) {
    instance = new MockGuardService();
  }
  return instance;
}

export function isMockMode(): boolean {
  return config.useMock || getGuardService().isMock;
}
