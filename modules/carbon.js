/**
 * Carbon Module
 * Displays the illustrative carbon budget countdown.
 *
 * There is no hard-coded target date here any more. Every number and every
 * label comes from ClimateData (modules/climate_data.js), the single source of
 * truth. The display is an unverified legacy illustration, not a deadline.
 *
 * Accessibility: the auto-updating numeric display is aria-hidden. A static
 * paragraph carries the same rounded estimate plus its source, date and
 * method. Interval updates are never announced through a live region. The interval is
 * not started when the user prefers reduced motion, and a pause button is
 * provided for the remaining auto-updating case.
 */

const Carbon = (() => {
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
                <div id="carbon-countdown" class="carbon-countdown" aria-hidden="true" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 1.2rem; font-weight: 600; line-height: 1.5;">Loading…</div>
                <p id="carbon-estimate-summary" class="climate-summary" style="margin:14px auto 0; max-width:60ch; text-align:left; font-size:0.92rem; line-height:1.55;"></p>
                <p style="margin-top:12px; font-size:0.85rem;">
                    <a class="carbon-ref-link" href="${record.sourceUrl}" target="_blank" rel="noopener noreferrer">Legacy source: live-counter.py at commit ${ClimateData.REVIEWED_BASELINE_COMMIT} (unverified legacy input)</a>
                </p>
                <p style="margin-top:6px; font-size:0.8rem;">Rounded to the nearest whole GtCO2. Legacy inputs, not a current estimate.</p>
                <p style="margin-top:8px;"><button type="button" class="climate-pause" aria-controls="carbon-countdown">Pause display updates</button></p>
            </div>
        `;

        const counterEl = container.querySelector('#carbon-countdown');
        const summaryEl = container.querySelector('#carbon-estimate-summary');
        const pauseButton = container.querySelector('.climate-pause');

        function update() {
            const display = ClimateData.getCarbonBudgetDisplay(new Date());
            if (counterEl) counterEl.textContent = display.text;
        }

        // Static, readable summary: computed once, never announced by a live region.
        if (summaryEl) summaryEl.textContent = ClimateData.getCarbonBudgetSummary(new Date());
        update();

        if (reduceMotion) {
            // No animation: the static summary remains and the ticking display stays on its initial value.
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
