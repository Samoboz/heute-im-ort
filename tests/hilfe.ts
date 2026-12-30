import { readFileSync } from "node:fs";

export const antwort = (name: string) => readFileSync(new URL(`./antworten/${name}`, import.meta.url), "utf8");
export const JETZT = new Date((JSON.parse(antwort("zeitpunkt.json")) as { jetzt: string }).jetzt);
