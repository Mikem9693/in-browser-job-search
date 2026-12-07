// stages.js: the stages an application moves through, and how records
// saved by older versions of the app are converted.
// Pure functions with no imports, so db.js can use the conversion during a
// database upgrade without the files importing each other.

// The natural cycle, in order. "Next stage" moves one step along it.
export const STAGES = ['Draft', 'Applied', 'Passed sift', 'Assessment', 'Interviewing', 'Offer', 'Accepted'];

// Ways an application can end early. Both record the stage it ended at
// (endStage), so analytics can show where applications stop.
export const ENDINGS = ['Rejected', 'Withdrawn'];

// Every status a record can have. Never rename one: saved records and
// backup files store the name itself. Add a new name and convert old
// records in migrateRecord instead.
export const STATUSES = [...STAGES, ...ENDINGS];

// Statuses with nothing left to do.
export const FINISHED = ['Accepted', ...ENDINGS];

// Statuses used by backup format 1 (before 6 Dec 2026).
export const V1_STATUSES = ['Draft', 'Waiting', 'Closed', 'Passed sift', 'Interview', 'Rejected', 'Offer', 'Withdrawn'];

// The stage after this status, or null if there is none.
export function nextStage(status) {
  if (FINISHED.includes(status)) return null;
  const index = STAGES.indexOf(status);
  return index === -1 ? null : STAGES[index + 1];
}

// The furthest stage an application reached. For a Rejected or Withdrawn
// application, that is the stage it ended at.
export function stageReached(app) {
  return ENDINGS.includes(app.status) ? (app.endStage || 'Draft') : app.status;
}

// True if the application got at least as far as this stage.
export function reached(app, stage) {
  return STAGES.indexOf(stageReached(app)) >= STAGES.indexOf(stage);
}

// Converts a record from the old statuses (Waiting, Closed, Interview and a
// separate passedSift answer) to the new cycle. Records already in the new
// shape come back unchanged, so it is safe to run more than once.
export function migrateRecord(record) {
  const { passedSift, ...rest } = record;
  const renamed = { Waiting: 'Applied', Interview: 'Interviewing' };
  let status = renamed[record.status] || record.status;
  let endStage = record.endStage || '';
  let noReply = record.noReply || false;

  if (record.status === 'Closed') {
    status = 'Rejected';
    endStage = 'Applied';
    noReply = true;
  } else if (ENDINGS.includes(status) && !endStage) {
    // The old records only knew whether the sift was passed.
    if (passedSift === 'Yes') endStage = 'Passed sift';
    else endStage = record.appliedAt ? 'Applied' : 'Draft';
  }
  return { ...rest, status, endStage, noReply };
}
