/**
 * Warming Module
 * Displays an illustrative linear warming extrapolation from the legacy anchor.
 *
 * This is NOT a measured global temperature and NOT a scientifically estimated
 * long-term warming level. The anchor, rate, date and labels come only from
 * ClimateData (modules/climate_data.js). Values are rounded to one decimal °C.
 *
 * Accessibility: aria-hidden numeric display, static accessible summary with
 * source/date/method, no live region, reduced-motion support and a pause button.
 */

const Warming = (() => {
    'use strict';

    const UPDATE_INTERVAL_MS = 60000;
    let intervalId = null;

    function prefersReducedMotion() {
        try {
            return typeof window !== 'undefined' &&
                typeof window.matchMedia === 'function' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        } catch (error) {
            return false;
        }
    }

    function destroy() {
        if (intervalId !== null) {
            clearInterval(intervalId);
            intervalId = null;
        }
    }

    function render(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        destroy();
        container.innerHTML = '';

        if (typeof ClimateData === 'undefined') {
            const error = document.createElement('p');
            error.textContent = 'Climate estimates are unavailable because modules/climate_data.js did not load. No numbers are shown.';
            container.appendChild(error);
            return;
        }

        const record = ClimateData.DATA_RECORD.warming;
        const reduceMotion = prefersReducedMotion();

        container.innerHTML = `
            <div class="card-title">
                <h2 style="margin:0;">${record.label}</h2>
            </div>
            <div style="text-align: center; padding: 20px 0;">
                <div id="warming-counter" aria-hidden="true" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 1.5rem; font-weight: 700; color: var(--accent); line-height: 1.3;">Loading…</div>
                <p id="warming-summary" class="climate-summary" style="margin:14px auto 0; max-width:60ch; text-align:left; font-size:0.92rem; line-height:1.55;"></p>
                <p style="margin-top:12px; font-size:0.85rem;">
                    <a href="${record.sourceUrl}" target="_blank" rel="noopener noreferrer" style="color: var(--highlight);">Legacy source: data.js at commit ${ClimateData.REVIEWED_BASELINE_COMMIT} (unverified legacy input)</a>
                </p>
                <p style="margin-top:6px; font-size:0.8rem;">Degrees Celsius (°C), rounded to one decimal. Not a current measured value.</p>
                <p style="margin-top:8px;"><button type="button" class="climate-pause" aria-controls="warming-counter">Pause display updates</button></p>
            </div>
        `;

        const counterEl = container.querySelector('#warming-counter');
        const summaryEl = container.querySelector('#warming-summary');
        const pauseButton = container.querySelector('.climate-pause');

        function update() {
            const display = ClimateData.getWarmingDisplay(new Date());
            if (counterEl) counterEl.textContent = display.text;
        }

        if (summaryEl) summaryEl.textContent = ClimateData.getWarmingSummary(new Date());
        update();

        if (reduceMotion) {
            if (pauseButton) pauseButton.hidden = true;
            return;
        }

        intervalId = setInterval(update, UPDATE_INTERVAL_MS);

        if (pauseButton) {
            pauseButton.addEventListener('click', () => {
                if (intervalId !== null) {
                    clearInterval(intervalId);
                    intervalId = null;
                    pauseButton.textContent = 'Resume display updates';
                } else {
                    update();
                    intervalId = setInterval(update, UPDATE_INTERVAL_MS);
                    pauseButton.textContent = 'Pause display updates';
                }
            });
        }
    }

    return { render, destroy };
})();
