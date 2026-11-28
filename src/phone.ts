export function phoneQuery(text: string): string | null {
  const compact = text.trim().replace(/[\s.()-]/g, "");
  if (!/^\+?\d{9,15}$/.test(compact)) return null;
  const digits = compact.replace(/^\+/, "");
  if (digits.startsWith("0")) return `84${digits.slice(1)}`;
  return digits;
}
