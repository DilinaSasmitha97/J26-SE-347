import React, { useEffect, useState } from 'react';
import baseDefaults from '../../../engine-defaults.json';
const defaults = {...baseDefaults, enhancedAccuracy:true};
import './engine-panel.css';

const storageKey = 'policyGate.readEngine.v2';
const groups = [
  ['Schema', {cache:'Schema caching', compression:'Schema compression', ranking:'Relevance ranking',
    reorder:'Schema reordering', pruning:'Schema pruning'}],
  ['Lookup and context', {enhancedAccuracy:'Enhanced Accuracy', recordLookup:'Record lookup', grounding:'Value grounding', relationships:'Relationship mapping',
    businessContext:'Use business context', dynamicDate:'Dynamic date'}],
  ['Generation and repair', {tools:'AI schema tools', validation:'Compiler validation',
    inspection:'Targeted inspection', refinement:'Auto-refinement'}]
];
const labels = Object.assign({}, ...groups.map(([, group]) => group));
const requires = { reorder:'ranking', pruning:'ranking', refinement:'validation', inspection:'refinement', maxRetries:'refinement' };

function available(key, settings) {
  const parent = requires[key];
  return !parent || (settings[parent] && available(parent, settings));
}

function loadSettings() {
  const settings = {...defaults};
  try {
    const saved = localStorage.getItem(storageKey);
    const data = JSON.parse(saved ?? localStorage.getItem('policyGate.readEngine.v1'));
    if (saved === null && data && typeof data === 'object') delete data.enhancedAccuracy;
    for (const key of Object.keys(defaults)) {
      const value = data?.[key];
      if (key === 'maxRetries' ? Number.isInteger(value) && value >= 1 && value <= 5 : typeof value === 'boolean') {
        settings[key] = value;
      }
    }
  } catch { /* Private browsing or corrupt settings. */ }
  return settings;
}

export function useEngineSettings() {
  const [settings, set] = useState(loadSettings);
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(settings)); setSaved(true); }
    catch { setSaved(false); }
  }, [settings]);
  return {settings, set, saved};
}

export function EnginePanel({engine, disabled, onChange}) {
  const {settings, set, saved} = engine;
  const change = next => { set(next); onChange(); };
  const count = Object.keys(labels).filter(k => settings[k] && available(k, settings)).length;
  return <details className="engine-panel">
    <summary>Engine configuration <small>{count} of {Object.keys(labels).length} on · SELECT</small></summary>
    <div className="engine-groups">
      {groups.map(([title, group]) => <fieldset key={title} disabled={disabled}>
        <legend>{title}</legend>
        {Object.entries(group).map(([key,label]) => {
          const enabled = available(key, settings);
          return <label key={key}>
            <span>{label}{key === 'enhancedAccuracy' && <small>{settings.grounding
              ? 'Check definitions, dates, labels, outputs and joins. Includes AI review and up to two extra corrections.'
              : 'Check dates, definitions, outputs and joins with AI review. Enable Value grounding for labels.'}</small>}{!enabled && <small>Requires {labels[requires[key]]}</small>}</span>
            <input type="checkbox" role="switch" aria-label={label} disabled={!enabled}
              checked={enabled && settings[key]} onChange={e => change({...settings,[key]:e.target.checked})}/>
          </label>;
        })}
        {group.refinement && <label>Maximum retries
          <select disabled={!available('maxRetries',settings)} value={settings.maxRetries}
            onChange={e => change({...settings,maxRetries:Number(e.target.value)})}>
            {[1,2,3,4,5].map(n => <option key={n}>{n}</option>)}
          </select>
        </label>}
      </fieldset>)}
    </div>
    <p className="pl-muted">If the schema exceeds the model limit, discovery tools run automatically.
      {' '}{saved ? 'Saved in this browser.' : 'Storage unavailable. Changes last for this session.'}</p>
    <button className="pl-ghost" type="button" disabled={disabled} onClick={() => change({...defaults})}>Restore defaults</button>
  </details>;
}

export function EngineReport({metadata:m, edited}) {
  if (!m.settings) return null;
  return <details className="engine-panel">
    <summary>Generation details <small>{m.tables_sent} of {m.tables_available} tables · {m.tool_calls || 0} tool calls</small></summary>
    {m.schema_fallback && <p>Automatic discovery · The schema exceeded the model budget.</p>}
    {m.tool_history?.length > 0 && <p>Schema requests · {m.tool_history.join(' → ')}</p>}
    <p>{m.prompt_tokens} input tokens · {m.completion_tokens} output tokens · {m.refinement_tokens || 0} retry tokens</p>
    <div className="engine-groups">{groups.map(([title,group]) => <fieldset key={title}>
      <legend>{title}</legend>
      {Object.entries(group).map(([key,label]) => <div key={key}>{label}<strong>{edited && ['enhancedAccuracy','validation'].includes(key) ? 'Edited' : m.stages?.[key] ?? (m.settings[key] ? 'Enabled' : 'Off')}</strong></div>)}
    </fieldset>)}</div>
  </details>;
}
