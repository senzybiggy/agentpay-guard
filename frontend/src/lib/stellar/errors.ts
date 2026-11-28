/**
 * Mapping of the Guard contract's error enum (frozen numbering, Spec v2.1)
 * to names and human-readable messages.
 *
 * Source of truth: contracts/guard/src/lib.rs `pub enum Error`.
 */
export const CONTRACT_ERRORS = {
  1: { name: 'NotInitialized', message: 'The contract is not initialized.' },
  2: { name: 'Unauthorized', message: 'The connected account is not authorized for this action.' },
  3: { name: 'InvalidPolicy', message: 'Invalid policy: limits must satisfy 0 < auto-approve ≤ per-transaction ≤ daily, and the approval TTL must be greater than zero.' },
  4: { name: 'InvalidAmount', message: 'Invalid amount: the amount must be greater than zero.' },
  5: { name: 'ReasonTooLong', message: 'The reason is too long (maximum 128 characters).' },
  6: { name: 'RequestNotFound', message: 'That payment request does not exist.' },
  7: { name: 'InvalidStatus', message: 'The request is not in a state that allows this action.' },
  8: { name: 'AttestationRequired', message: 'Cancelling an approved request requires attesting that it was never executed.' },
  9: { name: 'InvalidTxHash', message: 'Invalid transaction hash (must be 1–128 characters).' },
  10: { name: 'RequestExpired', message: 'The request has expired and can no longer be approved.' },
} as const;

export type ContractErrorCode = keyof typeof CONTRACT_ERRORS;

/** Error thrown by the service layer when the contract returns an error. */
export class GuardError extends Error {
  readonly code: number | null;

  constructor(code: number | null, message?: string) {
    super(message ?? contractErrorMessage(code));
    this.name = 'GuardError';
    this.code = code;
  }
}

export function contractErrorMessage(code: number | null | undefined): string {
  if (code != null && code in CONTRACT_ERRORS) {
    return CONTRACT_ERRORS[code as ContractErrorCode].message;
  }
  return 'An unknown contract error occurred.';
}

/** Thrown by service implementations while writes are disabled (read-only builds). */
export class WritesDisabledError extends Error {
  constructor() {
    super(
      'Writes are disabled: this build is read-only (simulation-only phase). ' +
        'No transaction was created or submitted.',
    );
    this.name = 'WritesDisabledError';
  }
}

export function contractErrorName(code: number | null | undefined): string {
  if (code != null && code in CONTRACT_ERRORS) {
    return CONTRACT_ERRORS[code as ContractErrorCode].name;
  }
  return 'UnknownError';
}
