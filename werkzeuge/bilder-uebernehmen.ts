import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const MINUTEN = 4;
const RUHE_MS = 15 * 60000;
const werkzeug = (name: string) => fileURLToPath(new URL(name, import.meta.url));
const warteliste = new URL("./roh/warteliste.json", import.meta.url);
const warten = (ms: number) => new Promise((fertig) => setTimeout(fertig, ms));
const uebernehmen = () => ["./bilder-zuordnen.ts", "./staedte-bauen.ts"].map((n) => execFileSync(process.execPath, [werkzeug(n)], { encoding: "utf8" }).trim())[0];

while (existsSync(warteliste) && Date.now() - statSync(warteliste).mtimeMs < RUHE_MS && (JSON.parse(readFileSync(warteliste, "utf8")) as string[]).length) {
  try {
    console.log(new Date().toTimeString().slice(0, 8), uebernehmen());
  } catch (fehler) {
    console.log((fehler as Error).message.slice(0, 200));
  }
  await warten(MINUTEN * 60000);
}
console.log("fertig,", uebernehmen());
