const express = require('express');
const cors = require('cors');
const { resolvePolicyValues } = require('./utils/resolvePolicyValues');
const { createGenerationContract } = require('./services/generationContract');
const { generateSql } = require('./services/fakeSqlGenerator');
const { inspectSql, SqlInspectionError } = require('./security/sql/sqlInspector');
const { evaluateSqlSecurity } = require('./security/sql/securityEvaluator');
const { traceSqlSafety } = require('./security/sql/astTrace');
const {
  SecureQueryError,
  validateWithSecurityLayer,
  translateQuestion,
  verifyEntity,
  translateWriteQuestion,
  executeAndMask,
  getSecurityRuntimeHealth,
  getPool
} = require('./services/secureQueryService');
const { detectWriteIntent } = require('./services/writeIntent');
const { createWriteWorkflow } = require('./services/writeWorkflow');
const { createMysqlWriteEngine, WriteExecutionError } = require('./services/writeSimulator');
const { createSystemStore } = require('./services/systemStore');
const { registerWriteRoutes } = require('./routes/writeRoutes');
const presentationService = require('./services/presentationService');
const intentClassificationService = require('./services/intentClassificationService');
const { createResultStore } = require('./services/resultStore');
const { executionRowLimit, topLevelLimit } = require('./services/forecastHistory');
const { enforceTenantIsolation, stopped, VERIFIED } = require('./services/tenantIsolationService');

function createEffectivePolicy(context, policy) {
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    throw new Error('A valid authorization context is required.');
  }
  if (typeof context.role !== 'string' || !context.role.trim()) {
    throw new Error('Authorization context must contain a "role" field.');
  }

  if (!policy || typeof policy !== 'object' || Array.isArray(policy) || !Array.isArray(policy.allowedTables)) {
    throw new Error('Paste a policy JSON object containing an allowedTables array.');
  }
  return resolvePolicyValues(policy, context);
}

function validateContextRequest(body) {
  const { user, policy, rules, businessContext } = body || {};
  if (businessContext != null && (typeof businessContext !== 'object' || Array.isArray(businessContext))) {
    return { error: 'Business context must be a JSON object.' };
  }
  if (!user || typeof user !== 'object' || Array.isArray(user)) return { error: 'Paste the authenticated user JSON object.' };
  if (typeof user.userId !== 'string' || !user.userId.trim()) return { error: 'Authenticated user must contain a non-empty userId.' };
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) return { error: 'Paste the user policy JSON object.' };
  if (!Array.isArray(policy.allowedTables) || policy.allowedTables.some((table) => typeof table !== 'string' || !table.trim())) return { error: 'Policy allowedTables must be an array of table names.' };
  for (const key of ['deniedColumns', 'allowedOperations']) {
    if (policy[key] !== undefined && (!Array.isArray(policy[key]) || policy[key].some((item) => typeof item !== 'string'))) return { error: `Policy ${key} must be an array of strings.` };
  }
  if (rules != null && (typeof rules !== 'object' || Array.isArray(rules))) return { error: 'NL-to-SQL rules must be a JSON object when provided.' };
  try {
    return { value: { user: structuredClone(user), effectivePolicy: createEffectivePolicy(user, policy), rules: rules || null } };
  } catch (error) {
    return { error: error.message };
  }
}

function validateVerificationRequest(body) {
  const { policy, user, sql, dialect = 'mysql' } = body || {};

  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    return { error: 'Policy must be a JSON object.' };
  }
  if (!Array.isArray(policy.allowedTables)) {
    return { error: 'Policy must include an allowedTables array.' };
  }
  if (!user || typeof user !== 'object' || Array.isArray(user)) {
    return { error: 'Authenticated user must be a JSON object.' };
  }
  if (!sql || typeof sql !== 'string' || !sql.trim()) {
    return { error: 'SQL must be a non-empty string.' };
  }
  if (typeof dialect !== 'string' || !dialect.trim()) {
    return { error: 'Dialect must be a non-empty string.' };
  }

  return {
    value: {
      policy,
      user,
      sql: sql.trim(),
      dialect: dialect.trim()
    }
  };
}

