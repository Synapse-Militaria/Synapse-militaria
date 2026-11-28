// Historia militar de los 8 países del mapa y su papel en cada conflicto donde se usaron sus armas
// del catálogo. Se incorpora a `countries` en mockData.js por codigo_iso, así lo usan el modo
// demostración, el seed y la migración backend/scripts/migrarHistoria.js.
// Textos neutrales y verificables en las fuentes indicadas (Wikipedia en español).

const evento = sufijo => `6713f1a0c9d8e20015a4b${sufijo}`
const wiki = titulo => ({
  titulo: `Wikipedia: ${titulo}`,
  url: `https://es.wikipedia.org/wiki/${encodeURIComponent(titulo.replaceAll(' ', '_'))}`,
})

// Artículos de los conflictos del catálogo (títulos canónicos de Wikipedia en español).
const FUENTES_CONFLICTOS = {
  201: 'Segunda Guerra Mundial',
  202: 'Guerra de Corea',
  203: 'Guerra de Vietnam',
  204: 'Guerra de Afganistán (1978-1989)',
  205: 'Primera Guerra Mundial',
  206: 'Guerra civil española',
  207: 'Segunda guerra sino-japonesa',
  208: 'Guerra de Indochina',
  209: 'Guerra del Sinaí',
  210: 'Guerra de los Seis Días',
  211: 'Guerra de las Malvinas',
  212: 'Guerra del Golfo',
}

// Las fuentes son el artículo del país y el de cada conflicto donde tiene un papel registrado.
function expediente(articuloPais, historia, papeles) {
  return {
    historia,
    papel_conflictos: papeles.map(([sufijo, papel]) => ({ id_evento: evento(sufijo), papel })),
    fuentes: [wiki(articuloPais), ...papeles.map(([sufijo]) => wiki(FUENTES_CONFLICTOS[sufijo]))],
  }
}

