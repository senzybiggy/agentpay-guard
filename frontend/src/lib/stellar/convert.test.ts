import { describe, expect, it } from 'vitest';
import { formatXlm, shortAddress, stroopsToXlm, xlmToStroops } from './convert';

describe('xlmToStroops', () => {
  it('converts whole XLM', () => {
    expect(xlmToStroops('20')).toBe(200_000_000n);
    expect(xlmToStroops('0')).toBe(0n);
  });
  it('converts fractional XLM to stroop precision', () => {
    expect(xlmToStroops('5.5')).toBe(55_000_000n);
    expect(xlmToStroops('0.0000001')).toBe(1n);
    expect(xlmToStroops('1.2345678')).toBe(12_345_678n);
  });
  it('rejects invalid input', () => {
    expect(() => xlmToStroops('')).toThrow();
    expect(() => xlmToStroops('-1')).toThrow();
    expect(() => xlmToStroops('abc')).toThrow();
    expect(() => xlmToStroops('1.00000001')).toThrow(); // 8 decimals > stroop precision
  });
});

describe('stroopsToXlm / formatXlm', () => {
  it('formats exactly, trimming trailing zeros', () => {
    expect(stroopsToXlm(200_000_000n)).toBe('20');
    expect(stroopsToXlm(55_000_000n)).toBe('5.5');
    expect(stroopsToXlm(1n)).toBe('0.0000001');
    expect(stroopsToXlm(0n)).toBe('0');
  });
  it('round-trips', () => {
    for (const s of ['20', '5.5', '0.0000001', '100', '42.42']) {
      expect(stroopsToXlm(xlmToStroops(s))).toBe(s);
    }
  });
  it('formatXlm adds the unit', () => {
    expect(formatXlm(200_000_000n)).toBe('20 XLM');
  });
});

describe('shortAddress', () => {
  it('shortens long addresses', () => {
    expect(shortAddress('GAXRQYSYWFGHEUMPM22MUQUJEHKJGWNWC5NQF522DE6E3NVA4MGSUYQT')).toBe(
      'GAXR…UYQT',
    );
  });
  it('leaves short strings unchanged', () => {
    expect(shortAddress('GABC')).toBe('GABC');
  });
});
