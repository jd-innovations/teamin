/**
 * Forecast lookup via Open-Meteo (free, no key, CORS-enabled). Used on web,
 * and on iOS until the WeatherKit bridge lands (see docs/plan Phase 3). The
 * Weather component only depends on `Forecast`, so swapping the source is a
 * one-file change.
 */

export interface Forecast {
  /** Air temperature at the event hour, °F. */
  temperatureF: number;
  /** Probability of precipitation at the event hour, 0–100. */
  precipitationChance: number;
  /** Human-readable condition, e.g. "Partly cloudy". */
  condition: string;
  /** Icon key for the monochrome Ionicons set. */
  icon: 'sunny' | 'partly-sunny' | 'cloudy' | 'rainy' | 'thunderstorm' | 'snow';
  /** High/low for the day, °F. */
  highF: number;
  lowF: number;
}

const FORECAST_HORIZON_DAYS = 16; // Open-Meteo's hourly forecast range

export function describeWmo(code: number): { condition: string; icon: Forecast['icon'] } {
  if (code === 0) return { condition: 'Clear', icon: 'sunny' };
  if (code <= 2) return { condition: 'Partly cloudy', icon: 'partly-sunny' };
  if (code === 3) return { condition: 'Overcast', icon: 'cloudy' };
  if (code <= 48) return { condition: 'Fog', icon: 'cloudy' };
  if (code <= 67) return { condition: 'Rain', icon: 'rainy' };
  if (code <= 77) return { condition: 'Snow', icon: 'snow' };
  if (code <= 82) return { condition: 'Showers', icon: 'rainy' };
  if (code <= 86) return { condition: 'Snow showers', icon: 'snow' };
  return { condition: 'Thunderstorm', icon: 'thunderstorm' };
}

export function isForecastAvailable(startsAt: string): boolean {
  const diffMs = new Date(startsAt).getTime() - Date.now();
  return diffMs > -3_600_000 && diffMs < FORECAST_HORIZON_DAYS * 86_400_000;
}

export async function fetchForecast(latitude: number, longitude: number, startsAt: string): Promise<Forecast | null> {
  if (!isForecastAvailable(startsAt)) return null;

  const day = startsAt.slice(0, 10);
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    daily: 'temperature_2m_max,temperature_2m_min',
    temperature_unit: 'fahrenheit',
    timezone: 'auto',
    start_date: day,
    end_date: day,
  });

  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
  if (!res.ok) throw new Error(`Forecast request failed (${res.status})`);
  const json = (await res.json()) as {
    hourly: { time: string[]; temperature_2m: number[]; precipitation_probability: number[]; weather_code: number[] };
    daily: { temperature_2m_max: number[]; temperature_2m_min: number[] };
  };

  // Pick the hour closest to the event start (times are in the location's zone).
  const target = new Date(startsAt).getTime();
  let best = 0;
  let bestDiff = Number.POSITIVE_INFINITY;
  json.hourly.time.forEach((t, i) => {
    const diff = Math.abs(new Date(t).getTime() - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  });

  const { condition, icon } = describeWmo(json.hourly.weather_code[best] ?? 0);
  return {
    temperatureF: Math.round(json.hourly.temperature_2m[best] ?? 0),
    precipitationChance: Math.round(json.hourly.precipitation_probability[best] ?? 0),
    condition,
    icon,
    highF: Math.round(json.daily.temperature_2m_max[0] ?? 0),
    lowF: Math.round(json.daily.temperature_2m_min[0] ?? 0),
  };
}

/** Current conditions "right now, wherever you are" for the home screen — distinct from fetchForecast's event-hour lookup. */
export interface CurrentConditions {
  temperatureF: number;
  feelsLikeF: number;
  condition: string;
  icon: Forecast['icon'];
  highF: number;
  lowF: number;
  precipitationChance: number;
  humidity: number;
}

export async function fetchCurrentConditions(latitude: number, longitude: number): Promise<CurrentConditions | null> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,weather_code',
    daily: 'temperature_2m_max,temperature_2m_min',
    temperature_unit: 'fahrenheit',
    timezone: 'auto',
  });

  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
  if (!res.ok) return null;
  const json = (await res.json()) as {
    current: {
      temperature_2m: number;
      apparent_temperature: number;
      relative_humidity_2m: number;
      precipitation_probability: number;
      weather_code: number;
    };
    daily: { temperature_2m_max: number[]; temperature_2m_min: number[] };
  };

  const { condition, icon } = describeWmo(json.current.weather_code ?? 0);
  return {
    temperatureF: Math.round(json.current.temperature_2m),
    feelsLikeF: Math.round(json.current.apparent_temperature),
    condition,
    icon,
    highF: Math.round(json.daily.temperature_2m_max[0] ?? 0),
    lowF: Math.round(json.daily.temperature_2m_min[0] ?? 0),
    precipitationChance: Math.round(json.current.precipitation_probability ?? 0),
    humidity: Math.round(json.current.relative_humidity_2m),
  };
}
