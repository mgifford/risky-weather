/**
 * Scenario Module
 * Handles URL-driven overrides and synthetic forecast data for testing
 */

const Scenario = (() => {
    const NUMERIC_LIMITS = {
        t_out: { min: -60, max: 60, label: 'outdoor temperature (°C)' },
        rh_out: { min: 0, max: 100, label: 'relative humidity (%)' },
        dp_out: { min: -80, max: 50, label: 'dew point (°C)' },
        rain_48h: { min: 0, max: 1000, label: '48-hour rain (mm)' },
        snow_24h: { min: 0, max: 500, label: '24-hour snow (cm)' },
        tmin_overnight: { min: -70, max: 50, label: 'overnight minimum (°C)' }
    };
    const SEASONS = ['winter', 'spring', 'summer', 'fall'];
    let SCENARIOS = null;

    /**
     * True when URL overrides would replace or alter real forecast values.
     * Such data is a labelled simulation and must never be saved or scored.
     */
    function isSimulation(overrides) {
        return !!overrides && overrides.mode === 'scenario';
    }

    function readNumberOverride(params, key, invalid) {
        if (!params.has(key)) return undefined;
        const raw = params.get(key);
        const value = Number(raw);
        const limits = NUMERIC_LIMITS[key];
        if (raw === '' || raw === null || !Number.isFinite(value) || value < limits.min || value > limits.max) {
            invalid.push({
                key,
                value: raw,
                reason: `${limits.label} must be a finite number between ${limits.min} and ${limits.max}.`
            });
            return undefined;
        }
        return value;
    }

    /**
     * Parse URL query parameters for overrides
     */
    function parseOverrides(searchString) {
        const params = new URLSearchParams(searchString);
        const overrides = {
            mode: 'real',
            invalid: []
        };

        // Debug mode
        if (params.has('debug')) {
            overrides.debug = params.get('debug') === '1';
        }

        // Scenario name
        if (params.has('scenario')) {
            const name = params.get('scenario');
            if (getScenario(name)) {
                overrides.scenario = name;
            } else {
                overrides.invalid.push({
                    key: 'scenario',
                    value: name,
                    reason: `Unknown scenario. Allowed names: ${Object.keys(SCENARIOS || {}).join(', ')}.`
                });
            }
        }

        // Numeric overrides
        for (const key of Object.keys(NUMERIC_LIMITS)) {
            const value = readNumberOverride(params, key, overrides.invalid);
            if (value !== undefined) overrides[key] = value;
        }
        if (params.has('season')) {
            const season = params.get('season');
            if (SEASONS.includes(season)) overrides.season = season;
            else overrides.invalid.push({ key: 'season', value: season, reason: `Season must be one of: ${SEASONS.join(', ')}.` });
        }
        if (params.has('now')) {
            const now = params.get('now');
            const parsed = new Date(now);
            if (now && Number.isFinite(parsed.getTime())) overrides.now = now;
            else overrides.invalid.push({ key: 'now', value: now, reason: 'now must be a valid date/time string.' });
        }
        if (params.has('eggs')) overrides.eggs = params.get('eggs') === '1';

        if (overrides.scenario || Object.keys(NUMERIC_LIMITS).some(key => overrides[key] !== undefined) ||
            overrides.season || overrides.now || overrides.eggs) {
            overrides.mode = 'scenario';
        }

        return overrides;
    }

    /**
     * Generate synthetic forecast data for a named scenario
     */
    function getScenario(name) {
        if (!SCENARIOS) SCENARIOS = {
            tropicalNight: {
                current: {
                    temperature_2m: 24,
                    relative_humidity_2m: 75,
                    weather_code: 3
                },
                daily: {
                    temperature_2m_min: [20],
                    temperature_2m_max: [28],
                    precipitation_sum: [0],
                    snowfall_sum: [0]
                }
            },
            coolDryNight: {
                current: {
                    temperature_2m: 15,
                    relative_humidity_2m: 55,
                    weather_code: 0
                },
                daily: {
                    temperature_2m_min: [12],
                    temperature_2m_max: [18],
                    precipitation_sum: [0],
                    snowfall_sum: [0]
                }
            },
            coolHumidNight: {
                current: {
                    temperature_2m: 16,
                    relative_humidity_2m: 78,
                    weather_code: 2
                },
                daily: {
                    temperature_2m_min: [13],
                    temperature_2m_max: [19],
                    precipitation_sum: [2],
                    snowfall_sum: [0]
                }
            },
            freezeThawRain: {
                current: {
                    temperature_2m: 3,
                    relative_humidity_2m: 85,
                    weather_code: 51
                },
                daily: {
                    temperature_2m_min: [-2],
                    temperature_2m_max: [5],
                    precipitation_sum: [15],
                    snowfall_sum: [0]
                }
            },
            heavySnow: {
                current: {
                    temperature_2m: -5,
                    relative_humidity_2m: 90,
                    weather_code: 71
                },
                daily: {
                    temperature_2m_min: [-8],
                    temperature_2m_max: [-2],
                    precipitation_sum: [5],
                    snowfall_sum: [18]
                }
            },
            lightSnowWarmingSoon: {
                current: {
                    temperature_2m: -2,
                    relative_humidity_2m: 80,
                    weather_code: 71
                },
                daily: {
                    temperature_2m_min: [1],
                    temperature_2m_max: [8],
                    precipitation_sum: [3],
                    snowfall_sum: [6]
                }
            },
            droughtSummer: {
                current: {
                    temperature_2m: 30,
                    relative_humidity_2m: 40,
                    weather_code: 0
                },
                daily: {
                    temperature_2m_min: [22],
                    temperature_2m_max: [32],
                    precipitation_sum: [0],
                    snowfall_sum: [0]
                }
            },
            heatDay: {
                current: {
                    temperature_2m: 33,
                    relative_humidity_2m: 45,
                    weather_code: 0
                },
                daily: {
                    temperature_2m_min: [25],
                    temperature_2m_max: [35],
                    precipitation_sum: [0],
                    snowfall_sum: [0]
                }
            }
        };

        return SCENARIOS[name] || null;
    }

    /**
     * Expand single-day scenario data to 7 days for UI rendering
     */
    function expandScenarioTo7Days(scenarioData) {
        const data = JSON.parse(JSON.stringify(scenarioData));
        
        if (!data.daily) data.daily = {};
        
        // Generate 7-day time array (starting today)
        const today = new Date();
        const times = [];
        for (let i = 0; i < 7; i++) {
            const date = new Date(today);
            date.setDate(date.getDate() + i);
            times.push(date.toISOString().split('T')[0]);
        }
        data.daily.time = times;
        
        // Expand daily arrays to 7 days
        const fieldsToExpand = [
            'temperature_2m_min',
            'temperature_2m_max', 
            'precipitation_probability_max',
            'precipitation_sum',
            'snowfall_sum',
            'windspeed_10m_max',
            'windgusts_10m_max',
            'weather_code'
        ];
        
        fieldsToExpand.forEach(field => {
            if (data.daily[field] && Array.isArray(data.daily[field])) {
                const baseValue = data.daily[field][0];
                // Extend with gradual decay to show forecast evolution
                const decayFactor = 0.95;
                data.daily[field] = [
                    data.daily[field][0],
                    baseValue * decayFactor,
                    baseValue * decayFactor ** 2,
                    baseValue * decayFactor ** 3,
                    baseValue * decayFactor ** 4,
                    baseValue * decayFactor ** 5,
                    baseValue * decayFactor ** 6
                ];
            }
        });
        
        return data;
    }

    function getModelSuffixes(forecastData) {
        const suffixes = new Set();
        const pattern = /^(?:temperature_2m_max|temperature_2m_min|precipitation_sum|snowfall_sum|precipitation_probability_max|windspeed_10m_max|windgusts_10m_max|weather_code)_(.+)$/;
        for (const key of Object.keys(forecastData?.daily || {})) {
            const match = key.match(pattern);
            if (match) suffixes.add(match[1]);
        }
        return Array.from(suffixes);
    }

    function setModelSeries(data, suffixes, field, values) {
        data.daily[field] = values.slice();
        for (const suffix of suffixes) data.daily[`${field}_${suffix}`] = values.slice();
    }

    /**
     * Apply validated simulation overrides to a copy of the forecast data.
     * Never mutates the live forecast object. A simulation is labelled and
     * must not be saved or scored.
     */
    function applyOverrides(forecastData, overrides, config = null) {
        if (!overrides || !isSimulation(overrides)) return forecastData;

        const suffixes = getModelSuffixes(forecastData);
        if (config) {
            for (const id of [config.modelA, config.modelB]) {
                if (id && !suffixes.includes(id)) suffixes.push(id);
            }
        }

        let data;
        if (overrides.scenario) {
            const scenarioData = getScenario(overrides.scenario);
            if (!scenarioData) return forecastData;
            data = expandScenarioTo7Days(scenarioData);
            data.daily = data.daily || {};
            // Scenarios describe one synthetic series; copy it to both model
            // slots so the normal model-comparison UI can render it.
            const fields = [
                'temperature_2m_min', 'temperature_2m_max', 'precipitation_probability_max',
                'precipitation_sum', 'snowfall_sum', 'windspeed_10m_max',
                'windgusts_10m_max', 'weather_code'
            ];
            if (!data.daily.weather_code && data.current && data.current.weather_code !== undefined) {
                data.daily.weather_code = new Array(data.daily.time.length).fill(data.current.weather_code);
            }
            for (const field of fields) {
                if (Array.isArray(data.daily[field])) {
                    for (const suffix of suffixes) data.daily[`${field}_${suffix}`] = data.daily[field].slice();
                }
            }
        } else {
            data = JSON.parse(JSON.stringify(forecastData));
        }

        if (!data.current) data.current = {};
        if (!data.daily) data.daily = {};

        if (!data.daily.time) {
            const today = new Date();
            const times = [];
            for (let i = 0; i < 7; i++) {
                const date = new Date(today);
                date.setDate(date.getDate() + i);
                times.push(date.toISOString().split('T')[0]);
            }
            data.daily.time = times;
        }

        // Numeric overrides take precedence over the named scenario.
        if (overrides.t_out !== undefined) data.current.temperature_2m = overrides.t_out;
        if (overrides.rh_out !== undefined) data.current.relative_humidity_2m = overrides.rh_out;
        if (overrides.dp_out !== undefined) data.current.dewpoint_2m = overrides.dp_out;
        if (overrides.rain_48h !== undefined) {
            setModelSeries(data, suffixes, 'precipitation_sum',
                [overrides.rain_48h / 2, overrides.rain_48h / 2, 0, 0, 0, 0, 0]);
        }
        if (overrides.snow_24h !== undefined) {
            setModelSeries(data, suffixes, 'snowfall_sum',
                [overrides.snow_24h, 0, 0, 0, 0, 0, 0]);
        }
        if (overrides.tmin_overnight !== undefined) {
            const v = overrides.tmin_overnight;
            setModelSeries(data, suffixes, 'temperature_2m_min', [v, v + 1, v + 2, v + 2, v + 1, v, v]);
        }

        // Actions read unsuffixed daily fields; provide model-A aliases for
        // the simulation only.
        for (const field of ['precipitation_sum', 'snowfall_sum', 'temperature_2m_min', 'temperature_2m_max', 'weather_code']) {
            if (!Array.isArray(data.daily[field]) && suffixes.length && Array.isArray(data.daily[`${field}_${suffixes[0]}`])) {
                data.daily[field] = data.daily[`${field}_${suffixes[0]}`].slice();
            }
        }
        data.simulation = true;
        data.provenance = null; // synthetic values have no model provenance
        return data;
    }

    /**
     * Get scenario mode badge info
     */
    function getScenarioModeBadge(overrides) {
        if (!overrides) return null;
        const simulated = isSimulation(overrides);
        const invalid = Array.isArray(overrides.invalid) ? overrides.invalid : [];
        if (!simulated && invalid.length === 0) return null;

        const parts = [];
        if (overrides.scenario) {
            parts.push(`Scenario: ${overrides.scenario}`);
        }
        if (overrides.debug) {
            parts.push('Debug: ON');
        }
        if (invalid.length) {
            parts.push(`Rejected overrides: ${invalid.map(item => item.key).join(', ')} (values ignored)`);
        }

        return {
            text: `${simulated ? 'Simulation — not real weather. Not saved or scored. ' : 'Invalid URL overrides ignored. '}${parts.join(' • ')}`,
            show: true
        };
    }

    /**
     * Create debug output
     */
    function getDebugInfo(candidates, filtered, overrides, dismissed) {
        const info = {
            mode: overrides.mode || 'real',
            scenario: overrides.scenario || null,
            overridesActive: Object.keys(overrides).filter(k =>
                !['mode', 'debug', 'invalid'].includes(k) && overrides[k]
            ).length > 0,
            candidates: candidates.map(a => ({ id: a.id, type: a.type, title: a.title })),
            filtered: filtered.map(a => ({ id: a.id, type: a.type, title: a.title })),
            dismissed: dismissed
        };
        return info;
    }

    /**
     * Clear overrides from URL
     */
    function clearOverrides() {
        window.history.replaceState({}, document.title, window.location.pathname);
    }

    return {
        parseOverrides,
        getScenario,
        isSimulation,
        applyOverrides,
        getScenarioModeBadge,
        getDebugInfo,
        clearOverrides
    };
})();
