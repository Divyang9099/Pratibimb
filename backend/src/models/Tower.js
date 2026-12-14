import mongoose from 'mongoose';

// Per-tower inspection status. This is the source of truth for the map
// colours and the client KPIs.
//   captured && uploaded  -> GREEN  (done)
//   captured && !uploaded -> YELLOW (captured, upload pending)
//   !captured             -> RED    (pending)
const towerSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    // Tower number/label, e.g. "1", "T-12". Unique within a project.
    number: { type: String, required: true },
    // Optional geometry from KML so the map can draw/colour the segment.
    lat: { type: Number },
    lng: { type: Number },

    // False once a KML re-upload no longer contains this tower number. The
    // doc and all its capture/upload history are kept, but it drops out of
    // the progress counts. A later KML that re-adds the number flips this
    // back to true and the old history comes with it.
    inKml: { type: Boolean, default: true },

    // Admin-only manual override for a KML point that isn't actually a real
    // tower (a junction, substation or reference marker the KML parser swept
    // in because it has coordinates). Deliberately separate from `inKml`:
    // re-syncing or re-uploading the same KML rewrites `inKml` for every
    // number it contains, which would silently undo this if it shared the
    // field. Excluded towers drop out of the progress counts exactly like a
    // stale `inKml: false` tower, but stay excluded across KML re-syncs.
    excluded: { type: Boolean, default: false },
    excludedAt: { type: Date },
    excludedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    captured: { type: Boolean, default: false },
    capturedAt: { type: Date },
    capturedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    uploaded: { type: Boolean, default: false },
    uploadedAt: { type: Date },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    // Data Processing (admin-only): the tower's uploaded data has been
    // processed in the office. Only meaningful once `uploaded` is true.
    processed: { type: Boolean, default: false },
    processedAt: { type: Date },
    processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    issueReplace: { type: Boolean, default: false },
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

towerSchema.index({ project: 1, number: 1 }, { unique: true });

// Derived colour status used by the client map.
towerSchema.virtual('status').get(function status() {
  if (this.captured && this.uploaded) return 'green';
  if (this.captured && !this.uploaded) return 'yellow';
  return 'red';
});

towerSchema.set('toJSON', { virtuals: true });
towerSchema.set('toObject', { virtuals: true });

export default mongoose.model('Tower', towerSchema);
