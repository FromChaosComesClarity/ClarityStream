'use strict';
// Runs the fault catalogue against measured facts and returns findings plus
// an ordered plan. Order matters: setting capture = kms without the
// capability leaves the host worse off than before, so fixes are sequenced by
// dependency, not by severity.

const { FAULTS, SEVERITY } = require('./faults');

// Earlier entries must be applied before later ones.
const ORDER = [
  'sunshine-missing',
  'nvidia-modeset-disabled',
  'kms-missing-capability',
  'nvidia-wlr-capture-is-black',
  'wireless-link-cannot-carry-a-stream',
  'resize-prep-cmd-left-behind',
  'capture-aimed-at-idle-card',
  'capture-bound-to-undriven-connector',
  'output-pin-is-stale',
  'output-pinned-with-one-display',
  'headless-output-cannot-be-captured',
  'ports-blocked-by-firewall',
  'stream-ports-ipv4-only',
  'output-not-pinned',
  'encoder-not-pinned-nvenc',
  'service-not-running-as-user',
  'sunshine-cannot-raise-its-priority',
  'moonlight-missing'
];

function diagnose(facts) {
  const findings = [];
  for (const fault of FAULTS) {
    let hit;
    try {
      hit = fault.detect(facts);
    } catch (err) {
      // A detector that throws is a bug in us, not a fault on the host. Say
      // so rather than reporting the host as healthy.
      findings.push({
        id: fault.id, title: fault.title, severity: SEVERITY.INFO,
        detectorFailed: true, evidence: `Detector threw: ${err.message}`
      });
      continue;
    }
    if (!hit) continue;
    findings.push({
      id: fault.id,
      // A detector may restate the headline. An unknown reported under a
      // title that asserts the fault is present contradicts its own evidence,
      // which is the one thing this engine must never do.
      title: hit.title ?? fault.title,
      // And a detector may soften its own severity, for the same reason it
      // may restate the headline: one condition can be a blocker in one shape
      // and somebody's deliberate choice in another, and reporting a choice
      // as a fault is how a tool starts fighting the person using it.
      severity: hit.severity ?? fault.severity,
      evidence: hit.evidence,
      detail: hit.detail ?? null,
      unknown: Boolean(hit.unknown),
      fix: hit.fix ?? { kind: 'none' }
    });
  }

  findings.sort((a, b) => {
    const ia = ORDER.indexOf(a.id), ib = ORDER.indexOf(b.id);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  // A fault we could not check is not a fault we found. Counting an unknown
  // as a blocker claims a stream would fail when the honest answer is that
  // nobody looked, which is the kind of confident wrong answer this whole
  // project exists to stop giving.
  const blockers = findings.filter((f) => f.severity === SEVERITY.BLOCKER && !f.unknown);
  const unknowns = findings.filter((f) => f.unknown);

  // Three states, not two. "I could not tell" is neither yes nor no.
  const streamable = blockers.length ? false : (unknowns.length ? null : true);

  let summary;
  if (blockers.length) {
    summary = `${blockers.length} blocker${blockers.length === 1 ? '' : 's'}: a stream would fail, stall or show black.`;
  } else if (unknowns.length) {
    summary = `Nothing is known to be wrong, but ${unknowns.length} check${unknowns.length === 1 ? '' : 's'} could not be made.`;
  } else if (facts.sunshine?.installed && facts.sunshine.unitActive !== 'active') {
    // Nothing is wrong and nothing can stream either, because Sunshine is not
    // running. "Streaming should work" would be true of the configuration and
    // false of the machine, which is the kind of confident wrong answer this
    // whole engine exists to avoid.
    summary = 'Nothing is wrong, but Sunshine is not running, so nothing can stream until it is started.';
  } else {
    summary = findings.length
      ? 'Streaming should work. Some improvements available.'
      : 'Streaming should work. Nothing to fix.';
  }

  return { findings, blockers, unknowns, streamable, summary };
}

module.exports = { diagnose, ORDER };
