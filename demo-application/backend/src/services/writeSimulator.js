'use strict';

/**
 * Runs a verified write against the customer database inside a transaction.
 *
 *   simulate(sql)            BEGIN -> before-image -> write -> after-image -> ROLLBACK
 *   execute(sql, expected)   BEGIN -> before-image -> write -> compare with the
 *                            approved simulation -> COMMIT, or ROLLBACK on drift
 *
 * "Drift" means the rows the write would touch are no longer the rows the
 * requester confirmed and the approver saw: a different affected-row count, or a
 * different before-image. Committing then would apply a change nobody reviewed.
 *
 * Only InnoDB tables are accepted: ROLLBACK is a no-op on MyISAM/MEMORY, so a
 * "simulation" there would really write.
 */

const crypto = require('crypto');
const { parse, toSql, constEval, describeWrite } = require('security-validation-layer');

const TRANSACTIONAL_ENGINES = new Set(['INNODB']);

class WriteExecutionError extends Error {
  constructor(code, message, status = 422) {
    super(message);
    this.name = 'WriteExecutionError';
    this.code = code;
    this.status = status;
  }
}

const quoteIdent = (name) => '`' + String(name).replace(/`/g, '``') + '`';

function targetAlias(ast, type) {
  const ref = type === 'UPDATE' ? ast.table?.[0] : type === 'DELETE' ? ast.from?.[0] : null;
  return ref?.as || null;
}

/** SELECT * over exactly the rows the UPDATE/DELETE will touch, locked for the transaction. */
function beforeImageSql(ast, target) {
  return toSql({
    type: 'select',
    columns: [{ expr: { type: 'column_ref', table: null, column: '*' }, as: null }],
    from: [{ db: null, table: target.table, as: targetAlias(ast, target.type) }],
    where: ast.where || null,
    orderby: ast.orderby || null,
    limit: ast.limit || null
  }) + ' FOR UPDATE';
}

function keyOf(row, pk) {
  return JSON.stringify(pk.map((column) => row[column]));
}

/** Order-independent fingerprint of a set of rows. */
function imageHash(rows, pk) {
  const ordered = pk.length
    ? [...rows].sort((a, b) => (keyOf(a, pk) < keyOf(b, pk) ? -1 : keyOf(a, pk) > keyOf(b, pk) ? 1 : 0))
    : [...rows].map((row) => JSON.stringify(row)).sort();
  return crypto.createHash('sha256').update(JSON.stringify(ordered)).digest('hex');
}

function createMysqlWriteEngine({ getPool, lockWaitTimeoutSec = 5 } = {}) {
  async function tableEngine(conn, table) {
    const [rows] = await conn.query(
      'SELECT ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [table]);
    if (!rows.length) throw new WriteExecutionError('UNKNOWN_TABLE', `Table ${table} does not exist.`, 404);
    return String(rows[0].engine || '').toUpperCase();
  }

  async function primaryKey(conn, table) {
    const [rows] = await conn.query(
      `SELECT COLUMN_NAME AS col FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = 'PRIMARY'
        ORDER BY ORDINAL_POSITION`, [table]);
    return rows.map((r) => r.col);
  }

  async function rowsByKey(conn, table, pk, keys) {
    if (!pk.length || !keys.length) return [];
    const columns = pk.length === 1 ? quoteIdent(pk[0]) : `(${pk.map(quoteIdent).join(', ')})`;
    const values = pk.length === 1 ? keys.map((k) => k[0]) : keys;
    const [rows] = await conn.query(`SELECT * FROM ${quoteIdent(table)} WHERE ${columns} IN (?)`, [values]);
    return rows;
  }

  /** The rows an INSERT wrote: by explicit key, by auto-increment id, or as given. */
  async function insertedRows(conn, ast, table, pk, res) {
    const columns = (ast.columns || []).map(String);
    const given = ast.values.values.map((row) => Object.fromEntries(columns.map((c, i) => [c, constEval(row.value[i]) ?? null])));
    const lowerColumns = columns.map((c) => c.toLowerCase());
    if (pk.length && pk.every((c) => lowerColumns.includes(c.toLowerCase()))) {
      const keys = given.map((row) => pk.map((c) => row[columns[lowerColumns.indexOf(c.toLowerCase())]]));
      const rows = await rowsByKey(conn, table, pk, keys);
      if (rows.length) return rows;
    }
    if (pk.length === 1 && res.insertId) {
      const ids = Array.from({ length: res.affectedRows }, (_, i) => [res.insertId + i]);
      const rows = await rowsByKey(conn, table, pk, ids);
      if (rows.length) return rows;
    }
    return given;
  }

  async function run(sql, { commit = false, expected = null } = {}) {
    const { ast } = parse(sql);
    const target = describeWrite(ast);
    const conn = await getPool().getConnection();
    try {
      await conn.query('SET SESSION innodb_lock_wait_timeout = ?', [lockWaitTimeoutSec]);
      await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await conn.beginTransaction();
      try {
        const engine = await tableEngine(conn, target.table);
        if (!TRANSACTIONAL_ENGINES.has(engine)) {
          throw new WriteExecutionError('NON_TRANSACTIONAL_TABLE',
            `Table ${target.table} uses ${engine}; ROLLBACK cannot undo writes there, so it cannot be simulated.`);
        }
        const pk = await primaryKey(conn, target.table);
        const [before] = target.type === 'INSERT' ? [[]] : await conn.query(beforeImageSql(ast, target));
        const [res] = await conn.query(sql);
        let after = [];
        if (target.type === 'UPDATE') after = await rowsByKey(conn, target.table, pk, before.map((r) => pk.map((c) => r[c])));
        if (target.type === 'INSERT') after = await insertedRows(conn, ast, target.table, pk, res);

        const outcome = {
          operation: target.type,
          table: target.table,
          affectedRows: res.affectedRows,
          changedRows: res.changedRows ?? null,
          primaryKey: pk,
          before,
          after,
          beforeHash: imageHash(before, pk)
        };

        if (!commit) {
          await conn.rollback();
          return { ...outcome, committed: false };
        }
        const drift = expected && (outcome.affectedRows !== expected.affectedRows
          ? `${outcome.affectedRows} row(s) would now change; ${expected.affectedRows} were approved.`
          : expected.beforeHash && outcome.beforeHash !== expected.beforeHash
            ? 'The rows to be changed were modified after the simulation was approved.'
            : null);
        if (drift) {
          await conn.rollback();
          return { ...outcome, committed: false, drift };
        }
        await conn.commit();
        return { ...outcome, committed: true };
      } catch (error) {
        // Never hand a connection back to the pool with a transaction still open.
        await conn.rollback().catch(() => {});
        throw error;
      }
    } finally {
      conn.release();
    }
  }

  return {
    name: 'mysql',
    simulate: (sql) => run(sql, { commit: false }),
    execute: (sql, expected) => run(sql, { commit: true, expected })
  };
}

module.exports = { createMysqlWriteEngine, WriteExecutionError, imageHash, beforeImageSql };
