import baseSettings from '../../../engine-defaults.json';
const engineSettings = {...baseSettings, enhancedAccuracy:true};
import React from 'react';
import { afterEach, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import NlPipeline from './NlPipeline.jsx';
import { DEFAULT_POLICY_TEXT, DEFAULT_RULES_TEXT, DEFAULT_USER_TEXT } from '../defaultContext.js';

vi.mock('vega-embed', () => ({ default: vi.fn(async () => ({ view: { finalize: vi.fn() } })) }));

afterEach(() => { vi.unstubAllGlobals(); window.localStorage.clear(); });
const defaultRules = JSON.parse(DEFAULT_RULES_TEXT);
const expectDefaultContext = () => {
  expect(screen.getByLabelText('User policy').value).toBe(DEFAULT_POLICY_TEXT);
  expect(screen.getByLabelText('Authenticated user').value).toBe(DEFAULT_USER_TEXT);
  expect(screen.getByLabelText('NL-to-SQL rules').value).toBe(DEFAULT_RULES_TEXT);
};
const user = { userId: 'user-101-manager', role: 'MANAGER', tenantId: 101 };
const policy = { allowedTables: ['employees'], deniedColumns: [] };
const sql = 'SELECT COUNT(*) AS headcount FROM employees WHERE tenant_id = 101 AND department_id = 1';
const CLASSIFY = '/api/classify-intent';
const GENERATE = '/api/generate-sql';
const PRESENT = '/api/present-result';
const PREDICT = '/api/predict-result';
const ANSWER = '/api/answer-result';
const answered = { status: 'SUCCESS', answered: true, skipped_reason: null, message: '', answer: 'There are 7 employees in your department.',
  row_count: 1, verification: { passed: true, numbers_in_answer: 1, unverified_values: [] }, model: 'test' };
const predicted = { status: 'SUCCESS', mode: 'FORECAST', intent: 'TREND_ANALYSIS', horizon: { value: 3, unit: 'MONTH', source: 'EXPLICIT' },
  strategy: { strategy: 'TEMPORAL_FORECAST', rationale: 'A measure tracked over time extends into future periods.' },
  readiness: { verdict: 'READY', reason: 'Ready.', warnings: [], checks: [] }, model: { model: 'HOLT', reason: 'Trend present.' },
  forecast: { generated: true, model: 'HOLT', model_reason: 'Trend present.', granularity: 'MONTH', horizon: 3, confidence_level: 0.95,
    points: [{ label: 'Jan 2025', predicted: 12, lower_bound: 10, upper_bound: 14 }], skipped_reason: '' },
  anomalies: { evaluated: true, historical_anomalies: [], predictive_warnings: [], skipped_reason: '' },
  strategy_result: { executed: true }, chart: null, chart_reason: 'none', summary: { text: 'Hires rise.', mode: 'DETERMINISTIC', claims: [] } };
const rendered = { status: 'SUCCESS', source: 'classification', intent: 'KPI_SINGLE_VALUE', row_count: 1, views: [
  { type: 'single_value', label: 'Single value', available: true, reason: '', notes: [], block: { label: 'Headcount', display_value: '7' } },
  { type: 'table', label: 'Table', available: true, reason: '', notes: [], block: { columns: [{ name: 'headcount', label: 'Headcount', align: 'right' }], rows: [{ headcount: 7 }], row_count: 1 } }
] };
const WAIT = { timeout: 3000 };

const reply = (body, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
const classified = (nlQuery, intent = 'KPI_SINGLE_VALUE', types = ['single_value'], prediction = false) =>
  ({ nl_query: nlQuery, intent, presentation_types: types, prediction_needed: prediction });
const bodiesFor = (fetch, url) => fetch.mock.calls.filter(([target]) => target === url).map(([, options]) => JSON.parse(options.body));

function fakeFetch(classify = (body) => reply(classified(body.nl_query))) {
  return vi.fn(async (url, options) => {
    const body = JSON.parse(options.body);
    if (url === CLASSIFY) return classify(body, options);
    if (url === PRESENT) return reply(rendered);
    if (url === PREDICT) return reply(predicted);
    if (url === ANSWER) return reply(answered);
    return reply(url === GENERATE
      ? { sql, question: 'How many employees?', user, effectivePolicy: policy, generation: { metadata: {}, injectedRules: body.rules } }
      : { status: 'COMPLETED', question: 'How many employees?', user, effectivePolicy: policy, resultId: 'result-1',
        decision: { passed: true, decision: 'PASS', checks: [], context: { userId: user.userId, role: user.role, tables: [], columns: [] } },
        result: { columns: [{ name: 'headcount' }], rows: [[7]], rowCount: 1, masking: { maskedCells: 0 } },
        presentationStatus: 'READY', presentation: { response: { blocks_emitted: ['ANSWER'], answer: { label: 'Count', display_value: '7' } }, prediction: {} }
      });
  });
}

const generateButton = () => screen.getByRole('button', { name: /Generate SQL|Classifying/ });
const continueButton = () => screen.queryByRole('button', { name: /Continue to SQL|Generating SQL/ });
const continueAnywayButton = () => screen.queryByRole('button', { name: 'Continue without classification' });
const card = () => screen.getByLabelText('Intent classification');
const typeQuestion = (value) => fireEvent.change(screen.getByLabelText('Natural language question'), { target: { value } });

async function classify(question) {
  if (question) typeQuestion(question);
  fireEvent.click(generateButton());
  await waitFor(() => expect(continueButton()).toBeTruthy(), WAIT);
}

async function generate() {
  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: JSON.stringify(policy) } });
  fireEvent.change(screen.getByLabelText('Authenticated user'), { target: { value: JSON.stringify(user) } });
  await classify('How many employees?');
  fireEvent.click(continueButton());
  await waitFor(() => expect(screen.getByLabelText('Generated SQL').value).toBe(sql));
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

