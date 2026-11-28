import type { Role } from './types';

/**
 * Role detection: compare the connected wallet address against the
 * on-chain owner and agent addresses (read from the contract itself).
 * Anything else is an unrecognised wallet ('observer') — read-only.
 *
 * Stellar addresses are case-sensitive StrKeys; comparison is exact.
 */
export function detectRole(
  address: string | null | undefined,
  owner: string | null | undefined,
  agent: string | null | undefined,
): Role {
  if (!address) return 'observer';
  if (owner && address === owner) return 'owner';
  if (agent && address === agent) return 'agent';
  return 'observer';
}

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  agent: 'Agent',
  observer: 'Unrecognised wallet',
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner:
    'This wallet is the contract owner. Owner actions (policy, allowlist, approvals, cancellations, execution records) are available below — simulation only: every action is previewed against the contract and nothing is signed or submitted.',
  agent:
    'This wallet is the registered agent. Request submission is available below — simulation only: the contract enforces all limits on-chain, and nothing is signed or submitted from this page.',
  observer:
    'This wallet is neither the contract owner nor the registered agent. You have read-only access to the dashboard; all actions are disabled.',
};
