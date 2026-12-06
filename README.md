# SkyCast - Weather Forecast App

A simple server-side weather forecast app made with Node.js and Express.

## Features
- Search weather by city name (form with POST request)
- Choose unit (Celsius / Fahrenheit) and forecast days (3 / 5 / 7)
- Server-side validation with error messages shown on the form
- Current weather + multi-day forecast table
- Recent searches page
- JSON API: `/api/weather/:city`
- Custom logger middleware, 404 page and error handler

## Routes
| Method | Route | Purpose |
|--------|-------|---------|
| GET | / | Search form |
| POST | /forecast | Validate form and show forecast |
| GET | /history | Last 10 searches |
| GET | /api/weather/:city | Forecast as JSON |
| GET | /health | Health check |

## Run locally
```
npm install
npm start
```
Open http://localhost:3000

## Weather data
- Main: [Open-Meteo](https://open-meteo.com/) (no API key needed)
- Backup: [Photon](https://photon.komoot.io/) for city search and [MET Norway](https://api.met.no/) for the forecast.
  Used when Open-Meteo returns an error, e.g. 429 Too Many Requests on Render's shared IPs.