it('classifies only after Generate SQL is clicked, with the admin defaults loaded, and generates no SQL until Continue', async () => {
  const question = 'Give me the gender distribution in my company';
  const fetch = fakeFetch((body) => reply(classified(body.nl_query, 'PROPORTION', ['table', 'pie_chart', 'bar_chart'])));
  vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />);
  typeQuestion(question);
  await new Promise((resolve) => setTimeout(resolve, 800));
  expect(fetch).not.toHaveBeenCalled();
  expect(continueButton()).toBeNull();

  await classify();
  expect(bodiesFor(fetch, CLASSIFY)).toEqual([{ nl_query: question }]);
  expect(within(card()).getByLabelText('Intent').textContent).toBe('Proportion');
  const badges = within(card()).getByLabelText('Presentation types');
  expect(within(badges).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Table', 'Pie chart', 'Bar chart']);
  expect(within(card()).getByLabelText('Prediction needed').textContent).toBe('No');
  expect(JSON.parse(within(card()).getByText('Structured JSON').parentElement.querySelector('pre').textContent))
    .toEqual(classified(question, 'PROPORTION', ['table', 'pie_chart', 'bar_chart']));
  expectDefaultContext();
  expect(bodiesFor(fetch, GENERATE)).toEqual([]);
  expect(screen.queryByLabelText('Generated SQL')).toBeNull();
});

it('shows a loading state and the prediction requirement for a forecast question', async () => {
  const pending = deferred();
  const question = 'Forecast monthly headcount for the next three months';
  vi.stubGlobal('fetch', fakeFetch(() => pending.promise));
  render(<NlPipeline />);
  typeQuestion(question);
  fireEvent.click(generateButton());
  expect(within(card()).getByRole('status').textContent).toMatch(/Classifying/);
  expect(generateButton().disabled).toBe(true);
  await act(async () => pending.resolve(reply(classified(question, 'TREND_ANALYSIS', ['table', 'line_chart'], true))));
  await waitFor(() => expect(continueButton()).toBeTruthy(), WAIT);
  expect(within(card()).getByLabelText('Prediction needed').textContent).toBe('Yes');
  expect(within(card()).getByLabelText('Intent').textContent).toBe('Trend analysis');
});

it('Continue to SQL sends the question, rules and engine settings, keeps the classification, and context edits do not reclassify', async () => {
  const fetch = fakeFetch(); vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generate();
  expect(bodiesFor(fetch, GENERATE)).toEqual([{ engineSettings, question: 'How many employees?', user, policy, rules: defaultRules }]);
  expect(bodiesFor(fetch, CLASSIFY)).toEqual([{ nl_query: 'How many employees?' }]);
  expect(within(card()).getByText('Single value')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: JSON.stringify({ ...policy, version: 2 }) } });
  expect(screen.getByLabelText('Generated SQL').value).toBe(sql);
  fireEvent.change(screen.getByLabelText('NL-to-SQL rules'), { target: { value: '{"constraints":[]}' } });
  expect(screen.queryByLabelText('Generated SQL')).toBeNull();
  expect(bodiesFor(fetch, CLASSIFY).length).toBe(1);
  expect(within(card()).getByText('Single value')).toBeTruthy();
  expect(continueButton().disabled).toBe(false);
});

it('cancels a classification when the question changes and ignores its late response', async () => {
  const pending = deferred();
  let signal;
  vi.stubGlobal('fetch', fakeFetch((body, options) => { signal = options.signal; return pending.promise; }));
  render(<NlPipeline />);
  typeQuestion('Old question');
  fireEvent.click(generateButton());
  await waitFor(() => expect(signal).toBeTruthy(), WAIT);
  typeQuestion('New question');
  expect(signal.aborted).toBe(true);
  await act(async () => pending.resolve(reply(classified('Old question', 'PROPORTION', ['pie_chart']))));
  expect(within(card()).queryByLabelText('Presentation types')).toBeNull();
  expect(within(card()).getByText(/Click Generate SQL to classify/)).toBeTruthy();
  expect(continueButton()).toBeNull();
  expect(generateButton().disabled).toBe(false);
});

