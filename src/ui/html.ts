// Utilidades mínimas para armar HTML con plantillas.
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (ch) => ESC[ch]);
}

export function money(n: number): string {
  return `$${n}`;
}
