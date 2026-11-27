# ContaGestión

Gestión fiscal, contable y laboral en el navegador. Es la aplicación de `gestion-empresas` con los datos guardados en **Google Drive** (ficheros SQLite) en lugar de en Supabase. La web anterior es independiente y no comparte datos con esta.

## Dónde se guardan los datos

```
BASE DATOS SQLITE/
  comun.sqlite                 leyes y lista de avisos
  <empresa>/
    datos.sqlite               ficha, obligaciones, conciliaciones, registros e historial
    libro-<id>.sqlite          un fichero por libro grande (IVA, SII, extractos, Intrastat)
    documentos cargados
```

Cada cambio se sube a Drive en segundo plano: antes de cerrar, compruebe que aparece **Guardado en Drive**. No modifique estos ficheros con otros programas.

## Traer los datos de la web anterior

1. En la web anterior: **Administración → Copia de seguridad**, marque la casilla de incluir PDF y Excel y descargue el ZIP.
2. En esta web: la misma pestaña, **Importar una copia**, elija el ZIP.
3. Recargue la página. Vuelva a cargar las leyes en el bloque de Exenciones y leyes.

## Usuarios

Se gestionan en **Administración → Usuarios y roles**: comparte la carpeta de cada empresa (Gestor = editor, Consulta = lector). Solo se puede dar acceso a empresas propias. Mientras la aplicación esté en prueba hay que añadir cada correo en Google Cloud (**Público → Usuarios de prueba**).

## Diferencias con la web anterior

- Se entra con la cuenta de Google.
- Los roles son los permisos de Drive: quien tiene acceso puede abrir los ficheros directamente.
- Dos personas no pueden guardar a la vez la misma empresa: la segunda recibe un aviso y debe recargar.
- El historial de cambios conserva los últimos 500 por empresa.
- El correo semanal de plazos no se envía (necesita un servidor).
- La recogida automática de D365 no borra los PDF de la carpeta, y hay que volver a elegir la carpeta.
- Al abrir se descargan los datos de todas las empresas (los libros grandes, solo al consultarlos).

## Acceso de Google

Se pide permiso sobre todo el Drive del usuario, necesario para abrir empresas compartidas. El identificador de cliente está en `ajustes.js`. No publique nunca un secreto de cliente.

## Desarrollo

La capa de datos está en `nube.js`: imita la interfaz de Supabase que usa la aplicación.

```
node --test tests/nube.test.js
```

Incluye [sql.js](https://github.com/sql-js/sql.js) 1.17.0 (licencia MIT, ver `vendor/sql.js-LICENSE.txt`).
