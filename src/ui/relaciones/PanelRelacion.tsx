import { useMemo, useState } from 'react';
import { camposPorNombre } from '@core/relaciones/clasificar';
import type { Candidata, Pareja } from '@core/relaciones/diagrama';
import { OPERADORES_FILTRO } from '@core/relaciones/modelo';
import type { CatalogoTablas, FiltroRelacion, LecturaRelacion, OperadorFiltro, ParCampos } from '@core/relaciones/modelo';

interface Props {
  pareja: Pareja | null;
  catalogo: CatalogoTablas;
  /** La relación elegida ya está en las guardadas. */
  guardada: boolean;
  /** Se cambió y todavía no se guardó. */
  conCambios: boolean;
  /** Motivo del último cambio que no se pudo hacer. */
  mensaje: string | null;
  alAgregarPar: (par: ParCampos) => void;
  alQuitarPar: (indice: number) => void;
  alAgregarFiltro: (filtro: FiltroRelacion) => void;
  alQuitarFiltro: (indice: number) => void;
  /** Pasa el otro archivo a ser el padre (el que ya está leído). */
  alCambiarPadre: () => void;
  alCambiarLectura: (lectura: LecturaRelacion) => void;
  alGuardar: () => void;
  alQuitarGuardada: () => void;
  alDescartar: () => void;
  alUsar: (c: Candidata) => void;
}

const TEXTO_ACCESO = {
  llave: 'por la llave completa',
  'llave-parcial': 'por el comienzo de la llave (varios registros)',
  'sin-ruta': 'sin ruta de acceso nativa',
} as const;

/** De dónde sale una relación, dicho para el usuario. */
export function textoOrigen(c: Candidata): string {
  const r = c.relacion;
  switch (c.origen) {
    case 'trabajo':
      return 'En edición: todavía no está guardada.';
    case 'guardada':
      return 'Guardada por usted.';
    case 'programa':
      return `La usan los programas ${(c.programas ?? []).slice(0, 4).join(', ')}${(c.programas?.length ?? 0) > 4 ? ` y ${(c.programas?.length ?? 0) - 4} más` : ''}.`;
    case 'existente':
      return r.fuente === 'jfile' ? 'Unión de un lógico (JFILE).' : r.fuente === 'pfile' ? 'Un lógico y su físico (PFILE).' : 'Referencia entre campos (REFFLD).';
    default:
      return c.motivo ?? 'Sugerida por los nombres de los campos.';
  }
}

const textoPar = (p: ParCampos): string => (p.origen === p.destino ? p.origen : `${p.origen} = ${p.destino}`);
const textoFiltro = (f: FiltroRelacion, o: string, d: string): string => `${f.en === 'origen' ? o : d}.${f.campo} ${f.operador} ${f.valor}`;

