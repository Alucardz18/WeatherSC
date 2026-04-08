class WeatherAPIService {
  constructor(baseURL) {
    this.baseURL = baseURL;
  }

  // Fetch current weather data for a given city name
  async fetchCurrentWeather(cityName) {
    const response = await fetch(`${this.baseURL}/weather/${encodeURIComponent(cityName)}`);
    return this.handleResponse(response);
  }

  // Fetch 5-day forecast data for a given city name
  async fetchForecast(cityName) {
    const response = await fetch(`${this.baseURL}/forecast/${encodeURIComponent(cityName)}`);
    return this.handleResponse(response);
  }

  // Handle API responses, check for errors and parse JSON
  async handleResponse(response) {
    const payload = await response.json().catch(() => ({}));

    // If the response is not good, handle the error based on status code and message
    if (!response.ok) {
      return this.handleError({
        status: response.status,
        message: payload.message || 'Unable to fetch weather data.',
      });
    }

    return payload;
  }

  // Provide user-friendly error messages based on API response status codes
  handleError({ status, message }) {
    if (status === 400) {
      throw new Error('Please enter a valid city name using letters, spaces, apostrophes, periods, or hyphens.');
    }

    if (status === 401) {
      throw new Error('API key is invalid or not yet activated. OpenWeather keys can take some time to activate.');
    }

    if (status === 404) {
      throw new Error(message || 'City not found. Please check the spelling and try again.');
    }

    if (status === 429) {
      throw new Error('Too many requests. Please wait a moment and try again.');
    }

    if (status === 500) {
      throw new Error(message || 'Server configuration issue. Please verify the backend setup.');
    }

    if (status === 502) {
      throw new Error('The weather provider is unavailable right now. Please try again shortly.');
    }

    if (status >= 500) {
      throw new Error('The weather service is having trouble right now. Please try again shortly.');
    }

    throw new Error(message || 'Unable to fetch weather data. Please try again.');
  }
}

// Processe raw weather data from the API and format it for display in the UI
class WeatherDataProcessor {
  constructor() {
    this.rawCurrentWeather = null;
    this.rawForecastData = null;
  }

  // Process current weather data, convert temperatures, and extract relevant information
  processCurrentWeather(data = null, unit = 'C') {
    // If new data is provided, update the cached current weather data
    if (data) this.rawCurrentWeather = data;

    // If no data is provided and we don't have cached data, return null
    const source = data || this.rawCurrentWeather;
    if (!source) return null;

    // Format the relevant weather information for display
    return {
      city: source.name,
      country: source.sys?.country || '',
      temp: this.convertTemperature(source.main.temp, unit),
      feelsLike: this.convertTemperature(source.main.feels_like, unit),
      humidity: source.main.humidity,
      pressure: source.main.pressure,
      windSpeed: Math.round((source.wind?.speed || 0) * 3.6),
      condition: source.weather[0]?.description || '',
      icon: source.weather[0]?.icon || '',
      iconEmoji: this.iconToEmoji(source.weather[0]?.icon),
      unitSymbol: this.getUnitSymbol(unit),
    };
  }

  // Process forecast data, group by day, and extract daily high/low temperatures and conditions
  processForecast(data = null, unit = 'C') {
    if (data) this.rawForecastData = data;

    const source = data || this.rawForecastData;
    if (!source?.list?.length) return [];

    const byDay = {};
    source.list.forEach(item => {
      const [date, time] = item.dt_txt.split(' ');
      const hour = parseInt(time, 10);
      if (!byDay[date]) byDay[date] = [];
      byDay[date].push({ ...item, hour });
    });

    // For each day, find the best representative time slot and calculate high/low temperatures
    return Object.entries(byDay)
      .slice(0, 5)
      .map(([date, slots]) => {
        const best = slots.find(slot => slot.hour >= 12) || slots[0];
        const temps = slots.map(slot => slot.main.temp);

        return {
          date: this.formatDate(date),
          dateRaw: date,
          tempHigh: this.convertTemperature(Math.max(...temps), unit),
          tempLow: this.convertTemperature(Math.min(...temps), unit),
          temp: this.convertTemperature(best.main.temp, unit),
          feelsLike: this.convertTemperature(best.main.feels_like, unit),
          humidity: best.main.humidity,
          condition: best.weather[0]?.description || '',
          icon: best.weather[0]?.icon || '',
          iconEmoji: this.iconToEmoji(best.weather[0]?.icon),
          unitSymbol: this.getUnitSymbol(unit),
        };
      });
  }

