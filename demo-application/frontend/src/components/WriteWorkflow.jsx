import React, { useState } from 'react';
import { Icon } from '../App.jsx';

// UI for the data modification workflow: intent, permission checks, the
// rolled-back simulation with its before/after rows, the requester's
// "Is this what you expected?" decision, and the request's status.

export const OPERATION_LABELS = Object.freeze({ UPDATE: 'Update', DELETE: 'Delete', INSERT: 'Insert', SELECT: 'Read' });

export const STATUS_LABELS = Object.freeze({
  pending: 'Pending approval', done: 'Done', rejected: 'Rejected', failed: 'Failed', expired: 'Expired'
});

const EVENT_LABELS = {
  SIMULATED: 'Simulated (rolled back)',
  CONFIRMED_BY_REQUESTER: 'Requester confirmed the result',
  ROUTED_FOR_APPROVAL: 'Sent for approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  EXECUTED: 'Executed and committed',
  EXECUTION_FAILED: 'Execution failed (rolled back)',
  EXECUTION_REFUSED: 'Execution refused',
  EXPIRED: 'Expired'
};

export const formatTime = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—');

function show(value) {
  if (value === null || value === undefined) return <span className="wr-null">NULL</span>;
  return String(value);
}

export function RequestStatusBadge({ status }) {
  return <span className={`wr-status wr-status-${status}`}>{STATUS_LABELS[status] || status}</span>;
}

export function WriteIntentCard({ intent }) {
  if (!intent) return null;
  return (
    <section className="pl-intent-card is-pass wr-intent" aria-label="Operation intent">
      <div className="pl-result-head">
        <h3>Intent: data modification</h3>
        <span className="pl-pill wr-pill-write">{OPERATION_LABELS[intent.operation]}</span>
      </div>
      <p className="pl-muted">{intent.reason} This request will not run directly: the gateway checks your role&apos;s permission,
        simulates the change in a rolled-back transaction, asks you to confirm the result, and then sends it to a higher role for approval.</p>
    </section>
  );
}

export function CheckList({ checks }) {
  if (!checks?.length) return null;
  return (
    <div className="check-list">
      {checks.map((check) => (
        <div className="check-item" key={check.label}>
          <span className={`check-mark ${check.passed ? 'pass' : 'fail'}`}><Icon name={check.passed ? 'check' : 'close'} size={15} /></span>
          <div>
            <strong>{check.label}</strong>
            <p>{check.message}</p>
            {check.reason && <p className="pl-mono pl-reason">{check.reason}</p>}
          </div>
          <span className={`mini-status ${check.passed ? 'pass' : 'fail'}`}>{check.passed ? 'Passed' : 'Failed'}</span>
        </div>
      ))}
    </div>
  );
}

export function RequestedChanges({ changes }) {
  if (!changes) return null;
  if (changes.type === 'SET') {
    return (
      <div className="wr-changes">
        {changes.assignments.map((a) => (
          <span key={a.column} className="pl-chip"><b>{a.column}</b>&nbsp;→&nbsp;{String(a.value)}</span>
        ))}
      </div>
    );
  }
  if (changes.type === 'VALUES') {
    return <div className="wr-changes"><span className="pl-chip">{changes.rows.length} new row(s): {changes.columns.join(', ')}</span></div>;
  }
  return <div className="wr-changes"><span className="pl-chip bad">Rows matching the condition will be deleted</span></div>;
}

/**
 * Before/after rows. For UPDATE each row shows its old values with the new
 * ones beneath, changed cells highlighted; DELETE shows the rows to be removed;
 * INSERT shows the rows to be added.
 */