/** El detalle de la relación elegida: sus pares y filtros, cómo se lee, y lo que se puede cambiar. */
export function PanelRelacion({
  pareja,
  catalogo,
  guardada,
  conCambios,
  mensaje,
  alAgregarPar,
  alQuitarPar,
  alAgregarFiltro,
  alQuitarFiltro,
  alCambiarPadre,
  alCambiarLectura,
  alGuardar,
  alQuitarGuardada,
  alDescartar,
  alUsar,
}: Props) {
  const rel = pareja?.elegida.relacion;
  const camposOrigen = useMemo(() => (rel ? [...camposPorNombre(catalogo[rel.origen], catalogo).keys()] : []), [rel, catalogo]);
  const camposDestino = useMemo(() => (rel ? [...camposPorNombre(catalogo[rel.destino], catalogo).keys()] : []), [rel, catalogo]);

  const [parOrigen, setParOrigen] = useState('');
  const [parDestino, setParDestino] = useState('');
  const [filtroEn, setFiltroEn] = useState<'origen' | 'destino'>('destino');
  const [filtroCampo, setFiltroCampo] = useState('');
  const [filtroOperador, setFiltroOperador] = useState<OperadorFiltro>('=');
  const [filtroValor, setFiltroValor] = useState('');

  if (!pareja || !rel) {
    return (
      <div className="rel-panel-vacio">
        <p>Elija una línea del diagrama para ver cómo se leen los archivos.</p>
        <p className="tenue">
          Para unir dos campos, haga clic en uno y después en el de otro archivo. Con «ver todos» se muestran los demás campos de una caja.
        </p>
      </div>
    );
  }

  const c = pareja.clasificacion;
  /** Lo elegido; sin elegir, lo que dicen las llaves. */
  const lectura: LecturaRelacion = rel.lectura ?? (c.cardinalidad === '1:1' ? 'uno' : 'varios');
  const errores = c.problemas.filter((p) => p.nivel === 'error');
  const camposFiltro = filtroEn === 'origen' ? camposOrigen : camposDestino;
  const campoFiltro = camposFiltro.includes(filtroCampo) ? filtroCampo : (camposFiltro[0] ?? '');
  const campoParOrigen = camposOrigen.includes(parOrigen) ? parOrigen : (camposOrigen[0] ?? '');
  const campoParDestino = camposDestino.includes(parDestino) ? parDestino : (camposDestino[0] ?? '');

  return (
    <div className="rel-panel">
      <h4 className="rel-panel-titulo">
        {rel.origen} <span aria-hidden="true">→</span> {rel.destino}
      </h4>
      <p className="rel-panel-resumen">
        <strong>{lectura === 'uno' ? '1:1' : '1:N'}</strong>: con {rel.origen} leído, de {rel.destino} se lee{' '}
        {lectura === 'uno' ? 'un registro' : 'cada registro que coincide'}.
        <br />
        <span className="tenue">
          Por las llaves: {c.cardinalidad}, {TEXTO_ACCESO[c.acceso]}
          {c.llaveUsada.length > 0 ? ` (${c.llaveUsada.join(', ')})` : ''}.
        </span>
      </p>
      <p className="tenue">{textoOrigen(pareja.elegida)}</p>

      {c.problemas.length > 0 && (
        <ul className="rel-problemas" aria-label="Avisos de la relación">
          {c.problemas.map((p, i) => (
            <li key={i} className={p.nivel === 'error' ? 'rel-error' : 'rel-aviso'}>
              {p.nivel === 'error' ? 'Error: ' : 'Aviso: '}
              {p.mensaje}
            </li>
          ))}
        </ul>
      )}
      {mensaje && (
        <p className="form-error" role="alert">
          {mensaje}
        </p>
      )}

      <h5>Cómo se lee</h5>
      <div className="rel-agregar rel-lectura">
        <label>
          Archivo padre (ya leído){' '}
          <select aria-label="Archivo padre" className="form-entrada" value={rel.origen} onChange={(e) => e.target.value !== rel.origen && alCambiarPadre()}>
            <option value={rel.origen}>{rel.origen}</option>
            <option value={rel.destino}>{rel.destino}</option>
          </select>
        </label>
        <label>
          De {rel.destino} se lee{' '}
          <select aria-label="Lectura del archivo hijo" className="form-entrada" value={lectura} onChange={(e) => alCambiarLectura(e.target.value as LecturaRelacion)}>
            <option value="uno">Un registro (1:1)</option>
            <option value="varios">Varios registros (1:N)</option>
          </select>
        </label>
      </div>

      <h5>Campos que se igualan</h5>
      <ul className="rel-lista" aria-label="Pares de campos">
        {rel.pares.map((p, i) => (
          <li key={`${p.origen}-${p.destino}`}>
            <span>
              {rel.origen}.{p.origen} = {rel.destino}.{p.destino}
            </span>
            <button type="button" className="boton-chico boton-secundario" aria-label={`Quitar el par ${textoPar(p)}`} disabled={rel.pares.length === 1} onClick={() => alQuitarPar(i)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="rel-agregar">
        <select aria-label={`Campo de ${rel.origen} para el par`} className="form-entrada" value={campoParOrigen} onChange={(e) => setParOrigen(e.target.value)}>
          {camposOrigen.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <span aria-hidden="true">=</span>
        <select aria-label={`Campo de ${rel.destino} para el par`} className="form-entrada" value={campoParDestino} onChange={(e) => setParDestino(e.target.value)}>
          {camposDestino.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <button type="button" className="boton-chico" onClick={() => alAgregarPar({ origen: campoParOrigen, destino: campoParDestino })}>
          Agregar par
        </button>
      </div>

      <h5>Filtros</h5>
      {(rel.filtros ?? []).length === 0 ? (
        <p className="tenue">Sin filtros: se leen todos los registros que coinciden.</p>
      ) : (
        <ul className="rel-lista" aria-label="Filtros de la relación">
          {(rel.filtros ?? []).map((f, i) => (
            <li key={`${f.en}-${f.campo}-${f.operador}-${f.valor}`}>
              <span>{textoFiltro(f, rel.origen, rel.destino)}</span>
              <button type="button" className="boton-chico boton-secundario" aria-label={`Quitar el filtro ${textoFiltro(f, rel.origen, rel.destino)}`} onClick={() => alQuitarFiltro(i)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="rel-agregar rel-agregar-filtro">
        <select aria-label="Archivo del filtro" className="form-entrada" value={filtroEn} onChange={(e) => setFiltroEn(e.target.value as 'origen' | 'destino')}>
          <option value="destino">{rel.destino}</option>
          <option value="origen">{rel.origen}</option>
        </select>
        <select aria-label="Campo del filtro" className="form-entrada" value={campoFiltro} onChange={(e) => setFiltroCampo(e.target.value)}>
          {camposFiltro.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <select aria-label="Operador del filtro" className="form-entrada rel-operador" value={filtroOperador} onChange={(e) => setFiltroOperador(e.target.value as OperadorFiltro)}>
          {OPERADORES_FILTRO.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <input aria-label="Valor del filtro" className="form-entrada" maxLength={60} placeholder="Valor" value={filtroValor} onChange={(e) => setFiltroValor(e.target.value)} />
        <button
          type="button"
          className="boton-chico"
          onClick={() => {
            alAgregarFiltro({ en: filtroEn, campo: campoFiltro, operador: filtroOperador, valor: filtroValor });
            setFiltroValor('');
          }}
        >
          Agregar filtro
        </button>
      </div>

      <div className="rel-acciones">
        <button type="button" onClick={alGuardar} disabled={errores.length > 0 || (guardada && !conCambios)} title={errores.length > 0 ? 'Corrija los errores para guardarla' : 'Guardarla para usarla en otros programas'}>
          {guardada && !conCambios ? 'Guardada' : 'Guardar relación'}
        </button>
        {conCambios && (
          <button type="button" className="boton-secundario" onClick={alDescartar}>
            Descartar cambios
          </button>
        )}
        {guardada && (
          <button type="button" className="boton-secundario" onClick={alQuitarGuardada}>
            Quitar de las guardadas
          </button>
        )}
      </div>

      {pareja.otras.length > 0 && (
        <>
          <h5>Otras relaciones entre estos archivos</h5>
          <ul className="rel-lista" aria-label="Otras relaciones">
            {pareja.otras.map((o) => (
              <li key={o.relacion.id}>
                <span>
                  {o.relacion.origen} → {o.relacion.destino}: {o.relacion.pares.map(textoPar).join(', ')}
                  {(o.relacion.filtros ?? []).length > 0 ? ' (con filtro)' : ''}
                  <small className="tenue"> {textoOrigen(o)}</small>
                </span>
                <button type="button" className="boton-chico boton-secundario" onClick={() => alUsar(o)}>
                  Usar
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
