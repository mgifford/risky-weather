/**
 * Carbon Live Module
 * Displays the same illustrative carbon budget countdown as carbon.js.
 *
 * The old "dynamic" block used its own interpretation of the legacy values and
 * could drift from modules/carbon.js. It now reads the same single source of
 * truth (ClimateData) and uses the same wording. The ?blocks=carbon-live URL
 * continues to work because the module name and render(containerId) signature
 * are unchanged.
 *
 * Accessibility: aria-hidden numeric display, static accessible summary with
 * source/date/method, no live region, reduced-motion support and a pause button.
 */

const CarbonLive = (() => {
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

        const record = ClimateData.DATA_RECORD.carbonBudget;
        const reduceMotion = prefersReducedMotion();

        container.innerHTML = `
            <div class="card-title">
                <h2 style="margin:0;">${record.label}</h2>
            </div>
            <div style="text-align: center; padding: 20px 0;">
                <div id="carbon-live-countdown" class="carbon-live-countdown" aria-hidden="true" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 1.2rem; font-weight: 600; line-height: 1.5;">Loading…</div>
                <p id="carbon-live-estimate-summary" class="climate-summary" style="margin:14px auto 0; max-width:60ch; text-align:left; font-size:0.92rem; line-height:1.55;"></p>
                <p style="margin-top:12px; font-size:0.85rem;">
                    <a class="carbon-live-ref" href="${record.sourceUrl}" target="_blank" rel="noopener noreferrer">Legacy source: live-counter.py at commit ${ClimateData.REVIEWED_BASELINE_COMMIT} (unverified legacy input)</a>
                </p>
                <p style="margin-top:6px; font-size:0.8rem;">Rounded to the nearest whole GtCO2. Legacy inputs, not a current estimate.</p>
                <p style="margin-top:8px;"><button type="button" class="climate-pause" aria-controls="carbon-live-countdown">Pause display updates</button></p>
            </div>
        `;

        const counterEl = container.querySelector('#carbon-live-countdown');
        const summaryEl = container.querySelector('#carbon-live-estimate-summary');
        const pauseButton = container.querySelector('.climate-pause');

        function update() {
            const display = ClimateData.getCarbonBudgetDisplay(new Date());
            if (counterEl) counterEl.textContent = display.text;
        }

        if (summaryEl) summaryEl.textContent = ClimateData.getCarbonBudgetSummary(new Date());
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
