/**
 * Storage Module
 * Handles localStorage operations for location, forecast history, verification
 * results and sharing URLs.
 *
 * Schema note: v7 introduces normalized forecast records and a separate
 * verification store. v6 history is copied forward as *legacy, unverified*
 * records and the v6 scoreboard is never carried over. Old keys are left in
 * place so the original data remains inspectable.
 */

const Storage = (() => {
    const VERSION = 'v7';
    const KEYS = {
        // Location key is intentionally unchanged so saved places survive.
        LOCATION: 'user_loc_v6',
        HISTORY: `history_${VERSION}`,
        VERIFICATIONS: `verifications_${VERSION}`,
        MIGRATION: `migration_${VERSION}`,
        SCOREBOARD: `scoreboard_${VERSION}`,
        // Pre-v7 data (kept for inspection, never used for scoring).
        LEGACY_HISTORY: 'history_v6',
        LEGACY_SCOREBOARD: 'scoreboard_v6',
        LEGACY_LAST_SCORED: 'last_scored_date_v6'
    };
    const MAX_HISTORY_DAYS = 31; // per location

    function readJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback;
            const parsed = JSON.parse(raw);
            return parsed === null || parsed === undefined ? fallback : parsed;
        } catch (error) {
            console.warn(`Storage: could not parse ${key}; ignoring it.`, error.message);
            return fallback;
        }
    }

    function writeJSON(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (error) {
            console.warn(`Storage: could not save ${key}.`, error.message);
            return false;
        }
    }

    function markLegacy(record) {
        if (typeof Verification !== 'undefined' && Verification.markLegacyRecord) {
            return Verification.markLegacyRecord(record);
        }
        return { ...record, schemaVersion: 0, legacy: true, verificationEligible: false };
    }

    /**
     * Copy v6 history into v7 as legacy, unverified records. Runs at most
     * once per browser; original v6 data and scoreboard are not deleted.
     */
    function migrateLegacyHistory() {
        if (readJSON(KEYS.MIGRATION, null)) return;
        const legacy = readJSON(KEYS.LEGACY_HISTORY, []);
        const history = readJSON(KEYS.HISTORY, []);
        const existingIds = new Set(history.map(record => record && record.id).filter(Boolean));

        if (Array.isArray(legacy)) {
            legacy.forEach((raw, index) => {
                if (!raw || typeof raw !== 'object') return;
                const marked = markLegacy(raw);
                marked.id = `legacy:${raw.savedDate || 'unknown'}:${index}`;
                marked.legacy = true;
                if (!existingIds.has(marked.id)) history.push(marked);
            });
        }

        writeJSON(KEYS.HISTORY, history);
        writeJSON(KEYS.MIGRATION, {
            migratedAt: new Date().toISOString(),
            legacyRecords: Array.isArray(legacy) ? legacy.length : 0,
            legacyScoreboardRetained: localStorage.getItem(KEYS.LEGACY_SCOREBOARD) !== null,
            note: 'Legacy records are retained but flagged unverified. Legacy wins were not carried into v7.'
        });
    }

    return {
        KEYS,
        migrateLegacyHistory,

        // Location Storage
        saveLocation(lat, lon, city, country = null) {
            writeJSON(KEYS.LOCATION, { lat, lon, city, country });
        },

        getLocation() {
            return readJSON(KEYS.LOCATION, null);
        },

        clearLocation() {
            localStorage.removeItem(KEYS.LOCATION);
        },

        removeLocation() {
            this.clearLocation();
        },

        /**
         * Save a normalized v2 forecast record.
         * Same location + same collection date replaces that day's snapshot
         * (so reloads do not pile up duplicates). A record that already has
         * verification results is never overwritten.
         */
        saveForecastRecord(record) {
            if (!record || record.schemaVersion !== 2) {
                console.warn('Storage: refusing to save a non-v2 forecast record');
                return false;
            }
            if (record.simulation) return false; // synthetic data must never enter live state

            migrateLegacyHistory();
            const locationKey = record.location?.key;
            if (!locationKey) {
                console.warn('Storage: refusing to save a record without a location key');
                return false;
            }

            if (!record.id) record.id = `${locationKey}|${record.collectedAt}`;

            const history = readJSON(KEYS.HISTORY, []);
            const verifications = readJSON(KEYS.VERIFICATIONS, {});

            const existingIndex = history.findIndex(item =>
                item && !item.legacy && item.schemaVersion === 2 &&
                item.savedDate === record.savedDate &&
                item.location && item.location.key === locationKey
            );
            const existingRecord = existingIndex >= 0 ? history[existingIndex] : null;
            const existingHasVerification = !!existingRecord && !!existingRecord.id &&
                Object.keys(verifications).some(key => key.startsWith(existingRecord.id + '|'));

            if (existingIndex >= 0 && !existingHasVerification) {
                const oldId = history[existingIndex].id;
                if (oldId && oldId !== record.id) {
                    for (const key of Object.keys(verifications)) {
                        if (key.startsWith(oldId + '|')) delete verifications[key];
                    }
                    writeJSON(KEYS.VERIFICATIONS, verifications);
                }
                history[existingIndex] = record;
            } else {
                history.push(record);
            }

            // Retain the most recent 31 collection dates per location, plus
            // any legacy records (already marked unverified).
            const eligible = history.filter(item => item && !item.legacy);
            const byLocation = {};
            for (const item of eligible) {
                const key = item.location?.key || 'unknown';
                (byLocation[key] = byLocation[key] || []).push(item);
            }
            const keep = new Set();
            for (const items of Object.values(byLocation)) {
                const sorted = [...items].sort((a, b) =>
                    String(b.savedDate).localeCompare(String(a.savedDate)) ||
                    String(b.collectedAt || '').localeCompare(String(a.collectedAt || ''))
                );
                const dates = [];
                for (const item of sorted) {
                    if (!dates.includes(item.savedDate)) {
                        if (dates.length >= MAX_HISTORY_DAYS) continue;
                        dates.push(item.savedDate);
                    }
                    keep.add(item.id);
                }
            }
            const trimmed = history.filter(item => item.legacy || keep.has(item.id));
            trimmed.sort((a, b) =>
                String(b.savedDate || '').localeCompare(String(a.savedDate || '')) ||
                String(b.collectedAt || '').localeCompare(String(a.collectedAt || ''))
            );

            writeJSON(KEYS.HISTORY, trimmed);
            return true;
        },

        /** Most recent non-legacy record (kept for compatibility). */
        getPendingForecast() {
            const history = this.getHistoricalForecasts();
            return history.find(record => record && !record.legacy) || null;
        },

        // All historical forecast records (v2 plus marked legacy records).
        getHistoricalForecasts() {
            migrateLegacyHistory();
            const history = readJSON(KEYS.HISTORY, []);
            return Array.isArray(history) ? history : [];
        },

        getEligibleForecasts() {
            return this.getHistoricalForecasts().filter(record =>
                record && record.schemaVersion === 2 && !record.legacy &&
                !record.simulation && record.location && record.location.key
            );
        },

        getLegacyForecasts() {
            return this.getHistoricalForecasts().filter(record => record && record.legacy);
        },

        getForecastById(id) {
            return this.getHistoricalForecasts().find(record => record.id === id) || null;
        },

        getForecastByDate(date) {
            const history = this.getHistoricalForecasts();
            return history.find(r => !r.legacy && r.savedDate === date) || null;
        },

        // Number of stored, scored-eligible collection days (not legacy rows).
        getHistoryCount() {
            return this.getEligibleForecasts().length;
        },

        // Verification results: keyed by `${recordId}|${validDate}`.
        getVerifications() {
            const value = readJSON(KEYS.VERIFICATIONS, {});
            return value && typeof value === 'object' ? value : {};
        },

        getVerification(recordId, date) {
            return this.getVerifications()[`${recordId}|${date}`] || null;
        },

        saveVerification(recordId, date, result) {
            const key = `${recordId}|${date}`;
            const all = this.getVerifications();
            all[key] = result;
            writeJSON(KEYS.VERIFICATIONS, all);
            return true;
        },

        /** Older name kept for compatibility; now returns no win totals. */
        getScoreboard() {
            return { a: 0, b: 0, start: null, retired: true };
        },

        // URL Parameter Management
        getShareUrl(lat, lon, city, lang = null) {
            const currentLang = lang || I18n.getCurrentLanguage();
            const baseUrl = window.location.origin + window.location.pathname;
            const params = new URLSearchParams();

            if (lat && lon && city) {
                params.set('lat', lat.toFixed(2));
                params.set('lon', lon.toFixed(2));
                params.set('city', city);
            }

            if (currentLang) params.set('lang', currentLang);

            return `${baseUrl}?${params.toString()}`;
        },

        getUrlParams() {
            const params = new URLSearchParams(window.location.search);
            const result = {};

            const lat = params.get('lat');
            const lon = params.get('lon');
            const city = params.get('city');
            const lang = params.get('lang');

            if (city) {
                result.location = {
                    city: city,
                    lat: lat ? parseFloat(lat) : null,
                    lon: lon ? parseFloat(lon) : null
                };
            } else if (lat && lon) {
                result.location = {
                    lat: parseFloat(lat),
                    lon: parseFloat(lon),
                    city: 'Location'
                };
            }

            if (lang) result.language = lang;

            return result;
        },

        updateUrl(lat, lon, city, lang = null) {
            const currentLang = lang || I18n.getCurrentLanguage();
            const params = new URLSearchParams(window.location.search);

            if (city) {
                params.set('city', city);
                params.delete('lat');
                params.delete('lon');
            } else if (lat && lon) {
                params.set('lat', Number(lat).toFixed(2));
                params.set('lon', Number(lon).toFixed(2));
                params.delete('city');
            }

            if (currentLang) params.set('lang', currentLang);

            const query = params.toString();
            const newUrl = `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ''}`;
            window.history.replaceState({ lat, lon, city, lang: currentLang }, '', newUrl);
        },

        // Clear everything this app stores, including pre-v7 data.
        clearAll() {
            Object.values(KEYS).forEach(key => localStorage.removeItem(key));
        }
    };
})();