it('rejects an invalid classification, offers Retry, and can continue without classification', async () => {
  let attempt = 0;
  const fetch = fakeFetch((body) => {
    attempt += 1;
    if (attempt === 1) return reply(classified('Show every salary'));
    if (attempt === 2) return reply({ ...classified(body.nl_query), intent: 'GENDER_SPLIT' });
    return reply({ code: 'CLASSIFICATION_UNAVAILABLE', message: 'The intent classifier could not be reached or timed out.' }, 503);
  });
  vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />);
  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: JSON.stringify(policy) } });
  fireEvent.change(screen.getByLabelText('Authenticated user'), { target: { value: JSON.stringify(user) } });
  typeQuestion('How many employees?');
  fireEvent.click(generateButton());
  await waitFor(() => expect(within(card()).getByRole('alert').textContent).toMatch(/different question/), WAIT);
  expect(continueButton()).toBeNull();
  fireEvent.click(within(card()).getByRole('button', { name: 'Retry classification' }));
  await waitFor(() => expect(within(card()).getByRole('alert').textContent).toMatch(/unsupported intent/), WAIT);
  fireEvent.click(within(card()).getByRole('button', { name: 'Retry classification' }));
  await waitFor(() => expect(within(card()).getByRole('alert').textContent).toMatch(/CLASSIFICATION_UNAVAILABLE/), WAIT);

  fireEvent.click(continueAnywayButton());
  await waitFor(() => expect(screen.getByLabelText('Generated SQL').value).toBe(sql));
  expect(bodiesFor(fetch, GENERATE)).toEqual([{ engineSettings, question: 'How many employees?', user, policy, rules: defaultRules }]);
});

it('sends the original question with edited SQL and invalidates old presentation when SQL changes', async () => {
  const fetch = fakeFetch(); vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generate();
  const edited = sql.replace('COUNT(*)', 'COUNT(id)');
  fireEvent.change(screen.getByLabelText('Generated SQL'), { target: { value: edited } });
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  await screen.findByLabelText('Direct answer');
  expect(bodiesFor(fetch, '/api/secure-query')).toEqual([{ sql: edited, question: 'How many employees?', user, policy, rules: defaultRules, execute: true }]);
  fireEvent.change(screen.getByLabelText('Generated SQL'), { target: { value: sql } });
  expect(screen.queryByLabelText('Direct answer')).toBeNull();
});

it('shows verified tenant repairs and clears their result when the SQL is edited', async () => {
  const fetch = fakeFetch();
  const base = fetch.getMockImplementation();
  fetch.mockImplementation(async (url, options) => {
    const response = await base(url, options);
    if (url !== '/api/secure-query') return response;
    return reply({ ...JSON.parse(await response.text()), tenantRewrite: {
      status: 'REPAIRED', applied: true, finalVerification: 'PASS', message: 'Missing tenant restriction added.',
      originalSql: 'SELECT COUNT(*) FROM employees', finalSql: sql,
      changes: [{ alias: 'employees', action: 'ADD_MISSING_TENANT_FILTER' }], findings: []
    } });
  });
  vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generate();
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  await waitFor(() => expect(screen.getByText('Repaired and verified')).toBeTruthy());
  expect(within(screen.getByLabelText('Tenant isolation repair')).getByLabelText('Final verified SQL').textContent).toBe(sql);
  fireEvent.change(screen.getByLabelText('Generated SQL'), { target: { value: sql + ' ' } });
  expect(screen.queryByLabelText('Final verified SQL')).toBeNull();
  expect(within(screen.getByLabelText('Tenant isolation repair')).getByText('Waiting')).toBeTruthy();
});

it('shows an isolation refusal with no final SQL or execution result', async () => {
  const fetch = fakeFetch();
  const base = fetch.getMockImplementation();
  fetch.mockImplementation((url, options) => url === '/api/secure-query' ? Promise.resolve(reply({
    status: 'BLOCKED', decision: { passed: false, decision: 'FAIL', checks: [], context: { tables: [], columns: [] } },
    tenantRewrite: { status: 'CANNOT_REPAIR', applied: false, finalVerification: 'FAIL',
      reasonCode: 'UNSUPPORTED_QUERY_SHAPE', message: 'Nested queries cannot currently be verified.' }
  })) : base(url, options));
  vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generate();
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  await waitFor(() => expect(screen.getByText('Cannot safely repair')).toBeTruthy());
  expect(within(screen.getByLabelText('Tenant isolation repair')).getByRole('alert').textContent).toMatch(/Nested queries cannot currently/);
  expect(screen.queryByLabelText('Final verified SQL')).toBeNull();
  expect(bodiesFor(fetch, PRESENT)).toEqual([]);
});

it('starts and resets with the admin defaults and uses pasted rules without overwriting inputs', async () => {
  const fetch = fakeFetch(); vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />);
  expectDefaultContext();
  const rules = { constraints: ['Order by headcount descending.'] };
  fireEvent.change(screen.getByLabelText('NL-to-SQL rules'), { target: { value: JSON.stringify(rules) } });
  await generate();
  expect(bodiesFor(fetch, GENERATE)).toEqual([{ engineSettings, question: 'How many employees?', user, policy, rules }]);
  expect(screen.getByLabelText('User policy').value).toBe(JSON.stringify(policy));
  expect(screen.getByLabelText('Authenticated user').value).toBe(JSON.stringify(user));
  expect(screen.getByLabelText('NL-to-SQL rules').value).toBe(JSON.stringify(rules));
  expect(screen.getByText('NL-to-SQL rules sent').parentElement.querySelector('pre').textContent).toBe(JSON.stringify(rules, null, 2));
  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: '{}' } });
  expect(screen.getByLabelText('Generated SQL').value).toBe(sql);
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
  expectDefaultContext();
  expect(within(card()).queryByLabelText('Presentation types')).toBeNull();
});

