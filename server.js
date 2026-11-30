const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');
const sparkBridge = require('./spark-bridge');

const PORT = process.env.PORT || 3000;

// Standard 11 Stations from Locations.scala
const LOCATIONS = [
  { name: "Bangalore", lat: 12.97, lon: 77.59, elev: 920 },
  { name: "London", lat: 51.50, lon: -0.12, elev: 25 },
  { name: "Darwin", lat: -12.47, lon: 130.85, elev: 31 },
  { name: "New York", lat: 40.71, lon: -74.00, elev: 10 },
  { name: "Sydney", lat: -33.86, lon: 151.20, elev: 25 },
  { name: "Tokyo", lat: 35.69, lon: 139.69, elev: 40 },
  { name: "Beijing", lat: 39.90, lon: 116.40, elev: 50 },
  { name: "Paris", lat: 48.85, lon: 2.35, elev: 40 },
  { name: "New Delhi", lat: 28.61, lon: 77.20, elev: 45 },
  { name: "Durban", lat: -29.56, lon: 31.03, elev: 6 },
  { name: "San Francisco", lat: 37.77, lon: -122.43, elev: 33 }
];

// Curated list of diverse world locations for random picks
const RANDOM_WORLD_CITIES = [
  { name: "Mumbai, India", lat: 19.07, lon: 72.88, elev: 8 },
  { name: "Dubai, UAE", lat: 25.20, lon: 55.27, elev: 5 },
  { name: "Singapore", lat: 1.35, lon: 103.82, elev: 15 },
  { name: "Honolulu, Hawaii", lat: 21.30, lon: -157.85, elev: 6 },
  { name: "Reykjavik, Iceland", lat: 64.14, lon: -21.94, elev: 15 },
  { name: "Cairo, Egypt", lat: 30.04, lon: 31.23, elev: 23 },
  { name: "Buenos Aires, Argentina", lat: -34.60, lon: -58.38, elev: 25 },
  { name: "Cape Town, South Africa", lat: -33.92, lon: 18.42, elev: 20 },
  { name: "Bangkok, Thailand", lat: 13.75, lon: 100.50, elev: 2 },
  { name: "Oslo, Norway", lat: 59.91, lon: 10.75, elev: 23 },
  { name: "Lima, Peru", lat: -12.04, lon: -77.04, elev: 154 },
  { name: "Vancouver, Canada", lat: 49.28, lon: -123.12, elev: 70 },
  { name: "Nairobi, Kenya", lat: -1.29, lon: 36.82, elev: 1795 },
  { name: "Auckland, New Zealand", lat: -36.85, lon: 174.76, elev: 45 },
  { name: "Rio de Janeiro, Brazil", lat: -22.90, lon: -43.17, elev: 5 },
  { name: "Seoul, South Korea", lat: 37.56, lon: 126.97, elev: 38 },
  { name: "Rome, Italy", lat: 41.90, lon: 12.50, elev: 21 },
  { name: "Chicago, USA", lat: 41.88, lon: -87.63, elev: 182 },
  { name: "Mexico City, Mexico", lat: 19.43, lon: -99.13, elev: 2240 },
  { name: "Istanbul, Turkey", lat: 41.01, lon: 28.97, elev: 40 }
];

// WMO Weather code translator
function decodeWmoCode(code) {
  if (code === 0) return { condition: "Sunny", desc: "Clear sky", icon: "☀️" };
  if (code === 1) return { condition: "Sunny", desc: "Mainly clear", icon: "🌤️" };
  if (code === 2) return { condition: "Sunny", desc: "Partly cloudy", icon: "⛅" };
  if (code === 3) return { condition: "Rain", desc: "Overcast", icon: "☁️" };
  if (code === 45 || code === 48) return { condition: "Rain", desc: "Fog", icon: "🌫️" };
  if (code >= 51 && code <= 57) return { condition: "Rain", desc: "Drizzle", icon: "🌦️" };
  if (code >= 61 && code <= 67) return { condition: "Rain", desc: "Rain", icon: "🌧️" };
  if (code >= 71 && code <= 77) return { condition: "Snow", desc: "Snow fall", icon: "❄️" };
  if (code >= 80 && code <= 82) return { condition: "Rain", desc: "Rain showers", icon: "🌧️" };
  if (code === 85 || code === 86) return { condition: "Snow", desc: "Snow showers", icon: "🌨️" };
  if (code >= 95) return { condition: "Rain", desc: "Thunderstorm", icon: "⛈️" };
  return { condition: "Sunny", desc: "Clear", icon: "☀️" };
}

