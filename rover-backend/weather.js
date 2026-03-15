/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🌤️ WEATHER & ENVIRONMENT SERVICE
 * ═══════════════════════════════════════════════════════════════════════════
 * Real-time weather data and environmental awareness
 * 
 * Features:
 * - OpenWeatherMap API integration
 * - Weather-based mission recommendations
 * - Wind speed alerts
 * - Sun position for solar optimization
 * - Temperature monitoring
 * ═══════════════════════════════════════════════════════════════════════════
 */
const axios = require('axios');
class WeatherService {
    constructor() {
        // Free API - Replace with your own key from openweathermap.org
        this.apiKey = process.env.WEATHER_API_KEY || 'demo';
        this.baseUrl = 'https://api.openweathermap.org/data/2.5';
        
        // Cache weather data (updates every 10 minutes)
        this.cache = new Map();
        this.cacheTimeout = 10 * 60 * 1000; // 10 minutes
        
        // Mission safety thresholds
        this.safetyThresholds = {
            maxWindSpeed: 15,      // m/s - Above this, missions should pause
            maxRainIntensity: 5,   // mm/h - Heavy rain warning
            minTemperature: 0,     // °C - Electronics may fail
            maxTemperature: 45,    // °C - Overheating risk
            minVisibility: 500     // meters - Navigation affected
        };
    }

    /**
     * Get current weather at location
     */
    async getCurrentWeather(lat, lng) {
        const cacheKey = `weather_${lat.toFixed(2)}_${lng.toFixed(2)}`;
        const cached = this.cache.get(cacheKey);
        
        if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
            return cached.data;
        }

