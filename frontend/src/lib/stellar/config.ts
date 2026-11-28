/**
 * Central configuration for the AgentPay Guard frontend.
 *
 * All Stellar network settings live here and nowhere else. Values come from
 * Vite environment variables (see .env.example) with the deployed Testnet
 * configuration as the default.
 */
export interface StellarConfig {
  /** Deployed Guard contract ID on Stellar Testnet. */
  contractId: string;
  sorobanRpcUrl: string;
  horizonUrl: string;
  networkPassphrase: string;
  /** When true, the UI uses the in-memory MOCK service (always badged). */
  useMock: boolean;
  /**
   * Master safety switch for state-changing operations. While false, every
   * write is simulation-only and nothing is submitted to the network.
   */
  enableWrites: boolean;
}

export const config: StellarConfig = {
  contractId:
    import.meta.env.VITE_CONTRACT_ID ??
    'CAK3WXSMIVH7X6BSOJ2DUOSL5INU2BLNBRSW3PHMSBGXHWNYXBYBH5S2',
  sorobanRpcUrl:
    import.meta.env.VITE_SOROBAN_RPC_URL ?? 'https://soroban-testnet.stellar.org',
  horizonUrl: import.meta.env.VITE_HORIZON_URL ?? 'https://horizon-testnet.stellar.org',
  networkPassphrase:
    import.meta.env.VITE_NETWORK_PASSPHRASE ?? 'Test SDF Network ; September 2015',
  useMock: import.meta.env.VITE_USE_MOCK === 'true',
  enableWrites: import.meta.env.VITE_ENABLE_WRITES === 'true',
};

/** Verified deployment facts for the contract in `config.contractId`. */
export const DEPLOYMENT = {
  network: 'Testnet',
  deployLedger: 5968902,
  deployTxHash: '60e09d14632acc2fe5f1edf155db047421730c3ca9d308faee3aa393caa004f4',
  wasmHash: 'd7dce004bd6d264a7320bde8a2e025d51c9b396f0defd8ae0568aca7ed80683a',
  owner: 'GAXRQYSYWFGHEUMPM22MUQUJEHKJGWNWC5NQF522DE6E3NVA4MGSUYQT',
} as const;
