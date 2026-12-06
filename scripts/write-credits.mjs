// Rewrites assets/models/CREDITS.md from scripts/scene-src/sources.json (keeps only sources still on disk).
//   node scripts/write-credits.mjs
import fs from 'node:fs'
const m = JSON.parse(fs.readFileSync('scripts/scene-src/sources.json'))
const out = {}
for (const k of Object.keys(m)) if (fs.existsSync(`scripts/scene-src/${k}.glb`)) out[k] = m[k]
fs.writeFileSync('scripts/scene-src/sources.json', JSON.stringify(out, null, 1))
const rows = Object.entries(out).map(([k, v]) => `| \`scripts/scene-src/${k}.glb\` | ${v.title} | ${v.author} | ${v.licence} | ${v.url} |`).join('\n')
fs.writeFileSync('assets/models/CREDITS.md', `# Third-party 3D models

Every third-party model in this repo is listed here. All are **CC0 1.0**, a public domain dedication, so attribution is not required; it is given anyway. Nothing CC-BY or stricter is used.

The models are **not shipped as separate files**. The source GLBs are in \`scripts/scene-src/\`, outside \`assets/\`, so the asset glob does not bundle them. \`node scripts/build-scene-models.mjs\` re-fits them, bakes their colours into vertex colours and merges them into the situation-scene models in \`assets/models/scenes/*.glb\`. Each scene GLB therefore contains parts of the models below, mixed with geometry built from three.js primitives, which is original to this project.

All of them were downloaded from Poly Pizza (poly.pizza), which re-hosts the Kenney, Quaternius and Kay/Isa Lousberg (KayKit) CC0 packs. Each model page states the licence. kenney.nl refuses scripted downloads, so the Poly Pizza copies were used.

| Source file | Title | Author | Licence | URL |
|---|---|---|---|---|
${rows}

The Arabic signs are drawn at runtime with the game's own bundled fonts (Lalezar, Cairo). They are not third-party art.
`)
console.log(Object.keys(out).length, 'sources credited')
