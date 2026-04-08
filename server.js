import express from 'express'; 
import fetch from 'node-fetch';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || 'https://api.openweathermap.org/data/2.5';
const API_KEY = process.env.WEATHER_API_KEY;
const ALLOWED_ORIGIN = process.env.CORS_ORIGIN || '*';
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const cityRequestLog = new Map();

// handle CORS, preflight requests, and set appropriate headers for API responses
function applyCors(req, res, next) {
  const requestOrigin = req.headers.origin;

  // Allow requests from the specified origin or all origins if configured
  if (ALLOWED_ORIGIN === '*') {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else if (requestOrigin === ALLOWED_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
    res.setHeader('Vary', 'Origin');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // Handle preflight OPTIONS requests
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
}

// Prevent abuse by limiting the number of requests a single IP can make within a certain time frame
function rateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip || 'unknown';
  const timestamps = cityRequestLog.get(key) || [];
  const recentTimestamps = timestamps.filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW_MS);

  // If the number of recent requests exceeds the limit, block the request
  if (recentTimestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    return res.status(429).json({
      cod: 429,
      message: 'Too many requests. Please wait a moment and try again.',
    });
  }

  recentTimestamps.push(now);
  cityRequestLog.set(key, recentTimestamps);
  next();
}

// trim whitespace and normalize multiple spaces to a single space 
function sanitizeCityInput(city) {
  return city.trim().replace(/\s+/g, ' ');
}

// Validate city names 
function isValidCity(city) {
  return /^[a-zA-Z\s\u00C0-\u017F.'-]{2,60}$/.test(city);
}

// meet the requirements for server configuration before processing requests and provide clear error messages if configuration is incomplete or invalid
function ensureServerConfig(res) {
  if (!API_KEY || !BASE_URL) {
    res.status(500).json({
      cod: 500,
      message: 'Server configuration is incomplete. Check BASE_URL and WEATHER_API_KEY in .env.',
    });
    return false;
  }
  return true;
}

// Construct the URL for the upstream weather API request based on the requested endpoint and city name
function buildUpstreamUrl(pathname, city) {
  return `${BASE_URL}/${pathname}?q=${encodeURIComponent(city)}&appid=${API_KEY}&units=metric`;
}

// Fetch weather data from the upstream API, handle errors, and return the appropriate response
async function fetchWeatherData(res, pathname, city) {
  if (!ensureServerConfig(res)) return;

  const upstreamUrl = buildUpstreamUrl(pathname, city);

  let response;
  try {
    response = await fetch(upstreamUrl);
  } catch (error) {
    return res.status(502).json({
      cod: 502,
      message: 'Unable to reach the weather provider.',
    });
  }

  let data = {};
  try {
    data = await response.json();
  } catch (error) {
    return res.status(502).json({
      cod: 502,
      message: 'Received an invalid response from the weather provider.',
    });
  }

  if (!response.ok) {
    const upstreamMessage = String(data.message || '').toLowerCase();

    if (response.status === 401) {
      return res.status(401).json({
        cod: 401,
        message: 'API key is invalid or not activated yet.',
      });
    }

    if (response.status === 404 && upstreamMessage.includes('city not found')) {
      return res.status(404).json({
        cod: 404,
        message: 'City not found. Please check the spelling and try again.',
      });
    }

    return res.status(response.status).json({
      cod: response.status,
      message: data.message || 'Weather service request failed.',
    });
  }

  return res.json(data);
}

app.use(express.static('.'));
app.use('/api', applyCors, rateLimit);

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    hasBaseUrl: Boolean(BASE_URL),
    hasApiKey: Boolean(API_KEY),
  });
});

app.get('/api/weather/:city', async (req, res) => {
  try {
    const city = sanitizeCityInput(req.params.city);

    if (!isValidCity(city)) {
      return res.status(400).json({
        cod: 400,
        message: 'Invalid city format. Use letters, spaces, apostrophes, periods, or hyphens only.',
      });
    }

    return fetchWeatherData(res, 'weather', city);
  } catch (error) {
    return res.status(500).json({
      cod: 500,
      message: 'Server error while fetching current weather.',
    });
  }
});

app.get('/api/forecast/:city', async (req, res) => {
  try {
    const city = sanitizeCityInput(req.params.city);

    if (!isValidCity(city)) {
      return res.status(400).json({
        cod: 400,
        message: 'Invalid city format. Use letters, spaces, apostrophes, periods, or hyphens only.',
      });
    }

    return fetchWeatherData(res, 'forecast', city);
  } catch (error) {
    return res.status(500).json({
      cod: 500,
      message: 'Server error while fetching forecast.',
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`BASE_URL configured: ${Boolean(BASE_URL)}`);
  console.log(`WEATHER_API_KEY configured: ${Boolean(API_KEY)}`);
});