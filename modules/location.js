/**
 * Location module
 * Validates, normalises and describes the one location selection used by the
 * app. It has no DOM or network access.
 *
 * Precedence used by App:
 *   1. valid shared-link coordinates or a selected city result
 *   2. remembered selection
 *   3. explicit user action (device location or approximate IP lookup)
 *   4. a clearly labelled example location, plus the manual search chooser
 */

const Location = (() => {
    'use strict';

    const SUPPORTED_LANGUAGES = ['en', 'fr'];
    const SOURCES = ['shared', 'remembered', 'manual', 'device', 'ip', 'example'];
    const SOURCE_LABELS = {
        shared: 'Shared link location',
        remembered: 'Remembered location',
        manual: 'City chosen by you',
        device: 'Your device location (you gave permission)',
        ip: 'Approximate location from your IP address (may be inaccurate)',
        example: 'Example location, not your location'
    };

    function isFiniteNumber(value) {
        return typeof value === 'number' && Number.isFinite(value);
    }

    function parseCoordinate(value) {
        if (isFiniteNumber(value)) return value;
        if (typeof value !== 'string' || value.trim() === '') return null;
        const number = Number(value);
        return Number.isFinite(number) ? number : null;
    }

    /** Returns the numeric pair when valid, otherwise null. Zero is valid. */
    function validCoordinates(lat, lon) {
        const latitude = parseCoordinate(lat);
        const longitude = parseCoordinate(lon);
        if (latitude === null || longitude === null) return null;
        if (latitude < -90 || latitude > 90) return null;
        if (longitude < -180 || longitude > 180) return null;
        return { lat: latitude, lon: longitude };
    }

    function cleanText(value, maxLength = 120) {
        if (value === null || value === undefined) return '';
        if (typeof value !== 'string' && typeof value !== 'number') return '';
        return String(value)
            .replace(/[\u0000-\u001f\u007f]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, maxLength);
    }

    function isValidTimeZone(timeZone) {
        if (typeof timeZone !== 'string' || !timeZone) return false;
        try {
            new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
            return true;
        } catch (error) {
            return false;
        }
    }

    /**
     * Normalise a partial selection object into the single stored shape.
     * Returns null for invalid coordinates.
     */
    function normalize(input) {
        if (!input || typeof input !== 'object') return null;
        const coords = validCoordinates(input.lat, input.lon);
        if (!coords) return null;

        const name = cleanText(input.name ?? input.city ?? input.displayName ?? '', 120) || 'Location';
        const region = cleanText(input.region ?? input.admin1 ?? '', 120);
        const country = cleanText(input.country ?? '', 120);
        let countryCode = cleanText(input.countryCode ?? input.country_code ?? '', 2).toUpperCase();
        if (!/^[A-Z]{2}$/.test(countryCode)) countryCode = '';
        const timezone = isValidTimeZone(input.timezone) ? input.timezone : null;
        const id = input.id === null || input.id === undefined || input.id === '' ? null : cleanText(String(input.id), 80);
        const source = SOURCES.includes(input.source) ? input.source : 'manual';
        const displayName = [name, region, country].filter(Boolean).join(', ') || name;

        return {
            id,
            name,
            city: name, // backwards-compatible field used by older helpers
            region,
            country,
            countryCode: countryCode || null,
            timezone,
            // Two decimals is roughly 1 km and matches the rounded share URL,
            // so a reload resolves to the same stored location.
            lat: Number(coords.lat.toFixed(2)),
            lon: Number(coords.lon.toFixed(2)),
            source,
            displayName
        };
    }

    /** Normalise a saved location (including the older {lat,lon,city,country} shape). */
    function fromStored(value) {
        if (!value || typeof value !== 'object') return null;
        return normalize({ ...value, source: 'remembered' });
    }

    /** Convert one Open-Meteo geocoding result into a selection. */
    function fromGeocoderResult(result) {
        if (!result || typeof result !== 'object') return null;
        return normalize({
            id: result.id,
            name: result.name,
            region: result.admin1 ?? result.region,
            country: result.country,
            countryCode: result.country_code ?? result.countryCode,
            timezone: result.timezone,
            lat: result.latitude ?? result.lat,
            lon: result.longitude ?? result.lon,
            source: 'manual'
        });
    }

    /**
     * Parse and validate location-related URL parameters.
     * Coordinates, when both valid, win over a city label. Invalid coordinates
     * are never used. A city-only legacy share link is returned as cityOnly for
     * one explicit geocode attempt by the app.
     */
    function parseModelSelection(searchString) {
        const params = new URLSearchParams(searchString || '');
        const notices = [];
        if (!params.has('models') && !params.has('models_v')) return { pair: null, notices };
        if (params.get('models_v') !== '1') {
            notices.push('A shared model selection needs models_v=1; it was ignored.');
            return { pair: null, notices };
        }
        const ids = String(params.get('models') || '').split(',').map(id => id.trim());
        const pair = typeof ModelRegistry !== 'undefined' ? ModelRegistry.validatePair(ids) : null;
        if (!pair) {
            notices.push('The shared model selection names an unknown or duplicate model and was ignored.');
            return { pair: null, notices };
        }
        return { pair, notices };
    }

    function parseShareParams(searchString) {
        const params = new URLSearchParams(searchString || '');
        const notices = [];
        const modelSelection = parseModelSelection(searchString);
        notices.push(...modelSelection.notices);
        let language = null;

        if (params.has('lang')) {
            const requested = String(params.get('lang') || '').toLowerCase();
            if (SUPPORTED_LANGUAGES.includes(requested)) language = requested;
            else notices.push('The shared language code was not recognised and was ignored.');
        }

        const hasLat = params.has('lat');
        const hasLon = params.has('lon');
        let selection = null;

        if (hasLat || hasLon) {
            if (!hasLat || !hasLon) {
                notices.push('A shared location needs both latitude and longitude; the incomplete coordinates were ignored.');
            } else {
                const coords = validCoordinates(params.get('lat'), params.get('lon'));
                if (!coords) {
                    notices.push('The shared coordinates were not valid; they were ignored.');
                } else {
                    selection = normalize({
                        id: params.get('place'),
                        name: params.get('city') || 'Shared location',
                        region: params.get('region') || '',
                        country: params.get('country') || '',
                        countryCode: params.get('cc') || '',
                        timezone: params.get('tz') || '',
                        lat: coords.lat,
                        lon: coords.lon,
                        source: 'shared'
                    });
                }
            }
        }

        let cityOnly = null;
        if (!selection) {
            const city = cleanText(params.get('city') || '', 120);
            if (city) cityOnly = city;
        }

        return { selection, cityOnly, language, notices, modelPair: modelSelection.pair };
    }

    function describeSource(source) {
        if (typeof I18n !== 'undefined') {
            const key = `location.source.${source}`;
            const translated = I18n.t(key);
            if (translated && translated !== key) return translated;
        }
        return SOURCE_LABELS[source] || 'Location';
    }

    function withSource(selection, source) {
        const normalized = normalize(selection);
        if (!normalized) return null;
        return normalize({ ...normalized, source });
    }

    function withName(selection, name) {
        const normalized = normalize(selection);
        if (!normalized) return null;
        return normalize({ ...normalized, name: name || normalized.name, country: normalized.country });
    }

    function toShareQuery(selection, language = null) {
        const params = new URLSearchParams();
        const normalized = normalize(selection);
        if (normalized) {
            // Two decimals is about 1 km precision and deliberately not a
            // device-location identifier. Users choose the city result.
            params.set('lat', normalized.lat.toFixed(2));
            params.set('lon', normalized.lon.toFixed(2));
            params.set('city', normalized.name);
            if (normalized.id) params.set('place', normalized.id);
            if (normalized.region) params.set('region', normalized.region);
            if (normalized.country) params.set('country', normalized.country);
            if (normalized.countryCode) params.set('cc', normalized.countryCode);
            if (normalized.timezone) params.set('tz', normalized.timezone);
        }
        if (language) params.set('lang', language);
        return params;
    }

    return {
        SUPPORTED_LANGUAGES,
        SOURCES,
        validCoordinates,
        isValidTimeZone,
        cleanText,
        normalize,
        fromStored,
        fromGeocoderResult,
        parseShareParams,
        parseModelSelection,
        describeSource,
        withSource,
        withName,
        toShareQuery
    };
})();
