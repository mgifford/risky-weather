/**
 * Calculations Module
 * Handles data processing, formatting, and business logic
 */

const Calculations = (() => {
    function tr(key, fallback, ...args) {
        if (typeof I18n !== 'undefined') {
            const translated = I18n.t(key, ...args);
            if (translated && translated !== key) return translated;
        }
        return args.reduce((text, value, index) => text.replaceAll(`{${index}}`, String(value)), fallback);
    }

    return {
        // Format temperature value
        formatTemp(value) {
            if (typeof Units !== 'undefined') return Units.formatTemp(value);
            return value !== null ? Math.round(value) + '°' : '--';
        },

        // Format precipitation probability
        formatRain(value) {
            return value !== null ? tr('unit.rainRisk', 'Max {0}% hourly precipitation probability', value) : 'N/A';
        },

        // Determine rain pill CSS class
        getRainPillClass(probability) {
            if (probability === null) return 'rain-none';
            if (probability >= 80) return 'rain-high';
            if (probability >= 60) return 'rain-med';
            if (probability >= 30) return 'rain-low';
            return 'rain-none';
        },

        // Format table cell with probability and temperature (high/low)
        formatTableCell(probability, tempMax, tempMin) {
            const pillClass = this.getRainPillClass(probability);
            let probTxt = '<span class="rain-pill rain-none">-</span>';

            if (probability !== null) {
                probTxt = `<span class="rain-pill ${pillClass}">${probability}%</span>`;
            }

            const highTxt = tempMax !== null ? this.formatTemp(tempMax) : '--';
            const lowTxt = tempMin !== null ? this.formatTemp(tempMin) : '--';
            const tempTxt = `<span class="temp-val">${highTxt}/${lowTxt}</span>`;
            return `${probTxt} ${tempTxt}`;
        },

        // Calculate warming stripe color based on temperature delta
        getStripeColor(delta) {
            if (delta < -1.5) return '#08306b';
            if (delta < -0.5) return '#4292c6';
            if (delta < 0.0) return '#c6dbef';
            if (delta < 0.5) return '#fee0d2';
            if (delta < 1.5) return '#ef3b2c';
            return '#67000d';
        },

        // Parse day name for forecast table
        getDayName(dateString, isToday) {
            if (isToday) return I18n.t('day.today');
            const date = new Date(dateString + 'T00:00:00');
            const dayIndex = date.getDay(); // 0 = Sunday, 1 = Monday, etc.
            const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
            return I18n.t(`day.${days[dayIndex]}`);
        },

        // Detect if location is in Canada
        isCanadianLocation(lat, lon) {
            return lat > 41 && lat < 83 && lon > -141 && lon < -52;
        },

        // Safely retrieve nested API data
        getSafeData(dailyData, modelName, parameterName, index) {
            const key = `${parameterName}_${modelName}`;
            const value = dailyData[key]?.[index];
            return value !== undefined && value !== null ? value : null;
        },

        // Calculate annual means from daily data
        calculateAnnualMeans(times, temperatures) {
            const yearlyData = {};

            times.forEach((date, index) => {
                const year = date.split('-')[0];
                const temp = temperatures[index];

                if (temp !== null) {
                    if (!yearlyData[year]) {
                        yearlyData[year] = { sum: 0, count: 0 };
                    }
                    yearlyData[year].sum += temp;
                    yearlyData[year].count++;
                }
            });

            const annualMeans = [];
            Object.keys(yearlyData)
                .sort()
                .forEach(year => {
                    annualMeans.push({
                        year,
                        mean: yearlyData[year].sum / yearlyData[year].count
                    });
                });

            return annualMeans;
        },

        // Calculate baseline from reference period
        calculateBaseline(annualMeans, startYear = 1971, endYear = 2000) {
            const referencePeriod = annualMeans.filter(
                item => parseInt(item.year) >= startYear && parseInt(item.year) <= endYear
            );

            if (referencePeriod.length === 0) return null;

            const sum = referencePeriod.reduce((acc, item) => acc + item.mean, 0);
            return sum / referencePeriod.length;
        },

        // Convert temperature delta to tooltip text
        getStripeTooltip(year, delta) {
            if (typeof Units !== 'undefined') return `${year}: ${Units.formatSignedTempDelta(delta, 1)}`;
            return `${year}: ${delta > 0 ? '+' : ''}${delta.toFixed(1)}°C`;
        },

        // Calculate model disagreement (returns absolute difference)
        calculateDisagreement(valueA, valueB) {
            if (valueA === null || valueB === null) return null;
            return Math.abs(valueA - valueB);
        },

        // Classify model spread. These are descriptive thresholds, not a
        // confidence score and not a probability.
        getUncertaintyLevel(tempDiff, rainDiff) {
            if (tempDiff === null && rainDiff === null) return 'unknown';
            // Large spread: >5°C difference OR >30 percentage-point difference
            if (tempDiff !== null && tempDiff > 5) return 'high';
            if (rainDiff !== null && rainDiff > 30) return 'high';

            // Moderate spread: 2–5°C OR 15–30 percentage points
            if (tempDiff !== null && tempDiff > 2) return 'medium';
            if (rainDiff !== null && rainDiff > 15) return 'medium';

            // Little spread on the measures available. This is agreement
            // between two model outputs, not a statement about accuracy.
            return 'low';
        },

        // Get uncertainty indicator emoji/icon
        getUncertaintyIcon(level) {
            if (level === 'high') return '🤔';
            if (level === 'medium') return '🔀';
            return ''; // No icon for low uncertainty (consensus)
        },

        // Text label so meaning never depends on colour or emoji alone.
        getUncertaintyLabel(level) {
            if (level === 'high') return tr('table.uncertainty.high', 'large model spread');
            if (level === 'medium') return tr('table.uncertainty.medium', 'moderate model spread');
            if (level === 'low') return tr('table.uncertainty.low', 'small model spread');
            return tr('table.uncertainty.unknown', 'not comparable');
        },

        // Generate an explanation of the provider's maximum-hourly probability.
        // Open-Meteo: hourly precipitation_probability = probability of more
        // than 0.1 mm of precipitation in the preceding hour, derived from an
        // ensemble. The daily value is the maximum of those hourly values.
        getProbabilityTooltip(probability) {
            if (probability === null || probability === undefined || !Number.isFinite(Number(probability))) {
                return tr('tooltip.probabilityUnavailable', 'Maximum hourly precipitation probability unavailable.');
            }
            const p = Number(probability);
            return tr('tooltip.probabilityExplanation', '{0}% is the maximum hourly precipitation probability for this local day. Open-Meteo defines an hourly probability as the chance that more than 0.1 mm of precipitation falls in the preceding hour, estimated from an ensemble of simulations. The daily value is the highest hourly value, not the probability that precipitation occurs at some point during the day. If forecasts of that same hourly event were well calibrated, about {0} in 100 comparable forecasts would be expected to be followed by that event. It is not a guarantee.', p);
        },

        // Generate an explanation of model spread. Percentage POINTS (not
        // percent) are used for the difference between two probabilities.
        getDisagreementTooltip(tempDiff, rainDiff, context = {}) {
            const modelA = context.modelAName || 'Model A';
            const modelB = context.modelBName || 'Model B';
            const horizon = context.horizon ? tr('tooltip.horizon', ' for {0}', context.horizon) : '';
            const tempDiffText = typeof Units !== 'undefined'
                ? Units.formatTempDelta(tempDiff, 1)
                : `${tempDiff.toFixed(1)}°C`;
            const parts = [];

            if (tempDiff === null) {
                parts.push(tr('tooltip.tempMissing', 'Maximum temperature comparison{0} is unavailable because at least one model value is missing.', horizon));
            } else if (tempDiff > 5) {
                parts.push(tr('tooltip.tempLarge', 'The maximum temperature outputs of {0} and {1} differ by {2}{3}. That is a large spread between two model outputs, not a probability or a confidence rating.', modelA, modelB, tempDiffText, horizon));
            } else if (tempDiff > 2) {
                parts.push(tr('tooltip.tempModerate', 'The maximum temperature outputs of {0} and {1} differ by {2}{3}. That is a moderate spread between two model outputs, not a confidence rating.', modelA, modelB, tempDiffText, horizon));
            }

            if (rainDiff === null) {
                parts.push(tr('tooltip.rainMissing', 'The maximum hourly precipitation probability comparison{0} is unavailable because at least one model value is missing.', horizon));
            } else if (rainDiff > 30) {
                parts.push(tr('tooltip.rainLarge', 'The maximum hourly precipitation probability outputs of {0} and {1} differ by {2} percentage points{3}. That is a large spread in those probabilities, not a guarantee that one model is right.', modelA, modelB, rainDiff, horizon));
            } else if (rainDiff > 15) {
                parts.push(tr('tooltip.rainModerate', 'The maximum hourly precipitation probability outputs of {0} and {1} differ by {2} percentage points{3}. That is a moderate spread in those probabilities.', modelA, modelB, rainDiff, horizon));
            }

            if (parts.length === 0) {
                return tr('tooltip.close', '{0} and {1} are close on these measures{2}. Agreement between model outputs does not confirm accuracy: models can share inputs, assumptions and errors.', modelA, modelB, horizon);
            }

            return parts.join(' ');
        },

        // Get weather icon based on WMO weather code
        getWeatherIcon(code) {
            if (code === null || code === undefined) return '☁️';
            if (code === 0) return '☀️'; // Clear
            if (code <= 3) return '⛅'; // Partly cloudy
            if (code <= 48) return '🌫️'; // Fog
            if (code <= 57) return '🌧️'; // Drizzle
            if (code <= 67) return '🌧️'; // Rain
            if (code <= 77) return '❄️'; // Snow
            if (code <= 82) return '🌧️'; // Rain showers
            if (code <= 86) return '🌨️'; // Snow showers
            if (code <= 99) return '⛈️'; // Thunderstorm
            return '☁️';
        },

        // Get weather description based on WMO weather code
        getWeatherDescription(code) {
            if (code === null || code === undefined) return tr('weather.unknown', 'Unknown');
            if (code === 0) return tr('weather.clear', 'Clear');
            if (code === 1) return tr('weather.mainlyClear', 'Mainly Clear');
            if (code === 2) return tr('weather.partlyCloudy', 'Partly Cloudy');
            if (code === 3) return tr('weather.overcast', 'Overcast');
            if (code <= 48) return tr('weather.foggy', 'Foggy');
            if (code <= 57) return tr('weather.drizzle', 'Drizzle');
            if (code <= 67) return tr('weather.rain', 'Rain');
            if (code <= 77) return tr('weather.snow', 'Snow');
            if (code <= 82) return tr('weather.rainShowers', 'Rain Showers');
            if (code <= 86) return tr('weather.snowShowers', 'Snow Showers');
            if (code <= 99) return tr('weather.thunderstorm', 'Thunderstorm');
            return tr('weather.unknown', 'Unknown');
        },

        // Check if wind speed is extreme
        isExtremeWind(windSpeed, gusts) {
            if (gusts !== null && gusts >= 75) return 'dangerous'; // Hurricane force
            if (gusts !== null && gusts >= 50) return 'high'; // Damaging winds
            if (windSpeed !== null && windSpeed >= 50) return 'high';
            if (windSpeed !== null && windSpeed >= 30) return 'moderate';
            return null;
        },

        // Check if temperature is extreme
        isExtremeTemp(tempMax, tempMin) {
            if (tempMax !== null && tempMax >= 40) return 'extreme-heat'; // Dangerous heat
            if (tempMax !== null && tempMax >= 35) return 'high-heat'; // Very hot
            if (tempMin !== null && tempMin <= -30) return 'extreme-cold'; // Dangerous cold
            if (tempMin !== null && tempMin <= -20) return 'high-cold'; // Very cold
            return null;
        },

        // Format snowfall amount
        formatSnow(value) {
            if (value === null || value === 0) return null;
            if (value < 0.1) return null;
            if (typeof Units !== 'undefined') return Units.formatSnow(value, Units.isUS() ? 2 : 1);
            return `${value.toFixed(1)}cm`;
        },

        // Format wind speed
        formatWind(speed, gusts = null) {
            if (speed === null) return null;
            if (speed < 5) return null; // Don't show calm winds
            const speedText = typeof Units !== 'undefined'
                ? Units.formatSpeed(speed)
                : `${Math.round(speed)} km/h`;
            if (gusts && gusts > speed + 10) {
                const gustText = typeof Units !== 'undefined'
                    ? Units.formatSpeed(gusts)
                    : `${Math.round(gusts)} km/h`;
                return `${speedText} (${tr('weather.gusts', 'gusts')} ${gustText})`;
            }
            return speedText;
        },

        // Get extreme weather warning badge
        // These are Risky Weather's own illustrative thresholds, not official
        // meteorological alert classifications. Official warnings are linked
        // separately in the interface.
        getExtremeWeatherBadge(tempMax, tempMin, windSpeed, gusts, snow) {
            const warnings = [];
            
            const u = typeof Units !== 'undefined' ? Units : null;
            const temperatureText = value => u ? u.formatTemp(value) : `${value}°C`;
            const speedText = value => u ? u.formatSpeed(value) : `${value} km/h`;
            const snowText = value => u ? u.formatSnow(value, 1) : `${value} cm`;

            const tempWarning = this.isExtremeTemp(tempMax, tempMin);
            if (tempWarning === 'extreme-heat') warnings.push(tr('table.extremeHeat', 'Illustrative heat flag: max ≥{0}', temperatureText(40)));
            else if (tempWarning === 'high-heat') warnings.push(tr('table.extremeHeat', 'Illustrative heat flag: max ≥{0}', temperatureText(35)));
            else if (tempWarning === 'extreme-cold') warnings.push(tr('table.extremeCold', 'Illustrative cold flag: min ≤{0}', temperatureText(-30)));
            else if (tempWarning === 'high-cold') warnings.push(tr('table.extremeCold', 'Illustrative cold flag: min ≤{0}', temperatureText(-20)));
            
            const windWarning = this.isExtremeWind(windSpeed, gusts);
            if (windWarning === 'dangerous') warnings.push(tr('table.extremeWind', 'Illustrative wind flag: gusts ≥{0}', speedText(75)));
            else if (windWarning === 'high') warnings.push(tr('table.extremeWind', 'Illustrative wind flag: gusts ≥{0}', speedText(50)));
            
            if (snow !== null && snow >= 25) warnings.push(tr('table.extremeSnow', 'Illustrative snow flag: ≥{0}', snowText(25)));
            else if (snow !== null && snow >= 10) warnings.push(tr('table.extremeSnow', 'Illustrative snow flag: ≥{0}', snowText(10)));
            
            return warnings.length > 0 ? warnings.join(' • ') : null;
        }
    };
})();
