/**
 * Emissions Module
 * Displays illustrative cumulative CO2 since a fixed, stated date.
 *
 * The old block implied "live" global emissions from the start of the current
 * year. This block now:
 *   - uses the fixed 1 Jan 2025 start date from ClimateData;
 *   - is explicitly a cumulative total since that date, not an estimate of
 *     current annual emissions;
 *   - says that current annual emissions are unknown;
 *   - shows whole GtCO2 only.
 *
 * Accessibility: aria-hidden numeric display, static accessible summary with
 * source/date/method, no live region, reduced-motion support and a pause button.
 */

const Emissions = (() => {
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

        const record = ClimateData.DATA_RECORD.cumulativeEmissions;
        const reduceMotion = prefersReducedMotion();

        container.innerHTML = `
            <div class="card-title">
                <h2 style="margin:0;">${record.label}</h2>
            </div>
            <div style="text-align: center; padding: 20px 0;">
                <div id="emissions-since-label" style="font-size: 0.9rem; color: var(--subtext); margin-bottom: 5px;">Cumulative since a fixed date</div>
                <div id="emissions-counter" aria-hidden="true" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 1.5rem; font-weight: 600; color: var(--text); line-height: 1.3;">Loading…</div>
                <p id="emissions-summary" class="climate-summary" style="margin:14px auto 0; max-width:60ch; text-align:left; font-size:0.92rem; line-height:1.55;"></p>
                <p style="margin-top:12px; font-size:0.85rem;">
                    <a href="${record.sourceUrl}" target="_blank" rel="noopener noreferrer" style="color: var(--highlight);">Legacy source: live-counter.py at commit ${ClimateData.REVIEWED_BASELINE_COMMIT} (unverified legacy input)</a>
                </p>
                <p style="margin-top:6px; font-size:0.8rem;">Rounded to the nearest whole GtCO2. A cumulative total since a stated date, not current annual emissions. Current annual emissions: unknown.</p>
                <p style="margin-top:8px;"><button type="button" class="climate-pause" aria-controls="emissions-counter">Pause display updates</button></p>
            </div>
        `;

        const labelEl = container.querySelector('#emissions-since-label');
        const counterEl = container.querySelector('#emissions-counter');
        const summaryEl = container.querySelector('#emissions-summary');
        const pauseButton = container.querySelector('.climate-pause');

        function update() {
            const display = ClimateData.getCumulativeEmissionsDisplay(new Date());
            if (counterEl) counterEl.textContent = display.text;
            if (labelEl) labelEl.textContent = 'Cumulative CO2 since ' + ClimateData.getReferenceLabel();
        }

        if (summaryEl) summaryEl.textContent = ClimateData.getCumulativeEmissionsSummary(new Date());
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
