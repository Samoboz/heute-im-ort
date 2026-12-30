import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

export interface Datei {
  typ: string;
  roh: Buffer;
  br: Buffer | null;
  gz: Buffer | null;
}

const TYPEN: Record<string, string> = {
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
  webp: "image/webp",
  avif: "image/avif",
  png: "image/png",
  woff2: "font/woff2",
};

const wurzel = (pfad: string) => new URL(`../${pfad}`, import.meta.url);
const GETEILTE = ["himmelsfarben", "zeit"];
const paket = "node_modules/@fontsource-variable";
const FREMDE: Record<string, string> = {
  "sofia.woff2": `${paket}/sofia-sans/files/sofia-sans-latin-wght-normal.woff2`,
  "schmal.woff2": `${paket}/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2`,
  "leaflet.js": "node_modules/leaflet/dist/leaflet-src.esm.js",
  "leaflet.css": "node_modules/leaflet/dist/leaflet.css",
};

export const typVon = (name: string) => TYPEN[name.split(".").at(-1) ?? ""] ?? "application/octet-stream";

function packen(name: string, roh: Buffer): Datei {
  const text = /\.(css|js|svg)$/.test(name);
  return {
    typ: typVon(name),
    roh,
    br: text ? brotliCompressSync(roh, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) : null,
    gz: text ? gzipSync(roh) : null,
  };
}

const alsBrowsercode = (quelle: string) =>
  stripTypeScriptTypes(quelle)
    .replace(/(from |import\()"(?:\.\.\/src\/|\.\/)([\w-]+)\.ts"/g, '$1"./$2.js"')
    .replace(/(from |import\()"leaflet"/g, '$1"./leaflet.js"');

interface Vorrat {
  fassung: string;
  dateien: Map<string, Datei>;
}

let vorrat: Vorrat | null = null;

export const dateienLaden = (): Vorrat => (vorrat ??= lesen());

function lesen(): Vorrat {
  const inhalte = new Map<string, Buffer>();
  for (const name of readdirSync(wurzel("web"))) {
    if (name.endsWith(".ts")) inhalte.set(name.replace(".ts", ".js"), Buffer.from(alsBrowsercode(readFileSync(wurzel(`web/${name}`), "utf8"))));
    else if (/\.(css|svg|png)$/.test(name)) inhalte.set(name, readFileSync(wurzel(`web/${name}`)));
  }
  for (const name of GETEILTE) inhalte.set(`${name}.js`, Buffer.from(alsBrowsercode(readFileSync(wurzel(`src/${name}.ts`), "utf8"))));
  for (const name of readdirSync(wurzel("web/bilder"))) inhalte.set(name, readFileSync(wurzel(`web/bilder/${name}`)));
  for (const [name, pfad] of Object.entries(FREMDE)) if (existsSync(wurzel(pfad))) inhalte.set(name, readFileSync(wurzel(pfad)));
  const summe = createHash("sha256");
  for (const [name, roh] of [...inhalte].sort(([a], [b]) => a.localeCompare(b))) summe.update(name).update(roh);
  return { fassung: summe.digest("hex").slice(0, 10), dateien: new Map([...inhalte].map(([name, roh]) => [name, packen(name, roh)])) };
}