  // Format the forecast data for charting, extracting labels and temperature values
  formatChartData(unit = 'C') {
    const items = this.rawForecastData?.list?.slice(0, 16) || [];

    return {
      labels: items.map(item => {
        const date = new Date(item.dt * 1000);
        return date.toLocaleString('en-US', {
          weekday: 'short',
          hour: 'numeric',
          hour12: true,
        });
      }),
      temps: items.map(item => this.convertTemperature(item.main.temp, unit)),
      feels: items.map(item => this.convertTemperature(item.main.feels_like, unit)),
      unitSymbol: this.getUnitSymbol(unit),
    };
  }

  // Convert temperature from Celsius to Fahrenheit
  convertTemperature(celsius, unit = 'C') {
    if (unit === 'F') return Math.round((celsius * 9) / 5 + 32);
    return Math.round(celsius);
  }

  // Get the symbol for the temperature unit
  getUnitSymbol(unit = 'C') {
    return `°${unit}`;
  }

  // Format date string into a more readable format for the forecast cards
  formatDate(dateStr) {
    const date = new Date(`${dateStr}T12:00:00`);
    return date.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  }

  iconToEmoji(icon) {
    const map = {
      '01d': '☀️',
      '01n': '🌙',
      '02d': '⛅',
      '02n': '🌥️',
      '03d': '☁️',
      '03n': '☁️',
      '04d': '☁️',
      '04n': '☁️',
      '09d': '🌧️',
      '09n': '🌧️',
      '10d': '🌦️',
      '10n': '🌧️',
      '11d': '⛈️',
      '11n': '⛈️',
      '13d': '❄️',
      '13n': '❄️',
      '50d': '🌫️',
      '50n': '🌫️',
    };

    return map[icon] || '🌡️';
  }
}

// Use Chart.js to create and manage the temperature trend chart in the UI
class ChartManager {
  constructor(chartElementId) {
    this.chartElementId = chartElementId;
    this.chartInstance = null;
  }

  createTemperatureChart(chartData) {
    this.destroyChart();
    const canvas = document.getElementById(this.chartElementId);
    if (!canvas) return;
    this.chartInstance = new Chart(canvas, this.buildChartConfig(chartData));
  }

  updateChart(chartData) {
    if (!this.chartInstance) {
      this.createTemperatureChart(chartData);
      return;
    }

    this.chartInstance.data.labels = chartData.labels;
    this.chartInstance.data.datasets[0].label = `Temperature (${chartData.unitSymbol})`;
    this.chartInstance.data.datasets[0].data = chartData.temps;
    this.chartInstance.data.datasets[1].label = `Feels Like (${chartData.unitSymbol})`;
    this.chartInstance.data.datasets[1].data = chartData.feels;
    this.chartInstance.options.plugins.tooltip.callbacks.label = ctx =>
      ` ${ctx.dataset.label}: ${ctx.parsed.y}${chartData.unitSymbol}`;
    this.chartInstance.options.scales.y.ticks.callback = value => `${value}${chartData.unitSymbol}`;
    this.chartInstance.update('active');
  }

  destroyChart() {
    if (this.chartInstance) {
      this.chartInstance.destroy();
      this.chartInstance = null;
    }
  }

