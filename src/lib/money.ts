/** Money is always whole kobo (integer). Never floats. */
export const formatNaira = (kobo: number) =>
  `₦${(kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: kobo % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function depositFor(priceKobo: number, percent: number, minKobo: number) {
  const share = Math.ceil((priceKobo * percent) / 100 / 100) * 100; // round up to a whole naira
  return Math.min(priceKobo, Math.max(share, minKobo));
}
