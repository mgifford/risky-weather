/**
 * Local climate projections page controller.
 *
 * Loads only after the user selects a location and presses "Show climate
 * projection". The default weather page does not load or call this script.
 */
const ClimatePage = (() => {
    let selection = null;
    let lastResult = null;
    let activeController = null;
    let requestToken = 0;

    const $ = id => document.getElementById(id);
    const t = (key, ...args) => I18n.t(key, ...args);
    const CACHE_KEY = 'climate_projection_cache_v1';
    const CACHE_SCHEMA = 2;
    const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
    const CACHE_LIMIT = 4;
    const MODEL_LIMIT = 3;

    function cacheKey(selection, metricKey, modelIds) {
        return ['open-meteo-climate-highresmip', ClimateProjections.VERSION,
            modelIds.slice().sort().join(','), selection.lat.toFixed(2), selection.lon.toFixed(2),
            ClimateProjections.BASELINE.startYear, ClimateProjections.BASELINE.endYear,
            ClimateProjections.FUTURE.startYear, ClimateProjections.FUTURE.endYear, metricKey].join('|');
    }

    function readCache(selection, metricKey, modelIds) {
        try {
            const all = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
            const record = all[cacheKey(selection, metricKey, modelIds)];
            if (!record || record.schemaVersion !== CACHE_SCHEMA || !record.savedAt || !record.result) return null;
            if (record.result.metricKey !== metricKey) return null;
            if (Date.now() - Date.parse(record.savedAt) > CACHE_TTL_MS) return null;
            return record;
        } catch (error) {
            return null;
        }
    }

    function writeCache(selection, metricKey, modelIds, result) {
        try {
            const all = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
            if (!all || typeof all !== 'object' || Array.isArray(all)) throw new Error('Invalid cache');
            for (const [key, record] of Object.entries(all)) {
                if (!record || record.schemaVersion !== CACHE_SCHEMA) delete all[key];
            }
            all[cacheKey(selection, metricKey, modelIds)] = {
                schemaVersion: CACHE_SCHEMA, dataset: 'open-meteo-climate-highresmip',
                savedAt: new Date().toISOString(), result
            };
            const entries = Object.entries(all).sort((a, b) => String(b[1].savedAt).localeCompare(String(a[1].savedAt)));
            entries.slice(CACHE_LIMIT).forEach(([key]) => delete all[key]);
            localStorage.setItem(CACHE_KEY, JSON.stringify(all));
        } catch (error) {
            // Storage is an optimisation only. The live summary still renders.
        }
    }

    function setStatus(message, isError = false) {
        const status = $('projection-status');
        status.textContent = message || '';
        status.style.color = isError ? 'var(--accent)' : 'var(--subtext)';
    }

    function invalidateActiveRequest() {
        requestToken++;
        if (activeController) {
            activeController.abort();
            activeController = null;
        }
        $('projection-load-button').disabled = false;
        $('projection-main').removeAttribute('aria-busy');
    }

    function applyTranslations() {
        document.documentElement.lang = I18n.getCurrentLanguage();
        document.title = t('projection.pageTitle');
        document.querySelectorAll('[data-i18n]').forEach(element => {
            element.textContent = t(element.dataset.i18n);
        });
        document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
            element.placeholder = t(element.dataset.i18nPlaceholder);
        });
        document.querySelectorAll('[data-i18n-aria-label]').forEach(element => {
            element.setAttribute('aria-label', t(element.dataset.i18nAriaLabel));
        });
        $('projection-language').textContent = t('projection.language');
    }

    function renderLocation() {
        const element = $('projection-current-location');
        if (!selection) element.textContent = t('projection.noLocation');
        else if (selection.source === 'example') element.textContent = t('projection.example');
        else element.textContent = t('projection.selectedLocation', selection.displayName || selection.name);
    }

    function shareUrlForSelection() {
        if (!selection) return `${location.pathname}${location.search}`;
        const query = Location.toShareQuery(selection, I18n.getCurrentLanguage()).toString();
        return `${location.pathname}${query ? `?${query}` : ''}`;
    }

    function readStoredLocation() {
        try {
            const raw = localStorage.getItem('user_loc_v6');
            return raw ? Location.fromStored(JSON.parse(raw)) : null;
        } catch (error) {
            return null;
        }
    }

    function selectLocation(next, options = {}) {
        selection = next;
        invalidateActiveRequest();
        lastResult = null;
        $('projection-results').hidden = true;
        $('projection-table-body').textContent = '';
        $('projection-city-input').value = selection.name || '';
        $('location-results').hidden = true;
        $('location-results').textContent = '';
        Units.setActiveSystem(Units.getPreference(), selection.countryCode || null);
        renderLocation();
        if (options.updateUrl !== false) {
            history.replaceState(null, '', shareUrlForSelection());
        }
        setStatus('');
    }

    function renderSearchResults(items) {
        const list = $('location-results');
        list.textContent = '';
        for (const item of items) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = item.displayName || item.name;
            button.addEventListener('click', () => selectLocation(item));
            const row = document.createElement('li');
            row.appendChild(button);
            list.appendChild(row);
        }
        list.hidden = items.length === 0;
    }

    async function searchCities(event) {
        event.preventDefault();
        const query = $('projection-city-input').value.trim();
        if (query.length < 2) {
            setStatus(t('projection.searchError'));
            return;
        }
        setStatus(t('projection.searching'));
        renderSearchResults([]);
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        try {
            const params = new URLSearchParams({
                name: query, count: '6', language: I18n.getCurrentLanguage(), format: 'json'
            });
            const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`, { signal: controller.signal });
            if (!response.ok) throw new Error(`Geocoding returned ${response.status}`);
            const data = await response.json();
            const items = (Array.isArray(data.results) ? data.results : [])
                .map(Location.fromGeocoderResult).filter(Boolean).slice(0, 6);
            if (!items.length) {
                setStatus(t('projection.noResults'));
                return;
            }
            renderSearchResults(items);
            setStatus(t('projection.resultsCount', items.length));
        } catch (error) {
            setStatus(t('projection.searchError'), true);
        } finally {
            clearTimeout(timeoutId);
        }
    }

    function formatValue(metricKey, value) {
        if (!Number.isFinite(value)) return t('projection.notAvailable');
        if (metricKey === 'meanTemperature') return Units.formatMetricValue(value, '°C', 1);
        if (metricKey === 'precipitationTotal') return Units.formatMetricValue(value, 'mm', 1);
        return `${Math.round(value)} ${t('projection.days')}`;
    }

    function formatChange(metricKey, value) {
        if (!Number.isFinite(value)) return t('projection.notAvailable');
        if (metricKey === 'meanTemperature') {
            return `${value > 0 ? '+' : ''}${Units.formatMetricDifference(value, '°C', 1)}`;
        }
        if (metricKey === 'precipitationTotal') {
            return `${value > 0 ? '+' : ''}${Units.formatMetricDifference(value, 'mm', 1)}`;
        }
        return `${value > 0 ? '+' : ''}${Math.round(value)} ${t('projection.days')}`;
    }

    function renderResult(result) {
        const metricKey = result.metricKey;
        const spec = ClimateProjections.METRICS[metricKey];
        const metricLabel = t(`projection.metric.${metricKey}`);
        const summary = result.summary.metrics[metricKey];
        const headline = $('projection-headline');
        if (summary && summary.modelCount > 0 && Number.isFinite(summary.medianChange)) {
            headline.textContent = t('projection.headline', metricLabel,
                formatChange(metricKey, summary.medianChange),
                formatChange(metricKey, summary.minChange),
                formatChange(metricKey, summary.maxChange), summary.modelCount);
        } else {
            headline.textContent = t('projection.headlineUnavailable');
        }

        const chart = $('projection-chart');
        chart.textContent = '';
        const rows = result.comparisons.map(comparison => {
            const metric = comparison.metrics[metricKey];
            return { id: comparison.modelId, metric, change: metric && metric.status === 'ok' ? metric.change : null };
        });
        const finiteChanges = rows.map(row => row.change).filter(Number.isFinite);
        const maxAbs = finiteChanges.length ? Math.max(...finiteChanges.map(Math.abs)) : 0;
        for (const row of rows) {
            if (!Number.isFinite(row.change)) continue;
            const line = document.createElement('div');
            line.className = 'projection-bar-row';
            const label = document.createElement('span');
            label.textContent = row.id;
            const track = document.createElement('div');
            track.className = 'projection-bar-track';
            const bar = document.createElement('div');
            bar.className = 'projection-bar' + (row.change < 0 ? ' negative' : '');
            const width = maxAbs > 0 ? Math.max(2, Math.abs(row.change) / maxAbs * 50) : 0;
            bar.style.width = `${width}%`;
            if (row.change < 0) bar.style.right = '50%'; else bar.style.left = '50%';
            track.appendChild(bar);
            const value = document.createElement('span');
            value.textContent = formatChange(metricKey, row.change);
            line.append(label, track, value);
            chart.appendChild(line);
        }

        const body = $('projection-table-body');
        body.textContent = '';
        for (const comparison of result.comparisons) {
            const metric = comparison.metrics[metricKey];
            const row = document.createElement('tr');
            const model = document.createElement('th');
            model.scope = 'row';
            model.textContent = comparison.modelId;
            row.appendChild(model);
            const baseline = metric.baseline || {};
            const future = metric.future || {};
            const cells = [
                metric.baseline && baseline.status === 'ok' ? formatValue(metricKey, baseline.value) : t('projection.notAvailable'),
                metric.future && future.status === 'ok' ? formatValue(metricKey, future.value) : t('projection.notAvailable'),
                metric.status === 'ok' ? formatChange(metricKey, metric.change)
                    : metric.status === 'incomparable-coverage' ? t('projection.incomparableCoverage')
                        : metric.status === 'invalid-dates' ? t('projection.invalidDates') : t('projection.notAvailable'),
                Number.isFinite(baseline.coverage) && Number.isFinite(future.coverage)
                    ? `${Math.round(baseline.coverage * 100)}% / ${Math.round(future.coverage * 100)}%`
                    : t('projection.notAvailable')
            ];
            for (const text of cells) {
                const cell = document.createElement('td');
                cell.textContent = text;
                row.appendChild(cell);
            }
            body.appendChild(row);
        }
        $('projection-table-caption').textContent = t('projection.tableCaption', metricLabel, result.locationName);
        $('projection-results').hidden = false;
        $('projection-results-heading').focus();
    }

    function modelInputs() {
        return Array.from(document.querySelectorAll('input[name="projection-model"]'));
    }

    function selectedModelIds() {
        return modelInputs().filter(input => input.checked).map(input => input.value);
    }

    function buildModelChoices() {
        const container = $('projection-models');
        container.textContent = '';
        ClimateAPI.MODEL_IDS.forEach((id, index) => {
            const label = document.createElement('label');
            label.style.display = 'inline-flex';
            label.style.alignItems = 'center';
            label.style.gap = '4px';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.name = 'projection-model';
            input.value = id;
            input.id = `projection-model-${index}`;
            input.checked = index < MODEL_LIMIT;
            input.addEventListener('change', () => {
                if (selectedModelIds().length > MODEL_LIMIT) {
                    input.checked = false;
                    setStatus(t('projection.modelsMax'), true);
                    return;
                }
                invalidateActiveRequest();
                lastResult = null;
                $('projection-results').hidden = true;
                $('projection-table-body').textContent = '';
                setStatus('');
            });
            label.htmlFor = input.id;
            label.appendChild(input);
            label.appendChild(document.createTextNode(id));
            container.appendChild(label);
        });
    }

    async function loadProjection() {
        if (!selection) {
            setStatus(t('projection.needLocation'), true);
            return;
        }
        const metricKey = $('projection-metric').value;
        const spec = ClimateProjections.METRICS[metricKey];
        if (!spec) return;
        const modelIds = selectedModelIds();
        if (modelIds.length === 0) {
            setStatus(t('projection.modelsMin'), true);
            return;
        }
        if (modelIds.length > MODEL_LIMIT) {
            setStatus(t('projection.modelsMax'), true);
            return;
        }
        const requestSelection = { ...selection };
        const requestModelIds = modelIds.slice();
        invalidateActiveRequest();
        const cached = readCache(requestSelection, metricKey, requestModelIds);
        if (cached) {
            lastResult = cached.result;
            renderResult(lastResult);
            setStatus(t('projection.cached', new Date(cached.savedAt).toLocaleString()));
            return;
        }
        const controller = new AbortController();
        activeController = controller;
        const token = ++requestToken;
        lastResult = null;
        $('projection-results').hidden = true;
        $('projection-table-body').textContent = '';
        $('projection-load-button').disabled = true;
        $('projection-main').setAttribute('aria-busy', 'true');
        setStatus(t('projection.loading'));
        try {
            const baseRequest = {
                lat: requestSelection.lat, lon: requestSelection.lon, modelIds: requestModelIds,
                fields: [spec.field]
            };
            const baseline = await ClimateAPI.fetchWindow({
                ...baseRequest, startYear: ClimateProjections.BASELINE.startYear, endYear: ClimateProjections.BASELINE.endYear
            }, controller.signal);
            if (token !== requestToken) return;
            const future = await ClimateAPI.fetchWindow({
                ...baseRequest, startYear: ClimateProjections.FUTURE.startYear, endYear: ClimateProjections.FUTURE.endYear
            }, controller.signal);
            if (token !== requestToken) return;
            const comparisons = requestModelIds.map(modelId => ClimateProjections.comparePeriods(
                baseline.data, future.data,
                { modelId, latitude: requestSelection.lat, baselineWindow: ClimateProjections.BASELINE, futureWindow: ClimateProjections.FUTURE }
            ));
            const summary = ClimateProjections.summarizeChanges(comparisons);
            lastResult = {
                metricKey, comparisons, summary, locationName: requestSelection.displayName || requestSelection.name,
                source: {
                    dataset: 'open-meteo-climate-highresmip', models: requestModelIds.slice(),
                    retrievedAt: baseline.meta.retrievedAt || null,
                    providerCost: ((Number.isFinite(baseline.meta.rateLimitCost) ? baseline.meta.rateLimitCost : 0)
                        + (Number.isFinite(future.meta.rateLimitCost) ? future.meta.rateLimitCost : 0)) || null
                }
            };
            renderResult(lastResult);
            writeCache(requestSelection, metricKey, requestModelIds, lastResult);
            setStatus(t('projection.ready', summary.metrics[metricKey].modelCount));
        } catch (error) {
            if (token !== requestToken) return;
            setStatus(t('projection.error', error.message || 'unknown error'), true);
        } finally {
            if (token === requestToken) {
                $('projection-load-button').disabled = false;
                $('projection-main').removeAttribute('aria-busy');
                if (activeController === controller) activeController = null;
            }
        }
    }

    function changeLanguage() {
        const next = I18n.getCurrentLanguage() === 'en' ? 'fr' : 'en';
        I18n.setLanguage(next);
        const params = new URLSearchParams(location.search);
        params.set('lang', next);
        history.replaceState(null, '', `${location.pathname}?${params.toString()}`);
        applyTranslations();
        renderLocation();
        $('location-results').hidden = true;
        $('location-results').textContent = '';
        if (lastResult) renderResult(lastResult);
    }

    function wire() {
        $('projection-location-form').addEventListener('submit', searchCities);
        $('projection-example-button').addEventListener('click', () => {
            const example = Location.normalize({
                lat: 45.42, lon: -75.69, name: 'Ottawa', region: 'Ontario', country: 'Canada',
                countryCode: 'CA', timezone: 'America/Toronto', source: 'example'
            });
            selectLocation(example);
            setStatus(t('projection.example'));
        });
        $('projection-load-button').addEventListener('click', loadProjection);
        $('projection-metric').addEventListener('change', () => {
            invalidateActiveRequest();
            lastResult = null;
            $('projection-results').hidden = true;
            $('projection-table-body').textContent = '';
            setStatus('');
        });
        $('projection-language').addEventListener('click', changeLanguage);
        $('projection-units').addEventListener('change', event => {
            Units.setPreference(event.target.value);
            Units.setActiveSystem(Units.getPreference(), selection ? selection.countryCode : null);
            if (lastResult) renderResult(lastResult);
        });
    }

    function init() {
        I18n.init();
        const requestedLanguage = new URLSearchParams(location.search).get('lang');
        if (requestedLanguage && I18n.getSupportedLanguages().includes(requestedLanguage)) I18n.setLanguage(requestedLanguage);
        buildModelChoices();
        applyTranslations();
        $('projection-units').value = Units.getPreference();
        const parsed = Location.parseShareParams(location.search);
        selection = parsed.selection || readStoredLocation();
        if (!selection && parsed.cityOnly) $('projection-city-input').value = parsed.cityOnly;
        Units.setActiveSystem(Units.getPreference(), selection ? selection.countryCode : null);
        renderLocation();
        wire();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    return { init, renderResult, loadProjection };
})();
