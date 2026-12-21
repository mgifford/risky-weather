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
        FORECAST_CACHE: 'forecast_cache_v1',
        PROVENANCE_MIGRATION: 'provenance_migration_v1',
        PROVENANCE_QUARANTINE_HISTORY: 'history_provenance_quarantine_v1',
        PROVENANCE_QUARANTINE_VERIFICATIONS: 'verifications_provenance_quarantine_v1',
        PROVENANCE_QUARANTINE_CACHE: 'forecast_cache_provenance_quarantine_v1',
        // Pre-v7 data (kept for inspection, never used for scoring).
        LEGACY_HISTORY: 'history_v6',
        LEGACY_SCOREBOARD: 'scoreboard_v6',
        LEGACY_LAST_SCORED: 'last_scored_date_v6'
    };
    const MAX_HISTORY_DAYS = 31; // per location
    const MAX_HISTORY_AGE_DAYS = 180; // relative to the newest saved date for that location
    const memoryStore = new Map();
    let memoryOnly = false;
    let storageIssue = null;

    function backingStore() {
        try {
            return (typeof localStorage !== 'undefined') ? localStorage : null;
        } catch (error) {
            memoryOnly = true;
            storageIssue = error.message || 'localStorage is unavailable';
            return null;
        }
    }

    function readRaw(key) {
        if (memoryStore.has(key)) return memoryStore.get(key);
        const store = backingStore();
        if (!store) return null;
        try {
            return store.getItem(key);
        } catch (error) {
            memoryOnly = true;
            storageIssue = error.message || 'localStorage could not be read';
            return null;
        }
    }

    function writeRaw(key, value) {
        memoryStore.set(key, value);
        const store = backingStore();
        if (!store) return false;
        try {
            store.setItem(key, value);
            return true;
        } catch (error) {
            memoryOnly = true;
            storageIssue = error.message || 'localStorage could not be written';
            return false;
        }
    }

    function removeRaw(key) {
        memoryStore.delete(key);
        const store = backingStore();
        if (!store) return;
        try {
            store.removeItem(key);
        } catch (error) {
            memoryOnly = true;
            storageIssue = error.message || 'localStorage could not be updated';
        }
    }

    function readJSON(key, fallback) {
        try {
            const raw = readRaw(key);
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
            return writeRaw(key, JSON.stringify(value));
        } catch (error) {
            console.warn(`Storage: could not save ${key}.`, error.message);
            storageIssue = error.message || 'Storage write failed';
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
            legacyScoreboardRetained: readRaw(KEYS.LEGACY_SCOREBOARD) !== null,
            note: 'Legacy records are retained but flagged unverified. Legacy wins were not carried into v7.'
        });
    }

    function hasLegacyStringProvenance(record) {
        if (!record || record.provenanceSchemaVersion === 1) return false;
        for (const slot of ['modelA', 'modelB']) {
            const days = record.forecasts && record.forecasts[slot] && record.forecasts[slot].days;
            if (!Array.isArray(days)) continue;
            for (const day of days) {
                if (!day || !day.provenance || typeof day.provenance !== 'object') continue;
                for (const value of Object.values(day.provenance)) {
                    if (typeof value === 'string') return true;
                }
            }
        }
        return false;
    }

    function cacheHasCurrentProvenance(entry) {
        const provenance = entry && entry.forecast && entry.forecast.provenance;
        return Boolean(provenance && provenance.schemaVersion === 1 && provenance.byModel);
    }

    /**
     * Old v2 records could copy a single date-only GEM provenance map onto both
     * model columns. Archive the raw affected records, quarantine them from
     * scoring and remove only their derived verification results. Old caches
     * without by-model provenance are moved to quarantine so a fresh fetch is
     * required. Idempotent through provenance_migration_v1.
     */
    function migrateProvenanceHistory() {
        if (readJSON(KEYS.PROVENANCE_MIGRATION, null)) return;
        const history = readJSON(KEYS.HISTORY, []);
        const verifications = readJSON(KEYS.VERIFICATIONS, {});
        const cache = readJSON(KEYS.FORECAST_CACHE, {});
        const quarantinedRecords = readJSON(KEYS.PROVENANCE_QUARANTINE_HISTORY, []);
        const quarantinedVerifications = readJSON(KEYS.PROVENANCE_QUARANTINE_VERIFICATIONS, []);
        const quarantinedCache = readJSON(KEYS.PROVENANCE_QUARANTINE_CACHE, []);

        const affectedIds = new Set();
        let recordCount = 0;
        let verificationCount = 0;
        let cacheCount = 0;
        const nextHistory = (Array.isArray(history) ? history : []).map(record => {
            if (!hasLegacyStringProvenance(record)) return record;
            recordCount++;
            if (record.id) affectedIds.add(record.id);
            quarantinedRecords.push(record);
            return {
                ...record,
                schemaVersion: 0,
                legacy: true,
                verificationEligible: false,
                provenanceQuarantined: true,
                legacyNote: 'Retained for inspection only. This pre-provenance snapshot used a date-only source map that could be copied to the wrong model, so it is excluded from scientific scoring.'
            };
        });

        const nextVerifications = {};
        if (verifications && typeof verifications === 'object' && !Array.isArray(verifications)) {
            for (const [key, result] of Object.entries(verifications)) {
                const recordId = key.split('|')[0];
                if (affectedIds.has(recordId)) {
                    quarantinedVerifications.push({ key, result });
                    verificationCount++;
                } else {
                    nextVerifications[key] = result;
                }
            }
        }

        const nextCache = {};
        if (cache && typeof cache === 'object' && !Array.isArray(cache)) {
            for (const [key, entry] of Object.entries(cache)) {
                if (cacheHasCurrentProvenance(entry)) nextCache[key] = entry;
                else { quarantinedCache.push({ key, entry }); cacheCount++; }
            }
        }

        if (recordCount) writeJSON(KEYS.HISTORY, nextHistory);
        if (verificationCount) writeJSON(KEYS.VERIFICATIONS, nextVerifications);
        if (cacheCount) writeJSON(KEYS.FORECAST_CACHE, nextCache);
        if (recordCount) writeJSON(KEYS.PROVENANCE_QUARANTINE_HISTORY, quarantinedRecords);
        if (verificationCount) writeJSON(KEYS.PROVENANCE_QUARANTINE_VERIFICATIONS, quarantinedVerifications);
        if (cacheCount) writeJSON(KEYS.PROVENANCE_QUARANTINE_CACHE, quarantinedCache);
        writeJSON(KEYS.PROVENANCE_MIGRATION, {
            migratedAt: new Date().toISOString(), quarantinedRecords: recordCount,
            quarantinedVerifications: verificationCount, quarantinedCaches: cacheCount,
            note: 'Old date-only provenance records and derived results are retained in quarantine but never scored.'
        });
    }

    return {
        KEYS,
        migrateLegacyHistory,
        migrateProvenanceHistory,

        // Location Storage. Accepts either an already-normalised selection
        // object or the older (lat, lon, city, country) signature.
        saveLocation(latOrSelection, lon, city, country = null) {
            let value = (latOrSelection && typeof latOrSelection === 'object')
                ? latOrSelection
                : { lat: latOrSelection, lon, city, country };
            if (typeof Location !== 'undefined' && Location.normalize) {
                const normalized = Location.normalize({
                    ...value,
                    source: value.source || 'manual'
                });
                if (normalized) value = normalized;
            }
            writeJSON(KEYS.LOCATION, value);
        },

        getLocation() {
            return readJSON(KEYS.LOCATION, null);
        },

        clearLocation() {
            removeRaw(KEYS.LOCATION);
        },

        removeLocation() {
            this.clearLocation();
        },

        /** True when localStorage is usable; false means a session-only memory fallback. */
        isPersistent() {
            return !memoryOnly && !!backingStore();
        },

        getStorageStatus() {
            return {
                persistent: this.isPersistent(),
                issue: storageIssue,
                fallbackKeys: memoryOnly ? memoryStore.size : 0
            };
        },

        /** Remove forecast history and verification data only. Preferences and location survive. */
        clearHistoryData() {
            [KEYS.HISTORY, KEYS.VERIFICATIONS, KEYS.MIGRATION, KEYS.FORECAST_CACHE,
                KEYS.PROVENANCE_MIGRATION, KEYS.PROVENANCE_QUARANTINE_HISTORY,
                KEYS.PROVENANCE_QUARANTINE_VERIFICATIONS, KEYS.PROVENANCE_QUARANTINE_CACHE,
                KEYS.LEGACY_HISTORY, KEYS.LEGACY_SCOREBOARD, KEYS.LEGACY_LAST_SCORED]
                .forEach(removeRaw);
        },

        /** Last successful live response for a normalized location key. */
        getCachedForecast(locationKey) {
            if (!locationKey) return null;
            migrateProvenanceHistory();
            const cache = readJSON(KEYS.FORECAST_CACHE, {});
            const entry = cache && typeof cache === 'object' ? cache[locationKey] : null;
            if (!entry || !entry.forecast || !entry.forecast.daily || !entry.savedAt) return null;
            return entry;
        },

        saveCachedForecast(locationKey, entry) {
            migrateProvenanceHistory();
            if (!locationKey || !entry || !entry.forecast || !entry.forecast.daily) return false;
            const cache = readJSON(KEYS.FORECAST_CACHE, {});
            const next = (cache && typeof cache === 'object' && !Array.isArray(cache)) ? cache : {};
            next[locationKey] = { ...entry, savedAt: entry.savedAt || new Date().toISOString() };
            const keys = Object.keys(next).sort((a, b) =>
                String(next[b].savedAt || '').localeCompare(String(next[a].savedAt || ''))
            );
            keys.slice(5).forEach(key => delete next[key]);
            return writeJSON(KEYS.FORECAST_CACHE, next);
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
            migrateProvenanceHistory();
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
                const newestMs = Date.parse(String(sorted[0]?.savedDate || '') + 'T00:00:00Z');
                const dates = [];
                for (const item of sorted) {
                    const itemMs = Date.parse(String(item.savedDate || '') + 'T00:00:00Z');
                    const tooOld = Number.isFinite(newestMs) && Number.isFinite(itemMs) &&
                        (newestMs - itemMs) > MAX_HISTORY_AGE_DAYS * 86400000;
                    if (tooOld) continue;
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
            migrateProvenanceHistory();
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
            migrateProvenanceHistory();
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
        getShareUrl(latOrSelection, lon, city, lang = null) {
            const currentLang = lang || I18n.getCurrentLanguage();
            const selection = (latOrSelection && typeof latOrSelection === 'object')
                ? latOrSelection
                : { lat: latOrSelection, lon, city };
            const params = (typeof Location !== 'undefined' && Location.toShareQuery)
                ? Location.toShareQuery(selection, currentLang)
                : new URLSearchParams();
            const liveSearch = new URLSearchParams(window.location.search);
            for (const name of ['models', 'models_v']) {
                if (liveSearch.has(name)) params.set(name, liveSearch.get(name));
            }
            const query = params.toString();
            return `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ''}`;
        },

        /** Parsed using the validated Location contract; old fields kept for callers. */
        getUrlParams() {
            if (typeof Location === 'undefined') return {};
            const parsed = Location.parseShareParams(window.location.search);
            const result = { notices: parsed.notices };
            if (parsed.selection) result.location = parsed.selection;
            else if (parsed.cityOnly) result.location = { city: parsed.cityOnly, lat: null, lon: null };
            if (parsed.language) result.language = parsed.language;
            return result;
        },

        /**
         * Write the selected location to the URL. Accepts either an object
         * selection (new) or the old positional form. When no selection is
         * supplied only the language is updated, leaving location params alone.
         */
        updateUrl(selectionOrLat, lonOrLang, cityArg, langArg) {
            let selection;
            let lang;
            if (selectionOrLat && typeof selectionOrLat === 'object') {
                selection = selectionOrLat;
                lang = lonOrLang || null;
            } else if (selectionOrLat !== null && selectionOrLat !== undefined && lonOrLang !== undefined) {
                selection = { lat: selectionOrLat, lon: lonOrLang, city: cityArg };
                lang = langArg || null;
            } else {
                lang = langArg || null;
            }
            const currentLang = lang || I18n.getCurrentLanguage();
            const params = new URLSearchParams(window.location.search);

            if (selection) {
                ['lat', 'lon', 'city', 'place', 'region', 'country', 'cc', 'tz']
                    .forEach(name => params.delete(name));
                if (typeof Location !== 'undefined' && Location.toShareQuery) {
                    for (const [name, value] of Location.toShareQuery(selection, null)) params.set(name, value);
                }
            }
            if (currentLang) params.set('lang', currentLang);

            const query = params.toString();
            const newUrl = `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ''}`;
            window.history.replaceState({ lang: currentLang }, '', newUrl);
        },

        /** Write the validated model-pair choice to the current URL, or remove it for defaults. */
        setModelSelectionInUrl(modelPair) {
            const params = new URLSearchParams(window.location.search);
            const pair = typeof ModelRegistry !== 'undefined' ? ModelRegistry.validatePair(modelPair) : null;
            if (pair) {
                params.set('models_v', '1');
                params.set('models', pair.join(','));
            } else {
                params.delete('models_v');
                params.delete('models');
            }
            const query = params.toString();
            const newUrl = `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ''}`;
            window.history.replaceState({ lang: I18n.getCurrentLanguage(), modelPair: pair || null }, '', newUrl);
            return pair;
        },

        clearLocationParamsFromUrl() {
            const params = new URLSearchParams(window.location.search);
            ['lat', 'lon', 'city', 'place', 'region', 'country', 'cc', 'tz']
                .forEach(name => params.delete(name));
            const query = params.toString();
            window.history.replaceState({}, '', `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ''}`);
        },

        // Clear everything this app stores, including pre-v7 data.
        clearAll() {
            const keys = new Set(Object.values(KEYS));
            keys.add('climate_projection_cache_v1');
            try {
                for (let index = 0; index < localStorage.length; index++) {
                    const key = localStorage.key(index);
                    if (key && key.startsWith('riskyWeather:')) keys.add(key);
                }
            } catch (error) { /* storage access already guarded elsewhere */ }
            keys.forEach(key => removeRaw(key));
        }
    };
})();
