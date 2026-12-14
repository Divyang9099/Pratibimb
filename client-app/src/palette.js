// One colour scheme per dashboard mode, shared by the map, its legend, the
// charts and the KPI progress bars so they always agree.
//
// Data Processing OFF (the original scheme, unchanged):
//   captured & uploaded = green, captured only = yellow, not captured = red;
//   charts: Captured green, Uploaded blue.
// Data Processing ON (green means fully done):
//   processed = green, uploaded (processing pending) = amber,
//   captured (upload pending) = yellow, not captured = red;
//   charts and bars use the same three colours.
const GREEN = '#22c55e';
const RED = '#ef4444';
const GREY = '#94a3b8';

const OFF = {
  map: { green: GREEN, yellow: '#eab308', red: RED, grey: GREY },
  captured: GREEN,
  uploaded: '#3b82f6',
};

const ON = {
  // 'blue' was the processed colour in the first release of the module;
  // mapping it keeps a newer client correct against an older backend.
  map: { green: GREEN, amber: '#d97706', yellow: '#facc15', red: RED, grey: GREY, blue: GREEN },
  captured: '#facc15',
  uploaded: '#d97706',
  processed: GREEN,
};

export const paletteFor = (processingEnabled) => (processingEnabled ? ON : OFF);
