/**
 * Legacy live-counter data compatibility shim.
 *
 * This file no longer owns climate numbers. It used to define a second,
 * conflicting copy of the budget and warming values (including a deadline
 * anchored to its own generation date). The single source of truth is now
 * ClimateData in modules/climate_data.js. Load that script first; this file
 * only exposes a read-only compatibility view of the shared record.
 *
 * The values are UNVERIFIED LEGACY ILLUSTRATIONS, not current observations.
 */

const CONFIG_DATA = (() => {
    'use strict';

    const unavailable = Object.freeze({
        status: 'unavailable',
        notice: 'Load modules/climate_data.js first. The legacy live-counter data source is retired and does not define climate numbers.'
    });

    if (typeof ClimateData === 'undefined' || !ClimateData.DATA_RECORD) {
        return unavailable;
    }

    const record = ClimateData.DATA_RECORD;

    return Object.freeze({
        status: record.status,
        notice: record.notice,
        recordId: record.recordId,
        recordVersion: record.recordVersion,
        reviewedBaselineCommit: record.reviewedBaselineCommit,
        CARBON_AS_OF: record.carbonBudget.asOf,
        CARBON_REMAINING_BUDGET_GTCO2: record.carbonBudget.remainingBudgetGtCO2,
        CARBON_ANNUAL_EMISSIONS_GTCO2: record.carbonBudget.annualEmissionsGtCO2,
        WARMING_AS_OF: record.warming.asOf,
        WARMING_ANCHOR_C: record.warming.anchorWarmingC,
        WARMING_RATE_C_PER_SECOND: record.warming.rateCPerSecond
    });
})();
