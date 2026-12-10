# KanKan Korea — a strategy-game style map of South Korea from public data

**▶ Try it: https://kankan-korea.pages.dev** (Korean UI)

Population, jobs, housing prices, fertility and commuting flows. Public data from Statistics Korea (KOSIS, SGIS), the Bank of Korea and other agencies is packed into **~40,000 one-kilometre hexagons**, so you can browse South Korea like a strategy-game map.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/) and rebuilt from scratch with Korean public data. Built and shipped solo in about a week (first commit 2026-11-30).

![demo](docs/media/demo.gif)

> Full-quality video (48 s): [docs/media/demo.mp4](docs/media/demo.mp4)

| City view (diorama) | World Heritage in 3D | Busan, the maritime capital |
| --- | --- | --- |
| ![City view](docs/media/cityview.png) | ![World Heritage 3D](docs/media/wonder3d.png) | ![Busan](docs/media/busan.png) |

## What you can do

| Goal | How |
| --- | --- |
| Move around | Scroll or pinch to zoom, drag to pan, click the minimap |
| Find a place | Type a district name in the search box at the top. The city panel shows population, output and national rank |
| Change the metric | Pick a **lens** on the left: density, apartment prices, fertility, depopulation risk, commuting flows… |
| Time travel | Time lenses add a year slider; ▶ plays it, "변화" shows change since the first year |
| Share | Copy a link, post to X, or save a 9:16 / 4:5 card; the recipient sees the same view |
| City view | Open any district as a tilted diorama with its own landmarks, traffic and boats |
| World Heritage | Click a heritage site to see a 3D model being built block by block, then turn it |
| Lean back | **틀어 두기** ("leave it playing") tours the map by itself: a slow drive around the country, or a captioned story through the featured scenes. Direct links: [`?play=drive`](https://kankan-korea.pages.dev/?play=drive), [`?play=story`](https://kankan-korea.pages.dev/?play=story) |
| Real 3D | In the Haeundae district panel, **실사 3D** opens photo-textured 3D buildings from VWorld (Korea's national 3D map). VWorld only serves Korean IPs, so buildings do not load from abroad |
| Ask the map | The **도우미** (map assistant) answers questions about what is on screen, at a chosen school-grade level, powered by **xAI Grok** (`grok-4.7`) |

## Where it is going

- **A visual platform for Korea's public data.** KanKan Korea has been shown to staff at Korea's Ministry of Data and Statistics (국가데이터처), and the plan is to grow it with them into a place where the country's public data can be seen, not just downloaded.
- **Live data, built with Grok.** Today the data is rebuilt by hand from public APIs. Next is a pipeline that collects and updates it continuously, with Grok doing the collection, checking and summarising.
- **Run on Grok.** The map assistant already answers on the Grok API. Next it will drive the map itself (fly to a place, switch the lens) through tool calls.
- **A classroom tool.** Maps and answers are already matched to school grades from the national curriculum; the goal is a service teachers can use in class.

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

No server-side computation for the map. A Python pipeline (`scripts/`) turns public APIs into static files (`web/data/`); the browser draws them with plain Canvas 2D and no build step. First paint ~1 s, interactive ~3 s. About 250 Playwright tests cover data integrity, lenses, mobile and sharing, and every merge auto-deploys to Cloudflare Pages after the tests and a post-deploy smoke test.

The only server code is the map assistant, a Cloudflare Worker (`worker/index.js`, `worker/chat.js`) that sends the question plus a short text description of the current screen to the xAI Responses API (`store: false`). It turns on as soon as `XAI_API_KEY` is set; Claude is supported as a fallback.

```bash
git clone https://github.com/seolcoding/civ-style-korean-map.git
cd civ-style-korean-map/web && python3 -m http.server 8765
```

## About the author

Donghun Seol ([@seolcoding](https://github.com/seolcoding), [seolcoding.com](https://seolcoding.com)) is an AI engineer and instructor in Busan, South Korea. He spent ten years at Busan Transportation Corporation, where he built a generative-AI staff training chatbot and customer service system (Minister of the Interior and Safety award) and a public-data search system (Busan mayor's award). Since December 2025 he has taught 748 hours of AI agent, RAG and MCP courses at 19 companies including Samsung Electronics, and at public institutions including a regional office of the Ministry of Data and Statistics. Other work: KOSIS MCP (natural-language access to 250,000+ national statistics tables), DeepNews (an MCP server over 100M+ news articles) and the 2024 DPG AI hackathon grand prize.

## Contact

Partnerships, embeds for news stories, classroom use, custom maps: [open an inquiry](https://github.com/seolcoding/civ-style-korean-map/issues/new?template=inquiry.md), email ssalssi1@gmail.com, or use "정보 · 문의" in the bottom-right of the map.

## License

- Code: [MIT](LICENSE). It covers the source code only (web/js, web/css, web/index.html, scripts, tools, tests); the data in `web/data` and the logos in `web/assets/logos` are not MIT
- Data: Korean public data under KOGL Type 1 (attribution), © OpenStreetMap contributors (ODbL). See [DATA_LICENSE.md](DATA_LICENSE.md)
- Logos of local governments, universities and companies belong to their owners and are **not** covered by MIT

This map is a reference built from public statistics, not official statistics. Not affiliated with Firaxis Games, 2K or the Sid Meier's Civilization series.
