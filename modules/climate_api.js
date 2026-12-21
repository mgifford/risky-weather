/**
 * Open-Meteo Climate API adapter for the optional Phase 4B time-period mode.
 *
 * One call fetches one bounded window. It is never imported or called by the
 * default weather load. Callers must show the provenance, coverage and model
 * count from ClimateProjections and must not imply warming-level support.
 */

const ClimateAPI = (() => {
    const ENDPOINT = 'https://climate-api.open-meteo.com/v1/climate';
    const MODEL_IDS = [
        'CMCC_CM2_VHR4', 'FGOALS_f3_H', 'HiRAM_SIT_HR', 'MRI_AGCM3_2_S',
        'EC_Earth3P_HR', 'MPI_ESM1_2_XR', 'NICAM16_8S'
    ];
    const FIELDS = ['temperature_2m_mean', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_sum'];
    const TIMEOUT_MS = 30000;
    const MAX_MODELS = 7;

    function validCoordinates(lat, lon) {
        return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
    }

    /**
     * Validate before building a URL, so unsupported modes never become a
     * silently different request.
     */
    function validateRequest(options = {}) {
        const errors = [];
        if (!options || typeof options !== 'object') return { ok: false, errors: ['Request options are missing.'] };
        if (!validCoordinates(Number(options.lat), Number(options.lon))) errors.push('Latitude or longitude is invalid.');
        if (!Number.isInteger(options.startYear) || !Number.isInteger(options.endYear)) errors.push('Start and end years must be integers.');
        if (Number.isInteger(options.startYear) && Number.isInteger(options.endYear)) {
            if (options.startYear > options.endYear) errors.push('Start year must not be after end year.');
            if (options.startYear < (options.includeSeasonBoundary === false ? 1950 : 1951)) errors.push('The start year is outside the available range for a complete period.');
            if (options.endYear > 2049) errors.push('Full calendar years are only available through 2049.');
        }
        if (!Array.isArray(options.modelIds) || options.modelIds.length === 0) errors.push('Choose at least one model.');
        if (Array.isArray(options.modelIds)) {
            const unique = new Set(options.modelIds);
            if (unique.size !== options.modelIds.length) errors.push('Model IDs must not be duplicated.');
            if (options.modelIds.length > MAX_MODELS) errors.push('Too many models were requested.');
            for (const id of options.modelIds) if (!MODEL_IDS.includes(id)) errors.push(`Unknown model: ${id}`);
        }
        const fields = options.fields === undefined ? FIELDS : options.fields;
        if (!Array.isArray(fields) || fields.length === 0) errors.push('Choose at least one daily field.');
        else {
            if (new Set(fields).size !== fields.length) errors.push('Daily fields must not be duplicated.');
            for (const field of fields) if (!FIELDS.includes(field)) errors.push(`Unsupported daily field: ${field}`);
        }
        if (options.warmingLevel !== undefined && options.warmingLevel !== null) errors.push('Global warming levels are not supported by this endpoint.');
        if (options.scenario !== undefined && options.scenario !== null) errors.push('Scenario selection is not supported by this endpoint.');
        return { ok: errors.length === 0, errors };
    }

    /**
     * Include the previous December so the first winter in a period is a
     * complete season. Annual summaries still filter to the requested years.
     */
    function buildRequest(options = {}) {
        const validation = validateRequest(options);
        if (!validation.ok) throw new Error(`Climate request is invalid: ${validation.errors.join(' ')}`);
        const fields = options.fields === undefined ? FIELDS : options.fields;
        const startYear = options.startYear - (options.includeSeasonBoundary === false ? 0 : 1);
        const startMonth = options.includeSeasonBoundary === false ? '01' : '12';
        const params = new URLSearchParams({
            latitude: String(options.lat),
            longitude: String(options.lon),
            start_date: `${startYear}-${startMonth}-01`,
            end_date: `${options.endYear}-12-31`,
            models: options.modelIds.join(','),
            daily: fields.join(','),
            timezone: 'auto',
            temperature_unit: 'celsius',
            precipitation_unit: 'mm'
        });
        return { url: `${ENDPOINT}?${params.toString()}`, fields: fields.slice(), startYear, endYear: options.endYear };
    }

    async function fetchWindow(options = {}, externalSignal = null) {
        const request = buildRequest(options);
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
        const detach = () => {
            clearTimeout(timeoutId);
            if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
        };
        const onAbort = () => controller.abort();
        if (externalSignal) {
            if (externalSignal.aborted) controller.abort();
            else externalSignal.addEventListener('abort', onAbort, { once: true });
        }
        try {
            const response = await fetch(request.url, { signal: controller.signal });
            if (!response.ok) throw new Error(`Climate API returned ${response.status}`);
            const data = await response.json();
            const costHeader = response.headers && response.headers.get ? response.headers.get('x-ratelimit-cost') : null;
            const cost = costHeader === null ? null : Number(costHeader);
            return {
                data,
                meta: {
                    source: 'open-meteo-climate',
                    url: request.url,
                    requestedModels: options.modelIds.slice(),
                    fields: request.fields,
                    startYear: request.startYear,
                    endYear: request.endYear,
                    retrievedAt: new Date().toISOString(),
                    rateLimitCost: Number.isFinite(cost) ? cost : null
                }
            };
        } catch (error) {
            if (error && error.name === 'AbortError') throw new Error('Climate API request was aborted or timed out.');
            throw error;
        } finally {
            detach();
        }
    }

    return { ENDPOINT, MODEL_IDS, FIELDS, MAX_MODELS, validateRequest, buildRequest, fetchWindow };
})();
