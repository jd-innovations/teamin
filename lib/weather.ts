import type { WeatherIcon, WeatherReport } from '../supabase/functions/weather/normalize';

import { supabase } from './supabase';

/**
 * Weather from Apple WeatherKit, through the `weather` edge function (docs/weather-design.md). The
 * function holds the Apple key, rounds coordinates to ~1 km and caches for 15 minutes; the app
 * only ever sees the normalized WeatherReport. Components keep using fetchForecast /
 * fetchCurrentConditions / fetchWeather and never know the source.
 *
 * Apple requires its attribution (the Apple Weather mark plus a legal link) wherever this data is
 * shown: components/WeatherAttribution.
 */

export type { WeatherIcon, WeatherReport };

export interface WeatherAttribution {
  logoLight: string | null;
  logoDark: string | null;
  serviceName: string;
  legalUrl: string;
}

export interface WeatherData {
  report: WeatherReport;
  attribution: WeatherAttribution;
}

/** Forecast for one event hour. */
export interface Forecast {
  temperatureF: number;
  precipitationChance: number;
  condition: string;
  icon: WeatherIcon;
  highF: number;
  lowF: number;
}

/** Right now at a place, for the Home card. */
export interface CurrentConditions {
  temperatureF: number;
  feelsLikeF: number;
  condition: string;
  icon: WeatherIcon;
  highF: number;
  lowF: number;
  precipitationChance: number;
  humidity: number;
}

// The Apple attribution arrives with every answer; screens with several weather badges show it
// once (useWeatherAttribution), so keep the latest here.
let attribution: WeatherAttribution | null = null;
const listeners = new Set<(a: WeatherAttribution) => void>();
function setAttribution(a: WeatherAttribution) {
  attribution = a;
  listeners.forEach((l) => l(a));
}
export function getWeatherAttribution(): WeatherAttribution | null {
  return attribution;
}
export function subscribeWeatherAttribution(listener: (a: WeatherAttribution) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const FORECAST_HORIZON_DAYS = 10; // WeatherKit hourly + daily range we request
const CACHE_MS = 10 * 60_000;
const FAILURE_CACHE_MS = 60_000;

const deviceTimeZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

// One request per rounded place at a time, shared by every card on screen.
const cache = new Map<string, { at: number; ttl: number; promise: Promise<WeatherData | null> }>();

export function fetchWeather(latitude: number, longitude: number): Promise<WeatherData | null> {
  const lat = Math.round(latitude * 100) / 100;
  const lon = Math.round(longitude * 100) / 100;
  const key = `${lat},${lon}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.promise;

  const entry = { at: Date.now(), ttl: CACHE_MS, promise: Promise.resolve<WeatherData | null>(null) };
  entry.promise = (async () => {
    if (!supabase) return null;
    const call = () => supabase!.functions.invoke('weather', { body: { lat, lon, tz: deviceTimeZone() } });
    let { data, error } = await call();
    // Right after launch the saved sign-in can still be expired (the token renews moments later), and the
    // function answers 401. Renew it and ask once more, so the card doesn't stay hidden.
    if ((error as { context?: { status?: number } } | null)?.context?.status === 401) {
      const { error: refreshError } = await supabase.auth.refreshSession();
      if (!refreshError) ({ data, error } = await call());
    }
    const result = !error && data && (data as WeatherData).report ? (data as WeatherData) : null;
    if (!result) entry.ttl = FAILURE_CACHE_MS;
    else setAttribution(result.attribution);
    return result;
  })().catch(() => {
    entry.ttl = FAILURE_CACHE_MS;
    return null;
  });
  cache.set(key, entry);
  return entry.promise;
}

export function isForecastAvailable(startsAt: string): boolean {
  const diffMs = new Date(startsAt).getTime() - Date.now();
  return diffMs > -3_600_000 && diffMs < FORECAST_HORIZON_DAYS * 86_400_000;
}

/** yyyy-mm-dd of an instant in the device's time zone (the zone the report's days use). */
function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function forecastAt(report: WeatherReport, startsAt: string): Forecast | null {
  const target = new Date(startsAt).getTime();
  let best: WeatherReport['hourly'][number] | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const h of report.hourly) {
    const diff = Math.abs(new Date(h.time).getTime() - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = h;
    }
  }
  if (!best || bestDiff > 90 * 60_000) return null;
  const day = report.daily.find((d) => d.date === dayKey(startsAt));
  return {
    temperatureF: best.temperatureF,
    precipitationChance: best.precipitationChance,
    condition: best.condition,
    icon: best.icon,
    highF: day?.highF ?? best.temperatureF,
    lowF: day?.lowF ?? best.temperatureF,
  };
}

export function currentFrom(report: WeatherReport): CurrentConditions {
  const today = report.daily[0];
  const c = report.current;
  return {
    temperatureF: c.temperatureF,
    feelsLikeF: c.feelsLikeF,
    condition: c.condition,
    icon: c.icon,
    highF: today?.highF ?? c.temperatureF,
    lowF: today?.lowF ?? c.temperatureF,
    precipitationChance: c.precipitationChance,
    humidity: c.humidity,
  };
}

export async function fetchForecast(latitude: number, longitude: number, startsAt: string): Promise<Forecast | null> {
  if (!isForecastAvailable(startsAt)) return null;
  const data = await fetchWeather(latitude, longitude);
  return data ? forecastAt(data.report, startsAt) : null;
}

export async function fetchCurrentConditions(latitude: number, longitude: number): Promise<CurrentConditions | null> {
  const data = await fetchWeather(latitude, longitude);
  return data ? currentFrom(data.report) : null;
}

/** UV index → the word Apple Weather uses. */
export function uvLabel(uv: number): string {
  if (uv <= 2) return 'Low';
  if (uv <= 5) return 'Moderate';
  if (uv <= 7) return 'High';
  if (uv <= 10) return 'Very high';
  return 'Extreme';
}