it('question changes clear the classification and SQL draft; identity changes preserve both', async () => {
  vi.stubGlobal('fetch', fakeFetch());
  render(<NlPipeline />); await generate();
  typeQuestion('Show employees');
  expect(screen.queryByLabelText('Generated SQL')).toBeNull();
  expect(within(card()).queryByLabelText('Presentation types')).toBeNull();
  expect(continueButton()).toBeNull();
  await generate();
  fireEvent.change(screen.getByLabelText('Authenticated user'), { target: { value: JSON.stringify({ userId: 'user-102-manager' }) } });
  expect(screen.getByLabelText('Generated SQL').value).toBe(sql);
  expect(within(card()).getByLabelText('Presentation types')).toBeTruthy();
});

it('retests the same edited SQL with each current policy and identity, clearing previous results without regeneration', async () => {
  const fetch = fakeFetch(); vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generate();
  const edited = sql.replace('COUNT(*)', 'COUNT(id)');
  fireEvent.change(screen.getByLabelText('Generated SQL'), { target: { value: edited } });
  const validate = () => fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  const secureCalls = () => bodiesFor(fetch, '/api/secure-query');
  validate();
  await screen.findByLabelText('Results', {}, WAIT);

  const testUser = { userId: 'user-102-manager', role: 'MANAGER', tenantId: 102 };
  const testPolicy = { ...policy, policyId: 'test-policy', deniedColumns: ['employees.id'] };
  // Exercise intermediate invalid text as well as a changed userId and tenant.
  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: '{' } });
  expect(screen.queryByLabelText('Results')).toBeNull();
  expect(screen.queryByLabelText('Direct answer')).toBeNull();
  expect(screen.queryByText('Query approved')).toBeNull();
  expect(screen.getByLabelText('Generated SQL').value).toBe(edited);
  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: JSON.stringify(testPolicy) } });
  fireEvent.change(screen.getByLabelText('Authenticated user'), { target: { value: JSON.stringify(testUser) } });
  validate();
  await screen.findByLabelText('Results', {}, WAIT);
  expect(secureCalls()[1]).toEqual({ sql: edited, question: 'How many employees?', user: testUser, policy: testPolicy, rules: defaultRules, execute: true });
  expect(bodiesFor(fetch, PRESENT)[1]).toEqual({ resultId: 'result-1', user: testUser, policy: testPolicy, rules: defaultRules,
    classification: { intent: 'KPI_SINGLE_VALUE', presentation_types: ['single_value'], prediction_needed: false } });

  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: JSON.stringify(policy) } });
  fireEvent.change(screen.getByLabelText('Authenticated user'), { target: { value: JSON.stringify({ ...testUser, tenantId: 101 }) } });
  validate();
  await screen.findByLabelText('Results', {}, WAIT);
  expect(secureCalls()[2]).toEqual({ sql: edited, question: 'How many employees?', user: { ...testUser, tenantId: 101 }, policy, rules: defaultRules, execute: true });
  expect(screen.getByLabelText('Generated SQL').value).toBe(edited);
  expect(bodiesFor(fetch, GENERATE)).toHaveLength(1);
  expect(bodiesFor(fetch, CLASSIFY)).toHaveLength(1);
});

it('rejects invalid testing context without losing SQL or submitting a verification request', async () => {
  const fetch = fakeFetch(); vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generate();
  const validate = () => fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  for (const text of ['{', '{}', '[]', '']) {
    fireEvent.change(screen.getByLabelText('User policy'), { target: { value: text } });
    validate();
    expect(bodiesFor(fetch, '/api/secure-query')).toHaveLength(0);
    expect(screen.getByLabelText('Generated SQL').value).toBe(sql);
  }
  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: JSON.stringify(policy) } });
  for (const text of ['{', '{}', '{"userId":" "}', '{"userId":123}']) {
    fireEvent.change(screen.getByLabelText('Authenticated user'), { target: { value: text } });
    validate();
    expect(bodiesFor(fetch, '/api/secure-query')).toHaveLength(0);
    expect(screen.getByLabelText('Generated SQL').value).toBe(sql);
  }
  fireEvent.change(screen.getByLabelText('Authenticated user'), { target: { value: JSON.stringify(user) } });
  validate();
  await screen.findByLabelText('Results', {}, WAIT);
  expect(bodiesFor(fetch, '/api/secure-query')).toHaveLength(1);
  expect(bodiesFor(fetch, GENERATE)).toHaveLength(1);
});

