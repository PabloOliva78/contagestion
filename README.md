# ContaGestión

Aplicación de contabilidad por partida doble basada en el Plan General Contable español. Funciona en el navegador, sin instalación ni servidor.

## Funciones

- Varias empresas y ejercicios.
- Plan de cuentas base ampliable con subcuentas.
- Asientos con comprobación de cuadre, modificación y eliminación.
- Diario, mayor, sumas y saldos.
- Balance de situación y cuenta de pérdidas y ganancias (formato simplificado).
- Cierre del ejercicio: regularización, cierre y apertura (reversible).
- Exportación a CSV, impresión / PDF y copias de seguridad en JSON.

## Uso

Abra `index.html` con el navegador, o entre en la página publicada con GitHub Pages.

## Datos

Los datos se guardan **solo en el navegador** (`localStorage`): no se envían a ningún servidor ni están en este repositorio. Cada equipo y navegador tiene los suyos. Descargue copias de seguridad con frecuencia desde *Empresas y copias*.

## Desarrollo

```
node --test tests/core.test.js
node servidor.js
```

## Aviso

Los informes son una ayuda de gestión. Revise la clasificación de las cuentas antes de usarlos en cuentas anuales o declaraciones oficiales.
