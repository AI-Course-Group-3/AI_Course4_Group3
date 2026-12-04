/** Prices are integer VND (CLAUDE.md); shown as "45.000 ₫". */
export const formatPrice = (price: number) => `${price.toLocaleString('vi-VN')} ₫`;
