// Cuadro de cuentas base (Plan General Contable, selección de uso habitual).
// El usuario puede añadir subcuentas desde la pestaña "Plan de cuentas".
(function (global) {
  const TEXTO = `
100|Capital social
102|Capital
110|Prima de emisión o asunción
112|Reserva legal
113|Reservas voluntarias
118|Aportaciones de socios o propietarios
120|Remanente
121|Resultados negativos de ejercicios anteriores
129|Resultado del ejercicio
130|Subvenciones oficiales de capital
141|Provisión para impuestos
142|Provisión para otras responsabilidades
170|Deudas a largo plazo con entidades de crédito
171|Deudas a largo plazo
173|Proveedores de inmovilizado a largo plazo
174|Acreedores por arrendamiento financiero a largo plazo
180|Fianzas recibidas a largo plazo
206|Aplicaciones informáticas
210|Terrenos y bienes naturales
211|Construcciones
212|Instalaciones técnicas
213|Maquinaria
214|Utillaje
215|Otras instalaciones
216|Mobiliario
217|Equipos para procesos de información
218|Elementos de transporte
219|Otro inmovilizado material
220|Inversiones en terrenos y bienes naturales
221|Inversiones en construcciones
250|Inversiones financieras a largo plazo en instrumentos de patrimonio
252|Créditos a largo plazo
260|Fianzas constituidas a largo plazo
280|Amortización acumulada del inmovilizado intangible
281|Amortización acumulada del inmovilizado material
282|Amortización acumulada de las inversiones inmobiliarias
291|Deterioro de valor del inmovilizado material
300|Mercaderías
310|Materias primas
320|Otros aprovisionamientos
330|Productos en curso
350|Productos terminados
390|Deterioro de valor de las mercaderías
400|Proveedores
401|Proveedores, efectos comerciales a pagar
407|Anticipos a proveedores
410|Acreedores por prestaciones de servicios
430|Clientes
431|Clientes, efectos comerciales a cobrar
436|Clientes de dudoso cobro
438|Anticipos de clientes
440|Deudores
460|Anticipos de remuneraciones
465|Remuneraciones pendientes de pago
4700|Hacienda Pública, deudora por IVA
4708|Hacienda Pública, deudora por subvenciones concedidas
4709|Hacienda Pública, deudora por devolución de impuestos
471|Organismos de la Seguridad Social, deudores
472|Hacienda Pública, IVA soportado
473|Hacienda Pública, retenciones y pagos a cuenta
4740|Activos por diferencias temporarias deducibles
4750|Hacienda Pública, acreedora por IVA
4751|Hacienda Pública, acreedora por retenciones practicadas
4752|Hacienda Pública, acreedora por impuesto sobre sociedades
476|Organismos de la Seguridad Social, acreedores
477|Hacienda Pública, IVA repercutido
479|Pasivos por diferencias temporarias imponibles
480|Gastos anticipados
485|Ingresos anticipados
490|Deterioro de valor de créditos por operaciones comerciales
520|Deudas a corto plazo con entidades de crédito
521|Deudas a corto plazo
523|Proveedores de inmovilizado a corto plazo
524|Acreedores por arrendamiento financiero a corto plazo
526|Dividendo activo a pagar
527|Intereses a corto plazo de deudas con entidades de crédito
540|Inversiones financieras a corto plazo en instrumentos de patrimonio
542|Créditos a corto plazo
548|Imposiciones a corto plazo
550|Titular de la explotación
551|Cuenta corriente con socios y administradores
555|Partidas pendientes de aplicación
560|Fianzas recibidas a corto plazo
565|Fianzas constituidas a corto plazo
570|Caja, euros
572|Bancos e instituciones de crédito c/c vista, euros
576|Inversiones a corto plazo de gran liquidez
600|Compras de mercaderías
601|Compras de materias primas
602|Compras de otros aprovisionamientos
606|Descuentos sobre compras por pronto pago
607|Trabajos realizados por otras empresas
608|Devoluciones de compras
609|Rappels por compras
610|Variación de existencias de mercaderías
611|Variación de existencias de materias primas
612|Variación de existencias de otros aprovisionamientos
621|Arrendamientos y cánones
622|Reparaciones y conservación
623|Servicios de profesionales independientes
624|Transportes
625|Primas de seguros
626|Servicios bancarios y similares
627|Publicidad, propaganda y relaciones públicas
628|Suministros
629|Otros servicios
6300|Impuesto corriente
6301|Impuesto diferido
631|Otros tributos
640|Sueldos y salarios
641|Indemnizaciones
642|Seguridad Social a cargo de la empresa
649|Otros gastos sociales
650|Pérdidas de créditos comerciales incobrables
659|Otras pérdidas en gestión corriente
662|Intereses de deudas
665|Intereses por descuento de efectos
668|Diferencias negativas de cambio
669|Otros gastos financieros
671|Pérdidas procedentes del inmovilizado material
678|Gastos excepcionales
680|Amortización del inmovilizado intangible
681|Amortización del inmovilizado material
682|Amortización de las inversiones inmobiliarias
691|Pérdidas por deterioro del inmovilizado material
694|Pérdidas por deterioro de créditos por operaciones comerciales
700|Ventas de mercaderías
701|Ventas de productos terminados
705|Prestaciones de servicios
706|Descuentos sobre ventas por pronto pago
708|Devoluciones de ventas
709|Rappels sobre ventas
710|Variación de existencias de productos en curso
712|Variación de existencias de productos terminados
730|Trabajos realizados para el inmovilizado intangible
731|Trabajos realizados para el inmovilizado material
740|Subvenciones a la explotación
746|Subvenciones de capital transferidas al resultado
752|Ingresos por arrendamientos
759|Ingresos por servicios diversos
762|Ingresos de créditos
768|Diferencias positivas de cambio
769|Otros ingresos financieros
771|Beneficios procedentes del inmovilizado material
778|Ingresos excepcionales
794|Reversión del deterioro de créditos por operaciones comerciales
`;
  const PLAN_BASE = TEXTO.trim().split('\n').map(l => {
    const [codigo, nombre] = l.split('|');
    return { codigo, nombre };
  });
  if (typeof module !== 'undefined') module.exports = PLAN_BASE;
  else global.PLAN_BASE = PLAN_BASE;
})(this);
