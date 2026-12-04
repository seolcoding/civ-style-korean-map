# KanKan Korea — a strategy-game style map of South Korea from public data

**▶ Try it: https://kankan-korea.pages.dev** (Korean UI)

Population, jobs, housing prices, fertility and commuting flows. Public data from Statistics Korea (KOSIS, SGIS), the Bank of Korea and other agencies is packed into **~40,000 one-kilometre hexagons**, so you can browse South Korea like a strategy-game map.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/) and rebuilt from scratch with Korean public data.

![demo](docs/media/demo.gif)

## What you can do

| Goal | How |
| --- | --- |
| Move around | Scroll or pinch to zoom, drag to pan, click the minimap |
| Find a place | Type a district name in the search box at the top. The city panel shows population, output and national rank |
| Change the metric | Pick a **lens** on the left: density, apartment prices, fertility, depopulation risk, commuting flows… |
| Time travel | Time lenses add a year slider; ▶ plays it, "변화" shows change since the first year |
| Share | Copy a link or save a 9:16 / 4:5 card; the recipient sees the same view |

## Data → game concepts

| Game | Data |
| --- | --- |
| Nation / provinces | South Korea / 16 provincial governments |
| Cities | 230 municipalities (si, gun, gu) |
| Terrain | Elevation mean and relief → grassland, plains, hills, mountains; density → urban |
| Food / Production / Gold / Science / Culture | Farmland / industry jobs / GRDP / ICT & science jobs / arts & hospitality jobs |
| Trade routes | Commuting, migration, rail freight, SRT passengers |
| Wonders | UNESCO World Heritage and national heritage sites |

## How it works

No server-side computation. A Python pipeline (`scripts/`) turns public APIs into static files (`web/data/`); the browser draws them with plain Canvas 2D and no build step. First paint ~1 s, interactive ~3 s. About 110 Playwright tests cover data integrity, lenses, mobile and sharing.

```bash
git clone https://github.com/seolcoding/civ-style-korean-map.git
cd civ-style-korean-map/web && python3 -m http.server 8765
```

## Contact

Partnerships, embeds for news stories, classroom use, custom maps: [open an inquiry](https://github.com/seolcoding/civ-style-korean-map/issues/new?template=inquiry.md), email ssalssi1@gmail.com, or use "정보 · 문의" in the bottom-right of the map.

## License

- Code: [MIT](LICENSE)
- Data: Korean public data under KOGL Type 1 (attribution), © OpenStreetMap contributors (ODbL). See [DATA_LICENSE.md](DATA_LICENSE.md)
- Logos of local governments, universities and companies belong to their owners and are **not** covered by MIT

This map is a reference built from public statistics, not official statistics. Not affiliated with Firaxis Games, 2K or the Sid Meier's Civilization series.
