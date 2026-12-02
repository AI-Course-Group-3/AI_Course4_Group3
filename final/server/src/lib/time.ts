// The restaurant runs on Vietnam time (UTC+7, no daylight saving), like the old
// `spring.jackson.time-zone=Asia/Ho_Chi_Minh`. Dates are stored in UTC; these helpers
// read and format them as Vietnam wall-clock time.
export const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

/** A Date whose UTC fields show Vietnam wall-clock time. Only use with the UTC getters. */
export const shiftToVn = (d: Date) => new Date(d.getTime() + VN_OFFSET_MS);

/** LocalDateTime-style string "yyyy-MM-ddTHH:mm:ss" in Vietnam time (what Jackson produced). */
export function toLocalIso(d: Date): string {
  const v = shiftToVn(d);
  return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}T${pad(v.getUTCHours())}:${pad(
    v.getUTCMinutes(),
  )}:${pad(v.getUTCSeconds())}`;
}

/** "YYYY-MM-DD" of the Vietnam calendar day that contains `d`. */
export function vnDateString(d: Date = new Date()): string {
  const v = shiftToVn(d);
  return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
}

/** UTC instant of 00:00 Vietnam time on the given "YYYY-MM-DD". */
export function vnStartOfDay(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) - VN_OFFSET_MS);
}

/** UTC instant of 23:59:59.999 Vietnam time on the given "YYYY-MM-DD". */
export function vnEndOfDay(dateStr: string): Date {
  return new Date(vnStartOfDay(dateStr).getTime() + 24 * 60 * 60 * 1000 - 1);
}

/** Build a UTC Date from Vietnam-local "YYYY-MM-DD" and "HH:mm[:ss]". */
export function vnDateTime(dateStr: string, timeStr: string): Date {
  const [hh, mm, ss] = timeStr.split(':').map(Number);
  return new Date(vnStartOfDay(dateStr).getTime() + (((hh || 0) * 60 + (mm || 0)) * 60 + (ss || 0)) * 1000);
}

export function addDays(dateStr: string, days: number): string {
  return vnDateString(new Date(vnStartOfDay(dateStr).getTime() + days * 86_400_000 + 12 * 3_600_000));
}

/** Minutes since midnight in Vietnam time. */
export function vnMinutesOfDay(d: Date = new Date()): number {
  const v = shiftToVn(d);
  return v.getUTCHours() * 60 + v.getUTCMinutes();
}

export const fmtHHmm = (d: Date) => {
  const v = shiftToVn(d);
  return `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
};
export const fmtDDMMYYYY = (d: Date) => {
  const v = shiftToVn(d);
  return `${pad(v.getUTCDate())}/${pad(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}`;
};
export const fmtDDMM = (d: Date) => {
  const v = shiftToVn(d);
  return `${pad(v.getUTCDate())}/${pad(v.getUTCMonth() + 1)}`;
};
export const fmtHHmmDDMMYYYY = (d: Date) => `${fmtHHmm(d)} ${fmtDDMMYYYY(d)}`;
export const fmtYYYYMMDD = (d: Date) => vnDateString(d).replace(/-/g, '');
/** "dd/MM/yyyy" from a "YYYY-MM-DD" calendar string. */
export const fmtDateStr = (s: string) => {
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
};

/** Whole minutes between two instants (like ChronoUnit.MINUTES.between). */
export const minutesBetween = (from: Date, to: Date = new Date()) => Math.trunc((to.getTime() - from.getTime()) / 60000);
