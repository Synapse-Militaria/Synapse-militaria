import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { conflicts, weapons, countries, normalizeConflict } from '../src/data/mockData.js'
import { resolvePage, pageUrl } from '../src/utils/recovery.js'
import {
  formatearFechaCortaUtc,
  formatearFechaLargaUtc,
  calcularDuracion,
  asignarCarriles,
  construirSecuenciaEventos,
  conflictosActivosEn,
  calcularEscala,
  fechaAPorcentaje,
  prepararCronologia,
} from '../src/utils/cronologia.js'

test('formateo en UTC muestra 1939-09-01 como 1 sep 1939 y 1 de septiembre de 1939 sin desfase horario', () => {
  assert.equal(formatearFechaCortaUtc('1939-09-01'), '1 sep 1939')
  assert.equal(formatearFechaCortaUtc('1939-09-01T00:00:00.000Z'), '1 sep 1939')
  assert.equal(formatearFechaLargaUtc('1939-09-01'), '1 de septiembre de 1939')
  assert.equal(formatearFechaCortaUtc('1945-09-02'), '2 sep 1945')
  assert.equal(formatearFechaLargaUtc('1945-09-02'), '2 de septiembre de 1945')
})

test('calcula la duración exacta de la Segunda Guerra Mundial (6 años y 1 día) y de la Guerra de Corea', () => {
  const sgm = conflicts.find(item => item.nombre_conflicto === 'Segunda Guerra Mundial')
  const corea = conflicts.find(item => item.nombre_conflicto === 'Guerra de Corea')

  const duracionSgm = calcularDuracion(sgm.fecha_inicio, sgm.fecha_fin)
  assert.equal(duracionSgm.texto, '6 años y 1 día')
  assert.equal(duracionSgm.anios, 6)
  assert.equal(duracionSgm.meses, 0)
  assert.equal(duracionSgm.dias, 1)
  assert.equal(duracionSgm.totalDias, 2193)

  const duracionCorea = calcularDuracion(corea.fecha_inicio, corea.fecha_fin)
  assert.equal(duracionCorea.texto, '3 años, 1 mes y 2 días')
  assert.equal(duracionCorea.anios, 3)
  assert.equal(duracionCorea.meses, 1)
  assert.equal(duracionCorea.dias, 2)
  assert.equal(duracionCorea.totalDias, 1128)
})

test('singular y plural en español para años, meses y días en calcularDuracion', () => {
  assert.equal(calcularDuracion('1950-01-01', '1951-02-02').texto, '1 año, 1 mes y 1 día')
  assert.equal(calcularDuracion('1950-01-01', '1952-03-04').texto, '2 años, 2 meses y 3 días')
  assert.equal(calcularDuracion('1967-06-05', '1967-06-06').texto, '1 día')
  assert.equal(calcularDuracion('1967-06-05', '1967-06-10').texto, '5 días')
  assert.equal(calcularDuracion('1967-06-05', '1967-07-05').texto, '1 mes')
  assert.equal(calcularDuracion('1967-06-05', '1967-06-05').texto, '0 días')
})

test('conflicto sin fecha_fin o con conflicto_finalizado false queda En curso hasta hoy', () => {
  const hoyFijo = '2026-11-28'
  const sinFechaFin = normalizeConflict({
    _id: 'c-abierto-1',
    nombre_conflicto: 'Conflicto Abierto',
    fecha_inicio: '2024-11-27',
    fecha_fin: null,
  })
  const marcadoEnCurso = {
    _id: 'c-abierto-2',
    nombre_conflicto: 'Conflicto No Finalizado',
    fecha_inicio: '2025-10-28',
    fecha_fin: '2026-01-01',
    conflicto_finalizado: false,
  }

  const { items } = asignarCarriles([sinFechaFin, marcadoEnCurso], { hoy: hoyFijo })
  assert.equal(items.length, 2)
  assert.equal(items[0].enCurso, true)
  assert.equal(items[0].finCorto, 'En curso')
  assert.equal(items[0].duracion.texto, '2 años y 1 día')

  assert.equal(items[1].enCurso, true)
  assert.equal(items[1].duracion.texto, '1 año y 1 mes')

  // Un conflicto en curso emite Inicio pero no Fin en la secuencia histórica.
  const secuencia = construirSecuenciaEventos([sinFechaFin], { hoy: hoyFijo })
  assert.deepEqual(secuencia.map(ev => ev.etiqueta), ['Inicio Conflicto Abierto'])
})

