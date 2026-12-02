import { toLocalIso } from './time';

/**
 * JSON replacer used by Express responses and realtime events:
 * - Date -> "yyyy-MM-ddTHH:mm:ss" in Vietnam time (the old Jackson LocalDateTime format),
 * - BigInt (PayOS order codes) -> number.
 */
export function jsonReplacer(this: Record<string, unknown>, key: string, value: unknown): unknown {
  const original = this[key];
  if (original instanceof Date) return Number.isNaN(original.getTime()) ? null : toLocalIso(original);
  if (typeof value === 'bigint') return Number(value);
  return value;
}

export const toJson = (value: unknown) => JSON.stringify(value, jsonReplacer);
