import ctypes
import hashlib
import json
import os
import sys
import time

import cv2
import numpy as np
import torch
from PIL import Image
from sam2.build_sam import build_sam2
from sam2.sam2_image_predictor import SAM2ImagePredictor

modell, roh, ziel, arbeiter = sys.argv[1:5]
LEERLAUF = 60
VERALTET = 300
GROSS, KLEIN = 1920, 960
torch.set_num_threads(4)
Image.MAX_IMAGE_PIXELS = None
if os.name == "nt":
    ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)


def schwerpunkt(deckung):
    fest = deckung > 0.5
    hoehen = np.where(fest.any(axis=0), fest.shape[0] - fest.argmax(axis=0), 0).astype(np.float32)
    ueber = np.clip(hoehen - np.percentile(hoehen, 60), 0, None) ** 2
    if ueber.sum() < 1:
        return 0.5
    return round(float((ueber * np.arange(ueber.size)).sum() / ueber.sum() / ueber.size), 3)


def lichtart(bild, himmel):
    klein = cv2.resize(bild, (320, 200), interpolation=cv2.INTER_AREA)
    farbton = cv2.cvtColor(klein, cv2.COLOR_RGB2HSV)
    grau = float(np.percentile(farbton[..., 1], 90)) < 26
    if himmel is None:
        return grau, float(klein.mean()) < 62
    luft = np.median(bild[himmel > 0], axis=0)
    return grau, float(luft @ [0.2126, 0.7152, 0.0722]) < 78


def kurz(name):
    return hashlib.sha1(name.encode()).hexdigest()[:12]


def startpunkte(bild):
    h, w = bild.shape[:2]
    grau = cv2.cvtColor(bild, cv2.COLOR_RGB2GRAY).astype(np.float32)
    kanten = cv2.blur(np.abs(cv2.Laplacian(grau, cv2.CV_32F)), (31, 31))
    punkte = []
    for x in (0.06, 0.2, 0.35, 0.5, 0.65, 0.8, 0.94):
        for y in (0.025, 0.09):
            px, py = int(x * w), int(y * h)
            punkte.append((kanten[py, px], px, py, bild[py, px].astype(np.float32)))
    ruhig = sorted(punkte, key=lambda p: p[0])[:7]
    farbe = np.median([p[3] for p in ruhig], axis=0)
    gut = [p for p in ruhig if np.abs(p[3] - farbe).max() < 60 and p[0] < 9]
    return [(p[1], p[2]) for p in gut[:6]]


