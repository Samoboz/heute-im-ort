import { writeFileSync } from "node:fs";
import { ergebnisseLesen, stadtbild, wahl } from "./bildwahl.ts";

const ergebnisse = ergebnisseLesen();
const bilder = Object.fromEntries(wahl.map((s) => [s.id, stadtbild(s.kandidaten, ergebnisse)] as const).filter(([, b]) => b));
writeFileSync(new URL("./roh/bilder.json", import.meta.url), JSON.stringify(bilder));
const frei = Object.values(bilder).filter((b) => b!.freigestellt).length;
console.log(`${Object.keys(bilder).length} von ${wahl.length} Städten mit Foto, davon ${frei} freigestellt, ${Object.keys(ergebnisse).length} Fotos bearbeitet`);
