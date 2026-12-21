// Al pasar el mouse (o el foco) por una carta con folio, resalta sus hermanas de la misma transacción.
let current: string | null = null;

function apply(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.carta.hermana').forEach((el) => el.classList.remove('hermana'));
  if (!current) return;
  const hermanas = root.querySelectorAll<HTMLElement>(`.carta[data-tx="${CSS.escape(current)}"]`);
  if (hermanas.length < 2) return; // sola en la mano: no hay a quién resaltar
  hermanas.forEach((el) => el.classList.add('hermana'));
}

function set(root: HTMLElement, tx: string | null): void {
  if (tx === current) return;
  current = tx;
  apply(root);
}

export function installSiblingHighlight(root: HTMLElement): void {
  const txOf = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('.carta[data-tx]')?.dataset.tx ?? null;
  root.addEventListener('mouseover', (e) => set(root, txOf(e)));
  root.addEventListener('mouseleave', () => set(root, null));
  root.addEventListener('focusin', (e) => set(root, txOf(e)));
  root.addEventListener('focusout', () => set(root, null));
}

/** Llamar después de cada render: el DOM nuevo no trae las clases. */
export function reapplySiblingHighlight(root: HTMLElement): void {
  apply(root);
}
