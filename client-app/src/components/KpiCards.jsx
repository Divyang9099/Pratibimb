import { paletteFor } from '../palette.js';

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

// The headline KPIs across the top of the client dashboard. The Data
// Processing card only exists when the module is enabled for the project.
export default function KpiCards({ kpi }) {
  const { totalTower, capture, upload, processing, acquisition } = kpi;
  const C = paletteFor(!!processing);

  return (
    <div className={`kpi-row${processing ? ' five' : ''}`}>
      <div className="kpi-card">
        <div className="kpi-label">Total Towers</div>
        <div className="kpi-value">{totalTower}</div>
      </div>

      <div className="kpi-card">
        <div className="kpi-label">Data Capture</div>
        <div className="kpi-value">
          {capture.pct}
          <span className="pct">%</span>
        </div>
        <div className="kpi-sub">
          <span className="done">Done {capture.done}</span>
          <span className="pending">Pending {capture.pending}</span>
        </div>
        <div className="bar">
          <div className="bar-fill" style={{ width: `${capture.pct}%`, background: C.captured }} />
        </div>
      </div>

      <div className="kpi-card">
        <div className="kpi-label">Data Upload</div>
        <div className="kpi-value">
          {upload.pct}
          <span className="pct">%</span>
        </div>
        <div className="kpi-sub">
          <span className="done">Done {upload.done}</span>
          <span className="pending">Pending {upload.pending}</span>
        </div>
        <div className="bar">
          <div className="bar-fill" style={{ width: `${upload.pct}%`, background: C.uploaded }} />
        </div>
      </div>

      {processing && (
        <div className="kpi-card">
          <div className="kpi-label">Data Processing</div>
          <div className="kpi-value">
            {processing.pct}
            <span className="pct">%</span>
          </div>
          <div className="kpi-sub">
            <span className="done">Done {processing.done}</span>
            <span className="pending">Pending {processing.pending}</span>
          </div>
          <div className="bar">
            <div className="bar-fill" style={{ width: `${processing.pct}%`, background: C.processed }} />
          </div>
        </div>
      )}

      <div className="kpi-card">
        <div className="kpi-label">Current Acquisition Update</div>
        <div className="acq-row">
          <span className="acq-tag start">Start</span>
          <span>{fmtDate(acquisition.start?.date)} (AM)</span>
          <span className="acq-tower">Tower {acquisition.start?.towerNo ?? '—'}</span>
        </div>
        <div className="acq-row">
          <span className="acq-tag close">Close</span>
          {acquisition.inProgress ? (
            <span className="acq-in-progress">In progress — not ended yet</span>
          ) : (
            <>
              <span>{fmtDate(acquisition.close?.date)} (PM)</span>
              <span className="acq-tower">Tower {acquisition.close?.towerNo ?? '—'}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
