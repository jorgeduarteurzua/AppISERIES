import { parametroDe } from '../tablas/modelo';
import type { CampoTabla } from '../tablas/modelo';
import { nombreSinBiblioteca } from './modelo';

/** De qué archivo y campo toma su definición un campo de una tabla (REFFLD), o null. */
export function archivoDeReferenciaTabla(c: CampoTabla): { campo: string; archivo: string } | null {
  const p = parametroDe(c.keywords, 'REFFLD');
  if (!p) return null;
  const [campo, archivo] = p.trim().split(/\s+/);
  if (!campo || !archivo || archivo === '*SRC') return null;
  return { campo: nombreSinBiblioteca(campo), archivo: nombreSinBiblioteca(archivo) };
}
