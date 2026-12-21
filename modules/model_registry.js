/**
 * Model Registry
 *
 * Single source of truth for the forecast models the app can request.
 * Coverage, fallback policy, display metadata and metric semantics live here
 * so UI and fetch code do not infer them from a country label or array index.
 */

const ModelRegistry = (() => {
    const METRICS = {
        tempMax: {
            field: 'temperature_2m_max',
            label: 'Daily maximum temperature',
            unit: '°C',
            semantics: 'Maximum 2 m air temperature over the local forecast day.'
        },
        tempMin: {
            field: 'temperature_2m_min',
            label: 'Daily minimum temperature',
            unit: '°C',
            semantics: 'Minimum 2 m air temperature over the local forecast day.'
        },
        precipProbabilityMax: {
            field: 'precipitation_probability_max',
            label: 'Maximum hourly precipitation probability',
            unit: '%',
            semantics: 'Maximum hourly probability for more than 0.1 mm in the preceding hour. This is not a whole-day probability.'
        },
        precipAmount: {
            field: 'precipitation_sum',
            label: 'Total precipitation amount',
            unit: 'mm',
            semantics: 'Total rain, showers and snow water equivalent over the local forecast day.'
        },
        snowAmount: {
            field: 'snowfall_sum',
            label: 'Snowfall amount',
            unit: 'cm',
            semantics: 'Forecast snow accumulation over the local forecast day.'
        },
        windSpeedMax: {
            field: 'windspeed_10m_max',
            label: 'Maximum 10 m wind speed',
            unit: 'km/h',
            semantics: 'Maximum forecast 10 m wind speed over the local forecast day.'
        },
        windGustsMax: {
            field: 'windgusts_10m_max',
            label: 'Maximum 10 m wind gusts',
            unit: 'km/h',
            semantics: 'Maximum forecast 10 m wind gust over the local forecast day.'
        },
        weatherCode: {
            field: 'weather_code',
            label: 'Weather code',
            unit: 'WMO code',
            semantics: 'Daily dominant/worst weather code supplied by the provider; not a continuous measurement.'
        }
    };

    const COMMON_METRICS = Object.keys(METRICS);

    const MODELS = {
        gem_regional: {
            id: 'gem_regional',
            name: 'GEM (Canada)',
            product: 'GEM Regional (RDPS family)',
            provider: 'Canadian Meteorological Centre via Open-Meteo',
            sourceUrl: 'https://open-meteo.com/en/docs/gem-api',
            type: 'deterministic',
            coverage: { kind: 'regional', description: 'North America and North Pole; the app uses CA country metadata for safe default selection.', global: false },
            maxLeadDays: 3.5,
            updateCadence: 'Every 6 hours (provider-described)',
            probabilitySource: 'GEM Global Ensemble (GEPS) hourly members',
            probabilityWindow: 'Preceding hour; more than 0.1 mm.',
            fallbackModelId: 'gem_global',
            selectionCountryCodes: ['CA'],
            colorVar: 'var(--gem-color)',
            supportedMetrics: COMMON_METRICS
        },
        gem_global: {
            id: 'gem_global',
            name: 'GEM Global',
            product: 'GEM Global',
            provider: 'Canadian Meteorological Centre via Open-Meteo',
            sourceUrl: 'https://open-meteo.com/en/docs/gem-api',
            type: 'deterministic',
            coverage: { kind: 'global', description: 'Global; 0.15° grid.', global: true },
            maxLeadDays: 10,
            updateCadence: 'Every 12 hours (provider-described)',
            probabilitySource: 'GEM Global Ensemble (GEPS) hourly members',
            probabilityWindow: 'Preceding hour; more than 0.1 mm.',
            fallbackModelId: null,
            selectionCountryCodes: null,
            colorVar: 'var(--gem-color)',
            supportedMetrics: COMMON_METRICS
        },
        ecmwf_ifs025: {
            id: 'ecmwf_ifs025',
            name: 'ECMWF (Euro)',
            product: 'ECMWF IFS 0.25° open-data',
            provider: 'ECMWF via Open-Meteo',
            sourceUrl: 'https://open-meteo.com/en/docs/ecmwf-api',
            type: 'deterministic',
            coverage: { kind: 'global', description: 'Global; 0.25° grid (~25 km), not the 9 km HRES product.', global: true },
            maxLeadDays: 15,
            updateCadence: 'Every 6 hours (provider-described)',
            probabilitySource: 'ECMWF IFS ensemble at 0.25°',
            probabilityWindow: 'Preceding hour; more than 0.1 mm.',
            fallbackModelId: null,
            selectionCountryCodes: null,
            colorVar: 'var(--euro-color)',
            supportedMetrics: COMMON_METRICS
        },
        gfs_seamless: {
            id: 'gfs_seamless',
            name: 'GFS (USA)',
            product: 'Open-Meteo GFS Seamless (GFS combined with RRFS over North America and other provider inputs)',
            provider: 'NOAA GFS/RRFS via Open-Meteo',
            sourceUrl: 'https://open-meteo.com/en/docs/gfs-api',
            type: 'deterministic',
            coverage: { kind: 'seamless', description: 'Global provider blend; local components differ by region.', global: true },
            maxLeadDays: 16,
            updateCadence: 'Components update on different schedules (provider-described)',
            probabilitySource: '30-member 0.25° ensemble (provider-described)',
            probabilityWindow: 'Preceding hour; more than 0.1 mm.',
            fallbackModelId: null,
            selectionCountryCodes: null,
            colorVar: 'var(--gfs-color)',
            supportedMetrics: COMMON_METRICS
        }
    };

    const DEFAULT_GLOBAL_PAIR = ['ecmwf_ifs025', 'gfs_seamless'];
    const CANADA_PAIR = ['gem_regional', 'ecmwf_ifs025'];

    function get(id) {
        return MODELS[id] || null;
    }

    function has(id) {
        return Boolean(MODELS[id]);
    }

    function all() {
        return Object.values(MODELS);
    }

    function defaultPairFor(countryCode) {
        const code = countryCode ? String(countryCode).toUpperCase() : null;
        return code === 'CA' ? CANADA_PAIR.slice() : DEFAULT_GLOBAL_PAIR.slice();
    }

    function fallbackFor(id) {
        const model = MODELS[id];
        return model && model.fallbackModelId ? model.fallbackModelId : null;
    }

    function nameFor(id) {
        return MODELS[id] ? MODELS[id].name : id;
    }

    function colorFor(id) {
        return MODELS[id] ? MODELS[id].colorVar : 'var(--text)';
    }

    function metric(field) {
        return Object.values(METRICS).find(spec => spec.field === field) || null;
    }

    /**
     * Field names for a same-family fallback series. Kept in the registry so
     * API blending does not carry its own hardcoded list.
     */
    function blendVariables(regionalId, fallbackId) {
        const variables = {};
        for (const [key, spec] of Object.entries(METRICS)) {
            variables[key] = {
                reg: `${spec.field}_${regionalId}`,
                fallback: `${spec.field}_${fallbackId}`
            };
        }
        return variables;
    }

    /**
     * Only registry IDs are allowed in future selection/share parameters.
     * Returns null for an invalid or duplicate pair rather than guessing.
     */
    function isSelectable(id, countryCode) {
        const model = MODELS[id];
        if (!model) return false;
        if (!model.selectionCountryCodes) return true;
        return model.selectionCountryCodes.includes(String(countryCode || '').toUpperCase());
    }

    function availableModels(countryCode) {
        return all().filter(model => isSelectable(model.id, countryCode));
    }

    function isPairAvailable(ids, countryCode) {
        const pair = validatePair(ids);
        return Boolean(pair) && pair.every(id => isSelectable(id, countryCode));
    }

    function validatePair(ids) {
        if (!Array.isArray(ids) || ids.length !== 2) return null;
        const a = String(ids[0]);
        const b = String(ids[1]);
        if (!has(a) || !has(b) || a === b) return null;
        return [a, b];
    }

    return {
        get,
        has,
        all,
        defaultPairFor,
        fallbackFor,
        nameFor,
        colorFor,
        metric,
        blendVariables,
        validatePair,
        isSelectable,
        availableModels,
        isPairAvailable,
        metrics: METRICS
    };
})();