// In-memory cache for live weather (60s TTL) and details (5m TTL)
const liveCache = new Map();
const detailsCache = new Map();
const CACHE_TTL_MS = 60 * 1000;
const DETAILS_TTL_MS = 5 * 60 * 1000;

function httpsGetJson(apiUrl, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const req = https.get(apiUrl, { timeout: timeoutMs }, (res) => {
      let raw = '';
      res.on('data', c => raw += c);
      res.on('end', () => {
        try {
          if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
          resolve(JSON.parse(raw));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out')); });
  });
}

async function fetchForecastData(lat, lon) {
  const key = `fc:${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = detailsCache.get(key);
  if (cached && (Date.now() - cached.timestamp < DETAILS_TTL_MS)) return cached.data;

  const urlStr = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,relative_humidity_2m,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max&forecast_days=7&timezone=auto`;
  const j = await httpsGetJson(urlStr, 7000);

  const hourly = [];
  if (j.hourly && j.hourly.time) {
    const nowIdx = Math.max(0, j.hourly.time.findIndex(t => new Date(t).getTime() >= Date.now() - 3600000));
    for (let i = nowIdx; i < Math.min(nowIdx + 24, j.hourly.time.length); i++) {
      hourly.push({
        time: j.hourly.time[i],
        label: j.hourly.time[i].slice(11, 16),
        temp: j.hourly.temperature_2m[i],
        humidity: j.hourly.relative_humidity_2m[i],
        rainProb: j.hourly.precipitation_probability[i] ?? 0
      });
    }
  }

  const daily = [];
  if (j.daily && j.daily.time) {
    for (let i = 0; i < j.daily.time.length; i++) {
      const wmo = decodeWmoCode(j.daily.weather_code[i]);
      daily.push({
        date: j.daily.time[i],
        tempMax: j.daily.temperature_2m_max[i],
        tempMin: j.daily.temperature_2m_min[i],
        rainProb: j.daily.precipitation_probability_max[i] ?? 0,
        uvMax: j.daily.uv_index_max ? j.daily.uv_index_max[i] : null,
        icon: wmo.icon,
        desc: wmo.desc
      });
    }
  }

  const data = { hourly, daily };
  detailsCache.set(key, { timestamp: Date.now(), data });
  return data;
}

async function fetchAirQualityData(lat, lon) {
  const key = `aq:${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = detailsCache.get(key);
  if (cached && (Date.now() - cached.timestamp < DETAILS_TTL_MS)) return cached.data;

  const urlStr = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm10,pm2_5,uv_index&timezone=auto`;
  const j = await httpsGetJson(urlStr, 6000);
  const c = j.current || {};
  const aqi = c.us_aqi ?? null;
  let aqiLabel = 'Good';
  if (aqi !== null) {
    if (aqi > 150) aqiLabel = 'Unhealthy';
    else if (aqi > 100) aqiLabel = 'Sensitive';
    else if (aqi > 50) aqiLabel = 'Moderate';
  }
  const data = {
    aqi,
    aqiLabel,
    pm25: c.pm2_5 ?? null,
    pm10: c.pm10 ?? null,
    uvIndex: c.uv_index ?? null
  };
  detailsCache.set(key, { timestamp: Date.now(), data });
  return data;
}

function evaluateAlerts(weather, airQuality) {
  const alerts = [];
  if (weather) {
    if (weather.temperature >= 36) {
      alerts.push({ level: 'danger', icon: '🔥', title: 'Extreme Heat Warning', msg: `Temperature at ${weather.temperature}°C` });
    } else if (weather.temperature <= 0) {
      alerts.push({ level: 'warning', icon: '🥶', title: 'Freezing Alert', msg: `Sub-zero temperature (${weather.temperature}°C)` });
    }
    if (weather.windSpeed >= 35) {
      alerts.push({ level: 'warning', icon: '💨', title: 'High Wind Advisory', msg: `Wind speed at ${weather.windSpeed} km/h` });
    }
    if (weather.conditionDesc && weather.conditionDesc.toLowerCase().includes('thunderstorm')) {
      alerts.push({ level: 'danger', icon: '⛈️', title: 'Thunderstorm Alert', msg: `Active storm detected at ${weather.location}` });
    }
    if (weather.humidity >= 92) {
      alerts.push({ level: 'info', icon: '💧', title: 'Extreme Humidity', msg: `Relative humidity at ${weather.humidity}%` });
    }
  }
  if (airQuality) {
    if (airQuality.aqi !== null && airQuality.aqi >= 100) {
      alerts.push({ level: 'danger', icon: '😷', title: `Poor Air Quality (${airQuality.aqiLabel})`, msg: `US AQI is ${airQuality.aqi} (PM2.5: ${airQuality.pm25} µg/m³)` });
    }
    if (airQuality.uvIndex !== null && airQuality.uvIndex >= 8) {
      alerts.push({ level: 'warning', icon: '🕶️', title: 'Very High UV Index', msg: `UV Index at ${airQuality.uvIndex} — sun protection advised` });
    }
  }
  return alerts;
}

function computeAnomaly(live, sparkPred) {
  if (!live || !sparkPred) return null;
  const tempDelta = parseFloat((live.temperature - sparkPred.temperature).toFixed(2));
  const presDelta = parseFloat((live.pressure - sparkPred.pressure).toFixed(2));
  const isAnomaly = Math.abs(tempDelta) >= 8.0 || Math.abs(presDelta) >= 25.0;
  let status = 'Normal (Within Spark MLlib Baseline)';
  if (isAnomaly) {
    status = Math.abs(tempDelta) >= 8.0
      ? `Thermal Anomaly (${tempDelta > 0 ? '+' : ''}${tempDelta}°C vs Spark)`
      : `Pressure Anomaly (${presDelta > 0 ? '+' : ''}${presDelta} hPa vs Spark)`;
  }
  return { tempDelta, presDelta, isAnomaly, status };
}

// Fetch Live Weather from Open-Meteo API
function fetchLiveWeather(lat, lon) {
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = liveCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
    return Promise.resolve(cached.data);
  }

  return new Promise((resolve, reject) => {
    const apiUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,surface_pressure,wind_speed_10m&timezone=auto`;
    
    const req = https.get(apiUrl, { timeout: 6000 }, (res) => {
      let rawData = '';
      res.on('data', chunk => { rawData += chunk; });
      res.on('end', () => {
        try {
          if (res.statusCode !== 200) {
            return reject(new Error(`Open-Meteo status ${res.statusCode}`));
          }
          const parsed = JSON.parse(rawData);
          const current = parsed.current;
          if (!current) {
            return reject(new Error('Missing current weather'));
          }

          const wmo = decodeWmoCode(current.weather_code);
          const result = {
            source: "Open-Meteo Live API",
            temperature: current.temperature_2m,
            tempFahrenheit: parseFloat(((current.temperature_2m * 9 / 5) + 32).toFixed(1)),
            feelsLike: current.apparent_temperature ?? current.temperature_2m,
            feelsLikeF: parseFloat((((current.apparent_temperature ?? current.temperature_2m) * 9 / 5) + 32).toFixed(1)),
            humidity: current.relative_humidity_2m,
            pressure: current.surface_pressure ?? 1013.25,
            windSpeed: current.wind_speed_10m ?? 0,
            weatherCode: current.weather_code,
            condition: wmo.condition,
            conditionDesc: wmo.desc,
            conditionIcon: wmo.icon,
            elevation: parsed.elevation ?? 0,
            timezone: parsed.timezone,
            observedTime: current.time
          };

          liveCache.set(cacheKey, { timestamp: Date.now(), data: result });
          resolve(result);
        } catch (e) {
          reject(e);
        }
      });
    });

    req.on('error', err => reject(err));
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timed out'));
    });
  });
}

// Open-Meteo Geocoding Search
function searchLocations(query) {
  if (!query || query.trim().length === 0) return Promise.resolve([]);

  return new Promise((resolve) => {
    const apiUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=8&language=en&format=json`;
    
    const req = https.get(apiUrl, { timeout: 5000 }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(raw);
          if (!parsed.results) return resolve([]);
          const list = parsed.results.map(r => ({
            id: r.id,
            name: r.name,
            fullName: `${r.name}${r.admin1 ? ', ' + r.admin1 : ''}, ${r.country || ''}`,
            country: r.country,
            countryCode: r.country_code,
            admin1: r.admin1,
            lat: r.latitude,
            lon: r.longitude,
            elev: r.elevation || 0,
            timezone: r.timezone
          }));
          resolve(list);
        } catch (e) {
          resolve([]);
        }
      });
    });

    req.on('error', () => resolve([]));
    req.on('timeout', () => {
      req.destroy();
      resolve([]);
    });
  });
}

