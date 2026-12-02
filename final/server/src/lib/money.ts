// Money is integer VND. The old app used BigDecimal with HALF_UP rounding; these helpers keep that behaviour.
export const roundHalfUp = (n: number) => Math.sign(n) * Math.round(Math.abs(n) + Number.EPSILON);

/** amount * percent / 100, rounded HALF_UP to whole dong. */
export const percentOf = (amount: number, percent: number) => roundHalfUp((amount * percent) / 100);

export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
