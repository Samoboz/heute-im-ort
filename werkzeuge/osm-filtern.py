import json
import os
import re
import sys
import time
from pathlib import Path

import osmium
from osmium.filter import IdFilter, KeyFilter, TagFilter
from osmium.osm import NODE, WAY

ZIEL = Path(__file__).parent / "roh" / "osm" / "deutschland.json"
ARTEN = [
    ("shop", "supermarket"),
    ("shop", "bakery"),
    ("amenity", "pharmacy"),
    ("amenity", "marketplace"),
    ("amenity", "townhall"),
    ("amenity", "library"),
    ("amenity", "recycling"),
    ("leisure", "water_park"),
    ("leisure", "sports_centre"),
    ("leisure", "swimming_pool"),
]
GEBRAUCHT = re.compile(r"^(name|brand|opening_hours|shop|amenity|leisure|access|phone|website|contact:(phone|website)|addr:(street|housenumber|postcode|city|country))$")


def passt(tags):
    if tags.get("amenity") == "recycling":
        return tags.get("recycling_type") == "centre"
    if tags.get("leisure") in ("sports_centre", "swimming_pool") and "shop" not in tags and "amenity" not in tags:
        return "swimming" in tags.get("sport", "")
    return True


def datei_finden():
    if len(sys.argv) > 1:
        return Path(sys.argv[1])
    gefunden = sorted((Path.home() / "Downloads").glob("germany-*.osm.pbf"), key=os.path.getmtime)
    if not gefunden:
        sys.exit("Keine Datei germany-*.osm.pbf im Ordner Downloads gefunden.")
    return gefunden[-1]


def melden(text):
    print(f"{time.strftime('%H:%M:%S')} {text}", flush=True)


def mitte(punkte):
    breiten, laengen = zip(*punkte)
    return {"lat": (min(breiten) + max(breiten)) / 2, "lon": (min(laengen) + max(laengen)) / 2}


def filtern(datei):
    stand = osmium.io.Reader(str(datei), osmium.osm.NOTHING).header().get("osmosis_replication_timestamp")
    punkte, flaechen = [], []
    for o in osmium.FileProcessor(str(datei)).with_filter(KeyFilter("opening_hours")).with_filter(TagFilter(*ARTEN)):
        tags = {t.k: t.v for t in o.tags}
        if not passt(tags):
            continue
        eintrag = {"id": o.id, "tags": {k: v for k, v in tags.items() if GEBRAUCHT.match(k)}}
        if o.is_node():
            punkte.append({"type": "node", **eintrag, "lat": o.location.lat, "lon": o.location.lon})
        elif o.is_way():
            flaechen.append(({"type": "way", **eintrag}, [], [n.ref for n in o.nodes]))
        elif o.is_relation():
            flaechen.append(({"type": "relation", **eintrag}, [m.ref for m in o.members if m.type == "w"], [m.ref for m in o.members if m.type == "n"]))
    melden(f"{len(punkte)} Punkte und {len(flaechen)} Flächen gefunden")

    wege = {w: [] for _, gesucht, _ in flaechen for w in gesucht}
    if wege:
        for o in osmium.FileProcessor(str(datei), WAY).with_filter(IdFilter(wege.keys())):
            wege[o.id] = [n.ref for n in o.nodes]
    knoten = {n for _, gesucht, direkt in flaechen for n in [*direkt, *(k for w in gesucht for k in wege[w])]}
    melden(f"{len(knoten)} Eckpunkte werden gesucht")
    lage = {}
    if knoten:
        for o in osmium.FileProcessor(str(datei), NODE).with_filter(IdFilter(knoten)):
            lage[o.id] = (o.location.lat, o.location.lon)

    for eintrag, gesucht, direkt in flaechen:
        ecken = [lage[n] for n in [*direkt, *(k for w in gesucht for k in wege[w])] if n in lage]
        if ecken:
            punkte.append({**eintrag, "center": mitte(ecken)})
    return {"stand": stand, "elemente": punkte}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    datei = datei_finden()
    melden(f"Lese {datei.name}, {datei.stat().st_size / 1e9:.1f} GB")
    ergebnis = filtern(datei)
    ziel = Path(sys.argv[2]) if len(sys.argv) > 2 else ZIEL
    vorlaeufig = ziel.with_suffix(".neu")
    vorlaeufig.write_text(json.dumps(ergebnis, ensure_ascii=False), encoding="utf-8")
    vorlaeufig.replace(ziel)
    melden(f"{len(ergebnis['elemente'])} Orte gespeichert, Stand {ergebnis['stand']}")
