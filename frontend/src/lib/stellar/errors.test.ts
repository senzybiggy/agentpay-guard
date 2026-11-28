import { describe, expect, it } from 'vitest';
import { CONTRACT_ERRORS, contractErrorMessage, contractErrorName, GuardError } from './errors';

describe('contract error mapping', () => {
  it('covers exactly the frozen codes 1..10', () => {
    expect(Object.keys(CONTRACT_ERRORS).map(Number).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });
  it('maps known codes to names and messages', () => {
    expect(contractErrorName(2)).toBe('Unauthorized');
    expect(contractErrorName(8)).toBe('AttestationRequired');
    expect(contractErrorMessage(6)).toContain('does not exist');
  });
  it('falls back gracefully for unknown codes', () => {
    expect(contractErrorName(99)).toBe('UnknownError');
    expect(contractErrorMessage(null)).toContain('unknown');
  });
  it('GuardError carries the code and default message', () => {
    const err = new GuardError(4);
    expect(err.code).toBe(4);
    expect(err.message).toBe(contractErrorMessage(4));
  });
});
