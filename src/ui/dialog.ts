// Diálogo modal reutilizable (se borra solo al cerrarse).
export function openDialog(html: string, className = ''): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.className = `dialogo ${className}`.trim();
  d.innerHTML = html;
  d.addEventListener('close', () => d.remove());
  document.body.appendChild(d);
  d.showModal();
  return d;
}