export const historiaPaises = {
  US: expediente('Estados Unidos',
    'Estados Unidos proclamó su independencia del Reino Unido en 1776 y la consolidó en la guerra que terminó en 1783. En el siglo XIX libró la guerra contra México (1846–1848) y la Guerra de Secesión (1861–1865). Entró en la Primera Guerra Mundial en 1917 y en la Segunda en diciembre de 1941, tras el ataque japonés a Pearl Harbor; su industria fue una de las principales proveedoras de material de los Aliados. Después de 1945 fue una de las dos superpotencias de la Guerra Fría: aportó la mayor parte de las tropas de la ONU en Corea, intervino en Vietnam y encabezó la coalición de la Guerra del Golfo en 1991. Sus armas del catálogo abarcan de 1911 a 1967.',
    [
      ['205', 'Entró en la guerra en abril de 1917 del lado de la Entente y contra Alemania. La Fuerza Expedicionaria Estadounidense combatió en el frente occidental durante 1918.'],
      ['201', 'Combatió como uno de los Aliados desde diciembre de 1941 contra Alemania, Italia y Japón, en Europa, el norte de África y el Pacífico. Antes y durante la guerra suministró material a otros Aliados mediante la Ley de Préstamo y Arriendo.'],
      ['208', 'No combatió; apoyó a Francia contra el Viet Minh con armamento, equipo y financiamiento, y hacia 1954 pagaba cerca del 80 % del costo de la guerra para Francia.'],
      ['202', 'Combatió en el bando de Corea del Sur y aportó la mayor parte de las tropas extranjeras del Mando de las Naciones Unidas, frente a Corea del Norte y China.'],
      ['203', 'Apoyó a Vietnam del Sur primero con asesores militares y, desde 1965, con tropas de combate en gran escala contra Vietnam del Norte y el Viet Cong. Retiró sus fuerzas tras los Acuerdos de París de 1973.'],
      ['212', 'Encabezó la coalición internacional que, con autorización del Consejo de Seguridad de la ONU, expulsó a las fuerzas iraquíes de Kuwait en 1991.'],
    ]),

  SU: expediente('Unión Soviética',
    'La Unión Soviética se fundó en 1922, tras la Revolución rusa y la guerra civil, y se disolvió en 1991. En 1939 firmó un pacto de no agresión con Alemania y ocupó el este de Polonia; en junio de 1941 fue invadida por Alemania y el Ejército Rojo sostuvo el frente oriental hasta la toma de Berlín en 1945. Durante la Guerra Fría fue la principal rival de Estados Unidos, encabezó el Pacto de Varsovia desde 1955 y suministró armas y asesores a gobiernos y movimientos afines en Asia, África y Oriente Medio. Entre 1979 y 1989 intervino militarmente en Afganistán. Sus armas del catálogo abarcan de 1930 a 1949.',
    [
      ['206', 'No envió un ejército regular, pero fue la principal fuente extranjera de armamento de la República y le envió asesores militares, pilotos y tanquistas. Alemania e Italia apoyaron al bando sublevado.'],
      ['201', 'En 1939 ocupó el este de Polonia tras su pacto con Alemania. Desde la invasión alemana de junio de 1941 combatió con los Aliados y sostuvo el frente oriental hasta la toma de Berlín; en agosto de 1945 declaró la guerra a Japón.'],
      ['202', 'No combatió de forma oficial; suministró armamento, tanques y asesores a Corea del Norte y a China, y pilotos soviéticos combatieron en el aire de forma encubierta.'],
      ['203', 'No combatió; fue, junto con China, uno de los principales proveedores de armamento, equipo y asesores de Vietnam del Norte.'],
      ['204', 'Intervino militarmente en diciembre de 1979 en apoyo del gobierno comunista afgano y combatió contra los muyahidines, que recibían ayuda de Estados Unidos, Pakistán y otros países. Retiró sus tropas en febrero de 1989.'],
    ]),

  DE: expediente('Alemania',
    'El Imperio alemán se formó en 1871, tras la guerra franco-prusiana. En la Primera Guerra Mundial fue la principal potencia de los Imperios Centrales y resultó derrotado en 1918; el Tratado de Versalles redujo su ejército. El régimen nacionalsocialista, en el poder desde 1933, lo rearmó e invadió Polonia en septiembre de 1939, lo que dio inicio a la Segunda Guerra Mundial en Europa. Alemania ocupó gran parte del continente hasta su rendición incondicional en mayo de 1945. Después quedó dividida en dos Estados, que se reunificaron en 1990. Sus armas del catálogo abarcan de 1908 a 1944.',
    [
      ['205', 'Combatió como la principal potencia de los Imperios Centrales, junto a Austria-Hungría, el Imperio otomano y Bulgaria, en los frentes occidental y oriental. Firmó el armisticio en noviembre de 1918.'],
      ['201', 'Inició la guerra en Europa al invadir Polonia en 1939 y fue la principal potencia del Eje, junto a Italia y Japón. Ocupó gran parte de Europa hasta su rendición en mayo de 1945.'],
    ]),

  GB: expediente('Reino Unido',
    'El Reino Unido de Gran Bretaña e Irlanda se formó en 1801 y durante el siglo XIX construyó el mayor imperio colonial de su época, sostenido por la Marina Real. Combatió en las dos guerras mundiales desde su comienzo, junto a fuerzas de su imperio y de los dominios de la Commonwealth. En 1940 resistió la ofensiva aérea alemana en la Batalla de Inglaterra. Después de 1945 participó en la Guerra de Corea como parte de las fuerzas de la ONU, en la Crisis de Suez de 1956 y en la Guerra de las Malvinas de 1982. Es miembro fundador de la OTAN. Sus armas del catálogo abarcan de 1907 a 1943.',
    [
      ['205', 'Combatió desde agosto de 1914 como una de las principales potencias de la Entente, junto a Francia y Rusia, con tropas de todo su imperio en el frente occidental, Galípoli y Oriente Medio.'],
      ['201', 'Combatió como uno de los Aliados desde septiembre de 1939, cuando declaró la guerra a Alemania tras la invasión de Polonia, y luchó en Europa, el norte de África y Asia con fuerzas de la Commonwealth.'],
      ['202', 'Combatió en el bando de Corea del Sur dentro del Mando de las Naciones Unidas; sus tropas formaron, con las de otros países de la Commonwealth, la 1.ª División de la Commonwealth.'],
    ]),

  FR: expediente('Francia',
    'Tras su derrota frente a Prusia en 1870–1871, Francia reorganizó su ejército durante la Tercera República. En la Primera Guerra Mundial combatió como una de las principales potencias de la Entente, y buena parte del frente occidental atravesó su territorio. En junio de 1940 fue derrotada por Alemania y ocupada en parte, y desde 1942 en su totalidad, mientras la Francia Libre de Charles de Gaulle seguía combatiendo junto a los Aliados. Después de 1945 libró guerras coloniales en Indochina (1946–1954) y Argelia (1954–1962), participó en la Crisis de Suez de 1956 y fue miembro fundador de la OTAN. Sus armas del catálogo abarcan de 1897 a 1936.',
    [
      ['205', 'Combatió como una de las principales potencias de la Entente; gran parte del frente occidental, incluidas las batallas del Marne y de Verdún, se libró en su territorio.'],
      ['201', 'Declaró la guerra a Alemania en septiembre de 1939 y fue derrotada en junio de 1940. Mientras el régimen de Vichy colaboraba con la ocupación alemana, la Francia Libre siguió combatiendo junto a los Aliados.'],
      ['208', 'Combatió contra el Viet Minh para mantener su dominio colonial en Indochina, con fuerzas de la Unión Francesa y apoyo material de Estados Unidos. La derrota de Dien Bien Phu llevó a los Acuerdos de Ginebra de 1954.'],
    ]),

  BE: expediente('Bélgica',
    'Bélgica se independizó de los Países Bajos en 1830, y en 1839 las potencias europeas garantizaron su neutralidad. Alemania la invadió en 1914 y de nuevo en 1940, y en ambas guerras mundiales ocupó casi todo su territorio. Después de 1945 abandonó la neutralidad, fue miembro fundador de la OTAN en 1949 y envió un cuerpo de voluntarios a la Guerra de Corea bajo el mando de la ONU. Su industria de armamento, encabezada por la Fabrique Nationale de Herstal, fundada en 1889, desarrolló el fusil FN FAL, que fue adoptado por decenas de países durante la Guerra Fría. Su arma del catálogo es de 1953.',
    [
      ['210', 'No combatió; las fuerzas israelíes usaron el FN FAL, un fusil de diseño belga que Israel también llegó a fabricar.'],
      ['211', 'No combatió; los fusiles de ambos ejércitos derivaban del FN FAL belga: Argentina fabricaba el FAL bajo licencia y el Reino Unido usaba el L1A1, una versión adaptada del mismo diseño.'],
    ]),

  JP: expediente('Japón',
    'Tras la Restauración Meiji de 1868, Japón modernizó su ejército y su armada siguiendo modelos europeos. Venció a China en 1895 y a Rusia en 1905, se anexionó Corea en 1910 y combatió del lado de los Aliados en la Primera Guerra Mundial. En 1931 ocupó Manchuria y en 1937 inició una guerra a gran escala contra China. En diciembre de 1941 atacó Pearl Harbor y territorios británicos y estadounidenses en Asia, y combatió en el Pacífico hasta su rendición en septiembre de 1945, tras los bombardeos atómicos de Hiroshima y Nagasaki. Su constitución de 1947 renunció a la guerra como medio para resolver conflictos internacionales. Su arma del catálogo es de 1939.',
    [
      ['207', 'Inició la guerra a gran escala en julio de 1937, tras el incidente del puente de Marco Polo, e invadió y ocupó amplias zonas del este de China, frente a las fuerzas nacionalistas y comunistas chinas.'],
      ['201', 'Combatió como potencia del Eje junto a Alemania e Italia. Desde diciembre de 1941 luchó contra Estados Unidos, el Reino Unido y otros Aliados en Asia y el Pacífico, hasta su rendición en septiembre de 1945.'],
    ]),

  IL: expediente('Israel',
    'El Estado de Israel se proclamó en mayo de 1948 y de inmediato combatió en la guerra árabe-israelí de ese año, que terminó con armisticios firmados en 1949. Sus fuerzas armadas, las Fuerzas de Defensa de Israel, se crearon el 26 de mayo de 1948 y se basan en el servicio militar obligatorio y en una amplia reserva. En 1956 invadió la península del Sinaí en coordinación con el Reino Unido y Francia, y en la Guerra de los Seis Días de 1967 ocupó el Sinaí, Gaza, Cisjordania, Jerusalén Este y los altos del Golán. Desarrolló su propia industria de armamento, de la que surgió el subfusil Uzi. Su arma del catálogo es de 1954.',
    [
      ['209', 'Invadió la península del Sinaí en octubre de 1956, en coordinación secreta con el Reino Unido y Francia, y combatió contra Egipto. Se retiró en marzo de 1957 bajo la presión de Estados Unidos y la Unión Soviética.'],
      ['210', 'Combatió contra Egipto, Jordania y Siria en junio de 1967 y ocupó la península del Sinaí, la Franja de Gaza, Cisjordania, Jerusalén Este y los altos del Golán.'],
    ]),
}

// Agrega la historia a un país del catálogo por su codigo_iso, sin pisar datos que ya traiga.
export function conHistoria(pais) {
  const datos = historiaPaises[String(pais?.codigo_iso ?? '').toUpperCase()]
  if (!datos) return pais
  return {
    ...pais,
    historia: pais.historia ?? datos.historia,
    papel_conflictos: pais.papel_conflictos ?? datos.papel_conflictos,
    fuentes: pais.fuentes ?? datos.fuentes,
  }
}
