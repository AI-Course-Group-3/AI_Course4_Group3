import { z } from 'zod';

// Helpers that mimic how Jackson bound the old request DTOs: null / "" / missing => not provided.
const blankToUndefined = (v: unknown) => (v === null || v === undefined || (typeof v === 'string' && v.trim() === '') ? undefined : v);

/** Optional string (null and missing become undefined; "" is kept, like Java Strings). */
export const optStr = z.preprocess((v) => (v === null ? undefined : v), z.string().optional());

/** Required non-blank string (@NotBlank). */
export const reqStr = (message: string) =>
  z.preprocess((v) => (v === null ? undefined : v), z.string({ required_error: message, invalid_type_error: message }).refine((s) => s.trim() !== '', { message }));

/** Optional integer (Integer field). */
export const optInt = z.preprocess(blankToUndefined, z.coerce.number().int().optional());

/** Required integer with a custom "not null" message (@NotNull Integer/Long). */
export const reqInt = (message: string) =>
  z.preprocess(blankToUndefined, z.coerce.number({ required_error: message, invalid_type_error: message }).int(message));

/** Required id (@NotNull Long). */
export const reqId = (message: string) => reqInt(message).pipe(z.number().int().positive(message));

/** Money in VND (BigDecimal in the old DTOs) rounded to whole dong. */
export const money = (requiredMessage: string, minMessage: string) =>
  z.preprocess(
    blankToUndefined,
    z.coerce
      .number({ required_error: requiredMessage, invalid_type_error: requiredMessage })
      .min(0, minMessage)
      .transform((n) => Math.round(n)),
  );

export const optMoney = z.preprocess(blankToUndefined, z.coerce.number().optional());

export const optBool = z.preprocess((v) => (v === null || v === '' ? undefined : v === 'true' ? true : v === 'false' ? false : v), z.boolean().optional());

export const pin6 = (requiredMessage: string, patternMessage: string) =>
  reqStr(requiredMessage).pipe(z.string().regex(/^\d{6}$/, patternMessage));

/** "YYYY-MM-DD" (@DateTimeFormat ISO.DATE / LocalDate). */
export const isoDate = (message: string) =>
  z.preprocess(blankToUndefined, z.string({ required_error: message, invalid_type_error: message }).regex(/^\d{4}-\d{2}-\d{2}$/, message));
export const optIsoDate = z.preprocess(blankToUndefined, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional());

export const enumOf = <T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z.preprocess(blankToUndefined, z.enum(values, { errorMap: () => ({ message }) }));
