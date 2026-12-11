'use strict';

/**
 * The gateway's own system database: data modification requests, their audit
 * log, and status notifications. It is a separate SQLite file, never the
 * customer database the requests change.
 *
 * Only masked row images are stored here (see writeWorkflow.presentImage);
 * the raw before-image is kept as a hash for drift detection only.
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_PATH = path.resolve(__dirname, '..', '..', 'data', 'system.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS write_requests (
  id                TEXT PRIMARY KEY,
  tenant_id         TEXT NOT NULL,
  requester_id      TEXT NOT NULL,
  requester_role    TEXT NOT NULL,
  requester_json    TEXT NOT NULL,
  policy_json       TEXT NOT NULL,
  nl_query          TEXT,
  generated_sql     TEXT,
  original_sql      TEXT NOT NULL,
  final_sql         TEXT NOT NULL,
  sql_hash          TEXT NOT NULL,
  operation         TEXT NOT NULL,
  target_table      TEXT NOT NULL,
  affected_rows     INTEGER NOT NULL,
  before_hash       TEXT NOT NULL,
  preview_json      TEXT NOT NULL,
  checks_json       TEXT NOT NULL,
  approver_role     TEXT NOT NULL,
  status            TEXT NOT NULL,
  reviewer_id       TEXT,
  reviewer_role     TEXT,
  review_comment    TEXT,
  execution_json    TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  expires_at        TEXT NOT NULL,
  reviewed_at       TEXT,
  executed_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_write_requests_queue ON write_requests (tenant_id, status, approver_role);
CREATE INDEX IF NOT EXISTS idx_write_requests_requester ON write_requests (tenant_id, requester_id);

CREATE TABLE IF NOT EXISTS write_request_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id  TEXT NOT NULL REFERENCES write_requests(id),
  at          TEXT NOT NULL,
  actor_id    TEXT,
  actor_role  TEXT,
  event       TEXT NOT NULL,
  detail_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_write_request_events ON write_request_events (request_id, id);

CREATE TABLE IF NOT EXISTS notifications (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id     TEXT NOT NULL,
  recipient_id  TEXT NOT NULL,
  request_id    TEXT NOT NULL REFERENCES write_requests(id),
  status        TEXT NOT NULL,
  message       TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  read_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications (tenant_id, recipient_id, read_at);
`;

const JSON_FIELDS = {
  requester_json: 'requester', policy_json: 'policy', preview_json: 'preview',
  checks_json: 'checks', execution_json: 'execution'
};

function loadSqlite() {
  try {
    return require('node:sqlite');
  } catch (error) {
    const hint = 'The system database needs node:sqlite. Use Node.js 22.13+ or start Node with --experimental-sqlite (npm start already does).';
    throw Object.assign(new Error(`${hint} (${error.message})`), { code: 'SYSTEM_DB_UNAVAILABLE' });
  }
}

function toRequest(row) {
  if (!row) return null;
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    if (JSON_FIELDS[key]) out[JSON_FIELDS[key]] = value == null ? null : JSON.parse(value);
    else out[key.replace(/_([a-z])/g, (_, c) => c.toUpperCase())] = value;
  }
  return out;
}

function createSystemStore({ filename = process.env.SYSTEM_DB_PATH || DEFAULT_PATH } = {}) {
  const { DatabaseSync } = loadSqlite();
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);

  const nowIso = () => new Date().toISOString();

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function addEvent(requestId, { actorId = null, actorRole = null, event, detail = null, at = nowIso() }) {
    db.prepare(`INSERT INTO write_request_events (request_id, at, actor_id, actor_role, event, detail_json)
      VALUES (?, ?, ?, ?, ?, ?)`).run(requestId, at, actorId, actorRole, event, detail == null ? null : JSON.stringify(detail));
  }

  function notify({ tenantId, recipientId, requestId, status, message, at = nowIso() }) {
    db.prepare(`INSERT INTO notifications (tenant_id, recipient_id, request_id, status, message, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(String(tenantId), String(recipientId), requestId, status, message, at);
  }

  function events(requestId) {
    return db.prepare('SELECT at, actor_id, actor_role, event, detail_json FROM write_request_events WHERE request_id = ? ORDER BY id')
      .all(requestId)
      .map((e) => ({ at: e.at, actorId: e.actor_id, actorRole: e.actor_role, event: e.event,
        detail: e.detail_json == null ? null : JSON.parse(e.detail_json) }));
  }

  return {
    filename,
    transaction,
    addEvent,
    notify,
    events,

    insertRequest(request) {
      db.prepare(`INSERT INTO write_requests (
        id, tenant_id, requester_id, requester_role, requester_json, policy_json, nl_query, generated_sql,
        original_sql, final_sql, sql_hash, operation, target_table, affected_rows, before_hash, preview_json,
        checks_json, approver_role, status, created_at, updated_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        request.id, String(request.tenantId), request.requesterId, request.requesterRole,
        JSON.stringify(request.requester), JSON.stringify(request.policy), request.nlQuery, request.generatedSql,
        request.originalSql, request.finalSql, request.sqlHash, request.operation, request.targetTable,
        request.affectedRows, request.beforeHash, JSON.stringify(request.preview), JSON.stringify(request.checks),
        request.approverRole, request.status, request.createdAt, request.createdAt, request.expiresAt
      );
    },

    getRequest(id) {
      return toRequest(db.prepare('SELECT * FROM write_requests WHERE id = ?').get(id));
    },

    /** Moves a request on only if it is still in `fromStatus`; returns false when someone got there first. */
    updateStatus(id, fromStatus, fields) {
      const columns = {
        status: fields.status, updated_at: nowIso(), reviewer_id: fields.reviewerId, reviewer_role: fields.reviewerRole,
        review_comment: fields.reviewComment, reviewed_at: fields.reviewedAt, executed_at: fields.executedAt,
        execution_json: fields.execution === undefined ? undefined : JSON.stringify(fields.execution)
      };
      const set = Object.entries(columns).filter(([, v]) => v !== undefined);
      const info = db.prepare(`UPDATE write_requests SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? AND status = ?`)
        .run(...set.map(([, v]) => v), id, fromStatus);
      return info.changes === 1;
    },

    listByRequester(tenantId, requesterId, limit = 50) {
      return db.prepare('SELECT * FROM write_requests WHERE tenant_id = ? AND requester_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(String(tenantId), String(requesterId), limit).map(toRequest);
    },

    listForTenant(tenantId, statuses, limit = 100) {
      const marks = statuses.map(() => '?').join(', ');
      return db.prepare(`SELECT * FROM write_requests WHERE tenant_id = ? AND status IN (${marks}) ORDER BY created_at DESC LIMIT ?`)
        .all(String(tenantId), ...statuses, limit).map(toRequest);
    },

    listNotifications(tenantId, recipientId, { unreadOnly = false, limit = 50 } = {}) {
      return db.prepare(`SELECT * FROM notifications WHERE tenant_id = ? AND recipient_id = ? ${unreadOnly ? 'AND read_at IS NULL' : ''}
        ORDER BY id DESC LIMIT ?`).all(String(tenantId), String(recipientId), limit)
        .map((n) => ({ id: n.id, requestId: n.request_id, status: n.status, message: n.message, createdAt: n.created_at, readAt: n.read_at }));
    },

    markNotificationsRead(tenantId, recipientId, ids) {
      const stmt = db.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND tenant_id = ? AND recipient_id = ? AND read_at IS NULL');
      const at = nowIso();
      return transaction(() => ids.reduce((n, id) => n + stmt.run(at, id, String(tenantId), String(recipientId)).changes, 0));
    },

    close() { db.close(); }
  };
}

module.exports = { createSystemStore, DEFAULT_PATH };
