// talks to the Open-Meteo APIs (free, no API key needed)

const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

// small cache so the same city is not fetched again and again
const cache = new Map();
const CACHE_TIME = 10 * 60 * 1000; // 10 minutes

// WMO weather codes -> text
const codes = {
  0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
  45: 'Fog', 48: 'Rime fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow',
  80: 'Rain showers', 81: 'Rain showers', 82: 'Violent showers',
  95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail'
};

function describe(code) {
  return codes[code] || 'Unknown';
}

async function getJson(url) {
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  } catch (e) {
    const err = new Error('Weather service is not reachable right now. Try again later.');
    err.status = 502;
    throw err;
  }
  if (!response.ok) {
    const err = new Error('Weather service returned an error (' + response.status + ').');
    err.status = 502;
    throw err;
  }
  return response.json();
}

async function getForecast(city, unit, days) {
  const key = (city + '|' + unit + '|' + days).toLowerCase();
  const saved = cache.get(key);
  if (saved && Date.now() - saved.time < CACHE_TIME) {
    return saved.data;
  }

  // 1. city name -> latitude, longitude
  const geo = await getJson(GEO_URL + '?name=' + encodeURIComponent(city) + '&count=1&language=en');
  if (!geo.results || geo.results.length === 0) {
    const err = new Error('City "' + city + '" was not found');
    err.status = 404;
    throw err;
  }
  const place = geo.results[0];

  // 2. latitude, longitude -> current weather + daily forecast
  const url = FORECAST_URL +
    '?latitude=' + place.latitude +
    '&longitude=' + place.longitude +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset' +
    '&temperature_unit=' + unit +
    '&forecast_days=' + days +
    '&timezone=auto';
  const w = await getJson(url);

  const symbol = unit === 'fahrenheit' ? '°F' : '°C';

  const data = {
    place: place.name + (place.admin1 ? ', ' + place.admin1 : '') + (place.country ? ', ' + place.country : ''),
    lat: place.latitude,
    lon: place.longitude,
    timezone: w.timezone,
    symbol: symbol,
    current: {
      temp: w.current.temperature_2m,
      feels: w.current.apparent_temperature,
      humidity: w.current.relative_humidity_2m,
      wind: w.current.wind_speed_10m,
      text: describe(w.current.weather_code),
      time: w.current.time.replace('T', ' ')
    },
    daily: w.daily.time.map((date, i) => ({
      date: new Date(date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }),
      max: w.daily.temperature_2m_max[i],
      min: w.daily.temperature_2m_min[i],
      rain: w.daily.precipitation_probability_max[i],
      text: describe(w.daily.weather_code[i]),
      sunrise: w.daily.sunrise[i].slice(11),
      sunset: w.daily.sunset[i].slice(11)
    }))
  };

  cache.set(key, { time: Date.now(), data });
  return data;
}

module.exports = { getForecast };
