// Turns an Apple WeatherKit REST response into the small, source-neutral shape the app uses.
// No dependencies, so the app's Jest tests can import it (like calendar/ics.ts).

export type WeatherIcon = 'sunny' | 'partly-sunny' | 'cloudy' | 'rainy' | 'thunderstorm' | 'snow';

export interface WeatherReport {
  current: {
    temperatureF: number;
    feelsLikeF: number;
    condition: string;
    icon: WeatherIcon;
    humidity: number; // 0–100
    precipitationChance: number; // 0–100, from the current hour
    windMph: number;
    windDirection: string; // "W", "NE", …
    uvIndex: number;
  };
  /** Next ~10 days of hours, for event-time forecasts. */
  hourly: { time: string; temperatureF: number; precipitationChance: number; condition: string; icon: WeatherIcon }[];
  /** Up to 10 days; `date` is yyyy-mm-dd in the requested time zone. */
  daily: { date: string; highF: number; lowF: number; precipitationChance: number; condition: string; icon: WeatherIcon }[];
}

interface WkCurrent {
  temperature: number;
  temperatureApparent: number;
  conditionCode: string;
  humidity: number;
  uvIndex: number;
  windSpeed: number;
  windDirection: number;
}
interface WkHour {
  forecastStart: string;
  temperature: number;
  precipitationChance: number;
  conditionCode: string;
}
interface WkDay {
  forecastStart: string;
  temperatureMax: number;
  temperatureMin: number;
  precipitationChance: number;
  conditionCode: string;
}
export interface WkResponse {
  currentWeather?: WkCurrent;
  forecastHourly?: { hours?: WkHour[] };
  forecastDaily?: { days?: WkDay[] };
}

export const cToF = (c: number) => Math.round((c * 9) / 5 + 32);
export const kmhToMph = (k: number) => Math.round(k * 0.621371 * 10) / 10;
const pct = (fraction: number) => Math.round(Math.min(1, Math.max(0, fraction || 0)) * 100);

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function compass(degrees: number): string {
  const d = ((Number(degrees) % 360) + 360) % 360;
  return COMPASS[Math.round(d / 45) % 8];
}

/** WeatherKit condition codes ("MostlyCloudy", "ScatteredThunderstorms", …) → label and icon. */
export function describeCondition(code: string): { condition: string; icon: WeatherIcon } {
  const c = String(code || '');
  const words = c.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  const condition = words ? words[0].toUpperCase() + words.slice(1) : 'Unknown';
  let icon: WeatherIcon = 'cloudy';
  if (/Thunder|Storm|Hurricane|Tropical/.test(c)) icon = 'thunderstorm';
  else if (/Snow|Flurr|Sleet|Blizzard|Wintry|Hail|Freezing|Frigid/.test(c)) icon = 'snow';
  else if (/Rain|Drizzle|Shower/.test(c)) icon = 'rainy';
  else if (/^(Clear|Hot)$/.test(c)) icon = 'sunny';
  else if (/^(MostlyClear|PartlyCloudy)$/.test(c)) icon = 'partly-sunny';
  return { condition, icon };
}

/** yyyy-mm-dd of an instant in an IANA time zone. */
export function localDate(iso: string, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return iso.slice(0, 10);
  }
}

export function normalize(wk: WkResponse, timeZone: string): WeatherReport | null {
  const cur = wk.currentWeather;
  if (!cur) return null;
  const hours = wk.forecastHourly?.hours ?? [];
  const days = wk.forecastDaily?.days ?? [];
  const now = Date.now();
  const currentHour = hours.find((h) => new Date(h.forecastStart).getTime() + 3_600_000 > now) ?? hours[0];
  return {
    current: {
      temperatureF: cToF(cur.temperature),
      feelsLikeF: cToF(cur.temperatureApparent),
      ...describeCondition(cur.conditionCode),
      humidity: pct(cur.humidity),
      precipitationChance: pct(currentHour?.precipitationChance ?? 0),
      windMph: kmhToMph(cur.windSpeed),
      windDirection: compass(cur.windDirection),
      uvIndex: Math.round(cur.uvIndex ?? 0),
    },
    hourly: hours.map((h) => ({
      time: h.forecastStart,
      temperatureF: cToF(h.temperature),
      precipitationChance: pct(h.precipitationChance),
      ...describeCondition(h.conditionCode),
    })),
    daily: days.map((d) => ({
      date: localDate(d.forecastStart, timeZone),
      highF: cToF(d.temperatureMax),
      lowF: cToF(d.temperatureMin),
      precipitationChance: pct(d.precipitationChance),
      ...describeCondition(d.conditionCode),
    })),
  };
}

/** Coordinates rounded to 2 decimals (~1 km): the cache key, and all Apple ever sees. */
export function roundCoord(n: number): number {
  return Math.round(n * 100) / 100;
}

export function validInput(lat: unknown, lon: unknown, tz: unknown): { lat: number; lon: number; tz: string } | null {
  const la = Number(lat);
  const lo = Number(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo) || la < -90 || la > 90 || lo < -180 || lo > 180) return null;
  const zone = typeof tz === 'string' && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz) && tz.length <= 64 ? tz : 'UTC';
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
  } catch {
    return { lat: roundCoord(la), lon: roundCoord(lo), tz: 'UTC' };
  }
  return { lat: roundCoord(la), lon: roundCoord(lo), tz: zone };
}
