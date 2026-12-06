# Third-party 3D models

Every third-party model in this repo is listed here. All are **CC0 1.0**, a public domain dedication, so attribution is not required; it is given anyway. Nothing CC-BY or stricter is used.

The models are **not shipped as separate files**. The source GLBs are in `scripts/scene-src/`, outside `assets/`, so the asset glob does not bundle them. `node scripts/build-scene-models.mjs` re-fits them, bakes their colours into vertex colours and merges them into the situation-scene models in `assets/models/scenes/*.glb`. Each scene GLB therefore contains parts of the models below, mixed with geometry built from three.js primitives, which is original to this project.

All of them were downloaded from Poly Pizza (poly.pizza), which re-hosts the Kenney, Quaternius and Kay/Isa Lousberg (KayKit) CC0 packs. Each model page states the licence. kenney.nl refuses scripted downloads, so the Poly Pizza copies were used.

| Source file | Title | Author | Licence | URL |
|---|---|---|---|---|
| `scripts/scene-src/kay_crate_tomatoes.glb` | Crate of Tomatoes | Kay Lousberg | CC0 1.0 | https://poly.pizza/m/YrCZgQcpMN |
| `scripts/scene-src/kay_crate_carrots.glb` | Crate of Carrots | Kay Lousberg | CC0 1.0 | https://poly.pizza/m/Z3cyOIofjy |
| `scripts/scene-src/kay_crate_lettuce.glb` | Crate Lettuce | Kay Lousberg | CC0 1.0 | https://poly.pizza/m/INP7sbCv4J |
| `scripts/scene-src/kay_crate_onions.glb` | Crate of Onions | Kay Lousberg | CC0 1.0 | https://poly.pizza/m/5RcPjoh8Ha |
| `scripts/scene-src/kay_crate.glb` | Crate | Kay Lousberg | CC0 1.0 | https://poly.pizza/m/yCBoU0iyOk |
| `scripts/scene-src/kenney_watermelon.glb` | Watermelon | Kenney | CC0 1.0 | https://poly.pizza/m/lJIfjMl47l |
| `scripts/scene-src/q_bags.glb` | Bags | Quaternius | CC0 1.0 | https://poly.pizza/m/gzvyAQ797z |
| `scripts/scene-src/q_crate.glb` | Crate | Quaternius | CC0 1.0 | https://poly.pizza/m/3VGWnZPXmG |
| `scripts/scene-src/q_health.glb` | Health | Quaternius | CC0 1.0 | https://poly.pizza/m/cc9Kueieyl |
| `scripts/scene-src/q_water_bottle.glb` | Water Bottle | Quaternius | CC0 1.0 | https://poly.pizza/m/KpxDpidn1Z |
| `scripts/scene-src/q_bottles.glb` | Bottles | Quaternius | CC0 1.0 | https://poly.pizza/m/UpU7H3QbAR |
| `scripts/scene-src/kenney_desk.glb` | Desk | Kenney | CC0 1.0 | https://poly.pizza/m/6PbVkqPzEU |
| `scripts/scene-src/kenney_desk_chair.glb` | Desk Chair | Kenney | CC0 1.0 | https://poly.pizza/m/CKSz6PB1vO |
| `scripts/scene-src/q_book.glb` | Book | Quaternius | CC0 1.0 | https://poly.pizza/m/LC0w7VI75u |
| `scripts/scene-src/kenney_books.glb` | Books | Kenney | CC0 1.0 | https://poly.pizza/m/M2cJ5sVUgJ |
| `scripts/scene-src/q_book_open.glb` | Book Open | Quaternius | CC0 1.0 | https://poly.pizza/m/JO0bV6osMQ |
| `scripts/scene-src/kenney_computer_screen.glb` | Computer Screen | Kenney | CC0 1.0 | https://poly.pizza/m/V5Qo141OcB |
| `scripts/scene-src/q_chair.glb` | Chair | Quaternius | CC0 1.0 | https://poly.pizza/m/iMNqRzPwwe |
| `scripts/scene-src/q_small_table.glb` | Small Table | Quaternius | CC0 1.0 | https://poly.pizza/m/rAEBvfb1FT |
| `scripts/scene-src/kenney_cup_tea.glb` | Cup Tea | Kenney | CC0 1.0 | https://poly.pizza/m/M2sVC8jbmi |
| `scripts/scene-src/isa_kettle.glb` | Kettle | Isa Lousberg | CC0 1.0 | https://poly.pizza/m/vhYEWaQZvT |
| `scripts/scene-src/isa_slippers.glb` | Slippers | Isa Lousberg | CC0 1.0 | https://poly.pizza/m/XV1WqNYen3 |
| `scripts/scene-src/isa_boots.glb` | Boots | Isa Lousberg | CC0 1.0 | https://poly.pizza/m/7XCvej7wZU |
| `scripts/scene-src/q_washing_machine.glb` | Washing Machine | Quaternius | CC0 1.0 | https://poly.pizza/m/UFxsKNSl8W |
| `scripts/scene-src/kenney_washer.glb` | Washer | Kenney | CC0 1.0 | https://poly.pizza/m/C7HZypH3D6 |
| `scripts/scene-src/q_bench.glb` | Bench | Quaternius | CC0 1.0 | https://poly.pizza/m/jLxjFxFRpw |
| `scripts/scene-src/q_palm_tree.glb` | Palm Tree | Quaternius | CC0 1.0 | https://poly.pizza/m/A6cKJYFsIb |
| `scripts/scene-src/q_phone.glb` | Phone | Quaternius | CC0 1.0 | https://poly.pizza/m/k2kgBepoMU |
| `scripts/scene-src/q_office_chair.glb` | Office Chair | Quaternius | CC0 1.0 | https://poly.pizza/m/UfKvrZBK6C |

The Arabic signs are drawn at runtime with the game's own bundled fonts (Lalezar, Cairo). They are not third-party art.
