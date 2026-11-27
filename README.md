# ContaGestión

Aplicación de contabilidad por partida doble basada en el Plan General Contable español. Se usa desde el navegador y guarda todo en la carpeta **BASE DATOS SQLITE** de su Google Drive: la base de datos `contagestion.sqlite` y los documentos que se carguen.

## Funciones

- Varias empresas y ejercicios.
- Plan de cuentas base ampliable con subcuentas.
- Asientos con comprobación de cuadre, modificación y eliminación.
- Diario, mayor, sumas y saldos.
- Balance de situación y cuenta de pérdidas y ganancias (formato simplificado).
- Cierre del ejercicio: regularización, cierre y apertura (reversible).
- Exportación a CSV, impresión / PDF y copias de seguridad (JSON o SQLite).
- Documentos (Excel, PDF, Word o cualquier fichero) por empresa y ejercicio.

## Configurar Google Drive (una sola vez)

1. Entre en <https://console.cloud.google.com> con la cuenta de Google donde quiera guardar los datos y cree un proyecto (por ejemplo, `ContaGestion`).
2. En **APIs y servicios → Biblioteca**, active **Google Drive API**.
3. En **Google Auth Platform** (pantalla de consentimiento): nombre de la aplicación `ContaGestión`, su correo de asistencia y público **Externo**. Mientras esté en modo de prueba, añada su cuenta en **Público → Usuarios de prueba**.
4. En **Clientes → Crear cliente**, tipo **Aplicación web**. En **Orígenes autorizados de JavaScript** añada la dirección de la web **sin ruta** (por ejemplo, `https://pablooliva78.github.io`). No hacen falta URI de redirección.
5. Copie el **ID de cliente** (termina en `.apps.googleusercontent.com`) en `config.js`, campo `googleClientId`. No use ni publique el secreto de cliente.

## Uso

Abra la página publicada y pulse **Iniciar sesión con Google**. La primera vez se crean la carpeta `BASE DATOS SQLITE` y, dentro, `contagestion.sqlite`. Puede mover la carpeta entera, pero no cambie su nombre ni saque la base de datos de ella. No la cree a mano: la aplicación no la vería y crearía otra.

Los documentos se guardan como ficheros normales en una subcarpeta por empresa; la base de datos solo guarda su índice (nombre, ejercicio, descripción). Al eliminarlos van a la papelera de Drive. Los ficheros copiados a mano en la carpeta no aparecen en la aplicación. Al restaurar una copia antigua, los documentos subidos después dejan de figurar en la lista, aunque siguen en Drive.

- Cada cambio se sube a Drive. Compruebe que arriba aparece *Guardado en Drive* antes de cerrar.
- La sesión de Google dura una hora; después se pide volver a conectar.
- No trabaje a la vez desde dos equipos: si el fichero ha cambiado, la aplicación no lo sobrescribe y avisa.
- La aplicación solo puede ver los ficheros que ella crea (permiso `drive.file`). Un `.sqlite` subido a mano no lo verá.
- No modifique el fichero con otros programas: al guardar se reescribe entero y se perderían las tablas añadidas.

## Base de datos

Tablas `empresas`, `cuentas`, `asientos`, `apuntes` (importes en céntimos), `ejercicios_cerrados`, `documentos` y `meta`.

## Desarrollo

```
node --test tests/core.test.js tests/drive.test.js
node servidor.js
```

Para probar en local, añada `http://localhost:8123` a los orígenes autorizados.

Incluye [sql.js](https://github.com/sql-js/sql.js) 1.17.0 (licencia MIT, ver `vendor/sql.js-LICENSE.txt`).

## Aviso

Los informes son una ayuda de gestión. Revise la clasificación de las cuentas antes de usarlos en cuentas anuales o declaraciones oficiales.
