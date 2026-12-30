import type { Farbe, Himmelsbild } from "../src/himmelsfarben.ts";

interface Himmelsdaten {
  hoehe: number;
  azimut: number;
  wolken: number;
  regen: number;
  wind: number;
  zustand: string;
  bild: Himmelsbild;
}

const ECKEN = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const HIMMEL = `precision highp float;
uniform vec2 groesse;uniform float zeit,wolken,hoehe,wind;uniform vec2 sonne;
uniform vec3 oben,mitte,unten,hell,dunkel;
float zufall(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float rauschen(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
return mix(mix(zufall(i),zufall(i+vec2(1.,0.)),f.x),mix(zufall(i+vec2(0.,1.)),zufall(i+vec2(1.,1.)),f.x),f.y);}
float schichten(vec2 p){float s=0.,a=.5;mat2 d=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<6;i++){s+=a*rauschen(p);p=d*p+7.3;a*=.5;}return s;}
float dichte(vec2 p){float w=schichten(p*.55+3.);return schichten(p+vec2(w*1.1,w*.5))*.78+w*.24;}
void main(){
vec2 uv=gl_FragCoord.xy/groesse;float y=1.-uv.y;float seite=groesse.x/groesse.y;
vec3 f=mix(oben,mitte,smoothstep(0.,.55,y));f=mix(f,unten,smoothstep(.4,1.02,y));
vec2 zurSonne=vec2((uv.x-sonne.x)*seite,y-sonne.y);float fern=length(zurSonne);
float tag=smoothstep(-6.,8.,hoehe);
vec3 warm=mix(vec3(1.,.62,.34),vec3(1.,.95,.84),smoothstep(0.,22.,hoehe));
f+=warm*exp(-fern*2.6)*.26*tag*(1.-wolken*.75);
f+=warm*exp(-fern*11.)*.5*tag*(1.-wolken*.8);
float tiefe=1./(1.18-y*.86);
vec2 p=vec2((uv.x-.5)*seite*1.5,0.)*tiefe+vec2(0.,tiefe*2.1);
p+=vec2(zeit*wind,zeit*wind*.18);
float d=dichte(p);float grenze=mix(.72,.3,pow(wolken,.8));
float decke=smoothstep(grenze,grenze+mix(.2,.34,wolken),d);
float licht=dichte(p+normalize(vec2(sonne.x-uv.x,-.45)+.0001)*.16);
float bauch=schichten(p*vec2(.62,.9)+vec2(11.,4.)+d*.5);
float helle=clamp(.62+(d-licht)*3.4-(d-grenze)*.7+(bauch-.47)*2.6*wolken,0.,1.);
vec3 w=mix(dunkel,hell,helle);
w+=warm*exp(-fern*3.4)*.2*tag*(1.-wolken*.6)*(1.-decke*.5);
decke*=mix(.9,.97,wolken)*smoothstep(1.02,.66,y*.92);
if(hoehe<-4.&&wolken<.85){vec2 g=gl_FragCoord.xy/2.6;vec2 z=floor(g);float s=zufall(z);
float funkeln=.65+.35*sin(zeit*.05*(20.+s*60.)+s*90.);
float punkt=step(.9955,s)*smoothstep(.5,.05,length(fract(g)-.5));
f+=vec3(.86,.91,1.)*punkt*funkeln*(1.-decke)*(1.-wolken)*smoothstep(-4.,-12.,hoehe)*(1.-y*.75);}
f=mix(f,w,decke);f+=(zufall(gl_FragCoord.xy+zeit)-.5)/160.;
gl_FragColor=vec4(f,1.);}`;

const ruhig = matchMedia("(prefers-reduced-motion: reduce)");

function sichtbarBleiben(element: Element, laufen: (an: boolean) => void): () => void {
  let imBild = true;
  const pruefen = () => laufen(imBild && !document.hidden && !ruhig.matches);
  const beobachter = new IntersectionObserver(([e]) => {
    imBild = e!.isIntersecting;
    pruefen();
  });
  beobachter.observe(element);
  document.addEventListener("visibilitychange", pruefen);
  ruhig.addEventListener("change", pruefen);
  return () => {
    beobachter.disconnect();
    document.removeEventListener("visibilitychange", pruefen);
    ruhig.removeEventListener("change", pruefen);
    laufen(false);
  };
}

function schleife(bilderJeSekunde: number, malen: (sekunden: number) => void): (an: boolean) => void {
  let nummer = 0;
  let zuletzt = 0;
  const schritt = (t: number) => {
    nummer = requestAnimationFrame(schritt);
    if (t - zuletzt < 1000 / bilderJeSekunde - 2) return;
    zuletzt = t;
    malen(t / 1000);
  };
  return (an) => {
    cancelAnimationFrame(nummer);
    if (an) nummer = requestAnimationFrame(schritt);
  };
}

