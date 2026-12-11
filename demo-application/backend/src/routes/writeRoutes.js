'use strict';

/**
 * HTTP surface of the data modification workflow. Identity comes from the same
 * pasted user / policy JSON as the read pipeline (validated by
 * validateContextRequest); the approver dashboard needs only the user JSON.
 */

const { detectWriteIntent } = require('../services/writeIntent');
const { WriteWorkflowError } = require('../services/writeWorkflow');

const MAX_QUESTION_CHARS = 2000;
const MAX_SQL_CHARS = 10000;
const MAX_COMMENT_CHARS = 1000;

function validateIdentity(body) {
  const user = body?.user;
  if (!user || typeof user !== 'object' || Array.isArray(user)) return { error: 'Paste the authenticated user JSON object.' };
  if (typeof user.userId !== 'string' || !user.userId.trim()) return { error: 'Authenticated user must contain a non-empty userId.' };
  if (typeof user.role !== 'string' || !user.role.trim()) return { error: 'Authenticated user must contain a role.' };
  if (user.tenantId === undefined || user.tenantId === null || String(user.tenantId).trim() === '') {
    return { error: 'Authenticated user must contain a tenantId.' };
  }
  return { value: structuredClone(user) };
}

function sendError(res, error, fallbackCode) {
  if (error instanceof WriteWorkflowError || error.code === 'SYSTEM_DB_UNAVAILABLE') {
    return res.status(error.status || 503).json({ code: error.code, message: error.message, ...(error.request ? { request: error.request } : {}) });
  }
  console.error(`${fallbackCode}:`, error);
  return res.status(500).json({ code: fallbackCode, message: error.message || 'The data modification workflow failed.' });
}

function registerWriteRoutes(app, { getWorkflow, validateContextRequest }) {
  app.post('/api/write/intent', (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length > MAX_QUESTION_CHARS) {
      return res.status(400).json({ code: 'INVALID_REQUEST', message: `Provide a question of up to ${MAX_QUESTION_CHARS} characters.` });
    }
    return res.json({ question, ...detectWriteIntent(question) });
  });

  // Steps 3-5: role permission check, then a rolled-back simulation.
  app.post('/api/write/simulate', async (req, res) => {
    const context = validateContextRequest(req.body);
    if (context.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: context.error });
    const sql = typeof req.body?.sql === 'string' ? req.body.sql.trim() : '';
    if (!sql || sql.length > MAX_SQL_CHARS) {
      return res.status(400).json({ code: 'INVALID_REQUEST', message: `Provide the SQL to simulate (up to ${MAX_SQL_CHARS} characters).` });
    }
    const identity = validateIdentity({ user: context.value.user });
    if (identity.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: identity.error });
    const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, MAX_QUESTION_CHARS) : null;
    const generatedSql = typeof req.body?.generatedSql === 'string' ? req.body.generatedSql.slice(0, MAX_SQL_CHARS) : null;
    try {
      const started = Date.now();
      const result = await getWorkflow().simulate({ sql, question, generatedSql, user: context.value.user, policy: context.value.effectivePolicy });
      return res.json({ ...result, elapsedMs: Date.now() - started });
    } catch (error) {
      return sendError(res, error, 'SIMULATION_FAILED');
    }
  });

  // Step 5, answer "no": drop the simulation; nothing is stored.
  app.post('/api/write/simulations/discard', (req, res) => {
    const context = validateContextRequest(req.body);
    if (context.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: context.error });
    try {
      return res.json(getWorkflow().discard({ simulationId: String(req.body?.simulationId || ''),
        user: context.value.user, policy: context.value.effectivePolicy }));
    } catch (error) {
      return sendError(res, error, 'DISCARD_FAILED');
    }
  });

  // Steps 6-7, answer "yes": save to the system DB and route to the approver role.
  app.post('/api/write/requests', (req, res) => {
    const context = validateContextRequest(req.body);
    if (context.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: context.error });
    if (req.body?.confirmed !== true) {
      return res.status(400).json({ code: 'CONFIRMATION_REQUIRED', message: 'Confirm that the simulated change is what you expected.' });
    }
    try {
      const request = getWorkflow().confirm({ simulationId: String(req.body?.simulationId || ''),
        user: context.value.user, policy: context.value.effectivePolicy });
      return res.status(201).json(request);
    } catch (error) {
      return sendError(res, error, 'REQUEST_SAVE_FAILED');
    }
  });

  // Step 10: the requester's requests, statuses and notifications.
  app.post('/api/write/my-requests', (req, res) => {
    const identity = validateIdentity(req.body);
    if (identity.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: identity.error });
    try {
      return res.json(getWorkflow().myRequests(identity.value));
    } catch (error) {
      return sendError(res, error, 'REQUEST_LIST_FAILED');
    }
  });

  // Step 8: what this user may approve.
  app.post('/api/write/approvals', (req, res) => {
    const identity = validateIdentity(req.body);
    if (identity.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: identity.error });
    try {
      return res.json(getWorkflow().approvalQueue(identity.value));
    } catch (error) {
      return sendError(res, error, 'APPROVAL_QUEUE_FAILED');
    }
  });

  app.post('/api/write/requests/:id', (req, res) => {
    const identity = validateIdentity(req.body);
    if (identity.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: identity.error });
    try {
      return res.json(getWorkflow().getRequest(req.params.id, identity.value));
    } catch (error) {
      return sendError(res, error, 'REQUEST_LOOKUP_FAILED');
    }
  });

  // Step 9: approve -> verify again -> execute -> log -> notify.
  app.post('/api/write/requests/:id/approve', async (req, res) => {
    const identity = validateIdentity(req.body);
    if (identity.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: identity.error });
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, MAX_COMMENT_CHARS) || null : null;
    try {
      return res.json(await getWorkflow().approve({ id: req.params.id, approver: identity.value, comment }));
    } catch (error) {
      return sendError(res, error, 'APPROVAL_FAILED');
    }
  });

  app.post('/api/write/requests/:id/reject', (req, res) => {
    const identity = validateIdentity(req.body);
    if (identity.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: identity.error });
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, MAX_COMMENT_CHARS) : '';
    if (!reason) return res.status(400).json({ code: 'INVALID_REQUEST', message: 'Give a reason for the rejection; it is sent to the requester.' });
    try {
      return res.json(getWorkflow().reject({ id: req.params.id, approver: identity.value, reason }));
    } catch (error) {
      return sendError(res, error, 'REJECTION_FAILED');
    }
  });

  app.post('/api/write/notifications/read', (req, res) => {
    const identity = validateIdentity(req.body);
    if (identity.error) return res.status(400).json({ code: 'INVALID_REQUEST', message: identity.error });
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(Number.isInteger).slice(0, 200) : [];
    try {
      return res.json(getWorkflow().markRead(identity.value, ids));
    } catch (error) {
      return sendError(res, error, 'NOTIFICATION_UPDATE_FAILED');
    }
  });
}

module.exports = { registerWriteRoutes, validateIdentity };