        try {
            const response = await axios.get(
                `${this.baseUrl}/weather?lat=${lat}&lon=${lng}&appid=${this.apiKey}&units=metric`
            );

            const processed = this.processWeatherData(response.data);
            
            this.cache.set(cacheKey, { data: processed, timestamp: Date.now() });
            return processed;

        } catch (error) {
            console.log('⚠️ Weather API unavailable, using mock data');
            return this.getMockWeather(lat, lng);
        }
    }

    /**
     * Process raw weather data into mission-relevant format
     */
    processWeatherData(apiData) {
        const weather = {
            // Basic conditions
            condition: apiData.weather?.[0]?.main || 'Unknown',
            description: apiData.weather?.[0]?.description || 'No data',
            icon: apiData.weather?.[0]?.icon || '01d',
            
            // Temperature
            temperature: Math.round(apiData.main?.temp || 25),
            feelsLike: Math.round(apiData.main?.feels_like || 25),
            humidity: apiData.main?.humidity || 50,
            
            // Wind
            windSpeed: apiData.wind?.speed || 0,
            windDirection: apiData.wind?.deg || 0,
            windGust: apiData.wind?.gust || 0,
            
            // Visibility
            visibility: apiData.visibility || 10000,
            
            // Rain/Snow
            rain1h: apiData.rain?.['1h'] || 0,
            snow1h: apiData.snow?.['1h'] || 0,
            
            // Clouds
            cloudCover: apiData.clouds?.all || 0,
            
            // Sun position
            sunrise: apiData.sys?.sunrise ? new Date(apiData.sys.sunrise * 1000).toLocaleTimeString() : null,
            sunset: apiData.sys?.sunset ? new Date(apiData.sys.sunset * 1000).toLocaleTimeString() : null,
            
            // Location info
            location: apiData.name || 'Unknown',
            
            // Timestamp
            timestamp: new Date().toISOString(),
            fetchedAt: Date.now()
        };

        // Add mission safety assessment
        weather.missionSafety = this.assessMissionSafety(weather);
        
        return weather;
    }

    /**
     * Assess if weather is safe for mission
     */
    assessMissionSafety(weather) {
        const warnings = [];
        let safetyScore = 100;
        let recommendation = 'GO';

        // Wind check
        if (weather.windSpeed > this.safetyThresholds.maxWindSpeed) {
            warnings.push({
                type: 'WIND',
                severity: 'CRITICAL',
                message: `High wind speed: ${weather.windSpeed} m/s`,
                impact: 'Mission should be postponed'
            });
            safetyScore -= 40;
            recommendation = 'NO-GO';
        } else if (weather.windSpeed > this.safetyThresholds.maxWindSpeed * 0.7) {
            warnings.push({
                type: 'WIND',
                severity: 'WARNING',
                message: `Elevated wind speed: ${weather.windSpeed} m/s`,
                impact: 'Navigation may be affected'
            });
            safetyScore -= 15;
        }

        // Rain check
        if (weather.rain1h > this.safetyThresholds.maxRainIntensity) {
            warnings.push({
                type: 'RAIN',
                severity: 'CRITICAL',
                message: `Heavy rain: ${weather.rain1h} mm/h`,
                impact: 'Electronics at risk'
            });
            safetyScore -= 35;
            recommendation = 'NO-GO';
        } else if (weather.rain1h > 0) {
            warnings.push({
                type: 'RAIN',
                severity: 'WARNING',
                message: `Light rain: ${weather.rain1h} mm/h`,
                impact: 'Traction may be reduced'
            });
            safetyScore -= 10;
        }

        // Temperature check
        if (weather.temperature < this.safetyThresholds.minTemperature) {
            warnings.push({
                type: 'COLD',
                severity: 'CRITICAL',
                message: `Freezing temperature: ${weather.temperature}°C`,
                impact: 'Battery performance degraded'
            });
            safetyScore -= 25;
            recommendation = 'NO-GO';
        } else if (weather.temperature > this.safetyThresholds.maxTemperature) {
            warnings.push({
                type: 'HEAT',
                severity: 'CRITICAL',
                message: `Extreme heat: ${weather.temperature}°C`,
                impact: 'Overheating risk'
            });
            safetyScore -= 30;
            recommendation = 'NO-GO';
        }

        // Visibility check
        if (weather.visibility < this.safetyThresholds.minVisibility) {
            warnings.push({
                type: 'VISIBILITY',
                severity: 'WARNING',
                message: `Low visibility: ${weather.visibility}m`,
                impact: 'GPS navigation recommended over visual'
            });
            safetyScore -= 10;
        }

        // Adjust recommendation based on score
        if (safetyScore >= 80) {
            recommendation = 'GO';
        } else if (safetyScore >= 60) {
            recommendation = 'CAUTION';
        } else {
            recommendation = 'NO-GO';
        }

        return {
            safe: safetyScore >= 60,
            score: Math.max(0, safetyScore),
            recommendation,
            warnings,
            summary: this.generateSafetySummary(recommendation, warnings)
        };
    }

    /**
     * Generate human-readable safety summary
     */
    generateSafetySummary(recommendation, warnings) {
        if (recommendation === 'GO') {
            return '✅ Conditions are optimal for mission operations';
        } else if (recommendation === 'CAUTION') {
            return `⚠️ Proceed with caution: ${warnings.map(w => w.type).join(', ')}`;
        } else {
            return `🛑 Mission not recommended: ${warnings.filter(w => w.severity === 'CRITICAL').map(w => w.message).join('; ')}`;
        }
    }

    /**
     * Get weather forecast (hourly)
     */
    async getHourlyForecast(lat, lng, hours = 12) {
        const cacheKey = `forecast_${lat.toFixed(2)}_${lng.toFixed(2)}_${hours}`;
        const cached = this.cache.get(cacheKey);
        
        if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
            return cached.data;
        }

        try {
            const cnt = Math.ceil(hours / 3);
            const response = await axios.get(
                `${this.baseUrl}/forecast?lat=${lat}&lon=${lng}&appid=${this.apiKey}&units=metric&cnt=${cnt}`
            );

            const data = response.data;
            const forecast = data.list.slice(0, Math.ceil(hours / 3)).map(item => ({
                time: new Date(item.dt * 1000).toLocaleTimeString(),
                datetime: new Date(item.dt * 1000).toISOString(),
                condition: item.weather?.[0]?.main,
                temperature: Math.round(item.main?.temp),
                windSpeed: item.wind?.speed,
                rain: item.rain?.['3h'] || 0,
                cloudCover: item.clouds?.all
            }));

            this.cache.set(cacheKey, { data: forecast, timestamp: Date.now() });
            return forecast;

        } catch (error) {
            return this.getMockForecast(hours);
        }
    }

    /**
     * Get best mission window in next 24h
     */
    async getBestMissionWindow(lat, lng) {
        const forecast = await this.getHourlyForecast(lat, lng, 24);
        
        let bestWindow = null;
        let bestScore = 0;

        for (let i = 0; i < forecast.length; i++) {
            const item = forecast[i];
            let score = 100;

            // Penalize bad weather
            if (item.windSpeed > 10) score -= 30;
            if (item.rain > 0) score -= 20;
            if (item.temperature < 5 || item.temperature > 35) score -= 15;
            if (item.cloudCover > 80) score -= 5;

            if (score > bestScore) {
                bestScore = score;
                bestWindow = {
                    time: item.time,
                    datetime: item.datetime,
                    score,
                    conditions: item
                };
            }
        }

        return {
            bestWindow,
            forecast: forecast.slice(0, 8), // Next 24h summary
            recommendation: bestScore >= 70 
                ? `Best time for mission: ${bestWindow?.time}` 
                : 'No optimal window found in next 24h'
        };
    }

    /**
     * Calculate sun position (for solar panels / camera optimization)
     */
    getSunPosition(lat, lng, date = new Date()) {
        // Simplified sun position calculation
        const dayOfYear = Math.floor((date - new Date(date.getFullYear(), 0, 0)) / (1000 * 60 * 60 * 24));
        const declination = 23.45 * Math.sin((360 / 365) * (dayOfYear - 81) * Math.PI / 180);
        
        const hourAngle = (date.getHours() + date.getMinutes() / 60 - 12) * 15;
        
        const latRad = lat * Math.PI / 180;
        const decRad = declination * Math.PI / 180;
        const haRad = hourAngle * Math.PI / 180;

        const altitude = Math.asin(
            Math.sin(latRad) * Math.sin(decRad) +
            Math.cos(latRad) * Math.cos(decRad) * Math.cos(haRad)
        ) * 180 / Math.PI;

        const azimuth = Math.atan2(
            Math.sin(haRad),
            Math.cos(haRad) * Math.sin(latRad) - Math.tan(decRad) * Math.cos(latRad)
        ) * 180 / Math.PI + 180;

        const isDaytime = altitude > 0;
        
        return {
            altitude: Math.round(altitude * 10) / 10,
            azimuth: Math.round(azimuth * 10) / 10,
            isDaytime,
            optimalSolarAngle: isDaytime ? Math.round(90 - altitude) : null,
            lightLevel: isDaytime ? Math.min(100, Math.max(0, altitude * 2)) : 0
        };
    }

    /**
     * Get UV index and solar radiation estimate
     */
    async getSolarData(lat, lng) {
        try {
            // Use One Call API 3.0 (UVI endpoint was deprecated)
            const response = await axios.get(
                `${this.baseUrl}/weather?lat=${lat}&lon=${lng}&appid=${this.apiKey}&units=metric`
            );

            // Estimate UV from cloud cover and sun altitude
            const sunPos = this.getSunPosition(lat, lng);
            const cloudCover = response.data?.clouds?.all || 0;
            const estimatedUV = sunPos.isDaytime
                ? Math.max(0, (sunPos.altitude / 90) * 10 * (1 - cloudCover / 150))
                : 0;

            return {
                uvIndex: Math.round(estimatedUV * 10) / 10,
                uvRisk: this.getUVRiskLevel(estimatedUV),
                solarRadiation: Math.round(estimatedUV * 50),
                chargingEfficiency: Math.min(100, Math.round(estimatedUV * 15))
            };

        } catch (error) {
            return this.getMockSolarData();
        }
    }

    /**
     * Clean expired entries from the weather cache
     */
    cleanExpiredCache() {
        const now = Date.now();
        let cleaned = 0;
        this.cache.forEach((value, key) => {
            if (now - value.timestamp > this.cacheTimeout * 3) { // 30 minutes stale
                this.cache.delete(key);
                cleaned++;
            }
        });
        if (cleaned > 0) {
            console.log(`🧹 Cleaned ${cleaned} expired weather cache entries`);
        }
    }

    getUVRiskLevel(uv) {
        if (uv <= 2) return 'Low';
        if (uv <= 5) return 'Moderate';
        if (uv <= 7) return 'High';
        if (uv <= 10) return 'Very High';
        return 'Extreme';
    }

    // ═══════════════════════════════════════════════════════════════════════
    // MOCK DATA (when API unavailable)
    // ═══════════════════════════════════════════════════════════════════════

    getMockWeather(lat, lng) {
        const hour = new Date().getHours();
        const isDaytime = hour >= 6 && hour <= 18;

        const weather = {
            condition: isDaytime ? 'Clear' : 'Clear',
            description: isDaytime ? 'clear sky' : 'clear night',
            icon: isDaytime ? '01d' : '01n',
            temperature: 28 + Math.sin(hour / 24 * Math.PI * 2) * 8,
            feelsLike: 30,
            humidity: 45,
            windSpeed: 2 + Math.random() * 3,
            windDirection: Math.floor(Math.random() * 360),
            windGust: 5,
            visibility: 10000,
            rain1h: 0,
            snow1h: 0,
            cloudCover: 10,
            sunrise: '06:15 AM',
            sunset: '06:45 PM',
            location: 'Demo Location',
            timestamp: new Date().toISOString(),
            fetchedAt: Date.now(),
            source: 'mock'
        };

        weather.missionSafety = this.assessMissionSafety(weather);
        return weather;
    }

    getMockForecast(hours) {
        const forecast = [];
        const now = new Date();
        
        for (let i = 0; i < Math.ceil(hours / 3); i++) {
            const time = new Date(now.getTime() + i * 3 * 60 * 60 * 1000);
            forecast.push({
                time: time.toLocaleTimeString(),
                datetime: time.toISOString(),
                condition: 'Clear',
                temperature: 25 + Math.sin(time.getHours() / 24 * Math.PI * 2) * 8,
                windSpeed: 2 + Math.random() * 3,
                rain: 0,
                cloudCover: Math.floor(Math.random() * 30)
            });
        }
        
        return forecast;
    }

    getMockSolarData() {
        const hour = new Date().getHours();
        const isDaytime = hour >= 6 && hour <= 18;
        
        return {
            uvIndex: isDaytime ? 5 + Math.random() * 3 : 0,
            uvRisk: isDaytime ? 'Moderate' : 'Low',
            solarRadiation: isDaytime ? 400 + Math.random() * 200 : 0,
            chargingEfficiency: isDaytime ? 70 + Math.random() * 20 : 0,
            source: 'mock'
        };
    }
}

// Export singleton
module.exports = new WeatherService();
