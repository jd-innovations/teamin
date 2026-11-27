import { compass, describeCondition, normalize, validInput } from '../supabase/functions/weather/normalize';
import { forecastAt, uvLabel } from '@/lib/weather';

jest.mock('@/lib/supabase', () => ({ supabase: null }));

const hourIso = (h: number) => new Date(Date.UTC(2026, 11, 1, h)).toISOString();

const wk = {
  currentWeather: { temperature: 21, temperatureApparent: 24.5, conditionCode: 'MostlyCloudy', humidity: 0.62, uvIndex: 2, windSpeed: 21, windDirection: 270 },
  forecastHourly: {
    hours: [
      { forecastStart: hourIso(17), temperature: 20, precipitationChance: 0.1, conditionCode: 'Cloudy' },
      { forecastStart: hourIso(18), temperature: 22, precipitationChance: 0.75, conditionCode: 'ScatteredThunderstorms' },
    ],
  },
  forecastDaily: {
    days: [{ forecastStart: '2026-12-01T05:00:00Z', temperatureMax: 23, temperatureMin: 15, precipitationChance: 0.75, conditionCode: 'Rain' }],
  },
};

describe('normalize (WeatherKit → app shape)', () => {
  const r = normalize(wk, 'America/New_York')!;

  it('converts units and labels', () => {
    expect(r.current).toMatchObject({ temperatureF: 70, feelsLikeF: 76, condition: 'Mostly cloudy', icon: 'cloudy', humidity: 62, windMph: 13, windDirection: 'W', uvIndex: 2 });
    expect(r.daily[0]).toMatchObject({ date: '2026-12-01', highF: 73, lowF: 59, precipitationChance: 75, icon: 'rainy' });
    expect(r.hourly[1]).toMatchObject({ temperatureF: 72, precipitationChance: 75, icon: 'thunderstorm' });
  });

  it('returns null without current weather', () => {
    expect(normalize({}, 'UTC')).toBeNull();
  });

  it('maps condition codes to icons', () => {
    expect(describeCondition('Clear').icon).toBe('sunny');
    expect(describeCondition('MostlyClear').icon).toBe('partly-sunny');
    expect(describeCondition('HeavySnow').icon).toBe('snow');
    expect(describeCondition('Drizzle').icon).toBe('rainy');
    expect(describeCondition('').condition).toBe('Unknown');
    expect(compass(-45)).toBe('NW');
    expect(compass(359)).toBe('N');
  });
});

describe('validInput', () => {
  it('rounds coordinates to ~1 km and checks the time zone', () => {
    expect(validInput(27.49876, -82.5748, 'America/New_York')).toEqual({ lat: 27.5, lon: -82.57, tz: 'America/New_York' });
    expect(validInput('27.5', '-82.5', 'Not/AZone')?.tz).toBe('UTC');
    expect(validInput(27.5, -82.5, '../../etc')?.tz).toBe('UTC');
  });

  it('rejects impossible coordinates', () => {
    expect(validInput(91, 0, 'UTC')).toBeNull();
    expect(validInput(0, 'abc', 'UTC')).toBeNull();
    expect(validInput(Number.NaN, 0, 'UTC')).toBeNull();
  });
});

describe('forecastAt', () => {
  const r = normalize(wk, 'UTC')!;
  it('picks the closest hour within 90 minutes', () => {
    expect(forecastAt(r, hourIso(18))?.precipitationChance).toBe(75);
    expect(forecastAt(r, new Date(Date.UTC(2026, 11, 1, 23)).toISOString())).toBeNull();
  });
  it('labels UV like Apple Weather', () => {
    expect([0, 3, 6, 9, 11].map(uvLabel)).toEqual(['Low', 'Moderate', 'High', 'Very high', 'Extreme']);
  });
});
