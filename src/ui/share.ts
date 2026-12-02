import type { Lang, StatKey } from '../sim/types'
import { icon } from './icons'
import { money, num, t } from './strings'

export type ShareInput = {
  lang: Lang
  net: number
  seed: number
  endingTitle: string
  stats: Record<StatKey, number>
  debt: number
  url: string
}

const W = 1080
const H = 1350

function svgImage(name: string, size: number): Promise<HTMLImageElement> {
  const svg = icon(name, size).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}

/** Draws the 1080×1350 result card: "I ended the month at −1,240 EGP. Could you do better?" */
export async function drawShareCard(input: ShareInput): Promise<HTMLCanvasElement> {
  const { lang } = input
  const rtl = lang === 'ar'
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.direction = rtl ? 'rtl' : 'ltr'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  // Background: worn concrete with a fluorescent band.
  g.fillStyle = '#ebe4d6'
  g.fillRect(0, 0, W, H)
  g.fillStyle = '#8fb3a5'
  g.fillRect(0, H * 0.62, W, H * 0.38)
  g.fillStyle = '#5f8578'
  g.fillRect(0, H * 0.62 - 6, W, 8)
  g.fillStyle = 'rgba(255,255,255,0.55)'
  g.fillRect(140, 70, W - 280, 14)
  const display = rtl ? 'Lalezar, Cairo, sans-serif' : 'Cairo, sans-serif'
  g.fillStyle = '#2b2622'
  g.font = `${rtl ? 150 : 120}px ${display}`
  g.fillText(t('title', lang), W / 2, 220)
  // Headline.
  const line = t('shareLine', lang, { n: '§' })
  const [before, after] = line.split('§')
  g.font = `600 48px Cairo, sans-serif`
  g.fillText(before.trim(), W / 2, 380)
  g.font = `${rtl ? 170 : 150}px ${display}`
  g.fillStyle = input.net < 0 ? '#c8402f' : '#13a35a'
  g.fillText(money(input.net, lang, true), W / 2, 540)
  g.fillStyle = '#2b2622'
  g.font = `600 48px Cairo, sans-serif`
  g.fillText(after.trim(), W / 2, 680)
  g.font = `700 54px Cairo, sans-serif`
  g.fillStyle = '#3d3630'
  g.fillText(`«${input.endingTitle}»`, W / 2, 770)
  // Stats.
  const stats: StatKey[] = ['health', 'morale', 'education']
  const icons = await Promise.all([...stats.map(s => svgImage(s, 72)), svgImage('debt', 72), svgImage('microbus', 160)])
  const colW = W / 4
  const items: [number, string, string][] = stats.map((s, i) => [i, t(s, lang), num(input.stats[s], lang)])
  items.push([3, t('debt', lang), money(input.debt, lang)])
  for (const [i, label, value] of items) {
    const x = rtl ? W - colW * (i + 0.5) : colW * (i + 0.5)
    g.drawImage(icons[i], x - 36, 880, 72, 72)
    g.fillStyle = '#1f2a26'
    g.font = `700 52px Cairo, sans-serif`
    g.fillText(value, x, 1000)
    g.font = `500 32px Cairo, sans-serif`
    g.fillText(label, x, 1050)
  }
  g.drawImage(icons[4], rtl ? 90 : W - 250, 1120, 160, 160)
  g.fillStyle = '#1f2a26'
  g.font = `600 36px Cairo, sans-serif`
  g.fillText(t('monthNo', lang, { seed: String(input.seed) }), W / 2, 1180)
  g.font = `500 28px Cairo, sans-serif`
  g.direction = 'ltr'
  g.fillText(input.url.replace(/^https?:\/\//, ''), W / 2, 1240)
  return c
}

/** Shares the result card with the system sheet when possible; otherwise downloads it and copies the link. */
export async function shareResult(input: ShareInput): Promise<'shared' | 'saved'> {
  const canvas = await drawShareCard(input)
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  const text = `${t('shareLine', input.lang, { n: money(input.net, input.lang, true) })}`
  if (blob) {
    const file = new File([blob], `akher-elshahr-${input.seed}.png`, { type: 'image/png' })
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], text, url: input.url })
        return 'shared'
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return 'shared'
      }
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = file.name
    document.body.append(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }
  try {
    await navigator.clipboard?.writeText(`${text} ${input.url}`)
  } catch {
    // Clipboard may be blocked; the image download is enough.
  }
  return 'saved'
}
