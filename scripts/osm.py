"""Fetch point/line layers from OpenStreetMap (Overpass API, ODbL) → raw/osm/<name>.json."""
import json, pathlib, sys, time
import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "raw" / "osm"
OUT.mkdir(parents=True, exist_ok=True)
BBOX = "33.0,124.5,38.7,131.0"
RIVERS = "한강|낙동강|금강|영산강|섬진강|임진강|북한강|남한강|한탄강|소양강|동강|서강|만경강|동진강|형산강|태화강|안성천|삽교천|미호강|남강|황강|내성천|금호강|밀양강|보성강|평창강|홍천강|달천|경안천|탐진강|감천|위천|섬강|오십천"
QUERIES = {
    "rivers": f'way({BBOX})["waterway"="river"]["name"~"^({RIVERS})$"];out geom;',
    "universities": f'nwr({BBOX})["amenity"="university"]["name"];out center tags;',
    "worship": f'nwr({BBOX})["amenity"="place_of_worship"];out center tags;',
    "power": f'nwr({BBOX})["power"="plant"];out center tags;',
    "airports": f'nwr({BBOX})["aeroway"="aerodrome"]["iata"];out center tags;',
    "ports": f'nwr({BBOX})["industrial"="port"];out center tags;',
    "parks": f'relation({BBOX})["boundary"="national_park"];out geom;',
    "motorways": f'way({BBOX})["highway"="motorway"];out geom;',
    "railways": f'way({BBOX})["railway"="rail"]["usage"="main"];out geom;',
    "stations": f'nwr({BBOX})["railway"="station"]["name"];out center tags;',
}


def fetch(name, force=False):
    f = OUT / f"{name}.json"
    if f.exists() and not force:
        return json.loads(f.read_text())
    q = f"[out:json][timeout:300];{QUERIES[name]}"
    for attempt in range(4):
        r = requests.post("https://overpass-api.de/api/interpreter", data={"data": q},
                          headers={"User-Agent": "korea-civ-map/0.1"}, timeout=400)
        if r.status_code == 200:
            f.write_bytes(r.content)
            return r.json()
        print(name, "HTTP", r.status_code, "retrying")
        time.sleep(20 * (attempt + 1))
    raise RuntimeError(f"overpass failed for {name}")


if __name__ == "__main__":
    for n in sys.argv[1:] or QUERIES:
        d = fetch(n)
        print(n, len(d["elements"]))
