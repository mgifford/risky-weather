/**
 * Units module
 * Converts canonical SI values for display only. Stored forecasts,
 * verification results, scientific thresholds and scoring stay in °C, km/h,
 * mm and cm.
 *
 * Preference: auto | metric | us
 * Auto uses the selected location's country code (US states and territories)
 * and defaults to metric when country metadata is missing or unknown.
 */

const Units = (() => {
    'use strict';

    const PREFERENCE_KEY = 'app_units';
    const MODES = ['auto', 'metric', 'us'];
    const US_REGION_CODES = new Set(['US', 'PR', 'GU', 'VI', 'AS', 'MP', 'UM']);
    let preference = null;
    let activeSystem = 'metric';

    function normalizePreference(value) {
        return MODES.includes(value) ? value : 'auto';
    }

    function loadPreference() {
        if (preference !== null) return preference;
        try {
            preference = normalizePreference(localStorage.getItem(PREFERENCE_KEY));
        } catch (error) {
            preference = 'auto';
        }
        return preference;
    }

    function getPreference() {
        return loadPreference();
    }

    function setPreference(value) {
        preference = normalizePreference(value);
        try { localStorage.setItem(PREFERENCE_KEY, preference); }
        catch (error) { /* session preference still works */ }
        return preference;
    }

    function isUSCountry(countryCode) {
        return US_REGION_CODES.has(String(countryCode || '').toUpperCase());
    }

    /** Auto defaults to metric when country metadata is absent. */
    function resolveSystem(pref, countryCode) {
        const mode = normalizePreference(pref);
        if (mode === 'us') return 'us';
        if (mode === 'metric') return 'metric';
        return isUSCountry(countryCode) ? 'us' : 'metric';
    }

    function setActiveSystem(pref, countryCode) {
        preference = normalizePreference(pref);
        activeSystem = resolveSystem(preference, countryCode);
        return activeSystem;
    }

    function getActiveSystem() {
        return activeSystem;
    }

    function isUS() {
        return activeSystem === 'us';
    }

    function finite(value) {
        return typeof value === 'number' && Number.isFinite(value);
    }

    // Conversions deliberately do all arithmetic before rounding for display.
    const celsiusToFahrenheit = c => c * 9 / 5 + 32;
    const fahrenheitToCelsius = f => (f - 32) * 5 / 9;
    const celsiusDeltaToFahrenheit = d => d * 9 / 5;
    const kmhToMph = kmh => kmh / 1.609344;
    const mmToInches = mm => mm / 25.4;
    const cmToInches = cm => cm / 2.54;

    /** Absolute temperature, e.g. 0 -> "32°F", null -> "--". */
    function formatTemp(celsius) {
        if (!finite(celsius)) return '--';
        const value = isUS() ? celsiusToFahrenheit(celsius) : celsius;
        return Math.round(value) + (isUS() ? '°F' : '°C');
    }

    /** Temperature difference. Never adds the 32°F offset. */
    function formatTempDelta(deltaCelsius, digits = 1) {
        if (!finite(deltaCelsius)) return '--';
        const value = isUS() ? celsiusDeltaToFahrenheit(deltaCelsius) : deltaCelsius;
        return value.toFixed(digits) + (isUS() ? '°F' : '°C');
    }

    /** Temperature difference with an explicit sign, for anomaly text. */
    function formatSignedTempDelta(deltaCelsius, digits = 1) {
        if (!finite(deltaCelsius)) return '--';
        const value = isUS() ? celsiusDeltaToFahrenheit(deltaCelsius) : deltaCelsius;
        return (value > 0 ? '+' : '') + value.toFixed(digits) + (isUS() ? '°F' : '°C');
    }

    function formatTempNumber(celsius) {
        if (!finite(celsius)) return '--';
        return String(Math.round(isUS() ? celsiusToFahrenheit(celsius) : celsius));
    }

    function formatSpeed(kmh, digits = 0) {
        if (!finite(kmh)) return '--';
        const value = isUS() ? kmhToMph(kmh) : kmh;
        return value.toFixed(digits) + (isUS() ? ' mph' : ' km/h');
    }

    function formatPrecip(mm, digits = 1) {
        if (!finite(mm)) return '--';
        const value = isUS() ? mmToInches(mm) : mm;
        return value.toFixed(digits) + (isUS() ? ' in' : ' mm');
    }

    function formatSnow(cm, digits = 1) {
        if (!finite(cm)) return '--';
        const value = isUS() ? cmToInches(cm) : cm;
        return value.toFixed(digits) + (isUS() ? ' in' : ' cm');
    }

    function formatDistanceKm(km, digits = 0) {
        if (!finite(km)) return '--';
        return isUS() ? (km / 1.609344).toFixed(digits) + ' mi' : km.toFixed(digits) + ' km';
    }

    /**
     * Format a verification metric value in its stored canonical unit.
     * Unknown metric units are returned unchanged with their unit label.
     */
    function formatMetricValue(value, metricUnit, digits = 1) {
        if (!finite(value)) return 'Not scored';
        if (metricUnit === '°C') {
            const converted = isUS() ? celsiusToFahrenheit(value) : value;
            return converted.toFixed(digits) + (isUS() ? ' °F' : ' °C');
        }
        if (metricUnit === 'mm') {
            const converted = isUS() ? mmToInches(value) : value;
            return converted.toFixed(digits) + (isUS() ? ' in' : ' mm');
        }
        return value.toFixed(digits) + (metricUnit ? ' ' + metricUnit : '');
    }

    /**
     * Format an error or anomaly in its canonical metric unit.
     * Temperature differences use the scale factor only, never +32.
     */
    function formatMetricDifference(value, metricUnit, digits = 1) {
        if (!finite(value)) return 'Not scored';
        if (metricUnit === '°C') {
            const converted = isUS() ? celsiusDeltaToFahrenheit(value) : value;
            return converted.toFixed(digits) + (isUS() ? ' °F' : ' °C');
        }
        if (metricUnit === 'mm') {
            const converted = isUS() ? mmToInches(value) : value;
            return converted.toFixed(digits) + (isUS() ? ' in' : ' mm');
        }
        return value.toFixed(digits) + (metricUnit ? ' ' + metricUnit : '');
    }

    function label(kind) {
        if (kind === 'temperature') return isUS() ? '°F' : '°C';
        if (kind === 'temperatureDelta') return isUS() ? '°F' : '°C';
        if (kind === 'speed') return isUS() ? 'mph' : 'km/h';
        if (kind === 'precip') return isUS() ? 'in' : 'mm';
        if (kind === 'snow') return isUS() ? 'in' : 'cm';
        return '';
    }

    return {
        PREFERENCE_KEY,
        MODES,
        US_REGION_CODES,
        normalizePreference,
        getPreference,
        setPreference,
        isUSCountry,
        resolveSystem,
        setActiveSystem,
        getActiveSystem,
        isUS,
        celsiusToFahrenheit,
        fahrenheitToCelsius,
        celsiusDeltaToFahrenheit,
        kmhToMph,
        mmToInches,
        cmToInches,
        formatTemp,
        formatTempDelta,
        formatSignedTempDelta,
        formatTempNumber,
        formatSpeed,
        formatPrecip,
        formatSnow,
        formatDistanceKm,
        formatMetricValue,
        formatMetricDifference,
        label
    };
})();
