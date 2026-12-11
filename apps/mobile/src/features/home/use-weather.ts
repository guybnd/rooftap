// The phone's binding for core's useWeather. /api/weather lives on apps/web's
// server, so this resolves the configured server's origin and sends the
// session token (the web middleware sends a tokenless /api request to
// /login, which made the "forecast" the login page).
import { useWeather as useCoreWeather, type WeatherData, type WeatherFetcher } from '@homeup/core';
import { api, isNoServerError } from '@/lib/api-client';
import { writeWeatherCache } from '@/widgets/weather-cache';

export type { WeatherData };

const fetchWeather: WeatherFetcher = async (lat, lng) => {
  const res = await api.fetch(`/api/weather?lat=${lat}&lng=${lng}`).catch((err: unknown) => {
    throw isNoServerError(err) ? new Error('no server configured') : err;
  });
  if (!res.ok) throw new Error('weather fetch failed');
  const result = (await res.json()) as WeatherData;
  // HOUP-110: also persist to the widget's durable cache. The in-memory cache
  // is lost on process restart, which is when a cold headless widget task
  // needs a reading most.
  writeWeatherCache(result);
  return result;
};

export function useWeather(lat: number | null, lng: number | null): { data: WeatherData | null; error: boolean } {
  return useCoreWeather(lat, lng, fetchWeather);
}
