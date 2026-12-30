const RAD = Math.PI / 180;

export function sonnenstand(zeitpunkt: Date, lat: number, lon: number): { hoehe: number; azimut: number } {
  const tage = (zeitpunkt.getTime() - 946728000000) / 86400000;
  const g = (357.529 + 0.98560028 * tage) * RAD;
  const laenge = (280.459 + 0.98564736 * tage + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const schiefe = (23.439 - 0.00000036 * tage) * RAD;
  const rektaszension = Math.atan2(Math.cos(schiefe) * Math.sin(laenge), Math.cos(laenge));
  const neigung = Math.asin(Math.sin(schiefe) * Math.sin(laenge));
  const ortszeit = ((18.697374558 + 24.06570982441908 * tage) * 15 + lon) * RAD;
  const winkel = ortszeit - rektaszension;
  const breite = lat * RAD;
  const hoehe = Math.asin(Math.sin(breite) * Math.sin(neigung) + Math.cos(breite) * Math.cos(neigung) * Math.cos(winkel));
  const azimut = Math.atan2(-Math.sin(winkel), Math.tan(neigung) * Math.cos(breite) - Math.sin(breite) * Math.cos(winkel));
  return { hoehe: hoehe / RAD, azimut: (azimut / RAD + 360) % 360 };
}
