export const merken = {
  lesen(name: string): string | null {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  schreiben(name: string, wert: string | null): boolean {
    try {
      wert === null ? localStorage.removeItem(name) : localStorage.setItem(name, wert);
      return true;
    } catch {
      return false;
    }
  },
  liste<T>(name: string): T[] {
    try {
      const wert: unknown = JSON.parse(this.lesen(name) ?? "[]");
      return Array.isArray(wert) ? (wert as T[]) : [];
    } catch {
      return [];
    }
  },
};