export function AffectedRowsTable({ preview }) {
  const [expanded, setExpanded] = useState(false);
  if (!preview) return null;
  const { columns, rows, operation } = preview;
  // For UPDATE, show the key and changed columns by default so the diff is
  // visible without scrolling sideways.
  const changedSet = new Set(rows.flatMap((row) => row.changed || []));
  const keyColumns = new Set(preview.primaryKey || []);
  const focused = columns.filter((c) => keyColumns.has(c) || changedSet.has(c));
  const order = operation === 'UPDATE' && !expanded && focused.length ? focused : columns;
  const index = (column) => columns.indexOf(column);

  return (
    <div className="wr-diff">
      <div className="pl-meta-row">
        <span className={operation === 'DELETE' ? 'bad' : 'ok'}>{preview.affectedRows} row(s) affected</span>
        <span>Table: {preview.table}</span>
        {preview.masking?.maskedCells > 0 && <span>{preview.masking.maskedCells} cell(s) masked for {preview.masking.role}</span>}
        {preview.hiddenColumns?.length > 0 && <span title={preview.hiddenColumns.join(', ')}>{preview.hiddenColumns.length} denied column(s) hidden</span>}
        {operation === 'UPDATE' && columns.length > order.length && (
          <button type="button" className="wr-link" onClick={() => setExpanded(true)}>Show all {columns.length} columns</button>
        )}
        {expanded && <button type="button" className="wr-link" onClick={() => setExpanded(false)}>Show changed columns only</button>}
      </div>
      <div className="pl-table-wrap">
        <table className="pl-data-table wr-table">
          <thead>
            <tr>
              {operation === 'UPDATE' && <th className="wr-version" />}
              {order.map((column) => (
                <th key={column} className={changedSet.has(column) && operation === 'UPDATE' ? 'wr-changed-col' : ''}>
                  {column}{preview.revealedColumns?.includes(column) && <small title="The value you typed, shown unmasked"> (your input)</small>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => {
              if (operation === 'UPDATE') {
                return (
                  <React.Fragment key={row.key ?? r}>
                    <tr className="wr-before-row">
                      <td className="wr-version">Before</td>
                      {order.map((column) => <td key={column} className={row.changed.includes(column) ? 'wr-old' : ''}>{show(row.before[index(column)])}</td>)}
                    </tr>
                    <tr className="wr-after-row">
                      <td className="wr-version">After</td>
                      {order.map((column) => (
                        <td key={column} className={row.changed.includes(column) ? 'wr-new' : ''}>
                          {row.after ? show(row.after[index(column)]) : <span className="wr-null">not visible after update</span>}
                        </td>
                      ))}
                    </tr>
                  </React.Fragment>
                );
              }
              const values = operation === 'DELETE' ? row.before : row.after;
              return (
                <tr key={row.key ?? r} className={operation === 'DELETE' ? 'wr-deleted-row' : 'wr-inserted-row'}>
                  {order.map((column) => <td key={column}>{show(values[index(column)])}</td>)}
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={Math.max(order.length, 1)}>No rows.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Steps 3-6: permission result, simulation, and the yes/no confirmation. */
export function WriteSimulationCard({ simulation, decision, onConfirm, onDecline }) {
  if (!simulation || simulation.status === 'idle') return null;
  if (simulation.status === 'loading') {
    return <div className="pl-result-card pl-loading"><span className="spinner" /> Checking your permission and simulating the change…</div>;
  }
  if (simulation.status === 'error') {
    return (
      <div className="pl-result-card is-fail">
        <div className="pl-result-head"><h3>Permission check &amp; simulation</h3><span className="pl-pill pl-pill-error">Error</span></div>
        <p className="pl-error-text">{simulation.error}</p>
      </div>
    );
  }
  const data = simulation.data;
  const ok = data.status === 'SIMULATED';
  const busy = decision.status === 'loading';
  return (
    <div className={`decision-result pl-result-card ${ok ? 'is-pass' : 'is-fail'}`} aria-live="polite">
      <div className="decision-topline">
        <span className="result-symbol"><Icon name={ok ? 'check' : 'close'} size={26} /></span>
        <span className="eyebrow">Permission check &amp; simulation · {data.elapsedMs} ms</span>
      </div>
      <div className="decision-title-row">
        <h2>{ok ? 'SIMULATED' : data.status === 'SIMULATION_FAILED' ? 'DB REJECTED' : 'BLOCKED'}</h2>
        <span className="decision-pill">{ok ? `${OPERATION_LABELS[data.operation]} permitted · approval by ${data.approverRole}` : 'Not sent for approval'}</span>
      </div>
      <p className="decision-message">{data.message}</p>
      <CheckList checks={data.checks} />

      {data.finalSql && (
        <div className="inspection-summary">
          <div className="summary-heading"><span>Statement that will run after approval</span><span className="source-badge">tenant-scoped</span></div>
          <pre className="wr-sql">{data.finalSql}</pre>
          <RequestedChanges changes={data.requestedChanges} />
        </div>
      )}

      {data.preview && (
        <div className="inspection-summary">
          <div className="summary-heading"><span>Affected rows (simulated, rolled back)</span><span className="source-badge">masked</span></div>
          <AffectedRowsTable preview={data.preview} />
        </div>
      )}

      {ok && decision.status !== 'submitted' && decision.status !== 'declined' && (
        <div className="wr-confirm" role="group" aria-labelledby="wr-confirm-question">
          <div>
            <strong id="wr-confirm-question">Is this what you expected?</strong>
            <p className="pl-muted">Yes saves the request and sends it to a {data.approverRole} for approval. No discards it; nothing is saved.</p>
            {decision.error && <p className="field-error"><Icon name="close" size={15} /> {decision.error}</p>}
          </div>
          <div className="wr-confirm-buttons">
            <button type="button" className="pl-ghost wr-no" onClick={onDecline} disabled={busy}><Icon name="close" size={15} /> No</button>
            <button type="button" className="verify-button" onClick={onConfirm} disabled={busy}>
              <Icon name="check" size={16} /> {busy ? 'Sending…' : 'Yes, send for approval'}
            </button>
          </div>
        </div>
      )}
      {decision.status === 'declined' && (
        <div className="pl-banner fail"><Icon name="close" size={16} /> Discarded. Nothing was saved. Edit the question or the SQL and simulate again.</div>
      )}
    </div>
  );
}

export function EventLog({ events }) {
  if (!events?.length) return null;
  return (
    <ol className="wr-events">
      {events.map((event, i) => (
        <li key={i}>
          <span className="pl-log-time">{formatTime(event.at)}</span>
          <strong>{EVENT_LABELS[event.event] || event.event}</strong>
          {event.actorId && <span className="pl-muted"> by {event.actorId} ({event.actorRole})</span>}
          {event.detail?.reason && <span className="pl-muted"> — {event.detail.reason}</span>}
          {event.detail?.drift && <span className="pl-muted"> — {event.detail.drift}</span>}
          {event.detail?.message && <span className="pl-muted"> — {event.detail.message}</span>}
          {event.detail?.comment && <span className="pl-muted"> — “{event.detail.comment}”</span>}
        </li>
      ))}
    </ol>
  );
}

/** Step 10 on the pipeline page: where the submitted request stands. */
export function WriteRequestTracker({ request, onRefresh, refreshing }) {
  if (!request) return null;
  const status = request.requesterStatus;
  return (
    <div className={`pl-result-card ${status === 'done' ? 'is-pass' : status === 'pending' ? '' : 'is-fail'}`} aria-live="polite">
      <div className="pl-result-head">
        <h3>Data modification request</h3>
        <RequestStatusBadge status={status} />
      </div>
      <dl className="pl-facts">
        <div><dt>Request</dt><dd className="pl-mono">{request.id}</dd></div>
        <div><dt>Approver</dt><dd>{request.reviewerId ? `${request.reviewerId} (${request.reviewerRole})` : `Any ${request.approverRole} in tenant ${request.tenantId}`}</dd></div>
        {request.reviewComment && <div><dt>Comment</dt><dd>{request.reviewComment}</dd></div>}
        {request.execution && <div><dt>Result</dt><dd>{request.execution.committed ? `${request.execution.affectedRows} row(s) changed` : request.execution.drift || request.execution.error}</dd></div>}
      </dl>
      <EventLog events={request.events} />
      <div className="pl-actions">
        <span className="pl-muted">{status === 'pending' ? 'Status refreshes automatically. Approvers see this request on the approvals page.' : 'This request is closed.'}</span>
        <div className="pl-action-buttons">
          <a className="pl-ghost wr-link-button" href="#/requests">Open requests &amp; approvals</a>
          <button type="button" className="pl-ghost" onClick={onRefresh} disabled={refreshing}><Icon name="refresh" size={15} /> {refreshing ? 'Refreshing…' : 'Refresh status'}</button>
        </div>
      </div>
    </div>
  );
}
