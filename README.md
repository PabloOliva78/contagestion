# ContaGestión

Aplicación de contabilidad por partida doble basada en el Plan General Contable español. Se usa desde el navegador y guarda todo en **Google Drive**: una base de datos SQLite por empresa y los documentos que se carguen.

## Funciones

- Varias empresas y ejercicios.
- Usuarios y roles por empresa.
- Plan de cuentas base ampliable con subcuentas.
- Asientos con comprobación de cuadre, modificación y eliminación.
- Diario, mayor, sumas y saldos.
- Balance de situación y cuenta de pérdidas y ganancias (formato simplificado).
- Cierre del ejercicio: regularización, cierre y apertura (reversible).
- Exportación a CSV, impresión / PDF y copias de seguridad (JSON o SQLite).
- Documentos (Excel, PDF, Word o cualquier fichero) por empresa y ejercicio.

## Organización en Drive

```
BASE DATOS SQLITE/
  Nombre de la empresa NIF/
    contagestion.sqlite
    documentos...
```

La aplicación reconoce las carpetas de empresa por una marca interna: puede moverlas, pero no saque `contagestion.sqlite` de su carpeta ni la modifique con otros programas (al guardar se reescribe entera). Las carpetas copiadas a mano no aparecen.

## Usuarios y roles

| Rol | Puede | Permiso en Drive |
| --- | --- | --- |
| Administrador | Todo, incluidos usuarios y eliminar la empresa | Propietario de la carpeta |
| Gestor | Ver y modificar, subir documentos | Editor |
| Consulta | Solo ver y descargar | Lector |

El administrador da acceso desde la pestaña **Usuarios**, que comparte la carpeta de la empresa. Los roles los hace cumplir Google Drive. Mientras la aplicación esté en modo de prueba hay que añadir además cada correo en Google Cloud (**Público → Usuarios de prueba**, máximo 100).

- Un usuario con acceso puede abrir los ficheros directamente en Drive.
- Dos personas no pueden guardar a la vez la misma empresa: la segunda recibe un aviso y debe recargar.
- Solo el propietario de un fichero puede enviarlo a la papelera. Si el administrador elimina de la lista un documento subido por un gestor, el fichero sigue en Drive.

## Permiso de Google

La aplicación pide acceso a **todo el Drive** del usuario (`https://www.googleapis.com/auth/drive`), necesario para abrir las empresas compartidas. El código solo actúa sobre las carpetas de ContaGestión. El acceso dura una hora y no se guarda. Con este permiso la aplicación no se puede publicar sin la verificación de Google: manténgala en modo de prueba.

## Configurar Google Drive (una sola vez)

1. Entre en <https://console.cloud.google.com> y cree un proyecto.
2. En **APIs y servicios → Biblioteca**, active **Google Drive API**.
3. En **Google Auth Platform**: nombre `ContaGestión`, correo de asistencia y público **Externo**. Añada los correos en **Público → Usuarios de prueba**.
4. En **Clientes → Crear cliente**, tipo **Aplicación web**. En **Orígenes autorizados de JavaScript** añada la dirección de la web sin ruta (por ejemplo, `https://pablooliva78.github.io`).
5. Copie el **ID de cliente** en `config.js`. No use ni publique el secreto de cliente.

## Uso

Abra la página publicada y pulse **Iniciar sesión con Google**. Cada cambio se sube a Drive: compruebe que arriba aparece *Guardado en Drive* antes de cerrar.

Al restaurar una copia JSON se sustituyen las empresas incluidas en ella (o se crean); las demás no se tocan.

La versión anterior guardaba todas las empresas en un solo fichero. Al conectar se separan automáticamente y el fichero antiguo se renombra a `contagestion-version-anterior.sqlite`.

## Base de datos

Tablas `empresas`, `cuentas`, `asientos`, `apuntes` (importes en céntimos), `ejercicios_cerrados`, `documentos` y `meta`.

## Desarrollo

```
node --test tests/core.test.js tests/drive.test.js
node servidor.js
```

Para probar en local con Google, añada `http://localhost:8123` a los orígenes autorizados.

Incluye [sql.js](https://github.com/sql-js/sql.js) 1.17.0 (licencia MIT, ver `vendor/sql.js-LICENSE.txt`).

## Aviso

Los informes son una ayuda de gestión. Revise la clasificación de las cuentas antes de usarlos en cuentas anuales o declaraciones oficiales.
