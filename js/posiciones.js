/* Tabla de posiciones de ejemplo: LMB 2026 simulada (no son resultados oficiales).
   Logotipos de lmb.com.mx/equipos en img/lmb/. Los colores se sacaron de cada logotipo (la LMB no los publica).
   c1 = color principal, c2 = secundario. short y font: el nombre del club en el encabezado y el estilo de letra que más se parece
   al de su uniforme (clases .font-* de la app). Si se consigue el archivo original de sus letras, se pone en img/lmb/wm/<ab>.png
   y se agrega wm: true al club para usarlo en lugar del texto. */
const POS_DEMO = {
  title: 'Liga Mexicana de Beisbol 2026', note: 'Simulación con fines de demostración; no son resultados oficiales. Logotipos de lmb.com.mx.', playoff: 6,
  zones: [
    { name: 'Zona Norte', teams: [
      { ab: 'UL',  name: 'Algodoneros del Unión Laguna', short: 'Algodoneros', font: 'script', w: 42, l: 18, l10: '8-2', strk: 'G5', c1: '#661133', c2: '#d9b8c4' },
      { ab: 'MTY', name: 'Sultanes de Monterrey', short: 'Sultanes', font: 'script',        w: 39, l: 21, l10: '6-4', strk: 'G2', c1: '#112244', c2: '#8a9bbd' },
      { ab: 'JAL', name: 'Charros de Jalisco', short: 'Charros', font: 'western',           w: 37, l: 23, l10: '7-3', strk: 'P1', c1: '#114488', c2: '#d62839' },
      { ab: 'MVA', name: 'Acereros de Monclova', short: 'Acereros', font: 'college',         w: 34, l: 26, l10: '5-5', strk: 'G1', c1: '#ee1122', c2: '#aa1122' },
      { ab: 'TIJ', name: 'Toros de Tijuana', short: 'Toros', font: 'slab',             w: 32, l: 28, l10: '4-6', strk: 'P2', c1: '#111111', c2: '#d0202e' },
      { ab: 'DL',  name: 'Tecos de los Dos Laredos', short: 'Tecos', font: 'college',     w: 29, l: 31, l10: '6-4', strk: 'G3', c1: '#111133', c2: '#c8102e' },
      { ab: 'AGS', name: 'Rieleros de Aguascalientes', short: 'Rieleros', font: 'script',   w: 27, l: 33, l10: '5-5', strk: 'P1', c1: '#001144', c2: '#6b7a99' },
      { ab: 'SAL', name: 'Saraperos de Saltillo', short: 'Saraperos', font: 'brush',        w: 25, l: 35, l10: '3-7', strk: 'P4', c1: '#005555', c2: '#8fd1c8' },
      { ab: 'CHI', name: 'Dorados de Chihuahua', short: 'Dorados', font: 'western',         w: 22, l: 38, l10: '4-6', strk: 'G1', c1: '#552288', c2: '#ffdd22' },
      { ab: 'DGO', name: 'Caliente de Durango', short: 'Caliente', font: 'sansita',          w: 20, l: 40, l10: '2-8', strk: 'P3', c1: '#dd2211', c2: '#111111' },
    ] },
    { name: 'Zona Sur', teams: [
      { ab: 'MEX', name: 'Diablos Rojos del México', short: 'Diablos Rojos', font: 'lobster',     w: 44, l: 16, l10: '7-3', strk: 'G3', c1: '#dd2222', c2: '#111111' },
      { ab: 'YUC', name: 'Leones de Yucatán', short: 'Leones', font: 'bevan',            w: 38, l: 22, l10: '6-4', strk: 'P1', c1: '#114422', c2: '#ee5500' },
      { ab: 'PUE', name: 'Pericos de Puebla', short: 'Pericos', font: 'grandhotel',            w: 35, l: 25, l10: '7-3', strk: 'G4', c1: '#005533', c2: '#ffdd22' },
      { ab: 'TAB', name: 'Olmecas de Tabasco', short: 'Olmecas', font: 'slab',           w: 31, l: 29, l10: '5-5', strk: 'G1', c1: '#113388', c2: '#9fb6e0' },
      { ab: 'OAX', name: 'Guerreros de Oaxaca', short: 'Guerreros', font: 'brush',          w: 29, l: 31, l10: '4-6', strk: 'P2', c1: '#111111', c2: '#9a9a9a' },
      { ab: 'LEO', name: 'Bravos de León', short: 'Bravos', font: 'damion',               w: 27, l: 33, l10: '6-4', strk: 'G2', c1: '#003311', c2: '#5a8a6a' },
      { ab: 'CAM', name: 'Piratas de Campeche', short: 'Piratas', font: 'college',          w: 26, l: 34, l10: '5-5', strk: 'P1', c1: '#111111', c2: '#ee0011' },
      { ab: 'VER', name: 'El Águila de Veracruz', short: 'El Águila', font: 'dafoe',        w: 24, l: 36, l10: '3-7', strk: 'P2', c1: '#ff1133', c2: '#8c0a1e' },
      { ab: 'QR',  name: 'Tigres de Quintana Roo', short: 'Tigres', font: 'bevan',       w: 21, l: 39, l10: '4-6', strk: 'G1', c1: '#001133', c2: '#ee5511' },
      { ab: 'QRO', name: 'Conspiradores de Querétaro', short: 'Conspiradores', font: 'modern',   w: 18, l: 42, l10: '2-8', strk: 'P5', c1: '#111111', c2: '#6b3fa0' },
    ] },
  ],
};
