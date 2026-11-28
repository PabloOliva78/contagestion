// Lectura de un libro grande (facturas, SII, extractos…). La copia local la gestiona la capa de datos (nube.js).
// Devuelve { data: { id, datos } | null, error }
export async function leerRegistro(db, uid, empresaId, tipo) {
  return db.from('registros').select('id,datos').eq('empresa_id', empresaId).eq('tipo', tipo).order('id').limit(1).maybeSingle();
}