def himmelsmaske(seher, bild, genau=True):
    h, w = bild.shape[:2]
    oben = startpunkte(bild)
    if len(oben) < 2:
        return None, "kein ruhiger Himmel"
    unten = [(int(x * w), int(0.94 * h)) for x in (0.15, 0.5, 0.85)]
    seher.set_image(bild)
    punkte, marken = np.array(oben + unten, np.float32), np.array([1] * len(oben) + [0] * len(unten))
    masken, noten, vorstufen = seher.predict(point_coords=punkte, point_labels=marken, multimask_output=True)
    bester = max(range(len(noten)), key=lambda i: noten[i] + (0.1 if masken[i][: h // 30].mean() > 0.6 else 0))
    masken, noten, _ = seher.predict(point_coords=punkte, point_labels=marken, mask_input=vorstufen[bester][None], multimask_output=False)
    maske = masken[0].astype(np.uint8)
    saum = max(6, h // 40)
    maske[:saum] = maske[saum]
    maske[:, :6], maske[:, -6:] = maske[:, 6:7], maske[:, -7:-6]
    zahl, marke = cv2.connectedComponents(maske)
    am_rand = set(np.unique(marke[:3])) - {0}
    maske = np.isin(marke, list(am_rand)).astype(np.uint8)
    loecher, lmarke, werte, _ = cv2.connectedComponentsWithStats(1 - maske)
    boden = set(np.unique(lmarke[-3:])) - {0}
    for i in range(1, loecher):
        if i not in boden and werte[i, cv2.CC_STAT_AREA] < h * w * 0.004:
            maske[lmarke == i] = 1
    anteil, rand = maske.mean(), maske[: max(2, h // 60)].mean()
    grau = cv2.cvtColor(bild, cv2.COLOR_RGB2GRAY)
    unruhe = np.abs(cv2.Laplacian(grau, cv2.CV_32F))[cv2.erode(maske, np.ones((15, 15))) > 0]
    if noten[0] < 0.86:
        return None, f"unsicher {noten[0]:.2f}"
    if not 0.05 < anteil < 0.86:
        return None, f"Anteil {anteil:.2f}"
    if rand < 0.45:
        return None, f"Rand {rand:.2f}"
    if unruhe.size and np.percentile(unruhe, 90) > 16:
        return None, f"unruhig {np.percentile(unruhe, 90):.0f}"
    if genau:
        maske = nachschaerfen(seher, bild, maske.astype(np.float32))
    return maske, f"{noten[0]:.2f}"


def fenster(maske):
    h, w = maske.shape
    kante = np.where((1 - maske).any(axis=0), (1 - maske).argmax(axis=0), h)
    zahl = 4 if w > 1.2 * h else 3
    seite = int(min(h, w / zahl * 1.35))
    for i in range(zahl):
        links = int(round(i * (w - seite) / (zahl - 1)))
        hoch, tief = np.percentile(kante[links : links + seite], (3, 97))
        oben = int(np.clip((hoch + tief) / 2 - seite / 2, 0, h - seite))
        if hoch < oben + seite * 0.06:
            oben = int(np.clip(hoch - seite * 0.12, 0, h - seite))
        yield links, oben, seite


def nachschaerfen(seher, bild, maske):
    h, w = maske.shape
    summe = cv2.GaussianBlur(maske, (0, 0), 2) * 1e-3
    gewicht = np.full((h, w), 1e-3, np.float32)
    for links, oben, seite in fenster(maske):
        ausschnitt = maske[oben : oben + seite, links : links + seite]
        if not 0.02 < ausschnitt.mean() < 0.98:
            continue
        rand = max(8, seite // 14)
        punkte, marken = [], []
        for wert in (1, 0):
            sicher = cv2.distanceTransform(np.pad((ausschnitt == wert).astype(np.uint8), 1), cv2.DIST_L2, 3)[1:-1, 1:-1]
            for _ in range(4):
                _, tiefe, _, ort = cv2.minMaxLoc(sicher)
                if tiefe < rand:
                    break
                punkte.append(ort)
                marken.append(wert)
                cv2.circle(sicher, ort, int(max(rand * 2, tiefe)), 0, -1)
        if 1 not in marken or 0 not in marken:
            continue
        vorgabe = cv2.resize(ausschnitt, (256, 256), interpolation=cv2.INTER_AREA) * 12 - 6
        seher.set_image(bild[oben : oben + seite, links : links + seite])
        stufen, noten, _ = seher.predict(point_coords=np.array(punkte, np.float32), point_labels=np.array(marken), mask_input=vorgabe[None].astype(np.float32), multimask_output=False, return_logits=True)
        genau = 1 / (1 + np.exp(-np.clip(stufen[0], -20, 20)))
        if noten[0] < 0.8 or abs(genau.mean() - ausschnitt.mean()) > 0.12:
            continue
        flanke = np.clip(np.minimum(np.arange(seite), np.arange(seite)[::-1]) / (seite * 0.12), 0.02, 1).astype(np.float32)
        teil = flanke[None] * flanke[:, None]
        summe[oben : oben + seite, links : links + seite] += genau * teil
        gewicht[oben : oben + seite, links : links + seite] += teil
    return (summe / gewicht > 0.5).astype(np.uint8)


def umgebungsfarbe(f, auswahl, k):
    h, w = auswahl.shape
    teiler = max(1, int(k / 4))
    gewicht = auswahl.astype(np.float32)
    paket = np.dstack([f * gewicht[..., None], gewicht])
    if teiler > 1:
        paket = cv2.resize(paket, (max(1, w // teiler), max(1, h // teiler)), interpolation=cv2.INTER_AREA)
    paket = cv2.GaussianBlur(paket, (0, 0), k / teiler)
    if teiler > 1:
        paket = cv2.resize(paket, (w, h), interpolation=cv2.INTER_LINEAR)
    summe = np.maximum(paket[..., 3], 0) + 1e-6
    return paket[..., :3] / summe[..., None], summe


def verbunden(feld, kern):
    zahl, marke = cv2.connectedComponents(feld.astype(np.uint8))
    treffer = np.zeros(zahl, bool)
    treffer[np.unique(marke[kern])] = True
    treffer[0] = False
    return treffer[marke]


def loses_entfernen(himmel):
    h, w = himmel.shape
    zahl, marke, werte, _ = cv2.connectedComponentsWithStats(1 - himmel)
    boden = [i for i in range(1, zahl) if werte[i, cv2.CC_STAT_TOP] + werte[i, cv2.CC_STAT_HEIGHT] >= h - 3]
    if not boden:
        return himmel
    fern = cv2.distanceTransform((~np.isin(marke, boden)).astype(np.uint8), cv2.DIST_L2, 3)
    naechste = np.full(zahl, np.inf, np.float32)
    np.minimum.at(naechste, marke.ravel(), fern.ravel())
    lose = naechste > max(6, w / 150)
    lose[0] = False
    himmel[lose[marke]] = 1
    return himmel


def himmelsreste(f, himmel):
    h, w = himmel.shape
    r = max(2, w // 640)
    sicher = cv2.erode(himmel, np.ones((2 * r + 1, 2 * r + 1)))
    luft, da = umgebungsfarbe(f, sicher, w / 45)
    streuung = np.sqrt(np.clip(umgebungsfarbe(f**2, sicher, w / 45)[0] - luft**2, 0, None)).max(axis=2)
    grau = cv2.GaussianBlur(f.mean(axis=2), (0, 0), 0.8)
    gx, gy = cv2.Sobel(grau, cv2.CV_32F, 1, 0), cv2.Sobel(grau, cv2.CV_32F, 0, 1)
    kante = cv2.dilate(np.hypot(gx, gy), np.ones((3, 3)))
    ruhe = np.percentile(kante[sicher > 0], 97) if sicher.any() else 0
    abstand = np.abs(f - luft).max(axis=2)
    glatt = (kante < np.clip(ruhe * 1.5, 0.05, 0.16)) & (abstand < 0.07 + 2.2 * streuung) & (da > 1e-3)
    feld = ((himmel > 0) | glatt).astype(np.uint8)
    feld = cv2.morphologyEx(feld, cv2.MORPH_OPEN, np.ones((3, 3)))
    treffer = verbunden(feld, sicher > 0)
    neu = treffer & (himmel == 0)
    tiefe = cv2.distanceTransform((himmel == 0).astype(np.uint8), cv2.DIST_L2, 3)
    zahl, stuecke, werte, _ = cv2.connectedComponentsWithStats(neu.astype(np.uint8))
    tiefste = np.zeros(zahl, np.float32)
    np.maximum.at(tiefste, stuecke.ravel(), tiefe.ravel())
    weg = (werte[:, cv2.CC_STAT_AREA] < h * w * 0.012) & (tiefste < w * 0.06)
    weg[0] = False
    aus = himmel.copy()
    aus[weg[stuecke]] = 1
    aus = cv2.morphologyEx(aus, cv2.MORPH_CLOSE, np.ones((3, 3)))
    return loses_entfernen(aus)


def randkontrast(f, himmel):
    h, w = himmel.shape
    k = max(6, w // 160)
    kern = np.ones((k, k))
    oben = (cv2.dilate(1 - himmel, kern) & himmel).astype(np.uint8)
    unten = (cv2.dilate(himmel, kern) & (1 - himmel)).astype(np.uint8)
    luft, _ = umgebungsfarbe(f, oben, k)
    haus, _ = umgebungsfarbe(f, unten, k)
    saum = cv2.morphologyEx(himmel, cv2.MORPH_GRADIENT, np.ones((3, 3))) > 0
    saum[:3], saum[:, :3], saum[:, -3:] = False, False, False
    if saum.sum() < w * 0.3:
        return 0.0
    return float((np.abs(haus - luft).max(axis=2)[saum] > 0.09).mean())


def geaest(f, himmel, deckung):
    h, w = himmel.shape
    luft, da = umgebungsfarbe(f, cv2.erode(himmel, np.ones((9, 9))), w / 14)
    blau = (luft[..., 2] - luft[..., 0] > 0.2) & (da > 1e-4)
    if not blau.any():
        return None
    nahe = (np.abs(f - luft).max(axis=2) < 0.13) & (f[..., 2] - f[..., 0] > 0.1) & blau
    grau = cv2.GaussianBlur(f.mean(axis=2), (0, 0), 0.8)
    kante = np.hypot(cv2.Sobel(grau, cv2.CV_32F, 1, 0), cv2.Sobel(grau, cv2.CV_32F, 0, 1)) > 0.2
    breite = w // 60 * 2 + 1
    rauh = cv2.blur(kante.astype(np.float32), (breite, breite)) > 0.07
    dicht = cv2.blur(nahe.astype(np.float32), (breite, breite)) > 0.14
    dunkel = cv2.blur((nahe | (f.mean(axis=2) < luft.mean(axis=2) - 0.12)).astype(np.float32), (breite, breite)) > 0.5
    zone = (rauh & dicht & dunkel) | ((himmel == 0) & nahe & cv2.dilate((rauh & dicht).astype(np.uint8), np.ones((breite, breite))).astype(bool))
    am_himmel = verbunden(zone | (himmel > 0), himmel > 0)
    zone = cv2.GaussianBlur((zone & am_himmel).astype(np.float32), (0, 0), 2)
    if zone.max() < 0.1:
        return None
    holz, _ = umgebungsfarbe(f, ~nahe & (himmel == 0), w / 200)
    richtung = holz - luft
    anteil = ((f - luft) * richtung).sum(axis=2) / ((richtung**2).sum(axis=2) + 1e-3)
    neu = np.clip((anteil - 0.2) / 0.55, 0, 1)
    neu[nahe & (anteil < 0.35)] = 0
    a = np.clip(neu, 0.15, 1)[..., None]
    rein = np.minimum(np.clip((f - luft * (1 - a)) / a, 0, 1), np.maximum(holz.max(axis=2, keepdims=True), 0.05) * 1.4)
    return np.minimum(deckung, neu * zone + deckung * (1 - zone)), rein, zone[..., None] * (himmel == 0)[..., None]


def freistellen(bild, himmel, panorama=False):
    h, w = himmel.shape
    tief = min(h, int(np.flatnonzero(himmel.any(axis=1))[-1]) + w // 12)
    oben = rand_rechnen(bild[:tief].astype(np.float32) / 255, himmel[:tief], panorama)
    if oben is None or tief == h:
        return oben
    unten = np.dstack([bild[tief:].astype(np.float32) / 255, np.ones((h - tief, w), np.float32)])
    return np.vstack([oben, unten])


def rand_rechnen(f, himmel, panorama):
    himmel = himmelsreste(f, himmel.astype(np.uint8))
    if randkontrast(f, himmel) < 0.14:
        return None
    r = max(2, f.shape[1] // 560)
    kern = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    vorn = cv2.erode(1 - himmel, kern)
    hinten = cv2.erode(himmel, kern)
    luft, _ = umgebungsfarbe(f, hinten, r * 2.5)
    unruhe = np.sqrt(np.clip(umgebungsfarbe(f**2, hinten, r * 5)[0] - umgebungsfarbe(f, hinten, r * 5)[0] ** 2, 0, None)).max(axis=2)
    haus, nah = umgebungsfarbe(f, vorn, r * 1.5)
    richtung = haus - luft
    laenge = (richtung**2).sum(axis=2)
    anteil = ((f - luft) * richtung).sum(axis=2) / (laenge + 1e-4)
    weich = cv2.GaussianBlur((1 - himmel).astype(np.float32), (0, 0), 1.0)
    vertrauen = np.clip(laenge / 0.05, 0, 1) * (nah > 1e-3)
    sockel = np.clip(0.14 + 2.2 * unruhe / np.sqrt(laenge + 1e-4), 0.14, 0.5)
    deckung = np.clip((anteil - sockel) / (0.8 - sockel), 0, 1) * vertrauen + np.clip((weich - 0.4) / 0.5, 0, 1) * (1 - vertrauen)
    deckung[vorn > 0] = 1
    deckung[hinten > 0] = 0
    a = np.clip(deckung, 0.12, 1)[..., None]
    rein = np.clip((f - luft * (1 - a)) / a, 0, 1)
    band = ((vorn == 0) & (hinten == 0)).astype(np.float32)[..., None]
    grenze = np.where(nah[..., None] > 1e-3, np.maximum(haus.max(axis=2, keepdims=True), 0.02) * 1.35, 1)
    farbe = f * (1 - band) + np.minimum(rein, grenze) * band
    aeste = None if panorama else geaest(f, himmel, deckung)
    if aeste:
        deckung, holz, wo = aeste
        farbe = farbe * (1 - wo) + holz * wo
    return np.dstack([np.clip(farbe, 0, 1), deckung]).astype(np.float32)


def anschnitt_ausblenden(feld):
    deckung = feld[..., 3]
    hoch, breit = deckung.shape
    beruehrt = np.concatenate([[False], deckung[:4].mean(axis=0) > 0.5, [False]])
    grenzen = np.flatnonzero(beruehrt[1:] != beruehrt[:-1])
    verlust = np.zeros((hoch, breit), np.float32)
    for von, bis in zip(grenzen[::2], grenzen[1::2]):
        dicke = int(bis - von)
        spalten = np.zeros((1, breit), np.float32)
        rand = min(dicke // 2, breit // 80) + 1
        spalten[0, max(0, von - rand) : bis + rand] = 1
        staerke = cv2.GaussianBlur(spalten, (0, 0), min(dicke / 3, breit / 90) + 0.5)
        tiefe = max(6.0, min(hoch * 0.3, dicke * 2.5))
        rampe = np.clip(np.arange(hoch, dtype=np.float32) / tiefe, 0, 1)[:, None]
        verlust = np.maximum(verlust, staerke * (1 - rampe**1.3))
    deckung *= 1 - verlust


def speichern(feld, datei):
    h, w = feld.shape[:2]
    modus = "RGBA" if feld.shape[2] == 4 else "RGB"
    bild = Image.fromarray((feld * 255 + 0.5).astype(np.uint8), modus)
    if w > GROSS:
        w, h = GROSS, round(h * GROSS / w)
        bild = bild.resize((w, h), Image.LANCZOS)
    bild.save(os.path.join(ziel, f"{datei}.avif"), quality=52, speed=7)
    kleiner = bild.resize((KLEIN, round(h * KLEIN / w)), Image.LANCZOS) if w > KLEIN else bild
    kleiner.save(os.path.join(ziel, f"{datei}-klein.avif"), quality=50, speed=7)
    return w, h


def messen(foto, feld):
    w = 480
    h = round(foto.shape[0] * w / foto.shape[1])
    farbe = cv2.resize(foto, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    deckung = cv2.resize(feld[..., 3], (w, h), interpolation=cv2.INTER_AREA)
    himmel = cv2.erode((deckung < 0.03).astype(np.uint8), np.ones((3, 3))).astype(np.float32)
    if himmel.mean() < 0.01:
        return {"rest": 1.0}
    luft, _ = umgebungsfarbe(farbe, himmel, w / 24)
    nah = cv2.distanceTransform((himmel == 0).astype(np.uint8), cv2.DIST_L2, 3) < w * 0.09
    vorn = (deckung > 0.85) & nah
    gleich = vorn & (np.abs(farbe - luft).max(axis=2) < 0.09)
    hell = farbe @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    return {
        "rest": round(float(gleich.sum() / max(1, vorn.sum())), 3),
        "himmel": round(float(np.median(hell[himmel > 0])), 3),
        "vorn": round(float(hell[deckung > 0.5].mean()), 3),
    }


def bearbeiten(seher, name):
    bild = np.array(Image.open(os.path.join(roh, "fotos", kurz(name) + ".jpg")).convert("RGB"))
    panorama = name in handauswahl or bild.shape[1] > 1.9 * bild.shape[0]
    himmel, note = None, "ganzes Foto gewünscht"
    if name not in ganze_fotos:
        with torch.inference_mode():
            himmel, note = himmelsmaske(seher, bild, panorama)
    grau, nacht = lichtart(bild, himmel)
    feld, mitte, werte = bild.astype(np.float32) / 255, 0.5, {}
    frei = freistellen(bild, himmel, panorama) if himmel is not None else None
    if himmel is not None and frei is None:
        himmel, note = None, "Horizont verschwimmt"
    if himmel is not None:
        werte = messen(bild, frei)
        if werte["rest"] > 0.3:
            himmel, note, werte = None, "Himmel bleibt stehen", {}
    if himmel is not None:
        anschnitt_ausblenden(frei)
        zeilen = np.flatnonzero((frei[..., 3] > 0.3).sum(axis=1) > 1)
        feld = frei[max(0, int(zeilen[0] - bild.shape[0] * 0.012)) :]
    feld = feld[: int(feld.shape[1] * 1.35)]
    if himmel is not None:
        mitte = schwerpunkt(feld[..., 3])
    b, h = speichern(feld, kurz(name))
    return {"datei": f"{kurz(name)}.avif", "breite": b, "hoehe": h, "freigestellt": himmel is not None, "mitte": mitte, "nacht": nacht, "grau": grau, "note": note, **werte}


def sichern():
    with open(ergebnis + ".neu", "w", encoding="utf8") as datei:
        json.dump(fertig, datei, ensure_ascii=False)
    for versuch in range(40):
        try:
            return os.replace(ergebnis + ".neu", ergebnis)
        except PermissionError:
            time.sleep(0.05 * (versuch + 1))


def alle_fertigen():
    gefunden = set()
    for datei in os.listdir(roh):
        if datei.startswith("ergebnis-") and datei.endswith(".json"):
            with open(os.path.join(roh, datei), encoding="utf8") as inhalt:
                gefunden.update(json.load(inhalt))
    return gefunden


def beanspruchen(name):
    marke = os.path.join(ziel, kurz(name) + ".offen")
    if os.path.exists(marke) and time.time() - os.path.getmtime(marke) > VERALTET:
        os.remove(marke)
    try:
        os.close(os.open(marke, os.O_CREAT | os.O_EXCL))
    except FileExistsError:
        return None
    return marke


def warteschlange():
    try:
        with open(os.path.join(roh, "warteliste.json"), encoding="utf8") as datei:
            liste = json.load(datei)
    except (OSError, ValueError):
        return []
    getan = alle_fertigen()
    return [n for n in liste if n not in getan and os.path.exists(os.path.join(roh, "fotos", kurz(n) + ".jpg"))][:12]


os.makedirs(ziel, exist_ok=True)
ergebnis = os.path.join(roh, f"ergebnis-{arbeiter}.json")
fertig = {}
if os.path.exists(ergebnis):
    with open(ergebnis, encoding="utf8") as datei:
        fertig = json.load(datei)
with open(os.path.join(roh, "kandidaten.json"), encoding="utf8") as datei:
    handauswahl = {k["bild"] for liste in json.load(datei).values() for k in liste if k.get("hand")}
with open(os.path.join(roh, "ganz.json"), encoding="utf8") as datei:
    ganze_fotos = set(json.load(datei))
torch.set_num_threads(4)
seher = SAM2ImagePredictor(build_sam2("configs/sam2.1/sam2.1_hiera_s.yaml", modell, device="cpu"))
pausen = 0
while pausen < LEERLAUF:
    offen = warteschlange()
    pausen = 0 if offen else pausen + 1
    if not offen:
        time.sleep(15)
    for name in offen:
        marke = beanspruchen(name)
        if marke is None:
            continue
        if name not in alle_fertigen():
            try:
                fertig[name] = bearbeiten(seher, name)
            except Exception as fehler:
                fertig[name] = {"fehler": str(fehler)[:200]}
            sichern()
            if len(fertig) % 25 == 0:
                print(time.strftime("%H:%M:%S"), len(fertig), "bearbeitet,", sum(1 for e in fertig.values() if e.get("freigestellt")), "freigestellt", flush=True)
        os.remove(marke)
print("fertig", len(fertig))
