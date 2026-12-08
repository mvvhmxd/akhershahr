import './styles/main.css'
import { Audio } from './engine/audio'
import { GameLoop } from './engine/loop'
import { createHook, install, manual } from './hook'
import { HOST_CONFIG } from './game/hostConfig'
import { FONTS } from './scene/assetTable'
import type { Building } from './scene/building'
import type { Situations } from './scene/situations'
import { App } from './ui/app'
import { t } from './ui/strings'

const boot = document.getElementById('boot')!
const page = boot.querySelector<HTMLElement>('.boot-page')!
const dayEl = boot.querySelector<HTMLElement>('.boot-day')!
const ticks = [...boot.querySelectorAll<HTMLElement>('.boot-ticks i')]
const retry = boot.querySelector<HTMLButtonElement>('button')!
retry.addEventListener('click', () => location.reload())
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
/** The boot calendar tears pages from 1 to 30 as loading moves; 15 ticks fill under it. */
const progress = (p: number) => {
  const day = Math.max(1, Math.min(30, Math.round(p * 30)))
  const text = String(day).replace(/\d/g, d => AR_DIGITS[+d])
  if (dayEl.textContent !== text) {
    dayEl.textContent = text
    page.classList.remove('flip')
    void page.offsetWidth
    page.classList.add('flip')
  }
  ticks.forEach((tk, i) => tk.classList.toggle('on', i < Math.round(p * ticks.length)))
}

/** Fonts come from the stable asset table; the game still starts with system fonts if they fail. */
async function loadFonts(): Promise<void> {
  const faces = [
    new FontFace('Lalezar', `url(${FONTS.display}) format('woff2')`, { display: 'swap' }),
    new FontFace('Cairo', `url(${FONTS.body}) format('woff2')`, { weight: '200 1000', display: 'swap' }),
  ]
  const loads = faces.map(face => face.load().then(f => { document.fonts.add(f) }).catch(err => console.warn('Font failed', err)))
  await Promise.race([Promise.all(loads), new Promise(resolve => setTimeout(resolve, 4000))])
}

async function start(): Promise<void> {
  progress(0.1)
  await loadFonts()
  progress(0.5)
  if (new URLSearchParams(location.search).get('host') === '1') {
    // Host screen (laptop/projector): its own bundle chunk, the solo and phone paths below are untouched.
    const { startHost } = await import('./ui/host')
    await startHost(progress)
    progress(1)
    boot.classList.add('done')
    window.setTimeout(() => boot.remove(), 500)
    return
  }
  const audio = new Audio()
  const app = new App(document.getElementById('ui')!, audio)
  app.onRetryLoad = () => location.reload()
  let scene: Situations | null = null
  let renderer: import('./engine/renderer').Renderer | null = null
  // The room building (families moving in) shows behind a phone's join and waiting screens. Loaded on first need.
  let building: Building | null = null
  let buildingLoading = false
  const lobbyFrame = (seconds: number, draw: boolean): boolean => {
    const lob = app.lobby
    if (!lob || !renderer) return false
    if (!building) {
      if (!buildingLoading) {
        buildingLoading = true
        const r = renderer
        void import('./scene/building').then(async ({ Building }) => {
          const b = new Building(r)
          await b.load()
          building = b
        }).catch(err => console.warn('Lobby building unavailable', err))
      }
      return false
    }
    building.setFreeRect(app.freeRect)
    for (let f = 1; f <= HOST_CONFIG.floors; f++) building.setFloor(f, lob.lit.includes(f) ? 1 : 0, { flicker: true, money: f === lob.mine })
    building.update(seconds)
    if (draw) building.render()
    return true
  }
  try {
    const [{ Renderer, suggestQuality }, { Apartment }, { Situations }] = await Promise.all([import('./engine/renderer'), import('./scene/apartment'), import('./scene/situations')])
    progress(0.9)
    const canvas = document.querySelector<HTMLCanvasElement>('#game')!
    renderer = new Renderer(canvas, suggestQuality())
    const home = new Apartment(renderer)
    home.onHonk = () => audio.play('honk')
    // The situation scenes (story 005) wrap the apartment; the UI and the loop talk to them.
    scene = new Situations(renderer, home)
    app.attachScene(scene)
    const s = scene
    void home.load((done, total) => app.setLoading(done, total, false)).then(failures => {
      if (failures.length) app.setLoading(1, 1, true)
      return s.preload()
    })
  } catch (err) {
    console.warn('3D apartment unavailable', err)
    document.body.classList.add('no-3d')
    app.setLoading(1, 1, false)
    const note = document.createElement('p')
    note.className = 'no3d-note'
    note.textContent = t('no3d', app.lang)
    document.body.append(note)
  }
  progress(1)
  boot.classList.add('done')
  window.setTimeout(() => boot.remove(), 500)

  if (import.meta.env.DEV) {
    const [{ registerGameTuning }, { tuning }] = await Promise.all([import('../scripts/manus-tuning/adapter.js'), import('./game/tuning')])
    await registerGameTuning(tuning)
  }

  const loop = new GameLoop({
    step: () => {},
    render: (_alpha, frameSeconds) => {
      app.frame(frameSeconds)
      if (lobbyFrame(frameSeconds, true)) return
      if (scene) {
        scene.update(frameSeconds)
        scene.render()
      }
    },
  })
  if (!manual) loop.start()
  install(createHook({
    screen: () => app.currentScreen,
    state: () => app.run,
    press: code => app.drive(code),
    ambience: () => ({ scene: audio.ambience.scene, playing: audio.ambience.playing, bus: audio.ambienceLevel, context: audio.ctx.state }),
    frame: (seconds, draw) => {
      app.frame(seconds)
      if (lobbyFrame(seconds, draw)) return
      if (scene) {
        scene.update(seconds)
        if (draw) scene.render()
      }
    },
  }))
  // Read-only debug hook for the smoke test.
  ;(window as unknown as { __game: unknown }).__game = { app, scene }
}

start().catch(err => {
  console.error(err)
  retry.hidden = false
  boot.querySelector('.boot-msg')!.textContent = `${String((err as Error)?.message ?? err).replace(/[<>&]/g, '')}`
})
