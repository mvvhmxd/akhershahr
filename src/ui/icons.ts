/**
 * Self-drawn flat icons (48×48). Every card in the content tables names one of these.
 * Palette: ink #2b2622, paper #f4efe6, concrete #cfc6b6, money green #13a35a, orange #e8833a,
 * blue #3b7dd8, red #d64545, yellow #f2c14e.
 */
const INK = '#2b2622'
const P = { paper: '#f4efe6', concrete: '#cfc6b6', green: '#13a35a', orange: '#e8833a', blue: '#3b7dd8', red: '#d64545', yellow: '#f2c14e', teal: '#2aa198', brown: '#8a5a3b' }
const s = `stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"`

const ICONS: Record<string, string> = {
  microbus: `<rect x="4" y="13" width="40" height="20" rx="5" fill="${P.paper}" ${s}/><rect x="4" y="25" width="40" height="5" fill="${P.blue}"/><rect x="8" y="16" width="7" height="6" rx="1" fill="#bfe0f5" ${s}/><rect x="18" y="16" width="7" height="6" rx="1" fill="#bfe0f5" ${s}/><rect x="28" y="16" width="7" height="6" rx="1" fill="#bfe0f5" ${s}/><path d="M38 16h3l2 7h-5z" fill="#bfe0f5" ${s}/><circle cx="13" cy="34" r="4" fill="${INK}"/><circle cx="35" cy="34" r="4" fill="${INK}"/>`,
  food: `<path d="M6 24h36a18 12 0 0 1-36 0z" fill="${P.orange}" ${s}/><path d="M14 24c0-5 4-8 10-8s10 3 10 8" fill="${P.yellow}" ${s}/><path d="M18 10c0 2 2 2 2 4M24 8c0 2 2 2 2 4M30 10c0 2 2 2 2 4" fill="none" ${s}/>`,
  coin: `<ellipse cx="24" cy="30" rx="15" ry="6" fill="${P.green}" ${s}/><path d="M9 24v6M39 24v6" ${s}/><ellipse cx="24" cy="24" rx="15" ry="6" fill="#4cc37f" ${s}/><path d="M24 21v6M21 24h6" ${s}/>`,
  pill: `<rect x="8" y="17" width="32" height="14" rx="7" fill="${P.paper}" ${s} transform="rotate(-30 24 24)"/><path d="M24 10.2 24 37.8" transform="rotate(-30 24 24)" ${s}/><path d="M17 17h0" /><rect x="8" y="17" width="16" height="14" rx="7" fill="${P.red}" transform="rotate(-30 24 24)" ${s}/>`,
  fever: `<rect x="20" y="6" width="8" height="26" rx="4" fill="${P.paper}" ${s}/><circle cx="24" cy="36" r="7" fill="${P.red}" ${s}/><rect x="22.5" y="16" width="3" height="18" fill="${P.red}"/><path d="M32 12h5M32 18h4M32 24h5" ${s}/>`,
  house: `<path d="M8 22 24 9l16 13v18H8z" fill="${P.concrete}" ${s}/><rect x="19" y="27" width="10" height="13" fill="${P.brown}" ${s}/><rect x="11" y="24" width="6" height="6" fill="#bfe0f5" ${s}/><rect x="31" y="24" width="6" height="6" fill="#bfe0f5" ${s}/>`,
  ration: `<rect x="5" y="12" width="38" height="25" rx="4" fill="${P.green}" ${s}/><rect x="5" y="17" width="38" height="5" fill="${INK}"/><rect x="10" y="26" width="10" height="7" rx="1.5" fill="${P.yellow}" ${s}/><path d="M25 28h12M25 32h8" stroke="${P.paper}" stroke-width="2.4" stroke-linecap="round"/>`,
  meter: `<rect x="10" y="6" width="28" height="36" rx="4" fill="${P.concrete}" ${s}/><rect x="15" y="11" width="18" height="9" rx="1.5" fill="#9be3b4" ${s}/><path d="M19 15.5h10" stroke="${INK}" stroke-width="2"/><circle cx="18" cy="27" r="2" fill="${INK}"/><circle cx="24" cy="27" r="2" fill="${INK}"/><circle cx="30" cy="27" r="2" fill="${INK}"/><circle cx="18" cy="33" r="2" fill="${INK}"/><circle cx="24" cy="33" r="2" fill="${INK}"/><circle cx="30" cy="33" r="2" fill="${P.red}"/>`,
  bolt: `<path d="M27 4 11 27h11l-3 17 18-25H26z" fill="${P.yellow}" ${s}/>`,
  gas: `<path d="M16 12h16v-4H16z" fill="${P.concrete}" ${s}/><rect x="11" y="12" width="26" height="30" rx="9" fill="${P.blue}" ${s}/><path d="M11 24h26M11 31h26" stroke="${P.paper}" stroke-width="2.4"/>`,
  school: `<path d="M4 18 24 9l20 9-20 9z" fill="${P.blue}" ${s}/><path d="M12 22v10c4 4 20 4 24 0V22" fill="none" ${s}/><path d="M42 19v10" ${s}/>`,
  book: `<path d="M6 11c6-2 12-2 18 2v26c-6-4-12-4-18-2z" fill="${P.paper}" ${s}/><path d="M42 11c-6-2-12-2-18 2v26c6-4 12-4 18-2z" fill="${P.orange}" ${s}/>`,
  notebook: `<rect x="10" y="6" width="28" height="36" rx="3" fill="${P.yellow}" ${s}/><path d="M16 15h16M16 21h16M16 27h10" ${s}/><path d="M10 12h-3M10 20h-3M10 28h-3M10 36h-3" ${s}/>`,
  briefcase: `<rect x="5" y="15" width="38" height="25" rx="4" fill="${P.brown}" ${s}/><path d="M18 15v-4h12v4" fill="none" ${s}/><path d="M5 25h38" ${s}/><rect x="21" y="22" width="6" height="6" rx="1" fill="${P.yellow}" ${s}/>`,
  phone: `<rect x="14" y="4" width="20" height="40" rx="4" fill="${INK}"/><rect x="17" y="9" width="14" height="27" rx="1.5" fill="#bfe0f5"/><path d="M19 13l9 14M28 13l-6 9" stroke="${P.paper}" stroke-width="1.6"/><circle cx="24" cy="40" r="1.6" fill="${P.paper}"/>`,
  people: `<circle cx="17" cy="16" r="6" fill="${P.orange}" ${s}/><circle cx="32" cy="18" r="5" fill="${P.teal}" ${s}/><path d="M6 40c0-8 5-13 11-13s11 5 11 13z" fill="${P.orange}" ${s}/><path d="M24 40c1-7 4-11 8-11s9 4 9 11z" fill="${P.teal}" ${s}/>`,
  water: `<path d="M24 5c7 10 13 17 13 24a13 13 0 0 1-26 0c0-7 6-14 13-24z" fill="${P.blue}" ${s}/><path d="M18 30a6 6 0 0 0 6 6" stroke="${P.paper}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
  heart: `<path d="M24 40S7 30 7 18a8.5 8.5 0 0 1 17-2 8.5 8.5 0 0 1 17 2c0 12-17 22-17 22z" fill="${P.red}" ${s}/>`,
  wifi: `<path d="M6 18a26 26 0 0 1 36 0M12 25a17 17 0 0 1 24 0M18 32a8 8 0 0 1 12 0" fill="none" ${s}/><circle cx="24" cy="38" r="3" fill="${INK}"/>`,
  tv: `<rect x="6" y="11" width="36" height="25" rx="4" fill="${P.concrete}" ${s}/><rect x="10" y="15" width="22" height="17" rx="2" fill="${P.teal}" ${s}/><circle cx="37" cy="19" r="1.8" fill="${INK}"/><circle cx="37" cy="26" r="1.8" fill="${INK}"/><path d="M18 11 13 5M30 11l5-6M14 36l-2 5M34 36l2 5" ${s}/>`,
  ball: `<circle cx="24" cy="24" r="17" fill="${P.paper}" ${s}/><path d="M24 15l7 5-3 8h-8l-3-8z" fill="${INK}"/><path d="M24 7v8M31 20l9-3M28 28l5 8M20 28l-5 8M17 20l-9-3" ${s}/>`,
  boat: `<path d="M6 32h36l-5 8H11z" fill="${P.brown}" ${s}/><path d="M24 6v26M24 8l14 20H24z" fill="${P.paper}" ${s}/><path d="M4 42c4 2 6 2 10 0s6-2 10 0 6 2 10 0 6-2 10 0" fill="none" stroke="${P.blue}" stroke-width="2.4" stroke-linecap="round"/>`,
  cake: `<rect x="9" y="22" width="30" height="18" rx="3" fill="#f6b6c8" ${s}/><path d="M9 30c5 3 10-3 15 0s10 3 15 0" fill="none" ${s}/><path d="M24 12v10" ${s}/><path d="M24 6c2 2 2 4 0 6-2-2-2-4 0-6z" fill="${P.orange}"/>`,
  clock: `<circle cx="24" cy="24" r="17" fill="${P.paper}" ${s}/><path d="M24 13v11l7 5" ${s}/>`,
  fuel: `<rect x="8" y="9" width="20" height="32" rx="3" fill="${P.red}" ${s}/><rect x="12" y="13" width="12" height="9" rx="1.5" fill="${P.paper}" ${s}/><path d="M28 18h5l4 5v12a3 3 0 0 1-6 0v-6h-3" fill="none" ${s}/>`,
  shirt: `<path d="M16 7l-10 7 5 7 4-3v22h18V18l4 3 5-7-10-7c-1 3-4 5-8 5s-7-2-8-5z" fill="${P.paper}" ${s}/><path d="M22 18h4" ${s}/>`,
  shoe: `<path d="M5 30c0-6 3-15 6-17l6 6c4 2 9 3 14 4 7 1 12 4 12 9v4H5z" fill="${P.brown}" ${s}/><path d="M5 34h38" ${s}/><path d="M15 21l3-3M19 24l3-3" ${s}/>`,
  washer: `<rect x="9" y="6" width="30" height="36" rx="4" fill="${P.paper}" ${s}/><path d="M9 14h30" ${s}/><circle cx="24" cy="28" r="9" fill="#bfe0f5" ${s}/><circle cx="15" cy="10" r="1.6" fill="${INK}"/><circle cx="20" cy="10" r="1.6" fill="${INK}"/>`,
  wedding: `<circle cx="18" cy="28" r="10" fill="none" stroke="${P.yellow}" stroke-width="4"/><circle cx="30" cy="28" r="10" fill="none" stroke="${P.yellow}" stroke-width="4"/><path d="M24 6l3 4-3 4-3-4z" fill="#bfe0f5" ${s}/>`,
  ring: `<circle cx="24" cy="29" r="12" fill="none" stroke="${P.yellow}" stroke-width="5"/><path d="M24 7l5 6-5 5-5-5z" fill="#bfe0f5" ${s}/>`,
  zero: `<circle cx="24" cy="24" r="17" fill="${P.concrete}" ${s}/><path d="M17 31c4-4 10-4 14 0" fill="none" ${s}/><circle cx="18" cy="20" r="2" fill="${INK}"/><circle cx="30" cy="20" r="2" fill="${INK}"/>`,
  // HUD icons
  health: `<path d="M24 40S7 30 7 18a8.5 8.5 0 0 1 17-2 8.5 8.5 0 0 1 17 2c0 12-17 22-17 22z" fill="${P.red}" ${s}/>`,
  morale: `<circle cx="24" cy="24" r="17" fill="${P.yellow}" ${s}/><path d="M16 27c4 5 12 5 16 0" fill="none" ${s}/><circle cx="18" cy="20" r="2.2" fill="${INK}"/><circle cx="30" cy="20" r="2.2" fill="${INK}"/>`,
  education: `<path d="M6 11c6-2 12-2 18 2v26c-6-4-12-4-18-2z" fill="${P.paper}" ${s}/><path d="M42 11c-6-2-12-2-18 2v26c6-4 12-4 18-2z" fill="${P.blue}" ${s}/>`,
  debt: `<rect x="10" y="6" width="28" height="36" rx="3" fill="${P.yellow}" ${s}/><path d="M16 15h16M16 21h16M16 27h10" ${s}/>`,
  sound: `<path d="M8 19h7l9-8v26l-9-8H8z" fill="${P.paper}" ${s}/><path d="M30 18a8 8 0 0 1 0 12M34 13a15 15 0 0 1 0 22" fill="none" ${s}/>`,
  mute: `<path d="M8 19h7l9-8v26l-9-8H8z" fill="${P.paper}" ${s}/><path d="M31 19l10 10M41 19 31 29" ${s}/>`,
  share: `<circle cx="34" cy="12" r="5" fill="${P.green}" ${s}/><circle cx="14" cy="24" r="5" fill="${P.green}" ${s}/><circle cx="34" cy="36" r="5" fill="${P.green}" ${s}/><path d="M18.5 21.5l11-6.5M18.5 26.5l11 6.5" ${s}/>`,
  sun: `<circle cx="24" cy="24" r="9" fill="${P.yellow}" ${s}/><path d="M24 5v5M24 38v5M5 24h5M38 24h5M10.5 10.5l3.5 3.5M34 34l3.5 3.5M10.5 37.5l3.5-3.5M34 14l3.5-3.5" ${s}/>`,
  moon: `<path d="M30 6a18 18 0 1 0 12 26A14 14 0 0 1 30 6z" fill="${P.yellow}" ${s}/>`,
}

/** Returns an inline SVG for an icon name; unknown names fall back to the coin. */
export function icon(name: string, size = 48, label = ''): string {
  const body = ICONS[name] ?? ICONS.coin
  const a11y = label ? `role="img" aria-label="${label.replace(/"/g, '')}"` : 'aria-hidden="true"'
  return `<svg class="ico" viewBox="0 0 48 48" width="${size}" height="${size}" ${a11y}>${body}</svg>`
}

export const ICON_NAMES = Object.keys(ICONS)