it('after execution shows the result in the classified formats, using the stored result', async () => {
  const fetch = fakeFetch(); vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generate();
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  const results = await screen.findByLabelText('Results', {}, WAIT);
  await waitFor(() => expect(within(results).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Single value', 'Table']), WAIT);
  expect(within(results).getByRole('tabpanel').textContent).toContain('Headcount7');
  expect(bodiesFor(fetch, PRESENT)).toEqual([{ resultId: 'result-1', user, policy, rules: defaultRules,
    classification: { intent: 'KPI_SINGLE_VALUE', presentation_types: ['single_value'], prediction_needed: false } }]);
  expect(bodiesFor(fetch, PREDICT)).toEqual([]);
  expect(JSON.stringify(bodiesFor(fetch, PRESENT))).not.toContain('rows');

  fireEvent.change(screen.getByLabelText('Generated SQL'), { target: { value: sql.replace('COUNT(*)', 'COUNT(id)') } });
  expect(screen.queryByLabelText('Results')).toBeNull();
});

it('without a classification asks for formats chosen from the data', async () => {
  const fetch = fakeFetch(() => reply({ code: 'CLASSIFICATION_UNAVAILABLE', message: 'offline' }, 503)); vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />);
  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: JSON.stringify(policy) } });
  fireEvent.change(screen.getByLabelText('Authenticated user'), { target: { value: JSON.stringify(user) } });
  typeQuestion('How many employees?');
  fireEvent.click(generateButton());
  await waitFor(() => expect(continueAnywayButton()).toBeTruthy(), WAIT);
  fireEvent.click(continueAnywayButton());
  await waitFor(() => expect(screen.getByLabelText('Generated SQL').value).toBe(sql));
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  await waitFor(() => expect(bodiesFor(fetch, PRESENT)).toHaveLength(1), WAIT);
  expect(bodiesFor(fetch, PRESENT)[0].classification).toBeNull();
});

it('a forecast question also runs the prediction layer on the stored result', async () => {
  const forecastQuestion = 'Forecast monthly hires for the next 3 months';
  const fetch = fakeFetch((body) => reply(classified(body.nl_query, 'TREND_ANALYSIS', ['table', 'line_chart'], true)));
  vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />);
  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: JSON.stringify(policy) } });
  fireEvent.change(screen.getByLabelText('Authenticated user'), { target: { value: JSON.stringify(user) } });
  await classify(forecastQuestion);
  fireEvent.click(continueButton());
  await waitFor(() => expect(screen.getByLabelText('Generated SQL').value).toBe(sql));
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  const card = await screen.findByLabelText('Prediction', {}, WAIT);
  await waitFor(() => expect(within(card).getAllByRole('tab').map((t) => t.textContent))
    .toEqual(['Forecast', 'Forecast table', 'Anomalies', 'Readiness & method', 'Summary']), WAIT);
  expect(bodiesFor(fetch, PREDICT)).toEqual([{ resultId: 'result-1', user, policy, rules: defaultRules,
    classification: { intent: 'TREND_ANALYSIS', presentation_types: ['table', 'line_chart'], prediction_needed: true } }]);

  fireEvent.change(screen.getByLabelText('Generated SQL'), { target: { value: sql.replace('COUNT(*)', 'COUNT(id)') } });
  expect(screen.queryByLabelText('Prediction')).toBeNull();
});

const pretty = (value) => JSON.stringify(value, null, 2);

it('formats pasted, uploaded and typed JSON, and leaves invalid JSON untouched', async () => {
  vi.stubGlobal('fetch', fakeFetch());
  render(<NlPipeline />);
  const policyBox = screen.getByLabelText('User policy');
  fireEvent.paste(policyBox);
  fireEvent.change(policyBox, { target: { value: JSON.stringify(policy) } });
  expect(policyBox.value).toBe(pretty(policy));

  const userBox = screen.getByLabelText('Authenticated user');
  fireEvent.change(userBox, { target: { value: JSON.stringify(user) } });
  expect(userBox.value).toBe(JSON.stringify(user), 'typing is not reformatted mid-edit');
  fireEvent.blur(userBox);
  expect(userBox.value).toBe(pretty(user));

  fireEvent.change(userBox, { target: { value: '{ "userId": ' } });
  fireEvent.blur(userBox);
  expect(userBox.value).toBe('{ "userId": ');
  expect(screen.getByRole('button', { name: 'Format Authenticated user JSON' }).disabled).toBe(true);

  const upload = screen.getAllByText('Upload .json')[2].closest('section').querySelector('input[type="file"]');
  const rules = { constraints: ['Always add WHERE tenant_id = 101.'] };
  fireEvent.change(upload, { target: { files: [new File([JSON.stringify(rules)], 'rules.json', { type: 'application/json' })] } });
  await waitFor(() => expect(screen.getByLabelText('NL-to-SQL rules').value).toBe(pretty(rules)));
});

it('the Format button reformats without clearing the SQL draft', async () => {
  vi.stubGlobal('fetch', fakeFetch());
  render(<NlPipeline />);
  fireEvent.change(screen.getByLabelText('NL-to-SQL rules'), { target: { value: '{"constraints":["Use only employees."]}' } });
  await generate();
  fireEvent.click(screen.getByRole('button', { name: 'Format NL-to-SQL rules JSON' }));
  expect(screen.getByLabelText('NL-to-SQL rules').value).toBe(pretty({ constraints: ['Use only employees.'] }));
  expect(screen.getByLabelText('Generated SQL').value).toBe(sql);
});

