/**
 * App Module
 * Main application logic and orchestration
 */

const App = (() => {
    let currentConfig = null;

    /**
     * Initialize application
     */
    async function init() {
        // Initialize internationalization using browser defaults only
        I18n.init();
        const urlParams = Storage.getUrlParams();
        // Ignore explicit lang overrides for now; rely on browser default
        document.getElementById('html-root').lang = I18n.getCurrentLanguage();
        
        // Hide language toggle until localization is ready
        UI.updateLanguageToggle(true);
        initializeShareMenu();
        
        // Initialize city search
        UI.initCitySearch((lat, lon, city) => {
            console.log(`City selected from search: ${city} (${lat}, ${lon})`);
            Storage.saveLocation(lat, lon, city);
            Storage.updateUrl(lat, lon, city);
            // Reload the page to fetch fresh weather data for the new city
            window.location.reload();
        });

        UI.setStatus(I18n.t('status.checkingHistory'));

        // Load and display today's historical climate event
        await History.loadEvents();
        const todayEvent = History.getTodayEvent();
        if (todayEvent) {
            const formatted = History.formatEvent(todayEvent);
            UI.renderHistoryEvent(formatted);
        }

        // Check URL parameters first (highest priority for sharing)
        if (urlParams.location) {
            let startedFromUrl = false;
            UI.setStatus(I18n.t('status.savedLocation'));
            const urlCity = urlParams.location.city;
            const urlLat = urlParams.location.lat;
            const urlLon = urlParams.location.lon;
            console.log(`URL params detected: city=${urlCity}, lat=${urlLat}, lon=${urlLon}`);
            // If city is present, geocode and use its coordinates; ignore mismatched lat/lon
            try {
                if (urlCity) {
                    // Pass the raw city string to geocoder; it will normalize/expand province names
                    console.log(`Geocoding city from URL: "${urlCity}"`);
                    const results = await Geo.searchCities(urlCity);
                    if (results && results.length) {
                        const best = results[0];
                        console.log(`Using geocoded city: ${best.displayName} (${best.lat}, ${best.lon})`);
                        Storage.saveLocation(best.lat, best.lon, best.displayName, best.country);
                        // Ensure URL is city-only for clarity
                        Storage.updateUrl(best.lat, best.lon, best.displayName);
                        await runApp(best.lat, best.lon, best.displayName, best.country);
                        startedFromUrl = true;
                    } else {
                        console.warn('No geocode results for city. Falling back to coordinates if present.');
                    }
                }
                // Fallbacks: if no city or geocoding failed but coords exist, use coords
                if (urlLat !== null && urlLon !== null) {
                    console.log(`Using URL coordinates: (${urlLat}, ${urlLon}) with city label: ${urlCity || 'Location'}`);
                    Storage.saveLocation(urlLat, urlLon, urlCity || 'Location');
                    await runApp(urlLat, urlLon, urlCity || 'Location');
                    startedFromUrl = true;
                }
            } catch (e) {
                console.warn('City geocode failed; falling back to URL coordinates:', e);
                if (urlLat !== null && urlLon !== null) {
                    Storage.saveLocation(urlLat, urlLon, urlCity || 'Location');
                    await runApp(urlLat, urlLon, urlCity || 'Location');
                    startedFromUrl = true;
                }
            }
            // Only return if we successfully started from URL params.
            if (startedFromUrl) return;
        }

        // Try IP geolocation first - most reliable for VPN/real-world scenarios
        let ipGeoData = null;
        try {
            const ipResponse = await fetch('https://ipwho.is/', {
                signal: AbortSignal.timeout(3000)
            });
            if (ipResponse.ok) {
                const data = await ipResponse.json();
                if (data.ip && data.latitude && data.longitude) {
                    UI.setIP(data.ip);
                    console.log(`IP detected: ${data.ip}`);
                    ipGeoData = {
                        lat: data.latitude,
                        lon: data.longitude,
                        city: data.city,
                        country: data.country,
                        ip: data.ip
                    };
                    console.log(`IP location: ${data.city} (${data.latitude}, ${data.longitude})`);
                }
            }
        } catch (error) {
            console.log('Could not fetch IP:', error.message);
        }

        const savedLocation = Storage.getLocation();
        console.log('Saved location:', savedLocation);

        if (savedLocation) {
            UI.setStatus(I18n.t('status.savedLocation'));
            console.log(`Using saved: ${savedLocation.city} (${savedLocation.lat}, ${savedLocation.lon})`);
            runApp(savedLocation.lat, savedLocation.lon, savedLocation.city, savedLocation.country);
        } else if (ipGeoData) {
            // Prefer IP geolocation over browser geolocation (more reliable, works with VPNs)
            UI.setStatus(I18n.t('status.ipGeolocation'));
            console.log(`Using IP location: ${ipGeoData.city} (${ipGeoData.lat}, ${ipGeoData.lon})`);
            Storage.saveLocation(ipGeoData.lat, ipGeoData.lon, ipGeoData.city, ipGeoData.country);
            runApp(ipGeoData.lat, ipGeoData.lon, ipGeoData.city, ipGeoData.country);
        } else {
            // Fallback to browser geolocation if IP geolocation unavailable
            UI.setStatus(I18n.t('status.requestingGeolocation'));
            try {
                const position = await Geo.getCurrentPosition();
                console.log(`Geolocation received: (${position.lat}, ${position.lon})`);
                UI.setStatus(I18n.t('status.geoSuccess'));
                
                // Display IP address if available
                if (position.ip) {
                    UI.setIP(position.ip);
                }
                
                // If position already has a city (from IP geolocation), use it
                let city = position.city;
                if (!city) {
                    city = await API.getCityName(position.lat, position.lon);
                    console.log(`City name resolved via API: ${city}`);
                } else {
                    console.log(`Using city from geolocation source: ${city}`);
                }
                
                Storage.saveLocation(position.lat, position.lon, city, position.country);
                runApp(position.lat, position.lon, city, position.country);
            } catch (error) {
                console.error('Geolocation/city lookup failed:', error);
                UI.setStatus(I18n.t('status.defaultLocation', error.message));
                console.log(`Falling back to default: Ottawa (${Geo.DEFAULT_LAT}, ${Geo.DEFAULT_LON})`);
                runApp(Geo.DEFAULT_LAT, Geo.DEFAULT_LON, Geo.DEFAULT_CITY);
            }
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
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = resolve;
            script.onerror = reject;
            document.body.appendChild(script);
        });
    }

    /**
     * Dynamically load a CSS file
     */
    function loadCSS(href) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        document.head.appendChild(link);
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
        
        container.innerHTML = ''; // Clear existing

        // Define available sections with weights (higher = more likely)
        const availableSections = [
            {
                id: 'education-section',
                weight: 1.0,
                script: 'modules/education.js',
                init: () => Education.render('education-section')
            },
            {
                id: 'stripes-section',
                weight: 0.5, // Lower weight due to heavy API call
                script: 'modules/stripes.js',
                css: 'modules/stripes.css',
                init: () => Stripes.render('stripes-section', lat, lon)
            },
            {
                id: 'carbon-section',
                weight: 1.0,
                script: 'modules/carbon.js',
                init: () => Carbon.render('carbon-section')
            },
            {
                id: 'carbon-live-section',
                weight: 1.0,
                script: 'modules/carbon_live.js',
                init: () => CarbonLive.render('carbon-live-section')
            },
            {
                id: 'warming-section',
                weight: 1.0,
                script: 'modules/warming.js',
                init: () => Warming.render('warming-section')
            },
            {
                id: 'emissions-section',
                weight: 1.0,
                script: 'modules/emissions.js',
                init: () => Emissions.render('emissions-section')
            },
            {
                id: 'rss-section',
                weight: 1.0,
                script: 'modules/rss.js',
                init: () => RSS.render('rss-section')
            },
            {
                id: 'cat-section',
                weight: 1.0,
                script: 'modules/cat.js',
                init: () => CAT.render('cat-section', country)
            }
        ];

        // Check for URL override
        const params = new URLSearchParams(window.location.search);
        const blocksParam = params.get('blocks');
        
        let selectedSection = null;

        if (blocksParam) {
            // URL Override Mode - Pick the first valid one
            const requestedId = blocksParam.split(',')[0].trim().toLowerCase();
            selectedSection = availableSections.find(s => 
                s.id.replace('-section', '') === requestedId || s.id === requestedId
            );
        } else {
            // Weighted Random Selection
            // 1. Filter out sections based on probability (if weight < 1)
            // 2. Pick one from the remaining
            
            // Algorithm:
            // Calculate total weight of all candidates
            // Pick random number between 0 and total
            // Find corresponding section
            
            const totalWeight = availableSections.reduce((sum, s) => sum + s.weight, 0);
            let random = Math.random() * totalWeight;
            
            for (const section of availableSections) {
                if (random < section.weight) {
                    selectedSection = section;
                    break;
                }
                random -= section.weight;
            }
        }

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
                // Initialize
                if (selectedSection.init) {
                    selectedSection.init();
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
                detail.style.cssText = 'font-size: 0.8rem; color: #cc6666;';
                detail.textContent = errorMsg;
                p.appendChild(detail);
                sectionEl.appendChild(p);
            }
        }
    }

    /**
     * Main application flow
     */
    async function runApp(lat, lon, city, country) {
        // Parse scenario/debug overrides from URL
        const overrides = Scenario.parseOverrides(window.location.search);
        const simulation = Scenario.isSimulation(overrides);
        
        // Show the simulation/invalid-override badge whenever needed.
        const badgeInfo = Scenario.getScenarioModeBadge(overrides);
        if (badgeInfo) {
            UI.showScenarioBadge(badgeInfo);
        }

        UI.setLocation(city);
        const loadingMsg = I18n.t('status.loadingWeather', city);
        UI.setStatus(loadingMsg);
        UI.announce(loadingMsg);

        // Render random sections
        await renderRandomSections(lat, lon, country);

        // Update URL with current location and language
        Storage.updateUrl(lat, lon, city);
        
        // Update storage display
        updateStorageDisplay();

        const config = Geo.getModelConfig(lat, lon);
        currentConfig = { ...config, lat, lon, city };

        // Update UI with model info
        UI.setModelLabels(config.nameA, config.nameB, config.colorA, config.colorB);

        // Set official link(s)
        const links = Geo.getOfficialLinks(lat, lon, config.isCanada, city);
        UI.setOfficialLinks(links);

        // Fetch current conditions first (for immediate display)
        try {
            const currentData = await API.fetchCurrentWeather(lat, lon);
            if (currentData) {
                UI.renderCurrentConditions(currentData, config.nameA, config.nameB, config.units, config.isCanada);
            }
        } catch (currentError) {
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

        // Fetch forecast data
        try {
            let forecastData = await API.fetchForecast(lat, lon, config.modelA, config.modelB, config.isCanada);
            
            // Apply validated simulation overrides only. They are labelled and
            // never enter saved history or verification.
            if (simulation) {
                forecastData = Scenario.applyOverrides(forecastData, overrides, config);
            }
            
            const todayData = renderForecast(forecastData, config);
            if (!simulation) {
                saveForecastForHistory(forecastData, config, lat, lon, city, country);
                try {
                    await Battles.verifyEligibleDays();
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
                if (normals && !normals.rateLimited) {
                    // Calculate average of today's forecast from both models
                    const todayHigh = (todayData.tempMaxA + todayData.tempMaxB) / 2;
                    const todayLow = (todayData.tempMinA + todayData.tempMinB) / 2;
                    
                    UI.renderHistoricalNormals(normals, todayHigh, todayLow);
                }
            } catch (histError) {
                console.warn('Could not fetch historical normals:', histError);
                // Don't show error to user - this is an enhancement feature
            }
        } catch (error) {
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

        // Show verified comparisons, or a clear empty state on first visit.
        try {
            await UI.renderBattleHistory();
            const summary = Battles.getSummary();
            if (summary.latest) UI.renderRealityCheck(summary.latest);
        } catch (battleError) {
            console.warn('Could not display battle history:', battleError);
        }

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
    function renderForecast(data, config) {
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

        const loadedMsg = I18n.t('status.weatherLoaded');
        UI.setStatus(loadedMsg);
        UI.announce(loadedMsg + " for " + config.city);
        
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
     * Reset application state
     */
    function reset() {
        Storage.clearAll();
        location.reload();
    }

    /**
     * Refresh location by clearing saved location and re-detecting
     */
    async function refreshLocation() {
        UI.setStatus(I18n.t('status.loadingWeather'));
        Storage.removeLocation(); // Clear saved location
        
        try {
            const position = await Geo.getCurrentPosition();
            console.log(`New location detected: (${position.lat}, ${position.lon})`);
            UI.setStatus(I18n.t('status.weatherLoaded'));
            
            // Display IP address if available
            if (position.ip) {
                UI.setIP(position.ip);
            }
            
            // Get city name
            let city = position.city;
            if (!city) {
                city = await API.getCityName(position.lat, position.lon);
                console.log(`City name resolved: ${city}`);
            } else {
                console.log(`Using city from geolocation source: ${city}`);
            }
            
            Storage.saveLocation(position.lat, position.lon, city);

            // Update URL to reflect new location and preserve language
            const lang = I18n.getCurrentLanguage();
            Storage.updateUrl(position.lat, position.lon, city, lang);

            // Re-run app for new location
            runApp(position.lat, position.lon, city);
        } catch (error) {
            console.error('Location refresh failed:', error);
            UI.setStatus(`Location refresh failed: ${error.message}`);
            alert(`Could not detect new location: ${error.message}`);
        }
    }

    /**
     * Toggle between English and French
     */
    function toggleLanguage() {
        console.log('toggleLanguage called');
        const currentLang = I18n.getCurrentLanguage();
        console.log(`Current language before toggle: ${currentLang}`);
        const newLang = currentLang === 'en' ? 'fr' : 'en';
        I18n.setLanguage(newLang);
        
        console.log(`Language switched to: ${newLang}`);
        
        // Update UI elements with new language
        UI.updateLanguageToggle();
        UI.updateAllText();
        
        // Update HTML lang attribute
        document.getElementById('html-root').lang = newLang;
        
        // Update all elements with data-i18n attributes
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const key = el.getAttribute('data-i18n');
            const translated = I18n.t(key);
            // Use innerHTML for elements that may contain HTML tags
            if (translated.includes('<')) {
                el.innerHTML = translated;
            } else {
                el.textContent = translated;
            }
        });
        
        // Persist language in URL before reload so shared links keep language
        const savedLoc = Storage.getLocation();
        if (savedLoc && savedLoc.lat && savedLoc.lon && savedLoc.city) {
            Storage.updateUrl(savedLoc.lat, savedLoc.lon, savedLoc.city, newLang);
        } else {
            // If no saved location, still update just the lang param
            Storage.updateUrl(null, null, null, newLang);
        }

        // Refresh page to update all translations including dynamic content
        location.reload();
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

    return {
        init,
        reset,
        refreshLocation,
        toggleLanguage
    };
})();
