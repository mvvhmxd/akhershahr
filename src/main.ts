import './styles/main.css'
import { Audio } from './engine/audio'
import { GameLoop } from './engine/loop'
import { createHook, install, manual } from './hook'
import { FONTS } from './scene/assetTable'
import type { Situations } from './scene/situations'
import { App } from './ui/app'
import { t } from './ui/strings'

const boot = document.getElementById('boot')!
const bar = boot.querySelector<HTMLElement>('.boot-bar i')!
const retry = boot.querySelector<HTMLButtonElement>('button')!
retry.addEventListener('click', () => location.reload())
const progress = (p: number) => { bar.style.width = `${Math.round(10 + p * 90)}%` }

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
  try {
    const [{ Renderer, suggestQuality }, { Apartment }, { Situations }] = await Promise.all([import('./engine/renderer'), import('./scene/apartment'), import('./scene/situations')])
    progress(0.9)
    const canvas = document.querySelector<HTMLCanvasElement>('#game')!
    const renderer = new Renderer(canvas, suggestQuality())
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
    frame: (seconds, draw) => {
      app.frame(seconds)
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
  boot.querySelector('p')!.textContent = `${String((err as Error)?.message ?? err).replace(/[<>&]/g, '')}`
})