// Fallback mathematical simulation
function fallbackWeather(lat, lon, elev, timestampStr) {
  const date = timestampStr ? new Date(timestampStr) : new Date();
  const validDate = isNaN(date.getTime()) ? new Date() : date;
  const month = validDate.getMonth();
  const hour = validDate.getHours();

  const latRad = (lat * Math.PI) / 180.0;
  const seasonalOffset = Math.sin(((month - 3) / 12) * 2 * Math.PI) * (lat < 0 ? -1 : 1);
  const baseT = 24.0 * Math.cos(latRad) + seasonalOffset * 6.0 - (elev / 1000.0) * 6.5;
  const diurnal = Math.sin(((hour - 9) / 24) * 2 * Math.PI) * 4.0;
  const temp = parseFloat((baseT + diurnal).toFixed(2));
  
  return {
    source: "Calibrated Climate Simulation",
    temperature: temp,
    tempFahrenheit: parseFloat(((temp * 9 / 5) + 32).toFixed(1)),
    feelsLike: temp,
    feelsLikeF: parseFloat(((temp * 9 / 5) + 32).toFixed(1)),
    humidity: 55,
    pressure: parseFloat((1013.25 * Math.pow(1 - (0.0065 * elev) / 288.15, 5.25588)).toFixed(2)),
    windSpeed: 10,
    weatherCode: 0,
    condition: temp <= 0 ? "Snow" : "Sunny",
    conditionDesc: temp <= 0 ? "Snow" : "Clear sky",
    conditionIcon: temp <= 0 ? "❄️" : "☀️",
    elevation: elev,
    observedTime: validDate.toISOString()
  };
}