test('asigna carriles distintos cuando dos conflictos se superponen y reutiliza el mismo carril cuando no se superponen', () => {
  const muestra = [
    { _id: 'a', nombre_conflicto: 'Guerra Civil Española', fecha_inicio: '1936-07-17', fecha_fin: '1939-04-01', conflicto_finalizado: true },
    { _id: 'b', nombre_conflicto: 'Segunda Guerra Sino-Japonesa', fecha_inicio: '1937-07-07', fecha_fin: '1945-09-02', conflicto_finalizado: true },
    { _id: 'c', nombre_conflicto: 'Segunda Guerra Mundial', fecha_inicio: '1939-09-01', fecha_fin: '1945-09-02', conflicto_finalizado: true },
  ]

  const { items, totalCarriles } = asignarCarriles(muestra)
  const espana = items.find(i => i.id === 'a')
  const sinoJaponesa = items.find(i => i.id === 'b')
  const mundial = items.find(i => i.id === 'c')

  assert.equal(totalCarriles, 2)
  assert.notEqual(espana.carril, sinoJaponesa.carril, 'España y Sino-Japonesa se superponen')
  assert.notEqual(sinoJaponesa.carril, mundial.carril, 'Sino-Japonesa y SGM se superponen')
  assert.equal(espana.carril, mundial.carril, 'España terminó antes de SGM y reutiliza su carril')
})

test('secuencia de eventos ordena inicios y fines cronológicamente y pone Fin antes que Inicio el mismo día', () => {
  const muestra = [
    { _id: 'g1', nombre_conflicto: 'Guerra 1', fecha_inicio: '1910-01-01', fecha_fin: '1920-06-15', conflicto_finalizado: true },
    { _id: 'g2', nombre_conflicto: 'Guerra 2', fecha_inicio: '1914-05-10', fecha_fin: '1918-03-01', conflicto_finalizado: true },
    { _id: 'g3', nombre_conflicto: 'Guerra Empate', fecha_inicio: '1918-03-01', fecha_fin: '1919-01-01', conflicto_finalizado: true },
  ]

  const secuencia = construirSecuenciaEventos(muestra)
  assert.deepEqual(
    secuencia.map(evento => evento.etiqueta),
    [
      'Inicio Guerra 1',
      'Inicio Guerra 2',
      'Fin Guerra 2',
      'Inicio Guerra Empate',
      'Fin Guerra Empate',
      'Fin Guerra 1',
    ]
  )
})

test('conflictosActivosEn detecta los conflictos activos en 1951 (incluye Guerra de Corea) y en fechas exactas', () => {
  const activos1951 = conflictosActivosEn(conflicts, 1951).map(item => item.nombre)
  assert.ok(activos1951.includes('Guerra de Corea'))
  assert.ok(activos1951.includes('Primera Guerra de Indochina'))
  assert.ok(!activos1951.includes('Segunda Guerra Mundial'))
  assert.ok(!activos1951.includes('Guerra de Vietnam'))

  const activosSuez = conflictosActivosEn(conflicts, '1956-11-01').map(item => item.nombre)
  assert.ok(activosSuez.includes('Crisis de Suez'))
  assert.ok(activosSuez.includes('Guerra de Vietnam'))

  const escala = calcularEscala(conflicts)
  assert.equal(escala.anioInicio, 1910)
  assert.equal(escala.anioFin, 2000)
  const pctMitad = fechaAPorcentaje('1955-01-01', escala)
  assert.ok(pctMitad > 49 && pctMitad < 51)
})

test('conflictos sin fecha_inicio válida se excluyen de la línea y se listan en sinFecha', () => {
  const conInvalido = [
    ...conflicts.slice(0, 2),
    { _id: 'sin-1', nombre_conflicto: 'Conflicto Sin Fecha', fecha_inicio: null, fecha_fin: null },
    { _id: 'sin-2', nombre_conflicto: 'Conflicto Fecha Inválida', fecha_inicio: 'fecha-mala', fecha_fin: '1950-01-01' },
  ]

  const cronologia = prepararCronologia(conInvalido)
  assert.equal(cronologia.items.length, 2)
  assert.equal(cronologia.sinFecha.length, 2)
  assert.deepEqual(
    cronologia.sinFecha.map(item => item.nombre),
    ['Conflicto Sin Fecha', 'Conflicto Fecha Inválida']
  )
})

