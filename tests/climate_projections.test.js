'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

function setup() {
  const sandbox = createSandbox();
  sandbox.load('modules/units.js');
  sandbox.load('modules/climate_projections.js');
  return { CP: sandbox.get('ClimateProjections'), Units: sandbox.get('Units') };
}

function datesOfYear(year) {
  const dates = [];
  const date = new Date(Date.UTC(year, 0, 1));
  while (date.getUTCFullYear() === year) {
    dates.push(date.toISOString().slice(0, 10));
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return dates;
}

function responseFor(year, modelId, fields = {}) {
  const times = datesOfYear(year);
  const make = value => times.map((_, index) => {
    if (Array.isArray(value)) return value[index];
    return value;
  });
  const mean = make(fields.mean === undefined ? 10 : fields.mean);
  const max = make(fields.max === undefined ? 20 : fields.max);
  const min = make(fields.min === undefined ? 10 : fields.min);
  const precip = make(fields.precip === undefined ? 0 : fields.precip);
  const daily = { time: times };
  const units = { time: 'iso8601' };
  const suffix = modelId ? `_${modelId}` : '';
  daily[`temperature_2m_mean${suffix}`] = mean;
  daily[`temperature_2m_max${suffix}`] = max;
  daily[`temperature_2m_min${suffix}`] = min;
  daily[`precipitation_sum${suffix}`] = precip;
  units[`temperature_2m_mean${suffix}`] = '°C';
  units[`temperature_2m_max${suffix}`] = '°C';
  units[`temperature_2m_min${suffix}`] = '°C';
  units[`precipitation_sum${suffix}`] = 'mm';
  return { daily, daily_units: units };
}

test('period summaries compute means, threshold counts and sums with leap days', () => {
  const { CP } = setup();
  const max = datesOfYear(2020).map((_, index) => (index < 10 ? 31 : 20));
  const min = datesOfYear(2020).map((_, index) => (index < 5 ? 21 : 10));
  const response = responseFor(2020, 'MPI_ESM1_2_XR', { mean: 10, max, min, precip: 2 });
  const summary = CP.summarizePeriod(response, {
    modelId: 'MPI_ESM1_2_XR', latitude: 45, window: { startYear: 2020, endYear: 2020, label: '2020' }
  });
  assert.equal(summary.expectedDays, 366);
  assert.equal(summary.metrics.meanTemperature.validDays, 366);
  assert.equal(summary.metrics.meanTemperature.coverage, 1);
  assert.equal(summary.metrics.meanTemperature.value, 10);
  assert.equal(summary.metrics.hotDays.value, 10);
  assert.equal(summary.metrics.warmNights.value, 5);
  assert.equal(summary.metrics.precipitationTotal.value, 732);
  assert.equal(summary.metrics.meanTemperature.annual[0].year, 2020);
  assert.equal(summary.metrics.meanTemperature.annual[0].value, 10);
  assert.equal(CP.expectedDays(CP.BASELINE), 10957);
  assert.equal(CP.expectedDays(CP.FUTURE), 10958);
});

test('missing and invalid values lower coverage and never become zero', () => {
  const { CP } = setup();
  const times = datesOfYear(2001);
  const mean = times.map((_, index) => index < 40 ? null : 10);
  mean[100] = Number.NaN;
  mean[101] = '10';
  const response = responseFor(2001, 'MPI_ESM1_2_XR', { mean });
  const partial = CP.summarizePeriod(response, { modelId: 'MPI_ESM1_2_XR', window: { startYear: 2001, endYear: 2001 } });
  assert.equal(partial.metrics.meanTemperature.status, 'insufficient-coverage');
  assert.equal(partial.metrics.meanTemperature.value, null);
  assert.equal(partial.metrics.meanTemperature.validDays, 323);

  const acceptable = times.map((_, index) => index < 20 ? null : 10);
  const ok = CP.summarizePeriod(responseFor(2001, 'MPI_ESM1_2_XR', { mean: acceptable }), {
    modelId: 'MPI_ESM1_2_XR', window: { startYear: 2001, endYear: 2001 }
  });
  assert.equal(ok.metrics.meanTemperature.status, 'ok');
  assert.equal(ok.metrics.meanTemperature.validDays, 345);
  assert.equal(ok.metrics.meanTemperature.value, 10);
});

test('wrong units and missing model-suffixed fields are explicit unavailable states', () => {
  const { CP } = setup();
  const wrongUnit = responseFor(2020, 'MPI_ESM1_2_XR');
  wrongUnit.daily_units.temperature_2m_mean_MPI_ESM1_2_XR = '°F';
  const units = CP.summarizePeriod(wrongUnit, { modelId: 'MPI_ESM1_2_XR', window: { startYear: 2020, endYear: 2020 } });
  assert.equal(units.metrics.meanTemperature.status, 'incompatible-unit');
  assert.equal(units.metrics.meanTemperature.value, null);

  const otherModel = responseFor(2020, 'NICAM16_8S');
  const missing = CP.summarizePeriod(otherModel, { modelId: 'MPI_ESM1_2_XR', window: { startYear: 2020, endYear: 2020 } });
  assert.equal(missing.metrics.meanTemperature.status, 'unavailable');
  assert.equal(missing.metrics.meanTemperature.reason, 'missing-model-field');
  assert.equal(missing.metrics.meanTemperature.value, null);
});

test('comparePeriods keeps canonical deltas, handles a zero baseline and has no percent claim', () => {
  const { CP, Units } = setup();
  const baseline = responseFor(2000, 'MPI_ESM1_2_XR', { mean: 10, max: 25, min: 15, precip: 0 });
  const future = responseFor(2001, 'MPI_ESM1_2_XR', { mean: 12, max: 31, min: 21, precip: 1 });
  const result = CP.comparePeriods(baseline, future, {
    modelId: 'MPI_ESM1_2_XR', latitude: 45,
    baselineWindow: { startYear: 2000, endYear: 2000, label: '2000' },
    futureWindow: { startYear: 2001, endYear: 2001, label: '2001' }
  });
  assert.equal(result.metrics.meanTemperature.change, 2);
  assert.equal(result.metrics.hotDays.change, 365);
  assert.equal(result.metrics.warmNights.change, 365);
  assert.equal(result.metrics.precipitationTotal.baseline.value, 0);
  assert.equal(result.metrics.precipitationTotal.change, 365);
  assert.equal('relativeChange' in result.metrics.precipitationTotal, false);
  assert.equal('percentChange' in result.metrics.precipitationTotal, false);

  Units.setActiveSystem('us', null);
  assert.equal(Units.formatTempDelta(result.metrics.meanTemperature.change, 1), '3.6°F');
});

test('across-model summary is a median and range of model changes, not a probability interval', () => {
  const { CP } = setup();
  const comparisons = [2, 4, 10].map((change, index) => ({
    modelId: `model${index}`,
    metrics: { meanTemperature: { status: 'ok', change } }
  }));
  const summary = CP.summarizeChanges(comparisons);
  const mean = summary.metrics.meanTemperature;
  assert.equal(summary.modelCount, 3);
  assert.equal(mean.modelCount, 3);
  assert.equal(mean.medianChange, 4);
  assert.equal(mean.minChange, 2);
  assert.equal(mean.maxChange, 10);
  assert.equal(mean.values.length, 3);
  assert.equal('confidenceInterval' in mean, false);
  assert.equal('probability' in mean, false);
  assert.equal(summary.metrics.hotDays.modelCount, 0);
  assert.equal(summary.metrics.hotDays.medianChange, null);
});

test('seasons follow the calendar and flip for the southern hemisphere', () => {
  const { CP } = setup();
  const northernWinter = CP.seasonForDate('2020-12-15', 45);
  assert.equal(northernWinter.key, 'winter');
  assert.equal(northernWinter.seasonYear, 2021);
  const southernDecember = CP.seasonForDate('2020-12-15', -33);
  assert.equal(southernDecember.key, 'summer');
  assert.equal(southernDecember.seasonYear, 2021);
  assert.equal(CP.seasonForDate('2020-09-01', -33).key, 'spring');
  assert.equal(CP.seasonForDate('2020-03-01', -33).key, 'autumn');
  assert.equal(CP.seasonForDate('not-a-date', 45), null);
});

test('capabilities expose only the supported time-period mode', () => {
  const { CP } = setup();
  assert.equal(CP.CAPABILITIES.timePeriod, true);
  assert.equal(CP.CAPABILITIES.warmingLevels, false);
  assert.equal(CP.CAPABILITIES.scenarioSelection, false);
  assert.equal(CP.CAPABILITIES.probabilisticLikelihood, false);
  assert.equal(CP.MIN_COVERAGE, 0.9);
});

test('seasonal summaries use meteorological seasons and include the December boundary', () => {
  const { CP } = setup();
  const dates = [];
  const cursor = new Date(Date.UTC(2019, 11, 1));
  while (cursor <= new Date(Date.UTC(2020, 11, 31))) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  const values = dates.map(date => {
    const season = CP.seasonForDate(date, 45);
    if (season.name === 'winter') return 0;
    if (season.name === 'spring') return 10;
    if (season.name === 'summer') return 20;
    return 30;
  });
  const daily = { time: dates, temperature_2m_mean_MPI_ESM1_2_XR: values };
  const units = { time: 'iso8601', temperature_2m_mean_MPI_ESM1_2_XR: '°C' };
  const summary = CP.summarizePeriod({ daily, daily_units: units }, {
    modelId: 'MPI_ESM1_2_XR', latitude: 45,
    window: { startYear: 2020, endYear: 2020, label: '2020' }
  });
  const seasonal = summary.metrics.meanTemperature.seasonal;
  assert.equal(seasonal.winter.value, 0);
  assert.equal(seasonal.winter.validDays, 91);
  assert.equal(seasonal.winter.code, 'DJF');
  assert.equal(seasonal.spring.value, 10);
  assert.equal(seasonal.summer.value, 20);
  assert.equal(seasonal.autumn.value, 30);
  assert.equal(summary.metrics.meanTemperature.annual[0].expectedDays, 366);
});

test('threshold counts and precipitation sums are suppressed when one period is only partially covered', () => {
  const { CP } = setup();
  const baseline = responseFor(2000, 'MPI_ESM1_2_XR', { max: 20, precip: 1 });
  const future = responseFor(2001, 'MPI_ESM1_2_XR', { max: 20, precip: 1 });
  for (const field of ['temperature_2m_max', 'precipitation_sum']) {
    for (let i = 0; i < 20; i++) future.daily[`${field}_MPI_ESM1_2_XR`][i] = null;
  }
  const result = CP.comparePeriods(baseline, future, {
    modelId: 'MPI_ESM1_2_XR', latitude: 45,
    baselineWindow: { startYear: 2000, endYear: 2000 }, futureWindow: { startYear: 2001, endYear: 2001 }
  });
  assert.equal(result.future.metrics.hotDays.coverage > 0.9, true, 'fixture stays above the old 90% threshold');
  assert.equal(result.future.metrics.hotDays.status, 'insufficient-coverage');
  assert.equal(result.future.metrics.precipitationTotal.status, 'insufficient-coverage');
  assert.equal(result.metrics.hotDays.change, null);
  assert.equal(result.metrics.precipitationTotal.change, null);
});

test('mean-temperature changes require matching coverage shares', () => {
  const { CP } = setup();
  const baseline = responseFor(2000, 'MPI_ESM1_2_XR', { mean: 10 });
  const future = responseFor(2001, 'MPI_ESM1_2_XR', { mean: 12 });
  for (let i = 0; i < 20; i++) future.daily.temperature_2m_mean_MPI_ESM1_2_XR[i] = null;
  const windows = {
    modelId: 'MPI_ESM1_2_XR', latitude: 45,
    baselineWindow: { startYear: 2000, endYear: 2000 }, futureWindow: { startYear: 2001, endYear: 2001 }
  };
  const result = CP.comparePeriods(baseline, future, windows);
  assert.equal(result.baseline.metrics.meanTemperature.status, 'ok');
  assert.equal(result.future.metrics.meanTemperature.status, 'ok');
  assert.equal(result.metrics.meanTemperature.status, 'incomparable-coverage');
  assert.equal(result.metrics.meanTemperature.change, null);

  const equallyPartialFuture = responseFor(2002, 'MPI_ESM1_2_XR', { mean: 12 });
  for (let i = 0; i < 20; i++) equallyPartialFuture.daily.temperature_2m_mean_MPI_ESM1_2_XR[i] = null;
  const baselineWithSameMissing = responseFor(2001, 'MPI_ESM1_2_XR', { mean: 10 });
  for (let i = 0; i < 20; i++) baselineWithSameMissing.daily.temperature_2m_mean_MPI_ESM1_2_XR[i] = null;
  const equal = CP.comparePeriods(baselineWithSameMissing, equallyPartialFuture, {
    ...windows, baselineWindow: { startYear: 2001, endYear: 2001 }, futureWindow: { startYear: 2002, endYear: 2002 }
  });
  assert.equal(equal.metrics.meanTemperature.status, 'ok');
  assert.equal(equal.metrics.meanTemperature.change, 2);
});

test('duplicate, malformed, invalid-calendar and out-of-window dates invalidate projection summaries', () => {
  const { CP } = setup();
  const cases = [
    ['duplicate-date', (response) => { response.daily.time[5] = response.daily.time[4]; }],
    ['invalid-date-format', (response) => { response.daily.time[0] = '2020-1-1'; }],
    ['invalid-calendar-date', (response) => { response.daily.time[0] = '2021-02-29'; }],
    ['out-of-window-date', (response) => { response.daily.time[0] = '2018-12-31'; }]
  ];
  for (const [reason, corrupt] of cases) {
    const response = responseFor(2020, 'MPI_ESM1_2_XR');
    corrupt(response);
    const summary = CP.summarizePeriod(response, {
      modelId: 'MPI_ESM1_2_XR', latitude: 45, window: { startYear: 2020, endYear: 2020 }
    });
    for (const metric of Object.values(summary.metrics)) {
      assert.equal(metric.status, 'invalid-dates', reason);
      assert.equal(metric.reason, reason);
      assert.equal(metric.value, null);
    }
  }
});
