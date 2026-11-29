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
