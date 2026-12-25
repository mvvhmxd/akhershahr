# آخر الشهر · End of the Month

![End of the Month](docs/screenshots/hero.jpg)

One salary. Thirty days. One family in Shubra, Cairo. You run the household money of Mahmoud, Hanan, their two kids and Teta through November 2026. The pay arrives on day 1, prices move during the month, and every day brings one to three choices with no right answer: meat or lentils, the tutor or the electricity bill, the microbus or the long walk. The game watches how you play and leans the month toward your habits. The family answers you in Cairene Egyptian Arabic. At the end you get a score for the money and for the people. Up to 8 players can play the same month together on their phones, each family on its own floor of one building.

**[Play now: a5er-elshahr.up.railway.app](https://a5er-elshahr.up.railway.app)** · Egyptian Arabic by default, English toggle in the top bar.

Two versions share the same rules and content: a **browser game** in TypeScript and three.js, and a **native iPhone and iPad app** in SwiftUI and SceneKit.

**Contents**: [How the AI works](#how-the-ai-works) · [Architecture](#architecture) · [iPhone and iPad app](#iphone-and-ipad-app) · [Run the web version](#run-the-web-version) · [Project structure](#project-structure) · [Credits](#credits)

## Screenshots

| A decision card in the market scene | The family's letter at the end | The ending reads your style |
| :---: | :---: | :---: |
| ![AI-written card](docs/screenshots/ai-card.jpg) | ![Family letter](docs/screenshots/family-letter.jpg) | ![Ending](docs/screenshots/ending-style.jpg) |

| The microbus stop | The Nile on a day off | The building at night |
| :---: | :---: | :---: |
| ![Microbus scene](docs/screenshots/scene-microbus.jpg) | ![Felucca scene](docs/screenshots/scene-felucca.jpg) | ![Building](docs/screenshots/scene-building.jpg) |

| Live room on the big screen: one building, one floor per player |
| :---: |
| ![Host standings](docs/screenshots/host-standings.jpg) |

## What is in the game

- **77 cards**: 52 hand-written decisions, 22 events (shocks and good news) and 3 cards written by the AI pipeline. Prices come from 2026 Cairo sources, listed in [docs/DESIGN_REVIEW.md](docs/DESIGN_REVIEW.md).
- **10 endings**, chosen by how the month went, each with real cost-of-living facts and sources.
- **16 3D situation scenes** (market, clinic, school, microbus stop, ahwa, bread line, felucca and more) plus the family apartment and the building. A card moves the camera into the scene that fits it.
- **A score that counts people, not just money**: net money plus health, morale and schooling, with a penalty each time a stat hits zero.
- **Live rooms**: one screen hosts, up to 8 phones join with a room code. Everyone plays the same seed. The host screen shows the building filling up, then the standings.
- Seeded months: add `?seed=1234` to the URL to replay the same month.

## How the AI works

There are three AI systems. Each one changes what the player sees, and the game still works when the model is offline.

### 1. The month reads the player

A play-style classifier watches your choices and tags you as one of four styles: saver, balanced, spender or borrower.

- **Model**: multinomial logistic regression over 9 behaviour features (share of cheapest and priciest options, family spending share, borrows per choice, debt options taken, average family stat, average money, average debt, spend per choice). Inference is pure TypeScript in [src/sim/profile.ts](src/sim/profile.ts). The weights are in [src/content/styleModel.json](src/content/styleModel.json).
- **Training**: [scripts/train-style.mjs](scripts/train-style.mjs) has four bot players (one per style) play 400 seeds each. That is 1,600 simulated months and 48,000 day-by-day samples. Evaluation uses 24,000 held-out samples from separate seeds (10001-10200).
- **Accuracy on held-out months**: 90.4% overall, 96.2% from day 8 on.
- **Adaptation**: from week 2, the shocks lean toward what the player has shown. Over 300 months per bot ([report](docs/reports/adaptation.md)):
  - borrowers see more debt-pressure cards: 3.7 → 5.1 per month (+38%)
  - careful players see more family-need cards: 8.3 → 10.1 per month (+22%)
- In a live room the room is read as a whole, so every player still gets the same month.

![Adaptation on vs off](docs/screenshots/adapt-chart.png)

### 2. The family talks back

Reactions to hard choices, the evening line, the morning news ticker, small "human moments" and the end-of-month letter are written live by an LLM.

- The server holds the key; the browser never sees it. The default provider is Groq (`openai/gpt-oss-120b`). Anthropic can be used instead by setting `ANTHROPIC_API_KEY`. Code: [server/ai.mjs](server/ai.mjs).
- Every line goes through a scripted check before it is shown ([server/aiTone.mjs](server/aiTone.mjs)): length limits, no melodrama or pity, the family's dignity kept, and Cairene Egyptian rather than formal Arabic.
- If the model is slow (3 s timeout), rate-limited or fails the check, the game shows a hand-written line from [src/content/fallbackLines.json](src/content/fallbackLines.json). AI lines carry an "AI-written" tag.

### 3. AI-written cards

[scripts/generate-cards.mjs](scripts/generate-cards.mjs) is a build-time pipeline. It never runs during play.

1. An LLM drafts new decision cards in Egyptian Arabic and English, in the same JSON shape as `decisions.json`.
2. A schema validator rejects anything malformed: unknown prices, options that both cost and earn, values out of range.
3. The tone check runs on every line of text.
4. The balance bots play 400 months per bot with the new cards in the pool, with adaptation on and off. The batch ships only if the balance targets still hold (careful player within ±300 EGP of zero, typical player in debt at least 65% of the time).
5. Shipped cards go to `src/content/cards.generated.json` and show an "AI-written" tag in game.

The last run drafted 9 cards, rejected 6 and shipped 3 ([report](docs/reports/ai-cards.md)).

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Card UI and HUD<br/>src/ui] --> SIM[Seeded month sim<br/>src/sim]
    SIM --> STYLE[Style classifier<br/>src/sim/profile.ts]
    UI --> SCENE[three.js scenes<br/>src/scene]
    UI --> NET[Room client<br/>src/net]
  end
  subgraph Server["Node server (server/index.mjs)"]
    ROOMS[Live rooms<br/>REST + SSE]
    AI[AI proxy<br/>ai.mjs + aiTone.mjs]
    STATIC[Serves dist/]
  end
  NET <--> ROOMS
  UI --> AI
  AI --> LLM[(Groq or Anthropic)]
  CONTENT[(src/content/*.json)] --> SIM
  GEN[scripts/generate-cards.mjs<br/>build time] --> CONTENT
```

The simulation is pure and seeded: the same seed and the same choices always give the same month. All content (prices, cards, endings, scenes) is JSON under `src/content/`, validated by the test suite. The server is plain Node with no dependencies. It serves the built game, runs the rooms in memory and pushes room updates over Server-Sent Events.

## iPhone and iPad app

The app in [`ios/`](ios/README.md) is native: SwiftUI for the interface, SceneKit for the 3D scenes, no web view and no third-party code. It needs iOS 17 or later.

| Package | What it does |
| --- | --- |
| `GameCore` | The rules, seeded month simulation and style classifier, ported from TypeScript |
| `GameStage` | The apartment, building and situation scenes |
| `GameNet` | Live rooms and the family's live lines |
| `App` | Screens, sound, saves and share cards |

The style classifier runs on the device, and solo play works offline. Parity tests replay 500 simulated months written by the TypeScript engine and compare every value with the Swift port, so both versions play the same month from the same seed. The port was written with an AI coding assistant, and these tests are how its output is checked.

To run it, open `ios/App/EndOfMonth.xcodeproj` in Xcode. Steps for your own iPhone are in [ios/README.md](ios/README.md).

## Tech stack

- **Web**: TypeScript, three.js, Vite, Vitest, Playwright for smoke tests and screenshots
- **iOS**: Swift, SwiftUI, SceneKit, Swift Testing
- **Server**: Node 22 with no framework, Docker, deployed on Railway
- **AI**: a classifier trained in this repo, and Groq or Anthropic models for live text

## Run the web version

Requires Node 22.12+ and pnpm.

```bash
pnpm install
pnpm dev            # dev server for the game
pnpm test           # content validation, sim rules, determinism, balance targets
pnpm build          # typecheck + production build into dist/
pnpm server         # after build: serves dist/ and the room server on :8787
pnpm smoke          # after build: headless playthrough with screenshots
```

Live family lines need a key in the server's environment: `GROQ_API_KEY` or `ANTHROPIC_API_KEY`. Without one the game uses the hand-written lines. Card generation: `pnpm generate-cards -- --provider groq`.

Docker: `docker build -t end-of-the-month . && docker run -p 8787:8787 end-of-the-month`.

## Project structure

| Path | What it holds |
| --- | --- |
| `src/sim/` | Seeded month simulation, content validator, balance bots, style classifier, score |
| `src/ui/` | Cards, HUD, host screen, strings, SVG icons, share image |
| `src/scene/` | Apartment, building and situation scenes (three.js) |
| `src/ai/` | Client side of the family's live lines |
| `src/content/` | All game content as JSON: prices, cards, endings, scenes, style model, fallback lines |
| `server/` | Room server, AI proxy and tone check. Protocol in [server/PROTOCOL.md](server/PROTOCOL.md) |
| `scripts/` | Style training, card pipeline, scene model builder, smoke and screenshot checks |
| `tests/` | Vitest suites |
| `assets/` | Models, audio, fonts |
| `ios/` | Native iPhone and iPad app: SwiftUI app and three Swift packages |
| `docs/` | Design notes with price sources, [reports](docs/reports) behind the numbers above, README screenshots |

## Editing content

- **Prices and salary**: `src/content/config.json`. Each price has a value, a unit, a category and a source. After a change run `pnpm tune` (2,000 runs per bot) and `pnpm test`.
- **Decisions and events**: `src/content/decisions.json` and `events.json`. Cards use price keys (`"cost": "clinicVisit"`) and text placeholders (`{p:chickenKg}`), so labels follow price changes.
- **Endings**: `src/content/endings.json`, picked in order by their `when` conditions.
- `pnpm test` checks every card reference, price key, placeholder and translation.

## Credits

- 3D models: Kenney, Quaternius, Kay Lousberg and Isa Lousberg (CC0, via Poly Pizza). Full list in [assets/models/CREDITS.md](assets/models/CREDITS.md). The family and home models are AI-generated for this project.
- Ambient sound from [Freesound](https://freesound.org), edited for the game. CC BY recordings: "Post Office.wav" by theplax, "Kaupan ovi, kello" by YleArkisto, "Hammering in the Back of Automotive Shop" by j_soundeffects, "Fellouqua" by CyWeb (CC BY 4.0) and "morrocan_kids_003.wav" by Gvido (CC BY 3.0). Everything else is CC0. Full list in [assets/audio/CREDITS.md](assets/audio/CREDITS.md). The same credits are in the game menu.
- Fonts: Lalezar and Cairo (SIL Open Font License).

## License

Code is MIT, see [LICENSE](LICENSE). Third-party assets keep their own licences listed above.