test('resolvePage y pageUrl resuelven /cronologia de ida y vuelta', () => {
  assert.deepEqual(resolvePage('/cronologia'), { view: 'timeline' })
  assert.equal(pageUrl({ view: 'timeline' }), '/cronologia')
})

let viteServer
before(async () => {
  viteServer = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
})
after(async () => {
  await viteServer?.close()
})

test('render de Cronologia muestra el título, todos los conflictos del catálogo, la secuencia y la sección sin fecha', async () => {
  const { default: Cronologia } = await viteServer.ssrLoadModule('/src/pages/Cronologia.jsx')
  const conflictoSinFecha = { _id: 'sin-fecha-id', nombre_conflicto: 'Operación Sin Registro', fecha_inicio: null, fecha_fin: null }

  const html = renderToStaticMarkup(
    createElement(Cronologia, {
      navigate: () => {},
      mode: 'demo',
      conflicts: [...conflicts, conflictoSinFecha],
      weapons,
      countries,
    })
  )

  assert.ok(html.includes('Cronología de conflictos'))
  assert.ok(html.includes('Secuencia de eventos'))
  assert.ok(html.includes('Reproducir'))
  assert.ok(html.includes('Conflictos activos:'))
  assert.ok(html.includes('Ver en la Enciclopedia'))
  assert.ok(html.includes('Sin fecha registrada'))
  assert.ok(html.includes('Operación Sin Registro'))

  for (const conflicto of conflicts) {
    assert.ok(html.includes(conflicto.nombre_conflicto), `Falta conflicto: ${conflicto.nombre_conflicto}`)
    assert.ok(html.includes(`Inicio ${conflicto.nombre_conflicto}`), `Falta inicio en secuencia: ${conflicto.nombre_conflicto}`)
    assert.ok(html.includes(`Fin ${conflicto.nombre_conflicto}`), `Falta fin en secuencia: ${conflicto.nombre_conflicto}`)
  }
})

// --- Rediseño: regiones, épocas, simultaneidad, barras cortas y secuencia por década ---

const {
  REGIONES, EPOCAS, regionDeTeatro, epocaDeFecha, serieSimultaneidad, maximoSimultaneidad, maximoMismoDia,
  dimensionesBarra, duracionResumida, etiquetaCabe, agruparSecuenciaPorDecada, miniCronologia,
  ANCHO_MINIMO_CORTA_PX,
} = await import('../src/utils/cronologia.js')

const porNombre = (items, nombre) => items.find(item => item.nombre === nombre)

