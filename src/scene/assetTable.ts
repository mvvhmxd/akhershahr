/**
 * Runtime media table. Vite bundles every model and font under `assets/` and gives each a
 * hashed URL, so the game loads its media from wherever it is hosted (dev server, GitHub Pages,
 * any static host), not from Manus storage.
 */
const files = import.meta.glob<string>('../../assets/**/*.{glb,woff2}', { eager: true, query: '?url', import: 'default' })

function url(key: string): string {
  const found = files[`../../${key}`]
  if (!found) throw new Error(`Asset not found: ${key}`)
  return found
}

export const FAMILY_MODELS = {
  mahmoud: url('assets/models/family/mahmoud.glb'),
  hanan: url('assets/models/family/hanan.glb'),
  youssef: url('assets/models/family/youssef.glb'),
  mariam: url('assets/models/family/mariam.glb'),
  teta: url('assets/models/family/teta.glb'),
}

export const HOME_MODELS = {
  sofa: url('assets/models/home/sofa.glb'),
  tablia: url('assets/models/home/tablia.glb'),
  tv: url('assets/models/home/tv.glb'),
  fridge: url('assets/models/home/fridge.glb'),
  gas: url('assets/models/home/gas_cylinder.glb'),
  cat: url('assets/models/home/cat.glb'),
}

export const STREET_MODELS = {
  building: url('assets/models/street/building.glb'),
  microbus: url('assets/models/street/microbus.glb'),
  tuktuk: url('assets/models/street/tuktuk.glb'),
}

export const FONTS = {
  display: url('assets/fonts/Lalezar-Regular.woff2'),
  body: url('assets/fonts/Cairo-Variable.woff2'),
}