function wolkenhimmel(flaeche: HTMLCanvasElement, d: Himmelsdaten): (() => void) | null {
  const gl = flaeche.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  const programm = gl.createProgram()!;
  for (const [art, text] of [[gl.VERTEX_SHADER, ECKEN], [gl.FRAGMENT_SHADER, HIMMEL]] as const) {
    const teil = gl.createShader(art)!;
    gl.shaderSource(teil, text);
    gl.compileShader(teil);
    gl.attachShader(programm, teil);
  }
  gl.linkProgram(programm);
  if (!gl.getProgramParameter(programm, gl.LINK_STATUS)) return null;
  gl.useProgram(programm);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(programm, 0, "a");
  gl.vertexAttribPointer(gl.getAttribLocation(programm, "a"), 2, gl.FLOAT, false, 0, 0);
  const wo = (name: string) => gl.getUniformLocation(programm, name);
  const farbe = (name: string, f: Farbe) => gl.uniform3f(wo(name), f[0] / 255, f[1] / 255, f[2] / 255);
  farbe("oben", d.bild.oben);
  farbe("mitte", d.bild.mitte);
  farbe("unten", d.bild.unten);
  farbe("hell", d.bild.wolkeHell);
  farbe("dunkel", d.bild.wolkeDunkel);
  gl.uniform1f(wo("wolken"), d.wolken / 100);
  gl.uniform1f(wo("hoehe"), d.hoehe);
  gl.uniform1f(wo("wind"), 0.004 + Math.min(60, d.wind) * 0.0005);
  gl.uniform2f(wo("sonne"), Math.min(0.92, Math.max(0.08, (d.azimut - 80) / 200)), Math.max(0.06, 0.8 - d.hoehe / 75));
  const zeit = wo("zeit");
  const groesse = wo("groesse");
  const beginn = (Date.now() / 1000) % 5000;
  const malen = (sekunden: number) => {
    gl.uniform1f(zeit, beginn + sekunden);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const messen = () => {
    const faktor = Math.min(0.6, 900 / flaeche.clientWidth);
    flaeche.width = Math.max(1, Math.round(flaeche.clientWidth * faktor));
    flaeche.height = Math.max(1, Math.round(flaeche.clientHeight * faktor));
    gl.viewport(0, 0, flaeche.width, flaeche.height);
    gl.uniform2f(groesse, flaeche.width, flaeche.height);
    malen(performance.now() / 1000);
  };
  const waechter = new ResizeObserver(messen);
  waechter.observe(flaeche);
  messen();
  flaeche.classList.add("da");
  const ende = sichtbarBleiben(flaeche, schleife(24, malen));
  return () => {
    ende();
    waechter.disconnect();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}

function niederschlag(flaeche: HTMLCanvasElement, d: Himmelsdaten): (() => void) | null {
  const schnee = /snow|sleet/.test(d.zustand);
  const nass = d.regen >= 0.1 || /rain|sleet|snow|thunder|hail/.test(d.zustand);
  const stift = flaeche.getContext("2d");
  if (!nass || !stift || ruhig.matches) return null;
  const menge = Math.min(1, 0.35 + d.regen / 3);
  const tropfen = Array.from({ length: Math.round((schnee ? 110 : 150) * menge) }, () => ({ x: Math.random(), y: Math.random(), n: 0.4 + Math.random() * 0.6 }));
  const messen = () => {
    const dichte = Math.min(2, devicePixelRatio);
    flaeche.width = flaeche.clientWidth * dichte;
    flaeche.height = flaeche.clientHeight * dichte;
    stift.setTransform(dichte, 0, 0, dichte, 0, 0);
  };
  const waechter = new ResizeObserver(messen);
  waechter.observe(flaeche);
  messen();
  let zuletzt = 0;
  const malen = (sekunden: number) => {
    const schritt = Math.min(0.05, sekunden - zuletzt);
    zuletzt = sekunden;
    const [b, h] = [flaeche.clientWidth, flaeche.clientHeight];
    stift.clearRect(0, 0, b, h);
    const ton = d.bild.schrift === "hell" ? "214,226,240" : schnee ? "255,255,255" : "70,92,112";
    for (const t of tropfen) {
      t.y += (schritt * (schnee ? 60 : 760) * t.n) / h;
      t.x += (schritt * (schnee ? Math.sin(sekunden * t.n + t.n * 40) * 18 : -60 * t.n - d.wind)) / b;
      if (t.y > 1.02) [t.y, t.x] = [-0.05, Math.random() * 1.1];
      if (t.x < -0.05) t.x += 1.1;
      if (schnee) {
        stift.fillStyle = `rgba(${ton},${0.85 * t.n})`;
        stift.beginPath();
        stift.arc(t.x * b, t.y * h, 1 + 2.2 * t.n, 0, 7);
        stift.fill();
      } else {
        stift.strokeStyle = `rgba(${ton},${0.34 * t.n})`;
        stift.lineWidth = 0.7 + t.n * 0.6;
        stift.beginPath();
        stift.moveTo(t.x * b, t.y * h);
        stift.lineTo(t.x * b - 2 - d.wind * 0.06, t.y * h + 17 * t.n);
        stift.stroke();
      }
    }
  };
  const ende = sichtbarBleiben(flaeche, schleife(60, malen));
  return () => {
    ende();
    waechter.disconnect();
  };
}

export function himmelZeigen(): () => void {
  const flaeche = document.querySelector<HTMLCanvasElement>("#himmel");
  const regen = document.querySelector<HTMLCanvasElement>("#niederschlag");
  if (!flaeche?.dataset.himmel) return () => {};
  const daten = JSON.parse(flaeche.dataset.himmel) as Himmelsdaten;
  const enden = [wolkenhimmel(flaeche, daten), regen && niederschlag(regen, daten)];
  return () => enden.forEach((e) => e?.());
}
