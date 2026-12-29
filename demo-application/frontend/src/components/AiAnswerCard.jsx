import React from 'react';
import './presentation.css';

const fmt = (value) => Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });

/** On/off switch for the AI answer. The choice is remembered by the page. */
export function AiAnswerToggle({ enabled, onChange, disabled }) {
  return (
    <label className="ai-toggle" title="Write a short, human-friendly answer from small results (100 rows or fewer).">
      <input type="checkbox" role="switch" checked={enabled} disabled={disabled}
        aria-label="AI answer" onChange={(event) => onChange(event.target.checked)} />
      <span className="ai-toggle-track" aria-hidden="true"><span className="ai-toggle-thumb" /></span>
      <span>AI answer {enabled ? 'on' : 'off'}</span>
    </label>
  );
}

/**
 * The AI answer: the question answered in a plain sentence, written from the
 * same masked rows shown below. Numbers that cannot be traced to the rows are
 * flagged so the reader checks them against the table.
 */
export default function AiAnswerCard({ status, data, error, onRetry }) {
  if (status === 'idle') return null;
  if (status === 'loading') {
    return <section className="pl-result-card ai-card" aria-label="AI answer"><div className="pl-loading"><span className="spinner" /> Writing the answer…</div></section>;
  }
  if (status === 'error') {
    return (
      <section className="pl-result-card ai-card is-fail" aria-label="AI answer">
        <div className="pl-result-head"><h3>AI answer</h3></div>
        <p className="pl-error-text" role="alert">{error}</p>
        <p className="pl-muted">The results are still shown below.</p>
        {onRetry && <button type="button" className="pl-ghost" onClick={onRetry}>Retry AI answer</button>}
      </section>
    );
  }
  if (!data?.answered) {
    return (
      <section className="pl-result-card ai-card" aria-label="AI answer">
        <div className="pl-result-head"><h3>AI answer</h3><span className="pl-chip">Not used</span></div>
        <p className="pl-muted">{data?.message || 'An AI answer was not written for this result.'} The results are shown below.</p>
      </section>
    );
  }
  const verified = data.verification?.passed !== false;
  const unverified = data.verification?.unverified_values || [];
  return (
    <section className="pl-result-card ai-card is-pass" aria-label="AI answer">
      <div className="pl-result-head"><h3>AI answer</h3></div>
      <p className="ai-answer-text">{data.answer}</p>
      <span className={`dp-badge ${verified ? 'ok' : 'warn'}`}>
        {verified
          ? 'AI-written from the masked results · numbers match the data'
          : `AI-written · check ${unverified.map(fmt).join(', ')} against the table`}
      </span>
    </section>
  );
}