test('regionDeTeatro clasifica por palabras clave: Europa, Asia y Pacífico, Medio Oriente, América y Global', () => {
  assert.equal(regionDeTeatro('España').nombre, 'Europa')
  assert.equal(regionDeTeatro('China y Asia Oriental').nombre, 'Asia y Pacífico')
  assert.equal(regionDeTeatro('Península de Corea').nombre, 'Asia y Pacífico')
  assert.equal(regionDeTeatro('Egipto, península del Sinaí y canal de Suez').nombre, 'Medio Oriente y norte de África')
  assert.equal(regionDeTeatro('Kuwait, Irak, Arabia Saudita y golfo Pérsico').nombre, 'Medio Oriente y norte de África')
  assert.equal(regionDeTeatro('Islas Malvinas y Atlántico Sur').nombre, 'América')
  // Varias regiones o ninguna: Global / varias.
  assert.equal(regionDeTeatro('Europa, África, Asia y el Pacífico').nombre, 'Global / varias')
  assert.equal(regionDeTeatro('Europa, Oriente Medio y África').nombre, 'Global / varias')
  assert.equal(regionDeTeatro('').nombre, 'Global / varias')
  assert.equal(regionDeTeatro(undefined).nombre, 'Global / varias')
  assert.deepEqual(REGIONES.map(region => region.nombre), ['Europa', 'Asia y Pacífico', 'Medio Oriente y norte de África', 'América', 'Global / varias'])
  for (const region of REGIONES) assert.match(region.color, /^#[0-9a-f]{6}$/i)
})

test('serie de simultaneidad año a año con el catálogo: 1950 tiene Corea e Indochina y el máximo es 3 en 1939', () => {
  const { items, escala, serie, maximo, maximoDia } = prepararCronologia(conflicts)
  assert.equal(serie.length, escala.anioFin - escala.anioInicio)
  assert.equal(serie[0].anio, 1910)
  assert.equal(serie.at(-1).anio, 1999)
  const anio1950 = serie.find(punto => punto.anio === 1950)
  assert.equal(anio1950.cantidad, 2)
  assert.deepEqual([...anio1950.nombres].sort(), ['Guerra de Corea', 'Primera Guerra de Indochina'])
  assert.equal(serie.find(punto => punto.anio === 1925).cantidad, 0)
  assert.deepEqual(maximo, { cantidad: 3, anio: 1939 })
  assert.deepEqual(maximoSimultaneidad(serieSimultaneidad(items, escala)), maximo)
  // El mismo día nunca hubo 3: la Guerra Civil terminó antes de que empezara la Segunda Guerra Mundial.
  assert.equal(maximoDia.cantidad, 2)
  assert.equal(formatearFechaCortaUtc(new Date(maximoDia.desdeMs)), '7 jul 1937')
  assert.deepEqual(maximoMismoDia([]), { cantidad: 0, desdeMs: null })
})

test('epocaDeFecha devuelve la época de cada fecha o null fuera de ellas', () => {
  assert.equal(epocaDeFecha('1916-07-01').nombre, 'Primera Guerra Mundial')
  assert.equal(epocaDeFecha('1925-01-01').nombre, 'Entreguerras')
  assert.equal(epocaDeFecha('1939-09-01').nombre, 'Segunda Guerra Mundial')
  assert.equal(epocaDeFecha('1939-08-31').nombre, 'Entreguerras')
  assert.equal(epocaDeFecha('1962-10-22').nombre, 'Guerra Fría')
  assert.equal(epocaDeFecha('1946-06-01'), null)
  assert.equal(epocaDeFecha('1995-01-01'), null)
  assert.equal(epocaDeFecha('fecha-mala'), null)
  assert.deepEqual(EPOCAS.map(epoca => `${epoca.nombre} ${epoca.anios}`), ['Primera Guerra Mundial 1914–1918', 'Entreguerras 1918–1939', 'Segunda Guerra Mundial 1939–1945', 'Guerra Fría 1947–1991'])
})

test('las guerras de menos de 60 días tienen ancho mínimo de 10 px; las demás, su proporción con un mínimo menor', () => {
  const { items, escala } = prepararCronologia(conflicts)
  for (const nombre of ['Crisis de Suez', 'Guerra de los Seis Días']) {
    const barra = dimensionesBarra(porNombre(items, nombre), escala)
    assert.equal(barra.corta, true, nombre)
    assert.equal(barra.minimoPx, ANCHO_MINIMO_CORTA_PX)
    assert.ok(barra.anchoPct < 0.1, `${nombre} es casi invisible sin el mínimo`)
  }
  const sgm = dimensionesBarra(porNombre(items, 'Segunda Guerra Mundial'), escala)
  assert.equal(sgm.corta, false)
  assert.ok(sgm.minimoPx < ANCHO_MINIMO_CORTA_PX)
  assert.ok(sgm.anchoPct > 6 && sgm.anchoPct < 7)
  assert.equal(dimensionesBarra(porNombre(items, 'Guerra de las Malvinas'), escala).corta, false, '73 días no es una guerra corta')

  assert.equal(duracionResumida(porNombre(items, 'Primera Guerra Mundial').duracion), '4 años y 3 meses')
  assert.equal(duracionResumida(porNombre(items, 'Crisis de Suez').duracion), '9 días')
  assert.equal(duracionResumida(porNombre(items, 'Guerra de las Malvinas').duracion), '2 meses y 12 días')
  assert.equal(etiquetaCabe(60, '6 años'), true)
  assert.equal(etiquetaCabe(50, '6 años'), false)
})

test('la secuencia se agrupa por década y su texto no repite Inicio ni Fin', () => {
  const grupos = agruparSecuenciaPorDecada(construirSecuenciaEventos(conflicts))
  assert.deepEqual(grupos.map(grupo => grupo.titulo), ['Década de 1910', 'Década de 1930', 'Década de 1940', 'Década de 1950', 'Década de 1960', 'Década de 1970', 'Década de 1980', 'Década de 1990'])
  assert.equal(grupos.reduce((total, grupo) => total + grupo.eventos.length, 0), conflicts.length * 2)
  for (const evento of grupos.flatMap(grupo => grupo.eventos)) {
    assert.ok(!/^(Inicio|Fin)\b/.test(evento.texto), evento.texto)
    assert.equal(evento.texto, evento.nombre)
    assert.equal(evento.icono, evento.tipo === 'inicio' ? '●' : '◆')
    if (evento.tipo === 'fin') assert.ok(evento.detalle, `${evento.nombre} lleva su duración`)
    else assert.equal(evento.detalle, null)
  }
  const anios50 = grupos.find(grupo => grupo.decada === 1950)
  assert.deepEqual(anios50.eventos.map(evento => `${evento.icono} ${evento.texto}`), [
    '● Guerra de Corea', '◆ Guerra de Corea', '◆ Primera Guerra de Indochina', '● Guerra de Vietnam', '● Crisis de Suez', '◆ Crisis de Suez',
  ])
  assert.equal(anios50.eventos.find(evento => evento.tipo === 'fin' && evento.nombre === 'Crisis de Suez').detalle, '9 días')
})

test('miniCronologia alinea un conflicto con los que se superpusieron y sus días en común', () => {
  const { items } = prepararCronologia(conflicts)
  const corea = porNombre(items, 'Guerra de Corea')
  const mini = miniCronologia(corea, items)
  assert.deepEqual(mini.filas.map(fila => fila.nombre), ['Primera Guerra de Indochina', 'Guerra de Corea'])
  assert.equal(mini.filas.find(fila => fila.propio).nombre, 'Guerra de Corea')
  assert.equal(mini.filas[0].coincidencia.textoDias, '1128 días')
  assert.equal(mini.filas[0].inicioPct, 0)
  assert.ok(Math.abs(mini.filas[0].anchoPct - 100) < 0.001, 'Indochina abarca toda la mini escala')
  assert.equal(mini.anioInicio, 1946)
  assert.equal(mini.anioFin, 1954)
})

test('render: una fila por conflicto con su nombre completo, leyenda de regiones, 4 épocas y gráfico de simultaneidad', async () => {
  const { default: Cronologia } = await viteServer.ssrLoadModule('/src/pages/Cronologia.jsx')
  const html = renderToStaticMarkup(createElement(Cronologia, { navigate: () => {}, mode: 'demo', conflicts, weapons, countries }))
  const filas = [...html.matchAll(/<button[^>]*data-fila="[^"]+"[^>]*>/g)]
  assert.equal(filas.length, 12)
  assert.equal([...html.matchAll(/data-tarjeta="/g)].length, 12, 'una tarjeta por conflicto para el celular')
  for (const conflicto of conflicts) {
    assert.match(html, new RegExp(`<span class="block font-heading[^"]*">${conflicto.nombre_conflicto}</span>`), conflicto.nombre_conflicto)
  }
  assert.ok(!html.includes('…'), 'ningún nombre se corta con puntos suspensivos')
  assert.match(html, /aria-label="Leyenda de regiones"/)
  for (const region of REGIONES) assert.ok(html.includes(region.nombre), region.nombre)
  for (const epoca of EPOCAS) assert.ok(html.includes(`title="${epoca.nombre} (${epoca.anios})"`), epoca.nombre)
  assert.match(html, /data-grafico="simultaneidad"/)
  assert.ok(html.includes('aria-label="Guerras activas por año: máximo 3 en 1939"'))
  assert.ok(html.includes('Máximo: <strong class="text-primary">3 activas en 1939</strong>'))
  // Suez y los Seis Días se dibujan con el ancho mínimo de 10 px.
  for (const nombre of ['Crisis de Suez', 'Guerra de los Seis Días']) {
    const id = conflicts.find(conflicto => conflicto.nombre_conflicto === nombre)._id
    assert.match(html, new RegExp(`data-barra="${id}"[^>]*style="[^"]*width:max\\(10px`), nombre)
  }
  // Control pegado al gráfico: reproducir, año, guerras activas, range y velocidad.
  assert.match(html, /<input type="range" min="1914" max="1991"/)
  assert.ok(html.includes('1 guerra activa'))
  assert.match(html, /aria-label="Velocidad de reproducción"/)
  // Ya no hay miniaturas flotantes ni puntos sueltos sobre el eje.
  assert.ok(!html.includes('Seleccionar miniatura'))
  // Secuencia: la imagen del detalle aclara que es un arma del catálogo.
  assert.ok(html.includes('Arma asociada en el catálogo'))
  assert.ok(html.includes('Década de 1910'))
})
