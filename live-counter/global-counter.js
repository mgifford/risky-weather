// global-counter.js
//
// Legacy widget, retired as a separate data source.
//
// It used to pick one of two counters at random for the day and extrapolate
// each from its own snapshot timestamp, using a second set of numbers that
// could drift from modules/climate_data.js. It now renders static, accessible
// summaries from the single source of truth (ClimateData). There is no ticker
// and no interval here, and the container is left empty (with an explanation)
// if the shared data module has not loaded.

document.addEventListener('DOMContentLoaded', function () {
    'use strict';

    const container = document.getElementById('risky-weather-global-counter');
    if (!container) {
        console.warn('Global counter widget container (#risky-weather-global-counter) not found.');
        return;
    }

    container.textContent = '';

    if (typeof ClimateData === 'undefined' || !ClimateData.DATA_RECORD) {
        const message = document.createElement('p');
        message.textContent = 'Climate estimates are unavailable because modules/climate_data.js did not load. No numbers are shown.';
        container.appendChild(message);
        return;
    }

    const record = ClimateData.DATA_RECORD;

    const heading = document.createElement('h2');
    heading.textContent = 'Illustrative legacy climate estimates — retired live counter';
    heading.style.marginTop = '0';
    container.appendChild(heading);

    const intro = document.createElement('p');
    intro.textContent = 'This old widget used to show one randomly chosen live counter with its own numbers. ' +
        'It now shows static summaries computed from the single shared data record. These are not current observations.';
    container.appendChild(intro);

    const carbonHeading = document.createElement('h3');
    carbonHeading.textContent = record.carbonBudget.label;
    container.appendChild(carbonHeading);

    const carbonSummary = document.createElement('p');
    carbonSummary.textContent = ClimateData.getCarbonBudgetSummary(new Date());
    container.appendChild(carbonSummary);

    const warmingHeading = document.createElement('h3');
    warmingHeading.textContent = record.warming.label;
    container.appendChild(warmingHeading);

    const warmingSummary = document.createElement('p');
    warmingSummary.textContent = ClimateData.getWarmingSummary(new Date());
    container.appendChild(warmingSummary);

    const provenance = document.createElement('p');
    provenance.textContent = 'Shared record ' + record.recordId + ' version ' + record.recordVersion +
        ', reviewed at baseline commit ' + record.reviewedBaselineCommit + '. ' + record.notice;
    container.appendChild(provenance);
});
