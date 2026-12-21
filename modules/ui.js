/**
 * UI Module
 * Handles all DOM manipulations and rendering
 */

const UI = (() => {
    let lastBattleHistoryContext = null;
    let cacheDialogOpener = null;
    const ELEMENTS = {
        location: document.getElementById('location-display'),
        locationSource: document.getElementById('location-source'),
        locationNotice: document.getElementById('location-notice'),
        ipDisplay: document.getElementById('ip-display'),
        storageDisplay: document.getElementById('storage-display'),
        labelA: document.getElementById('label-model-a'),
        valA: document.getElementById('val-model-a'),
        rainA: document.getElementById('rain-model-a'),
        labelB: document.getElementById('label-model-b'),
        valB: document.getElementById('val-model-b'),
        rainB: document.getElementById('rain-model-b'),
        colA: document.getElementById('col-a'),
        colB: document.getElementById('col-b'),
        headA: document.getElementById('head-model-a'),
        headB: document.getElementById('head-model-b'),
        linkPrimary: document.getElementById('link-primary'),
        forecastList: document.getElementById('forecast-list'),
        stripes: document.getElementById('stripes'),
        realityCheck: document.getElementById('reality-check'),
        realityContent: document.getElementById('reality-content'),
        winnerDisplay: document.getElementById('winner-display'),
        scoreboardSection: document.getElementById('scoreboard-section'),
        scoreA: document.getElementById('score-a'),
        scoreB: document.getElementById('score-b'),
        scoreLabelA: document.getElementById('score-label-a'),
        scoreLabelB: document.getElementById('score-label-b'),
        startDate: document.getElementById('start-date'),
        statusLog: document.getElementById('status-log'),
        resetBtn: document.getElementById('reset-btn'),
        lessonIcon: document.getElementById('lesson-icon'),
        lessonTitle: document.getElementById('lesson-title'),
        lessonContent: document.getElementById('lesson-content'),
        lessonCounter: document.getElementById('lesson-counter'),
        lessonCycleBtn: document.getElementById('lesson-cycle-btn'),
        languageToggleBtn: document.getElementById('language-toggle-btn'),
        shareBtn: document.getElementById('share-btn'),
        historySection: document.getElementById('history-section'),
        historyContent: document.getElementById('history-content'),
        citySearchInput: document.getElementById('city-search-input'),
        citySearchResults: document.getElementById('city-search-results'),
        historicalNormalsSection: document.getElementById('historical-normals-section'),
        historicalNormalsContent: document.getElementById('historical-normals-content'),
        srAnnouncer: document.getElementById('sr-announcer'),
        actionsSection: document.getElementById('actions-section'),
        debugSection: document.getElementById('debug-section'),
        scenarioBadge: document.getElementById('scenario-badge')
    };

    let currentLessonIndex = 0;
    let searchTimeout = null;
    let searchSequence = 0;

    /**
     * Small DOM helper. All dynamic values are written with textContent or
     * setAttribute so untrusted URL/API/storage text can never become markup.
     */
    function makeElement(tag, options = {}) {
        const el = document.createElement(tag);
        if (options.className) el.className = options.className;
        if (options.text !== undefined && options.text !== null) el.textContent = String(options.text);
        if (options.attrs) {
            for (const [name, value] of Object.entries(options.attrs)) {
                if (value !== null && value !== undefined) el.setAttribute(name, String(value));
            }
        }
        if (options.style) Object.assign(el.style, options.style);
        if (options.children) {
            for (const child of options.children) {
                if (child === null || child === undefined) continue;
                el.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
            }
        }
        return el;
    }

    function formatMetricValue(value, unit = null, digits = 1) {
        if (!Number.isFinite(value)) return 'Not scored';
        if (unit && typeof Units !== 'undefined') return Units.formatMetricValue(value, unit, digits);
        return value.toFixed(digits);
    }

    function formatMetricDifference(value, unit, digits = 1) {
        if (!Number.isFinite(value)) return 'Not scored';
        if (unit && typeof Units !== 'undefined') return Units.formatMetricDifference(value, unit, digits);
        return value.toFixed(digits);
    }

    function displayMetricUnit(unit) {
        if (typeof Units !== 'undefined') {
            if (unit === '°C') return Units.isUS() ? '°F' : '°C';
            if (unit === 'mm') return Units.isUS() ? 'in' : 'mm';
        }
        return unit;
    }

    function buildVerificationDayDetails(result) {
        const wrap = makeElement('div', { className: 'verification-day' });
        const leadText = Number.isFinite(result.leadDays)
            ? `Lead time: ${result.leadDays} day${result.leadDays === 1 ? '' : 's'}.`
            : 'Lead time: not available.';
        wrap.appendChild(makeElement('p', {
            text: `Forecast saved ${result.savedDate}; collected ${result.collectedAt || 'unknown'}. ${leadText}`
        }));
        wrap.appendChild(makeElement('p', {
            text: `Model A: ${result.models.A.name} (${result.models.A.id}). Model B: ${result.models.B.name} (${result.models.B.id}).`
        }));
        for (const slot of ['A', 'B']) {
            const entries = result.models[slot].provenance || {};
            const fallback = [];
            const unknown = [];
            for (const [field, entry] of Object.entries(entries)) {
                if (!entry || typeof entry !== 'object') continue;
                const isFallback = entry.kind === 'fallback' || (entry.kind === 'provider-derived' && entry.fallbackModelId);
                if (isFallback) fallback.push(`${field} from ${entry.actualSourceModelId || entry.fallbackModelId || 'unknown source'}`);
                else if (entry.kind === 'unknown') unknown.push(field);
            }
            if (fallback.length || unknown.length) {
                const parts = [];
                if (fallback.length) parts.push(`Fallback source: ${fallback.join(', ')}.`);
                if (unknown.length) parts.push(`Source unknown for ${unknown.join(', ')}.`);
                wrap.appendChild(makeElement('p', { text: `${result.models[slot].name}: ${parts.join(' ')}` }));
            }
        }

        const table = makeElement('table', { className: 'forecast-table' });
        table.appendChild(makeElement('caption', {
            text: `Verified forecast for ${result.date}: forecasts, observation and absolute error by metric`
        }));
        const thead = makeElement('thead');
        const headerRow = makeElement('tr');
        for (const [label, scope] of [
            ['Measure', 'col'],
            ['Observed', 'col'],
            [`${result.models.A.name} forecast`, 'col'],
            [`${result.models.A.name} error`, 'col'],
            [`${result.models.B.name} forecast`, 'col'],
            [`${result.models.B.name} error`, 'col'],
            ['Smaller absolute error', 'col']
        ]) {
            headerRow.appendChild(makeElement('th', { text: label, attrs: { scope } }));
        }
        thead.appendChild(headerRow);
        table.appendChild(thead);

        const tbody = makeElement('tbody');
        for (const key of ['tempMax', 'tempMin', 'precipAmount']) {
            const metric = result.metrics[key];
            if (!metric) continue;
            const row = makeElement('tr');
            row.appendChild(makeElement('th', {
                text: `${metric.label} (${displayMetricUnit(metric.unit)})`,
                attrs: { scope: 'row' }
            }));
            row.appendChild(makeElement('td', { text: formatMetricValue(metric.actual, metric.unit) }));
            row.appendChild(makeElement('td', { text: formatMetricValue(metric.predictions.A, metric.unit) }));
            row.appendChild(makeElement('td', { text: formatMetricDifference(metric.errors.A, metric.unit) }));
            row.appendChild(makeElement('td', { text: formatMetricValue(metric.predictions.B, metric.unit) }));
            row.appendChild(makeElement('td', { text: formatMetricDifference(metric.errors.B, metric.unit) }));
            let closerText = 'Not compared';
            if (metric.closer === 'A') closerText = result.models.A.name;
            else if (metric.closer === 'B') closerText = result.models.B.name;
            else if (metric.closer === 'tie') closerText = 'Equal error';
            row.appendChild(makeElement('td', { text: closerText }));
            tbody.appendChild(row);
        }
        table.appendChild(tbody);
        wrap.appendChild(table);

        wrap.appendChild(makeElement('p', {
            text: `Errors are absolute differences in the displayed metric unit (temperature in ${displayMetricUnit('°C')}, precipitation amount in ${displayMetricUnit('mm')}). “Not scored” means a prediction or observation was missing or invalid — it is not zero error. Only days with a valid value for both models are compared; a missing value is never treated as a loss.`
        }));

        const probA = Number.isFinite(result.probability?.A) ? `${result.probability.A}%` : 'not available';
        const probB = Number.isFinite(result.probability?.B) ? `${result.probability.B}%` : 'not available';
        wrap.appendChild(makeElement('p', {
            text: `Precipitation probability (maximum hourly value for the day, not a whole-day probability): ${result.models.A.name} ${probA}; ${result.models.B.name} ${probB}. Not scored. ${result.probability?.semantics || ''}`
        }));

        const source = result.observation?.source;
        if (source) {
            wrap.appendChild(makeElement('p', {
                text: `Observation source: ${source.provider || 'Unknown source'} — ${source.dataKind || 'historical data'}. Retrieved ${source.fetchedAt || 'at an unknown time'}. This is an estimate, not a direct station observation.`
            }));
        }
        wrap.appendChild(makeElement('p', {
            text: 'A single comparison is an example. It does not show overall model superiority or calibration.'
        }));
        return wrap;
    }

    return {
        /**
         * Announce message to screen readers
         */
        announce(message) {
            if (ELEMENTS.srAnnouncer) {
                ELEMENTS.srAnnouncer.textContent = message;
                // Clear it after a delay so the same message can be announced again if needed
                setTimeout(() => {
                    ELEMENTS.srAnnouncer.textContent = '';
                }, 3000);
            }
        },

        /**
         * Debug banner for almanac gating and status
         */
        renderDebugBanner(info) {
            const banner = document.createElement('div');
            banner.style.position = 'fixed';
            banner.style.bottom = '40px';
            banner.style.right = '10px';
            banner.style.background = 'rgba(0,0,0,0.6)';
            banner.style.color = '#fff';
            banner.style.padding = '6px 8px';
            banner.style.borderRadius = '6px';
            banner.style.fontSize = '0.75rem';
            banner.style.zIndex = '9999';
            const stText = info.station ? `${info.station.prov}:${info.station.name}${info.station.distanceKm ? ' ('+info.station.distanceKm+'km)' : ''}` : 'none';
            const locText = info.city ? `${info.city}` : 'unknown-city';
            const provText = info.provCode || '—';
            const coordsText = (info.lat != null && info.lon != null) ? `${Number(info.lat).toFixed(2)},${Number(info.lon).toFixed(2)}` : '?,?';
            banner.textContent = `CA:${info.isCanada ? 'Y' : 'N'} | LOC:${locText} [${coordsText}] | PROV:${provText} | ST:${stText} | AL:${info.almanac ? 'ok' : (info.almanacError || 'none')}`;
            document.body.appendChild(banner);
        },
        /**
         * Render ECCC Almanac card
         */
        renderECCCAlmanac(data, station) {
            if (!ELEMENTS.historicalNormalsSection || !ELEMENTS.historicalNormalsContent) return;
            const container = document.createElement('div');
            container.style.marginTop = '10px';
            container.style.padding = '10px';
            container.style.border = '1px solid #eee';
            container.style.borderRadius = '6px';
            const title = document.createElement('div');
            title.style.fontWeight = '600';
            title.style.marginBottom = '6px';
            title.textContent = I18n.t('ui.ecccAlmanacTitle');
            const stationEl = document.createElement('div');
            stationEl.style.fontSize = '0.85rem';
            stationEl.style.color = 'var(--subtext)';
            stationEl.textContent = `${station.name} (${station.prov})`;
            // Only render grid if we have almanac data
            let grid = null;
            if (data) {
                grid = document.createElement('div');
                grid.style.display = 'grid';
                grid.style.gridTemplateColumns = '1fr 1fr';
                grid.style.gap = '8px 12px';
                const avgHigh = document.createElement('div');
                avgHigh.textContent = `${I18n.t('ui.avgHigh')}: ${isNaN(data.avgHigh) ? '—' : Units.formatTemp(data.avgHigh)}`;
                const avgLow = document.createElement('div');
                avgLow.textContent = `${I18n.t('ui.avgLow')}: ${isNaN(data.avgLow) ? '—' : Units.formatTemp(data.avgLow)}`;
                const recHigh = document.createElement('div');
                recHigh.textContent = `${I18n.t('ui.recordHigh')}: ${isNaN(data.recHigh) ? '—' : Units.formatTemp(data.recHigh)}`;
                const recLow = document.createElement('div');
                recLow.textContent = `${I18n.t('ui.recordLow')}: ${isNaN(data.recLow) ? '—' : Units.formatTemp(data.recLow)}`;
                grid.appendChild(avgHigh);
                grid.appendChild(avgLow);
                grid.appendChild(recHigh);
                grid.appendChild(recLow);
            }
            const link = document.createElement('a');
            link.href = 'https://climate.weather.gc.ca/climate_data/almanac_selection_e.html';
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.style.fontSize = '0.8rem';
            link.style.color = 'var(--highlight)';
            link.textContent = I18n.t('ui.sourceECCC');
            // Add direct links to today's station data pages when station id is available
            const today = new Date();
            const y = today.getFullYear();
            const m = String(today.getMonth() + 1).padStart(2, '0');
            const d = String(today.getDate()).padStart(2, '0');
            const linkWrap = document.createElement('div');
            linkWrap.style.marginTop = '6px';
            linkWrap.style.display = 'flex';
            linkWrap.style.gap = '10px';
            const histLink = document.createElement('a');
            histLink.target = '_blank';
            histLink.rel = 'noopener noreferrer';
            histLink.style.fontSize = '0.8rem';
            histLink.style.color = 'var(--highlight)';
            histLink.textContent = I18n.t('ui.ecccHistoricalLink') || 'ECCC Historical Data (Today)';
            const almLink = document.createElement('a');
            almLink.target = '_blank';
            almLink.rel = 'noopener noreferrer';
            almLink.style.fontSize = '0.8rem';
            almLink.style.color = 'var(--highlight)';
            almLink.textContent = I18n.t('ui.ecccAlmanacLink') || 'ECCC Almanac';
            // Build URLs with stationId and date params when possible
            if (station && station.id) {
                // Common patterns used by ECCC; if parameters change, links still land on base page
                histLink.href = `https://climate.weather.gc.ca/historical_data/search_historic_data_e.html?stationID=${station.id}&year=${y}&month=${m}&day=${d}`;
                almLink.href = `https://climate.weather.gc.ca/climate_data/almanac_selection_e.html?stationID=${station.id}&year=${y}&month=${m}&day=${d}`;
            } else {
                histLink.href = 'https://climate.weather.gc.ca/historical_data/search_historic_data_e.html';
                almLink.href = 'https://climate.weather.gc.ca/climate_data/almanac_selection_e.html';
            }
            linkWrap.appendChild(histLink);
            linkWrap.appendChild(almLink);
            container.appendChild(title);
            container.appendChild(stationEl);
            if (grid) container.appendChild(grid);
            container.appendChild(link);
            container.appendChild(linkWrap);
            ELEMENTS.historicalNormalsContent.appendChild(container);
        },

        // GDACS integration removed.
        /**
         * Update location display
         */
        setLocation(city) {
            ELEMENTS.location.innerText = city || 'Location';
        },

        /** Show how the location was chosen (shared link, manual city, device, IP, example). */
        setLocationSource(label, selection) {
            if (!ELEMENTS.locationSource) return;
            ELEMENTS.locationSource.textContent = label || '';
            if (selection && selection.timezone) ELEMENTS.locationSource.title = 'Timezone: ' + selection.timezone;
            else ELEMENTS.locationSource.removeAttribute('title');
        },

        /** Show or hide a visible freshness/staleness message for displayed data. */
        setDataFreshness(text) {
            const el = document.getElementById('data-freshness');
            if (!el) return;
            el.textContent = text || '';
            el.hidden = !text;
        },

        /** Persistent, accessible notice for invalid URLs, privacy and storage issues. */
        setLocationNotice(text) {
            if (!ELEMENTS.locationNotice) return;
            const message = text ? String(text) : '';
            ELEMENTS.locationNotice.textContent = message;
            ELEMENTS.locationNotice.hidden = message.length === 0;
        },

        /**
         * Display IP address
         */
        setIP(ip) {
            ELEMENTS.ipDisplay.innerText = ip || '—';
            this.updateDebugInfoVisibility();
        },

        /**
         * Display storage information
         */
        setStorageInfo(hasLocation, hasHistory, hasScoreboard, historyCount = 0) {
            const items = [];
            if (hasLocation) items.push('Location');
            if (hasHistory) {
                items.push(historyCount > 1 ? `History (${historyCount} days)` : 'History');
            }
            if (hasScoreboard) items.push('Scores');
            
            const text = items.length > 0 ? items.join(', ') : 'Empty';
            ELEMENTS.storageDisplay.innerText = text;
            this.updateDebugInfoVisibility();
        },

        /**
         * Hide debug info if nothing to display
         */
        updateDebugInfoVisibility() {
            const debugInfo = document.querySelector('.debug-info');
            if (!debugInfo) return;
            
            const ipText = ELEMENTS.ipDisplay.innerText;
            const storageText = ELEMENTS.storageDisplay.innerText;
            
            // Hide if both are empty or just dashes
            if ((ipText === '—' || !ipText) && (storageText === 'Empty' || !storageText)) {
                debugInfo.style.display = 'none';
            } else {
                debugInfo.style.display = '';
            }
        },

        /**
         * Update model labels and colors
         */
        setModelLabels(nameA, nameB, colorA, colorB) {
            ELEMENTS.labelA.innerText = nameA;
            ELEMENTS.labelB.innerText = nameB;
            ELEMENTS.headA.innerText = nameA;
            ELEMENTS.headB.innerText = nameB;
            ELEMENTS.scoreLabelA.innerText = nameA;
            ELEMENTS.scoreLabelB.innerText = nameB;
            ELEMENTS.colA.style.color = colorA;
            ELEMENTS.colB.style.color = colorB;
        },

        /**
         * Render today's forecast with uncertainty context
         */
        renderToday(data) {
            // Weather icons
            const iconA = Calculations.getWeatherIcon(data.codeA);
            const iconB = Calculations.getWeatherIcon(data.codeB);
            const descA = Calculations.getWeatherDescription(data.codeA);
            const descB = Calculations.getWeatherDescription(data.codeB);

            // Temperature with weather icon (DOM methods; API values are text)
            const renderTemperature = (element, icon, tempMax, tempMin) => {
                element.textContent = '';
                element.appendChild(document.createTextNode(`${icon} ${Calculations.formatTemp(tempMax)}`));
                element.appendChild(makeElement('span', {
                    text: `/${Calculations.formatTemp(tempMin)}`,
                    style: { fontSize: '0.7em', color: 'var(--subtext)' }
                }));
            };
            renderTemperature(ELEMENTS.valA, iconA, data.tempMaxA, data.tempMinA);
            renderTemperature(ELEMENTS.valB, iconB, data.tempMaxB, data.tempMinB);
            
            // Rain probability
            ELEMENTS.rainA.innerText = Calculations.formatRain(data.probA);
            ELEMENTS.rainB.innerText = Calculations.formatRain(data.probB);

            // Add tooltips for today's probabilities
            if (ELEMENTS.rainA) {
                ELEMENTS.rainA.title = Calculations.getProbabilityTooltip(data.probA);
                ELEMENTS.rainA.style.cursor = 'help';
            }
            if (ELEMENTS.rainB) {
                ELEMENTS.rainB.title = Calculations.getProbabilityTooltip(data.probB);
                ELEMENTS.rainB.style.cursor = 'help';
            }

            // Add weather details below temps (precipitation, snow, wind)
            const detailsA = this.formatWeatherDetails(data.snowA, data.windA, data.gustA, data.precipAmountA);
            const detailsB = this.formatWeatherDetails(data.snowB, data.windB, data.gustB, data.precipAmountB);

            if (detailsA) {
                ELEMENTS.valA.appendChild(makeElement('div', {
                    text: detailsA,
                    style: { fontSize: '0.75rem', color: 'var(--subtext)', marginTop: '4px' }
                }));
            }
            if (detailsB) {
                ELEMENTS.valB.appendChild(makeElement('div', {
                    text: detailsB,
                    style: { fontSize: '0.75rem', color: 'var(--subtext)', marginTop: '4px' }
                }));
            }

            // Check for extreme weather warnings
            const extremeA = Calculations.getExtremeWeatherBadge(data.tempMaxA, data.tempMinA, data.windA, data.gustA, data.snowA);
            const extremeB = Calculations.getExtremeWeatherBadge(data.tempMaxB, data.tempMinB, data.windB, data.gustB, data.snowB);
            
            if (extremeA || extremeB) {
                const warningMsg = extremeA || extremeB;
                this.setStatus(`⚠️ ${warningMsg}`, 'warning');
            }

            // Calculate and display model spread for today if notable
            const tempDiff = Calculations.calculateDisagreement(data.tempMaxA, data.tempMaxB);
            const rainDiff = Calculations.calculateDisagreement(data.probA, data.probB);
            const uncertaintyLevel = Calculations.getUncertaintyLevel(tempDiff, rainDiff);
            const modelAName = (ELEMENTS.labelA && ELEMENTS.labelA.textContent.trim()) || 'Model A';
            const modelBName = (ELEMENTS.labelB && ELEMENTS.labelB.textContent.trim()) || 'Model B';
            
            if ((uncertaintyLevel === 'high' || uncertaintyLevel === 'medium') && !extremeA && !extremeB) {
                const disagreementMsg = Calculations.getDisagreementTooltip(tempDiff, rainDiff, {
                    modelAName, modelBName, horizon: 'today'
                });
                this.setStatus(`${Calculations.getUncertaintyLabel(uncertaintyLevel)} today: ${disagreementMsg}`);
            } else if (tempDiff === null || rainDiff === null) {
                this.setStatus("Today's model comparison is only partly comparable because at least one model value is missing.");
            }
        },

        /**
         * Render the 7-day table with text-labelled model spread and explicit
         * precipitation-probability semantics. All values are numeric from the
         * API; text is inserted with DOM methods rather than HTML strings.
         */
        renderSevenDay(dailyData, modelA, modelB, provenance = null) {
            const times = Array.isArray(dailyData?.time) ? dailyData.time : [];
            const caption = document.getElementById('seven-day-caption');
            if (caption && typeof Units !== 'undefined') {
                const collectedAt = provenance && provenance.collectedAt ? new Date(provenance.collectedAt) : null;
                const collectedText = collectedAt && Number.isFinite(collectedAt.getTime())
                    ? ` Data collected ${collectedAt.toLocaleString()}.` : '';
                caption.textContent = `Seven-day model comparison. The percentage is the maximum hourly precipitation probability for that local day, not a whole-day chance of precipitation; that probability is provider-derived from ensemble members, not a deterministic model value. Temperatures are in ${Units.label('temperature')}; precipitation amounts in ${Units.label('precip')}; snowfall in ${Units.label('snow')}.${collectedText}`;
            }
            const nameA = (ELEMENTS.labelA && ELEMENTS.labelA.textContent.trim()) || modelA;
            const nameB = (ELEMENTS.labelB && ELEMENTS.labelB.textContent.trim()) || modelB;
            const provenanceByModel = provenance && provenance.byModel ? provenance.byModel : {};
            const container = ELEMENTS.forecastList;
            if (!container) return;
            container.textContent = '';

            const fieldLabels = {
                tempMax: 'max temperature', tempMin: 'min temperature',
                precipProbabilityMax: 'hourly precipitation probability',
                precipAmount: 'precipitation amount', snowAmount: 'snowfall',
                windSpeedMax: 'wind speed', windGustsMax: 'wind gusts', weatherCode: 'weather code'
            };
            const numberOrNull = value =>
                (typeof value === 'number' && Number.isFinite(value)) ? value : null;

            times.forEach((dateStr, index) => {
                const get = (model, field) => numberOrNull(Calculations.getSafeData(dailyData, model, field, index));
                const maxA = get(modelA, 'temperature_2m_max');
                const minA = get(modelA, 'temperature_2m_min');
                const probA = get(modelA, 'precipitation_probability_max');
                const amountA = get(modelA, 'precipitation_sum');
                const snowA = get(modelA, 'snowfall_sum');
                const windA = get(modelA, 'windspeed_10m_max');
                const gustA = get(modelA, 'windgusts_10m_max');
                const codeA = get(modelA, 'weather_code');

                const maxB = get(modelB, 'temperature_2m_max');
                const minB = get(modelB, 'temperature_2m_min');
                const probB = get(modelB, 'precipitation_probability_max');
                const amountB = get(modelB, 'precipitation_sum');
                const snowB = get(modelB, 'snowfall_sum');
                const windB = get(modelB, 'windspeed_10m_max');
                const gustB = get(modelB, 'windgusts_10m_max');
                const codeB = get(modelB, 'weather_code');

                const dayName = Calculations.getDayName(dateStr, index === 0);
                const tempDiff = Calculations.calculateDisagreement(maxA, maxB);
                const rainDiff = Calculations.calculateDisagreement(probA, probB);
                const uncertaintyLevel = Calculations.getUncertaintyLevel(tempDiff, rainDiff);
                const disagreementTooltip = Calculations.getDisagreementTooltip(tempDiff, rainDiff, {
                    modelAName: nameA,
                    modelBName: nameB,
                    horizon: index === 0 ? 'today' : `day +${index}`
                });

                const tr = document.createElement('tr');
                const dayCell = document.createElement('td');
                dayCell.className = 'col-day';
                dayCell.appendChild(document.createTextNode(dayName));

                if (uncertaintyLevel === 'high' || uncertaintyLevel === 'medium') {
                    dayCell.appendChild(makeElement('span', {
                        className: 'uncertainty-badge',
                        text: `${Calculations.getUncertaintyIcon(uncertaintyLevel)} ${Calculations.getUncertaintyLabel(uncertaintyLevel)}`,
                        attrs: { title: disagreementTooltip },
                        style: { cursor: 'help', marginLeft: '4px' }
                    }));
                } else if (uncertaintyLevel === 'unknown') {
                    dayCell.appendChild(makeElement('span', {
                        className: 'uncertainty-badge',
                        text: 'not comparable — missing data',
                        attrs: { title: disagreementTooltip },
                        style: { cursor: 'help', marginLeft: '4px' }
                    }));
                } else if (tempDiff === null || rainDiff === null) {
                    dayCell.appendChild(makeElement('span', {
                        className: 'uncertainty-badge',
                        text: 'partly comparable — missing data',
                        attrs: { title: disagreementTooltip },
                        style: { cursor: 'help', marginLeft: '4px' }
                    }));
                }
                if (uncertaintyLevel !== 'low') {
                    // Give screen-reader users the same numeric detail that
                    // pointer users see in the title tooltip.
                    dayCell.appendChild(makeElement('span', {
                        className: 'sr-only',
                        text: ' ' + disagreementTooltip
                    }));
                }

                const extremeA = Calculations.getExtremeWeatherBadge(maxA, minA, windA, gustA, snowA);
                const extremeB = Calculations.getExtremeWeatherBadge(maxB, minB, windB, gustB, snowB);
                const extremeText = [extremeA, extremeB].filter(Boolean).join(' • ');
                if (extremeText) {
                    dayCell.appendChild(makeElement('div', {
                        text: extremeText,
                        attrs: { title: 'Risky Weather illustrative threshold, not an official weather alert.' },
                        style: { color: 'var(--accent)', fontSize: '0.75rem', fontWeight: 'bold', marginTop: '2px' }
                    }));
                }

                const sourceNoteFor = modelId => {
                    const dayEntries = provenanceByModel[modelId] && provenanceByModel[modelId][dateStr];
                    if (!dayEntries) return '';
                    const fallback = [];
                    const unknown = [];
                    const sourceIds = new Set();
                    for (const [field, entry] of Object.entries(dayEntries)) {
                        if (!entry || typeof entry !== 'object') continue;
                        const isFallback = entry.kind === 'fallback' || (entry.kind === 'provider-derived' && entry.fallbackModelId);
                        if (isFallback) {
                            fallback.push(fieldLabels[field] || field);
                            if (entry.actualSourceModelId) sourceIds.add(entry.actualSourceModelId);
                            else if (entry.fallbackModelId) sourceIds.add(entry.fallbackModelId);
                        } else if (entry.kind === 'unknown') {
                            unknown.push(fieldLabels[field] || field);
                        }
                    }
                    const parts = [];
                    if (fallback.length) {
                        const source = Array.from(sourceIds).map(id => typeof ModelRegistry !== 'undefined' ? ModelRegistry.nameFor(id) : id).join(', ');
                        parts.push(`${source || 'Fallback source'} fallback for ${fallback.join(', ')}.`);
                    }
                    if (unknown.length) parts.push(`Source unknown for ${unknown.join(', ')}.`);
                    return parts.join(' ');
                };

                const buildModelCell = (icon, probability, maxTemp, minTemp, details, probabilityTip, sourceNote = '') => {
                    const td = document.createElement('td');
                    td.title = probabilityTip;
                    td.style.cursor = 'help';
                    const main = makeElement('div');
                    main.appendChild(document.createTextNode(`${icon} `));
                    main.appendChild(makeElement('span', {
                        className: `rain-pill ${Calculations.getRainPillClass(probability)}`,
                        text: probability === null ? '-' : `${probability}%`
                    }));
                    main.appendChild(document.createTextNode(' '));
                    main.appendChild(makeElement('span', {
                        className: 'temp-val',
                        text: `${Calculations.formatTemp(maxTemp)}/${Calculations.formatTemp(minTemp)}`
                    }));
                    td.appendChild(main);
                    if (details) {
                        td.appendChild(makeElement('div', {
                            text: details,
                            style: { fontSize: '0.75rem', color: 'var(--subtext)', marginTop: '2px' }
                        }));
                    }
                    if (sourceNote) {
                        td.appendChild(makeElement('div', {
                            text: sourceNote,
                            style: { fontSize: '0.72rem', color: 'var(--subtext)', marginTop: '2px' }
                        }));
                    }
                    return td;
                };

                const detailsA = this.formatWeatherDetails(snowA, windA, gustA, amountA);
                const detailsB = this.formatWeatherDetails(snowB, windB, gustB, amountB);

                tr.appendChild(dayCell);
                tr.appendChild(buildModelCell(
                    Calculations.getWeatherIcon(codeA), probA, maxA, minA, detailsA,
                    Calculations.getProbabilityTooltip(probA), sourceNoteFor(modelA)
                ));
                tr.appendChild(buildModelCell(
                    Calculations.getWeatherIcon(codeB), probB, maxB, minB, detailsB,
                    Calculations.getProbabilityTooltip(probB), sourceNoteFor(modelB)
                ));
                container.appendChild(tr);
            });
        },

        formatWeatherDetails(snow, wind, gusts, precipAmount = null) {
            const parts = [];
            const snowText = Calculations.formatSnow(snow);
            const windText = Calculations.formatWind(wind, gusts);
            
            if (typeof precipAmount === 'number' && Number.isFinite(precipAmount)) {
                parts.push(`💧 ${Units.formatPrecip(precipAmount)} precipitation`);
            }
            if (snowText) parts.push(`❄️ ${snowText}`);
            if (windText) parts.push(`💨 ${windText}`);
            
            return parts.join(' • ');
        },

        /**
         * Render warming stripes visualization
         */
        renderStripes(annualMeans, baseline) {
            if (!ELEMENTS.stripes) {
                console.warn('Stripes element not found');
                return;
            }
            
            ELEMENTS.stripes.innerHTML = '';

            if (!annualMeans || annualMeans.length === 0) {
                ELEMENTS.stripes.innerHTML = '<div style="text-align: center; color: var(--subtext); padding: 10px;">No historical data available</div>';
                return;
            }

            annualMeans.forEach(item => {
                const delta = item.mean - baseline;
                const stripe = document.createElement('div');
                stripe.className = 'stripe';
                stripe.style.backgroundColor = Calculations.getStripeColor(delta);
                stripe.title = Calculations.getStripeTooltip(item.year, delta);
                ELEMENTS.stripes.appendChild(stripe);
            });
        },

        /**
         * Render the latest verified day using the same normalized metrics as
         * the battle summary. Replaces the old "winner" and scoreboard paths.
         */
        renderRealityCheck(result) {
            if (!ELEMENTS.realityContent || !result) return;
            ELEMENTS.realityContent.textContent = '';
            ELEMENTS.realityContent.appendChild(makeElement('h3', {
                text: `Latest verified forecast: ${result.date}`
            }));
            ELEMENTS.realityContent.appendChild(buildVerificationDayDetails(result));
            if (ELEMENTS.winnerDisplay) ELEMENTS.winnerDisplay.textContent = '';
            ELEMENTS.realityCheck.classList.remove('hidden');
        },

        /**
         * Set link(s) for official weather source
         * Supports multiple links (primary + secondary)
         */
        setOfficialLinks(linksArray) {
            const container = document.getElementById('official-links') || ELEMENTS.linkPrimary?.parentElement;
            if (!container) return;
            
            // Remove existing links
            const existing = container.querySelectorAll('.official-link');
            existing.forEach(link => link.remove());
            
            // Add new links
            linksArray.forEach((link, index) => {
                const a = document.createElement('a');
                a.className = 'official-link';
                a.href = link.href;
                a.target = '_blank';
                a.innerText = link.label + ' →';
                a.style.backgroundColor = link.color;
                a.style.marginTop = index > 0 ? '8px' : '15px';
                a.style.display = 'block';
                container.appendChild(a);
            });
        },

        /**
         * Set primary link (Environment Canada or alternative) - Legacy support
         */
        setPrimaryLink(href, label, backgroundColor) {
            ELEMENTS.linkPrimary.href = href;
            ELEMENTS.linkPrimary.innerText = label + ' \u2192';
            ELEMENTS.linkPrimary.style.backgroundColor = backgroundColor;
            ELEMENTS.linkPrimary.classList.remove('hidden');
        },

        /**
         * Display a lesson with title, icon, and content
         */
        displayLesson(lesson) {
            ELEMENTS.lessonIcon.innerText = lesson.icon;
            ELEMENTS.lessonTitle.innerText = lesson.title;
            ELEMENTS.lessonContent.innerText = lesson.content;
        },

        /**
         * Update lesson counter display
         */
        updateLessonCounter(current, total) {
            ELEMENTS.lessonCounter.innerText = `${current + 1} / ${total}`;
        },

        /**
         * Cycle to next lesson
         */
        nextLesson() {
            const total = Education.getLessonCount();
            currentLessonIndex = (currentLessonIndex + 1) % total;
            const lesson = Education.getLessonByIndex(currentLessonIndex);
            this.displayLesson(lesson);
            this.updateLessonCounter(currentLessonIndex, total);
        },

        /**
         * Initialize education section
         */
        async initEducation() {
            // Load lessons from YAML
            await Education.loadLessons();
            
            const lesson = Education.getRandomLesson();
            currentLessonIndex = 0;
            this.displayLesson(lesson);
            this.updateLessonCounter(0, Education.getLessonCount());
            
            // Set up cycle button
            ELEMENTS.lessonCycleBtn.addEventListener('click', () => this.nextLesson());
        },

        /**
         * Update status log
         */
        setStatus(message) {
            console.log(message);
            ELEMENTS.statusLog.innerText = `Status: ${message}`;
        },

        /**
         * Register reset button handler
         */
        onReset(callback) {
            ELEMENTS.resetBtn.addEventListener('click', callback);
        },

        /**
         * Register refresh location button handler
         */
        onRefreshLocation(callback) {
            const btn = document.getElementById('refresh-location-btn');
            if (btn) btn.addEventListener('click', callback);
        },

        /**
         * Show cache inspector modal
         */
        showCacheInspector(opener = document.activeElement) {
            const modal = document.getElementById('cache-modal');
            const content = document.getElementById('cache-content');
            if (!modal || !content) return;

            const safeParse = raw => {
                try { return raw ? JSON.parse(raw) : null; } catch (error) { return null; }
            };
            const location = typeof Storage.getLocation === 'function'
                ? Storage.getLocation()
                : safeParse(localStorage.getItem('user_loc_v6'));
            const history = typeof Storage.getHistoricalForecasts === 'function' ? Storage.getHistoricalForecasts() : [];
            const verifications = typeof Storage.getVerifications === 'function' ? Storage.getVerifications() : {};
            const storageStatus = typeof Storage.getStorageStatus === 'function' ? Storage.getStorageStatus() : null;
            const description = {
                user_loc_v6: 'Your saved location (city, latitude, longitude)',
                history_v7: 'Up to 31 collection dates per location of normalized forecast snapshots',
                verifications_v7: 'Verification results, keyed by record and valid date',
                app_units: 'Measurement unit preference (auto, metric or US customary)',
                migration_v7: 'Timestamp and note about legacy v6 data migration',
                forecast_cache_v1: 'Last successful forecast/current response per location with retrieval time; shown only after a failed refresh and marked stale',
                provenance_migration_v1: 'One-time provenance migration record',
                history_provenance_quarantine_v1: 'Raw old records with ambiguous date-only provenance, kept for inspection only',
                verifications_provenance_quarantine_v1: 'Verification results derived from quarantined old records; excluded from scoring',
                forecast_cache_provenance_quarantine_v1: 'Old cached forecasts without by-model provenance; excluded from reuse',
                history_v6: 'Legacy v6 forecasts — retained but marked unverified and not scored',
                scoreboard_v6: 'Legacy v6 scoreboard — retained but no longer used or displayed',
                last_scored_date_v6: 'Legacy v6 last-scored date — not used'
            };
            let allKeys = [];
            let approximateBytes = 0;
            try {
                allKeys = Object.keys(localStorage).filter(key =>
                    Object.prototype.hasOwnProperty.call(description, key) ||
                    key.startsWith('riskyWeather:') || key === 'preferred-theme' ||
                    key === 'app_language' || key === 'app_units'
                ).sort();
                allKeys.forEach(key => { approximateBytes += (localStorage.getItem(key) || '').length; });
            } catch (error) {
                allKeys = [];
            }

            content.textContent = '';
            content.style.cssText = 'font-family: monospace; font-size: 0.85rem; line-height: 1.6; color: var(--text);';

            const addHeading = text => content.appendChild(makeElement('h3', {
                text, style: { margin: '16px 0 6px 0', fontFamily: 'inherit', fontSize: '0.95rem' }
            }));
            const addBox = child => content.appendChild(makeElement('div', {
                style: { background: 'var(--card)', padding: '10px', borderRadius: '6px', marginBottom: '10px' },
                children: [child]
            }));

            addHeading('Current location');
            if (location) {
                const lines = [];
                lines.push('City: ' + (location.city || 'Not available'));
                lines.push('Latitude: ' + (location.lat ?? 'Not available'));
                lines.push('Longitude: ' + (location.lon ?? 'Not available'));
                if (location.ip) lines.push('IP: ' + location.ip);
                addBox(makeElement('div', { text: lines.join('\n'), style: { whiteSpace: 'pre-wrap' } }));
            } else {
                addBox(makeElement('div', { text: 'No location saved' }));
            }

            addHeading('Verification status');
            const statusLines = [
                `Normalized forecast snapshots: ${history.filter(record => record && !record.legacy).length}`,
                `Legacy unverified records: ${history.filter(record => record && record.legacy).length}`,
                `Saved verification results: ${Object.keys(verifications).length}`,
                `Provenance-quarantined records: ${history.filter(record => record && record.provenanceQuarantined).length}`,
                `Approximate stored text size: ${approximateBytes} characters (${(approximateBytes / 1024).toFixed(1)} KB)`,
                `Retention: at most 31 collection dates per location and 180 days relative to that location's newest saved date`,
                storageStatus && !storageStatus.persistent
                    ? 'Browser storage is unavailable; values are kept in memory for this visit only.'
                    : 'Browser storage: persistent for this browser'
            ];
            const dates = history.filter(record => record && record.savedDate)
                .map(record => record.savedDate).sort();
            if (dates.length) statusLines.push(`Collection dates: ${dates[0]} to ${dates[dates.length - 1]}`);
            const byLocation = {};
            history.filter(record => record && !record.legacy).forEach(record => {
                const key = record.location?.key || 'unknown';
                if (!byLocation[key]) byLocation[key] = { count: 0, city: record.location?.city || '' };
                byLocation[key].count++;
            });
            Object.entries(byLocation).forEach(([key, info]) => {
                statusLines.push(`Coverage: ${info.city || 'Unnamed location'} (${key}) — ${info.count} snapshot(s)`);
            });
            addBox(makeElement('div', { text: statusLines.join('\n'), style: { whiteSpace: 'pre-wrap' } }));

            const latestRecord = history.find(record => record && !record.legacy && record.forecasts);
            if (latestRecord) {
                addHeading('Latest forecast provenance');
                const provenanceLines = [`Collected: ${latestRecord.collectedAt || 'unknown'}`];
                for (const slot of ['modelA', 'modelB']) {
                    const model = latestRecord.forecasts[slot];
                    if (!model) continue;
                    let fallback = 0;
                    let unknown = 0;
                    let derived = 0;
                    const sources = new Set();
                    for (const day of model.days || []) {
                        for (const entry of Object.values(day.provenance || {})) {
                            if (!entry || typeof entry !== 'object') continue;
                            if (entry.kind === 'fallback') { fallback++; if (entry.actualSourceModelId) sources.add(entry.actualSourceModelId); }
                            else if (entry.kind === 'provider-derived') derived++;
                            else if (entry.kind === 'unknown') unknown++;
                        }
                    }
                    provenanceLines.push(`${model.name || model.id}: ${fallback} fallback value(s)${sources.size ? ' from ' + Array.from(sources).join(', ') : ''}, ${derived} provider-derived probability value(s), ${unknown} unknown-source value(s)`);
                }
                addBox(makeElement('div', { text: provenanceLines.join('\n'), style: { whiteSpace: 'pre-wrap' } }));
            }

            addHeading('All stored app keys');
            if (allKeys.length > 0) {
                const list = makeElement('div');
                allKeys.forEach(key => {
                    list.appendChild(makeElement('div', {
                        text: `• ${key} — ${description[key] || 'App-managed value'}`,
                        style: { marginBottom: '4px' }
                    }));
                });
                addBox(list);
            } else {
                addBox(makeElement('div', { text: 'No app data stored' }));
            }

            addHeading('Raw JSON (location, history and verifications)');
            let rawText = 'No readable JSON';
            try {
                rawText = JSON.stringify({ location, history, verifications }, null, 2);
            } catch (error) {
                rawText = 'Could not serialize stored data: ' + (error.message || 'unknown error');
            }
            const pre = makeElement('pre', {
                text: rawText,
                style: {
                    background: 'var(--card)', padding: '10px', borderRadius: '6px', maxHeight: '200px',
                    overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontFamily: 'monospace',
                    fontSize: '0.8rem', margin: '0 0 10px 0'
                }
            });
            content.appendChild(pre);
            if (!modal.open) cacheDialogOpener = opener && typeof opener.focus === 'function' ? opener : document.activeElement;
            if (typeof modal.showModal === 'function' && !modal.open) {
                modal.showModal();
                const heading = document.getElementById('cache-modal-title');
                if (heading) heading.focus();
            } else if (!modal.open) {
                modal.setAttribute('open', '');
                const heading = document.getElementById('cache-modal-title');
                if (heading) heading.focus();
            }
        },

        /** Clear the latest-verification example after history is erased. */
        clearRealityCheck() {
            if (ELEMENTS.realityContent) ELEMENTS.realityContent.textContent = '';
            if (ELEMENTS.winnerDisplay) ELEMENTS.winnerDisplay.textContent = '';
            if (ELEMENTS.realityCheck) ELEMENTS.realityCheck.classList.add('hidden');
        },

        /**
         * Hide cache inspector modal
         */
        hideCacheInspector() {
            const modal = document.getElementById('cache-modal');
            if (!modal) return;
            if (typeof modal.close === 'function' && modal.open) {
                modal.close();
            } else if (modal.hasAttribute('open')) {
                modal.removeAttribute('open');
                if (cacheDialogOpener && cacheDialogOpener.isConnected) cacheDialogOpener.focus();
                cacheDialogOpener = null;
            }
        },

        /**
         * Register cache inspector button handlers
         */
        onCacheInspector(callback) {
            const viewBtn = document.getElementById('view-cache-btn');
            const closeBtn = document.getElementById('close-cache-btn');
            const modal = document.getElementById('cache-modal');
            
            if (viewBtn) {
                viewBtn.addEventListener('click', () => {
                    this.showCacheInspector(viewBtn);
                    if (callback) callback();
                });
            }
            
            if (closeBtn) {
                closeBtn.addEventListener('click', () => this.hideCacheInspector());
            }
            
            // Native showModal() makes the rest of the document inert and
            // supplies Escape + focus containment. Restore focus explicitly
            // after either a close-button click or native Escape/cancel close.
            if (modal) {
                modal.addEventListener('close', () => {
                    const opener = cacheDialogOpener;
                    cacheDialogOpener = null;
                    if (opener && opener.isConnected) opener.focus();
                    else if (viewBtn && viewBtn.isConnected) viewBtn.focus();
                });
                modal.addEventListener('click', (e) => {
                    if (e.target === modal) this.hideCacheInspector();
                });
                modal.addEventListener('keydown', (e) => {
                    if (e.key !== 'Tab' || !modal.open) return;
                    const focusable = Array.from(modal.querySelectorAll(
                        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
                    )).filter(element => element.getClientRects().length > 0);
                    if (!focusable.length) { e.preventDefault(); return; }
                    const first = focusable[0];
                    const last = focusable[focusable.length - 1];
                    const active = document.activeElement;
                    if (!focusable.includes(active)) {
                        e.preventDefault();
                        (e.shiftKey ? last : first).focus();
                    } else if (e.shiftKey && active === first) {
                        e.preventDefault();
                        last.focus();
                    } else if (!e.shiftKey && active === last) {
                        e.preventDefault();
                        first.focus();
                    }
                });
            }
        },

        /**
         * Update language toggle button text
         */
        updateLanguageToggle(hide = false) {
            const btn = ELEMENTS.languageToggleBtn;
            if (!btn) {
                console.warn('Language toggle button element not found');
                return;
            }
            if (hide) {
                btn.style.display = 'none';
                return;
            }
            const currentLang = I18n.getCurrentLanguage();
            const nextLang = currentLang === 'en' ? 'fr' : 'en';
            const nextLangName = I18n.getLanguageName(nextLang);
            const buttonText = I18n.t('ui.toggleLanguage', nextLangName);
            console.log(`Setting language toggle button text: "${buttonText}" (current: ${currentLang}, next: ${nextLang})`);
            btn.textContent = buttonText;
        },

        /**
         * Apply data-i18n attributes at startup (not only after a language click).
         * Translations are app-owned strings; innerHTML is used only when the
         * translated value contains known inline markup such as <strong>.
         */
        applyTranslations() {
            document.querySelectorAll('[data-i18n]').forEach(el => {
                const key = el.getAttribute('data-i18n');
                const translated = I18n.t(key);
                if (!translated || translated === key) return;
                if (translated.includes('<')) el.innerHTML = translated;
                else el.textContent = translated;
            });
            document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
                const value = I18n.t(el.getAttribute('data-i18n-placeholder'));
                if (value) el.setAttribute('placeholder', value);
            });
            document.querySelectorAll('[data-i18n-title]').forEach(el => {
                const value = I18n.t(el.getAttribute('data-i18n-title'));
                if (value) el.setAttribute('title', value);
            });
        },

        /**
         * Update all UI text based on current language
         */
        updateAllText() {
            // Update button labels
            if (ELEMENTS.resetBtn) ELEMENTS.resetBtn.textContent = I18n.t('ui.resetLocation');
            
            // Update status if needed
            const statusEl = document.getElementById('status-log');
            if (statusEl && statusEl.textContent.includes('Status:')) {
                statusEl.textContent = 'Status: ' + I18n.t('status.init');
            }
        },

        /**
         * Register language toggle handler
         */
        onLanguageToggle(callback) {
            // Disabled: language toggle hidden until localization is ready
        },

        /**
         * Register share button handler
         */
        onShare(callback) {
            if (ELEMENTS.shareBtn) {
                ELEMENTS.shareBtn.addEventListener('click', callback);
            }
        },

        /**
         * Share a history event to Bluesky (or clipboard fallback)
         */
        async shareHistoryEvent(formattedEvent) {
            try {
                const baseUrl = window.location.origin + window.location.pathname;
                const link = `${baseUrl}`; // use root page for sharing

                const message = `${formattedEvent.event}\n\n📅 ${formattedEvent.formattedDate}\n\n${link}`;

                // Try Web Share API first
                if (navigator.share) {
                    try {
                        await navigator.share({ title: formattedEvent.event, text: message, url: link });
                        return;
                    } catch (e) {
                        // Fall through to Bluesky / clipboard
                    }
                }

                // Construct Bluesky post intent (opens new window to post)
                // Bluesky does not have a simple URL intent for posting publicly, but many clients support deep links.
                // We'll attempt to open the mgifford/bsky.app composer link if available, otherwise copy to clipboard.
                const blueskyComposer = `https://bsky.app/compose?text=${encodeURIComponent(message)}`;
                const win = window.open(blueskyComposer, '_blank');
                if (win) {
                    // Opened composer in new tab
                    return;
                }

                // Clipboard fallback
                await navigator.clipboard.writeText(message);
                alert('Post text copied to clipboard. Paste into Bluesky or other social app.');
            } catch (err) {
                console.error('Failed to share history event:', err);
                try { await navigator.clipboard.writeText(`${formattedEvent.event}\n\n📅 ${formattedEvent.formattedDate}\n\n${window.location.origin + window.location.pathname}`); } catch (e) {}
                alert('Could not open Bluesky composer; post text copied to clipboard.');
            }
        },

        /**
         * Display today's historical climate event
         */
        renderHistoryEvent(formattedEvent) {
            if (!formattedEvent || !ELEMENTS.historyContent) {
                if (ELEMENTS.historySection) {
                    ELEMENTS.historySection.classList.add('hidden');
                }
                return;
            }

            const content = ELEMENTS.historyContent;
            content.textContent = '';
            content.appendChild(makeElement('p', {
                text: String(formattedEvent.event || ''),
                style: { margin: '0 0 12px 0', fontSize: '0.95rem', lineHeight: '1.6' }
            }));

            const shares = formattedEvent.link !== '#' && formattedEvent.link !== undefined;
            const footer = makeElement('div', {
                style: {
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    fontSize: '0.85rem', color: 'var(--subtext)', marginTop: '12px',
                    paddingTop: '12px', borderTop: '1px solid var(--card)'
                }
            });
            footer.appendChild(makeElement('span', { text: `📅 ${formattedEvent.formattedDate || ''}` }));
            const actions = makeElement('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } });

            if (shares) {
                let href = null;
                try {
                    const parsed = new URL(formattedEvent.link, window.location.href);
                    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') href = parsed.href;
                } catch (error) { /* invalid link from local data: omit it */ }
                if (href) {
                    actions.appendChild(makeElement('a', {
                        text: '🔗 Learn more →',
                        attrs: { href, target: '_blank', rel: 'noopener noreferrer' },
                        style: { color: 'var(--highlight)', textDecoration: 'underline' }
                    }));
                }
            }

            const shareBtn = makeElement('button', {
                text: 'Share',
                className: 'btn-history-share',
                attrs: { id: 'history-share-btn', type: 'button' }
            });
            shareBtn.addEventListener('click', () => this.shareHistoryEvent(formattedEvent));
            actions.appendChild(shareBtn);
            footer.appendChild(actions);
            content.appendChild(footer);

            if (ELEMENTS.historySection) {
                ELEMENTS.historySection.classList.remove('hidden');
            }
        },

        /**
         * Render historical normals comparison
         */
        renderHistoricalNormals(normals, todayHigh, todayLow) {
            if (!normals || !ELEMENTS.historicalNormalsContent) return;

            const summaryElement = document.getElementById('historical-normals-summary');
            const rolling = normals.rolling31 || {};
            const rollingBaseline = rolling.baseline || null;
            const rollingRecent = rolling.recent || null;
            const todayStats = normals.today || null;
            const monthStats = normals.month || {};
            const prevMonthStats = monthStats.previous || {};

            const fmtTemp = (value) => (value == null || Number.isNaN(value)) ? '—' : Units.formatTemp(value);
            const diffLabel = (actual, baseline) => {
                if (actual == null || baseline == null || Number.isNaN(actual) || Number.isNaN(baseline)) {
                    return `<span style="color: var(--subtext);">${I18n.t('ui.noRecentData')}</span>`;
                }
                const delta = actual - baseline;
                if (Math.round(delta) === 0) return `<span style="color: var(--subtext);">${I18n.t('ui.atAverage')}</span>`;
                if (delta > 0) return `<span style="color: var(--accent);">${I18n.t('ui.deltaWarmer', Units.formatTempDelta(delta, 1))}</span>`;
                return `<span style="color: var(--highlight);">${I18n.t('ui.deltaCooler', Units.formatTempDelta(Math.abs(delta), 1))}</span>`;
            };

            const monthName = (m) => {
                const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
                if (!m || m < 1 || m > 12) return '';
                return names[m - 1];
            };

            const summaryContent = `
                <div style="display:grid; grid-template-columns: repeat(auto-fit,minmax(220px,1fr)); gap: 12px; align-items:start;">
                    <div style="background: var(--card); padding: 12px; border-radius: 6px;">
                        <div style="font-size: 0.85rem; color: var(--subtext); margin-bottom: 4px;">${I18n.t('ui.rollingWindowActual', rolling.windowDays || 31)}</div>
                        <div style="font-size: 1.3rem; font-weight: 700; color: var(--accent);">High: ${fmtTemp(rollingRecent?.avgHigh)}</div>
                        <div style="font-size: 1.3rem; font-weight: 700; color: var(--highlight);">Low: ${fmtTemp(rollingRecent?.avgLow)}</div>
                        <div style="font-size: 0.9rem; margin-top: 6px; color: var(--text);">${diffLabel(rollingRecent?.avgHigh, rollingBaseline?.avgHigh)}</div>
                        <div style="font-size: 0.9rem; margin-top: 2px; color: var(--text);">${diffLabel(rollingRecent?.avgLow, rollingBaseline?.avgLow)}</div>
                    </div>
                    <div style="background: var(--card); padding: 12px; border-radius: 6px;">
                        <div style="font-size: 0.85rem; color: var(--subtext); margin-bottom: 4px;">${I18n.t('ui.rollingWindowBaseline', rolling.windowDays || 31)}</div>
                        <div style="font-size: 1.3rem; font-weight: 700; color: var(--accent);">High: ${fmtTemp(rollingBaseline?.avgHigh)}</div>
                        <div style="font-size: 1.3rem; font-weight: 700; color: var(--highlight);">Low: ${fmtTemp(rollingBaseline?.avgLow)}</div>
                        <div style="font-size: 0.85rem; margin-top: 6px; color: var(--subtext);">${I18n.t('ui.recordsLabel')}: ${fmtTemp(rollingBaseline?.recordHigh)} / ${fmtTemp(rollingBaseline?.recordLow)}</div>
                    </div>
                </div>
            `;

            const todayContent = todayStats ? `
                <div style="background: var(--card); padding: 12px; border-radius: 6px; margin-top: 10px;">
                    <div style="font-weight: 600; margin-bottom: 4px;">${I18n.t('ui.todayVsDaily')}</div>
                    <div style="display:grid; grid-template-columns: repeat(auto-fit,minmax(180px,1fr)); gap: 10px;">
                        <div>
                            <div style="font-size: 0.85rem; color: var(--subtext);">Forecast High</div>
                            <div style="font-size: 1.1rem; font-weight: 700; color: var(--accent);">${fmtTemp(todayHigh)}</div>
                            <div style="font-size: 0.9rem; margin-top: 4px;">${diffLabel(todayHigh, todayStats.avgHigh)}</div>
                        </div>
                        <div>
                            <div style="font-size: 0.85rem; color: var(--subtext);">Forecast Low</div>
                            <div style="font-size: 1.1rem; font-weight: 700; color: var(--highlight);">${fmtTemp(todayLow)}</div>
                            <div style="font-size: 0.9rem; margin-top: 4px;">${diffLabel(todayLow, todayStats.avgLow)}</div>
                        </div>
                    </div>
                    <div style="font-size: 0.8rem; color: var(--subtext); margin-top: 6px;">${I18n.t('ui.recordsLabel')}: ${fmtTemp(todayStats.recordHigh)} / ${fmtTemp(todayStats.recordLow)}</div>
                </div>
            ` : '';

            const prevMonthContent = (prevMonthStats.baseline || prevMonthStats.actual) ? `
                <div style="background: var(--card); padding: 12px; border-radius: 6px; margin-top: 10px;">
                    <div style="font-weight: 600; margin-bottom: 4px;">${I18n.t('ui.prevMonthVsBaseline', monthName(prevMonthStats.month))}</div>
                    <div style="display:grid; grid-template-columns: repeat(auto-fit,minmax(180px,1fr)); gap: 10px;">
                        <div>
                            <div style="font-size: 0.85rem; color: var(--subtext);">${I18n.t('ui.monthThisYear')}</div>
                            <div style="font-size: 1.1rem; font-weight: 700; color: var(--accent);">High: ${fmtTemp(prevMonthStats.actual?.avgHigh)}</div>
                            <div style="font-size: 1.1rem; font-weight: 700; color: var(--highlight);">Low: ${fmtTemp(prevMonthStats.actual?.avgLow)}</div>
                        </div>
                        <div>
                            <div style="font-size: 0.85rem; color: var(--subtext);">${I18n.t('ui.baselineLabel')}</div>
                            <div style="font-size: 1.1rem; font-weight: 700; color: var(--accent);">High: ${fmtTemp(prevMonthStats.baseline?.avgHigh)}</div>
                            <div style="font-size: 1.1rem; font-weight: 700; color: var(--highlight);">Low: ${fmtTemp(prevMonthStats.baseline?.avgLow)}</div>
                        </div>
                    </div>
                    <div style="font-size: 0.9rem; margin-top: 6px;">${diffLabel(prevMonthStats.actual?.avgHigh, prevMonthStats.baseline?.avgHigh)}</div>
                    <div style="font-size: 0.9rem; margin-top: 2px;">${diffLabel(prevMonthStats.actual?.avgLow, prevMonthStats.baseline?.avgLow)}</div>
                </div>
            ` : '';

            const meta = rollingBaseline?.yearsOfData || todayStats?.yearsOfData || prevMonthStats.baseline?.yearsOfData;
            const detailsContent = `
                ${todayContent}
                ${prevMonthContent}
                <div style="font-size: 0.8rem; color: var(--subtext); text-align: right; margin-top: 10px;">
                    ${meta ? `Based on ${meta} data points` : 'Based on historical archive data'} • 
                    <a href="https://open-meteo.com/en/docs/historical-weather-api" target="_blank" rel="noopener" style="color: inherit; text-decoration: underline;">${I18n.t('ui.dataSourceArchive')}</a>
                </div>
            `;

            if (summaryElement) {
                summaryElement.innerHTML = summaryContent;
            }

            ELEMENTS.historicalNormalsContent.innerHTML = detailsContent;
            ELEMENTS.historicalNormalsSection.classList.remove('hidden');
        },

        /**
         * Initialize city search functionality
         */
        initCitySearch(onCitySelect) {
            if (!ELEMENTS.citySearchInput || !ELEMENTS.citySearchResults) return;

            // Handle input with debouncing
            ELEMENTS.citySearchInput.addEventListener('input', async (e) => {
                const query = e.target.value.trim();
                const requestId = ++searchSequence;

                // Clear previous timeout
                if (searchTimeout) clearTimeout(searchTimeout);

                if (query.length < 2) {
                    ELEMENTS.citySearchResults.style.display = 'none';
                    ELEMENTS.citySearchInput.setAttribute('aria-expanded', 'false');
                    return;
                }

                // Debounce search and ignore out-of-order results.
                searchTimeout = setTimeout(async () => {
                    const results = await Geo.searchCities(query);
                    if (requestId !== searchSequence) return;
                    this.displayCityResults(results, onCitySelect);
                }, 300);
            });

            // Close results when clicking outside
            document.addEventListener('click', (e) => {
                if (!ELEMENTS.citySearchInput.contains(e.target) && !ELEMENTS.citySearchResults.contains(e.target)) {
                    ELEMENTS.citySearchResults.style.display = 'none';
                    ELEMENTS.citySearchInput.setAttribute('aria-expanded', 'false');
                }
            });

            // Focus input on click
            ELEMENTS.citySearchInput.addEventListener('click', (e) => {
                e.stopPropagation();
            });

            // Keyboard navigation for listbox
            ELEMENTS.citySearchInput.addEventListener('keydown', (e) => {
                const items = Array.from(ELEMENTS.citySearchResults.querySelectorAll('[role="option"]'));
                const activeIndex = items.findIndex(el => el === document.activeElement);
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (items.length) {
                        const next = items[Math.max(0, activeIndex + 1) % items.length];
                        next.focus();
                    }
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (items.length) {
                        const prev = items[(activeIndex - 1 + items.length) % items.length];
                        prev.focus();
                    }
                } else if (e.key === 'Escape') {
                    ELEMENTS.citySearchResults.style.display = 'none';
                    ELEMENTS.citySearchInput.setAttribute('aria-expanded', 'false');
                    ELEMENTS.citySearchInput.focus();
                }
            });
        },

        /**
         * Display city search results. Geocoder text is untrusted, so every
         * label is inserted with textContent and the row action uses a real
         * event listener rather than inline HTML attributes.
         */
        displayCityResults(results, onCitySelect) {
            const container = ELEMENTS.citySearchResults;
            if (!container) return;
            container.textContent = '';
            container.style.display = 'block';
            ELEMENTS.citySearchInput.setAttribute('aria-expanded', 'true');

            if (!results || results.length === 0) {
                container.appendChild(makeElement('div', {
                    text: 'No cities found',
                    style: { padding: '12px', color: 'var(--subtext)', fontSize: '0.9rem' }
                }));
                return;
            }

            const fragment = document.createDocumentFragment();
            results.forEach(city => {
                const name = city.name === null || city.name === undefined ? '' : String(city.name);
                const region = city.region ? String(city.region) : '';
                const country = city.country ? String(city.country) : '';
                const li = makeElement('li', {
                    className: 'city-result-item',
                    attrs: { role: 'option', tabindex: '-1' },
                    style: {
                        padding: '12px', cursor: 'pointer', borderBottom: '1px solid var(--card)',
                        transition: 'background 0.2s'
                    }
                });
                li.dataset.lat = String(city.lat);
                li.dataset.lon = String(city.lon);
                li.appendChild(makeElement('div', {
                    text: name,
                    style: { fontWeight: '600', color: 'var(--text)' }
                }));
                li.appendChild(makeElement('div', {
                    text: `${region ? region + ', ' : ''}${country}`,
                    style: { fontSize: '0.85rem', color: 'var(--subtext)' }
                }));

                li.addEventListener('mouseover', () => {
                    li.style.background = getComputedStyle(document.documentElement).getPropertyValue('--bg');
                });
                li.addEventListener('mouseout', () => {
                    li.style.background = getComputedStyle(document.documentElement).getPropertyValue('--card');
                });
                li.addEventListener('click', () => {
                    const lat = parseFloat(li.dataset.lat);
                    const lon = parseFloat(li.dataset.lon);
                    const cityName = region ? `${name}-${region}` : name;
                    ELEMENTS.citySearchInput.value = name;
                    container.style.display = 'none';
                    ELEMENTS.citySearchInput.setAttribute('aria-expanded', 'false');
                    if (onCitySelect) onCitySelect(lat, lon, cityName, city);
                });
                li.addEventListener('keydown', event => {
                    if (event.key === 'Enter') {
                        li.click();
                    } else if (event.key === 'Escape') {
                        container.style.display = 'none';
                        ELEMENTS.citySearchInput.setAttribute('aria-expanded', 'false');
                        ELEMENTS.citySearchInput.focus();
                    }
                });
                fragment.appendChild(li);
            });
            container.appendChild(fragment);
        },

        /**
         * Get element reference (for debugging)
         */
        getElement(id) {
            return ELEMENTS[id];
        },

        /**
         * Display verified per-metric comparisons. There is deliberately no
         * overall winner or "wins" streak: those mixed incompatible units.
         */
        async renderBattleHistory(context = lastBattleHistoryContext) {
            lastBattleHistoryContext = context || null;
            const container = document.getElementById('battle-history-section');
            if (!container) return;

            container.textContent = 'Analysing stored forecasts…';
            container.style.display = 'block';

            try {
                const summary = Battles.getSummary();
                container.textContent = '';
                const wrap = makeElement('div', { style: { padding: '20px' } });
                wrap.appendChild(makeElement('h3', {
                    text: 'Verified forecast comparisons',
                    style: { margin: '0 0 12px 0', fontSize: '1.35rem', color: 'var(--text)' }
                }));
                wrap.appendChild(makeElement('p', {
                    text: 'Saved forecasts are compared with Open-Meteo historical (reanalysis) observations after the forecast day has ended in the location\'s own time zone. Results are grouped by location and requested model pair, then by actual source pair and metric. Only common valid days from the requested pair are averaged. There is no overall winner: temperature errors are in degrees Celsius and precipitation amount errors are in millimetres.'
                }));
                wrap.appendChild(makeElement('p', {
                    text: `Verified forecast days: ${summary.verifiedDays}. Awaiting archive data: ${summary.pendingCandidates}. Stored forecast snapshots: ${summary.totalRecords}.`
                }));
                if (summary.legacyRecords > 0) {
                    wrap.appendChild(makeElement('p', {
                        text: `${summary.legacyRecords} legacy record(s) are kept for reference but flagged unverified. Their location, probability window or provenance is ambiguous, so they are not scored and old win totals are not carried forward.`
                    }));
                }
                if (summary.verifiedDays > 0 && summary.pendingCandidates > 0) {
                    wrap.appendChild(makeElement('p', {
                        text: 'Some completed forecast days are still awaiting historical data. Archive data can arrive late. They are not counted as zero error or dry weather.'
                    }));
                }

                if (summary.verifiedDays === 0) {
                    wrap.appendChild(makeElement('h4', { text: 'No verified forecasts yet' }));
                    wrap.appendChild(makeElement('p', {
                        text: summary.totalRecords === 0
                            ? 'Forecasts are saved automatically when you visit. A forecast is compared only after its day has ended in the forecast location\'s time zone and historical data for that day is available.'
                            : 'Your forecast is stored. Verification starts after the forecast day has ended in the location\'s time zone and the historical archive has data for it. Pending days are shown above and are never silently counted as zero error.'
                    }));
                    container.appendChild(wrap);
                    return;
                }

                const contextPair = context && Array.isArray(context.modelIds)
                    ? context.modelIds.slice().sort() : null;
                const inContext = group => !context || !contextPair ||
                    (group.locationKey === context.locationKey && group.leftId === contextPair[0] && group.rightId === contextPair[1]);
                const primaryGroups = (summary.groups || []).filter(inContext);
                const otherGroups = context ? (summary.groups || []).filter(group => !inContext(group)) : [];

                const buildGroup = group => {
                    const groupWrap = makeElement('div', { style: { marginTop: '18px' } });
                    const place = group.location && group.location.city ? group.location.city : group.locationKey;
                    groupWrap.appendChild(makeElement('h4', {
                        text: `${place}: ${group.leftName} vs ${group.rightName}`
                    }));
                    groupWrap.appendChild(makeElement('p', {
                        style: { fontSize: '0.85rem', color: 'var(--subtext)' },
                        text: `Location key: ${group.locationKey}. Requested pair: ${group.leftId} and ${group.rightId}.`
                    }));
                    const table = makeElement('table', { className: 'forecast-table' });
                    table.appendChild(makeElement('caption', {
                        text: `Mean absolute error on common valid days by metric for ${place} and the requested model pair (lower is closer to the observation; this is not an overall winner)`
                    }));
                    const thead = makeElement('thead');
                    const hr = makeElement('tr');
                    for (const label of ['Measure', group.leftName, group.rightName, 'Common valid days', 'Distinct valid days', 'Excluded']) {
                        hr.appendChild(makeElement('th', { text: label, attrs: { scope: 'col' } }));
                    }
                    thead.appendChild(hr);
                    table.appendChild(thead);
                    const tbody = makeElement('tbody');
                    for (const key of ['tempMax', 'tempMin', 'precipAmount']) {
                        const m = group.metrics && group.metrics[key];
                        if (!m) continue;
                        const tr = makeElement('tr');
                        tr.appendChild(makeElement('th', { text: `${m.label} (${displayMetricUnit(m.unit)})`, attrs: { scope: 'row' } }));
                        tr.appendChild(makeElement('td', { text: m.sampleCount > 0 ? formatMetricDifference(m.left, m.unit) : 'Not scored' }));
                        tr.appendChild(makeElement('td', { text: m.sampleCount > 0 ? formatMetricDifference(m.right, m.unit) : 'Not scored' }));
                        tr.appendChild(makeElement('td', { text: String(m.sampleCount) }));
                        tr.appendChild(makeElement('td', { text: String(m.distinctValidDays) }));
                        tr.appendChild(makeElement('td', { text: String(m.excluded) }));
                        tbody.appendChild(tr);
                    }
                    table.appendChild(tbody);
                    groupWrap.appendChild(table);

                    for (const key of ['tempMax', 'tempMin', 'precipAmount']) {
                        const m = group.metrics && group.metrics[key];
                        if (!m || m.sampleCount === 0) continue;
                        const dates = m.dateStart ? `Valid dates: ${m.dateStart} to ${m.dateEnd}.` : 'Valid dates unavailable.';
                        const reasons = Object.entries(m.excludedByReason || {})
                            .map(([reason, count]) => `${reason}: ${count}`).join('; ');
                        groupWrap.appendChild(makeElement('p', {
                            style: { fontSize: '0.8rem', color: 'var(--subtext)' },
                            text: `${m.label}: ${dates}${reasons ? ` Excluded (${reasons}).` : ''}`
                        }));
                        if (m.byLead && m.byLead.length > 0) {
                            const details = makeElement('details', {
                                style: { marginTop: '8px' },
                                children: [makeElement('summary', { text: `${m.label}: results by lead time` })]
                            });
                            const t = makeElement('table', { className: 'forecast-table' });
                            t.appendChild(makeElement('caption', { text: `${m.label}: mean absolute error by lead time (common valid days only)` }));
                            const h = makeElement('thead');
                            const r = makeElement('tr');
                            for (const label of ['Lead time (days)', group.leftName, group.rightName, 'Common valid days']) {
                                r.appendChild(makeElement('th', { text: label, attrs: { scope: 'col' } }));
                            }
                            h.appendChild(r);
                            t.appendChild(h);
                            const tb = makeElement('tbody');
                            for (const bucket of m.byLead) {
                                const tr = makeElement('tr');
                                tr.appendChild(makeElement('th', { text: String(bucket.leadDays), attrs: { scope: 'row' } }));
                                tr.appendChild(makeElement('td', { text: formatMetricDifference(bucket.left, m.unit) }));
                                tr.appendChild(makeElement('td', { text: formatMetricDifference(bucket.right, m.unit) }));
                                tr.appendChild(makeElement('td', { text: String(bucket.sampleCount) }));
                                tb.appendChild(tr);
                            }
                            t.appendChild(tb);
                            details.appendChild(t);
                            groupWrap.appendChild(details);
                        }
                    }
                    return groupWrap;
                };

                if (primaryGroups.length > 0) {
                    primaryGroups.forEach(group => wrap.appendChild(buildGroup(group)));
                } else if (context) {
                    wrap.appendChild(makeElement('p', {
                        text: 'No verified comparisons are available yet for this location and requested model pair. Other saved comparisons, if any, are below; no pooled label is used for them.'
                    }));
                } else if (summary.groups && summary.groups.length === 0) {
                    wrap.appendChild(makeElement('p', {
                        text: 'No comparable location and model-pair groups are available yet. Missing observations, missing predictions or shared actual sources are excluded, not turned into zero errors.'
                    }));
                }

                if (otherGroups.length > 0) {
                    const other = makeElement('details', { style: { marginTop: '16px' } });
                    other.appendChild(makeElement('summary', {
                        text: `Other saved location and model-pair comparisons (${otherGroups.length})`
                    }));
                    otherGroups.forEach(group => other.appendChild(buildGroup(group)));
                    wrap.appendChild(other);
                }

                wrap.appendChild(makeElement('h4', { text: 'Verified days' }));
                const recent = summary.days.slice(0, 30);
                recent.forEach((result, index) => {
                    const det = makeElement('details', { style: { marginBottom: '10px' } });
                    det.open = index === 0 && recent.length === 1;
                    det.appendChild(makeElement('summary', {
                        style: { fontWeight: '600', cursor: 'pointer' },
                        text: `${result.date} — forecast saved ${result.savedDate}` +
                            (Number.isFinite(result.leadDays) ? `, lead time ${result.leadDays} day${result.leadDays === 1 ? '' : 's'}` : '')
                    }));
                    det.appendChild(buildVerificationDayDetails(result));
                    wrap.appendChild(det);
                });
                if (summary.days.length > recent.length) {
                    wrap.appendChild(makeElement('p', {
                        text: `Showing the ${recent.length} most recent verified forecast days.`
                    }));
                }
                wrap.appendChild(makeElement('p', {
                    style: { fontSize: '0.8rem', color: 'var(--subtext)' },
                    text: 'Method: probability is not scored because the provider value is a maximum hourly probability, not a whole-day event probability. Temperature and precipitation amount use mean absolute error on the same valid date and lead time. Shared actual sources, fallback sources outside the requested pair, unknown provenance, missing values and incompatible units are excluded. These are educational comparisons, not an official forecast, warning service or decision-support tool.'
                }));

                container.appendChild(wrap);
            } catch (error) {
                console.error('Failed to render battle history:', error);
                container.textContent = '';
                const wrap = makeElement('div', { style: { padding: '20px', color: 'var(--accent)' } });
                wrap.appendChild(makeElement('p', { text: 'Failed to load forecast comparisons.' }));
                wrap.appendChild(makeElement('p', {
                    style: { fontSize: '0.85rem', color: 'var(--subtext)' },
                    text: error.message || 'Unknown error'
                }));
                container.appendChild(wrap);
            }
        },

        /**
         * Show/hide battle history section
         */
        toggleBattleHistory() {
            const container = document.getElementById('battle-history-section');
            if (!container) return;
            
            if (container.style.display === 'none' || !container.style.display) {
                this.renderBattleHistory();
            } else {
                container.style.display = 'none';
            }
        },

        /**
         * Render current weather conditions
         */
        async renderCurrentConditions(currentData, modelAName, modelBName, units, isCanada = false) {
            const section = document.getElementById('current-conditions');
            if (!section || !currentData || !currentData.current) {
                console.warn('Current conditions section not found or no data');
                return;
            }

            // For Canada, also try to fetch Environment Canada data
            let ecData = null;
            if (isCanada) {
                try {
                    // Extract lat/lon from the API response (assuming currentData has timezone info)
                    // We need to get lat/lon from somewhere - for now we'll skip EC if not available
                    ecData = null; // Will be passed from app.js if available
                } catch (e) {
                    console.warn('Could not fetch Environment Canada data:', e);
                }
            }

            // Show the section
            section.classList.remove('hidden');

            // Update time
            const currentTime = document.getElementById('current-time');
            if (currentTime && currentData.current.time) {
                const time = new Date(currentData.current.time);
                currentTime.textContent = `${I18n.t('ui.asOf') || 'As of'} ${time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
            }

            // Extract current data from Open-Meteo
            const temp = currentData.current.temperature_2m;
            const code = currentData.current.weather_code;
            const humidity = currentData.current.relative_humidity_2m;
            const feelsLike = currentData.current.apparent_temperature;
            const precip = currentData.current.precipitation;
            const wind = currentData.current.wind_speed_10m;

            // Get elements
            const tempEl = document.getElementById('current-temp');
            const iconEl = document.getElementById('current-icon');
            const descEl = document.getElementById('current-desc');
            const detailsEl = document.getElementById('current-details');

            if (!tempEl || !iconEl || !descEl || !detailsEl) return;

            // Temperature
            if (temp !== null && temp !== undefined) {
                tempEl.textContent = Units.formatTemp(temp);
            } else {
                tempEl.textContent = '--';
            }

            // Weather icon and description
            const icon = Calculations.getWeatherIcon(code);
            const description = Calculations.getWeatherDescription(code);
            iconEl.textContent = icon;
            descEl.textContent = description;

            // Additional details
            let details = [];
            
            if (feelsLike !== null && feelsLike !== undefined) {
                const tempDiff = Math.abs(feelsLike - temp);
                if (tempDiff >= 3) {
                    details.push(`${I18n.t('ui.feelsLike') || 'Feels like'} ${Units.formatTemp(feelsLike)}`);
                }
            }
            
            if (humidity !== null && humidity !== undefined) {
                details.push(`${I18n.t('ui.humidity') || 'Humidity'}: ${Math.round(humidity)}%`);
            }
            
            if (wind !== null && wind !== undefined && wind > 0) {
                details.push(`${I18n.t('ui.wind') || 'Wind'}: ${Units.formatSpeed(wind)}`);
            }
            
            if (precip !== null && precip !== undefined && precip > 0) {
                details.push(`${I18n.t('ui.precipitation') || 'Precipitation'}: ${Units.formatPrecip(precip)}`);
            }

            // Add source indicator
            let sourceLabel = 'Open-Meteo';
            if (ecData && ecData.source === 'environment_canada') {
                // Compare the two if both available
                const tempDiff = Math.abs((ecData.current.temperature_2m || 0) - (temp || 0));
                const humidDiff = Math.abs((ecData.current.relative_humidity_2m || 0) - (humidity || 0));
                
                // If significantly different, show both
                if (tempDiff > 2 || humidDiff > 10) {
                    sourceLabel = 'Open-Meteo (Environment Canada differs)';
                } else {
                    sourceLabel = 'Open-Meteo & Environment Canada';
                }
            }
            detailsEl.textContent = '';
            details.forEach((text, index) => {
                if (index > 0) detailsEl.appendChild(document.createTextNode(' • '));
                detailsEl.appendChild(document.createTextNode(text));
            });
            if (details.length > 0) detailsEl.appendChild(document.createTextNode(' • '));
            detailsEl.appendChild(makeElement('span', {
                text: sourceLabel,
                style: { fontSize: '0.85rem', color: 'var(--subtext)' }
            }));
        },

        /**
         * Render current conditions for a single model
         */
        renderCurrentModel(modelId, temp, weatherCode, humidity, feelsLike, precip, wind, units) {
            const tempEl = document.getElementById(`current-temp-${modelId}`);
            const iconEl = document.getElementById(`current-icon-${modelId}`);
            const descEl = document.getElementById(`current-desc-${modelId}`);
            const detailsEl = document.getElementById(`current-details-${modelId}`);

            if (!tempEl || !iconEl || !descEl || !detailsEl) return;

            // Temperature
            if (temp !== null && temp !== undefined) {
                tempEl.textContent = Units.formatTemp(temp);
            } else {
                tempEl.textContent = '--';
            }

            // Weather icon and description
            const icon = Calculations.getWeatherIcon(weatherCode);
            const description = Calculations.getWeatherDescription(weatherCode);
            iconEl.textContent = icon;
            descEl.textContent = description;

            // Additional details
            let details = [];
            
            if (feelsLike !== null && feelsLike !== undefined) {
                const tempDiff = Math.abs(feelsLike - temp);
                if (tempDiff >= 3) {
                    details.push(`${I18n.t('ui.feelsLike') || 'Feels like'} ${Units.formatTemp(feelsLike)}`);
                }
            }
            
            if (humidity !== null && humidity !== undefined) {
                details.push(`${I18n.t('ui.humidity') || 'Humidity'}: ${Math.round(humidity)}%`);
            }
            
            if (wind !== null && wind !== undefined && wind > 0) {
                details.push(`${I18n.t('ui.wind') || 'Wind'}: ${Units.formatSpeed(wind)}`);
            }
            
            if (precip !== null && precip !== undefined && precip > 0) {
                details.push(`${I18n.t('ui.precipitation') || 'Precipitation'}: ${Units.formatPrecip(precip)}`);
            }

            detailsEl.textContent = '';
            details.forEach((text, index) => {
                if (index > 0) detailsEl.appendChild(document.createElement('br'));
                detailsEl.appendChild(document.createTextNode(text));
            });
        },

        /**
         * Render Environment Canada alert states honestly.
         * Only a successful, current feed with an explicit no-alert entry can
         * say there are no watches or warnings. Failures and stale feeds say so.
         */
        renderAlerts(result) {
            const section = document.getElementById('weather-alerts-section');
            const content = document.getElementById('alerts-content');
            const heading = document.getElementById('alerts-heading');
            if (!section || !content || !heading) return;

            const state = (result && result.state) || 'unavailable';
            section.classList.remove('hidden');
            section.dataset.state = state;
            content.textContent = '';

            const addParagraph = (text, options = {}) => {
                const p = makeElement('p', { text, ...options });
                content.appendChild(p);
                return p;
            };
            const addExternalLink = (href, label) => {
                if (!href) return null;
                let url;
                try { url = new URL(href); } catch (error) { return null; }
                if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
                const a = makeElement('a', { text: label, attrs: { href: url.href, target: '_blank', rel: 'noopener noreferrer' } });
                return a;
            };
            const appendTime = (iso, prefix) => {
                const ms = Date.parse(iso);
                if (!Number.isFinite(ms)) return;
                const locale = (typeof I18n !== 'undefined' && I18n.getCurrentLanguage && I18n.getCurrentLanguage() === 'fr') ? 'fr-CA' : 'en-CA';
                const text = new Date(ms).toLocaleString(locale, {
                    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
                });
                const p = makeElement('p');
                p.appendChild(document.createTextNode(prefix + ' '));
                p.appendChild(makeElement('time', { text, attrs: { datetime: new Date(ms).toISOString() } }));
                content.appendChild(p);
            };

            if (state === 'loading') {
                heading.textContent = 'Weather alerts — Environment Canada';
                addParagraph('Checking Environment Canada alerts…');
                return;
            }

            if (state === 'unsupported') {
                heading.textContent = 'Weather alerts';
                addParagraph('Risky Weather does not have an official alerts integration for this location. This is not a statement that no alerts are in effect.');
                const link = addExternalLink(result && result.officialUrl, 'Check the official forecast and warning service for this location');
                if (link) content.appendChild(link);
                addParagraph('Risky Weather is an educational tool and does not issue weather alerts.');
                return;
            }

            if (state === 'unavailable') {
                heading.textContent = 'Weather alerts unavailable';
                addParagraph('Environment Canada alerts could not be loaded. Risky Weather cannot tell whether alerts are in effect.');
                addParagraph((result && result.reason) || 'No usable alert feed response was received.');
                const link = addExternalLink(result && result.officialUrl, 'Check Environment Canada alerts directly');
                if (link) {
                    const p = makeElement('p');
                    p.appendChild(link);
                    content.appendChild(p);
                }
                addParagraph('Risky Weather is an educational tool and does not issue weather alerts.');
                return;
            }

            const renderAlertList = alerts => {
                if (!Array.isArray(alerts) || alerts.length === 0) return;
                const list = makeElement('ul', { style: { listStyle: 'none', padding: '0', margin: '10px 0' } });
                alerts.forEach(alert => {
                    const li = makeElement('li', { style: { marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid var(--border-color, #e0e0e0)' } });
                    const title = makeElement('h3', { style: { margin: '0 0 4px 0', fontSize: '1rem' }, text: alert.title });
                    if (alert.link && typeof Alerts !== 'undefined' && Alerts.isTrustedAlertLink(alert.link)) {
                        title.textContent = '';
                        title.appendChild(makeElement('a', { text: alert.title, attrs: { href: alert.link, target: '_blank', rel: 'noopener noreferrer' } }));
                    }
                    li.appendChild(title);
                    if (alert.summary) li.appendChild(makeElement('p', { text: alert.summary, style: { margin: '4px 0' } }));
                    if (alert.updated) {
                        const ms = Date.parse(alert.updated);
                        if (Number.isFinite(ms)) {
                            const p = makeElement('p', { style: { fontSize: '0.8rem', color: 'var(--subtext)', margin: '4px 0' } });
                            p.appendChild(document.createTextNode('Environment Canada updated this alert: '));
                            p.appendChild(makeElement('time', { text: new Date(ms).toLocaleString(), attrs: { datetime: new Date(ms).toISOString() } }));
                            li.appendChild(p);
                        }
                    }
                    if (alert.link && !alert.link.startsWith('https://')) {
                        // Trusted links are already https; this is defensive only.
                    }
                    list.appendChild(li);
                });
                content.appendChild(list);
            };

            if (state === 'stale') {
                heading.textContent = 'Environment Canada alerts may be out of date';
                addParagraph('This Environment Canada feed response is stale (last updated more than 24 hours ago).');
                appendTime(result.feedUpdatedAt, 'Feed last updated:');
                addParagraph(result.staleKind === 'active'
                    ? 'It last listed the alerts below. They may no longer be active — check Environment Canada for current alerts.'
                    : 'It last reported no watches or warnings in effect. That report may no longer be current — check Environment Canada.');
                renderAlertList(result.alerts);
            } else if (state === 'active') {
                heading.textContent = 'Active weather alerts — Environment Canada';
                addParagraph('Environment Canada publishes these alerts for the location feed. Check the linked official alert for the affected area.');
                renderAlertList(result.alerts);
            } else if (state === 'none') {
                heading.textContent = 'No alerts in the Environment Canada feed';
                addParagraph('Environment Canada\'s feed for this location reports no watches or warnings in effect' +
                    (result.feedUpdatedAt ? ' as of the feed update below' : '') + '.');
                addParagraph('This covers the area served by this feed; it is not a guarantee of safe weather. Check Environment Canada for current warnings.');
            }

            if (result.feedTitle) addParagraph('Feed: ' + result.feedTitle, { style: { fontSize: '0.8rem', color: 'var(--subtext)' } });
            if (state !== 'stale') appendTime(result.feedUpdatedAt, 'Feed last updated:');
            if (result.fetchedAt) appendTime(result.fetchedAt, 'Checked:');

            const sourceUrl = (result.state === 'active' || result.state === 'none' || result.state === 'stale')
                ? (result.sourceUrl || result.officialUrl)
                : result.officialUrl;
            const sourceLink = addExternalLink(sourceUrl, 'Official source: Environment Canada');
            const attribution = makeElement('p', { style: { fontSize: '0.8rem', color: 'var(--subtext)' } });
            if (sourceLink) {
                attribution.appendChild(sourceLink);
                attribution.appendChild(document.createTextNode('. '));
            }
            attribution.appendChild(document.createTextNode('Risky Weather is an educational tool and does not issue official weather alerts. This page is not fully WCAG 2.2 AA compliant.'));
            content.appendChild(attribution);
        },

        /**
         * Render Actions Panel
         */
        renderActionsPanel(actions, location, mode = 'real') {
            if (!ELEMENTS.actionsSection) return;

            if (!actions || actions.length === 0) {
                ELEMENTS.actionsSection.classList.add('hidden');
                return;
            }

            ELEMENTS.actionsSection.classList.remove('hidden');
            const container = ELEMENTS.actionsSection.querySelector('#actions-content');
            if (!container) return;
            container.textContent = '';

            container.appendChild(makeElement('p', {
                text: 'Illustrative suggestions generated from simple forecast thresholds. They are not official safety advice; check official warnings and use your own judgment.',
                style: { fontSize: '0.85rem', color: 'var(--subtext)', marginTop: '0' }
            }));

            actions.forEach(action => {
                const severityClass = action.severity === 'urgent' ? 'action-urgent' :
                    action.severity === 'important' ? 'action-important' : 'action-info';
                const card = makeElement('div', { className: `action-card ${severityClass}` });
                card.dataset.actionId = action.id || '';

                const header = makeElement('div', {
                    style: { display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: '12px' }
                });
                const body = makeElement('div', { style: { flex: '1' } });
                body.appendChild(makeElement('div', {
                    text: action.title || '',
                    style: { fontSize: '1.1rem', fontWeight: '600', marginBottom: '4px', color: 'var(--text)' }
                }));
                body.appendChild(makeElement('div', {
                    text: action.description || '',
                    style: { fontSize: '0.95rem', color: 'var(--text)', marginBottom: '8px', lineHeight: '1.4' }
                }));
                body.appendChild(makeElement('div', {
                    text: 'Why: ' + (action.why || ''),
                    style: { fontSize: '0.8rem', color: 'var(--subtext)', fontStyle: 'italic' }
                }));
                if (action.timeframe) {
                    body.appendChild(makeElement('div', {
                        text: 'When: ' + action.timeframe,
                        style: { fontSize: '0.8rem', color: 'var(--subtext)', marginTop: '4px' }
                    }));
                }
                header.appendChild(body);
                card.appendChild(header);

                if (action.easterEgg && action.easterEggText) {
                    card.appendChild(makeElement('div', {
                        text: 'Easter egg: ' + action.easterEggText,
                        style: {
                            marginTop: '8px', padding: '8px', borderRadius: '3px',
                            borderLeft: '3px solid #FFD700', fontSize: '0.9rem', color: 'var(--text)',
                            background: 'color-mix(in srgb, #FFD700 20%, transparent)'
                        }
                    }));
                }

                const buttonRow = makeElement('div', { style: { display: 'flex', gap: '8px', marginTop: '12px' } });
                const doneBtn = makeElement('button', {
                    className: 'action-btn action-btn-done',
                    text: 'Done',
                    attrs: { type: 'button' }
                });
                doneBtn.addEventListener('click', () => {
                    this.dismissAction(action.id, `${location.lat},${location.lon}`, action.dismissTTLHours, mode);
                });
                buttonRow.appendChild(doneBtn);
                if (action.remindLaterTTLHours) {
                    const remindBtn = makeElement('button', {
                        className: 'action-btn action-btn-remind',
                        text: 'Remind later',
                        attrs: { type: 'button' }
                    });
                    remindBtn.addEventListener('click', () => {
                        this.dismissAction(action.id, `${location.lat},${location.lon}`, action.remindLaterTTLHours, mode);
                    });
                    buttonRow.appendChild(remindBtn);
                }
                card.appendChild(buttonRow);
                container.appendChild(card);
            });
        },

        /**
         * Handle action dismissal
         */
        dismissAction(actionId, locationKey, ttlHours, mode = 'real') {
            Actions.dismissAction(actionId, locationKey, ttlHours, mode);

            // Remove from DOM
            const card = document.querySelector(`[data-action-id="${String(actionId).replace(/["\\]/g, '\\$&')}"]`);
            if (card) {
                card.style.opacity = '0.5';
                card.style.pointerEvents = 'none';
                setTimeout(() => {
                    card.remove();

                    // Hide section if no actions remain
                    const container = document.getElementById('actions-content');
                    if (container && !container.querySelector('.action-card')) {
                        ELEMENTS.actionsSection.classList.add('hidden');
                    }
                }, 300);
            }
        },

        /**
         * Show scenario mode badge
         */
        showScenarioBadge(badgeInfo) {
            if (!ELEMENTS.scenarioBadge) return;

            if (!badgeInfo || !badgeInfo.show) {
                ELEMENTS.scenarioBadge.style.display = 'none';
                return;
            }

            ELEMENTS.scenarioBadge.style.display = 'flex';
            ELEMENTS.scenarioBadge.setAttribute('role', 'status');
            ELEMENTS.scenarioBadge.textContent = '';

            const textWrap = makeElement('div', { style: { flex: '1' } });
            textWrap.appendChild(makeElement('strong', {
                text: '🧪 ' + (badgeInfo.text || ''),
                style: { color: '#FF9800' }
            }));
            const clearBtn = makeElement('button', {
                text: 'Clear',
                attrs: { type: 'button' },
                style: {
                    background: 'none', border: 'none', color: '#FF9800', cursor: 'pointer',
                    fontWeight: '600', padding: '0'
                }
            });
            clearBtn.addEventListener('click', () => {
                Scenario.clearOverrides();
                location.reload();
            });
            ELEMENTS.scenarioBadge.appendChild(textWrap);
            ELEMENTS.scenarioBadge.appendChild(clearBtn);
        },

        /**
         * Show debug section. Values come from URL overrides, storage and
         * actions; they are inserted as text, never as HTML.
         */
        showDebugInfo(debugInfo) {
            if (!ELEMENTS.debugSection || !debugInfo) return;
            ELEMENTS.debugSection.textContent = '';

            const details = makeElement('details');
            details.appendChild(makeElement('summary', {
                text: '🐛 Debug Info',
                style: { cursor: 'pointer', fontWeight: '600', padding: '8px 0' }
            }));
            const body = makeElement('div', {
                style: {
                    marginTop: '12px', fontSize: '0.85rem', lineHeight: '1.6', color: 'var(--subtext)',
                    background: 'var(--card)', padding: '12px', borderRadius: '6px',
                    maxHeight: '400px', overflowY: 'auto'
                }
            });
            body.appendChild(makeElement('div', { text: 'Mode: ' + (debugInfo.mode || '') }));
            if (debugInfo.scenario) body.appendChild(makeElement('div', { text: 'Scenario: ' + debugInfo.scenario }));
            body.appendChild(makeElement('div', { text: 'Overrides active: ' + debugInfo.overridesActive }));

            const addList = (label, items, renderItem) => {
                body.appendChild(makeElement('div', { text: `${label} (${items.length}):`, style: { marginTop: '12px', fontWeight: '600' } }));
                if (!items.length) return;
                const ul = makeElement('ul', { style: { margin: '4px 0 0 20px' } });
                items.forEach(item => {
                    const li = document.createElement('li');
                    if (typeof renderItem === 'function') li.textContent = renderItem(item);
                    else li.textContent = String(item);
                    ul.appendChild(li);
                });
                body.appendChild(ul);
            };
            addList('Candidates', debugInfo.candidates || [], a => `${a.type}: ${a.title}`);
            addList('Actionable', debugInfo.filtered || [], a => `${a.type}: ${a.title}`);

            const dismissedEntries = Object.entries(debugInfo.dismissed || {});
            if (dismissedEntries.length > 0) {
                addList('Dismissed (by TTL)', dismissedEntries, ([id, info]) =>
                    `${id} (expires in ${Math.round((info.ttlHours * 3600000 - (Date.now() - info.dismissedAt)) / 3600000)} hrs)`);
            }

            details.appendChild(body);
            ELEMENTS.debugSection.appendChild(details);
            ELEMENTS.debugSection.style.display = 'block';
        }
    };
})();