// Get or predict weather for given coordinates
async function getWeather(lat, lon, elev, timestampStr, customName = null) {
  let matchedName = customName || null;
  if (!matchedName) {
    for (const loc of LOCATIONS) {
      if (Math.abs(loc.lat - lat) < 0.3 && Math.abs(loc.lon - lon) < 0.3) {
        matchedName = loc.name;
        break;
      }
    }
  }
  if (!matchedName) {
    matchedName = `Coordinates (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`;
  }

  let data;
  try {
    data = await fetchLiveWeather(lat, lon);
  } catch (err) {
    if (sparkBridge.ready) {
      try {
        data = await sparkBridge.predict(lat, lon, elev, timestampStr);
      } catch (_) {
        data = fallbackWeather(lat, lon, elev, timestampStr);
      }
    } else {
      data = fallbackWeather(lat, lon, elev, timestampStr);
    }
  }

  const effectiveElev = elev || data.elevation || 0;
  const isoTime = data.observedTime || new Date().toISOString().replace(/\.\d{3}Z$/, '');
  const tempSign = data.temperature >= 0 ? '+' : '';
  const rawEmit = `${matchedName}|${lat.toFixed(2)},${lon.toFixed(2)},${effectiveElev.toFixed(2)}|${isoTime}|${data.condition}|${tempSign}${data.temperature.toFixed(2)}|${data.pressure.toFixed(2)}|${data.humidity.toFixed(2)}`;

  return {
    location: matchedName,
    position: { latitude: lat, longitude: lon, elevation: effectiveElev },
    timestamp: isoTime,
    condition: data.condition,
    conditionDesc: data.conditionDesc,
    conditionIcon: data.conditionIcon,
    temperature: data.temperature,
    tempFahrenheit: data.tempFahrenheit,
    feelsLike: data.feelsLike,
    feelsLikeF: data.feelsLikeF,
    pressure: data.pressure,
    humidity: data.humidity,
    windSpeed: data.windSpeed,
    source: data.source,
    rawEmit: rawEmit
  };
}

// Get live weather for all predefined stations
async function getAllStationsSummary() {
  const promises = LOCATIONS.map(async loc => {
    try {
      const weather = await getWeather(loc.lat, loc.lon, loc.elev, null, loc.name);
      return {
        name: loc.name,
        lat: loc.lat,
        lon: loc.lon,
        elev: loc.elev,
        ...weather
      };
    } catch (e) {
      return {
        name: loc.name,
        lat: loc.lat,
        lon: loc.lon,
        elev: loc.elev,
        ...fallbackWeather(loc.lat, loc.lon, loc.elev)
      };
    }
  });

  return Promise.all(promises);
}

