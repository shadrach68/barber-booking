/** Accepts 0803 123 4567, 803 123 4567 or +234 803 123 4567 and returns +2348031234567. */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, "");
  const match = digits.match(/^(?:\+?234|0)?([789][01]\d{8})$/);
  return match ? `+234${match[1]}` : null;
}
