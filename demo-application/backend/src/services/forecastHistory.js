const { parse, MAX_LIMIT_ROWS } = require('security-validation-layer');

// Forecast history needs the whole series. The default result cap
// (QUERY_MAX_ROWS) keeps the first rows only, which on an oldest-first series
// drops the latest periods. A larger, bounded cap is allowed only for
// forecast runs whose verified SQL returns aggregated rows (GROUP BY with
// only grouping keys and aggregates), never for record-level detail queries.

const DEFAULT_PREDICTION_MAX_ROWS = 1000;

function defaultMaxRows() {
  const value = Number(process.env.QUERY_MAX_ROWS || 100);
  return Number.isFinite(value) && value > 0 ? value : 100;
}

function predictionMaxRows() {
  const configured = Number(process.env.PREDICTION_MAX_ROWS || DEFAULT_PREDICTION_MAX_ROWS);
  const value = Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_PREDICTION_MAX_ROWS;
  return Math.min(Math.max(value, defaultMaxRows()), MAX_LIMIT_ROWS);
}

function topStatement(sql) {
  try {
    const { ast } = parse(sql);
    const statements = Array.isArray(ast) ? ast : [ast];
    return statements.length === 1 ? statements[0] : null;
  } catch {
    return null;
  }
}

function columnName(ref) {
  if (typeof ref?.column === 'string') return ref.column.toLowerCase();
  const value = ref?.column?.expr?.value;
  return typeof value === 'string' ? value.toLowerCase() : null;
}

// Walk an expression; column references inside an aggregate do not count.
function inspectExpr(node, state = { aggregates: 0, looseColumns: 0, star: false }, insideAggregate = false) {
  if (!node || typeof node !== 'object') return state;
  if (Array.isArray(node)) {
    node.forEach((item) => inspectExpr(item, state, insideAggregate));
    return state;
  }
  if (node.type === 'aggr_func') {
    state.aggregates += 1;
    inspectExpr(node.args, state, true);
    return state;
  }
  if (node.type === 'column_ref') {
    if (!insideAggregate) state.looseColumns += 1;
    if (!insideAggregate && node.column === '*') state.star = true;
    return state;
  }
  if (node.type === 'star' && !insideAggregate) state.star = true;
  if (node.ast || node.type === 'select') {
    state.looseColumns += 1; // a subquery is never treated as an aggregate
    return state;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key !== 'over') inspectExpr(value, state, insideAggregate);
  }
  return state;
}

/**
 * True when the statement is one SELECT with a GROUP BY and every selected
 * item is an aggregate, a constant, or one of the GROUP BY keys (by
 * expression, alias or position). Anything unrecognised returns false.
 */
function isAggregatedResult(sql) {
  const statement = topStatement(sql);
  if (!statement || statement.type !== 'select' || statement._next || statement.with) return false;
  const columns = statement.columns;
  const groupKeys = statement.groupby?.columns;
  if (!Array.isArray(columns) || !columns.length || !Array.isArray(groupKeys) || !groupKeys.length) return false;

  const keyJson = new Set(groupKeys.map((key) => JSON.stringify(key)));
  const keyNames = new Set(groupKeys.filter((key) => key.type === 'column_ref').map(columnName).filter(Boolean));
  const keyPositions = new Set(groupKeys.filter((key) => key.type === 'number').map((key) => Number(key.value)));

  return columns.every((column, index) => {
    const expr = column?.expr;
    if (!expr) return false;
    const state = inspectExpr(expr);
    if (state.star) return false;
    if (keyJson.has(JSON.stringify(expr)) || keyPositions.has(index + 1)) return true;
    if (typeof column.as === 'string' && keyNames.has(column.as.toLowerCase())) return true;
    if (expr.type === 'column_ref' && keyNames.has(columnName(expr))) return true;
    return state.looseColumns === 0; // aggregates and constants
  });
}

/** The row count of the statement's own top-level LIMIT, or null. */
function topLevelLimit(sql) {
  const limit = topStatement(sql)?.limit;
  if (!limit || !Array.isArray(limit.value) || !limit.value.length) return null;
  const count = limit.seperator === ',' ? limit.value[1] : limit.value[0];
  const value = count?.type === 'number' ? Number(count.value) : NaN;
  return Number.isInteger(value) && value > 0 ? value : null;
}

/** Row cap for this execution: larger only for aggregated forecast history. */
function executionRowLimit(sql, purpose) {
  const maxRows = defaultMaxRows();
  if (purpose !== 'prediction') return { maxRows, forecastHistory: false };
  if (!isAggregatedResult(sql)) {
    return { maxRows, forecastHistory: false,
      reason: 'The query does not return aggregated rows, so the standard row limit applies.' };
  }
  return { maxRows: predictionMaxRows(), forecastHistory: true };
}

module.exports = { isAggregatedResult, topLevelLimit, executionRowLimit, predictionMaxRows };
