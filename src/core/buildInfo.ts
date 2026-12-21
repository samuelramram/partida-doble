// Versión visible del juego: "v0.5 · a1b2c3d · 21 dic". Los datos los fija Vite al construir (vite.config.ts).

export interface BuildInfo {
  /** Versión de package.json (semver). */
  version: string;
  /** Hash del commit; vacío si se construyó fuera de git. */
  commit: string;
  /** Momento del build, ISO 8601. */
  builtAt: string;
}

export function buildLabel(info: BuildInfo): string {
  const [major = '0', minor = '0'] = info.version.split('.');
  const parts = [`v${major}.${minor}`, info.commit ? info.commit.slice(0, 7) : 'dev'];
  const date = new Date(info.builtAt);
  if (!Number.isNaN(date.getTime())) {
    parts.push(
      new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' })
        .format(date)
        .replace('.', ''),
    );
  }
  return parts.join(' · ');
}
