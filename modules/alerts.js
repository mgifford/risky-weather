/**
 * Alerts Module
 * Reads Environment Canada's official Atom alert feed for a coordinate.
 *
 * Environment Canada's old province feeds (alertsCap_on.xml) return 404.
 * The current coordinate feed is:
 *   https://weather.gc.ca/rss/alerts/<lat>_<lon>_e.xml
 * (meteo.gc.ca and _f for French).
 *
 * The feed is environmental-canada's own publication for the feed area; the
 * entries may cover a wider area or a particular highway. We show exactly
 * what the feed says, link to the official alert page, and never turn a
 * failed, empty or stale response into "no alerts".
 */

const Alerts = (() => {
    'use strict';

    const SOURCE_NAME = 'Environment Canada';
    const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
    const DEFAULT_TIMEOUT_MS = 6000;
    const homepage = 'https://weather.gc.ca/';

    function feedUrl(lat, lon, lang = 'en') {
        if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) return null;
        const isFrench = String(lang).toLowerCase().startsWith('fr');
        const host = isFrench ? 'meteo.gc.ca' : 'weather.gc.ca';
        const suffix = isFrench ? 'f' : 'e';
        return `https://${host}/rss/alerts/${Number(lat).toFixed(3)}_${Number(lon).toFixed(3)}_${suffix}.xml`;
    }

    function officialPageUrl(lat, lon, lang = 'en') {
        if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) return homepage;
        const isFrench = String(lang).toLowerCase().startsWith('fr');
        const base = isFrench ? 'https://meteo.gc.ca' : 'https://weather.gc.ca';
        const path = isFrench ? '/fr/previsions/index.html' : '/en/location/index.html';
        return `${base}${path}?coords=${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
    }

    function isTrustedAlertLink(url) {
        try {
            const parsed = new URL(url);
            return parsed.protocol === 'https:' &&
                /(^|\.)(weather\.gc\.ca|meteo\.gc\.ca|canada\.ca)$/.test(parsed.hostname);
        } catch (error) {
            return false;
        }
    }

    function decodeEntities(text) {
        const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
        return String(text || '')
            .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
            .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
            .replace(/&(amp|lt|gt|quot|apos|nbsp);/gi, (_, name) => named[name.toLowerCase()]);
    }

    function stripTags(text) {
        return String(text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function readTag(block, name) {
        const match = block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
        if (!match) return null;
        const raw = match[1].replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '');
        return stripTags(decodeEntities(raw)) || null;
    }

    function readLink(block) {
        const match = block.match(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/i);
        if (!match) return null;
        const href = decodeEntities(match[1]).trim();
        return isTrustedAlertLink(href) ? href : null;
    }

    function unavailable(reason, extra = {}) {
        return {
            state: 'unavailable',
            stale: false,
            alerts: [],
            reason,
            sourceName: SOURCE_NAME,
            sourceUrl: homepage,
            ...extra
        };
    }

    /**
     * Parse Atom XML text into a stateful result.
     * States: active, none, stale, unavailable.
     */
    function parseFeed(xmlText, options = {}) {
        const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now());
        const fetchedAt = options.fetchedAt || now.toISOString();
        const url = options.url || null;
        if (typeof xmlText !== 'string' || xmlText.trim() === '') {
            return unavailable('The Environment Canada response was empty.', { feedUrl: url, fetchedAt });
        }

        const firstEntry = xmlText.search(/<entry\b/i);
        if (firstEntry === -1) return unavailable('The Environment Canada response had no alert entries.', { feedUrl: url, fetchedAt });
        const header = xmlText.slice(0, firstEntry);
        const entriesMatches = [...xmlText.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)];
        if (entriesMatches.length === 0) return unavailable('The Environment Canada response had no readable alert entries.', { feedUrl: url, fetchedAt });

        const feedTitle = readTag(header, 'title') || 'Environment Canada weather alerts';
        // Prefer rel="related" for the official page; fall back to the first link.
        let officialPage = null;
        for (const match of header.matchAll(/<link\b[^>]*>/gi)) {
            if (!/rel\s*=\s*["']related["']/i.test(match[0])) continue;
            const hrefMatch = match[0].match(/href\s*=\s*["']([^"']+)["']/i);
            if (hrefMatch && isTrustedAlertLink(decodeEntities(hrefMatch[1]))) {
                officialPage = decodeEntities(hrefMatch[1]);
                break;
            }
        }
        const feedUpdatedText = readTag(header, 'updated');
        const parsedAlerts = entriesMatches.map(match => {
            const block = match[1];
            const title = readTag(block, 'title') || 'Environment Canada alert';
            const summary = readTag(block, 'summary') || '';
            const updatedText = readTag(block, 'updated') || readTag(block, 'published') || feedUpdatedText;
            const updatedMs = updatedText ? Date.parse(updatedText) : NaN;
            return {
                title,
                summary: summary.length > 500 ? summary.slice(0, 500) + '…' : summary,
                updated: Number.isFinite(updatedMs) ? new Date(updatedMs).toISOString() : null,
                link: readLink(block)
            };
        });

        const isNoAlertEntry = alertText => /^no watches or warnings in effect\b/i.test(alertText.trim());
        const activeAlerts = parsedAlerts.filter(alert => !isNoAlertEntry(alert.title));
        const hasNoAlertEntry = parsedAlerts.some(alert => isNoAlertEntry(alert.title));
        const hasActive = activeAlerts.length > 0;

        // Use the newest entry time for active alerts, and the feed update time
        // for a no-alert feed (a no-alert entry may not have changed for days).
        const times = [feedUpdatedText, ...parsedAlerts.map(alert => alert.updated)]
            .map(value => value ? Date.parse(value) : NaN)
            .filter(value => Number.isFinite(value));
        const referenceMs = times.length ? Math.max(...times) : NaN;

        if (!Number.isFinite(referenceMs)) {
            return unavailable('The Environment Canada feed had no usable timestamp, so its freshness cannot be verified.', {
                feedUrl: url, fetchedAt, feedTitle
            });
        }

        const referenceTime = new Date(referenceMs).toISOString();
        const stale = now.getTime() - referenceMs > STALE_AFTER_MS;
        const state = stale ? 'stale' : (hasActive ? 'active' : (hasNoAlertEntry ? 'none' : 'unavailable'));

        if (state === 'unavailable') {
            return unavailable('The Environment Canada feed did not contain an explicit no-alert or alert entry.', {
                feedUrl: url, fetchedAt, feedTitle, referenceTime
            });
        }

        return {
            state,
            stale,
            staleKind: stale ? (hasActive ? 'active' : 'none') : null,
            alerts: activeAlerts,
            reason: stale ? `The feed was last updated ${referenceTime} (more than 24 hours ago).` : null,
            feedTitle,
            feedUpdatedAt: referenceTime,
            fetchedAt,
            sourceName: SOURCE_NAME,
            sourceUrl: officialPage || homepage,
            feedUrl: url
        };
    }

    /**
     * Fetch and parse the coordinate-specific Environment Canada alert feed.
     * Never throws: failures become an explicit unavailable state.
     */
    async function load(options = {}) {
        const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now());
        const lang = options.lang || 'en';
        const fetchedAt = now.toISOString();
        const url = feedUrl(options.lat, options.lon, lang);
        if (!url) return unavailable('No alert feed is available for these coordinates.', { fetchedAt });
        const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
        if (!fetchImpl) return unavailable('This browser could not request the Environment Canada alert feed.', { feedUrl: url, fetchedAt });

        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timeoutId = controller
            ? setTimeout(() => controller.abort(), options.timeoutMs || DEFAULT_TIMEOUT_MS)
            : null;

        try {
            const response = await fetchImpl(url, controller ? { signal: controller.signal } : {});
            if (!response || !response.ok) {
                const status = response && response.status ? `HTTP ${response.status}` : 'no response';
                return unavailable(`Environment Canada returned ${status}.`, {
                    feedUrl: url, fetchedAt, officialUrl: officialPageUrl(options.lat, options.lon, lang)
                });
            }
            const text = await response.text();
            const result = parseFeed(text, { now, fetchedAt, url });
            result.officialUrl = officialPageUrl(options.lat, options.lon, lang);
            return result;
        } catch (error) {
            const timedOut = error && (error.name === 'AbortError' || /timeout|timed out/i.test(error.message || ''));
            return unavailable(
                timedOut
                    ? 'The Environment Canada alert feed timed out.'
                    : `The Environment Canada alert feed could not be reached (${error.message || 'network error'}).`,
                { feedUrl: url, fetchedAt, officialUrl: officialPageUrl(options.lat, options.lon, lang) }
            );
        } finally {
            if (timeoutId) clearTimeout(timeoutId);
        }
    }

    return {
        SOURCE_NAME,
        STALE_AFTER_MS,
        feedUrl,
        officialPageUrl,
        isTrustedAlertLink,
        parseFeed,
        load,
        unavailable
    };
})();
