/**
 * App Module
 * Main application logic and orchestration
 */

const App = (() => {
    let currentConfig = null;
    let currentSelection = null;
    let currentModelPair = null;
    let lastRendered = {
        forecastData: null, forecastConfig: null, currentData: null,
        normals: null, normalsHigh: null, normalsLow: null,
        overrides: null, lat: null, lon: null
    };

    let activeRequestId = 0;
    let activeAbortController = null;
    const loadedBlockScripts = new Set();
    let activeLearningBlock = null;
    let learningRenderToken = 0;
    const learningSections = [
        { id: 'education-section', blockId: 'education', labelKey: 'learning.education', weight: 1.0, script: 'modules/education.js', init: () => Education.render('education-section') },
        { id: 'stripes-section', blockId: 'stripes', labelKey: 'learning.stripes', weight: 0.5, script: 'modules/stripes.js', css: 'modules/stripes.css', init: ctx => Stripes.render('stripes-section', ctx.lat, ctx.lon) },
        { id: 'carbon-section', blockId: 'carbon', labelKey: 'learning.carbon', weight: 1.0, script: 'modules/carbon.js', init: () => Carbon.render('carbon-section') },
        { id: 'carbon-live-section', blockId: 'carbon-live', labelKey: 'learning.carbonLive', weight: 1.0, script: 'modules/carbon_live.js', init: () => CarbonLive.render('carbon-live-section') },
        { id: 'warming-section', blockId: 'warming', labelKey: 'learning.warming', weight: 1.0, script: 'modules/warming.js', init: () => Warming.render('warming-section') },
        { id: 'emissions-section', blockId: 'emissions', labelKey: 'learning.emissions', weight: 1.0, script: 'modules/emissions.js', init: () => Emissions.render('emissions-section') },
        { id: 'rss-section', blockId: 'rss', labelKey: 'learning.rss', weight: 1.0, script: 'modules/rss.js', init: () => RSS.render('rss-section') },
        { id: 'cat-section', blockId: 'cat', labelKey: 'learning.cat', weight: 1.0, script: 'modules/cat.js', init: ctx => CAT.render('cat-section', ctx.country) }
    ];

    function historyContext() {
        if (!currentSelection || !currentConfig) return null;
        return {
            locationKey: Verification.locationKey(currentSelection.lat, currentSelection.lon),
            modelIds: [currentConfig.modelA, currentConfig.modelB]
        };
    }

    /**
     * Initialize application
     *
     * Location precedence:
     *   1. validated shared-link coordinates (or a city name in an old share link)
     *   2. remembered selection
     *   3. an explicit device-location or approximate-IP action
     *   4. a clearly labelled example (Ottawa), with manual search available
     *
     * Nothing calls the IP service or browser geolocation on page load.
     */
    async function init() {
        I18n.init();
        const parsedUrl = Location.parseShareParams(window.location.search);
        currentModelPair = parsedUrl.modelPair || null;
        const initialSearch = new URLSearchParams(window.location.search);
        if (!currentModelPair && (initialSearch.has('models') || initialSearch.has('models_v'))) {
            // The pair was missing its version or failed allowlist validation.
            Storage.setModelSelectionInUrl(null);
        }
        if (parsedUrl.language) I18n.setLanguage(parsedUrl.language);
        document.getElementById('html-root').lang = I18n.getCurrentLanguage();
        if (typeof UI.applyTranslations === 'function') UI.applyTranslations();

        // Localization is now synced; expose the language control.
        UI.updateLanguageToggle(false);
        UI.onLanguageToggle(toggleLanguage);
        renderLearningModuleNav();
        const learningList = document.getElementById('learning-module-list');
        if (learningList) learningList.addEventListener('click', onLearningModuleClick);
        initializeShareMenu();

        // Manual city search works without location permission or an IP lookup.
        UI.initCitySearch((lat, lon, cityName, cityResult) => {
            const selection = cityResult
                ? Location.fromGeocoderResult(cityResult) || Location.normalize({ lat, lon, name: cityName, source: 'manual' })
                : Location.normalize({ lat, lon, name: cityName, source: 'manual' });
            if (!selection) {
                UI.setLocationNotice('That city result did not have valid coordinates. Please try another result.');
                return;
            }
            chooseLocation(selection, { save: true, updateUrl: true });
        });

        wireLocationControls();
        wireUnitPreference();
        wireModelSelection();

        UI.setStatus(I18n.t('status.checkingHistory'));
        const notices = parsedUrl.notices.slice();

        // Local, small history file can load without delaying the forecast.
        History.loadEvents().then(() => {
            const todayEvent = History.getTodayEvent();
            if (todayEvent) {
                const formatted = History.formatEvent(todayEvent);
                UI.renderHistoryEvent(formatted);
            }
        }).catch(() => {});

        if (parsedUrl.selection) {
            if (notices.length) UI.setLocationNotice(notices.join(' '));
            await chooseLocation(parsedUrl.selection, { save: true, updateUrl: true });
            return;
        }

        if (parsedUrl.cityOnly) {
            UI.setStatus('Looking up the shared city...');
            const results = await Geo.searchCities(parsedUrl.cityOnly);
            const selection = results.map(Location.fromGeocoderResult).find(Boolean);
            if (selection) {
                selection.source = 'shared';
                if (notices.length) UI.setLocationNotice(notices.join(' '));
                await chooseLocation(selection, { save: true, updateUrl: true });
                return;
            }
            notices.push('The city in the shared link could not be found. Choose a city or use a shared link that includes coordinates.');
        }

        const remembered = Location.fromStored(Storage.getLocation());
        if (remembered) {
            if (notices.length) UI.setLocationNotice(notices.join(' '));
            await chooseLocation(remembered, { save: false, updateUrl: true });
            return;
        }

        if (notices.length) UI.setLocationNotice(notices.join(' '));
        await showExampleLocation('No location is chosen yet. Showing Ottawa as an example location, not your location. Search for a city, or choose an explicit location action.');
    }

    function wireLocationControls() {
        const bind = (id, handler) => {
            const button = document.getElementById(id);
            if (button) button.addEventListener('click', handler);
        };
        bind('use-device-location-btn', () => useDeviceLocation());
        bind('use-approx-location-btn', () => useApproximateLocation());
        bind('forget-location-btn', () => forgetLocation());
        bind('clear-history-btn', () => clearHistory());
        const storageIssue = Storage.getStorageStatus ? Storage.getStorageStatus() : null;
        if (storageIssue && !storageIssue.persistent) {
            UI.setLocationNotice('This browser is blocking local storage. The app will work for this visit only; location and forecast history will not be remembered.');
        }
    }

    function wireUnitPreference() {
        const select = document.getElementById('unit-system-select');
        if (!select) return;
        select.value = Units.getPreference();
        select.addEventListener('change', () => {
            Units.setPreference(select.value);
            Units.setActiveSystem(Units.getPreference(), currentSelection ? currentSelection.countryCode : null);
            rerenderForUnits();
            const label = select.options[select.selectedIndex]?.textContent || select.value;
            const message = `Display units: ${label}. Data, scores and saved forecasts are unchanged.`;
            UI.setStatus(message);
            UI.announce(message);
        });
    }


    function setModelSelectionMessage(message) {
        const status = document.getElementById('model-selection-status');
        if (!status) return;
        status.textContent = message || '';
        status.hidden = !message;
    }

    function syncModelSelectionControls(config) {
        const selectA = document.getElementById('model-a-select');
        const selectB = document.getElementById('model-b-select');
        if (!selectA || !selectB || !config || typeof ModelRegistry === 'undefined') return;
        const code = currentSelection ? currentSelection.countryCode : null;
        const populate = (select, selectedId, otherId) => {
            select.textContent = '';
            for (const model of ModelRegistry.all()) {
                const option = document.createElement('option');
                option.value = model.id;
                let label = model.name;
                const available = ModelRegistry.isSelectable(model.id, code);
                if (!available) label += ' — ' + I18n.t('ui.modelUnavailable');
                else if (model.id === otherId) label += ' — ' + I18n.t('ui.modelSelectedOther');
                option.textContent = label;
                option.disabled = !available || model.id === otherId;
                select.appendChild(option);
            }
            select.value = selectedId;
        };
        populate(selectA, config.modelA, config.modelB);
        populate(selectB, config.modelB, config.modelA);
    }

    async function applyModelPair(pair) {
        if (!currentSelection || typeof ModelRegistry === 'undefined') return;
        const code = currentSelection.countryCode;
        if (!ModelRegistry.isPairAvailable(pair, code)) {
            setModelSelectionMessage(I18n.t('ui.modelsInvalid'));
            if (currentConfig) syncModelSelectionControls(currentConfig);
            return;
        }
        const currentPair = currentConfig ? [currentConfig.modelA, currentConfig.modelB] : null;
        if (currentPair && currentPair[0] === pair[0] && currentPair[1] === pair[1]) return;
        currentModelPair = pair;
        Storage.setModelSelectionInUrl(pair);
        setModelSelectionMessage(I18n.t('ui.modelsUpdated', ModelRegistry.nameFor(pair[0]), ModelRegistry.nameFor(pair[1])));
        UI.announce(I18n.t('ui.modelsUpdated', ModelRegistry.nameFor(pair[0]), ModelRegistry.nameFor(pair[1])));
        await chooseLocation(currentSelection, { save: false, updateUrl: true });
    }

    function wireModelSelection() {
        const selectA = document.getElementById('model-a-select');
        const selectB = document.getElementById('model-b-select');
        const defaultBtn = document.getElementById('model-default-btn');
        if (!selectA || !selectB || typeof ModelRegistry === 'undefined') return;
        const handleChange = () => {
            const pair = ModelRegistry.validatePair([selectA.value, selectB.value]);
            if (!pair || !ModelRegistry.isPairAvailable(pair, currentSelection ? currentSelection.countryCode : null)) {
                setModelSelectionMessage(I18n.t('ui.modelsInvalid'));
                if (currentConfig) syncModelSelectionControls(currentConfig);
                return;
            }
            applyModelPair(pair);
        };
        selectA.addEventListener('change', handleChange);
        selectB.addEventListener('change', handleChange);
        if (defaultBtn) defaultBtn.addEventListener('click', async () => {
            currentModelPair = null;
            Storage.setModelSelectionInUrl(null);
            setModelSelectionMessage('');
            UI.announce(I18n.t('ui.useDefaultModels'));
            await chooseLocation(currentSelection, { save: false, updateUrl: true });
        });
    }

    /**
     * Re-render from already-fetched data after a display-unit change. This
     * deliberately does not call API, save forecast history or verification.
     */
    function rerenderForUnits() {
        if (lastRendered.forecastData && lastRendered.forecastConfig) {
            renderForecast(lastRendered.forecastData, lastRendered.forecastConfig, false);
        }
        if (lastRendered.currentData) {
            UI.renderCurrentConditions(
                lastRendered.currentData, currentConfig.nameA, currentConfig.nameB,
                currentConfig.units, currentConfig.isCanada
            );
        }
        if (lastRendered.normals) {
            UI.renderHistoricalNormals(lastRendered.normals, lastRendered.normalsHigh, lastRendered.normalsLow);
        }
        if (lastRendered.overrides) {
            try {
                const actions = Actions.getActions(
                    lastRendered.forecastData,
                    { lat: lastRendered.lat, lon: lastRendered.lon },
                    lastRendered.overrides
                );
                if (actions && actions.length > 0) {
                    UI.renderActionsPanel(
                        actions, { lat: lastRendered.lat, lon: lastRendered.lon },
                        lastRendered.overrides.mode || 'real'
                    );
                }
            } catch (error) {
                console.warn('Could not update action text for display units:', error);
            }
        }
        renderLearningModuleNav();
        Promise.resolve(UI.renderBattleHistory(historyContext()))
            .then(() => {
                const summary = Battles.getSummary();
                if (summary.latest) UI.renderRealityCheck(summary.latest);
            })
            .catch(error => console.warn('Could not refresh verification units:', error));
    }

    /**
     * One place that applies a validated selection. It saves it only when the
     * selection came from a deliberate choice, writes a rounded share URL,
     * then starts exactly one forecast load.
     */
    async function chooseLocation(input, options = {}) {
        const selection = Location.normalize(input);
        if (!selection) {
            UI.setStatus('That location was not valid. Please choose a city result.');
            return false;
        }
        if (options.save !== false) Storage.saveLocation(selection);
        if (options.updateUrl !== false) Storage.updateUrl(selection, I18n.getCurrentLanguage());
        await runApp(selection);
        return true;
    }

    async function showExampleLocation(notice = '') {
        const example = Location.normalize({
            lat: Geo.DEFAULT_LAT,
            lon: Geo.DEFAULT_LON,
            name: 'Ottawa',
            region: 'Ontario',
            country: 'Canada',
            countryCode: 'CA',
            timezone: 'America/Toronto',
            source: 'example'
        });
        if (notice) UI.setLocationNotice(notice);
        await chooseLocation(example, { save: false, updateUrl: false });
    }

    /**
     * Explicit user action: ask the browser for a device location. A refusal
     * is shown and changes nothing; there is no fallback IP lookup.
     */
    async function useDeviceLocation() {
        UI.setStatus('Requesting your device location...');
        try {
            const position = await Geo.getCurrentPosition();
            let name = 'Your location';
            try {
                name = await API.getCityName(position.lat, position.lon) || name;
            } catch (nameError) {
                console.warn('Could not name the device location.');
            }
            const selection = Location.normalize({
                lat: position.lat, lon: position.lon, name, source: 'device'
            });
            if (!selection) throw new Error('The browser returned invalid coordinates.');
            UI.setLocationNotice('');
            await chooseLocation(selection, { save: true, updateUrl: true });
        } catch (error) {
            const message = `Device location was not used: ${error.message || 'permission denied'}. Search for a city instead.`;
            UI.setStatus(message);
            UI.announce(message);
            console.warn('Device location request was not completed.');
        }
    }

    /**
     * Explicit user action: approximate city from IP. The button label and
     * privacy note disclose that this contacts ipwho.is and can be wrong.
     */
    async function useApproximateLocation() {
        UI.setStatus('Looking up an approximate location from your IP address...');
        try {
            const selection = await Geo.getApproximateLocation();
            UI.setLocationNotice('Approximate location from your IP address. It may be inaccurate, especially with a VPN. Select a city for a specific place.');
            await chooseLocation(selection, { save: true, updateUrl: true });
        } catch (error) {
            const message = `Approximate location was not available: ${error.message || 'lookup failed'}. Search for a city instead.`;
            UI.setStatus(message);
            UI.announce(message);
        }
    }

    async function forgetLocation() {
        if (typeof window.confirm === 'function' &&
            !window.confirm('Forget the saved location? Forecast history is kept. You will see an example location until you choose another place.')) {
            return;
        }
        Storage.removeLocation();
        Storage.clearLocationParamsFromUrl();
        Storage.clearLocation();
        currentSelection = null;
        UI.setLocationNotice('Saved location forgotten. Showing the example location until you choose another.');
        await showExampleLocation('Saved location forgotten. Showing Ottawa as an example location, not your location.');
    }

    async function clearHistory() {
        if (typeof window.confirm === 'function' &&
            !window.confirm('Clear forecast history and verification results for this browser? Your saved location and preferences are kept. This cannot be undone.')) {
            return;
        }
        Storage.clearHistoryData();
        const message = 'Forecast history and verification results cleared for this browser.';
        UI.setStatus(message);
        UI.announce(message);
        updateStorageDisplay();
        if (typeof UI.clearRealityCheck === 'function') UI.clearRealityCheck();
        try {
            await UI.renderBattleHistory(historyContext());
        } catch (error) {
            console.warn('Could not refresh the empty history view:', error);
        }
    }

    /**
     * Update storage info display
     */
    function updateStorageDisplay() {
        const hasLocation = Storage.getLocation() !== null;
        const historyCount = Storage.getHistoryCount ? Storage.getHistoryCount() : 0;
        const hasHistory = historyCount > 0;
        const hasScoreboard = Object.keys(Storage.getVerifications ? Storage.getVerifications() : {}).length > 0;
        UI.setStorageInfo(hasLocation, hasHistory, hasScoreboard, historyCount);
    }

    /**
     * Dynamically load a script file
     */
    function loadScript(src) {
        if (loadedBlockScripts.has(src)) return Promise.resolve();
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = () => { loadedBlockScripts.add(src); resolve(); };
            script.onerror = reject;
            document.body.appendChild(script);
        });
    }

    /**
     * Dynamically load a CSS file
     */
    function loadCSS(href) {
        if (document.querySelector(`link[href="${href}"]`)) return;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        document.head.appendChild(link);
    }

    function destroyLearningBlock(section) {
        if (!section) return;
        const owners = {
            carbon: typeof Carbon !== 'undefined' ? Carbon : null,
            'carbon-live': typeof CarbonLive !== 'undefined' ? CarbonLive : null,
            warming: typeof Warming !== 'undefined' ? Warming : null,
            emissions: typeof Emissions !== 'undefined' ? Emissions : null
        };
        const owner = owners[section.blockId];
        if (owner && typeof owner.destroy === 'function') owner.destroy();
    }

    /**
     * Render random sections (Education, Stripes, Carbon, RSS, CAT)
     * Supports URL override via ?blocks=...
     * Supports weighted random selection
     * Loads only ONE block and lazy loads its assets
     */
    async function renderRandomSections(lat, lon, country) {
        const container = document.getElementById('random-sections');
        if (!container) return;

        const renderToken = ++learningRenderToken;
        destroyLearningBlock(activeLearningBlock);
        activeLearningBlock = null;
        container.innerHTML = ''; // Clear existing

        // Use the shared block registry above; the chooser reads the same list.

        // Check for URL override
        const params = new URLSearchParams(window.location.search);
        const blocksParam = params.get('blocks');
        
        let selectedSection = null;

        if (blocksParam) {
            // URL Override Mode - Pick the first valid one
            const requestedId = blocksParam.split(',')[0].trim().toLowerCase();
            selectedSection = learningSections.find(section =>
                section.blockId === requestedId || section.id === requestedId
            );
        } else {
            // Weighted Random Selection
            // 1. Filter out sections based on probability (if weight < 1)
            // 2. Pick one from the remaining
            
            // Algorithm:
            // Calculate total weight of all candidates
            // Pick random number between 0 and total
            // Find corresponding section
            
            const totalWeight = learningSections.reduce((sum, s) => sum + s.weight, 0);
            let random = Math.random() * totalWeight;
            
            for (const section of learningSections) {
                if (random < section.weight) {
                    selectedSection = section;
                    break;
                }
                random -= section.weight;
            }
        }

        activeLearningBlock = selectedSection;
        renderLearningModuleNav(selectedSection ? selectedSection.blockId : null);

        if (selectedSection) {
            console.log(`Loading random section: ${selectedSection.id}`);
            
            // Create container
            const sectionEl = document.createElement('section');
            sectionEl.id = selectedSection.id;
            sectionEl.className = 'card';
            container.appendChild(sectionEl);

            // Load assets
            if (selectedSection.css) {
                loadCSS(selectedSection.css);
            }

            try {
                await loadScript(selectedSection.script);
                if (renderToken !== learningRenderToken) return;
                // Initialize
                if (selectedSection.init) {
                    selectedSection.init({ lat, lon, country });
                }
            } catch (e) {
                console.error(`Failed to load section ${selectedSection.id}:`, e);
                const errorMsg = e.message || 'Unknown error';
                const errorType = selectedSection.id || 'unknown section';
                sectionEl.textContent = '';
                const p = document.createElement('p');
                p.style.cssText = 'color:red; text-align:center; font-size: 0.9rem;';
                p.appendChild(document.createTextNode('⚠️ Error loading ' + errorType));
                p.appendChild(document.createElement('br'));
                const detail = document.createElement('span');
                detail.style.cssText = 'font-size: 0.8rem; color: var(--danger);';
                detail.textContent = errorMsg;
                p.appendChild(detail);
                sectionEl.appendChild(p);
            }
        }
    }

    /**
     * Main application flow
     */
    async function runApp(selection) {
        const picked = Location.normalize(selection) || Location.normalize(currentSelection);
        if (!picked) return;
        const { lat, lon } = picked;
        const city = picked.displayName || picked.name;
        const country = picked.country || '';
        const locationKey = Verification.locationKey(lat, lon);
        currentSelection = picked;
        lastRendered = {
            forecastData: null, forecastConfig: null, currentData: null,
            normals: null, normalsHigh: null, normalsLow: null,
            overrides: null, lat, lon
        };
        Units.setActiveSystem(Units.getPreference(), picked.countryCode);
        let latestCurrentData = null;

        // A newer selection or navigation aborts this request stream. Request
        // tokens also stop a late response from an aborted stream touching UI.
        const requestId = ++activeRequestId;
        if (activeAbortController) activeAbortController.abort();
        activeAbortController = (typeof AbortController === 'function') ? new AbortController() : null;
        const signal = activeAbortController ? activeAbortController.signal : undefined;

        // Parse scenario/debug overrides from URL
        const overrides = Scenario.parseOverrides(window.location.search);
        const simulation = Scenario.isSimulation(overrides);
        const isStale = () => requestId !== activeRequestId;

        // Show the simulation/invalid-override badge whenever needed.
        const badgeInfo = Scenario.getScenarioModeBadge(overrides);
        if (badgeInfo) {
            UI.showScenarioBadge(badgeInfo);
        }

        UI.setLocation(city);
        UI.setLocationSource(Location.describeSource(picked.source), picked);
        const loadingMsg = I18n.t('status.loadingWeather', city);
        UI.setStatus(loadingMsg);
        UI.announce(loadingMsg);

        updateStorageDisplay();

        let requestedPair = currentModelPair;
        if (requestedPair && (typeof ModelRegistry === 'undefined' || !ModelRegistry.isPairAvailable(requestedPair, picked.countryCode))) {
            requestedPair = null;
            currentModelPair = null;
            Storage.setModelSelectionInUrl(null);
            setModelSelectionMessage(I18n.t('ui.modelsUnavailable'));
            UI.announce(I18n.t('ui.modelsUnavailable'));
        }
        const config = Geo.getModelConfig(lat, lon, picked.countryCode, requestedPair);
        currentConfig = { ...config, ...picked, lat, lon, city };

        // Update UI with model info
        UI.setModelLabels(config.nameA, config.nameB, config.colorA, config.colorB);
        syncModelSelectionControls(config);

        // Set official link(s)
        const links = Geo.getOfficialLinks(lat, lon, config.isCanada, picked.name, picked.countryCode);
        UI.setOfficialLinks(links);

        // Fetch current conditions first (for immediate display)
        try {
            const currentData = await API.fetchCurrentWeather(lat, lon, signal);
            if (isStale()) return;
            if (currentData) {
                latestCurrentData = currentData;
                lastRendered.currentData = currentData;
                UI.renderCurrentConditions(currentData, config.nameA, config.nameB, config.units, config.isCanada);
            }
        } catch (currentError) {
            if (isStale()) return;
            console.warn('Could not fetch current conditions:', currentError);
            // Don't show error to user - this is an enhancement feature
        }

        // Check official alerts without blocking the forecast. Every location
        // gets a visible state: active, none, stale, unavailable or unsupported.
        const primaryOfficial = links.find(link => link.isPrimary) || links[0] || null;
        fetchAndDisplayECCCAlerts(lat, lon, city, config, primaryOfficial && primaryOfficial.href)
            .catch(alertError => {
                console.warn('Could not check official alerts:', alertError);
                UI.renderAlerts(Alerts.unavailable('The alert check failed unexpectedly.', {
                    officialUrl: primaryOfficial && primaryOfficial.href
                }));
            });

        // Fetch forecast data. This is the primary content; optional climate
        // blocks and archives are loaded only after it has been displayed.
        try {
            let forecastData = await API.fetchForecast(lat, lon, config.modelA, config.modelB, config.isCanada, signal);
            if (isStale()) return;

            // Apply validated simulation overrides only. They are labelled and
            // never enter saved history or verification.
            if (simulation) {
                forecastData = Scenario.applyOverrides(forecastData, overrides, config);
            }

            const todayData = renderForecast(forecastData, config);
            lastRendered.forecastData = forecastData;
            lastRendered.forecastConfig = config;
            lastRendered.overrides = overrides;
            if (!simulation) {
                // Keep a last-known response for this normalized location. It is
                // shown only after a failed refresh, always with its timestamp
                // and a visible "may be stale" label.
                Storage.saveCachedForecast(locationKey, {
                    forecast: forecastData,
                    current: latestCurrentData,
                    models: { modelA: config.modelA, modelB: config.modelB },
                    savedAt: new Date().toISOString()
                });
                UI.setDataFreshness('');
                saveForecastForHistory(forecastData, config, lat, lon, city, country);
                try {
                    await Battles.verifyEligibleDays();
                    if (isStale()) return;
                } catch (verifyError) {
                    console.warn('Forecast verification could not run:', verifyError);
                }
            }
            
            // Generate and render actions
            try {
                const candidates = Actions.getCandidateActions(forecastData, { lat, lon }, overrides);
                const actions = Actions.getActions(forecastData, { lat, lon }, overrides);
                
                // Show actions panel if there are actionable items
                if (actions && actions.length > 0) {
                    UI.renderActionsPanel(actions, { lat, lon }, overrides.mode || 'real');
                }
                
                // Show debug info if debug=1
                if (overrides.debug) {
                    const dismissed = Actions.getDismissedActions(`${lat},${lon}`, overrides.mode || 'real');
                    const debugInfo = Scenario.getDebugInfo(candidates, actions, overrides, dismissed);
                    UI.showDebugInfo(debugInfo);
                }
            } catch (actionsError) {
                console.warn('Could not generate actions:', actionsError);
            }
            
            // Fetch and display historical normals for today's date
            const now = new Date();
            const monthDay = String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
            
            try {
                const normals = await API.fetchHistoricalNormals(lat, lon, monthDay, 10);
                if (isStale()) return;
                if (normals && !normals.rateLimited) {
                    // Calculate average of today's forecast from both models
                    const todayHigh = (todayData.tempMaxA + todayData.tempMaxB) / 2;
                    const todayLow = (todayData.tempMinA + todayData.tempMinB) / 2;
                    
                    lastRendered.normals = normals;
                    lastRendered.normalsHigh = todayHigh;
                    lastRendered.normalsLow = todayLow;
                    UI.renderHistoricalNormals(normals, todayHigh, todayLow);
                }
            } catch (histError) {
                console.warn('Could not fetch historical normals:', histError);
                // Don't show error to user - this is an enhancement feature
            }
        } catch (error) {
            if (isStale()) return;
            const cached = Storage.getCachedForecast(locationKey);
            const cacheMatchesModels = Boolean(cached && cached.models &&
                cached.models.modelA === config.modelA && cached.models.modelB === config.modelB);
            let showedCache = false;
            if (cached && cached.forecast && cacheMatchesModels) {
                try {
                    renderForecast(cached.forecast, config, false);
                    lastRendered.forecastData = cached.forecast;
                    lastRendered.forecastConfig = config;
                    lastRendered.overrides = overrides;
                    if (cached.current) {
                        latestCurrentData = cached.current;
                        lastRendered.currentData = cached.current;
                        UI.renderCurrentConditions(cached.current, config.nameA, config.nameB, config.units, config.isCanada);
                    }
                    const savedMs = Date.parse(cached.savedAt);
                    const when = Number.isFinite(savedMs) ? new Date(savedMs).toLocaleString() : 'an unknown time';
                    const staleMessage = `Showing saved forecast data retrieved at ${when}. It may be stale. New forecast data could not be loaded.`;
                    UI.setDataFreshness(staleMessage);
                    UI.setStatus('Showing saved forecast data. It may be stale.', 'warning');
                    UI.announce(staleMessage);
                    showedCache = true;
                } catch (cacheError) {
                    console.warn('Could not display the cached forecast:', cacheError);
                }
            }
            if (!showedCache) {
                const errorMsg = I18n.t('status.apiError', error.message);
                UI.setStatus(errorMsg);
                UI.announce(errorMsg);
                const forecastList = UI.getElement('forecastList');
                forecastList.textContent = '';
                const errorRow = document.createElement('tr');
                const errorCell = document.createElement('td');
                errorCell.colSpan = 3;
                errorCell.textContent = 'Weather data could not be loaded. Check your connection and try again, or use an official forecast link.';
                errorRow.appendChild(errorCell);
                forecastList.appendChild(errorRow);
            }
        }

        if (isStale()) return;

        // Optional educational/climate blocks come after primary forecast data
        // and never block or replace it.
        try {
            await renderRandomSections(lat, lon, country);
            if (isStale()) return;
        } catch (optionalError) {
            console.warn('Could not load an optional climate section:', optionalError);
        }

        // Show verified comparisons, or a clear empty state on first visit.
        try {
            await UI.renderBattleHistory(historyContext());
            const summary = Battles.getSummary();
            if (summary.latest) UI.renderRealityCheck(summary.latest);
        } catch (battleError) {
            console.warn('Could not display battle history:', battleError);
        }

        if (isStale()) return;

        // Lazy-load ECCC almanac after main content for Canada only
        try {
            const debugMode = new URLSearchParams(window.location.search).get('debug') === '1';
            let debugInfo = { isCanada: !!config.isCanada, station: null, almanac: null, almanacError: null, city, lat, lon, provCode: null };
            if (config.isCanada) {
                // Try to infer province from the city display name (supports formats like "City-XX" or "City, Province")
                let provCode = null;
                if (city) {
                    const dashMatch = city.match(/-([A-Z]{2})\b/);
                    if (dashMatch) provCode = dashMatch[1];
                    if (!provCode) {
                        const provMap = {
                            'British Columbia': 'BC', 'Alberta': 'AB', 'Saskatchewan': 'SK', 'Manitoba': 'MB',
                            'Ontario': 'ON', 'Quebec': 'QC', 'New Brunswick': 'NB', 'Nova Scotia': 'NS',
                            'Prince Edward Island': 'PE', 'Newfoundland and Labrador': 'NL', 'Yukon': 'YT',
                            'Northwest Territories': 'NT', 'Nunavut': 'NU'
                        };
                        for (const [name, code] of Object.entries(provMap)) {
                            if (city.includes(name)) { provCode = code; break; }
                        }
                    }
                }
                debugInfo.provCode = provCode;
                const station = Geo.findNearestCanadianStation(lat, lon, provCode);
                debugInfo.station = station || null;
                if (station) {
                    // On static hosting (GitHub Pages), ECCC CSV fetch is blocked by CORS.
                    // Render station card with links only; skip data fetch.
                    UI.renderECCCAlmanac(null, station);
                }
            }
            if (debugMode) {
                UI.renderDebugBanner(debugInfo);
            }
        } catch (e) {
            console.warn('ECCC almanac load skipped:', e.message);
            const debugMode = new URLSearchParams(window.location.search).get('debug') === '1';
            if (debugMode) {
                UI.renderDebugBanner({ isCanada: !!config.isCanada, station: null, almanac: null, almanacError: e.message });
            }
        }

        // GDACS integration removed.
    }

    /**
     * Render forecast data to UI
     */
    function renderForecast(data, config, announce = true) {
        const daily = data.daily;

        // Today's forecast - extract all weather data
        const todayData = {
            tempMaxA: Calculations.getSafeData(daily, config.modelA, 'temperature_2m_max', 0),
            tempMinA: Calculations.getSafeData(daily, config.modelA, 'temperature_2m_min', 0),
            probA: Calculations.getSafeData(daily, config.modelA, 'precipitation_probability_max', 0),
            precipAmountA: Calculations.getSafeData(daily, config.modelA, 'precipitation_sum', 0),
            snowA: Calculations.getSafeData(daily, config.modelA, 'snowfall_sum', 0),
            windA: Calculations.getSafeData(daily, config.modelA, 'windspeed_10m_max', 0),
            gustA: Calculations.getSafeData(daily, config.modelA, 'windgusts_10m_max', 0),
            codeA: Calculations.getSafeData(daily, config.modelA, 'weather_code', 0),
            tempMaxB: Calculations.getSafeData(daily, config.modelB, 'temperature_2m_max', 0),
            tempMinB: Calculations.getSafeData(daily, config.modelB, 'temperature_2m_min', 0),
            probB: Calculations.getSafeData(daily, config.modelB, 'precipitation_probability_max', 0),
            precipAmountB: Calculations.getSafeData(daily, config.modelB, 'precipitation_sum', 0),
            snowB: Calculations.getSafeData(daily, config.modelB, 'snowfall_sum', 0),
            windB: Calculations.getSafeData(daily, config.modelB, 'windspeed_10m_max', 0),
            gustB: Calculations.getSafeData(daily, config.modelB, 'windgusts_10m_max', 0),
            codeB: Calculations.getSafeData(daily, config.modelB, 'weather_code', 0)
        };

        UI.renderToday(todayData);

        // 7-day forecast
        UI.renderSevenDay(daily, config.modelA, config.modelB, data.provenance || null);

        if (announce) {
            const loadedMsg = I18n.t('status.weatherLoaded');
            UI.setStatus(loadedMsg);
            UI.announce(loadedMsg + " for " + (config.city || currentSelection && currentSelection.displayName || 'this location'));
        }
        
        return todayData; // Return for historical normals comparison
    }

    /**
     * Save the current 7-day forecast as a normalized v2 record. Simulation
     * data never reaches this function and is excluded from live history.
     */
    function saveForecastForHistory(data, config, lat, lon, city, country) {
        try {
            const record = Verification.buildForecastRecord({
                data,
                config,
                lat,
                lon,
                city,
                country,
                now: new Date()
            });
            Storage.saveForecastRecord(record);
            updateStorageDisplay();
        } catch (error) {
            console.warn('Could not save forecast for verification:', error.message);
        }
    }

    /**
     * Generate warming stripes (74 years of historical data)
     */
    async function generateStripes(lat, lon) {
        UI.setStatus(I18n.t('status.loadingHistorical'));

        try {
            const data = await API.fetchHistoricalYears(lat, lon, 1950, 2023);

            if (!data) {
                throw new Error('No historical data available');
            }

            if (data && data.rateLimited) {
                UI.setStatus(I18n.t('status.historicalRateLimited'));
                console.warn('Historical API rate-limited (429) - skipping stripes');
                return;
            }

            if (!data.daily) {
                throw new Error('No historical data available');
            }

            const annualMeans = Calculations.calculateAnnualMeans(
                data.daily.time,
                data.daily.temperature_2m_mean
            );

            const baseline = Calculations.calculateBaseline(annualMeans, 1971, 2000);

            if (baseline === null) {
                throw new Error('Could not calculate baseline');
            }

            UI.renderStripes(annualMeans, baseline);
            UI.setStatus('Complete');
        } catch (error) {
            console.error('Stripes generation failed:', error);
            UI.setStatus(I18n.t('status.stripesError', error.message));
            // Show placeholder in stripes area
            const stripesEl = document.getElementById('stripes');
            if (stripesEl) {
                stripesEl.textContent = '';
                const message = document.createElement('div');
                message.style.cssText = 'text-align:center; color:var(--subtext); padding:10px; font-size:0.85rem;';
                message.textContent = 'Historical climate data unavailable (it may be rate-limited).';
                stripesEl.appendChild(message);
            }
        }
    }

    /**
     * Reset saved app data. Preferences (theme and language) are kept; only
     * keys owned by this app are removed. Location URL params are stripped
     * before reloading so the previous place is not silently restored.
     */
    function reset() {
        const message = 'Reset Risky Weather data? This removes the saved location, forecast history, verification results and the app cache from this browser. Theme and language preferences are kept. Other apps on this domain are not touched. This cannot be undone.';
        if (typeof window.confirm === 'function' && !window.confirm(message)) return;
        Storage.clearAll();
        Storage.clearLocationParamsFromUrl();
        currentSelection = null;
        location.reload();
    }

    /**
     * Backwards-compatible name for the explicit device-location action.
     * Both buttons now mean the same intentional request.
     */
    async function refreshLocation() {
        return useDeviceLocation();
    }

    /**
     * Toggle between English and French
     */
    function toggleLanguage() {
        const currentLang = I18n.getCurrentLanguage();
        const newLang = currentLang === 'en' ? 'fr' : 'en';
        I18n.setLanguage(newLang);
        document.getElementById('html-root').lang = newLang;

        UI.updateLanguageToggle();
        UI.applyTranslations();
        UI.updateAllText();
        if (currentSelection) {
            UI.setLocationSource(Location.describeSource(currentSelection.source), currentSelection);
            Storage.updateUrl(currentSelection, newLang);
        } else {
            Storage.updateUrl(null, null, null, newLang);
        }

        // Re-render already-loaded content with translated labels. No network
        // request, history write or score change is allowed on a language
        // toggle.
        rerenderForUnits();
        if (lastRendered.forecastData) UI.setStatus(I18n.t('status.weatherLoaded'));
        UI.announce(I18n.t('status.languageChanged'));
    }

    /**
     * Initialize share menu and social handlers
     */
    function initializeShareMenu() {
        const shareBtn = document.getElementById('share-btn');
        const shareMenu = document.getElementById('share-menu');

        if (!shareBtn || !shareMenu) {
            console.warn('Share menu elements not found');
            return;
        }

        // Toggle menu on button click
        shareBtn.addEventListener('click', () => {
            const isOpen = shareMenu.style.display !== 'none';
            shareMenu.style.display = isOpen ? 'none' : 'block';
            shareBtn.setAttribute('aria-expanded', !isOpen);
        });

        // Close menu when clicking outside
        document.addEventListener('click', (e) => {
            const shareContainer = shareBtn.parentElement;
            if (shareContainer && !shareContainer.contains(e.target)) {
                shareMenu.style.display = 'none';
                shareBtn.setAttribute('aria-expanded', 'false');
            }
        });

        // Register social share button handlers
        const copyBtn = document.getElementById('share-copy-btn');
        const linkedinBtn = document.getElementById('share-linkedin-btn');
        const mastodonBtn = document.getElementById('share-mastodon-btn');
        const blueskyBtn = document.getElementById('share-bluesky-btn');

        const closeMenu = () => {
            shareMenu.style.display = 'none';
            shareBtn.setAttribute('aria-expanded', 'false');
        };

        if (copyBtn) {
            copyBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                if (!currentConfig) {
                    alert('No location loaded yet');
                    return;
                }
                const shareUrl = Storage.getShareUrl(
                    currentConfig.lat,
                    currentConfig.lon,
                    currentConfig.city
                );
                try {
                    await navigator.clipboard.writeText(shareUrl);
                    alert(I18n.t('ui.linkCopied'));
                } catch (err) {
                    prompt(I18n.t('ui.linkCopyFailed', ''), shareUrl);
                }
                closeMenu();
            });
        }

        if (linkedinBtn) {
            linkedinBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!currentConfig) {
                    alert('No location loaded yet');
                    return;
                }
                const shareUrl = Storage.getShareUrl(
                    currentConfig.lat,
                    currentConfig.lon,
                    currentConfig.city
                );
                const url = encodeURIComponent(shareUrl);
                window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${url}`, '_blank', 'width=600,height=400');
                closeMenu();
            });
        }

        if (mastodonBtn) {
            mastodonBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!currentConfig) {
                    alert('No location loaded yet');
                    return;
                }
                const shareUrl = Storage.getShareUrl(
                    currentConfig.lat,
                    currentConfig.lon,
                    currentConfig.city
                );
                const text = encodeURIComponent(`Check out Risky Weather - learn about weather forecasts, model uncertainty, and climate context: ${shareUrl}`);
                window.open(`https://toot.kytta.dev/?text=${text}`, '_blank', 'width=600,height=400');
                closeMenu();
            });
        }

        if (blueskyBtn) {
            blueskyBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!currentConfig) {
                    alert('No location loaded yet');
                    return;
                }
                const shareUrl = Storage.getShareUrl(
                    currentConfig.lat,
                    currentConfig.lon,
                    currentConfig.city
                );
                const text = encodeURIComponent(`Check out Risky Weather - learn about weather forecasts, model uncertainty, and climate context: ${shareUrl}`);
                window.open(`https://bsky.app/intent/compose?text=${text}`, '_blank', 'width=600,height=400');
                closeMenu();
            });
        }
    }

    /**
     * Check official weather alerts for a location.
     * Canada has a coordinate-specific Environment Canada Atom feed. Other
     * locations get an explicit "no authoritative integration" state with the
     * official link already selected by Geo.getOfficialLinks.
     */
    async function fetchAndDisplayECCCAlerts(lat, lon, city, config, officialUrl) {
        if (!config || !config.isCanada) {
            UI.renderAlerts({
                state: 'unsupported',
                sourceName: 'Risky Weather',
                officialUrl: officialUrl || null
            });
            return;
        }

        UI.renderAlerts({ state: 'loading', sourceName: 'Environment Canada' });
        const result = await Alerts.load({
            lat,
            lon,
            lang: I18n.getCurrentLanguage()
        });
        if (result && !result.officialUrl) result.officialUrl = result.sourceUrl || null;
        UI.renderAlerts(result);
    }

    /**
     * Render explicit, stable links to every learning/climate module. Each
     * link preserves the current location, model, unit, language and block
     * query parameters and changes only blocks. Nothing loads until chosen.
     */
    function renderLearningModuleNav(selectedBlockId = null) {
        const list = document.getElementById('learning-module-list');
        if (!list) return;
        const params = new URLSearchParams(window.location.search);
        const rawParam = params.get('blocks');
        const requestedId = rawParam ? rawParam.split(',')[0].trim().toLowerCase() : null;
        const requestedSection = requestedId
            ? learningSections.find(section => section.blockId === requestedId || section.id === requestedId)
            : null;
        const currentBlock = selectedBlockId || (requestedSection && requestedSection.blockId) || null;

        list.textContent = '';
        learningSections.forEach(section => {
            const item = document.createElement('li');
            const link = document.createElement('a');
            const nextParams = new URLSearchParams(window.location.search);
            nextParams.set('blocks', section.blockId);
            link.href = `${window.location.pathname}?${nextParams.toString()}`;
            link.textContent = I18n.t(section.labelKey);
            link.dataset.learningBlock = section.blockId;
            if (section.blockId === currentBlock) link.setAttribute('aria-current', 'true');
            item.appendChild(link);
            list.appendChild(item);
        });

        const status = document.getElementById('learning-module-status');
        if (status) status.textContent = rawParam && !requestedSection ? I18n.t('learning.unknown') : '';
    }

    /**
     * Switch learning blocks without reloading the forecast. Modified-click
     * activation keeps native anchor behavior for opening/copying the URL.
     */
    function onLearningModuleClick(event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target && event.target.closest ? event.target.closest('a[data-learning-block]') : null;
        if (!link || !currentSelection) return;
        event.preventDefault();
        const params = new URLSearchParams(window.location.search);
        params.set('blocks', link.dataset.learningBlock);
        window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}${window.location.hash}`);
        renderRandomSections(currentSelection.lat, currentSelection.lon, currentSelection.countryCode)
            .catch(error => console.warn('Could not switch learning module:', error));
    }

    return {
        init,
        reset,
        refreshLocation,
        toggleLanguage,
        useDeviceLocation,
        useApproximateLocation,
        forgetLocation,
        clearHistory
    };
})();
