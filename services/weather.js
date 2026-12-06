// gets the weather for a city
// main source: Open-Meteo (free, no API key)
// backup: Photon (city search) + MET Norway (forecast), used when Open-Meteo
// is down or blocks us with 429 (this happens on Render because many apps share the same IP)

const SunCalc = require('suncalc');
const tzlookup = require('@photostructure/tz-lookup');

const HEADERS = { 'User-Agent': 'SkyCast/1.0 (student project)' };

// cache so the same city is not fetched again and again
const cache = new Map();
const CACHE_TIME = 15 * 60 * 1000; // 15 minutes

// WMO weather codes (Open-Meteo) -> text
const wmoCodes = {
  0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
  45: 'Fog', 48: 'Rime fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow',
  80: 'Rain showers', 81: 'Rain showers', 82: 'Violent showers',
  95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail'
};

// MET Norway symbol codes -> text
const metCodes = {
  clearsky: 'Clear sky', fair: 'Mainly clear', partlycloudy: 'Partly cloudy', cloudy: 'Overcast',
  fog: 'Fog', lightrain: 'Light rain', rain: 'Rain', heavyrain: 'Heavy rain',
  lightrainshowers: 'Rain showers', rainshowers: 'Rain showers', heavyrainshowers: 'Heavy showers',
  lightsleet: 'Sleet', sleet: 'Sleet', heavysleet: 'Sleet',
  lightsnow: 'Light snow', snow: 'Snow', heavysnow: 'Heavy snow',
  lightsnowshowers: 'Snow showers', snowshowers: 'Snow showers'
};

function metText(symbol) {
  if (!symbol) return 'Unknown';
  const name = symbol.split('_')[0];
  if (name.includes('thunder')) return 'Thunderstorm';
  return metCodes[name] || 'Unknown';
}

function makeError(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function getJson(url) {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(8000) });
  if (!response.ok) {
    throw makeError(url.split('/')[2] + ' returned ' + response.status, 502);
  }
  return response.json();
}

// ---------- helpers for dates in the city's own timezone ----------

function localDate(d, tz) {
  // gives 2026-12-06
  return d.toLocaleDateString('en-CA', { timeZone: tz });
}

function localTime(d, tz) {
  // gives 18:30
  return d.toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
}

