export const currencyFormatter = new Intl.NumberFormat("ms-MY", {
  style: "currency",
  currency: "MYR",
  currencyDisplay: "code",
  minimumFractionDigits: 2
});

export function formatRm(value: number): string {
  return currencyFormatter.format(value || 0).replace("MYR", "RM");
}

export function formatDate(value: string): string {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getFullYear()}`;
}

export function parseCurrencyInput(value: string): number {
  const clean = value.replace(/[^\d.-]/g, "");
  const parsed = Number.parseFloat(clean);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
