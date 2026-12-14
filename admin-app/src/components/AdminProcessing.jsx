import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

// Local calendar date — toISOString() is UTC and would pre-fill yesterday
// before 05:30 IST.
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Admin-only Data Processing editor: mark which towers' uploaded data has
// been processed in the office. The client dashboard shows the progress.
// A tower can be marked processed only once its data is uploaded, and
// un-marking an already-processed tower needs a reason (kept in history).
export default function AdminProcessing({ projectId, enabled, onSaved }) {
  const [date, setDate] = useState(today());
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const [revertModal, setRevertModal] = useState(null); // { idx | 'all', towerNo }
  const [revertInput, setRevertInput] = useState('');
  const revertInputRef = useRef(null);

  useEffect(() => {
    if (revertModal) setTimeout(() => revertInputRef.current?.focus(), 50);
  }, [revertModal]);

  async function enable() {
    setBusy(true);
    setMsg(null);
    try {
      await api.put(`/admin/projects/${projectId}`, { processingEnabled: true });
      onSaved?.();
    } catch (e) {
      setMsg({ type: 'err', text: e.response?.data?.error || 'Failed to enable' });
    } finally {
      setBusy(false);
    }
  }

  if (!enabled) {
    return (
      <div className="card">
        <h3>Data Processing</h3>
        <p className="muted" style={{ marginTop: -4, fontSize: 13 }}>
          Data Processing is off for this project, so the client dashboard does not show it.
          Turn it on to record processing progress and show it to the client.
        </p>
        {msg && <div className="error" style={{ marginTop: 8 }}>{msg.text}</div>}
        <div className="btn-row">
          <button onClick={enable} disabled={busy}>{busy ? 'Turning on…' : 'Turn on Data Processing'}</button>
        </div>
      </div>
    );
  }

  function validateRange() {
    const f = parseInt(from, 10);
    const t = parseInt(to, 10);
    if (Number.isNaN(f) || Number.isNaN(t)) return 'Enter numeric From and To values';
    if (f < 1) return 'From must be 1 or greater';
    if (f > t) return 'From must be less than or equal to To';
    if (t - f > 1000) return 'Range too large (max 1000 towers)';
    return null;
  }

  async function loadTable() {
    const err = validateRange();
    if (err) { setMsg({ type: 'err', text: err }); return; }
    setMsg(null);
    setBusy(true);
    try {
      const { data } = await api.get(`/admin/projects/${projectId}/processing-range`, { params: { from, to } });
      setRows(data.rows.map(r => ({ ...r, revertNote: '' })));
      if (!data.rows.length) setMsg({ type: 'err', text: 'No towers on this line in that range.' });
    } catch (e) {
      setMsg({ type: 'err', text: e.response?.data?.error || 'Failed to load towers' });
    } finally {
      setBusy(false);
    }
  }

  function toggle(idx) {
    const row = rows[idx];
    if (!row.uploaded) return;
    if (row.processed && row.alreadyProcessed) {
      setRevertInput(row.revertNote || '');
      setRevertModal({ idx, towerNo: row.number });
      return;
    }
    setRows(prev => prev.map((r, i) => (i === idx ? { ...r, processed: !r.processed, revertNote: '' } : r)));
  }

  function toggleAll(checked) {
    if (!checked && rows.some(r => r.processed && r.alreadyProcessed)) {
      setRevertInput('');
      setRevertModal({ idx: 'all', towerNo: 'all processed' });
      return;
    }
    setRows(prev => prev.map(r => (r.uploaded ? { ...r, processed: checked, revertNote: '' } : r)));
  }

  function confirmRevert() {
    const note = revertInput.trim();
    if (!note) return;
    const { idx } = revertModal;
    setRows(prev => prev.map((r, i) => {
      if (idx === 'all') return r.uploaded ? { ...r, processed: false, revertNote: r.alreadyProcessed ? note : '' } : r;
      return i === idx ? { ...r, processed: false, revertNote: note } : r;
    }));
    setRevertModal(null);
    setRevertInput('');
  }

  function cancelRevert() {
    setRevertModal(null);
    setRevertInput('');
  }

  async function submit() {
    setBusy(true);
    setMsg(null);
    try {
      const { data } = await api.post(`/admin/projects/${projectId}/processing`, {
        date,
        rows: rows.map(r => ({ number: r.number, processed: r.processed, revertNote: r.revertNote })),
      });
      const parts = [];
      if (data.processed) parts.push(`${data.processed} marked processed`);
      if (data.unprocessed) parts.push(`${data.unprocessed} un-marked`);
      setMsg({ type: 'ok', text: parts.length ? `Saved: ${parts.join(', ')}.` : 'No changes to save.' });
      // Saved work is now recorded; un-ticking it again needs a reason.
      setRows(prev => prev && prev.map(r => ({ ...r, alreadyProcessed: r.processed, revertNote: '' })));
      onSaved?.();
    } catch (e) {
      setMsg({ type: 'err', text: e.response?.data?.error || 'Failed to save' });
    } finally {
      setBusy(false);
    }
  }

  function resetTable() {
    setRows(prev => prev && prev.map(r => ({ ...r, processed: r.alreadyProcessed, revertNote: '' })));
  }

  function close() {
    setRows(null);
    setFrom('');
    setTo('');
    setMsg(null);
  }

  const uploadedRows = rows ? rows.filter(r => r.uploaded) : [];
  const allChecked = uploadedRows.length > 0 && uploadedRows.every(r => r.processed);
  const someChecked = uploadedRows.some(r => r.processed) && !allChecked;
  const notUploadedCount = rows ? rows.length - uploadedRows.length : 0;
  const alreadyCount = rows ? rows.filter(r => r.alreadyProcessed).length : 0;

  return (
    <div className="card">
      <h3>Data Processing — mark processed towers</h3>
      <p className="muted" style={{ marginTop: -4, marginBottom: 12, fontSize: 13 }}>
        Load a tower range and tick the towers whose data has been processed. Only uploaded towers can be
        marked. Saved instantly to the client dashboard.
      </p>

      <div className="form-grid">
        <div>
          <label>Processing date</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
      </div>

      <div className="range-row">
        <div>
          <label>Tower from</label>
          <input value={from} onChange={e => setFrom(e.target.value)} placeholder="1" />
        </div>
        <div>
          <label>Tower to</label>
          <input value={to} onChange={e => setTo(e.target.value)} placeholder="20" />
        </div>
        <button className="secondary" onClick={loadTable} disabled={busy}>Load table</button>
      </div>

      {msg && <div className={msg.type === 'ok' ? 'ok-banner' : 'error'} style={{ marginTop: 8 }}>{msg.text}</div>}

      {rows && rows.length > 0 && (
        <>
          {(alreadyCount > 0 || notUploadedCount > 0) && (
            <div className="info-banner">
              {alreadyCount > 0 && `${alreadyCount} tower${alreadyCount > 1 ? 's' : ''} already processed (highlighted). `}
              {notUploadedCount > 0 && `${notUploadedCount} tower${notUploadedCount > 1 ? 's are' : ' is'} not uploaded yet and cannot be processed.`}
            </div>
          )}

          <div className="table-scroll" style={{ marginTop: 12 }}>
            <table className="update-table">
              <thead>
                <tr>
                  <th>Tower</th>
                  <th className="check-cell">Uploaded</th>
                  <th className="check-cell">
                    <input
                      type="checkbox"
                      checked={allChecked}
                      ref={el => { if (el) el.indeterminate = someChecked; }}
                      onChange={e => toggleAll(e.target.checked)}
                      disabled={!uploadedRows.length}
                    />
                    <span style={{ marginLeft: 6 }}>Processed</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => (
                  <tr key={r.number} className={r.alreadyProcessed ? 'already-done' : undefined}>
                    <td className="tower-cell">{r.number}</td>
                    <td className="check-cell">
                      {r.uploaded ? '✔' : <span className="muted" style={{ fontSize: 12 }}>Not uploaded</span>}
                    </td>
                    <td className="check-cell">
                      <input
                        type="checkbox"
                        checked={r.processed}
                        onChange={() => toggle(idx)}
                        disabled={!r.uploaded}
                        title={r.uploaded ? '' : 'Upload this tower first'}
                      />
                      {r.revertNote && (
                        <div className="issue-note-chip" title={r.revertNote}>
                          Undo: {r.revertNote.length > 14 ? r.revertNote.slice(0, 14) + '…' : r.revertNote}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="btn-row">
            <button onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            <button className="secondary" onClick={resetTable} disabled={busy}>Clear changes</button>
            <button className="ghost" onClick={close} disabled={busy}>Close</button>
          </div>
        </>
      )}

      {revertModal && (
        <div className="issue-modal-backdrop" onClick={cancelRevert}>
          <div className="issue-modal" onClick={e => e.stopPropagation()}>
            <div className="issue-modal-title">
              Undo Data Processing
              {revertModal.idx !== 'all' ? ` — Tower ${revertModal.towerNo}` : ' — all processed towers'}
            </div>
            <p className="issue-modal-hint">
              This tower is already recorded as processed. Why is it being un-marked?
              The reason is saved to the project history.
            </p>
            <textarea
              ref={revertInputRef}
              className="issue-modal-input"
              value={revertInput}
              onChange={e => setRevertInput(e.target.value)}
              rows={3}
              placeholder="e.g. Marked by mistake, Re-processing required…"
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); confirmRevert(); }
                if (e.key === 'Escape') cancelRevert();
              }}
            />
            <div className="issue-modal-actions">
              <button onClick={confirmRevert} disabled={!revertInput.trim()}>Confirm undo</button>
              <button className="ghost" onClick={cancelRevert}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
