/**
 * Internationalization Module
 * Handles multi-language support with browser default detection
 */

const I18n = (() => {
    const SUPPORTED_LANGUAGES = ['en', 'fr'];
    const DEFAULT_LANGUAGE = 'en';

    // Translation strings
    const translations = {
        en: {
            // Status messages
            'status.init': 'Initializing...',
            'status.checkingHistory': 'Checking History...',
            'status.savedLocation': 'Using Saved Location',
            'status.ipGeolocation': 'Using IP Geolocation',
            'status.requestingGeolocation': 'Requesting Browser Geolocation...',
            'status.geoSuccess': 'Geolocation Success',
            'status.loadingWeather': 'Loading Weather for {0}...',
            'status.weatherLoaded': 'Weather Loaded',
            'status.loadingHistorical': 'Loading Historical Data...',
            'status.historicalRateLimited': 'Historical data rate-limited. Try again later.',
            'status.stripesError': 'Stripes error: {0}',
            'status.apiError': 'API Error: {0}',
            'status.defaultLocation': 'Using Default Location: {0}',

            // UI Elements
            'ui.title': 'Risky Weather',
            'ui.subtitle': 'Comparing Models & Assessing Uncertainty',
            'ui.location': 'Location',
            'ui.scoreboard': '🏆 Model Scoreboard',
            'ui.winsSince': 'Wins since',
            'ui.versus': 'vs',
            'ui.today': '📊 Today\'s Forecast',
            'ui.highTemp': 'High Temp',
            'ui.currentConditions': 'Current Conditions',
            'ui.asOf': 'As of',
            'ui.feelsLike': 'Feels like',
            'ui.humidity': 'Humidity',
            'ui.wind': 'Wind',
            'ui.precipitation': 'Precipitation',
            'ui.sevenDay': '📅 7-Day Competition',
            'ui.yesterday': '🔍 Latest verified forecast',
            'ui.climateContext': '🌍 Climate Context',
            'ui.education': 'Understanding Weather & Risk',
            'ui.loadingLesson': 'Loading lesson...',
            'ui.historyTitle': '📜 On This Day in Climate History',
            'ui.historicalNormals': '📈 Historical Averages (Last 10 Years)',
            'ui.moreDetails': 'More Details',
            "location.source.shared": "Shared link location",
            "location.source.remembered": "Remembered location",
            "location.source.manual": "City chosen by you",
            "location.source.device": "Your device location (you gave permission)",
            "location.source.ip": "Approximate location from your IP address (may be inaccurate)",
            "location.source.example": "Example location, not your location",
            'ui.ecccAlmanacTitle': 'ECCC Almanac (Daily)',
            'ui.avgHigh': 'Average High',
            'ui.avgLow': 'Average Low',
            'ui.recordHigh': 'Record High',
            'ui.recordLow': 'Record Low',
               'ui.rollingWindowActual': 'Last {0} days (actual)',
               'ui.rollingWindowBaseline': '10-year {0}-day average',
               'ui.todayVsDaily': 'Today vs 10-year daily average',
               'ui.prevMonthVsBaseline': '{0} vs 10-year average',
               'ui.monthThisYear': 'This year (month)',
               'ui.baselineLabel': '10-year baseline',
               'ui.recordsLabel': 'Records',
               'ui.dataSourceArchive': 'Data: Open-Meteo Archive API',
               'ui.noRecentData': 'No recent data',
               'ui.atAverage': 'At 10-year average',
               'ui.deltaWarmer': '▲ {0} warmer',
               'ui.deltaCooler': '▼ {0} cooler',
            'ui.sourceECCC': 'Source: Environment Canada Almanac',
            'ui.ecccHistoricalLink': 'ECCC Historical Data (Today)',
            'ui.ecccAlmanacLink': 'ECCC Almanac (Today)',
            'ui.gdacsTitle': 'Global Disasters (GDACS)',
            'ui.gdacsSource': 'Source: GDACS RSS (last 7 days)',
            'ui.uncertaintyTitle': '🎯 Understanding Model Disagreement',
            'ui.uncertaintyDescription': 'These labels describe the spread between two model outputs for the same day. They are not a confidence score, a probability, or a guarantee of accuracy. Missing data is shown as not comparable. Agreement does not guarantee accuracy: models can share inputs, assumptions and errors.',
            'ui.resetLocation': 'Reset saved data',
            'ui.refreshLocation': '🔄 Refresh Location',
            'ui.viewCache': '📋 View Cache',
            'ui.shareLocation': '🔗 Share',
            'ui.toggleLanguage': '🌍 {0}',
            'ui.toggleLanguageLabel': 'Switch language to {0}',
            'status.languageChanged': 'Language changed to English.',
            'ui.linkCopied': 'Link copied to clipboard!',
            'ui.linkCopyFailed': 'Could not copy link. URL: {0}',
            'ui.searchCity': 'Search for a city...',

            // Model names
            'model.gem': 'GEM',
            'model.gemRegional': 'GEM Regional',
            'model.gemGlobal': 'GEM Global',
            'model.ecmwf': 'ECMWF',
            'model.gfs': 'GFS',
            'model.canada': 'GEM (Canada)',
            'model.euro': 'ECMWF (Euro)',
            'model.usa': 'GFS (USA)',

            // Data units
            'unit.celsius': '°C',
            'unit.percent': '%',
            'unit.rainRisk': 'Max {0}% hourly precipitation probability',

            // Cache Inspector
            'cache.title': '📋 Cache Inspector',
            'cache.location': '📍 Current Location',
            'cache.scores': '🏆 Model Scores',
            'cache.forecasts': '📅 Daily Forecasts Stored',
            'cache.keys': '🔑 All Stored Keys',
            'cache.rawJson': '📦 Raw JSON',
            'cache.city': 'City',
            'cache.latitude': 'Lat',
            'cache.longitude': 'Lon',
            'cache.ip': 'IP',
            'cache.noLocation': 'No location saved',
            'cache.noScores': 'No scores saved yet',
            'cache.noForecasts': 'No daily forecasts stored yet. Will save on next visit.',
            'cache.noData': 'No data stored',
            'cache.gemRegionalWins': 'GEM Regional Wins',
            'cache.gemGlobalWins': 'GEM Global Wins',
            'cache.ecmwfWins': 'ECMWF Wins',
            'cache.lastScored': 'Last Scored',
            'cache.gemForecast': 'GEM Forecast',
            'cache.ecmwfForecast': 'ECMWF Forecast',

            // Weather links
            'link.officialEnvironmentCanada': 'View Environment Canada Official',
            'link.windyMap': 'View Windy.com Forecast Map',
            'link.officialBBC': 'View BBC Weather',
            'link.officialNWS': 'View National Weather Service',
            'link.officialMeteoFrance': 'View Météo-France',
            'link.officialDeutscherWetterdienst': 'View Deutscher Wetterdienst',

            // Education
            'education.nextLesson': 'Next Lesson',

            // Stripes
            'stripes.title': 'Annual temperature deviation (1950-2023)',
            'stripes.description': 'Annual temperature deviation (1950-2023). <br><strong>Blue</strong> = Cooler than normal. <strong>Red</strong> = Warmer.',
            'stripes.start': '1950',
            'stripes.end': '2023',

            // Table headers
            'table.day': 'Day',
            'table.date': 'Date',
            'table.high': 'High',
            'table.low': 'Low',
            'table.rain': 'Rain %',

            // Precipitation legend
            'rain.legendTitle': 'Maximum hourly precipitation probability',
            'rain.lowRisk': 'Low',
            'rain.moderateRisk': 'Moderate',
            'rain.highRisk': 'High',
            'rain.veryHighRisk': 'Very high',

            // Weather conditions
            'weather.clear': 'Clear',
            'weather.mainlyClear': 'Mainly Clear',
            'weather.partlyCloudy': 'Partly Cloudy',
            'weather.overcast': 'Overcast',
            'weather.foggy': 'Foggy',
            'weather.drizzle': 'Drizzle',
            'weather.rain': 'Rain',
            'weather.snow': 'Snow',
            'weather.rainShowers': 'Rain Showers',
            'weather.snowShowers': 'Snow Showers',
            'weather.thunderstorm': 'Thunderstorm',

            // Extreme weather warnings
            'warning.extremeHeat': 'EXTREME HEAT',
            'warning.highHeat': 'Very Hot',
            'warning.extremeCold': 'EXTREME COLD',
            'warning.highCold': 'Very Cold',
            'warning.dangerousWinds': 'DANGEROUS WINDS',
            'warning.highWinds': 'High Winds',
            'warning.heavySnow': 'HEAVY SNOW',
            'warning.significantSnow': 'Significant Snow',

            // Weather details
            'weather.snowfall': 'Snow',
            'weather.wind': 'Wind',
            'weather.gusts': 'gusts',

            // Days of week
            'day.today': 'Today',
            'day.sunday': 'Sunday',
            'day.monday': 'Monday',
            'day.monday': 'Monday',
            'day.tuesday': 'Tuesday',
            'day.wednesday': 'Wednesday',
            'day.thursday': 'Thursday',
            'day.friday': 'Friday',
            'day.saturday': 'Saturday',
            "ui.useDeviceLocation": "Use my device location",
            "ui.useApproxLocation": "Approximate from my IP address",
            "ui.forgetLocation": "Forget saved location",
            "ui.clearHistory": "Clear forecast history",
            "ui.privacySummary": "Privacy, location and stored data",
            "ui.privacyIntro": "Risky Weather runs in your browser. There are no accounts, analytics or advertising. Requests send the selected coordinates to <a href=\"https://open-meteo.com/\" target=\"_blank\" rel=\"noopener\">Open-Meteo</a> for forecast, geocoding and historical data. Environment Canada receives coordinates in the alert-feed path. Only if you choose those optional blocks do climate news RSS feeds and Climate Action Tracker send requests through public CORS proxies.",
            "ui.privacyChoices": "Nothing asks for your device location or your IP address until you press the matching button. \u201cUse my device location\u201d asks your browser for a precise position. \u201cApproximate from my IP address\u201d sends a request to ipwho.is; VPN and network routing can make the result wrong. Manual city search needs neither. Selected coordinates and forecast history are kept only in this browser\u2019s local storage; share links round coordinates to two decimals (about 1 km). No IP address is stored or written to the URL.",
            "ui.privacyStorage": "Storage retains at most 31 collection dates per location and no more than 180 days relative to that location\u2019s newest saved date. Use the buttons below to remember, forget, clear or reset data. \u201cReset saved data\u201d removes app data but keeps your theme and language preference.",
            "ui.unitsLabel": "Measurement units",
            "ui.unitsAuto": "Automatic (from the selected location)",
            "ui.unitsMetric": "Metric (\u00b0C, km/h, mm, cm)",
            "ui.unitsUS": "US customary (\u00b0F, mph, in)",
            "ui.compareModels": "Models to compare",
            "ui.modelA": "Model A",
            "ui.modelB": "Model B",
            "ui.useDefaultModels": "Use default models",
            "ui.modelsHelp": "Only two models are requested. GEM Regional is available with Canadian country metadata. GEM Global can fill GEM Regional gaps and is not independent evidence. These model series are not official forecasts.",
            "ui.modelUnavailable": "unavailable for this location",
            "ui.modelSelectedOther": "selected as the other model",
            "ui.modelsInvalid": "Choose two different models.",
            "ui.modelsUnavailable": "That model combination is not available for this location. Default models are being used.",
            "ui.modelsUpdated": "Model comparison: {0} and {1}.",
            "projection.pageTitle": "Local climate projections | Risky Weather",
            "projection.title": "Local climate projections (experimental)",
            "projection.intro": "Compare two 30-year periods using downscaled climate models for one location. These are modelled period summaries, not a forecast for a particular future day.",
            "projection.back": "Back to the weather comparison",
            "projection.language": "Fran\u00e7ais",
            "projection.locationHeading": "Location",
            "projection.locationHelp": "Search for a city. Search is only sent when you press Search.",
            "projection.searchLabel": "City search",
            "projection.searchPlaceholder": "For example, Ottawa or London",
            "projection.searchButton": "Search",
            "projection.useExample": "Use example location: Ottawa",
            "projection.example": "Example location, not your location: Ottawa, Ontario, Canada.",
            "projection.selectedLocation": "Selected location: {0}",
            "projection.noLocation": "No location selected. Choose a city or use the example location.",
            "projection.searching": "Searching for cities...",
            "projection.noResults": "No matching cities were found. Try another search.",
            "projection.resultsCount": "{0} cities found. Choose one.",
            "projection.searchError": "City search failed. Check your connection and try again.",
            "projection.settingsHeading": "Compare two periods",
            "projection.periods": "Baseline: 1981\u20132010. Comparison period: 2011\u20132040. Same model, same location.",
            "projection.metricLabel": "Climate measure",
            "projection.metric.meanTemperature": "Mean daily temperature",
            "projection.metric.hotDays": "Days with daily maximum above 30\u00b0C",
            "projection.metric.warmNights": "Warm nights with daily minimum above 20\u00b0C",
            "projection.metric.precipitationTotal": "Total precipitation",
            "projection.loadButton": "Show climate projection",
            "projection.loading": "Loading climate model summary...",
            "projection.needLocation": "Choose a location first.",
            "projection.error": "The climate projection could not be loaded: {0}",
            "projection.resultsHeading": "Modelled change",
            "projection.headline": "{0}: median change {1}, range {2} to {3} across {4} models.",
            "projection.headlineUnavailable": "No comparable model results are available for this measure.",
            "projection.chartHeading": "Model changes",
            "projection.chartHelp": "Bars show the change from the baseline period. Positive values are to the right. The table below has the same values.",
            "projection.tableHeading": "Data table",
            "projection.tableCaption": "Modelled change in {0} from 1981\u20132010 to 2011\u20132040 at {1}.",
            "projection.model": "Model",
            "projection.baseline": "1981\u20132010",
            "projection.future": "2011\u20132040",
            "projection.change": "Change",
            "projection.coverage": "Daily coverage",
            "projection.notAvailable": "Not available",
            "projection.days": "days",
            "projection.disclaimer": "These are climate model projections over 30-year periods. They are not forecasts for a specific date. The range is the spread across model runs, not a probability or confidence interval. The reviewed source does not support global warming level labels, scenario comparison or calibrated probabilities.",
            "projection.source": "Source: Open-Meteo Climate API, seven downscaled CMIP6 HighResMIP models. Read the methodology (opens Markdown).",
            "projection.coverageNote": "Coverage shows the share of expected calendar days with a valid value.",
            "projection.ready": "Projection loaded with {0} comparable models.",
            "projection.modelsLabel": "Models (choose up to 3)",
            "projection.modelsHelp": "Choose up to 3 models. A 7-model, 30-year request measured 549.4 weighted API calls against a 600-per-minute limit, so this page does not request all seven.",
            "projection.modelsMin": "Choose at least one model.",
            "projection.modelsMax": "Choose no more than 3 models.",
            "projection.cached": "Showing a saved climate summary from {0}. It is cached in this browser for 30 days.",
            "projection.skip": "Skip to main content",
            "projection.searchResultsLabel": "Search results",
            "battle.analyzing": "Analysing stored forecasts\u2026",
            "battle.title": "Verified forecast comparisons",
            "battle.intro": "Saved forecasts are compared with Open-Meteo historical (reanalysis) observations after the forecast day has ended in the location's own time zone. Results are grouped by location and requested model pair, then by actual source pair and metric. Only common valid days from the requested pair are averaged. There is no overall winner: temperature errors are in degrees Celsius and precipitation amount errors are in millimetres.",
            "battle.counts": "Verified forecast days: {0}. Awaiting archive data: {1}. Stored forecast snapshots: {2}.",
            "battle.legacy": "{0} legacy record(s) are kept for reference but flagged unverified. Their location, probability window or provenance is ambiguous, so they are not scored and old win totals are not carried forward.",
            "battle.pending": "Some completed forecast days are still awaiting historical data. Archive data can arrive late. They are not counted as zero error or dry weather.",
            "battle.emptyTitle": "No verified forecasts yet",
            "battle.emptyNoRecords": "Forecasts are saved automatically when you visit. A forecast is compared only after its day has ended in the forecast location's time zone and historical data for that day is available.",
            "battle.emptyStored": "Your forecast is stored. Verification starts after the forecast day has ended in the location's time zone and the historical archive has data for it. Pending days are shown above and are never silently counted as zero error.",
            "battle.locationPair": "Location key: {0}. Requested pair: {1} and {2}.",
            "battle.groupCaption": "Mean absolute error on common valid days by metric for {0} and the requested model pair (lower is closer to the observation; this is not an overall winner)",
            "battle.measure": "Measure",
            "battle.commonDays": "Common valid days",
            "battle.distinctDays": "Distinct valid days",
            "battle.excluded": "Excluded",
            "battle.notScored": "Not scored",
            "battle.validDates": "Valid dates: {0} to {1}.",
            "battle.validDatesUnavailable": "Valid dates unavailable.",
            "battle.excludedReasons": "Excluded ({0}).",
            "battle.byLeadSummary": "{0}: results by lead time",
            "battle.byLeadCaption": "{0}: mean absolute error by lead time (common valid days only)",
            "battle.leadDays": "Lead time (days)",
            "battle.noContext": "No verified comparisons are available yet for this location and requested model pair. Other saved comparisons, if any, are below; no pooled label is used for them.",
            "battle.noGroups": "No comparable location and model-pair groups are available yet. Missing observations, missing predictions or shared actual sources are excluded, not turned into zero errors.",
            "battle.otherGroups": "Other saved location and model-pair comparisons ({0})",
            "battle.verifiedDays": "Verified days",
            "battle.daySummary": "{0} \u2014 forecast saved {1}, lead time {2} day(s).",
            "battle.daySummaryNoLead": "{0} \u2014 forecast saved {1}.",
            "battle.moreDays": "Showing the {0} most recent verified forecast days.",
            "battle.method": "Method: probability is not scored because the provider value is a maximum hourly probability, not a whole-day event probability. Temperature and precipitation amount use mean absolute error on the same valid date and lead time. Shared actual sources, fallback sources outside the requested pair, unknown provenance, missing values and incompatible units are excluded. These are educational comparisons, not an official forecast, warning service or decision-support tool.",
            "battle.failed": "Failed to load forecast comparisons.",
            "battle.unknownError": "Unknown error",

            "verification.leadTime": "Lead time: {0} day(s).",
            "verification.leadTimeUnavailable": "Lead time: not available.",
            "verification.savedCollected": "Forecast saved {0}; collected {1}. {2}",
            "verification.unknownTimeValue": "unknown",
            "verification.modelLine": "Model A: {0} ({1}). Model B: {2} ({3}).",
            "verification.fieldFromSource": "{0} from {1}",
            "verification.unknownSource": "Unknown source",
            "verification.fallbackSource": "Fallback source: {0}.",
            "verification.sourceUnknownFor": "Source unknown for {0}.",
            "verification.caption": "Verified forecast for {0}: forecasts, observation and absolute error by metric",
            "verification.measure": "Measure",
            "verification.observed": "Observed",
            "verification.forecastColumn": "{0} forecast",
            "verification.errorColumn": "{0} error",
            "verification.smallerError": "Smaller absolute error",
            "verification.notCompared": "Not compared",
            "verification.equalError": "Equal error",
            "verification.errorsExplanation": "Errors are absolute differences in the displayed metric unit (temperature in {0}, precipitation amount in {1}). \u201cNot scored\u201d means a prediction or observation was missing or invalid \u2014 it is not zero error. Only days with a valid value for both models are compared; a missing value is never treated as a loss.",
            "verification.notAvailable": "not available",
            "verification.probabilityNote": "Precipitation probability (maximum hourly value for the day, not a whole-day probability): {0} {1}; {2} {3}. Not scored. {4}",
            "verification.observationSource": "Observation source: {0} \u2014 {1}. Retrieved {2}. This is an estimate, not a direct station observation.",
            "verification.historicalData": "historical data",
            "verification.singleComparison": "A single comparison is an example. It does not show overall model superiority or calibration.",
            "verification.metric.tempMax": "Daily maximum temperature",
            "verification.metric.tempMin": "Daily minimum temperature",
            "verification.metric.precipAmount": "Total precipitation amount",

            "verification.probabilitySemanticsReason": "The provider field is a maximum hourly probability, not a probability for a defined whole-day event. Label it as such and do not Brier-score it.",
            "verification.dataKindReanalysis": "reanalysis / modelled historical data, not a direct station observation",

            "provenance.sevenDayCaption": "Seven-day model comparison. The percentage is the maximum hourly precipitation probability for that local day, not a whole-day chance of precipitation; that probability is provider-derived from ensemble members, not a deterministic model value. Temperatures are in {0}; precipitation amounts in {1}; snowfall in {2}.{3}",
            "provenance.collected": " Data collected {0}.",
            "provenance.fallbackFor": "{0} fallback for {1}.",
            "provenance.fallbackSource": "Fallback source",
            "provenance.field.tempMax": "max temperature",
            "provenance.field.tempMin": "min temperature",
            "provenance.field.precipProbabilityMax": "hourly precipitation probability",
            "provenance.field.precipAmount": "precipitation amount",
            "provenance.field.snowAmount": "snowfall",
            "provenance.field.windSpeedMax": "wind speed",
            "provenance.field.windGustsMax": "wind gusts",
            "provenance.field.weatherCode": "weather code",

            "cache.title": "\ud83d\udccb Cache Inspector",
            "cache.close": "Close cache inspector",
            "cache.loading": "Loading cache...",
            "cache.heading.currentLocation": "Current location",
            "cache.city": "City: {0}",
            "cache.latitude": "Latitude: {0}",
            "cache.longitude": "Longitude: {0}",
            "cache.ip": "IP: {0}",
            "cache.notAvailable": "Not available",
            "cache.noLocation": "No location saved",
            "cache.heading.verificationStatus": "Verification status",
            "cache.status.snapshots": "Normalized forecast snapshots: {0}",
            "cache.status.legacy": "Legacy unverified records: {0}",
            "cache.status.verificationResults": "Saved verification results: {0}",
            "cache.status.quarantined": "Provenance-quarantined records: {0}",
            "cache.status.size": "Approximate stored text size: {0} characters ({1} KB)",
            "cache.status.retention": "Retention: at most 31 collection dates per location and 180 days relative to that location's newest saved date",
            "cache.status.storageUnavailable": "Browser storage is unavailable; values are kept in memory for this visit only.",
            "cache.status.storagePersistent": "Browser storage: persistent for this browser",
            "cache.status.collectionDates": "Collection dates: {0} to {1}",
            "cache.status.coverage": "Coverage: {0} ({1}) \u2014 {2} snapshot(s)",
            "cache.unknown": "unknown",
            "cache.unnamedLocation": "Unnamed location",
            "cache.heading.latestProvenance": "Latest forecast provenance",
            "cache.latest.collected": "Collected: {0}",
            "cache.latest.line": "{0}: {1} fallback value(s){2}, {3} provider-derived probability value(s), {4} unknown-source value(s)",
            "cache.latest.sources": " from {0}",
            "cache.heading.allStoredKeys": "All stored app keys",
            "cache.appManagedValue": "App-managed value",
            "cache.noAppData": "No app data stored",
            "cache.heading.rawJson": "Raw JSON (location, history and verifications)",
            "cache.noReadableJson": "No readable JSON",
            "cache.serializeError": "Could not serialize stored data: {0}",
            "cache.unknownError": "unknown error",
            "cache.description.user_loc_v6": "Your saved location (city, latitude, longitude)",
            "cache.description.history_v7": "Up to 31 collection dates per location of normalized forecast snapshots",
            "cache.description.verifications_v7": "Verification results, keyed by record and valid date",
            "cache.description.app_units": "Measurement unit preference (auto, metric or US customary)",
            "cache.description.migration_v7": "Timestamp and note about legacy v6 data migration",
            "cache.description.forecast_cache_v1": "Last successful forecast/current response per location with retrieval time; shown only after a failed refresh and marked stale",
            "cache.description.provenance_migration_v1": "One-time provenance migration record",
            "cache.description.history_provenance_quarantine_v1": "Raw old records with ambiguous date-only provenance, kept for inspection only",
            "cache.description.verifications_provenance_quarantine_v1": "Verification results derived from quarantined old records; excluded from scoring",
            "cache.description.forecast_cache_provenance_quarantine_v1": "Old cached forecasts without by-model provenance; excluded from reuse",
            "cache.description.history_v6": "Legacy v6 forecasts \u2014 retained but marked unverified and not scored",
            "cache.description.scoreboard_v6": "Legacy v6 scoreboard \u2014 retained but no longer used or displayed",
            "cache.description.last_scored_date_v6": "Legacy v6 last-scored date \u2014 not used",
            "cache.description.preferredTheme": "Theme preference (system, light or dark)",
            "cache.description.appLanguage": "Language preference (English or French)",

        },
        fr: {
            // Messages d'état
            'status.init': 'Initialisation...',
            'status.checkingHistory': 'Vérification de l\'historique...',
            'status.savedLocation': 'Utilisation de l\'emplacement enregistré',
            'status.ipGeolocation': 'Utilisation de la géolocalisation IP',
            'status.requestingGeolocation': 'Demande de géolocalisation du navigateur...',
            'status.geoSuccess': 'Succès de la géolocalisation',
            'status.loadingWeather': 'Chargement de la météo pour {0}...',
            'status.weatherLoaded': 'Météo chargée',
            'status.loadingHistorical': 'Chargement des données historiques...',
            'status.historicalRateLimited': 'Données historiques limitées par le débit. Réessayez plus tard.',
            'status.stripesError': 'Erreur des rayures : {0}',
            'status.apiError': 'Erreur API : {0}',
            'status.defaultLocation': 'Utilisation de l\'emplacement par défaut : {0}',

            // Éléments UI
            'ui.title': 'Météo Risquée',
            'ui.subtitle': 'Comparaison de modèles et évaluation de l\'incertitude',
            'ui.location': 'Emplacement',
            'ui.scoreboard': '🏆 Tableau des scores',
            'ui.winsSince': 'Victoires depuis',
            'ui.versus': 'contre',
            'ui.today': '📊 Prévisions d\'aujourd\'hui',
            'ui.highTemp': 'Température maximale',
            'ui.currentConditions': 'Conditions actuelles',
            'ui.asOf': 'Au',
            'ui.feelsLike': 'Ressenti',
            'ui.humidity': 'Humidité',
            'ui.wind': 'Vent',
            'ui.precipitation': 'Précipitations',
            'ui.sevenDay': '📅 Compétition de 7 jours',
            'ui.yesterday': '🔍 Dernière prévision vérifiée',
            'ui.climateContext': '🌍 Contexte climatique',
            'ui.education': 'Comprendre la météo et le risque',
            'ui.loadingLesson': 'Chargement de la leçon...',
            'ui.historyTitle': '📜 Ce jour dans l\'histoire du climat',
            'ui.historicalNormals': '📈 Moyennes historiques (10 dernières années)',
            'ui.moreDetails': 'Plus de détails',
            "location.source.shared": "Lieu partag\u00e9",
            "location.source.remembered": "Lieu m\u00e9moris\u00e9",
            "location.source.manual": "Ville choisie par vous",
            "location.source.device": "Votre position (autorisation accord\u00e9e)",
            "location.source.ip": "Position approximative par votre adresse IP (peut \u00eatre inexacte)",
            "location.source.example": "Lieu d\u2019exemple, pas votre lieu",
            'ui.ecccAlmanacTitle': 'Almanach ECCC (quotidien)',
            'ui.avgHigh': 'Moyenne maximale',
            'ui.avgLow': 'Moyenne minimale',
            'ui.recordHigh': 'Record maximal',
            'ui.recordLow': 'Record minimal',
               'ui.rollingWindowActual': 'Derniers {0} jours (données réelles)',
               'ui.rollingWindowBaseline': 'Moyenne sur {0} jours (10 ans)',
               'ui.todayVsDaily': "Aujourd'hui vs moyenne quotidienne (10 ans)",
               'ui.prevMonthVsBaseline': '{0} vs moyenne sur 10 ans',
               'ui.monthThisYear': 'Ce mois-ci (année en cours)',
               'ui.baselineLabel': 'Référence sur 10 ans',
               'ui.recordsLabel': 'Records',
               'ui.dataSourceArchive': 'Données : API Open-Meteo Archive',
               'ui.noRecentData': 'Aucune donnée récente',
               'ui.atAverage': 'À la moyenne sur 10 ans',
               'ui.deltaWarmer': '▲ {0} plus chaud',
               'ui.deltaCooler': '▼ {0} plus froid',
            'ui.sourceECCC': "Source : Almanach d'Environnement Canada",
            'ui.ecccHistoricalLink': "Données historiques ECCC (Aujourd'hui)",
            'ui.ecccAlmanacLink': "Almanach ECCC (Aujourd'hui)",
            'ui.gdacsTitle': 'Catastrophes mondiales (GDACS)',
            'ui.gdacsSource': 'Source : RSS GDACS (7 derniers jours)',
            'ui.uncertaintyTitle': '🎯 Comprendre le désaccord des modèles',
            'ui.uncertaintyDescription': 'Ces étiquettes décrivent l\'écart entre deux sorties de modèles pour le même jour. Ce n\'est pas un indice de confiance, une probabilité ni une garantie d\'exactitude. Les données manquantes sont indiquées comme non comparables. Un accord n\'est pas une preuve d\'exactitude : les modèles peuvent partager les mêmes données, hypothèses et erreurs.',
            'ui.resetLocation': 'Réinitialiser les données enregistrées',
            'ui.refreshLocation': '🔄 Rafraîchir l\'emplacement',
            'ui.viewCache': '📋 Afficher le cache',
            'ui.shareLocation': '🔗 Partager',
            'ui.toggleLanguage': '🌍 {0}',
            'ui.toggleLanguageLabel': 'Changer la langue en {0}',
            'status.languageChanged': 'Langue changée en français.',
            'ui.linkCopied': 'Lien copié dans le presse-papiers!',
            'ui.linkCopyFailed': 'Impossible de copier le lien. URL: {0}',
            'ui.searchCity': 'Rechercher une ville...',

            // Noms des modèles
            'model.gem': 'GEM',
            'model.gemRegional': 'GEM Régional',
            'model.gemGlobal': 'GEM Global',
            'model.ecmwf': 'ECMWF',
            'model.gfs': 'GFS',
            'model.canada': 'GEM (Canada)',
            'model.euro': 'ECMWF (Euro)',
            'model.usa': 'GFS (USA)',

            // Unités de données
            'unit.celsius': '°C',
            'unit.percent': '%',
            'unit.rainRisk': 'Probabilité horaire max. {0}%',

            // Inspecteur de cache
            'cache.title': '📋 Inspecteur de cache',
            'cache.location': '📍 Emplacement actuel',
            'cache.scores': '🏆 Scores des modèles',
            'cache.forecasts': '📅 Prévisions quotidiennes stockées',
            'cache.keys': '🔑 Toutes les clés stockées',
            'cache.rawJson': '📦 JSON brut',
            'cache.city': 'Ville',
            'cache.latitude': 'Lat',
            'cache.longitude': 'Lon',
            'cache.ip': 'IP',
            'cache.noLocation': 'Aucun emplacement enregistré',
            'cache.noScores': 'Aucun score enregistré',
            'cache.noForecasts': 'Aucune prévision quotidienne stockée. Sera sauvegardée à la prochaine visite.',
            'cache.noData': 'Aucune donnée stockée',
            'cache.gemRegionalWins': 'Victoires GEM Régional',
            'cache.gemGlobalWins': 'Victoires GEM Global',
            'cache.ecmwfWins': 'Victoires ECMWF',
            'cache.lastScored': 'Dernier score',
            'cache.gemForecast': 'Prévision GEM',
            'cache.ecmwfForecast': 'Prévision ECMWF',

            // Liens météo
            'link.officialEnvironmentCanada': 'Voir le rapport officiel d\'Environnement Canada',
            'link.windyMap': 'Voir la carte de prévision Windy.com',
            'link.officialBBC': 'Voir BBC Météo',
            'link.officialNWS': 'Voir le Service national de la météo',
            'link.officialMeteoFrance': 'Voir Météo-France',
            'link.officialDeutscherWetterdienst': 'Voir Deutscher Wetterdienst',

            // Éducation
            'education.nextLesson': 'Leçon suivante',

            // Rayures climatiques
            'stripes.title': 'Déviation de température annuelle (1950-2023)',
            'stripes.description': 'Déviation de température annuelle (1950-2023). <br><strong>Bleu</strong> = Plus froid que la normale. <strong>Rouge</strong> = Plus chaud.',
            'stripes.start': '1950',
            'stripes.end': '2023',

            // En-têtes de tableau
            'table.day': 'Jour',
            'table.date': 'Date',
            'table.high': 'Max',
            'table.low': 'Min',
            'table.rain': 'Pluie %',

            // Légende de probabilité de précipitations
            'rain.legendTitle': 'Probabilité horaire maximale de précipitations',
            'rain.lowRisk': 'Faible',
            'rain.moderateRisk': 'Modérée',
            'rain.highRisk': 'Élevée',
            'rain.veryHighRisk': 'Très élevée',

            // Conditions météorologiques
            'weather.clear': 'Dégagé',
            'weather.mainlyClear': 'Principalement dégagé',
            'weather.partlyCloudy': 'Partiellement nuageux',
            'weather.overcast': 'Couvert',
            'weather.foggy': 'Brouillard',
            'weather.drizzle': 'Bruine',
            'weather.rain': 'Pluie',
            'weather.snow': 'Neige',
            'weather.rainShowers': 'Averses',
            'weather.snowShowers': 'Averses de neige',
            'weather.thunderstorm': 'Orage',

            // Avertissements météorologiques extrêmes
            'warning.extremeHeat': 'CHALEUR EXTRÊME',
            'warning.highHeat': 'Très chaud',
            'warning.extremeCold': 'FROID EXTRÊME',
            'warning.highCold': 'Très froid',
            'warning.dangerousWinds': 'VENTS DANGEREUX',
            'warning.highWinds': 'Vents forts',
            'warning.heavySnow': 'NEIGE ABONDANTE',
            'warning.significantSnow': 'Neige importante',

            // Détails météorologiques
            'weather.snowfall': 'Neige',
            'weather.wind': 'Vent',
            'weather.gusts': 'rafales',

            // Jours de la semaine
            'day.today': 'Aujourd\'hui',
            'day.sunday': 'Dimanche',
            'day.monday': 'Lundi',
            'day.tuesday': 'Mardi',
            'day.wednesday': 'Mercredi',
            'day.thursday': 'Jeudi',
            'day.friday': 'Vendredi',
            'day.saturday': 'Samedi',
            "ui.useDeviceLocation": "Utiliser la localisation de mon appareil",
            "ui.useApproxLocation": "Localisation approximative par mon adresse IP",
            "ui.forgetLocation": "Oublier l\u2019emplacement enregistr\u00e9",
            "ui.clearHistory": "Effacer l\u2019historique des pr\u00e9visions",
            "ui.privacySummary": "Confidentialit\u00e9, localisation et donn\u00e9es enregistr\u00e9es",
            "ui.privacyIntro": "Risky Weather s\u2019ex\u00e9cute dans votre navigateur. Il n\u2019y a ni compte, ni analyse, ni publicit\u00e9. Les requ\u00eates envoient les coordonn\u00e9es s\u00e9lectionn\u00e9es \u00e0 <a href=\"https://open-meteo.com/\" target=\"_blank\" rel=\"noopener\">Open-Meteo</a> pour les pr\u00e9visions, le g\u00e9ocodage et les donn\u00e9es historiques. Environnement Canada re\u00e7oit les coordonn\u00e9es dans le chemin du flux d\u2019alertes. Les flux RSS de nouvelles climatiques et Climate Action Tracker n\u2019envoient des requ\u00eates par des mandataires CORS publics que si vous choisissez ces blocs facultatifs.",
            "ui.privacyChoices": "Rien ne demande la localisation de votre appareil ni votre adresse IP avant que vous appuyiez sur le bouton correspondant. \u00ab Utiliser la localisation de mon appareil \u00bb demande une position pr\u00e9cise au navigateur. \u00ab Localisation approximative par mon adresse IP \u00bb envoie une requ\u00eate \u00e0 ipwho.is; un VPN ou le routage r\u00e9seau peut rendre le r\u00e9sultat inexact. La recherche manuelle de ville ne requiert ni l\u2019un ni l\u2019autre. Les coordonn\u00e9es s\u00e9lectionn\u00e9es et l\u2019historique des pr\u00e9visions restent uniquement dans le stockage local de ce navigateur; les liens partag\u00e9s arrondissent les coordonn\u00e9es \u00e0 deux d\u00e9cimales (environ 1 km). Aucune adresse IP n\u2019est enregistr\u00e9e ni \u00e9crite dans l\u2019URL.",
            "ui.privacyStorage": "Le stockage conserve au plus 31 dates de collecte par emplacement et au plus 180 jours par rapport \u00e0 la date enregistr\u00e9e la plus r\u00e9cente de cet emplacement. Utilisez les boutons ci-dessous pour m\u00e9moriser, oublier, effacer ou r\u00e9initialiser les donn\u00e9es. \u00ab R\u00e9initialiser les donn\u00e9es enregistr\u00e9es \u00bb supprime les donn\u00e9es de l\u2019application mais conserve vos pr\u00e9f\u00e9rences de th\u00e8me et de langue.",
            "ui.unitsLabel": "Unit\u00e9s de mesure",
            "ui.unitsAuto": "Automatique (selon l\u2019emplacement s\u00e9lectionn\u00e9)",
            "ui.unitsMetric": "M\u00e9trique (\u00b0C, km/h, mm, cm)",
            "ui.unitsUS": "Unit\u00e9s am\u00e9ricaines (\u00b0F, mi/h, po)",
            "ui.compareModels": "Mod\u00e8les \u00e0 comparer",
            "ui.modelA": "Mod\u00e8le A",
            "ui.modelB": "Mod\u00e8le B",
            "ui.useDefaultModels": "Utiliser les mod\u00e8les par d\u00e9faut",
            "ui.modelsHelp": "Deux mod\u00e8les seulement sont demand\u00e9s. GEM R\u00e9gional est offert avec les m\u00e9tadonn\u00e9es de pays canadiennes. GEM Global peut combler les lacunes de GEM R\u00e9gional et ne constitue pas une source ind\u00e9pendante. Ces s\u00e9ries de mod\u00e8les ne sont pas des pr\u00e9visions officielles.",
            "ui.modelUnavailable": "indisponible pour cet emplacement",
            "ui.modelSelectedOther": "d\u00e9j\u00e0 s\u00e9lectionn\u00e9 pour l\u2019autre mod\u00e8le",
            "ui.modelsInvalid": "Choisissez deux mod\u00e8les diff\u00e9rents.",
            "ui.modelsUnavailable": "Cette combinaison de mod\u00e8les n\u2019est pas disponible pour cet emplacement. Les mod\u00e8les par d\u00e9faut sont utilis\u00e9s.",
            "ui.modelsUpdated": "Comparaison des mod\u00e8les : {0} et {1}.",
            "projection.pageTitle": "Projections climatiques locales | Risky Weather",
            "projection.title": "Projections climatiques locales (exp\u00e9rimentales)",
            "projection.intro": "Comparez deux p\u00e9riodes de 30 ans \u00e0 l\u2019aide de mod\u00e8les climatiques r\u00e9gionalis\u00e9s pour un lieu. Ce sont des r\u00e9sum\u00e9s mod\u00e9lis\u00e9s sur une p\u00e9riode, pas une pr\u00e9vision pour une journ\u00e9e future pr\u00e9cise.",
            "projection.back": "Retour \u00e0 la comparaison m\u00e9t\u00e9orologique",
            "projection.language": "English",
            "projection.locationHeading": "Lieu",
            "projection.locationHelp": "Recherchez une ville. La recherche n\u2019est envoy\u00e9e que lorsque vous appuyez sur Rechercher.",
            "projection.searchLabel": "Rechercher une ville",
            "projection.searchPlaceholder": "Par exemple, Ottawa ou London",
            "projection.searchButton": "Rechercher",
            "projection.useExample": "Utiliser le lieu d\u2019exemple : Ottawa",
            "projection.example": "Lieu d\u2019exemple, pas votre lieu : Ottawa (Ontario, Canada).",
            "projection.selectedLocation": "Lieu s\u00e9lectionn\u00e9 : {0}",
            "projection.noLocation": "Aucun lieu s\u00e9lectionn\u00e9. Choisissez une ville ou utilisez le lieu d\u2019exemple.",
            "projection.searching": "Recherche de villes...",
            "projection.noResults": "Aucune ville correspondante. Essayez une autre recherche.",
            "projection.resultsCount": "{0} villes trouv\u00e9es. Choisissez-en une.",
            "projection.searchError": "La recherche de ville a \u00e9chou\u00e9. V\u00e9rifiez votre connexion et r\u00e9essayez.",
            "projection.settingsHeading": "Comparer deux p\u00e9riodes",
            "projection.periods": "P\u00e9riode de r\u00e9f\u00e9rence : 1981\u20132010. P\u00e9riode de comparaison : 2011\u20132040. M\u00eame mod\u00e8le, m\u00eame lieu.",
            "projection.metricLabel": "Mesure climatique",
            "projection.metric.meanTemperature": "Temp\u00e9rature quotidienne moyenne",
            "projection.metric.hotDays": "Jours avec une temp\u00e9rature maximale quotidienne sup\u00e9rieure \u00e0 30 \u00b0C",
            "projection.metric.warmNights": "Nuits chaudes avec une temp\u00e9rature minimale quotidienne sup\u00e9rieure \u00e0 20 \u00b0C",
            "projection.metric.precipitationTotal": "Pr\u00e9cipitations totales",
            "projection.loadButton": "Afficher la projection climatique",
            "projection.loading": "Chargement du r\u00e9sum\u00e9 des mod\u00e8les climatiques...",
            "projection.needLocation": "Choisissez d\u2019abord un lieu.",
            "projection.error": "La projection climatique n\u2019a pas pu \u00eatre charg\u00e9e : {0}",
            "projection.resultsHeading": "Changement mod\u00e9lis\u00e9",
            "projection.headline": "{0} : changement m\u00e9dian {1}, plage de {2} \u00e0 {3} sur {4} mod\u00e8les.",
            "projection.headlineUnavailable": "Aucun r\u00e9sultat de mod\u00e8le comparable n\u2019est disponible pour cette mesure.",
            "projection.chartHeading": "Changements par mod\u00e8le",
            "projection.chartHelp": "Les barres montrent le changement par rapport \u00e0 la p\u00e9riode de r\u00e9f\u00e9rence. Les valeurs positives sont \u00e0 droite. Le tableau ci-dessous contient les m\u00eames valeurs.",
            "projection.tableHeading": "Tableau de donn\u00e9es",
            "projection.tableCaption": "Changement mod\u00e9lis\u00e9 pour {0} de 1981\u20132010 \u00e0 2011\u20132040 \u00e0 {1}.",
            "projection.model": "Mod\u00e8le",
            "projection.baseline": "1981\u20132010",
            "projection.future": "2011\u20132040",
            "projection.change": "Changement",
            "projection.coverage": "Couverture quotidienne",
            "projection.notAvailable": "Non disponible",
            "projection.days": "jours",
            "projection.disclaimer": "Ce sont des projections de mod\u00e8les climatiques sur des p\u00e9riodes de 30 ans. Elles ne sont pas des pr\u00e9visions pour une date pr\u00e9cise. La plage est l\u2019\u00e9tendue entre les ex\u00e9cutions de mod\u00e8les, pas une probabilit\u00e9 ni un intervalle de confiance. La source examin\u00e9e ne permet pas des \u00e9tiquettes de niveau de r\u00e9chauffement mondial, la comparaison de sc\u00e9narios ou des probabilit\u00e9s calibr\u00e9es.",
            "projection.source": "Source : API Climate d\u2019Open-Meteo, sept mod\u00e8les CMIP6 HighResMIP r\u00e9gionalis\u00e9s. Lire la m\u00e9thodologie (ouvre un fichier Markdown).",
            "projection.coverageNote": "La couverture indique la part des jours calendaires pr\u00e9vus qui ont une valeur valide.",
            "projection.ready": "Projection charg\u00e9e avec {0} mod\u00e8les comparables.",
            "projection.modelsLabel": "Mod\u00e8les (choisissez-en jusqu\u2019\u00e0 3)",
            "projection.modelsHelp": "Choisissez jusqu\u2019\u00e0 3 mod\u00e8les. Une requ\u00eate de 30 ans avec 7 mod\u00e8les a mesur\u00e9 549,4 appels API pond\u00e9r\u00e9s sur une limite de 600 par minute; cette page ne demande donc pas les sept.",
            "projection.modelsMin": "Choisissez au moins un mod\u00e8le.",
            "projection.modelsMax": "Choisissez au maximum 3 mod\u00e8les.",
            "projection.cached": "R\u00e9sum\u00e9 climatique enregistr\u00e9 affich\u00e9 depuis le {0}. Il est en cache dans ce navigateur pendant 30 jours.",
            "projection.skip": "Aller au contenu principal",
            "projection.searchResultsLabel": "R\u00e9sultats de recherche",
            "battle.analyzing": "Analyse des pr\u00e9visions enregistr\u00e9es\u2026",
            "battle.title": "Comparaisons de pr\u00e9visions v\u00e9rifi\u00e9es",
            "battle.intro": "Les pr\u00e9visions enregistr\u00e9es sont compar\u00e9es aux observations historiques (r\u00e9analyse) d\u2019Open-Meteo apr\u00e8s la fin du jour de pr\u00e9vision dans le fuseau horaire du lieu. Les r\u00e9sultats sont regroup\u00e9s par lieu et par paire de mod\u00e8les demand\u00e9e, puis par paire de sources r\u00e9elles et par mesure. Seuls les jours communs valides de la paire demand\u00e9e sont moyenn\u00e9s. Il n\u2019y a pas de gagnant global : les erreurs de temp\u00e9rature sont en degr\u00e9s Celsius et les erreurs de pr\u00e9cipitations en millim\u00e8tres.",
            "battle.counts": "Jours de pr\u00e9vision v\u00e9rifi\u00e9s : {0}. Donn\u00e9es d\u2019archive en attente : {1}. Instantan\u00e9s de pr\u00e9vision enregistr\u00e9s : {2}.",
            "battle.legacy": "{0} ancien(s) enregistrement(s) sont conserv\u00e9s \u00e0 titre de r\u00e9f\u00e9rence mais marqu\u00e9s non v\u00e9rifi\u00e9s. Leur lieu, leur fen\u00eatre de probabilit\u00e9 ou leur provenance sont ambigus; ils ne sont donc pas not\u00e9s et les anciens totaux de victoires ne sont pas repris.",
            "battle.pending": "Certains jours de pr\u00e9vision termin\u00e9s attendent encore les donn\u00e9es historiques. Les donn\u00e9es d\u2019archive peuvent arriver en retard. Ils ne sont pas compt\u00e9s comme une erreur nulle ou un temps sec.",
            "battle.emptyTitle": "Aucune pr\u00e9vision v\u00e9rifi\u00e9e pour le moment",
            "battle.emptyNoRecords": "Les pr\u00e9visions sont enregistr\u00e9es automatiquement lors de votre visite. Une pr\u00e9vision n\u2019est compar\u00e9e qu\u2019apr\u00e8s la fin de son jour dans le fuseau horaire du lieu et lorsque les donn\u00e9es historiques de ce jour sont disponibles.",
            "battle.emptyStored": "Votre pr\u00e9vision est enregistr\u00e9e. La v\u00e9rification commence apr\u00e8s la fin du jour de pr\u00e9vision dans le fuseau horaire du lieu et lorsque l\u2019archive historique dispose de ses donn\u00e9es. Les jours en attente sont indiqu\u00e9s ci-dessus et ne sont jamais compt\u00e9s silencieusement comme une erreur nulle.",
            "battle.locationPair": "Cl\u00e9 du lieu : {0}. Paire demand\u00e9e : {1} et {2}.",
            "battle.groupCaption": "Erreur absolue moyenne sur les jours valides communs par mesure pour {0} et la paire de mod\u00e8les demand\u00e9e (plus bas est plus proche de l\u2019observation; il ne s\u2019agit pas d\u2019un gagnant global)",
            "battle.measure": "Mesure",
            "battle.commonDays": "Jours valides communs",
            "battle.distinctDays": "Jours valides distincts",
            "battle.excluded": "Exclus",
            "battle.notScored": "Non not\u00e9",
            "battle.validDates": "Dates valides : {0} \u00e0 {1}.",
            "battle.validDatesUnavailable": "Dates valides indisponibles.",
            "battle.excludedReasons": "Exclus ({0}).",
            "battle.byLeadSummary": "{0} : r\u00e9sultats par d\u00e9lai de pr\u00e9vision",
            "battle.byLeadCaption": "{0} : erreur absolue moyenne par d\u00e9lai de pr\u00e9vision (jours valides communs seulement)",
            "battle.leadDays": "D\u00e9lai de pr\u00e9vision (jours)",
            "battle.noContext": "Aucune comparaison v\u00e9rifi\u00e9e n\u2019est encore disponible pour ce lieu et cette paire de mod\u00e8les demand\u00e9e. Les autres comparaisons enregistr\u00e9es, le cas \u00e9ch\u00e9ant, sont ci-dessous; aucune \u00e9tiquette commune n\u2019est utilis\u00e9e.",
            "battle.noGroups": "Aucun groupe comparable pour un lieu et une paire de mod\u00e8les n\u2019est encore disponible. Les observations manquantes, les pr\u00e9visions manquantes ou les sources r\u00e9elles partag\u00e9es sont exclues, elles ne sont pas transform\u00e9es en erreurs nulles.",
            "battle.otherGroups": "Autres comparaisons enregistr\u00e9es par lieu et paire de mod\u00e8les ({0})",
            "battle.verifiedDays": "Jours v\u00e9rifi\u00e9s",
            "battle.daySummary": "{0} \u2014 pr\u00e9vision enregistr\u00e9e le {1}, d\u00e9lai de {2} jour(s).",
            "battle.daySummaryNoLead": "{0} \u2014 pr\u00e9vision enregistr\u00e9e le {1}.",
            "battle.moreDays": "Affichage des {0} jours de pr\u00e9vision v\u00e9rifi\u00e9s les plus r\u00e9cents.",
            "battle.method": "M\u00e9thode : la probabilit\u00e9 n\u2019est pas not\u00e9e, car la valeur fournisseur est une probabilit\u00e9 horaire maximale, pas la probabilit\u00e9 d\u2019un \u00e9v\u00e9nement sur la journ\u00e9e. La temp\u00e9rature et les pr\u00e9cipitations utilisent l\u2019erreur absolue moyenne pour la m\u00eame date valide et le m\u00eame d\u00e9lai. Les sources r\u00e9elles partag\u00e9es, les sources de repli hors de la paire demand\u00e9e, les provenances inconnues, les valeurs manquantes et les unit\u00e9s incompatibles sont exclus. Ce sont des comparaisons \u00e9ducatives, pas une pr\u00e9vision officielle, un service d\u2019alerte ni un outil d\u2019aide \u00e0 la d\u00e9cision.",
            "battle.failed": "\u00c9chec du chargement des comparaisons de pr\u00e9visions.",
            "battle.unknownError": "Erreur inconnue",

            "verification.leadTime": "D\u00e9lai de pr\u00e9vision : {0} jour(s).",
            "verification.leadTimeUnavailable": "D\u00e9lai de pr\u00e9vision : non disponible.",
            "verification.savedCollected": "Pr\u00e9vision enregistr\u00e9e le {0} ; collect\u00e9e le {1}. {2}",
            "verification.unknownTimeValue": "inconnue",
            "verification.modelLine": "Mod\u00e8le A : {0} ({1}). Mod\u00e8le B : {2} ({3}).",
            "verification.fieldFromSource": "{0} de {1}",
            "verification.unknownSource": "Source inconnue",
            "verification.fallbackSource": "Source de repli : {0}.",
            "verification.sourceUnknownFor": "Source inconnue pour {0}.",
            "verification.caption": "Pr\u00e9vision v\u00e9rifi\u00e9e pour {0} : pr\u00e9visions, observation et erreur absolue par mesure",
            "verification.measure": "Mesure",
            "verification.observed": "Observ\u00e9",
            "verification.forecastColumn": "Pr\u00e9vision {0}",
            "verification.errorColumn": "Erreur {0}",
            "verification.smallerError": "Plus petite erreur absolue",
            "verification.notCompared": "Non compar\u00e9",
            "verification.equalError": "Erreur \u00e9gale",
            "verification.errorsExplanation": "Les erreurs sont des diff\u00e9rences absolues dans l\u2019unit\u00e9 affich\u00e9e de la mesure (temp\u00e9rature en {0}, pr\u00e9cipitations en {1}). \u00ab Non not\u00e9 \u00bb signifie qu\u2019une pr\u00e9vision ou une observation \u00e9tait manquante ou invalide \u2014 ce n\u2019est pas une erreur nulle. Seuls les jours ayant une valeur valide pour les deux mod\u00e8les sont compar\u00e9s; une valeur manquante n\u2019est jamais trait\u00e9e comme une perte.",
            "verification.notAvailable": "non disponible",
            "verification.probabilityNote": "Probabilit\u00e9 de pr\u00e9cipitations (valeur horaire maximale de la journ\u00e9e, pas la probabilit\u00e9 d\u2019un \u00e9v\u00e9nement sur toute la journ\u00e9e) : {0} {1} ; {2} {3}. Non not\u00e9e. {4}",
            "verification.observationSource": "Source d\u2019observation : {0} \u2014 {1}. R\u00e9cup\u00e9r\u00e9e le {2}. Il s\u2019agit d\u2019une estimation, pas d\u2019une observation directe de station.",
            "verification.historicalData": "donn\u00e9es historiques",
            "verification.singleComparison": "Une seule comparaison est un exemple. Elle ne montre pas une sup\u00e9riorit\u00e9 globale d\u2019un mod\u00e8le ni l\u2019\u00e9talonnage.",
            "verification.metric.tempMax": "Temp\u00e9rature maximale quotidienne",
            "verification.metric.tempMin": "Temp\u00e9rature minimale quotidienne",
            "verification.metric.precipAmount": "Pr\u00e9cipitations totales",

            "verification.probabilitySemanticsReason": "Le champ fournisseur est une probabilit\u00e9 horaire maximale, pas la probabilit\u00e9 d\u2019un \u00e9v\u00e9nement d\u00e9fini sur toute la journ\u00e9e. \u00c9tiquetez-le comme tel et ne le notez pas avec un score de Brier.",
            "verification.dataKindReanalysis": "r\u00e9analyse / donn\u00e9es historiques mod\u00e9lis\u00e9es, pas une observation directe de station",

            "provenance.sevenDayCaption": "Comparaison des mod\u00e8les sur sept jours. Le pourcentage est la probabilit\u00e9 horaire maximale de pr\u00e9cipitations pour ce jour local, pas la probabilit\u00e9 d\u2019un \u00e9v\u00e9nement sur toute la journ\u00e9e; cette probabilit\u00e9 est d\u00e9riv\u00e9e du fournisseur \u00e0 partir des membres d\u2019ensemble, pas une valeur d\u00e9terministe d\u2019un mod\u00e8le. Les temp\u00e9ratures sont en {0}; les quantit\u00e9s de pr\u00e9cipitations en {1}; la neige en {2}.{3}",
            "provenance.collected": " Donn\u00e9es collect\u00e9es le {0}.",
            "provenance.fallbackFor": "Source de repli {0} pour {1}.",
            "provenance.fallbackSource": "Source de repli",
            "provenance.field.tempMax": "temp\u00e9rature maximale",
            "provenance.field.tempMin": "temp\u00e9rature minimale",
            "provenance.field.precipProbabilityMax": "probabilit\u00e9 horaire de pr\u00e9cipitations",
            "provenance.field.precipAmount": "quantit\u00e9 de pr\u00e9cipitations",
            "provenance.field.snowAmount": "neige",
            "provenance.field.windSpeedMax": "vitesse du vent",
            "provenance.field.windGustsMax": "rafales",
            "provenance.field.weatherCode": "code m\u00e9t\u00e9orologique",

            "cache.title": "\ud83d\udccb Inspecteur du cache",
            "cache.close": "Fermer l\u2019inspecteur du cache",
            "cache.loading": "Chargement du cache\u2026",
            "cache.heading.currentLocation": "Emplacement actuel",
            "cache.city": "Ville : {0}",
            "cache.latitude": "Latitude : {0}",
            "cache.longitude": "Longitude : {0}",
            "cache.ip": "IP : {0}",
            "cache.notAvailable": "Non disponible",
            "cache.noLocation": "Aucun emplacement enregistr\u00e9",
            "cache.heading.verificationStatus": "Statut de v\u00e9rification",
            "cache.status.snapshots": "Instantan\u00e9s de pr\u00e9vision normalis\u00e9s : {0}",
            "cache.status.legacy": "Anciens enregistrements non v\u00e9rifi\u00e9s : {0}",
            "cache.status.verificationResults": "R\u00e9sultats de v\u00e9rification enregistr\u00e9s : {0}",
            "cache.status.quarantined": "Enregistrements en quarantaine de provenance : {0}",
            "cache.status.size": "Taille approximative du texte stock\u00e9 : {0} caract\u00e8res ({1} Ko)",
            "cache.status.retention": "Conservation : au plus 31 dates de collecte par lieu et 180 jours par rapport \u00e0 la date enregistr\u00e9e la plus r\u00e9cente de ce lieu",
            "cache.status.storageUnavailable": "Le stockage du navigateur est indisponible; les valeurs sont conserv\u00e9es en m\u00e9moire pour cette visite seulement.",
            "cache.status.storagePersistent": "Stockage du navigateur : persistant pour ce navigateur",
            "cache.status.collectionDates": "Dates de collecte : {0} \u00e0 {1}",
            "cache.status.coverage": "Couverture : {0} ({1}) \u2014 {2} instantan\u00e9(s)",
            "cache.unknown": "inconnu",
            "cache.unnamedLocation": "Lieu sans nom",
            "cache.heading.latestProvenance": "Derni\u00e8re provenance des pr\u00e9visions",
            "cache.latest.collected": "Collect\u00e9 : {0}",
            "cache.latest.line": "{0} : {1} valeur(s) de repli{2}, {3} valeur(s) de probabilit\u00e9 d\u00e9riv\u00e9e(s) du fournisseur, {4} valeur(s) de source inconnue",
            "cache.latest.sources": " de {0}",
            "cache.heading.allStoredKeys": "Toutes les cl\u00e9s d\u2019application stock\u00e9es",
            "cache.appManagedValue": "Valeur g\u00e9r\u00e9e par l\u2019application",
            "cache.noAppData": "Aucune donn\u00e9e d\u2019application stock\u00e9e",
            "cache.heading.rawJson": "JSON brut (emplacement, historique et v\u00e9rifications)",
            "cache.noReadableJson": "Aucun JSON lisible",
            "cache.serializeError": "Impossible de s\u00e9rialiser les donn\u00e9es stock\u00e9es : {0}",
            "cache.unknownError": "erreur inconnue",
            "cache.description.user_loc_v6": "Votre emplacement enregistr\u00e9 (ville, latitude, longitude)",
            "cache.description.history_v7": "Jusqu\u2019\u00e0 31 dates de collecte par lieu d\u2019instantan\u00e9s de pr\u00e9vision normalis\u00e9s",
            "cache.description.verifications_v7": "R\u00e9sultats de v\u00e9rification, index\u00e9s par enregistrement et date valide",
            "cache.description.app_units": "Pr\u00e9f\u00e9rence d\u2019unit\u00e9 de mesure (auto, m\u00e9trique ou coutumier am\u00e9ricain)",
            "cache.description.migration_v7": "Horodatage et note sur la migration des anciennes donn\u00e9es v6",
            "cache.description.forecast_cache_v1": "Derni\u00e8re r\u00e9ponse de pr\u00e9vision/conditions r\u00e9ussie par lieu, avec son heure de r\u00e9cup\u00e9ration; affich\u00e9e seulement apr\u00e8s un rafra\u00eechissement \u00e9chou\u00e9 et marqu\u00e9e comme p\u00e9rim\u00e9e",
            "cache.description.provenance_migration_v1": "Enregistrement unique de migration de la provenance",
            "cache.description.history_provenance_quarantine_v1": "Anciens enregistrements bruts aux provenances ambigu\u00ebs limit\u00e9es \u00e0 une date, conserv\u00e9s pour inspection seulement",
            "cache.description.verifications_provenance_quarantine_v1": "R\u00e9sultats de v\u00e9rification d\u00e9riv\u00e9s d\u2019anciens enregistrements en quarantaine; exclus de la notation",
            "cache.description.forecast_cache_provenance_quarantine_v1": "Anciennes pr\u00e9visions en cache sans provenance par mod\u00e8le; exclues de la r\u00e9utilisation",
            "cache.description.history_v6": "Anciennes pr\u00e9visions v6 \u2014 conserv\u00e9es mais marqu\u00e9es non v\u00e9rifi\u00e9es et non not\u00e9es",
            "cache.description.scoreboard_v6": "Ancien tableau de pointage v6 \u2014 conserv\u00e9 mais plus utilis\u00e9 ni affich\u00e9",
            "cache.description.last_scored_date_v6": "Ancienne date de derni\u00e8re notation v6 \u2014 non utilis\u00e9e",
            "cache.description.preferredTheme": "Pr\u00e9f\u00e9rence de th\u00e8me (syst\u00e8me, clair ou sombre)",
            "cache.description.appLanguage": "Pr\u00e9f\u00e9rence de langue (anglais ou fran\u00e7ais)",

        }
    };

    let currentLanguage = null;

    /**
     * Initialize i18n with browser language preference
     */
    function init() {
        // Get browser language (e.g., 'en-US' -> 'en')
        const browserLang = navigator.language?.split('-')[0]?.toLowerCase() || DEFAULT_LANGUAGE;
        
        // Use browser language if supported, otherwise default to English
        currentLanguage = SUPPORTED_LANGUAGES.includes(browserLang) ? browserLang : DEFAULT_LANGUAGE;
        
        // Check for saved language preference; a blocked store must not stop
        // this visit from using the browser language or an explicit toggle.
        try {
            const savedLang = localStorage.getItem('app_language');
            if (savedLang && SUPPORTED_LANGUAGES.includes(savedLang)) currentLanguage = savedLang;
        } catch (error) {
            console.warn('Language preference storage is unavailable; using this visit only.');
        }
        
        console.log(`I18n initialized with language: ${currentLanguage} (browser: ${browserLang})`);
        return currentLanguage;
    }

    /**
     * Get current language
     */
    function getCurrentLanguage() {
        return currentLanguage || DEFAULT_LANGUAGE;
    }

    /**
     * Set language
     */
    function setLanguage(lang) {
        if (!SUPPORTED_LANGUAGES.includes(lang)) {
            console.warn(`Language ${lang} not supported. Using ${DEFAULT_LANGUAGE}`);
            return DEFAULT_LANGUAGE;
        }
        currentLanguage = lang;
        try {
            localStorage.setItem('app_language', lang);
        } catch (error) {
            console.warn('Language preference could not be stored; keeping it for this visit.');
        }
        return lang;
    }

    /**
     * Get supported languages
     */
    function getSupportedLanguages() {
        return SUPPORTED_LANGUAGES;
    }

    /**
     * Get language name in current language
     */
    function getLanguageName(lang) {
        const names = {
            en: { en: 'English', fr: 'English' },
            fr: { en: 'Français', fr: 'Français' }
        };
        return names[lang]?.[getCurrentLanguage()] || lang;
    }

    /**
     * Translate a key, optionally with placeholders
     * Usage: t('status.loadingWeather', 'London')
     */
    function t(key, ...args) {
        const lang = getCurrentLanguage();
        let text = translations[lang]?.[key];
        
        if (!text) {
            // Fallback to English if translation missing
            text = translations[DEFAULT_LANGUAGE]?.[key];
        }
        
        if (!text) {
            console.warn(`Translation missing for key: ${key}`);
            return key;
        }

        // Replace placeholders {0}, {1}, etc.
        if (args.length > 0) {
            text = text.replace(/{(\d+)}/g, (match, index) => {
                return args[index] !== undefined ? args[index] : match;
            });
        }

        return text;
    }

    /**
     * Get all translations for current language (for use in templates)
     */
    function getAll() {
        return translations[getCurrentLanguage()] || translations[DEFAULT_LANGUAGE];
    }

    return {
        init,
        getCurrentLanguage,
        setLanguage,
        getSupportedLanguages,
        getLanguageName,
        t,
        getAll
    };
})();