it('expands a JSON card to a full-screen editor that edits the same content', async () => {
  vi.stubGlobal('fetch', fakeFetch());
  render(<NlPipeline />);
  const expand = screen.getByRole('button', { name: 'Expand User policy to full screen' });
  fireEvent.click(expand);
  const dialog = screen.getByRole('dialog', { name: 'User policy' });
  const editor = within(dialog).getByLabelText('User policy editor');
  expect(document.activeElement).toBe(editor);
  fireEvent.paste(editor);
  fireEvent.change(editor, { target: { value: JSON.stringify(policy) } });
  expect(editor.value).toBe(pretty(policy));
  expect(within(dialog).getByText(/Valid JSON · 2 keys/)).toBeTruthy();

  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByLabelText('User policy').value).toBe(pretty(policy));
  await waitFor(() => expect(document.activeElement).toBe(expand));

  fireEvent.click(expand);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('AI answer is on by default and answers from the stored result only', async () => {
  const fetch = fakeFetch(); vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generate();
  expect(screen.getByRole('switch', { name: 'AI answer' }).checked).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  const card = await screen.findByLabelText('AI answer', { selector: 'section' }, WAIT);
  await waitFor(() => expect(card.textContent).toContain('There are 7 employees in your department.'), WAIT);
  expect(card.textContent).toContain('numbers match the data');
  expect(bodiesFor(fetch, ANSWER)).toEqual([{ resultId: 'result-1', user, policy, rules: defaultRules }]);
  // The rows are still shown in the classified formats.
  const results = await screen.findByLabelText('Results', {}, WAIT);
  await waitFor(() => expect(within(results).getAllByRole('tab').length).toBe(2), WAIT);
});

it('turning the AI answer off skips the request, hides the card and is remembered', async () => {
  const fetch = fakeFetch(); vi.stubGlobal('fetch', fetch);
  const { unmount } = render(<NlPipeline />); await generate();
  fireEvent.click(screen.getByRole('switch', { name: 'AI answer' }));
  expect(screen.getByRole('switch', { name: 'AI answer' }).checked).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  const results = await screen.findByLabelText('Results', {}, WAIT);
  await waitFor(() => expect(within(results).getAllByRole('tab').length).toBe(2), WAIT);
  expect(bodiesFor(fetch, ANSWER)).toEqual([]);
  expect(screen.queryByLabelText('AI answer', { selector: 'section' })).toBeNull();
  unmount();
  render(<NlPipeline />);
  expect(screen.getByRole('switch', { name: 'AI answer' }).checked).toBe(false);
});

it('turning the AI answer on after execution answers the current result', async () => {
  window.localStorage.setItem('nlsql.aiAnswer', 'off');
  const fetch = fakeFetch(); vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generate();
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  await screen.findByLabelText('Results', {}, WAIT);
  expect(bodiesFor(fetch, ANSWER)).toEqual([]);
  fireEvent.click(screen.getByRole('switch', { name: 'AI answer' }));
  const card = await screen.findByLabelText('AI answer', { selector: 'section' }, WAIT);
  await waitFor(() => expect(card.textContent).toContain('There are 7 employees'), WAIT);
  expect(bodiesFor(fetch, ANSWER)).toHaveLength(1);
});

it('a large result explains that the AI answer was not used', async () => {
  const fetch = fakeFetch();
  const base = fetch.getMockImplementation();
  fetch.mockImplementation((url, options) => url === ANSWER
    ? Promise.resolve(reply({ status: 'SUCCESS', answered: false, skipped_reason: 'TOO_MANY_ROWS', answer: null,
      message: 'The result has 250 rows; AI answers are written for up to 100 rows.' }))
    : base(url, options));
  vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generate();
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  const card = await screen.findByLabelText('AI answer', { selector: 'section' }, WAIT);
  await waitFor(() => expect(card.textContent).toContain('The result has 250 rows'), WAIT);
  expect(card.textContent).toContain('Not used');
});

async function generateForecast() {
  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: JSON.stringify(policy) } });
  fireEvent.change(screen.getByLabelText('Authenticated user'), { target: { value: JSON.stringify(user) } });
  await classify('Predict employee headcount for the next six months');
  fireEvent.click(continueButton());
  await waitFor(() => expect(screen.getByLabelText('Generated SQL').value).toBe(sql));
}

it('a forecast requests historical SQL and the forecast-history row limit', async () => {
  const fetch = fakeFetch((body) => reply(classified(body.nl_query, 'TREND_ANALYSIS', ['table', 'line_chart'], true)));
  vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generateForecast();
  expect(bodiesFor(fetch, '/api/generate-sql')[0].forecastHistory).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  await screen.findByLabelText('Prediction', {}, WAIT);
  expect(bodiesFor(fetch, '/api/secure-query')).toEqual([{ sql, question: 'How many employees?',
    user, policy, rules: defaultRules, execute: true, purpose: 'prediction' }]);
});

