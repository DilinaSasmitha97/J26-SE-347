import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../App.jsx';
import {
  AffectedRowsTable, CheckList, EventLog, RequestedChanges, RequestStatusBadge, OPERATION_LABELS, formatTime
} from '../components/WriteWorkflow.jsx';

// Data modification requests dashboard.
//  - Approvers (a higher role in the same tenant) see pending requests with the
//    NL query, SQL and affected rows, and approve or reject them.
//  - Requesters see their requests' status (done / pending / rejected) and
//    notifications.
// Identity is the pasted authenticated-user JSON, as on the pipeline page.

const POLL_MS = 10000;
const TIMEOUT_MS = 30000;
const STORAGE_KEY = 'policygate.requests.user';

async function post(url, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.message || `HTTP ${response.status}`);
    return data;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('No response from the backend.');
    if (error instanceof TypeError) throw new Error('The backend is not reachable.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function parseUser(text) {
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'Paste a JSON object.' };
    if (!value.userId || !value.role || value.tenantId === undefined) return { error: 'The user JSON needs userId, role and tenantId.' };
    return { value };
  } catch (error) {
    return { error: `Invalid JSON: ${error.message}` };
  }
}

function RequestCard({ request, mode, onDecide, busyId }) {
  const [open, setOpen] = useState(mode === 'approve');
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const busy = busyId === request.id;
  const decidable = mode === 'approve' && request.status === 'PENDING';

  const decide = async (action) => {
    if (action === 'reject' && !comment.trim()) { setError('Give a reason; it is sent to the requester.'); return; }
    setError(null);
    try { await onDecide(request, action, comment.trim()); } catch (e) { setError(e.message); }
  };

  return (
    <article className={`wr-card wr-card-${request.requesterStatus}`}>
      <button type="button" className="wr-card-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className={`wr-op wr-op-${request.operation.toLowerCase()}`}>{OPERATION_LABELS[request.operation]}</span>
        <span className="wr-card-title">
          <strong>{request.nlQuery || request.finalSql}</strong>
          <small>{request.table} · {request.affectedRows} row(s) · by {request.requesterId} ({request.requesterRole}) · {formatTime(request.createdAt)}</small>
        </span>
        <RequestStatusBadge status={request.requesterStatus} />
      </button>
      {open && (
        <div className="wr-card-body">
          <dl className="pl-facts">
            <div><dt>NL request</dt><dd>{request.nlQuery || '—'}</dd></div>
            <div><dt>Approver</dt><dd>{request.reviewerId ? `${request.reviewerId} (${request.reviewerRole}) · ${formatTime(request.reviewedAt)}` : `Any ${request.approverRole} in tenant ${request.tenantId}`}</dd></div>
            {request.reviewComment && <div><dt>Comment</dt><dd>{request.reviewComment}</dd></div>}
            {request.execution && <div><dt>Execution</dt><dd>{request.execution.committed
              ? `Committed · ${request.execution.affectedRows} row(s) · ${formatTime(request.executedAt)}`
              : `Not committed · ${request.execution.drift || request.execution.error}`}</dd></div>}
            <div><dt>Expires</dt><dd>{formatTime(request.expiresAt)}</dd></div>
          </dl>
          <div className="wr-section-label">SQL that runs on approval (tenant-scoped)</div>
          <pre className="wr-sql">{request.finalSql}</pre>
          {request.originalSql !== request.finalSql && <details><summary>SQL as submitted</summary><pre className="wr-sql">{request.originalSql}</pre></details>}
          {request.generatedSql && request.generatedSql !== request.originalSql && <details><summary>SQL as generated (edited by the requester)</summary><pre className="wr-sql">{request.generatedSql}</pre></details>}
          <RequestedChanges changes={request.preview?.requestedChanges} />
          <div className="wr-section-label">Affected rows (simulated before submission)</div>
          <AffectedRowsTable preview={request.preview} />
          <details><summary>Permission checks at submission ({request.checks.filter((c) => c.passed).length}/{request.checks.length} passed)</summary><CheckList checks={request.checks} /></details>
          <div className="wr-section-label">Audit log</div>
          <EventLog events={request.events} />
          {decidable && (
            <div className="wr-decide">
              <label className="pl-label" htmlFor={`wr-comment-${request.id}`}>Comment (required to reject)</label>
              <textarea id={`wr-comment-${request.id}`} className="pl-question wr-comment" value={comment} maxLength={1000}
                onChange={(event) => setComment(event.target.value)} placeholder="Optional note for approval, reason for rejection" disabled={busy} />
              {error && <p className="field-error"><Icon name="close" size={15} /> {error}</p>}
              <div className="wr-confirm-buttons">
                <button type="button" className="pl-ghost wr-no" onClick={() => decide('reject')} disabled={busy}><Icon name="close" size={15} /> Reject</button>
                <button type="button" className="verify-button" onClick={() => decide('approve')} disabled={busy}>
                  <Icon name="check" size={16} /> {busy ? 'Executing…' : 'Approve & execute'}
                </button>
              </div>
              <p className="pl-muted">Approving re-verifies the SQL and runs it in a transaction that commits only if it still affects exactly the rows shown above.</p>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export default function WriteRequests() {
  const [userText, setUserText] = useState(() => sessionStorage.getItem(STORAGE_KEY) || '');
  const [user, setUser] = useState(null);
  const [inputError, setInputError] = useState(null);
  const [tab, setTab] = useState('approve');
  const [queue, setQueue] = useState(null);
  const [mine, setMine] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [flash, setFlash] = useState(null);

  const load = useCallback(async (identity, { quiet = false } = {}) => {
    if (!identity) return;
    if (!quiet) setLoading(true);
    try {
      const [approvals, own] = await Promise.all([
        post('/api/write/approvals', { user: identity }),
        post('/api/write/my-requests', { user: identity })
      ]);
      setQueue(approvals); setMine(own); setLoadError(null);
    } catch (error) {
      setLoadError(error.message);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  const signIn = () => {
    const parsed = parseUser(userText);
    if (parsed.error) { setInputError(parsed.error); return; }
    setInputError(null);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(parsed.value, null, 2));
    setUser(parsed.value);
    setQueue(null); setMine(null); setFlash(null);
    load(parsed.value);
  };

  // Restore the identity used last time in this browser tab.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !userText.trim()) return;
    restored.current = true;
    const parsed = parseUser(userText);
    if (parsed.value) { setUser(parsed.value); load(parsed.value); }
  }, [userText, load]);

  useEffect(() => {
    if (!user) return undefined;
    const timer = setInterval(() => load(user, { quiet: true }), POLL_MS);
    return () => clearInterval(timer);
  }, [user, load]);

  useEffect(() => {
    if (queue && !queue.canApprove && !queue.pending.length) setTab('mine');
  }, [queue]);

  const decide = async (request, action, comment) => {
    setBusyId(request.id);
    try {
      const updated = await post(`/api/write/requests/${encodeURIComponent(request.id)}/${action}`,
        action === 'approve' ? { user, comment } : { user, reason: comment });
      setFlash(updated.status === 'EXECUTED'
        ? { ok: true, text: `Executed: ${updated.execution.affectedRows} row(s) committed. The requester was notified.` }
        : updated.status === 'REJECTED'
          ? { ok: true, text: 'Rejected. The requester was notified with your reason.' }
          : { ok: false, text: `Not executed: ${updated.execution?.drift || updated.execution?.error || updated.status}. The requester was notified.` });
      await load(user, { quiet: true });
    } finally {
      setBusyId(null);
    }
  };

  const markAllRead = async () => {
    const ids = (mine?.notifications || []).filter((n) => !n.readAt).map((n) => n.id);
    if (!ids.length) return;
    await post('/api/write/notifications/read', { user, ids }).catch(() => {});
    load(user, { quiet: true });
  };

  const unread = (mine?.notifications || []).filter((n) => !n.readAt).length;
  const pending = queue?.pending || [];
  const lists = {
    approve: { items: pending, mode: 'approve', empty: queue?.canApprove ? 'Nothing is waiting for your approval.' : `Your role (${user?.role}) does not approve data modifications.` },
    mine: { items: mine?.requests || [], mode: 'view', empty: 'You have not submitted any data modification requests.' },
    reviewed: { items: queue?.reviewed || [], mode: 'view', empty: 'You have not reviewed any requests yet.' }
  };
  const current = lists[tab];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark"><Icon name="shield" size={22} /></span>
          <div><strong>PolicyGate</strong><span>Data modification requests &amp; approvals</span></div>
        </div>
        <div className="topbar-actions">
          <a className="reset-button pl-link" href="#/pipeline"><Icon name="bolt" size={16} /> NL → SQL pipeline</a>
          <button className="reset-button" type="button" onClick={() => load(user)} disabled={!user || loading}><Icon name="refresh" size={16} /> Refresh</button>
        </div>
      </header>

      <main>
        <div className="workspace wr-workspace">
          <aside className="wr-side">
            <section className="input-card pl-step-card">
              <div className="pl-step-title"><span className="pl-step-badge">Identity</span><h2>Signed in as</h2></div>
              <textarea className="code-input pl-json-input wr-user-input" value={userText} spellCheck="false" aria-label="Authenticated user JSON"
                onChange={(event) => setUserText(event.target.value)} placeholder={'{\n  "userId": "example-manager",\n  "role": "MANAGER",\n  "tenantId": 101\n}'} />
              {inputError && <p className="field-error"><Icon name="close" size={15} /> {inputError}</p>}
              {user && <p className="pl-field-ok"><Icon name="check" size={15} /> {user.userId} · {user.role} · tenant {user.tenantId}</p>}
              <button type="button" className="verify-button wr-full" onClick={signIn} disabled={loading}><Icon name="user" size={16} /> {user ? 'Switch user' : 'Load requests'}</button>
            </section>

            {user && (
              <section className="input-card pl-step-card">
                <div className="pl-step-title">
                  <span className="pl-step-badge">Inbox</span><h2>Notifications</h2>
                  {unread > 0 && <span className="pl-pill pl-pill-loading">{unread} new</span>}
                </div>
                {!mine?.notifications?.length && <p className="pl-muted">Status updates on your requests appear here.</p>}
                <ul className="wr-notes">
                  {(mine?.notifications || []).slice(0, 12).map((note) => (
                    <li key={note.id} className={note.readAt ? '' : 'is-unread'}>
                      <RequestStatusBadge status={note.status} />
                      <span>{note.message}</span>
                      <small>{formatTime(note.createdAt)}</small>
                    </li>
                  ))}
                </ul>
                {unread > 0 && <button type="button" className="pl-ghost" onClick={markAllRead}>Mark all as read</button>}
              </section>
            )}
          </aside>

          <section className="input-card pl-step-card wr-main">
            {!user ? (
              <div className="empty-result">
                <div className="empty-orbit"><span><Icon name="user" size={32} /></span></div>
                <h2>Paste your user JSON</h2>
                <p>Approvers see data changes waiting for their role. Requesters see the status of what they submitted.</p>
              </div>
            ) : (
              <>
                <div className="wr-tabs" role="tablist">
                  <button type="button" role="tab" aria-selected={tab === 'approve'} className={tab === 'approve' ? 'active' : ''} onClick={() => setTab('approve')}>
                    Awaiting my approval <b>{pending.length}</b></button>
                  <button type="button" role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'active' : ''} onClick={() => setTab('mine')}>
                    My requests <b>{mine?.requests?.length || 0}</b></button>
                  <button type="button" role="tab" aria-selected={tab === 'reviewed'} className={tab === 'reviewed' ? 'active' : ''} onClick={() => setTab('reviewed')}>
                    Reviewed by me <b>{queue?.reviewed?.length || 0}</b></button>
                </div>
                {flash && <div className={`pl-banner ${flash.ok ? 'ok' : 'fail'}`}><Icon name={flash.ok ? 'check' : 'close'} size={16} /> {flash.text}</div>}
                {loadError && <div className="pl-banner fail"><Icon name="close" size={16} /> {loadError}</div>}
                {loading && !queue && <div className="pl-result-card pl-loading"><span className="spinner" /> Loading requests…</div>}
                <div className="wr-list">
                  {current.items.map((request) => (
                    <RequestCard key={`${tab}-${request.id}`} request={request} mode={current.mode} onDecide={decide} busyId={busyId} />
                  ))}
                  {queue && !current.items.length && <p className="pl-muted wr-empty">{current.empty}</p>}
                </div>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