async function verifySql({ policy, user, sql, dialect = 'mysql', repairTenant = false }) {
  const validation = validateWithSecurityLayer(sql);
  const validationCheck = {
    label: 'SQL safety (AST) check',
    passed: validation.safe,
    status: validation.safe ? 'PASS' : 'FAIL',
    reason: validation.safe ? null : 'SECURITY_LAYER_REJECTED',
    message: validation.safe
      ? `${validation.statementType} passed SQL safety validation.`
      : validation.violations.map((item) => `${item.type}: ${item.detail}`).join('; '),
    astTrace: traceSqlSafety(sql, validation)
  };

  if (!validation.safe) {
    return {
      passed: false,
      decision: 'FAIL',
      message: 'Query was stopped by the security validation layer.',
      checks: [validationCheck],
      securityValidation: validation,
      tenantRewrite: stopped('BLOCKED', 'SECURITY_LAYER_REJECTED', 'SQL safety validation failed before tenant repair.', sql),
      context: {
        policyId: policy.policyId || 'Unnamed policy',
        userId: user.userId || user.sub || 'Unknown user',
        role: user.role || 'Unspecified',
        tables: [],
        columns: [],
        normalizedSql: ''
      }
    };
  }

  const analysis = await inspectSql(sql, dialect);
  const policyResult = evaluateSqlSecurity(analysis, policy, user, sql);
  // Tenant repair must never rescue an unauthorized source, column or operation.
  if (policyResult.checks.slice(0, 2).some((check) => !check.passed)) {
    return { ...policyResult, checks: [validationCheck, ...policyResult.checks],
      securityValidation: validation, inspection: analysis,
      tenantRewrite: stopped('BLOCKED', 'POLICY_ACCESS_DENIED', 'Table, column or operation access failed before tenant repair.', sql) };
  }
  let tenantRewrite = await enforceTenantIsolation({ sql, policy, user, dialect, repair: repairTenant });
  const failure = (stage) => ({
    ...policyResult, passed: false, decision: 'FAIL', message: stage.message,
    checks: [validationCheck, ...policyResult.checks.filter((check) => !['Tenant isolation', 'Required filters'].includes(check.label)),
      { label: 'Tenant isolation', passed: false, status: 'FAIL', reason: stage.reasonCode, message: stage.message }],
    securityValidation: validation, inspection: analysis, tenantRewrite: stage
  });
  if (!VERIFIED.has(tenantRewrite.status)) return failure(tenantRewrite);
  // Re-run the service in verification-only mode on serialized SQL. No repair
  // is allowed here, and execution uses this exact final artifact.
  const finalSql = tenantRewrite.finalSql;
  const verification = await enforceTenantIsolation({ sql: finalSql, policy, user, dialect, repair: false });
  if (!VERIFIED.has(verification.status) || verification.finalSql !== finalSql
      || verification.parameterizedSql !== tenantRewrite.parameterizedSql
      || JSON.stringify(verification.parameters) !== JSON.stringify(tenantRewrite.parameters)) {
    return failure({ ...tenantRewrite, status: verification.status === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'CANNOT_REPAIR',
      applied: false, finalSql: null, finalVerification: 'FAIL',
      reasonCode: 'FINAL_TENANT_VERIFICATION_FAILED', message: 'The final query failed independent tenant verification; no query was executed.' });
  }
  const finalSafety = validateWithSecurityLayer(finalSql);
  const parameterSafety = validateWithSecurityLayer(verification.parameterizedSql);
  if (!finalSafety.safe || !parameterSafety.safe) {
    return failure({ ...tenantRewrite, status: 'BLOCKED', applied: false, finalSql: null, finalVerification: 'FAIL',
      reasonCode: 'REPAIRED_SQL_UNSAFE', message: 'The repaired query failed SQL safety validation.' });
  }
  const finalAnalysis = await inspectSql(finalSql, dialect);
  const finalPolicy = evaluateSqlSecurity(finalAnalysis, policy, user, finalSql, {
    tenantResult: { status: 'PASS', reason: null, message: verification.message },
    rowFilterResult: { status: 'PASS', reason: null, message: 'All additional row restrictions verified as mandatory conditions for every applicable alias.' }
  });
  if (!finalPolicy.passed) {
    tenantRewrite = { ...tenantRewrite, status: 'BLOCKED', applied: false, finalSql: null,
      finalVerification: 'FAIL', reasonCode: 'FINAL_POLICY_CHECK_FAILED', message: 'The repaired query failed final policy validation.' };
  }
  return {
    ...finalPolicy,
    checks: [validationCheck, ...finalPolicy.checks],
    securityValidation: finalSafety, inspection: finalAnalysis, tenantRewrite,
    finalSql: finalPolicy.passed ? finalSql : null,
    execution: finalPolicy.passed ? { sql: verification.parameterizedSql, parameters: verification.parameters } : null
  };
}

