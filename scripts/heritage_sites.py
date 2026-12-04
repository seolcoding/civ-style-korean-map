"""Refresh only the 국가유산 on the map (layers.json `sites` and each city's `heritage` counts in cities.json) from
raw/heritage (scripts/heritage.py) and scripts/heritage_geocode.json, without the full build.

The hex grid is recovered from world.json and transport.json the way scripts/landmarks.py does it, then
scripts/layers.py places the sites exactly as build.py would.

usage: python scripts/heritage_sites.py
"""
import json, pathlib, sys
import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import landmarks  # noqa: E402
import layers  # noqa: E402

WEB = landmarks.WEB


def main():
    lg = landmarks.Grid()
    W = json.loads((WEB / "world.json").read_text())
    owner = np.full(lg.cols * lg.rows, -1)
    owner[W["cells"]] = W["owner"]
    G = layers.Grid({"R": lg.R, "cols": lg.cols, "rows": lg.rows, "minx": lg.minx, "maxy": lg.maxy, "owner": owner})

    heritage = layers.heritage_points()
    sites = layers.heritage_sites(G, heritage)
    L = json.loads((WEB / "layers.json").read_text())
    before = {(s["kind"], s["name"]) for s in L["sites"]}
    L["sites"] = sites
    (WEB / "layers.json").write_text(json.dumps(L, ensure_ascii=False, separators=(",", ":")))

    cities = json.loads((WEB / "cities.json").read_text())
    by_id = {c["id"]: c for c in cities}
    for c in cities:
        c["heritage"] = {}
    for s in sites:
        o = lg.owner[s["cell"]]
        if o >= 0:  # an island site on a sea hex belongs to no city
            c = by_id[lg.city_ids[o]]
            c["heritage"][s["kind"]] = c["heritage"].get(s["kind"], 0) + 1
    (WEB / "cities.json").write_text(json.dumps(cities, ensure_ascii=False, separators=(",", ":")))

    added = [s for s in sites if (s["kind"], s["name"]) not in before]
    print(f"sites {len(sites)} (was {len(before)}), new {len(added)}, at sea {sum(1 for s in sites if s.get('sea'))}")
    for s in added:
        print("  +", s["kind"], s["name"])


if __name__ == "__main__":
    main()