it('a non-forecast question does not send a purpose', async () => {
  const fetch = fakeFetch(); vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />); await generate();
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  await screen.findByLabelText('Results', {}, WAIT);
  expect(bodiesFor(fetch, '/api/secure-query')[0]).not.toHaveProperty('purpose');
});

it('a forecast question warns when the SQL has a LIMIT, and the warning clears when it is removed', async () => {
  vi.stubGlobal('fetch', fakeFetch((body) => reply(classified(body.nl_query, 'TREND_ANALYSIS', ['table', 'line_chart'], true))));
  render(<NlPipeline />); await generateForecast();
  expect(screen.queryByText(/the SQL has a LIMIT/)).toBeNull();
  fireEvent.change(screen.getByLabelText('Generated SQL'), { target: { value: `${sql} ORDER BY 1 LIMIT 100` } });
  expect(screen.getByText(/the SQL has a LIMIT/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Generated SQL'), { target: { value: `${sql} ORDER BY 1` } });
  expect(screen.queryByText(/the SQL has a LIMIT/)).toBeNull();
});

it('a non-forecast question shows no LIMIT warning', async () => {
  vi.stubGlobal('fetch', fakeFetch());
  render(<NlPipeline />); await generate();
  fireEvent.change(screen.getByLabelText('Generated SQL'), { target: { value: `${sql} LIMIT 100` } });
  expect(screen.queryByText(/the SQL has a LIMIT/)).toBeNull();
});

it('sends custom business context only to generation', async () => {
  const fetch = fakeFetch();
  vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />);
  const custom = { glossary: { OT: 'Order total' }, currency: 'LKR' };
  fireEvent.change(screen.getByLabelText('Business context'), { target: { value: JSON.stringify(custom) } });
  await generate();
  expect(bodiesFor(fetch, GENERATE)[0].businessContext).toEqual(custom);
  expect(bodiesFor(fetch, CLASSIFY)[0]).not.toHaveProperty('businessContext');
});

it('waits for a directory selection before drafting a contact lookup', async () => {
  const fetch = fakeFetch();
  fetch.mockImplementationOnce(async () => reply({ isWrite: false }))
    .mockImplementationOnce(async () => reply(classified("Kasun's phone number")))
    .mockImplementationOnce(async () => reply({ status: 'NEEDS_SELECTION', name: 'Kasun', field: 'phone number',
      message: 'Which record did you mean?', choices: [
        { id: 12, label: 'Kasun Silva', details: ['Department Sales', 'Position Analyst'] },
        { id: 18, label: 'Kasun Perera', details: ['Department IT', 'Position Engineer'] }
      ] }))
    .mockImplementationOnce(async () => reply({
      sql: 'SELECT work_email FROM employees WHERE employee_id = 18', question: "Kasun's phone number",
      generation: { metadata: {
        resolvedRecord: { id: 18, label: 'Kasun Perera', details: ['Department IT'] },
        generation_context: { resolved_entity: { table: 'employees', key: 'employee_id', id: 18 } }
      } }
    }));
  vi.stubGlobal('fetch', fetch);
  render(<NlPipeline />);
  fireEvent.change(screen.getByLabelText('User policy'), { target: { value: JSON.stringify(policy) } });
  fireEvent.change(screen.getByLabelText('Authenticated user'), { target: { value: JSON.stringify(user) } });
  await classify("Kasun's phone number");
  fireEvent.click(continueButton());
  const option = await screen.findByRole('button', { name: /Kasun Perera.*Engineer/ });
  expect(screen.queryByLabelText('Generated SQL')).toBeNull();
  fireEvent.click(option);
  await screen.findByLabelText('Generated SQL');
  expect(bodiesFor(fetch, GENERATE)[1].selectedRecordId).toBe(18);
  expect(bodiesFor(fetch, GENERATE)[1].engineSettings).toEqual(bodiesFor(fetch, GENERATE)[0].engineSettings);
  expect(screen.queryByLabelText('Record selection')).toBeNull();
  expect(screen.queryByText(/Current date ·/)).toBeNull();
  expect(screen.getByText(/Directory match · Kasun Perera/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Validate & execute' }));
  await waitFor(() => expect(bodiesFor(fetch, '/api/secure-query')[0].selectedRecordId).toBe(18));
});

it('keeps disabled context local and marks edited drafts unchecked', async () => {
  const fetch = fakeFetch();
  const original = fetch.getMockImplementation();
  fetch.mockImplementation(async (url,opts) => url === GENERATE
    ? reply({sql,question:'How many employees?',generation:{metadata:{validation_status:'Passed',is_valid:true,semantic_validation:{status:'Mismatch',errors:['Wrong title filter']}}}})
    : original(url,opts));
  vi.stubGlobal('fetch',fetch);
  render(<NlPipeline/>);
  fireEvent.click(screen.getByText('Engine configuration'));
  const editor = screen.getByLabelText('Business context');
  fireEvent.change(editor, {target:{value:'{"term":"keep this local"}'}});
  fireEvent.click(screen.getByRole('switch',{name:'Use business context'}));
  await generate();
  expect(editor.value).toContain('keep this local');
  const body = bodiesFor(fetch,GENERATE)[0];
  expect(body.businessContext).toBeUndefined();
  expect(body.engineSettings.businessContext).toBe(false);
  expect(screen.getByText(/Compiler .*Passed/)).toBeTruthy();
  expect(screen.getByText('Wrong title filter')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Generated SQL'),{target:{value:sql+' LIMIT 1'}});
  expect(screen.queryByText('Wrong title filter')).toBeNull();
  expect(screen.getByText(/Meaning checks: not checked after editing/)).toBeTruthy();
  expect(screen.getByText(/Not checked .*edited/)).toBeTruthy();
});

it('shows a separate value picker, preserves the question, and submits only a choice id', async () => {
  const fetch = fakeFetch();
  const original=fetch.getMockImplementation();
  const question='Count employees with exact job title Lead Data Eng';
  fetch.mockImplementation(async (url,opts)=>{
    if (url!==GENERATE) return original(url,opts);
    if (!JSON.parse(opts.body).valueSelections) return reply({
      status:'NEEDS_SELECTION',kind:'value',name:'Lead Data Eng',message:'Keep it or choose a replacement?',
      choices:[{id:'a',value:'Lead Data Engineer',table:'job_positions',column:'position_title'},
        {id:'b',keep:true,value:'Lead Data Eng'}]});
    return reply({sql,question,generation:{metadata:{labelMatches:[
      {source:'Lead Data Eng',value:'Lead Data Eng',mode:'literal'}]}}});
  });
  vi.stubGlobal('fetch',fetch);
  render(<NlPipeline/>);
  fireEvent.change(screen.getByLabelText('User policy'), {target:{value:JSON.stringify(policy)}});
  fireEvent.change(screen.getByLabelText('Authenticated user'), {target:{value:JSON.stringify(user)}});
  fireEvent.click(screen.getByText('Engine configuration'));
  expect(screen.getByRole('switch',{name:'Enhanced Accuracy'}).checked).toBe(true);
  await classify(question);
  fireEvent.click(continueButton());
  const picker=await screen.findByLabelText('Value selection');
  expect(screen.queryByLabelText('Generated SQL')).toBeNull();
  fireEvent.click(within(picker).getByRole('button',{name:/Keep original/}));
  await screen.findByLabelText('Generated SQL');
  const body=bodiesFor(fetch,GENERATE)[1];
  expect(body.valueSelections).toEqual(['b']);
  expect(body.engineSettings.enhancedAccuracy).toBe(true);
  expect(body.question).toBe(question);
  expect(body.selectedRecordId).toBeUndefined();
  expect(screen.getByText(/Kept original value/)).toBeTruthy();
  fireEvent.click(screen.getByRole('switch',{name:'Enhanced Accuracy'}));
  expect(screen.queryByLabelText('Generated SQL')).toBeNull();
});

it('holds the final SQL and starts a fresh read cycle only after clarification', async () => {
  const fetch = fakeFetch();
  const original = fetch.getMockImplementation();
  const question = 'Count employees';
  fetch.mockImplementation(async (url, opts) => {
    if (url !== GENERATE) return original(url, opts);
    const q = JSON.parse(opts.body).question;
    const review = q === question
      ? {status:'Needs clarification', corrections:2, reviews:3, question:'Which employees?', issue:'Scope unclear'}
      : {status:'Passed', corrections:0, reviews:1};
    return reply({sql, question:q, generation:{metadata:{review, resolvedRecord:{id:18,label:"Test employee",details:[]}}}});
  });
  vi.stubGlobal('fetch',fetch);
  render(<NlPipeline/>);
  fireEvent.change(screen.getByLabelText('User policy'), {target:{value:JSON.stringify(policy)}});
  fireEvent.change(screen.getByLabelText('Authenticated user'), {target:{value:JSON.stringify(user)}});
  fireEvent.click(screen.getByText('Engine configuration'));
  const toggle = screen.getByRole('switch',{name:'Enhanced Accuracy'});
  if (!toggle.checked) fireEvent.click(toggle);
  await classify(question);
  fireEvent.click(continueButton());
  expect((await screen.findByLabelText('Generated SQL')).readOnly).toBe(true);
  expect(screen.getByRole('button',{name:/Validate & execute/i}).disabled).toBe(true);
  expect(bodiesFor(fetch,GENERATE)).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Which employees?'), {target:{value:'Only active employees'}});
  fireEvent.click(screen.getByText('Apply clarification and regenerate'));
  await screen.findByText(/AI review .*Passed/);
  expect(bodiesFor(fetch,GENERATE)[1]).toMatchObject({selectedRecordId:18,selectionQuestion:question});
  expect(bodiesFor(fetch,GENERATE)[1].question).toBe(question+'\nClarification: Only active employees');
  expect(screen.getByRole('button',{name:/Validate & execute/i}).disabled).toBe(false);
  fireEvent.change(screen.getByLabelText('Generated SQL'),{target:{value:sql+' LIMIT 1'}});
  expect(screen.getByText(/AI review .*Not checked after editing/)).toBeTruthy();
});