// 10-Station Scenario Generator using live weather
async function getScenarios(count = 10) {
  const shuffled = [...LOCATIONS].sort(() => 0.5 - Math.random());
  const selected = shuffled.slice(0, Math.min(count, LOCATIONS.length));
  
  const results = await Promise.all(selected.map(async (loc, idx) => {
    const w = await getWeather(loc.lat, loc.lon, loc.elev, null, loc.name);
    w.number = idx;
    w.rawEmit = `${idx}|${w.rawEmit}`;
    return w;
  }));

  return results;
}

// Global packet sequence counter for telemetry
let globalPacketId = 0;

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;

  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // API: Geocoding search
  if (pathname === '/api/search' && req.method === 'GET') {
    const q = parsedUrl.query.q || '';
    const results = await searchLocations(q);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(results));
    return;
  }

  // API: Random Location Weather
  if (pathname === '/api/random-location' && req.method === 'GET') {
    const rand = RANDOM_WORLD_CITIES[Math.floor(Math.random() * RANDOM_WORLD_CITIES.length)];
    try {
      const weather = await getWeather(rand.lat, rand.lon, rand.elev, null, rand.name);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(weather));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // SSE (Server-Sent Events) Real-Time Telemetry Stream
  if (pathname === '/api/telemetry-stream' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });

    res.write('retry: 2000\n\n');

    let stationIndex = 0;
    const sendTelemetryPacket = async () => {
      const loc = LOCATIONS[stationIndex % LOCATIONS.length];
      stationIndex++;
      globalPacketId++;

      try {
        const weather = await getWeather(loc.lat, loc.lon, loc.elev, null, loc.name);
        const packet = {
          seq: globalPacketId,
          timestamp: new Date().toISOString(),
          location: loc.name,
          lat: loc.lat,
          lon: loc.lon,
          elev: loc.elev,
          condition: weather.condition,
          conditionDesc: weather.conditionDesc,
          conditionIcon: weather.conditionIcon,
          temperature: weather.temperature,
          tempFahrenheit: weather.tempFahrenheit,
          pressure: weather.pressure,
          humidity: weather.humidity,
          windSpeed: weather.windSpeed,
          rawEmit: `${globalPacketId}|${weather.rawEmit}`
        };

        res.write(`data: ${JSON.stringify(packet)}\n\n`);
      } catch (err) {
        const fb = fallbackWeather(loc.lat, loc.lon, loc.elev);
        const packet = {
          seq: globalPacketId,
          timestamp: new Date().toISOString(),
          location: loc.name,
          lat: loc.lat,
          lon: loc.lon,
          elev: loc.elev,
          condition: fb.condition,
          conditionDesc: fb.conditionDesc,
          conditionIcon: fb.conditionIcon,
          temperature: fb.temperature,
          tempFahrenheit: fb.tempFahrenheit,
          pressure: fb.pressure,
          humidity: fb.humidity,
          windSpeed: fb.windSpeed,
          rawEmit: `${globalPacketId}|${loc.name}|${loc.lat},${loc.lon},${loc.elev}|${fb.observedTime}|${fb.condition}|+${fb.temperature}|${fb.pressure}|${fb.humidity}`
        };
        res.write(`data: ${JSON.stringify(packet)}\n\n`);
      }
    };

    sendTelemetryPacket();
    const intervalId = setInterval(sendTelemetryPacket, 1500);

    req.on('close', () => {
      clearInterval(intervalId);
    });
    return;
  }

  // API: Locations list
  if (pathname === '/api/locations' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(LOCATIONS));
    return;
  }

  // API: Live stations summary
  if (pathname === '/api/stations-summary' && req.method === 'GET') {
    try {
      const summary = await getAllStationsSummary();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(summary));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // API: Scenario forecast
  if (pathname === '/api/scenarios' && req.method === 'GET') {
    try {
      const scenarios = await getScenarios(10);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(scenarios));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // API: Weather prediction / live query
  if (pathname === '/api/predict' && (req.method === 'POST' || req.method === 'GET')) {
    if (req.method === 'GET') {
      const q = parsedUrl.query;
      const lat = parseFloat(q.lat ?? 12.97);
      const lon = parseFloat(q.lon ?? 77.59);
      const elev = parseFloat(q.elev ?? 920);
      const name = q.name || null;
      const time = q.time ?? new Date().toISOString();
      try {
        const result = await getWeather(lat, lon, elev, time, name);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }

    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      try {
        const data = body ? JSON.parse(body) : {};
        const lat = parseFloat(data.lat ?? data.latitude ?? 12.97);
        const lon = parseFloat(data.lon ?? data.longitude ?? 77.59);
        const elev = parseFloat(data.elev ?? data.elevation ?? 920);
        const name = data.name || data.locationName || null;
        const time = data.time || new Date().toISOString();
        const result = await getWeather(lat, lon, elev, time, name);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // API: Rich Details (Forecast + Air Quality + Spark MLlib Comparison + Anomaly + Alerts)
  if (pathname === '/api/details' && req.method === 'GET') {
    const q = parsedUrl.query;
    const lat = parseFloat(q.lat ?? 12.97);
    const lon = parseFloat(q.lon ?? 77.59);
    const elev = parseFloat(q.elev ?? 920);
    const name = q.name || null;

    const [weatherRes, forecastRes, aqRes, sparkRes] = await Promise.allSettled([
      getWeather(lat, lon, elev, null, name),
      fetchForecastData(lat, lon),
      fetchAirQualityData(lat, lon),
      sparkBridge.ready ? sparkBridge.predict(lat, lon, elev) : Promise.reject(new Error('Spark warming up'))
    ]);

    const weather = weatherRes.status === 'fulfilled' ? weatherRes.value : null;
    const forecast = forecastRes.status === 'fulfilled' ? forecastRes.value : { hourly: [], daily: [] };
    const airQuality = aqRes.status === 'fulfilled' ? aqRes.value : null;
    const sparkPrediction = sparkRes.status === 'fulfilled' ? sparkRes.value : null;
    const anomaly = computeAnomaly(weather, sparkPrediction);
    const alerts = evaluateAlerts(weather, airQuality);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ forecast, airQuality, sparkPrediction, anomaly, alerts }));
    return;
  }

  // API: Direct Apache Spark MLlib Random Forest prediction
  if (pathname === '/api/spark-predict' && req.method === 'GET') {
    const q = parsedUrl.query;
    const lat = parseFloat(q.lat ?? 12.97);
    const lon = parseFloat(q.lon ?? 77.59);
    const elev = parseFloat(q.elev ?? 920);
    const time = q.time ?? new Date().toISOString();
    try {
      const sparkRes = await sparkBridge.predict(lat, lon, elev, time);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(sparkRes));
    } catch (err) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message, sparkReady: sparkBridge.ready }));
    }
    return;
  }

  // API: Server Status
  if (pathname === '/api/status' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      status: 'online',
      project: 'Weather Monitoring System',
      realTimeProvider: 'Open-Meteo Real-Time Global Satellite & Station API',
      sparkEngine: {
        active: sparkBridge.ready,
        runtime: 'Apache Spark 3.5.0 MLlib / Scala 2.12.18 (JDK 21)'
      },
      geocodingActive: true,
      activeCachedLocations: liveCache.size,
      predefinedStations: LOCATIONS.length,
      uptimeSeconds: process.uptime()
    }));
    return;
  }

  // Serve Single Page Application UI
  if (pathname === '/' || pathname === '/index.html') {
    const htmlPath = path.join(__dirname, 'public', 'index.html');
    if (fs.existsSync(htmlPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(htmlPath).pipe(res);
      return;
    }
  }

  // Static files in public/
  const safePath = path.normalize(path.join(__dirname, 'public', pathname));
  if (safePath.startsWith(path.join(__dirname, 'public')) && fs.existsSync(safePath) && fs.statSync(safePath).isFile()) {
    let contentType = 'text/plain';
    if (safePath.endsWith('.html')) contentType = 'text/html';
    else if (safePath.endsWith('.css')) contentType = 'text/css';
    else if (safePath.endsWith('.js')) contentType = 'application/javascript';
    else if (safePath.endsWith('.json')) contentType = 'application/json';
    
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(safePath).pipe(res);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('404 Not Found');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Weather Monitoring System running on http://localhost:${PORT}`);
  sparkBridge.start();
});
