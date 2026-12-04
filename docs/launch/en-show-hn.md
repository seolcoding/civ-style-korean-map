# Show HN

Post on a US weekday morning (Korea 10 PM to midnight). Stay around for the first two hours to answer comments.

**Title** (≤ 80 chars):
Show HN: A strategy-game style map of South Korea built from public data

**URL**: https://kankan-korea.pages.dev/?ref=hn

**First comment**:

Hi HN. After seeing Karpathy's usaciv (US public data as a Civ-style map), I rebuilt the idea from scratch for South Korea.

- ~40,000 one-km hexes, 230 municipalities as "cities", 16 provinces
- Lenses: population density, apartment prices, fertility, depopulation risk, commuting flows, rail freight, and a year slider for change over time
- Data: Statistics Korea (KOSIS, SGIS 1 km grid), Bank of Korea ECOS, apartment transaction records, © OpenStreetMap contributors
- No server: a Python pipeline precomputes static files; the browser draws with plain Canvas 2D, no build step. First paint ~1 s, interactive ~3 s
- ~110 Playwright tests covering data integrity, lenses, mobile and sharing
- Code is MIT: https://github.com/seolcoding/civ-style-korean-map

The UI is Korean-first; [an English toggle covers the main labels / English is coming]. Happy to talk about the hex gridding, the data joins, or performance.

Not affiliated with Firaxis, 2K or the Civilization series.