  // design for chart configuration
  buildChartConfig(chartData) {
    return {
      type: 'line',
      data: {
        labels: chartData.labels,
        datasets: [
          {
            label: `Temperature (${chartData.unitSymbol})`,
            data: chartData.temps,
            borderColor: '#e8b46a',
            backgroundColor: 'rgba(232,180,106,0.08)',
            borderWidth: 2,
            pointBackgroundColor: '#e8b46a',
            pointRadius: 3,
            pointHoverRadius: 6,
            tension: 0.4,
            fill: true,
          },
          {
            label: `Feels Like (${chartData.unitSymbol})`,
            data: chartData.feels,
            borderColor: '#6ab4e8',
            backgroundColor: 'rgba(106,180,232,0.05)',
            borderWidth: 1.5,
            borderDash: [5, 4],
            pointBackgroundColor: '#6ab4e8',
            pointRadius: 2,
            pointHoverRadius: 5,
            tension: 0.4,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            labels: {
              color: '#7a7d8a',
              font: { family: "'DM Sans', sans-serif", size: 12 },
              boxWidth: 16,
              padding: 20,
            },
          },
          tooltip: {
            backgroundColor: '#13161e',
            borderColor: 'rgba(255,255,255,0.1)',
            borderWidth: 1,
            titleColor: '#e8e6df',
            bodyColor: '#7a7d8a',
            padding: 12,
            callbacks: {
              label: ctx => ` ${ctx.dataset.label}: ${ctx.parsed.y}${chartData.unitSymbol}`,
            },
          },
        },
        scales: {
          x: {
            ticks: {
              color: '#7a7d8a',
              font: { family: "'DM Sans', sans-serif", size: 11 },
              maxRotation: 30,
            },
            grid: { color: 'rgba(255,255,255,0.04)' },
            border: { color: 'rgba(255,255,255,0.07)' },
          },
          y: {
            ticks: {
              color: '#7a7d8a',
              font: { family: "'DM Sans', sans-serif", size: 11 },
              callback: value => `${value}${chartData.unitSymbol}`,
            },
            grid: { color: 'rgba(255,255,255,0.04)' },
            border: { color: 'rgba(255,255,255,0.07)' },
          },
        },
      },
    };
  }
}

// Manage UI features (dispaly, error handling, loading states) and user interactions 
class UIManager {
  constructor() {
    this.weatherContainer = document.getElementById('currentWeather');
    this.forecastContainer = document.getElementById('forecastGrid');
    this.errorContainer = document.getElementById('errorCard');
    this.errorTitle = document.getElementById('errorTitle');
    this.errorMessage = document.getElementById('errorMsg');
    this.heroIdle = document.getElementById('heroIdle');
    this.forecastSection = document.getElementById('forecastSection');
    this.chartSection = document.getElementById('chartSection');
    this.loadingBar = document.getElementById('loadingBar');
    this.searchButton = document.getElementById('searchBtn');
    this.searchButtonLabel = this.searchButton?.querySelector('.search-btn-label');
    this.searchButtonIcon = this.searchButton?.querySelector('.search-btn-icon');
    this.searchSpinner = this.searchButton?.querySelector('.search-spinner');
    this.unitButtons = document.querySelectorAll('.unit-toggle-btn');
  }

  // Update the current weather section of the UI with the provided weather data
  displayCurrentWeather(weatherData) {
    if (!weatherData) return;

    document.getElementById('cwCity').textContent = `${weatherData.city}, ${weatherData.country}`;
    document.getElementById('cwCondition').textContent = weatherData.condition;
    document.getElementById('cwTemp').textContent = `${weatherData.temp}${weatherData.unitSymbol}`;
    document.getElementById('cwHumidity').textContent = `${weatherData.humidity}%`;
    document.getElementById('cwWind').textContent = `${weatherData.windSpeed} km/h`;
    document.getElementById('cwFeels').textContent = `${weatherData.feelsLike}${weatherData.unitSymbol}`;
    document.getElementById('cwPressure').textContent = `${weatherData.pressure} hPa`;
    document.getElementById('cwIcon').textContent = weatherData.iconEmoji;

    this.heroIdle.classList.add('hidden');
    this.weatherContainer.classList.remove('hidden');
  }

  // Update the forecast section of the UI with the provided forecast data
  displayForecast(forecastData) {
    this.forecastContainer.innerHTML = '';

    forecastData.forEach(day => {
      const card = document.createElement('div');
      card.className = 'forecast-card';
      card.innerHTML = `
        <div class="fc-date">${day.date}</div>
        <div class="fc-icon">${day.iconEmoji}</div>
        <div class="fc-desc">${day.condition}</div>
        <div class="fc-temps">
          <span class="fc-high">${day.tempHigh}${day.unitSymbol}</span>
          <span class="fc-low">${day.tempLow}${day.unitSymbol}</span>
        </div>
        <div class="fc-humidity">💧 ${day.humidity}%</div>
      `;
      this.forecastContainer.appendChild(card);
    });

    this.forecastSection.classList.remove('hidden');
  }

  displayError(error) {
    const normalizedError = typeof error === 'string'
      ? { title: 'Something went wrong', message: error }
      : error;

    this.errorTitle.textContent = normalizedError.title;
    this.errorMessage.textContent = normalizedError.message;
    this.errorContainer.classList.remove('hidden');
  }

  clearUI(showIdle = true) {
    this.weatherContainer.classList.add('hidden');
    this.forecastSection.classList.add('hidden');
    this.chartSection.classList.add('hidden');
    this.errorContainer.classList.add('hidden');
    if (showIdle) this.heroIdle.classList.remove('hidden');
  }

