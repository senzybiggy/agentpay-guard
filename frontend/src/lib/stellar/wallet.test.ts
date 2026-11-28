import { describe, expect, it } from 'vitest';
import { WalletService, type FreighterLike } from './wallet';

const ADDRESS = 'GAXRQYSYWFGHEUMPM22MUQUJEHKJGWNWC5NQF522DE6E3NVA4MGSUYQT';
const TESTNET = 'Test SDF Network ; September 2015';
const MAINNET = 'Public Global Stellar Network ; September 2015';

class FakeFreighter implements FreighterLike {
  installed = true;
  allowed = false;
  address = '';
  accessError: string | null = null;
  passphrase = TESTNET;
  network = 'TESTNET';

  async isConnected() {
    return this.installed;
  }
  async isAllowed() {
    return this.allowed;
  }
  async getAddress() {
    return { address: this.allowed ? this.address : '', error: null };
  }
  async requestAccess() {
    if (this.accessError) return { address: '', error: this.accessError };
    this.allowed = true;
    return { address: this.address, error: null };
  }
  async getNetwork() {
    return { network: this.network, networkPassphrase: this.passphrase, error: null };
  }
}

describe('WalletService.probe', () => {
  it('reports unavailable when Freighter is not installed', async () => {
    const fake = new FakeFreighter();
    fake.installed = false;
    const state = await new WalletService(fake).probe();
    expect(state.status).toBe('unavailable');
    expect(state.address).toBeNull();
  });

  it('reports disconnected when installed but not authorised', async () => {
    const state = await new WalletService(new FakeFreighter()).probe();
    expect(state.status).toBe('disconnected');
  });

  it('restores a connected state for an already-authorised account', async () => {
    const fake = new FakeFreighter();
    fake.allowed = true;
    fake.address = ADDRESS;
    const state = await new WalletService(fake).probe();
    expect(state.status).toBe('connected');
    expect(state.address).toBe(ADDRESS);
    expect(state.isTestnet).toBe(true);
  });
});

describe('WalletService.connect', () => {
  it('connects and returns the address with Testnet flag', async () => {
    const fake = new FakeFreighter();
    fake.address = ADDRESS;
    const state = await new WalletService(fake).connect();
    expect(state.status).toBe('connected');
    expect(state.address).toBe(ADDRESS);
    expect(state.isTestnet).toBe(true);
  });

  it('flags a wrong-network connection (mainnet passphrase)', async () => {
    const fake = new FakeFreighter();
    fake.address = ADDRESS;
    fake.passphrase = MAINNET;
    fake.network = 'PUBLIC';
    const state = await new WalletService(fake).connect();
    expect(state.status).toBe('connected');
    expect(state.isTestnet).toBe(false);
    expect(state.network).toBe('PUBLIC');
  });

  it('surfaces Freighter errors (e.g. user declined)', async () => {
    const fake = new FakeFreighter();
    fake.accessError = 'The user rejected the request.';
    const state = await new WalletService(fake).connect();
    expect(state.status).toBe('error');
    expect(state.error).toContain('rejected');
  });

  it('reports unavailable when connecting without the extension', async () => {
    const fake = new FakeFreighter();
    fake.installed = false;
    const state = await new WalletService(fake).connect();
    expect(state.status).toBe('unavailable');
  });
});

describe('WalletService.disconnect', () => {
  it('returns to a clean disconnected state', () => {
    const state = new WalletService(new FakeFreighter()).disconnect();
    expect(state.status).toBe('disconnected');
    expect(state.address).toBeNull();
    expect(state.error).toBeNull();
  });
});
