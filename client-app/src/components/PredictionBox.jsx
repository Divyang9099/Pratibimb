// Year included: these are projections that can land months out, so "19 Jul"
// alone is ambiguous about which year is meant.
const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

// Forward-looking estimates derived from running daily averages.
export default function PredictionBox({ prediction }) {
  const p = prediction;
  const cells = [
    { label: 'Daily Capture Avg', value: `${p.dailyCaptureAvg} /day` },
    { label: 'Tentative Capture Done', value: fmtDate(p.tentativeCaptureDate) },
    { label: 'Daily Upload Avg', value: `${p.dailyUploadAvg} /day` },
    { label: 'Tentative Upload Done', value: fmtDate(p.tentativeUploadDate) },
    { label: 'Remaining Capture Days', value: p.remainingCaptureDays ?? '—' },
    { label: 'Remaining Upload Days', value: p.remainingUploadDays ?? '—' },
    // Present only when Data Processing is enabled for the project.
    ...(p.dailyProcessAvg !== undefined
      ? [
          { label: 'Daily Processing Avg', value: `${p.dailyProcessAvg} /day` },
          { label: 'Tentative Processing Done', value: fmtDate(p.tentativeProcessDate) },
          { label: 'Remaining Processing Days', value: p.remainingProcessDays ?? '—' },
        ]
      : []),
  ];

  return (
    <div className="panel prediction">
      <div className="panel-title">Prediction</div>
      <div className="pred-grid">
        {cells.map((c) => (
          <div className="pred-cell" key={c.label}>
            <div className="pred-label">{c.label}</div>
            <div className="pred-value">{c.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
