import { describe, expect, it } from 'vitest';
import { detectRole } from './role';

const OWNER = 'GAXRQYSYWFGHEUMPM22MUQUJEHKJGWNWC5NQF522DE6E3NVA4MGSUYQT';
const AGENT = 'GCPQWSDGUP5XBHNPHVL2KYGULDSZXH2N5HMNIL4JBROPWMT32SH4NRRR';
const OTHER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

describe('detectRole', () => {
  it('identifies the owner', () => {
    expect(detectRole(OWNER, OWNER, AGENT)).toBe('owner');
  });
  it('identifies the agent', () => {
    expect(detectRole(AGENT, OWNER, AGENT)).toBe('agent');
  });
  it('treats any other wallet as unrecognised (observer)', () => {
    expect(detectRole(OTHER, OWNER, AGENT)).toBe('observer');
  });
  it('treats no wallet as observer', () => {
    expect(detectRole(null, OWNER, AGENT)).toBe('observer');
    expect(detectRole(undefined, OWNER, AGENT)).toBe('observer');
    expect(detectRole('', OWNER, AGENT)).toBe('observer');
  });
  it('is exact and case-sensitive (StrKeys are case-sensitive)', () => {
    expect(detectRole(OWNER.toLowerCase(), OWNER, AGENT)).toBe('observer');
  });
  it('handles unknown on-chain addresses (still loading)', () => {
    expect(detectRole(OWNER, null, null)).toBe('observer');
  });
});
