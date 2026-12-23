/**
 * RSS Module
 * Fetches and displays climate news from various RSS feeds
 * Uses CORS proxies with local caching for resilience
 */

const RSS = (() => {
    // List of available feeds
    const FEEDS = [
        { name: "Covering Climate Now", url: "https://coveringclimatenow.org/feed/" },
        { name: "Society of Environmental Journalists", url: "https://www.sej.org/rss.xml" },
        { name: "Washington Post Climate", url: "https://feeds.washingtonpost.com/rss/climate-environment" },
        { name: "BBC Science & Environment", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml" },
        { name: "The Daily Climate", url: "https://www.dailyclimate.org/feeds/feed.rss" },
        { name: "The Guardian Climate Crisis", url: "https://www.theguardian.com/environment/climate-crisis/rss" },
        { name: "The Economist Climate Change", url: "https://www.economist.com/climate-change/rss.xml" }
    ];

    // CORS Proxies to bypass browser restrictions
    const PROXIES = [
        "https://api.allorigins.win/raw?url=",
        "https://api.codetabs.com/v1/proxy?quest="
    ];

    // Cache settings
    const CACHE_KEY = 'riskyWeather:rssCache';
    const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

    /**
     * Get cached RSS data for a feed
     */
    function getCachedFeed(feedUrl) {
        try {
            const cache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
            const cached = cache[feedUrl];
            
            if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
                console.log(`Using cached RSS for ${feedUrl}`);
                return cached.xml;
            }
        } catch (e) {
            console.warn('Error reading RSS cache:', e);
        }
        return null;
    }

    /**
     * Save RSS data to cache
     */
    function cacheFeed(feedUrl, xmlString) {
        try {
            const cache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
            cache[feedUrl] = {
                xml: xmlString,
                timestamp: Date.now()
            };
            localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
        } catch (e) {
            console.warn('Error saving RSS cache:', e);
        }
    }

    /**
     * Fetch and parse an RSS feed with fallback to cache
     */
    async function fetchFeed(feedUrl) {
        // Try to fetch fresh data
        for (const proxy of PROXIES) {
            try {
                const response = await fetch(proxy + encodeURIComponent(feedUrl), {
                    signal: AbortSignal.timeout(10000)
                });
                if (!response.ok) throw new Error(`Proxy ${proxy} returned ${response.status}`);
                const text = await response.text();
                const parser = new DOMParser();
                const xml = parser.parseFromString(text, "text/xml");
                // Check if parsing failed (some browsers return an error document)
                if (xml.querySelector("parsererror")) throw new Error("XML parsing failed");
                
                // Cache the successful result
                cacheFeed(feedUrl, text);
                return xml;
            } catch (error) {
                console.warn(`Error fetching RSS feed via ${proxy}:`, error);
                // Continue to next proxy
            }
        }
        
        // All proxies failed - try cache as fallback
        const cachedXml = getCachedFeed(feedUrl);
        if (cachedXml) {
            console.log('All proxies failed, using cached RSS data');
            const parser = new DOMParser();
            return parser.parseFromString(cachedXml, "text/xml");
        }
        
        console.error("All RSS fetch attempts failed and no cache available.");
        return null;
    }

    /**
     * Extract items from parsed XML
     */
    function parseItems(xml, limit = 3) {
        const items = [];
        const entries = xml.querySelectorAll("item");
        
        for (let i = 0; i < Math.min(entries.length, limit); i++) {
            const entry = entries[i];
            const title = entry.querySelector("title")?.textContent || "No Title";
            const link = entry.querySelector("link")?.textContent || "#";
            const pubDate = entry.querySelector("pubDate")?.textContent || "";
            
            // Clean up date
            let dateStr = "";
            if (pubDate) {
                try {
                    dateStr = new Date(pubDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                } catch (e) {}
            }

            items.push({ title, link, date: dateStr });
        }
        return items;
    }

    /**
     * Render the RSS section
     */
    async function render(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        // Pick a random feed
        const feedConfig = FEEDS[Math.floor(Math.random() * FEEDS.length)];

        // Initial Loading State
        container.innerHTML = `
            <div class="card-title">
                <h2 style="margin:0;">📰 Climate News</h2>
                <span style="font-size: 0.8rem; color: var(--subtext); font-weight: normal;">via ${feedConfig.name}</span>
            </div>
            <div id="rss-content" style="min-height: 100px; display: flex; align-items: center; justify-content: center;">
                <span style="color: var(--subtext);">Loading news...</span>
            </div>
        `;

        const xml = await fetchFeed(feedConfig.url);
        const contentDiv = container.querySelector('#rss-content');

        if (!xml) {
            contentDiv.innerHTML = `<div style="text-align: center; color: var(--accent);">Unable to load news feed. Please try again later.</div>`;
            return;
        }

        const items = parseItems(xml);
        
        if (items.length === 0) {
            contentDiv.innerHTML = `<div style="text-align: center; color: var(--subtext);">No recent news found.</div>`;
            return;
        }

        // Build the list with DOM methods: feed titles and links are external
        // data and must never be interpreted as HTML.
        contentDiv.textContent = '';
        contentDiv.style.display = 'block';
        const list = document.createElement('ul');
        list.style.cssText = 'list-style: none; padding: 0; margin: 0;';

        const safeHttpUrl = href => {
            try {
                const parsed = new URL(href, window.location.href);
                return (parsed.protocol === 'https:' || parsed.protocol === 'http:') ? parsed.href : null;
            } catch (error) {
                return null;
            }
        };

        for (const item of items) {
            const li = document.createElement('li');
            li.style.cssText = 'margin-bottom: 12px; padding-bottom: 12px; border-bottom: 1px solid var(--border-color);';
            const href = safeHttpUrl(item.link);
            const titleEl = href ? document.createElement('a') : document.createElement('span');
            if (href) {
                titleEl.href = href;
                titleEl.target = '_blank';
                titleEl.rel = 'noopener noreferrer';
            }
            titleEl.textContent = item.title;
            titleEl.style.cssText = 'text-decoration: none; color: var(--text); font-weight: 600; display: block; margin-bottom: 4px;';
            li.appendChild(titleEl);

            const meta = document.createElement('div');
            meta.style.cssText = 'font-size: 0.75rem; color: var(--subtext);';
            meta.appendChild(document.createTextNode(item.date + ' • '));
            if (href) {
                const more = document.createElement('a');
                more.href = href;
                more.target = '_blank';
                more.rel = 'noopener noreferrer';
                more.textContent = 'Read more →';
                more.style.cssText = 'color: var(--highlight);';
                meta.appendChild(more);
            }
            li.appendChild(meta);
            list.appendChild(li);
        }
        contentDiv.appendChild(list);

        const moreSourceUrl = safeHttpUrl(feedConfig.url.replace('/feed/', '').replace('/rss.xml', ''));
        const moreWrap = document.createElement('div');
        moreWrap.style.cssText = 'text-align: right; margin-top: 10px; font-size: 0.8rem;';
        if (moreSourceUrl) {
            const moreLink = document.createElement('a');
            moreLink.href = moreSourceUrl;
            moreLink.target = '_blank';
            moreLink.rel = 'noopener noreferrer';
            moreLink.textContent = `More from ${feedConfig.name}`;
            moreLink.style.cssText = 'color: var(--highlight); text-decoration: underline;';
            moreWrap.appendChild(moreLink);
            contentDiv.appendChild(moreWrap);
        }
    }

    return {
        render
    };
})();
