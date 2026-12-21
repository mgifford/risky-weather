/**
 * Connection module
 * Shows the browser's online/offline state without making background probe
 * requests. Browser online events are hints, not a guarantee that a weather
 * provider is reachable; fetch failures are handled separately by the UI.
 */

const Connection = (() => {
    let isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

    function init() {
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        const indicator = document.getElementById('connection-indicator');
        if (indicator) {
            indicator.title = 'Check connection status';
            indicator.addEventListener('click', manualCheck);
            indicator.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    manualCheck();
                }
            });
        }
        updateIndicator();
    }

    function handleOnline() {
        isOnline = true;
        updateIndicator();
        if (typeof UI !== 'undefined' && UI.setStatus) {
            UI.setStatus('You are online again. Reload or choose a location to refresh forecasts.');
        }
    }

    function handleOffline() {
        isOnline = false;
        updateIndicator();
        if (typeof UI !== 'undefined' && UI.setStatus) {
            UI.setStatus('You are offline. New forecasts and alerts cannot load; any data already on the page may be stale.');
        }
    }

    function updateIndicator() {
        const indicator = document.getElementById('connection-indicator');
        if (!indicator) return;

        if (isOnline) {
            indicator.style.display = 'none';
            indicator.removeAttribute('aria-label');
            return;
        }

        indicator.style.display = 'flex';
        const dot = indicator.querySelector('.connection-dot');
        const text = indicator.querySelector('.connection-text');
        if (dot) dot.style.background = '#f44336';
        if (text) text.textContent = 'Offline';
        indicator.title = 'Offline. New forecasts and alerts cannot load. Reload when your connection returns.';
        indicator.setAttribute('aria-label', 'Connection status: Offline. New forecasts and alerts cannot load.');
    }

    function getStatus() {
        return { online: isOnline };
    }

    /** Online status must come from the browser, not from an extra request. */
    function manualCheck() {
        isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
        updateIndicator();
        return getStatus();
    }

    return {
        init,
        getStatus,
        manualCheck,
        isOnline: () => isOnline
    };
})();

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', Connection.init);
} else {
    Connection.init();
}