  showLoading() {
    this.loadingBar.classList.remove('hidden');
    this.errorContainer.classList.add('hidden');
    this.searchButton.disabled = true;
    this.searchButton.setAttribute('aria-busy', 'true');
    this.searchButton.classList.add('is-loading');
    this.searchButtonLabel.textContent = 'Loading';
    this.searchButtonIcon.classList.add('hidden');
    this.searchSpinner.classList.remove('hidden');
  }

  hideLoading() {
    this.loadingBar.classList.add('hidden');
    this.searchButton.disabled = false;
    this.searchButton.setAttribute('aria-busy', 'false');
    this.searchButton.classList.remove('is-loading');
    this.searchButtonLabel.textContent = 'Search';
    this.searchButtonIcon.classList.remove('hidden');
    this.searchSpinner.classList.add('hidden');
  }

  showChartSection() {
    this.chartSection.classList.remove('hidden');
  }

  bindUnitToggle(callback) {
    this.unitButtons.forEach(button => {
      button.addEventListener('click', () => callback(button.dataset.unit));
    });
  }

  updateUnitToggle(activeUnit) {
    this.unitButtons.forEach(button => {
      const isActive = button.dataset.unit === activeUnit;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    });
  }

  // Update the background and overlay styles based on the current weather conditions
  updateWeatherBackground(weatherData) {
    document.body.classList.remove('light-mode');
    const body = document.body;
    body.classList.remove('light-mode');
    const bg = document.getElementById('weatherBackground');
    const overlay = document.getElementById('weatherOverlay');

    if (!bg || !overlay) return;

    const condition = (weatherData.condition || '').toLowerCase();
    const icon = weatherData.icon || '';

    // Reset classes
    bg.className = 'weather-background';
    overlay.className = 'weather-overlay';

    // Determine base background
    if (condition.includes('thunderstorm')) {
      bg.classList.add('bg-rain');
      overlay.classList.add('rain');
    }
    else if (condition.includes('rain') || condition.includes('drizzle')) {
      bg.classList.add('bg-rain');
      overlay.classList.add('rain');
    }
    else if (condition.includes('snow')) {
    bg.classList.add('bg-snow');
    overlay.classList.add('snow');
    document.body.classList.add('light-mode');
    }
    else if (condition.includes('mist') || condition.includes('fog') || condition.includes('haze')) {
      bg.classList.add('bg-fog');
    }
    else if (condition.includes('cloud')) {
      bg.classList.add('bg-clouds');
      overlay.classList.add('clouds');
    }
    else if (icon.endsWith('n')) {
      bg.classList.add('bg-clear-night');
    }
    else {
    bg.classList.add('bg-clear-day');
    document.body.classList.add('light-mode');
    }
  }
}

// Search bar
class SearchBar {
  constructor(inputElement, buttonElement) {
    this.inputElement = inputElement;
    this.buttonElement = buttonElement;
  }

  getSearchText() {
    return this.inputElement.value.trim();
  }

  clearInput() {
    this.inputElement.value = '';
  }

  setInputValue(value) {
    this.inputElement.value = value;
  }

  bindSearchEvent(callback) {
    this.buttonElement.addEventListener('click', () => {
      const text = this.getSearchText();
      if (text) callback(text);
    });

    this.inputElement.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        const text = this.getSearchText();
        if (text) callback(text);
      }
    });
  }
}

// Main application class that ties together everything and manages the overall flow of the weather app
class WeatherApp {
  constructor(apiService, chartManager, uiManager) {
    this.apiService = apiService;
    this.chartManager = chartManager;
    this.uiManager = uiManager;
    this.processor = new WeatherDataProcessor();
    this.unit = 'C';
    this.searchHistory = JSON.parse(localStorage.getItem('skycast_history') || '[]');
    this.searchBar = null;
  }

  initialize() {
    this.searchBar = new SearchBar(
      document.getElementById('cityInput'),
      document.getElementById('searchBtn')
    );

    this.searchBar.bindSearchEvent(city => this.searchCity(city));
    this.uiManager.bindUnitToggle(unit => this.setUnit(unit));
    this.uiManager.updateUnitToggle(this.unit);
    this.renderHistory();

    if (this.searchHistory.length > 0 && this.validateCity(this.searchHistory[0])) {
      this.loadWeather(this.searchHistory[0]);
    }
  }

