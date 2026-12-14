import Tower from '../models/Tower.js';
import DailyLog from '../models/DailyLog.js';
import TowerEvent from '../models/TowerEvent.js';
import Project from '../models/Project.js';
import { compareTowerNumbers } from './kml.js';

const dayKey = (d) => {
  const dt = new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
};

const addDays = (date, n) => {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
};

// Builds the full dashboard payload for one project: KPIs, map towers,
// daily activity, prediction box and the cumulative communication chart.
export async function buildDashboard(projectId) {
  const project = await Project.findById(projectId).lean();
  if (!project) return null;

  const towers = await Tower.find({ project: projectId }).lean();
  towers.sort((a, b) => {
    const na = parseInt(a.number, 10);
    const nb = parseInt(b.number, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
    return String(a.number).localeCompare(String(b.number), undefined, { numeric: true });
  });

  // Towers dropped by a later KML revision, or manually excluded by an admin
  // (a KML point that isn't actually a tower — a junction, substation, etc.),
  // keep their history but must not count toward progress. `inKml !== false`
  // (rather than `=== true`) so docs predating the field are still active.
  const activeTowers = towers.filter((t) => t.inKml !== false && !t.excluded);

  // project.totalTowers is a snapshot of the raw KML point count at the last
  // upload/sync, which includes any manually-excluded point — subtract those
  // so "Total Towers" reflects real towers, not raw KML placemarks.
  const excludedCount = towers.filter((t) => t.inKml !== false && t.excluded).length;
  const total = (project.totalTowers || activeTowers.length) - excludedCount;
  const captured = activeTowers.filter((t) => t.captured);
  const uploaded = activeTowers.filter((t) => t.uploaded);

  const capturedDone = captured.length;
  const uploadedDone = uploaded.length;

  // Data Processing module — admin-entered, and only reported to anyone when
  // switched on for this project. With it off the payload is exactly what it
  // was before the module existed, so the client dashboard is unchanged.
  const processingEnabled = !!project.processingEnabled;
  const processed = processingEnabled ? activeTowers.filter((t) => t.processed) : [];
  const processedDone = processed.length;

  const pct = (done) => (total > 0 ? Math.round((done / total) * 1000) / 10 : 0);

  // ---- Acquisition KPI (latest start, and its matching end if closed) ----
  // The end log must belong to the same calendar day as the latest start —
  // otherwise an in-progress session (started today, not yet ended) would
  // pair today's Start with an earlier day's Close, which reads as the
  // close happening before the start.
  const latestStart = await DailyLog.findOne({ project: projectId, type: 'start' })
    .sort({ date: -1 })
    .lean();
  let latestEnd = null;
  if (latestStart) {
    const dayStart = new Date(latestStart.date);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = addDays(dayStart, 1);
    latestEnd = await DailyLog.findOne({
      project: projectId,
      type: 'end',
      date: { $gte: dayStart, $lt: dayEnd },
    })
      .sort({ date: -1 })
      .lean();
  }

  // ---- Tower issues (issueReplace with a note) ----
  // `number` is a String, so a Mongo sort would order it lexicographically
  // ("10" before "2"). Sort numerically here instead.
  const issueTowers = await Tower.find({ project: projectId, issueReplace: true, inKml: { $ne: false }, notes: { $exists: true, $ne: '' } })
    .populate('capturedBy', 'name')
    .lean();
  issueTowers.sort((a, b) => {
    const na = parseInt(a.number, 10);
    const nb = parseInt(b.number, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
    return String(a.number).localeCompare(String(b.number), undefined, { numeric: true });
  });

  const towerIssues = issueTowers.map((t) => ({
    number: t.number,
    note: t.notes,
    pilotName: t.capturedBy?.name || '',
    updatedAt: t.updatedAt,
  }));

  // ---- Non-working days ----
  const nonWorkingLogs = await DailyLog.find({ project: projectId, type: 'nonworking' })
    .populate('pilot', 'name')
    .sort({ date: -1 })
    .lean();

  const nonWorkingDays = nonWorkingLogs.map((l) => ({
    date: l.date,
    pilotName: l.pilot?.name || 'Unknown',
    note: l.note || '',
  }));

  // ---- Daily activity (capture / upload per day, with tower range) ----
  // Dates come from the immutable event log so a later save can't re-date
  // earlier work. Towers completed before the event log existed fall back to
  // their Tower.capturedAt/uploadedAt stamp.
  //
  // Replayed in the order the events were *recorded* (createdAt, then _id to
  // break ties inside one insertMany batch) — not in date order. A pilot
  // correcting a tower to an earlier day writes a revert followed by a `done`
  // at the older date; ordering by `date` would let the cancelled newer event
  // win and the correction would never reach the chart. Reverts have to be
  // replayed too, for the same reason: dropping them leaves the event they
  // cancelled standing.
  const events = await TowerEvent.find({ project: projectId })
    .sort({ createdAt: 1, _id: 1 })
    .select('number action date effect')
    .lean();
  const lastDone = { capture: new Map(), upload: new Map(), process: new Map() };
  events.forEach((e) => {
    if (e.effect === 'done') lastDone[e.action].set(e.number, e.date);
    else lastDone[e.action].delete(e.number);
  });

  // ---- Reverted work (already-done towers later un-marked, with reason) ----
  // Scoped to towers still on the current route — same reasoning as the
  // Tower Issues query below: a tower a later KML re-sync dropped (or an
  // admin excluded as not a real tower) shouldn't keep surfacing its old
  // correction history to the client forever.
  const revertLogs = await TowerEvent.find({
    project: projectId,
    effect: 'revert',
    number: { $in: activeTowers.map((t) => t.number) },
  })
    .populate('pilot', 'name')
    .sort({ date: -1, createdAt: -1 })
    .lean();

  const reverts = revertLogs
    .filter((e) => processingEnabled || e.action !== 'process')
    .map((e) => ({
      number: e.number,
      action: e.action,
      date: e.date,
      note: e.note || '',
      pilotName: e.pilot?.name || '',
    }));

  const dailyMap = new Map();
  const emptyDay = () => ({
    captured: 0, uploaded: 0, capturedNumbers: [], uploadedNumbers: [], capturedLabels: [], uploadedLabels: [],
    ...(processingEnabled ? { processed: 0, processedNumbers: [], processedLabels: [] } : {}),
  });
  const bump = (dateVal, field, towerNum) => {
    if (!dateVal) return;
    const k = dayKey(dateVal);
    if (!dailyMap.has(k)) {
      dailyMap.set(k, { date: k, ...emptyDay(), nonWorking: false });
    }
    const entry = dailyMap.get(k);
    entry[field] += 1;
    const n = parseInt(towerNum, 10);
    if (!isNaN(n)) entry[`${field}Numbers`].push(n);
    entry[`${field}Labels`].push(String(towerNum));
  };
  const captureDate = (t) => lastDone.capture.get(t.number) || t.capturedAt;
  const uploadDate = (t) => lastDone.upload.get(t.number) || t.uploadedAt;
  captured.forEach((t) => bump(captureDate(t), 'captured', t.number));
  uploaded.forEach((t) => bump(uploadDate(t), 'uploaded', t.number));
  const processDate = (t) => lastDone.process.get(t.number) || t.processedAt;
  processed.forEach((t) => bump(processDate(t), 'processed', t.number));

  // Merge non-working days into the activity map (0 towers, labelled by date)
  nonWorkingLogs.forEach((l) => {
    const k = dayKey(l.date);
    if (!dailyMap.has(k)) {
      dailyMap.set(k, { date: k, ...emptyDay(), nonWorking: true, nonWorkingNote: l.note || '' });
    } else {
      dailyMap.get(k).nonWorking = true;
    }
  });

  const fmtShort = (dateStr) => {
    const d = new Date(dateStr + 'T12:00:00');
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  };

  // "3,4,6,7,8" -> "3-4, 6-8" — groups consecutive tower numbers so the
  // tooltip shows the real towers instead of a min-max span that swallows
  // gaps (e.g. captured 2 & 5 on the same day used to render as "Towers 2-5",
  // implying 3 and 4 were done too).
  //
  // Labels with a suffix ("1A", "164/2") sit between whole numbers on the
  // line: one inside a run ("1-2" covers 1A…1G) is absorbed into it, any
  // other is listed by its own label, so "1A" alone never reads as "1".
  const compactRanges = (labels) => {
    const unique = [...new Set(labels)];
    const sorted = unique
      .filter((l) => /^\d+$/.test(l))
      .map(Number)
      .sort((a, b) => a - b);
    const runs = [];
    if (sorted.length) {
      let start = sorted[0];
      let prev = sorted[0];
      for (let i = 1; i < sorted.length; i += 1) {
        const n = sorted[i];
        if (n === prev + 1) { prev = n; continue; }
        runs.push([start, prev]);
        start = n; prev = n;
      }
      runs.push([start, prev]);
    }
    const parts = runs.map(([a, b]) => ({ key: String(a), text: a === b ? `${a}` : `${a}-${b}` }));
    unique
      .filter((l) => !/^\d+$/.test(l))
      .forEach((l) => {
        const n = parseInt(l, 10);
        if (runs.some(([a, b]) => n >= a && n < b)) return;
        parts.push({ key: l, text: l });
      });
    return parts
      .sort((x, y) => compareTowerNumbers(x.key, y.key))
      .map((p) => p.text)
      .join(', ');
  };

  const dailyActivity = [...dailyMap.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ capturedLabels, uploadedLabels, processedLabels, ...d }) => {
      const merged = [...d.capturedNumbers, ...d.uploadedNumbers, ...(d.processedNumbers || [])];
      const min = merged.length ? Math.min(...merged) : null;
      const max = merged.length ? Math.max(...merged) : null;
      return {
        ...d,
        towerLabel: d.nonWorking
          ? `Off ${fmtShort(d.date)}`
          : min != null
            ? min === max ? `T${min}` : `T${min}–T${max}`
            : d.date,
        capturedTowerLabel: compactRanges(capturedLabels),
        uploadedTowerLabel: compactRanges(uploadedLabels),
        ...(processingEnabled ? { processedTowerLabel: compactRanges(processedLabels) } : {}),
      };
    });

  // ---- Cumulative communication chart (capture solid vs upload dashed) ----
  let cumCap = 0;
  let cumUp = 0;
  let cumProc = 0;
  const communication = dailyActivity.map((d) => {
    cumCap += d.captured;
    cumUp += d.uploaded;
    if (!processingEnabled) return { date: d.date, towerLabel: d.towerLabel, capture: cumCap, upload: cumUp };
    cumProc += d.processed;
    return { date: d.date, towerLabel: d.towerLabel, capture: cumCap, upload: cumUp, process: cumProc };
  });

  // ---- Prediction box ----
  const captureDays = new Set(captured.map((t) => dayKey(captureDate(t)))).size;
  const uploadDays = new Set(uploaded.map((t) => dayKey(uploadDate(t)))).size;
  const dailyCaptureAvg = captureDays ? Math.round((capturedDone / captureDays) * 10) / 10 : 0;
  const dailyUploadAvg = uploadDays ? Math.round((uploadedDone / uploadDays) * 10) / 10 : 0;

  const remainingCapture = Math.max(total - capturedDone, 0);
  const remainingUpload = Math.max(total - uploadedDone, 0);
  const remainingCaptureDays = dailyCaptureAvg ? Math.ceil(remainingCapture / dailyCaptureAvg) : null;
  const remainingUploadDays = dailyUploadAvg ? Math.ceil(remainingUpload / dailyUploadAvg) : null;

  const prediction = {
    dailyCaptureAvg,
    dailyUploadAvg,
    remainingCapture,
    remainingUpload,
    remainingCaptureDays,
    remainingUploadDays,
    // "Tentative" completion dates projected from the running averages.
    tentativeCaptureDate: remainingCaptureDays != null ? addDays(new Date(), remainingCaptureDays) : null,
    tentativeUploadDate: remainingUploadDays != null ? addDays(new Date(), remainingUploadDays) : null,
  };

  if (processingEnabled) {
    const processDays = new Set(processed.map((t) => dayKey(processDate(t)))).size;
    const dailyProcessAvg = processDays ? Math.round((processedDone / processDays) * 10) / 10 : 0;
    const remainingProcess = Math.max(total - processedDone, 0);
    const remainingProcessDays = dailyProcessAvg ? Math.ceil(remainingProcess / dailyProcessAvg) : null;
    Object.assign(prediction, {
      dailyProcessAvg,
      remainingProcess,
      remainingProcessDays,
      tentativeProcessDate: remainingProcessDays != null ? addDays(new Date(), remainingProcessDays) : null,
    });
  }

  return {
    project: {
      id: project._id,
      name: project.name,
      totalTowers: total,
      kml: project.kml || '',
      route: project.route || [],
      startDate: project.startDate || null,
      processingEnabled,
    },
    kpi: {
      totalTower: total,
      capture: { done: capturedDone, pending: total - capturedDone, pct: pct(capturedDone) },
      upload: { done: uploadedDone, pending: total - uploadedDone, pct: pct(uploadedDone) },
      ...(processingEnabled
        ? { processing: { done: processedDone, pending: Math.max(total - processedDone, 0), pct: pct(processedDone) } }
        : {}),
      acquisition: {
        start: latestStart
          ? { date: latestStart.date, towerNo: latestStart.towerNo }
          : null,
        close: latestEnd ? { date: latestEnd.date, towerNo: latestEnd.towerNo } : null,
        // Started today's (or the latest) session but hasn't logged End Day
        // for it yet — the client UI should say so instead of showing a
        // stale earlier close next to it.
        inProgress: !!latestStart && !latestEnd,
      },
    },
    towers: towers.map((t) => {
      const stale = t.inKml === false;
      const excluded = !!t.excluded;
      return {
        id: t._id,
        number: t.number,
        lat: t.lat,
        lng: t.lng,
        captured: t.captured,
        uploaded: t.uploaded,
        issueReplace: t.issueReplace,
        ...(processingEnabled ? { processed: !!t.processed } : {}),
        // Towers no longer on the line, or manually excluded by an admin as
        // not a real tower, render grey rather than disappearing, so neither
        // case looks like data went missing.
        stale: stale || excluded,
        excluded,
        // With Data Processing on, green means fully done (processed) and
        // uploaded-but-not-processed becomes amber. With it off, green stays
        // captured & uploaded, exactly as before the module existed.
        status: stale || excluded
          ? 'grey'
          : processingEnabled
          ? t.processed
            ? 'green'
            : t.captured && t.uploaded
            ? 'amber'
            : t.captured
            ? 'yellow'
            : 'red'
          : t.captured && t.uploaded
          ? 'green'
          : t.captured
          ? 'yellow'
          : 'red',
      };
    }),
    dailyActivity,
    communication,
    prediction,
    nonWorkingDays,
    towerIssues,
    reverts,
  };
}