async function unavailableWriteEngine() {
  throw new WriteExecutionError('WRITE_ENGINE_UNAVAILABLE',
    'Data modification needs the MySQL (InnoDB) database so it can be simulated in a rolled-back transaction. DB_TYPE=sqlite is read-only.', 503);
}

const { invalidChoice } = require('./services/labelResolution');
const { groundValues } = require('./services/valueGrounding');
const { engineSettings } = require('./services/engineSettings');
const { resolveLookup } = require('./services/recordLookup');

function createApp(dependencies = {}) {
  const app = express();
  const presenter = dependencies.presentationService || presentationService;
  const classifier = dependencies.intentClassificationService || intentClassificationService;
  const runMaskedQuery = dependencies.executeAndMask || executeAndMask;
  const verifyQuery = dependencies.verifySql || verifySql;
  const resultStore = dependencies.resultStore || createResultStore();
  const translateWrite = dependencies.translateWriteQuestion || translateWriteQuestion;
  const translateRead = dependencies.translateQuestion || translateQuestion;
  const checkEntity = dependencies.verifyEntity || verifyEntity;
  // Rebuild the original choices under the current policy. Only a reply
  // appended to that exact question can continue a confirmed selection.
  function selectionQuestion(question, body) {
    const base = body.selectionQuestion;
    if (base === undefined) return question;
    if (typeof base !== 'string' || !base.trim() || typeof question !== 'string' ||
        (base !== question && !question.startsWith(base + '\nClarification: '))) invalidChoice();
    return base;
  }
  const identify = (question, body, { effectivePolicy, user }) => resolveLookup({
    question: body.selectedRecordId == null ? question : selectionQuestion(question, body), selectedId: body.selectedRecordId, policy: effectivePolicy, user,
    verify: verifyQuery, execute: runMaskedQuery
  });
  async function readDraft(question, body, context) {
    const settings = engineSettings(body.engineSettings);
    const lookup = settings.recordLookup || body.selectedRecordId != null
      ? await identify(question, body, context) : null;
    if (body.valueSelections !== undefined && (!settings.enhancedAccuracy || !settings.grounding || lookup ||
        !Array.isArray(body.valueSelections) || !body.valueSelections.length)) invalidChoice();
    if (lookup?.status === 'NEEDS_SELECTION') return lookup;
    if (body.engineSettings === undefined) {
      // Older clients retain their wire contract and selected-record checks.
      return confirmDraft(await translateRead(question, context.rules, body.businessContext, lookup?.entity), lookup);
    }
    const grounding = settings.grounding && !lookup
      ? await groundValues({question:body.valueSelections ? selectionQuestion(question, body) : question,enhanced:settings.enhancedAccuracy,selections:body.valueSelections,policy:context.effectivePolicy,user:context.user,verify:verifyQuery,execute:runMaskedQuery})
      : {status: settings.grounding ? 'Confirmed record' : 'Off', matches:[]};
    if (grounding.status === 'NEEDS_SELECTION') return grounding;
    if (body.valueSelections && !grounding.matches.some(m=>m.mode==='selected' || m.mode==='literal')) invalidChoice();
    const draft = await translateRead(question, context.rules, settings.businessContext ? body.businessContext : undefined,
      lookup?.entity, settings, context.effectivePolicy, grounding.matches, body.forecastHistory === true);
    if (settings.enhancedAccuracy && !draft.metadata?.review?.status) {
      draft.metadata = { ...draft.metadata, review: { status: 'Unavailable', issue: 'Review missing. Check the SQL service version.' } };
    }
    draft.metadata = { ...draft.metadata,
      ...(settings.enhancedAccuracy && {labelMatches:grounding.matches.filter(m=>m.mode)}),
      stages: { ...draft.metadata?.stages,
      recordLookup: lookup ? 'Confirmed' : settings.recordLookup ? 'Not applicable' : 'Off',
      grounding: grounding.status } };
    return confirmDraft(draft, lookup);
  }

  function confirmDraft(draft, lookup) {
    if (!lookup) return draft;
    const confirmed = draft.metadata?.generation_context?.resolved_entity;
    if (!confirmed || ['table', 'key', 'id'].some(key => confirmed[key] !== lookup.entity[key])) {
      throw new SecureQueryError('ENTITY_NOT_CONFIRMED', 'SQL service did not confirm the selected record. Check the service version.', 502);
    }
    return { ...draft, metadata: { ...draft.metadata, resolvedRecord: lookup.record } };
  }
  // Created on first use so importing the app never opens the system DB.
  let writeWorkflow = dependencies.writeWorkflow || null;
  const getWorkflow = () => {
    if (!writeWorkflow) {
      const engine = process.env.DB_TYPE === 'sqlite'
        ? { name: 'unavailable', simulate: unavailableWriteEngine, execute: unavailableWriteEngine }
        : createMysqlWriteEngine({ getPool });
      writeWorkflow = createWriteWorkflow({ store: createSystemStore(), engine });
    }
    return writeWorkflow;
  };
  app.use(cors());
  app.use(express.json({ limit: '256kb' }));
  registerWriteRoutes(app, { getWorkflow, validateContextRequest });

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'policy-verification-backend' });
  });

  app.get('/api/security-health', async (req, res) => {
    const [runtime, presentation] = await Promise.all([getSecurityRuntimeHealth(), presenter.presentationHealth()]);
    res.json({
      status: runtime.database.status === 'ok' && runtime.ner.status === 'ok' ? 'ok' : 'degraded',
      service: 'integrated-security-pipeline',
      components: {
        navodyaValidation: { status: 'ok', mode: 'in-process' },
        database: runtime.database,
        ner: runtime.ner,
        presentation
      }
    });
  });

  app.get('/api/presentation-health', async (req, res) => {
    res.json(await presenter.presentationHealth());
  });

  app.post('/api/simulate', async (req, res) => {
    const context = validateContextRequest(req.body);
    if (context.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: context.error });
    const { user, effectivePolicy: policy } = context.value;
    const scenarioText = typeof req.body?.scenarioText === 'string' ? req.body.scenarioText.trim() : '';
    if (typeof req.body?.resultId !== 'string' || !scenarioText || scenarioText.length > 1000) {
      return res.status(400).json({ code: 'INVALID_REQUEST', message: 'Provide a resultId and a scenario of up to 1000 characters.' });
    }
    const entry = resultStore.get(req.body.resultId, user, policy);
    if (!entry) return res.status(404).json({ code: 'RESULT_UNAVAILABLE', message: 'This result expired or is unavailable for the current user and policy. Execute the query again.' });
    try {
      return res.json(await presenter.simulateResult(entry, scenarioText, user, policy));
    } catch (error) {
      return res.status(error.status || 502).json({ code: error.code || 'SIMULATION_FAILED', message: error.message });
    }
  });

  // Data presentation layer. Renders the masked result the gateway stored for
  // this user and policy, in the formats the intent classification recommended.
  app.post('/api/present-result', async (req, res) => {
    const context = validateContextRequest(req.body);
    if (context.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: context.error });
    const { user, effectivePolicy: policy } = context.value;
    if (typeof req.body?.resultId !== 'string') {
      return res.status(400).json({ code: 'INVALID_REQUEST', message: 'Provide the resultId of an executed query.' });
    }
    const classification = req.body?.classification ?? null;
    if (classification !== null) {
      const problem = intentClassificationService.classificationChoiceProblem(classification);
      if (problem) return res.status(400).json({ code: 'INVALID_REQUEST', message: `Invalid classification: ${problem}.` });
    }
    const entry = resultStore.get(req.body.resultId, user, policy);
    if (!entry) return res.status(404).json({ code: 'RESULT_UNAVAILABLE', message: 'This result expired or is unavailable for the current user and policy. Execute the query again.' });
    try {
      return res.json(await presenter.renderResult(entry, classification && {
        intent: classification.intent, presentation_types: [...classification.presentation_types]
      }));
    } catch (error) {
      return res.status(error.status || 502).json({ code: error.code || 'PRESENTATION_FAILED', message: error.message });
    }
  });

  // AI answer. A short, human-friendly answer for the masked result stored for
  // this user and policy. Results above the row limit are never sent to the AI.
  app.post('/api/answer-result', async (req, res) => {
    const context = validateContextRequest(req.body);
    if (context.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: context.error });
    const { user, effectivePolicy: policy } = context.value;
    if (typeof req.body?.resultId !== 'string') {
      return res.status(400).json({ code: 'INVALID_REQUEST', message: 'Provide the resultId of an executed query.' });
    }
    const entry = resultStore.get(req.body.resultId, user, policy);
    if (!entry) return res.status(404).json({ code: 'RESULT_UNAVAILABLE', message: 'This result expired or is unavailable for the current user and policy. Execute the query again.' });
    if (typeof presenter.answerResult !== 'function') {
      return res.status(503).json({ code: 'AI_ANSWER_UNAVAILABLE', message: 'AI answers are not available in this gateway.' });
    }
    try {
      return res.json(await presenter.answerResult(entry));
    } catch (error) {
      return res.status(error.status || 502).json({ code: error.code || 'AI_ANSWER_FAILED', message: error.message });
    }
  });

  // Prediction layer. Forecast (prediction_needed) or anomaly detection
  // (ANOMALY_DETECTION) over the masked result stored for this user and policy.
  app.post('/api/predict-result', async (req, res) => {
    const context = validateContextRequest(req.body);
    if (context.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: context.error });
    const { user, effectivePolicy: policy } = context.value;
    if (typeof req.body?.resultId !== 'string') {
      return res.status(400).json({ code: 'INVALID_REQUEST', message: 'Provide the resultId of an executed query.' });
    }
    const classification = req.body?.classification;
    const problem = intentClassificationService.classificationChoiceProblem(classification)
      || (typeof classification?.prediction_needed !== 'boolean' ? 'classification.prediction_needed must be a Boolean' : null);
    if (problem) return res.status(400).json({ code: 'INVALID_REQUEST', message: `Invalid classification: ${problem}.` });
    if (!classification.prediction_needed && classification.intent !== 'ANOMALY_DETECTION') {
      return res.status(400).json({ code: 'PREDICTION_NOT_REQUESTED', message: 'This question asks for neither a forecast nor anomaly detection.' });
    }
    const entry = resultStore.get(req.body.resultId, user, policy);
    if (!entry) return res.status(404).json({ code: 'RESULT_UNAVAILABLE', message: 'This result expired or is unavailable for the current user and policy. Execute the query again.' });
    try {
      return res.json(await presenter.predictResult(entry, {
        intent: classification.intent, prediction_needed: classification.prediction_needed
      }));
    } catch (error) {
      return res.status(error.status || 502).json({ code: error.code || 'PREDICTION_FAILED', message: error.message });
    }
  });

  app.get('/api/users', (req, res) => {
    res.json([]);
  });

  app.get('/api/user-policy/:userId', (req, res) => {
    res.status(400).json({ code: 'MANUAL_CONTEXT_REQUIRED', message: 'Paste the user and policy JSON in the application. Stored policy lookup is disabled.' });
  });

  app.post('/api/verify-sql', async (req, res) => {
    const validation = validateVerificationRequest(req.body);
    if (validation.error) {
      return res.status(400).json({
        code: 'INVALID_REQUEST',
        message: validation.error
      });
    }

    try {
      const result = await verifySql(validation.value);
      return res.json(result);
    } catch (error) {
      if (error instanceof SqlInspectionError) {
        return res.status(error.status).json({
          code: error.code,
          message: error.message
        });
      }

      console.error('SQL verification failed:', error);
      return res.status(500).json({
        code: 'VERIFICATION_FAILED',
        message: 'The backend could not complete SQL verification.'
      });
    }
  });

  // Classification reads only the question. It needs no user, policy or rules,
  // and its result is never added to the SQL-generation request.
  app.post('/api/classify-intent', async (req, res) => {
    const request = intentClassificationService.validateClassificationRequest(req.body);
    if (request.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: request.error });

    // Abort the upstream call when the browser cancels a superseded question.
    const disconnected = new AbortController();
    res.on('close', () => { if (!res.writableFinished) disconnected.abort(); });

    try {
      return res.json(await classifier.classifyIntent(request.value, { signal: disconnected.signal }));
    } catch (error) {
      if (disconnected.signal.aborted) return undefined;
      console.error('Intent classification failed:', error.code || '', error.message);
      return res.status(error.status || 502).json({
        code: error.code || 'CLASSIFICATION_FAILED',
        message: error.message || 'The question could not be classified.'
      });
    }
  });

  app.post('/api/generate-sql', async (req, res) => {
    const started = Date.now();
    const context = validateContextRequest(req.body);
    if (context.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: context.error });
    const { user, effectivePolicy, rules } = context.value;

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length > 2000) {
      return res.status(400).json({
        code: 'INVALID_REQUEST',
        message: 'Provide a natural-language question of up to 2000 characters.'
      });
    }

    try {
      // Presentation intent was classified in its own step (/api/classify-intent).
      // Whether the question changes data is decided here, deterministically:
      // data changes get an UPDATE/DELETE/INSERT draft that can only be run
      // through the simulate -> confirm -> approve workflow (/api/write/*).
      const operationIntent = detectWriteIntent(question);
      const generation = operationIntent.isWrite
        ? await translateWrite(question, operationIntent.operation, rules, req.body.businessContext)
        : await readDraft(question, req.body, context.value);
      if (generation?.status === 'NEEDS_SELECTION') return res.json(generation);
      return res.json({
        status: 'GENERATED',
        mode: operationIntent.isWrite ? 'WRITE' : 'READ',
        operationIntent,
        question,
        user,
        effectivePolicy,
        generation,
        sql: generation.sql,
        elapsedMs: Date.now() - started
      });
    } catch (error) {
      if (error instanceof SecureQueryError || error instanceof SqlInspectionError) {
        return res.status(error.status || 500).json({
          code: error.code,
          message: error.message,
          details: error.details || null
        });
      }
      console.error('SQL generation failed:', error);
      return res.status(500).json({
        code: 'SQL_GENERATION_FAILED',
        message: 'The backend could not generate SQL.'
      });
    }
  });

  app.post('/api/secure-query', async (req, res) => {
    const started = Date.now();
    const context = validateContextRequest(req.body);
    if (context.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: context.error });
    const { user, effectivePolicy, rules } = context.value;

    const suppliedSql = typeof req.body?.sql === 'string' ? req.body.sql.trim() : '';
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if ((!suppliedSql && !question) || question.length > 2000) {
      return res.status(400).json({
        code: 'INVALID_REQUEST',
        message: 'Provide SQL or a natural-language question of up to 2000 characters.'
      });
    }
    // Optional: 'prediction' asks for the forecast-history row cap, which is
    // granted only when the verified SQL returns aggregated rows.
    const purpose = req.body?.purpose ?? null;
    if (purpose !== null && purpose !== 'prediction') {
      return res.status(400).json({ code: 'INVALID_REQUEST', message: 'purpose must be "prediction" when provided.' });
    }

    try {
      const understanding = suppliedSql ? {} : await presenter.analyzeQuestion(question, user, effectivePolicy);
      if (understanding.analysis?.response_intent?.is_data_request === false) {
        return res.status(400).json({ code: 'NOT_A_DATA_REQUEST', message: 'Ask a question about the data.', ...understanding });
      }
      const generation = suppliedSql ? null : await readDraft(question, req.body, context.value);
      if (generation?.status === 'NEEDS_SELECTION') return res.json(generation);
      const review = generation?.metadata?.review;
      if (review && review.status !== 'Passed') {
        return res.json({ status: review.question ? 'NEEDS_CLARIFICATION' : 'REVIEW_UNAVAILABLE',
          question, generation, sql: generation.sql, executed: false });
      }
      const sql = suppliedSql || generation.sql;
      let decision = await verifyQuery({ policy: effectivePolicy, user, sql, dialect: 'mysql', repairTenant: true });
      if (decision.passed && (!VERIFIED.has(decision.tenantRewrite?.status)
          || decision.tenantRewrite.finalVerification !== 'PASS' || !decision.finalSql
          || !decision.execution?.sql || !Array.isArray(decision.execution.parameters)
          || !decision.execution.parameters.length)) {
        const stage = stopped('BLOCKED', 'ISOLATION_NOT_VERIFIED', 'A complete tenant verification artifact is required before execution.', sql);
        decision = { ...decision, passed: false, decision: 'FAIL', message: stage.message, tenantRewrite: stage };
      }
      if (decision.passed && question) {
        // Re-resolve supplied drafts against the current policy before checking the
        // final SQL, which can differ after edits and tenant rewriting.
        const recheckRecord = req.body.selectedRecordId != null || req.body.engineSettings?.recordLookup !== false;
        const lookup = suppliedSql && recheckRecord ? await identify(question, req.body, context.value) : null;
        const entity = lookup?.entity || generation?.metadata?.generation_context?.resolved_entity;
        if (lookup?.status === 'NEEDS_SELECTION' || (entity && !await checkEntity(decision.finalSql, entity))) {
          throw new SecureQueryError('ENTITY_MISMATCH', 'Final SQL does not confirm the selected record. Generate a new draft.', 409);
        }
      }
      const baseResponse = {
        status: decision.passed ? 'APPROVED' : 'BLOCKED',
        source: suppliedSql ? 'provided_sql' : 'nl_to_sql',
        question: question || null,
        user,
        effectivePolicy,
        generation,
        ...understanding,
        sql: decision.finalSql || sql,
        originalSql: sql,
        securityValidation: decision.securityValidation,
        inspection: decision.inspection || null,
        decision,
        tenantRewrite: decision.tenantRewrite || stopped('BLOCKED', 'ISOLATION_NOT_VERIFIED', 'No tenant verification result was returned.', sql),
        elapsedMs: Date.now() - started
      };

      if (!decision.passed || req.body?.execute !== true) {
        return res.json(baseResponse);
      }

      try {
        const rowLimit = executionRowLimit(decision.execution.sql, purpose);
        const executed = await runMaskedQuery(decision.execution.sql, effectivePolicy, user,
          { parameters: decision.execution.parameters, ...(rowLimit.forecastHistory ? { maxRows: rowLimit.maxRows } : {}) });
        // The SQL's own LIMIT can cut a result without the executor noticing;
        // report it so a forecast never starts from an incomplete history.
        const queryLimit = topLevelLimit(decision.execution.sql);
        const result = queryLimit === null ? executed
          : { ...executed, queryLimit: { limit: queryLimit, reached: Number(executed.rowCount) >= queryLimit } };
        // Prediction is off by default; results are shown through /api/present-result.
        const predicting = presenter.predictionEnabled ? presenter.predictionEnabled() : true;
        const presentation = predicting
          ? await presenter.presentResult(question, result, user, effectivePolicy)
          : { presentation: null, presentationStatus: 'SKIPPED' };
        const resultId = question ? resultStore.save({ user, policy: effectivePolicy, question, result }) : null;
        return res.json({
          ...baseResponse,
          status: 'COMPLETED',
          result,
          resultId,
          rowLimit,
          ...presentation,
          elapsedMs: Date.now() - started
        });
      } catch (error) {
        if (!(error instanceof SecureQueryError)) throw error;
        return res.json({
          ...baseResponse,
          status: 'EXECUTION_FAILED',
          executionError: {
            code: error.code,
            message: error.message,
            details: error.details || null
          },
          elapsedMs: Date.now() - started
        });
      }
    } catch (error) {
      if (error instanceof SqlInspectionError || error instanceof SecureQueryError) {
        return res.status(error.status || 500).json({
          code: error.code,
          message: error.message,
          details: error.details || null
        });
      }
      console.error('Secure query pipeline failed:', error);
      return res.status(500).json({
        code: 'SECURE_QUERY_FAILED',
        message: 'The secure query pipeline could not complete.'
      });
    }
  });

  // Compatibility endpoints also require explicit user and policy inputs.
  app.post('/api/check-sql', async (req, res) => {
    const context = validateContextRequest(req.body);
    if (context.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: context.error });
    const { user, effectivePolicy: policy } = context.value;
    const validation = validateVerificationRequest({
      policy,
      user,
      sql: req.body?.sql,
      dialect: req.body?.dialect
    });

    if (validation.error) {
      return res.status(400).json({ code: 'INVALID_REQUEST', message: validation.error });
    }

    try {
      return res.json(await verifySql(validation.value));
    } catch (error) {
      const status = error instanceof SqlInspectionError ? error.status : 500;
      return res.status(status).json({
        code: error.code || 'VERIFICATION_FAILED',
        message: error.message || 'The backend could not complete SQL verification.'
      });
    }
  });

  app.post('/api/query', async (req, res) => {
    const context = validateContextRequest(req.body);
    if (context.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: context.error });
    try {
      const { user, effectivePolicy: policy } = context.value;
      const question = req.body?.question || 'Show employee names';
      const contract = createGenerationContract(policy, question);

      if (contract.status === 'BLOCKED') {
        return res.status(403).json({
          stage: 'PRE_GENERATION',
          decision: 'FAIL',
          reason: contract.reason
        });
      }

      const sql = generateSql(question, contract);
      const securityCheck = await verifySql({ policy, user, sql });
      return res.json({ question, contract, sql, securityCheck });
    } catch (error) {
      const status = error instanceof SqlInspectionError ? error.status : 500;
      return res.status(status).json({
        code: error.code || 'QUERY_PIPELINE_FAILED',
        message: error.message || 'The query pipeline failed.'
      });
    }
  });

  return app;
}

const app = createApp();
let server = null;

if (require.main === module) {
  const port = Number(process.env.PORT) || 5000;
  server = app.listen(port, () => {
    console.log(`Policy verification backend running on http://localhost:${port}`);
  });
}

module.exports = {
  app,
  server,
  createApp,
  createEffectivePolicy,
  validateContextRequest,
  validateVerificationRequest,
  verifySql
};