  searchCity(cityName) {
    if (!this.validateCity(cityName)) {
      this.uiManager.displayError({
        title: 'Invalid city name',
        message: 'Use at least two letters and only include spaces, apostrophes, periods, or hyphens.',
      });
      return;
    }

    this.loadWeather(cityName);
  }

  setUnit(unit) {
    if (unit === this.unit) return;

    this.unit = unit;
    this.uiManager.updateUnitToggle(this.unit);
    this.renderWeatherViews();
  }

  async loadWeather(cityName) {
    this.uiManager.showLoading();
    this.uiManager.clearUI(false);

    try {
      const [currentResult, forecastResult] = await Promise.allSettled([
        this.apiService.fetchCurrentWeather(cityName),
        this.apiService.fetchForecast(cityName),
      ]);

      if (currentResult.status === 'rejected') {
        throw currentResult.reason;
      }

      this.processor.processCurrentWeather(currentResult.value, this.unit);

      if (forecastResult.status === 'fulfilled') {
        this.processor.processForecast(forecastResult.value, this.unit);
      } else {
        this.processor.rawForecastData = null;
      }

      this.saveSearch(cityName);
      this.searchBar.clearInput();
      this.renderWeatherViews();
    } catch (err) {
      this.uiManager.displayError(this.mapErrorToDisplay(err));
    } finally {
      this.uiManager.hideLoading();
    }
  }

  renderWeatherViews() {
    const current = this.processor.processCurrentWeather(null, this.unit);
    if (current) {
      this.uiManager.displayCurrentWeather(current);
      this.uiManager.updateWeatherBackground(current);
    }

    const forecast = this.processor.processForecast(null, this.unit);
    if (forecast.length > 0) {
      this.uiManager.displayForecast(forecast);
      this.uiManager.showChartSection();
      this.chartManager.updateChart(this.processor.formatChartData(this.unit));
    } else {
      this.chartManager.destroyChart();
    }
  }

  saveSearch(cityName) {
    const name = cityName.trim();
    this.searchHistory = [
      name,
      ...this.searchHistory.filter(city => city.toLowerCase() !== name.toLowerCase()),
    ].slice(0, 6);

    localStorage.setItem('skycast_history', JSON.stringify(this.searchHistory));
    this.renderHistory();
  }

  validateCity(cityName) {
    return /^[a-zA-Z\s\u00C0-\u017F.'-]{2,60}$/.test(cityName.trim());
  }

  renderHistory() {
    const container = document.getElementById('historyChips');
    container.innerHTML = '';

    this.searchHistory.forEach(city => {
      const chip = document.createElement('button');
      chip.className = 'chip';
      chip.textContent = city;
      chip.addEventListener('click', () => {
        this.searchBar.setInputValue(city);
        this.loadWeather(city);
      });
      container.appendChild(chip);
    });
  }

  mapErrorToDisplay(err) {
    const message = err?.message || 'Please try again in a moment.';

    if (/city not found/i.test(message)) {
      return {
        title: 'City not found',
        message: 'Double-check the spelling or try a nearby major city.',
      };
    }

    if (/api key/i.test(message) || /not activated/i.test(message)) {
      return {
        title: 'API configuration issue',
        message: 'Your weather API key is missing, invalid, or still activating.',
      };
    }

    if (/server configuration/i.test(message) || /backend setup/i.test(message) || /configuration is incomplete/i.test(message)) {
      return {
        title: 'Server setup problem',
        message: 'Check your .env file and restart the server.',
      };
    }

    if (/too many requests/i.test(message) || /rate limit/i.test(message)) {
      return {
        title: 'Rate limit reached',
        message: 'The app has received too many searches in a short time. Please wait a moment and try again.',
      };
    }

    if (/failed to fetch/i.test(message) || /network/i.test(message) || /provider is unavailable/i.test(message)) {
      return {
        title: 'Network problem',
        message: 'We could not reach the weather service. Check your connection and try again.',
      };
    }

    if (/invalid city/i.test(message)) {
      return {
        title: 'Invalid city name',
        message,
      };
    }

    return {
      title: 'Weather lookup failed',
      message,
    };
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const apiService = new WeatherAPIService('/api');
  const chartManager = new ChartManager('tempChart');
  const uiManager = new UIManager();
  const app = new WeatherApp(apiService, chartManager, uiManager);

  app.initialize();
});
