const RAND = "(?<![\\p{L}\\d])";
const wort = (muster: string) => new RegExp(`${RAND}${muster}(?![\\p{L}\\d])`, "gu");

const WEG: RegExp[] = [
  /\s*[-,]?\s*\bA[lk]D\s*:?\s*[\d./-]+/g,
  /\s*\((DEGES|km|Km|KM)[^)]*\)/g,
  wort("DEGES"),
  /^[A-Z]\.[A-Z\d.]+\s*[-:]?\s*(PJ\s+)?/,
  /\bB\.K\.\d+\s*E?\s*/g,
  /\s*,?\s*\(?\b[Kk]m:? ?\d[\d.,+]*( ?(-|–|bis) ?\d[\d.,+]*)?\)?/g,
  /\s*\((AS|AK|AD|Parkplatz)\)/g,
  wort("(AS|BAB)"),
  /\s*\bB[Ww] ?\d+ ?[a-z]?\b/g,
  /^A\s?\d+[a-z]?(\s?(Ost|West|Nord|Süd))?\s*[-:,]?\s*/,
];
const STRECKE = /^(A\s?\d+\s*[-:,]?\s*)?von .+? \((AS|AK|AD|Rastplatz|Raststaette|Raststätte|Parkplatz|Tank[^)]*)\)( nach .+? \((AS|AK|AD|Rastplatz|Raststaette|Raststätte|Parkplatz|Tank[^)]*)\))?\s+(?=\p{Lu})/iu;
const TAETIGKEITEN: [RegExp, string][] = [
  [/grenzkontroll/i, "Grenzkontrolle"],
  [/unfall|brandschad|-brand\b/i, "Unfallschaden wird beseitigt"],
  [/(ersatz|brücken)neubau|neubau.*(brücke|\bbw\b|\btb\b)|\bENB\b/i, "Neubau einer Brücke"],
  [/brücke|\bB[Ww]\b|\bTB\b|überführung|\bÜKO\b|bauwerk/i, "Arbeiten an einer Brücke"],
  [/fahrbahn|grunderneuerung|grundhaft|\bFBE\b|\bFDE\b|asphalt|deckschicht/i, "Fahrbahn wird erneuert"],
  [/schutzeinricht|schutzplank|\bBSW\b/i, "Arbeiten an Schutzplanken"],
  [/lärmschutz|\bN?LSW\b/i, "Arbeiten am Lärmschutz"],
  [/tunnel/i, "Arbeiten im Tunnel"],
  [/rastplatz|\bPWC\b|parkplatz/i, "Arbeiten an einem Rastplatz"],
  [/ausbau|verbreiterung|streifig/i, "Autobahn wird ausgebaut"],
  [/grünpflege|gehölz|baumfäll/i, "Grünpflege"],
  [/leitung|kabel/i, "Leitungsarbeiten"],
  [/verkehrszeichen|beschilder|hinweistafel|wegweis/i, "Arbeiten an Schildern"],
];
const UNLESBAR = /_|\b\d{3}[a-z]\b|^Sonstiges$|\p{L},\d|\s-\d| (für|und|der|die|des|am|an|von|bis|in|bei|mit)$|\d{4,}|\d-\d|\d{2} \d{3}|\bNr\b|\(\s|\p{L}--|\b\p{Lu}\.\d|\b\d\. ?(BA|TA)\b|\b(Kr|Ri|Sst|Betr|Rifa|br)\.|(?<![\p{L}\d])(?!(LKW|PKW|DB|II|III|IV|[ABLK]\d+)(?![\p{L}\d]))(\p{Lu}{2,}\d*|\p{Lu}\d+\p{Ll}?)(?![\p{L}\d])/u;
const LESBAR: [RegExp, string][] = [
  [wort("(Ersatzneubau|Neubau|ENB) (des |der )?BW [A-Z]?\\d[\\w.-]*"), "Brückenneubau"],
  [wort("AK"), "Kreuz"],
  [wort("AD"), "Dreieck"],
  [/\b(Autobahnk|K)reuz Kreuz\b/g, "Kreuz"],
  [/\b(Autobahnd|D)reieck Dreieck\b/g, "Dreieck"],
  [/(?<=\p{L})str\./gu, "straße"],
  [/(?<=\p{L})br\./gu, "brücke"],
  [wort("Str\\."), "Straße"],
  [/Raststaette/g, "Raststätte"],
  [wort("beide (FR|RF)"), "beide Richtungen"],
  [wort("Bauwerksarbeiten"), "Arbeiten an Bauwerken"],
  [wort("BW ?\\d[\\w.-]*"), "Brücke"],
  [wort("BW (?=\\p{Lu}[\\p{L}-]*(brücke|überführung|unterführung))"), ""],
  [/(?<![\p{L}\d])BW-(?=\p{L})/gu, "Brücken-"],
  [wort("BW"), "Brücke"],
  [wort("TB"), "Talbrücke"],
  [wort("N?LSW"), "Lärmschutzwand"],
  [wort("PWC(-| )?Anlage"), "Rastplatz"],
  [wort("PWC( |-)PP|PWC"), "Rastplatz"],
  [wort("FBE"), "Fahrbahnerneuerung"],
  [wort("FB-Übergang"), "Übergang der Fahrbahn"],
  [wort("FB"), "Fahrbahn"],
  [wort("ENB"), "Ersatzneubau"],
  [wort("ÜF"), "Überführung"],
  [wort("UF"), "Unterführung"],
  [wort("BSW"), "Schutzwand"],
  [wort("LG(?= \\p{Lu})"), "Landesgrenze"],
  [wort("RF beide"), "beide Richtungen"],
  [wort("RF H|RF S"), ""],
  [wort("(RiFa|RF|FR|Ri)\\.?(?= )"), "Richtung"],
  [wort("Ern\\."), "Erneuerung"],
  [wort("San\\."), "Sanierung"],
  [wort("[Zz]w\\."), "zwischen"],
  [wort("inkl\\."), "mit"],
  [wort("bzw\\."), "oder"],
  [wort("u\\."), "und"],
  [wort("ü\\."), "über"],
  [wort("Anbind\\."), "Anbindung"],
  [wort("Baust\\."), "Baustelle"],
  [wort("Vorl\\."), "vorläufige"],
  [/\bKR-/g, "Krefeld-"],
  [/\bDU-/g, "Duisburg-"],
  [/\bMG-/g, "Mönchengladbach-"],
];

export function ausgeschrieben(text: string): string {
  const ohne = WEG.reduce((t, muster) => t.replace(muster, " "), text);
  return LESBAR.reduce((t, [von, nach]) => t.replace(von, nach), ohne)
    .replace(/\(\s*\)/g, " ")
    .replace(/\s+([,.)])/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/^[\s,:;–-]+|[\s,:;–-]+$/g, "")
    .trim();
}

export function verstaendlich(text: string): string {
  const arbeit = text.replace(STRECKE, "");
  const name = ausgeschrieben(arbeit);
  if (name.length < 4 || UNLESBAR.test(name)) return TAETIGKEITEN.find(([muster]) => muster.test(arbeit))?.[1] ?? "Bauarbeiten";
  return name[0]!.toLocaleUpperCase("de") + name.slice(1);
}