function dayLabel(dateStr) {
  return new Date(dateStr).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function sunTimes(dateStr, lat, lon, tz) {
  const t = SunCalc.getTimes(new Date(dateStr + 'T12:00:00Z'), lat, lon);
  return { sunrise: localTime(t.sunrise, tz), sunset: localTime(t.sunset, tz) };
}

function round(n) {
  return Math.round(n * 10) / 10;
}

// ---------- step 1: city name -> latitude, longitude ----------

async function findCity(city) {
  try {
    const geo = await getJson('https://geocoding-api.open-meteo.com/v1/search?name=' +
      encodeURIComponent(city) + '&count=1&language=en');
    if (!geo.results || geo.results.length === 0) return null;
    const p = geo.results[0];
    return {
      name: [p.name, p.admin1, p.country].filter(Boolean).join(', '),
      lat: p.latitude,
      lon: p.longitude,
      tz: p.timezone || tzlookup(p.latitude, p.longitude)
    };
  } catch (e) {
    console.log('Open-Meteo geocoding failed (' + e.message + '), trying Photon');
  }

  const res = await getJson('https://photon.komoot.io/api/?q=' + encodeURIComponent(city) +
    '&limit=1&lang=en&osm_tag=place');
  if (!res.features || res.features.length === 0) return null;
  const f = res.features[0];
  const lon = f.geometry.coordinates[0];
  const lat = f.geometry.coordinates[1];
  return {
    name: [f.properties.name, f.properties.state, f.properties.country].filter(Boolean).join(', '),
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
    tz: tzlookup(lat, lon)
  };
}

// ---------- step 2a: forecast from Open-Meteo ----------

async function fromOpenMeteo(place, unit, days) {
  const w = await getJson('https://api.open-meteo.com/v1/forecast' +
    '?latitude=' + place.lat + '&longitude=' + place.lon +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum' +
    '&temperature_unit=' + unit + '&forecast_days=' + days + '&timezone=auto');

  return {
    source: 'Open-Meteo',
    current: {
      temp: w.current.temperature_2m,
      feels: w.current.apparent_temperature,
      humidity: w.current.relative_humidity_2m,
      wind: w.current.wind_speed_10m,
      text: wmoCodes[w.current.weather_code] || 'Unknown',
      time: w.current.time.replace('T', ' ')
    },
    daily: w.daily.time.map((date, i) => ({
      date: date,
      max: w.daily.temperature_2m_max[i],
      min: w.daily.temperature_2m_min[i],
      rain: w.daily.precipitation_sum[i],
      text: wmoCodes[w.daily.weather_code[i]] || 'Unknown'
    }))
  };
}

// ---------- step 2b: forecast from MET Norway (backup) ----------

async function fromMetNorway(place, unit, days) {
  const w = await getJson('https://api.met.no/weatherapi/locationforecast/2.0/complete' +
    '?lat=' + place.lat + '&lon=' + place.lon);
  const series = w.properties.timeseries;
  const toUnit = c => unit === 'fahrenheit' ? round(c * 9 / 5 + 32) : round(c);

  // current weather = first entry
  const now = series[0];
  const d = now.data.instant.details;
  const current = {
    temp: toUnit(d.air_temperature),
    feels: toUnit(d.apparent_air_temperature !== undefined ? d.apparent_air_temperature : d.air_temperature),
    humidity: Math.round(d.relative_humidity),
    wind: round(d.wind_speed * 3.6), // m/s -> km/h
    text: metText((now.data.next_1_hours || now.data.next_6_hours).summary.symbol_code),
    time: localDate(new Date(now.time), place.tz) + ' ' + localTime(new Date(now.time), place.tz)
  };

  // group the hourly entries by local date
  const byDay = {};
  series.forEach(entry => {
    const t = new Date(entry.time);
    const key = localDate(t, place.tz);
    if (!byDay[key]) byDay[key] = { temps: [], rain: 0, symbol: null, gap: 24 };
    const day = byDay[key];

    day.temps.push(entry.data.instant.details.air_temperature);

    if (entry.data.next_1_hours) {
      day.rain += entry.data.next_1_hours.details.precipitation_amount || 0;
    } else if (entry.data.next_6_hours) {
      day.rain += entry.data.next_6_hours.details.precipitation_amount || 0;
    }

    // use the weather symbol closest to 12 noon for the day
    const hour = Number(localTime(t, place.tz).slice(0, 2));
    const next = entry.data.next_6_hours || entry.data.next_1_hours;
    if (next && Math.abs(hour - 12) < day.gap) {
      day.gap = Math.abs(hour - 12);
      day.symbol = next.summary.symbol_code;
    }
  });

  const daily = Object.keys(byDay).slice(0, Number(days)).map(date => ({
    date: date,
    max: toUnit(Math.max(...byDay[date].temps)),
    min: toUnit(Math.min(...byDay[date].temps)),
    rain: round(byDay[date].rain),
    text: metText(byDay[date].symbol)
  }));

  return { source: 'MET Norway', current, daily };
}

// ---------- main function used by the routes ----------

async function getForecast(city, unit, days) {
  const key = (city + '|' + unit + '|' + days).toLowerCase();
  const saved = cache.get(key);
  if (saved && Date.now() - saved.time < CACHE_TIME) {
    return saved.data;
  }

  let place;
  try {
    place = await findCity(city);
  } catch (e) {
    console.log('City search failed:', e.message);
    throw makeError('Weather service is not available right now. Please try again later.', 502);
  }
  if (!place) {
    throw makeError('City "' + city + '" was not found', 404);
  }

  let weather;
  try {
    weather = await fromOpenMeteo(place, unit, days);
  } catch (e) {
    console.log('Open-Meteo failed (' + e.message + '), trying MET Norway');
    try {
      weather = await fromMetNorway(place, unit, days);
    } catch (e2) {
      console.log('MET Norway failed:', e2.message);
      throw makeError('Weather service is not available right now. Please try again later.', 502);
    }
  }

  const data = {
    place: place.name,
    lat: place.lat,
    lon: place.lon,
    timezone: place.tz,
    symbol: unit === 'fahrenheit' ? '°F' : '°C',
    source: weather.source,
    current: weather.current,
    daily: weather.daily.map(day => {
      const sun = sunTimes(day.date, place.lat, place.lon, place.tz);
      return {
        date: dayLabel(day.date),
        max: day.max,
        min: day.min,
        rain: day.rain,
        text: day.text,
        sunrise: sun.sunrise,
        sunset: sun.sunset
      };
    })
  };

  cache.set(key, { time: Date.now(), data });
  return data;
}

module.exports = { getForecast };
