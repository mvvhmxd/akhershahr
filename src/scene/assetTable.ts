import lock from '../../assets.lock.json'

/**
 * Runtime media table. Production loads the stable `/manus-storage/...` addresses registered in
 * `assets.lock.json`; the local dev server serves the restored files from `assets/` directly.
 */
type Lock = { assets: Record<string, { path: string }> }
const registered = (lock as Lock).assets

function url(key: string): string {
  const entry = registered[key]
  if (!entry) throw new Error(`Asset not registered: ${key}`)
  return import.meta.env.DEV ? `./${key}` : entry.path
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
