/**
 * Amount conversions between XLM (human input/display) and stroops
 * (the contract's i128 unit). 1 XLM = 10,000,000 stroops.
 *
 * All math is bigint-based; floating point is never used for amounts.
 */
export const STROOPS_PER_XLM = 10_000_000n;
const MAX_DECIMALS = 7;

/**
 * Parse an XLM amount string (e.g. "12", "12.5", "0.0000001") into stroops.
 * Throws on empty, negative, non-numeric, or more than 7 decimal places.
 */
export function xlmToStroops(input: string): bigint {
  const trimmed = input.trim();
  if (trimmed === '') throw new Error('Amount is required.');
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error('Amount must be a non-negative number.');
  }
  const [whole, frac = ''] = trimmed.split('.');
  if (frac.length > MAX_DECIMALS) {
    throw new Error('Amount supports at most 7 decimal places (1 stroop precision).');
  }
  const fracPadded = (frac + '0'.repeat(MAX_DECIMALS)).slice(0, MAX_DECIMALS);
  return BigInt(whole) * STROOPS_PER_XLM + BigInt(fracPadded || '0');
}

/** Format stroops as an exact XLM decimal string (trailing zeros trimmed). */
export function stroopsToXlm(stroops: bigint): string {
  const negative = stroops < 0n;
  const abs = negative ? -stroops : stroops;
  const whole = abs / STROOPS_PER_XLM;
  const frac = abs % STROOPS_PER_XLM;
  const fracStr = frac.toString().padStart(MAX_DECIMALS, '0').replace(/0+$/, '');
  const out = fracStr ? `${whole}.${fracStr}` : `${whole}`;
  return negative ? `-${out}` : out;
}

/** Display helper: "20 XLM" / "5.5 XLM". */
export function formatXlm(stroops: bigint): string {
  return `${stroopsToXlm(stroops)} XLM`;
}

/** Shorten a Stellar address or contract ID for display: "GAXR…UYQT". */
export function shortAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}
