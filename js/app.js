'use strict';

(function () {

// ─── STATE ────────────────────────────────────────────────────
const state = {
  currentPatientId:  null,
  currentMainTab:    'mar',        // 'mar' | 'tar' | 'war' | 'docs'
  currentFilter:     'all',        // 'all'|'overdue'|'now'|'shift'|'prn'|'reminders'
  sortMode:          'room',
  searchQuery:       '',
  displayCount:      4,
  marPage:           0,
  pendingDocTarget:  null,         // { patientId, medIdx, slot, type }
  pendingVitalValue: null,
  pendingBehavData:  null,
  selectedNReason:   null,
  docMap:            new Map(),    // key → { result, reason, timeGiven, initials, notes, ts }
  prnDocMap:         new Map(),    // key → [{ reason, painScore, timeGiven, initials, notes, ts, followup }]
  txDocMap:          new Map(),    // key → { result, timeCompleted, initials, notes, ts }
  woundDocMap:       new Map(),    // key → { result, timeCompleted, initials, notes, ts }
};

// ─── HELPERS ─────────────────────────────────────────────────
function pad2(n) { return String(n).padStart(2, '0'); }

function now24() {
  const d = new Date();
  return pad2(d.getHours()) + pad2(d.getMinutes());
}

function nowForInput() {
  const d = new Date();
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function fmt12h(t24) {
  if (!t24 || t24.length < 4) return t24 || '';
  const hh = parseInt(t24.slice(0,2), 10);
  const mm = t24.slice(2,4);
  const ap = hh >= 12 ? 'PM' : 'AM';
  return `${hh%12||12}:${mm} ${ap}`;
}

function fmt12hInput(hhmm) {
  const [hh,mm] = hhmm.split(':').map(Number);
  const ap = hh >= 12 ? 'PM' : 'AM';
  return `${hh%12||12}:${pad2(mm)} ${ap}`;
}

function fmtDOB(s) {
  const [y,m,d] = s.split('-');
  return `${m}/${d}/${y}`;
}

function initials(name) {
  return name.split(',').map(p=>p.trim()[0]).reverse().join('').toUpperCase().slice(0,2);
}

function getShiftObj() {
  const h = new Date().getHours();
  if (h>=7  && h<15) return { label:'Day Shift (7a–3p)',     code:'day' };
  if (h>=15 && h<23) return { label:'Evening Shift (3p–11p)', code:'evening' };
  return { label:'Night Shift (11p–7a)', code:'night' };
}

function fmtDateFull() {
  const d = new Date();
  const days  = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const months= ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${days[d.getDay()]}, ${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

function escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

let _toastTimer = null;
function toast(msg, type='') {
  const el = qs('#toast');
  el.textContent = msg;
  el.className = 'toast' + (type ? ` toast-${type}` : '');
  el.hidden = false;
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}

function qs(sel, ctx=document) { return ctx.querySelector(sel); }
function qsa(sel, ctx=document) { return ctx.querySelectorAll(sel); }

// ─── STATUS LOGIC ─────────────────────────────────────────────
function computeScheduledStatus(med, docKey) {
  const doc = state.docMap.get(docKey);
  if (doc) return doc.result;
  const n = new Date();
  const nowMins = n.getHours()*60 + n.getMinutes();
  const schMins = parseInt(med.scheduledTime.slice(0,2),10)*60 + parseInt(med.scheduledTime.slice(2,4),10);
  const diff = nowMins - schMins;
  if (diff > 60)  return 'Late';
  if (diff >= -15) return 'Due';
  return 'Pending';
}

function getSlotShift(slot) {
  const h = parseInt(slot.slice(0,2), 10);
  if (h>=7  && h<15) return 'day';
  if (h>=15 && h<23) return 'evening';
  return 'night';
}

function getMedPassProgress(patient) {
  let total=0, given=0;
  patient.medications.forEach((med, idx) => {
    const key = `${patient.id}-${med.scheduledTime}-${idx}`;
    const doc = state.docMap.get(key);
    total++;
    if (doc && doc.result === 'Given') given++;
  });
  return { given, total };
}

function getFilterCounts(patient) {
  let overdue=0, now=0, shiftCount=0, prn=patient.prnMedications.length;
  const shift = getShiftObj().code;
  patient.medications.forEach((med, idx) => {
    const key = `${patient.id}-${med.scheduledTime}-${idx}`;
    const status = computeScheduledStatus(med, key);
    if (status === 'Late') overdue++;
    if (status === 'Due')  now++;
    if (getSlotShift(med.scheduledTime) === shift) shiftCount++;
  });
  return { overdue, now, shift:shiftCount, prn };
}

// ─── ROUTER ───────────────────────────────────────────────────
function showScreen(id) {
  qsa('.screen').forEach(s => s.classList.remove('active'));
  const el = qs('#'+id);
  if (el) el.classList.add('active');
}

// ─── CENSUS SCREEN ────────────────────────────────────────────
function renderCensus() {
  const shiftObj = getShiftObj();
  qs('#census-shift-info').textContent = `${fmtDateFull()} · ${shiftObj.label}`;

  const query  = state.searchQuery.toLowerCase();
  const sort   = state.sortMode;
  let patients = getAllPatients().filter(p =>
    p.name.toLowerCase().includes(query) || p.room.toLowerCase().includes(query)
  );

  if (sort === 'room') patients.sort((a,b) => a.room.localeCompare(b.room));
  else if (sort === 'name') patients.sort((a,b) => a.name.localeCompare(b.name));
  else if (sort === 'alerts') {
    patients.sort((a,b) => {
      const ca = getFilterCounts(a);
      const cb = getFilterCounts(b);
      const scoreA = ca.overdue*3 + ca.now;
      const scoreB = cb.overdue*3 + cb.now;
      return scoreB - scoreA;
    });
  }

  // Stat bar
  const totalLate = patients.reduce((n,p)=>n+getFilterCounts(p).overdue,0);
  const totalDue  = patients.reduce((n,p)=>n+getFilterCounts(p).now,0);
  qs('#census-stat-bar').innerHTML =
    `<span>${patients.length} Residents</span>` +
    (totalLate ? `<span style="color:#b91c1c;font-weight:700">${totalLate} Overdue</span>` : '') +
    (totalDue  ? `<span style="color:#0f5fa8;font-weight:700">${totalDue} Due Now</span>` : '') +
    `<span>${getShiftObj().label}</span>`;

  const grid = qs('#census-grid');
  if (!patients.length) {
    grid.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🔍</div><div class="empty-state-msg">No residents match your search.</div></div>';
    return;
  }

  grid.innerHTML = patients.map(p => buildPatientCard(p)).join('');
}

function buildPatientCard(p) {
  const counts = getFilterCounts(p);
  const prog   = getMedPassProgress(p);
  const pct    = prog.total ? Math.round(prog.given/prog.total*100) : 0;
  const ini    = initials(p.name);
  const borders = counts.overdue ? 'card-has-late' : (counts.now ? 'card-has-due' : '');

  let badges = '';
  if (counts.overdue) badges += `<span class="cbadge cbadge-late">${counts.overdue} Overdue</span>`;
  if (counts.now)     badges += `<span class="cbadge cbadge-due">${counts.now} Due</span>`;
  if (p.codeStatus === 'Comfort Care') badges += `<span class="cbadge cbadge-comfort">Comfort</span>`;
  if (p.precautions.fallRisk)  badges += `<span class="cbadge cbadge-fall">Fall Risk</span>`;
  if (p.precautions.swallow)   badges += `<span class="cbadge cbadge-swallow">Swallow</span>`;
  if (p.precautions.isolation) badges += `<span class="cbadge cbadge-iso">${p.precautions.isolation}</span>`;

  return `
    <div class="pt-card ${borders}" data-pt-id="${p.id}">
      <div class="pt-card-top">
        <div class="pt-card-avatar">${ini}</div>
        <div class="pt-card-info">
          <div class="pt-card-name">${escHtml(p.name)}</div>
          <div class="pt-card-room">${escHtml(p.room)}</div>
          <div class="pt-card-meta">${p.age}y ${p.gender[0]} · ${p.codeStatus}</div>
        </div>
      </div>
      ${badges ? `<div class="card-badges">${badges}</div>` : ''}
      <div class="pt-card-bottom">
        <div class="med-progress-mini"><div class="med-progress-fill" style="width:${pct}%"></div></div>
        <div class="med-count-mini">${prog.given}/${prog.total}</div>
      </div>
    </div>`;
}

// ─── EMAR SCREEN ──────────────────────────────────────────────
function openEmar(patientId) {
  state.currentPatientId = patientId;
  state.currentMainTab   = 'mar';
  state.currentFilter    = 'all';
  state.marPage          = 0;
  renderEmar();
  showScreen('screen-emar');
  window.scrollTo(0,0);
}

function renderEmar() {
  const p = getPatientById(state.currentPatientId);
  if (!p) return;
  renderPatientHeader(p);
  renderFilterBar(p);
  renderMarControls(p);
  renderEmarContent(p);
  updateMainTabUI();
}

function renderPatientHeader(p) {
  // Avatar
  qs('#pt-avatar').textContent = initials(p.name);

  // Name row
  const all = getAllPatients();
  const idx = all.findIndex(x=>x.id===p.id);
  qs('#pt-name').textContent = p.name;
  qs('#pt-counter').textContent = `(${idx+1} of ${all.length})`;

  // Meta
  qs('#pt-meta').textContent = `${p.room} · DOB: ${fmtDOB(p.dob)} · ${p.age}y ${p.gender[0]} · ${p.attending}`;
  qs('#pt-dx').textContent   = p.primaryDx;

  // Status bar
  let statusHTML = '';
  // Code status
  const codeClass = p.codeStatus === 'Full Code' ? 'chip-code-full'
    : p.codeStatus === 'Comfort Care' ? 'chip-code-comfort' : 'chip-code-dnr';
  statusHTML += `<span class="status-chip ${codeClass}">${escHtml(p.codeStatus)}</span>`;
  // Diet
  statusHTML += `<span class="status-chip chip-diet">${escHtml(p.diet)}</span>`;
  // Allergies
  p.allergies.forEach(a => {
    const cls = a.severity==='Severe' ? 'chip-allergy' : a.severity==='Moderate' ? 'chip-allergy-mod' : 'chip-allergy-mild';
    statusHTML += `<span class="status-chip ${cls}" title="${escHtml(a.reaction)}">⚠ ${escHtml(a.allergen)}</span>`;
  });
  // Special instructions
  if (p.specialInstructions) {
    statusHTML += `<span class="status-chip chip-instructions">📋 ${escHtml(p.specialInstructions)}</span>`;
  }
  qs('#pt-status-bar').innerHTML = statusHTML;

  // Vitals panel
  const v = p.vitals;
  const vItems = [
    { label:'BP',    value: v.bp,      unit:'' },
    { label:'HR',    value: v.hr,      unit:' bpm' },
    { label:'Temp',  value: v.temp,    unit:'' },
    { label:'Resp',  value: v.resp,    unit:'/min' },
    { label:'SpO2',  value: v.spo2,    unit:'' },
    { label:'BG',    value: v.bs||'—', unit:' mg/dL' },
  ];
  qs('#pt-vitals-panel').innerHTML = vItems.map(vi =>
    `<div class="vital-item">
       <div class="vital-label">${vi.label}</div>
       <div class="vital-value">${escHtml(vi.value)}${vi.unit&&vi.value!=='—'?`<span style="font-size:10px;font-weight:400">${vi.unit}</span>`:''}</div>
       <div class="vital-time">${v.recordedAt}</div>
     </div>`
  ).join('');

  // Precautions
  let prec = '';
  if (p.precautions.swallow)   prec += `<div class="precaution-banner precaution-swallow">⚠ SWALLOW PRECAUTION – ${escHtml(p.diet)}. Crush all oral medications.</div>`;
  if (p.precautions.fallRisk)  prec += `<div class="precaution-banner precaution-fall">⚠ FALL RISK – Non-slip footwear. Bed alarm active. Call light in reach.</div>`;
  if (p.precautions.isolation) prec += `<div class="precaution-banner precaution-iso">🔴 ${escHtml(p.precautions.isolation)} ISOLATION – Gown &amp; gloves required before entering room.</div>`;
  if (p.codeStatus === 'Comfort Care') prec += `<div class="precaution-banner precaution-comfort">🕊 COMFORT CARE – Goals of care focused on comfort. Minimize interventions.</div>`;
  qs('#pt-precautions').innerHTML = prec;

  // Prev/Next nav
  const prevBtn = qs('#btn-prev-pt');
  const nextBtn = qs('#btn-next-pt');
  prevBtn.disabled = idx === 0;
  nextBtn.disabled = idx === all.length-1;
  prevBtn.style.opacity = idx===0 ? '.35' : '1';
  nextBtn.style.opacity = idx===all.length-1 ? '.35' : '1';
}

function renderFilterBar(p) {
  const counts = getFilterCounts(p);
  qs('#fc-overdue').textContent = counts.overdue;
  qs('#fc-now').textContent     = counts.now;
  qs('#fc-shift').textContent   = counts.shift;
  qs('#fc-prn').textContent     = counts.prn;
  qsa('.filter-chip').forEach(chip => {
    chip.classList.toggle('active', chip.dataset.filter === state.currentFilter);
  });
}

function renderMarControls(p) {
  const controls = qs('#mar-controls');
  // Only show for MAR tab
  controls.style.display = state.currentMainTab === 'mar' ? '' : 'none';

  const prog = getMedPassProgress(p);
  const pct  = prog.total ? Math.round(prog.given/prog.total*100) : 0;
  qs('#mar-progress-wrap').innerHTML =
    `<div class="mar-progress-label">Med Pass: ${prog.given} / ${prog.total} Given (${pct}%)</div>
     <div class="mar-progress-bar"><div class="mar-progress-fill" style="width:${pct}%"></div></div>`;

  qsa('.dc-btn').forEach(btn => {
    btn.classList.toggle('active', +btn.dataset.count === state.displayCount);
  });
}

function renderEmarContent(p) {
  const tab = state.currentMainTab;
  const content = qs('#emar-content');
  const filterBar = qs('#filter-bar');
  filterBar.style.display = (tab === 'mar') ? '' : 'none';

  if (tab === 'mar') {
    content.innerHTML = buildMARContent(p);
  } else if (tab === 'tar') {
    content.innerHTML = buildTARContent(p);
  } else if (tab === 'war') {
    content.innerHTML = buildWARContent(p);
  } else if (tab === 'docs') {
    content.innerHTML = buildDocsContent(p);
  }
}

// ─── MAR CONTENT ──────────────────────────────────────────────
function getFilteredMeds(p) {
  const filter  = state.currentFilter;
  const shift   = getShiftObj().code;
  const meds    = p.medications;
  const prns    = p.prnMedications;

  if (filter === 'prn') {
    return { meds: [], prns, showPRN: true };
  }

  let filtered = meds.filter((med, idx) => {
    const key = `${p.id}-${med.scheduledTime}-${idx}`;
    const status = computeScheduledStatus(med, key);
    if (filter === 'overdue')   return status === 'Late';
    if (filter === 'now')       return status === 'Due';
    if (filter === 'shift')     return getSlotShift(med.scheduledTime) === shift;
    if (filter === 'reminders') return med.specialInstructions != null;
    return true;
  });

  return { meds: filtered, prns: filter === 'all' ? prns : [], showPRN: filter === 'all' };
}

function buildMARContent(p) {
  const { meds, prns, showPRN } = getFilteredMeds(p);

  if (!meds.length && !prns.length) {
    return `<div class="empty-state"><div class="empty-state-icon">✓</div><div class="empty-state-msg">No medications match this filter.</div></div>`;
  }

  // Group scheduled meds by time slot
  const groups = {};
  meds.forEach((med, origIdx) => {
    const slot = med.scheduledTime;
    if (!groups[slot]) groups[slot] = [];
    groups[slot].push({ med, origIdx: p.medications.indexOf(med) });
  });

  let html = '';

  const slots = Object.keys(groups).sort();
  slots.forEach(slot => {
    const shift = getSlotShift(slot);
    html += `
      <div class="mar-time-group">
        <div class="mar-time-header">
          <span class="mar-time-label">${fmt12h(slot)}</span>
          <span class="mar-time-shift">${shift.charAt(0).toUpperCase()+shift.slice(1)} Shift</span>
        </div>
        <div class="mar-grid">
          ${groups[slot].map(({med, origIdx}) => buildMedRow(p, med, origIdx, slot)).join('')}
        </div>
      </div>`;
  });

  if (showPRN && prns.length) {
    html += `<div class="prn-section-header">PRN Medications</div>`;
    prns.forEach((prn, idx) => {
      html += buildPRNRow(p, prn, idx);
    });
  }

  return html;
}

// Build parameter chips for a medication row. Highlights chips whose threshold is
// breached by the patient's currently-recorded vitals.
function buildParamChipsHTML(med, patient) {
  const params = listHoldParams(med.holdParameters || {});
  if (!params.length) return '';
  const parsed   = getPatientReadings(patient);
  const evalRes  = evaluateHoldParameters(med, parsed);
  const breachKeys = new Set(evalRes.breaches.map(b => b.key));
  return `<div class="med-row-params" title="Hold parameters – auto-checked against current vitals">` +
    params.map(p => {
      const breached = breachKeys.has(p.key);
      return `<span class="param-chip param-chip-sm ${breached?'param-chip-breach':''}">Hold ${escHtml(p.chipText)}${breached?' ⚠':''}</span>`;
    }).join('') +
    `</div>`;
}

function buildMedRow(p, med, medIdx, slot) {
  const key    = `${p.id}-${slot}-${medIdx}`;
  const status = computeScheduledStatus(med, key);
  const doc    = state.docMap.get(key);

  const statusClass = {
    'Given': 'status-given', 'Late': 'status-late', 'Due': 'status-due',
    'Held': 'status-held', 'Refused': 'status-refused', 'Pending': '',
    'N/A': 'status-held', 'See Note': 'status-held',
  }[status] || '';

  const pillClass = {
    'Given': 'ms-given', 'Late': 'ms-late', 'Due': 'ms-due',
    'Held': 'ms-held', 'Refused': 'ms-refused', 'Pending': 'ms-pending',
    'N/A': 'ms-held', 'See Note': 'ms-pending',
  }[status] || 'ms-pending';

  // Detect any current breach so we can mark the row as "hold-recommended".
  const parsedVitals = getPatientReadings(p);
  const evalRes      = evaluateHoldParameters(med, parsedVitals);
  const breachClass  = evalRes.breaches.length ? 'med-row-breach' : '';

  let flags = '';
  if (med.controlledSubstance) flags += `<span class="med-flag flag-cs">C-II</span>`;
  if (med.highAlert)           flags += `<span class="med-flag flag-alert">HIGH ALERT</span>`;
  if (med.cytotoxic)           flags += `<span class="med-flag flag-cytotox">CYTOTOXIC</span>`;
  if (med.vitalRequired)       flags += `<span class="med-flag flag-vital">${med.vitalRequired.toUpperCase()} REQUIRED</span>`;
  if (med.behavioral)          flags += `<span class="med-flag flag-behav">BEHAVIORAL</span>`;
  if (evalRes.breaches.length) flags += `<span class="med-flag flag-breach">HOLD ⚠</span>`;

  const paramChips = buildParamChipsHTML(med, p);

  const isDocumented = !!doc;
  const yActive = doc && (doc.result === 'Given' || doc.result === 'N/A') ? 'yn-active-y' : '';
  const nActive = doc && (doc.result === 'Held' || doc.result === 'Refused' || doc.result === 'See Note') ? 'yn-active-n' : '';

  return `
    <div class="med-row ${statusClass} ${breachClass}"
         data-med-row data-pt="${p.id}" data-med-idx="${medIdx}" data-slot="${slot}">
      <span class="med-row-status ${pillClass}">${status}</span>
      <div class="med-row-name">${escHtml(med.name)}</div>
      <div class="med-row-dose">${escHtml(med.dose)} · ${escHtml(med.route)}</div>
      <div class="med-row-detail">${escHtml(med.frequency)} · ${escHtml(med.indication)}</div>
      ${flags ? `<div class="med-row-flags">${flags}</div>` : ''}
      ${paramChips}
      <div class="med-row-yn">
        <button class="yn-btn yn-y ${yActive}" data-yn="y"
                data-pt="${p.id}" data-med-idx="${medIdx}" data-slot="${slot}">Y</button>
        <button class="yn-btn yn-n ${nActive}" data-yn="n"
                data-pt="${p.id}" data-med-idx="${medIdx}" data-slot="${slot}">N</button>
      </div>
    </div>`;
}

function buildPRNRow(p, prn, prnIdx) {
  const key     = `${p.id}-prn-${prnIdx}`;
  const entries = state.prnDocMap.get(key) || [];
  const last    = entries[entries.length-1];
  const needsFollowup = last && !last.followup;

  let flags = '';
  if (prn.controlledSubstance) flags += `<span class="med-flag flag-cs">C-II</span>`;
  if (prn.highAlert)           flags += `<span class="med-flag flag-alert">HIGH ALERT</span>`;

  const lastGivenText = last ? `Last given: ${fmt12hInput(last.timeGiven)} by ${last.initials}` : 'Not given today';

  return `
    <div class="prn-row">
      <div class="prn-row-info">
        <div class="prn-row-name">${escHtml(prn.name)} ${escHtml(prn.dose)}</div>
        <div class="prn-row-detail">${escHtml(prn.route)} · ${escHtml(prn.indication)} · ${escHtml(prn.maxFrequency)}</div>
        <div class="prn-row-last">${lastGivenText}</div>
        ${flags ? `<div class="prn-row-flags">${flags}</div>` : ''}
      </div>
      <div class="prn-row-actions">
        <button class="btn-prn-give" data-prn-give data-pt="${p.id}" data-prn-idx="${prnIdx}">Give PRN</button>
        ${needsFollowup ? `<button class="btn-prn-followup" data-prn-followup data-pt="${p.id}" data-prn-idx="${prnIdx}">Follow-Up</button>` : ''}
      </div>
    </div>`;
}

// ─── TAR CONTENT ──────────────────────────────────────────────
function buildTARContent(p) {
  const txIds = p.treatments || [];
  if (!txIds.length) {
    return `<div class="empty-state"><div class="empty-state-icon">📋</div><div class="empty-state-msg">No treatments ordered.</div></div>`;
  }
  let html = '<div class="tar-list">';
  txIds.forEach((txId, idx) => {
    const tx  = TREATMENTS_LIBRARY[txId];
    if (!tx) return;
    const key = `${p.id}-tx-${txId}`;
    const doc = state.txDocMap.get(key);
    const status    = doc ? doc.result : 'Pending';
    const pillClass = status === 'Done' ? 'tar-done' : status === 'Refused' ? 'tar-refused' : 'tar-pending';

    html += `
      <div class="tar-row" data-tar-row data-pt="${p.id}" data-tx-id="${txId}">
        <div class="tar-row-info">
          <div class="tar-row-cat">${escHtml(tx.category)}</div>
          <div class="tar-row-name">${escHtml(tx.name)}</div>
          <div class="tar-row-freq">${escHtml(tx.frequency)}</div>
        </div>
        <span class="tar-status-pill ${pillClass}">${status}</span>
      </div>`;
  });
  html += '</div>';
  return html;
}

// ─── WAR CONTENT ──────────────────────────────────────────────
function buildWARContent(p) {
  const wounds = getPatientWounds(p);
  if (!wounds || !wounds.length) {
    return `<div class="no-wounds"><div style="font-size:36px;margin-bottom:8px">🩹</div>No active wounds documented for this resident.</div>`;
  }
  return wounds.map(w => {
    const key = `${p.id}-wound-${w.id}`;
    const doc = state.woundDocMap.get(key);
    return `
      <div class="war-card">
        <div class="war-card-header">
          <span class="war-card-title">${escHtml(w.location)} – ${escHtml(w.type)}</span>
          <span class="war-card-stage">${escHtml(w.stage)}</span>
        </div>
        <div class="war-detail-grid">
          <div class="war-detail-item"><div class="war-detail-label">Dimensions</div><div class="war-detail-value">${escHtml(w.dimensions)}</div></div>
          <div class="war-detail-item"><div class="war-detail-label">Dressing</div><div class="war-detail-value">${escHtml(w.dressing)}</div></div>
          <div class="war-detail-item"><div class="war-detail-label">Wound Bed</div><div class="war-detail-value">${escHtml(w.woundBed)}</div></div>
          <div class="war-detail-item"><div class="war-detail-label">Drainage</div><div class="war-detail-value">${escHtml(w.drainage)}</div></div>
          <div class="war-detail-item"><div class="war-detail-label">Odor</div><div class="war-detail-value">${escHtml(w.odor)}</div></div>
          <div class="war-detail-item"><div class="war-detail-label">Pain Score</div><div class="war-detail-value">${w.painScore}/10</div></div>
          <div class="war-detail-item"><div class="war-detail-label">Last Changed</div><div class="war-detail-value">${escHtml(w.lastChanged)}</div></div>
          <div class="war-detail-item"><div class="war-detail-label">Frequency</div><div class="war-detail-value">${escHtml(w.changeFreq)}</div></div>
        </div>
        <div class="war-notes-box"><strong>Notes:</strong> ${escHtml(w.notes)}</div>
        <div class="war-actions">
          <button class="btn-war-doc" data-wound-doc data-pt="${p.id}" data-wound-id="${w.id}" data-tx-id="${w.treatmentId}">
            ${doc ? '✓ Re-document' : 'Document Wound Care'}
          </button>
        </div>
      </div>`;
  }).join('');
}

// ─── DOCS (LABS / IMAGING / NOTES) CONTENT ────────────────────
function _fmtDocDate(s) {
  if (!s) return '';
  // Accepts 'YYYY-MM-DD HH:MM' → 'May 11, 2026 · 06:10'
  const [d,t] = s.split(' ');
  if (!d) return s;
  const [y,m,day] = d.split('-').map(Number);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[(m||1)-1]} ${day}, ${y}${t ? ' · '+t : ''}`;
}

function _labFlagHTML(flag, critical) {
  if (critical) return '<span class="lab-flag lab-flag-cr">CRITICAL</span>';
  if (flag === 'H')  return '<span class="lab-flag lab-flag-h">H</span>';
  if (flag === 'L')  return '<span class="lab-flag lab-flag-l">L</span>';
  if (flag === 'CR') return '<span class="lab-flag lab-flag-cr">CR</span>';
  return '';
}

function _abnormalCount(lab) {
  return (lab.components || []).reduce((n,c) => n + (c.flag || c.critical ? 1 : 0), 0);
}

function buildDocsContent(p) {
  const labs    = getPatientLabs(p.id);
  const imaging = getPatientImaging(p.id);
  const notes   = getPatientNotes(p.id);

  if (!labs.length && !imaging.length && !notes.length) {
    return `<div class="empty-state"><div class="empty-state-icon">📄</div><div class="empty-state-msg">No documents on file for this resident.</div></div>`;
  }

  let html = '';

  // ── Labs section
  if (labs.length) {
    html += `<div class="docs-section-header">Recent Labs <span class="docs-section-count">${labs.length}</span></div>`;
    html += '<div class="docs-list">';
    labs.forEach(lab => {
      const abn = _abnormalCount(lab);
      html += `
        <div class="doc-card" data-lab-card data-pt="${p.id}" data-lab-id="${lab.id}">
          <div class="doc-card-row">
            <div class="doc-card-icon doc-icon-lab">🧪</div>
            <div class="doc-card-info">
              <div class="doc-card-title">${escHtml(lab.panelName)}</div>
              <div class="doc-card-sub">${escHtml(lab.type)} · Collected ${escHtml(_fmtDocDate(lab.collectedAt))}</div>
              <div class="doc-card-sub2">Ordered by ${escHtml(lab.orderingMD)} · ${escHtml(lab.status)}</div>
            </div>
            <div class="doc-card-tail">
              ${abn ? `<span class="doc-abn-pill">${abn} abnormal</span>` : '<span class="doc-ok-pill">All WNL</span>'}
              <span class="doc-chevron">›</span>
            </div>
          </div>
        </div>`;
    });
    html += '</div>';
  }

  // ── Imaging section
  if (imaging.length) {
    html += `<div class="docs-section-header">Imaging <span class="docs-section-count">${imaging.length}</span></div>`;
    html += '<div class="docs-list">';
    imaging.forEach(img => {
      html += `
        <div class="doc-card" data-img-card data-pt="${p.id}" data-img-id="${img.id}">
          <div class="doc-card-row">
            <div class="doc-card-icon doc-icon-img">📷</div>
            <div class="doc-card-info">
              <div class="doc-card-title">${escHtml(img.study)}</div>
              <div class="doc-card-sub">${escHtml(img.modality)} · Performed ${escHtml(_fmtDocDate(img.performedAt))}</div>
              <div class="doc-card-sub2">Read by ${escHtml(img.radiologist)} · ${escHtml(img.status)}</div>
            </div>
            <div class="doc-card-tail"><span class="doc-chevron">›</span></div>
          </div>
        </div>`;
    });
    html += '</div>';
  }

  // ── Notes section
  if (notes.length) {
    html += `<div class="docs-section-header">Progress Notes <span class="docs-section-count">${notes.length}</span></div>`;
    html += '<div class="docs-list">';
    notes.forEach(n => {
      html += `
        <div class="doc-card" data-note-card data-pt="${p.id}" data-note-id="${n.id}">
          <div class="doc-card-row">
            <div class="doc-card-icon doc-icon-note">📝</div>
            <div class="doc-card-info">
              <div class="doc-card-title">${escHtml(n.title)}</div>
              <div class="doc-card-sub">${escHtml(n.type)} · ${escHtml(_fmtDocDate(n.authoredAt))}</div>
              <div class="doc-card-sub2">${escHtml(n.author)} · ${n.signed ? '✓ Signed' : 'Unsigned'}</div>
            </div>
            <div class="doc-card-tail"><span class="doc-chevron">›</span></div>
          </div>
        </div>`;
    });
    html += '</div>';
  }

  return html;
}

// ─── DOC MODALS (lab / imaging / note viewers) ────────────────
function openLabModal(ptId, labId) {
  const labs = getPatientLabs(ptId);
  const lab  = labs.find(l => l.id === labId);
  if (!lab) return;

  qs('#lab-modal-title').textContent = lab.panelName;
  qs('#lab-modal-type').textContent  = lab.type;
  qs('#lab-modal-meta').innerHTML = `
    <div class="lab-meta-grid">
      <div><span class="lm-lbl">Collected</span><span class="lm-val">${escHtml(_fmtDocDate(lab.collectedAt))}</span></div>
      <div><span class="lm-lbl">Resulted</span><span class="lm-val">${escHtml(_fmtDocDate(lab.resultedAt || ''))}</span></div>
      <div><span class="lm-lbl">Ordering MD</span><span class="lm-val">${escHtml(lab.orderingMD || '')}</span></div>
      <div><span class="lm-lbl">Status</span><span class="lm-val">${escHtml(lab.status || '')}</span></div>
    </div>`;
  let comp = '<div class="lab-comp-grid"><div class="lc-row lc-header"><div>Component</div><div>Value</div><div>Reference</div><div></div></div>';
  (lab.components || []).forEach(c => {
    const refRange = (c.refLow != null && c.refHigh != null) ? `${c.refLow}–${c.refHigh}` : '—';
    const rowCls = c.critical ? 'lc-row lc-critical' : (c.flag ? 'lc-row lc-abnormal' : 'lc-row');
    comp += `<div class="${rowCls}">
      <div class="lc-name">${escHtml(c.name)}</div>
      <div class="lc-val">${escHtml(String(c.value))}${c.unit?` <span class="lc-unit">${escHtml(c.unit)}</span>`:''}</div>
      <div class="lc-ref">${refRange}${c.unit?` <span class="lc-unit">${escHtml(c.unit)}</span>`:''}</div>
      <div class="lc-flag">${_labFlagHTML(c.flag, c.critical)}</div>
    </div>`;
  });
  comp += '</div>';
  qs('#lab-modal-components').innerHTML = comp;
  qs('#lab-modal-interp').innerHTML = lab.interpretation
    ? `<strong>Interpretation:</strong> ${escHtml(lab.interpretation)}`
    : '';
  qs('#lab-modal-interp').hidden = !lab.interpretation;
  openModal('modal-lab');
}

function openImagingModal(ptId, imgId) {
  const list = getPatientImaging(ptId);
  const img  = list.find(i => i.id === imgId);
  if (!img) return;
  qs('#img-modal-title').textContent = img.study;
  qs('#img-modal-modality').textContent = img.modality;
  qs('#img-modal-meta').innerHTML = `
    <div class="lab-meta-grid">
      <div><span class="lm-lbl">Performed</span><span class="lm-val">${escHtml(_fmtDocDate(img.performedAt))}</span></div>
      <div><span class="lm-lbl">Reported</span><span class="lm-val">${escHtml(_fmtDocDate(img.reportedAt || ''))}</span></div>
      <div><span class="lm-lbl">Radiologist</span><span class="lm-val">${escHtml(img.radiologist || '')}</span></div>
      <div><span class="lm-lbl">Status</span><span class="lm-val">${escHtml(img.status || '')}</span></div>
    </div>`;
  qs('#img-modal-findings').innerHTML  = `<div class="report-section-title">Findings</div><div class="report-body">${escHtml(img.findings || '')}</div>`;
  qs('#img-modal-impression').innerHTML = `<div class="report-section-title">Impression</div><div class="report-body report-impression">${escHtml(img.impression || '')}</div>`;
  openModal('modal-imaging');
}

function openNoteModal(ptId, noteId) {
  const notes = getPatientNotes(ptId);
  const n = notes.find(x => x.id === noteId);
  if (!n) return;
  qs('#note-modal-title').textContent = n.title;
  qs('#note-modal-type').textContent  = n.type;
  qs('#note-modal-meta').innerHTML = `
    <div class="lab-meta-grid">
      <div><span class="lm-lbl">Authored</span><span class="lm-val">${escHtml(_fmtDocDate(n.authoredAt))}</span></div>
      <div><span class="lm-lbl">Author</span><span class="lm-val">${escHtml(n.author || '')}</span></div>
      <div><span class="lm-lbl">Status</span><span class="lm-val">${n.signed ? '✓ Signed' : 'Unsigned'}</span></div>
    </div>`;
  qs('#note-modal-body').innerHTML = `<div class="report-body">${escHtml(n.body || '').replace(/\n/g,'<br>')}</div>`;
  openModal('modal-note');
}

function updateMainTabUI() {
  qsa('.main-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.main === state.currentMainTab);
  });
}

// ─── Y/N DOCUMENTATION WORKFLOW ───────────────────────────────
// Step 1: Entry point for Y button
function handleYButton(ptId, medIdx, slot) {
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];

  // Check allergy intercept
  const allergyConflict = checkAllergyConflict(p, med.name);
  if (allergyConflict) {
    openAllergyModal(allergyConflict, ptId, medIdx, slot);
    return;
  }

  continueYAfterAllergy(ptId, medIdx, slot);
}

function continueYAfterAllergy(ptId, medIdx, slot) {
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];

  // High alert check
  if (med.highAlert) {
    openHighAlertModal(ptId, medIdx, slot);
    return;
  }

  continueYAfterHighAlert(ptId, medIdx, slot);
}

function continueYAfterHighAlert(ptId, medIdx, slot) {
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];

  // Vitals/parameter interlock — open whenever an explicit vital is required OR
  // any structured hold parameter exists on the order.
  const hasParams = !!(med.holdParameters && Object.keys(med.holdParameters).length);
  if (med.vitalRequired || hasParams) {
    openVitalsModal(ptId, medIdx, slot);
    return;
  }

  continueYAfterVitals(ptId, medIdx, slot, null);
}

function continueYAfterVitals(ptId, medIdx, slot, vitalValue) {
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];

  // Behavioral check
  if (med.behavioral) {
    openBehavioralModal(ptId, medIdx, slot, vitalValue);
    return;
  }

  continueYAfterBehavioral(ptId, medIdx, slot, vitalValue, null);
}

function continueYAfterBehavioral(ptId, medIdx, slot, vitalValue, behavData) {
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];

  // Controlled substance
  if (med.controlledSubstance) {
    openCSWitnessModal(ptId, medIdx, slot, vitalValue, behavData);
    return;
  }

  // All checks passed — document as Given
  documentMedGiven(ptId, medIdx, slot, { notes: '', initials: '' });
}

function documentMedGiven(ptId, medIdx, slot, extra) {
  const key = `${ptId}-${slot}-${medIdx}`;
  const t   = nowForInput();
  state.docMap.set(key, {
    result:    'Given',
    reason:    '',
    timeGiven: t,
    initials:  extra.initials || '',
    notes:     extra.notes || '',
    ts:        Date.now(),
  });
  toast('Medication documented as Given', 'success');
  refreshEmarView();
}

// Step 1: Entry point for N button
function handleNButton(ptId, medIdx, slot) {
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];
  state.pendingDocTarget = { ptId, medIdx, slot };
  state.selectedNReason  = null;

  qs('#n-reason-med-name').textContent = `${med.name} ${med.dose}`;
  qsa('.reason-chip').forEach(c => c.classList.remove('selected'));
  qs('#n-reason-initials').value = '';
  qs('#n-reason-notes').value    = '';
  openModal('modal-n-reason');
}

function saveNReason() {
  const reason   = state.selectedNReason;
  const initials = qs('#n-reason-initials').value.trim().toUpperCase();
  const notes    = qs('#n-reason-notes').value.trim();

  if (!reason) { toast('Please select a reason', 'error'); return; }

  const { ptId, medIdx, slot } = state.pendingDocTarget;
  const key = `${ptId}-${slot}-${medIdx}`;
  const result = reason.startsWith('Patient Refused') ? 'Refused' : 'Held';

  state.docMap.set(key, {
    result, reason, timeGiven: nowForInput(), initials, notes, ts: Date.now(),
  });

  closeModal('modal-n-reason');
  toast(`Documented as ${result}`, 'warn');
  refreshEmarView();
}

// ─── VITALS INTERLOCK MODAL ───────────────────────────────────
const VITAL_CONFIG = {
  apical:  { label:'Apical Pulse',     unit:'bpm',     guidance:'Auscultate × 1 full minute. Compare against parameters below.' },
  glucose: { label:'Blood Glucose',    unit:'mg/dL',   guidance:'Check sliding scale. Hold per parameters below.' },
  inr:     { label:'INR',              unit:'',        guidance:'Hold per parameters below. Verify draw within 7 days.' },
  bp:      { label:'Systolic BP',      unit:'mmHg',    guidance:'Compare against parameters below.' },
  bp_hr:   { label:'BP & HR',          unit:'mmHg/bpm',guidance:'Verify both readings against parameters below.' },
  hr:      { label:'Heart Rate',       unit:'bpm',     guidance:'Compare against parameters below.' },
  resp:    { label:'Respiratory Rate', unit:'/min',    guidance:'Assess level of consciousness with reading.' },
};

// Render a vitals snapshot inside the interlock modal, marking each cell green/red.
// When lab-sourced (INR, K+, Na, Ca, BG-from-lab), shows a tiny "LAB" tag and the
// age of the result in days; >7d gets a "stale" badge.
function renderVitalsSnapshot(parsed, breaches) {
  const breachedFields = new Set(breaches.map(b => {
    switch (b.key) {
      case 'sbpMin': case 'sbpMax': return 'sbp';
      case 'dbpMin': case 'dbpMax': return 'dbp';
      case 'hrMin':  case 'hrMax':  case 'apicalMin': case 'apicalMax': return 'hr';
      case 'respMin':case 'respMax':return 'resp';
      case 'spo2Min':               return 'spo2';
      case 'tempMin':case 'tempMax':return 'temp';
      case 'glucoseMin': case 'glucoseMax': return 'glucose';
      case 'inrMin': case 'inrMax': return 'inr';
      case 'kMin':   case 'kMax':   return 'k';
      default: return null;
    }
  }).filter(Boolean));
  const labMeta = parsed._labMeta || {};
  const cell = (label, val, field, suffix='', labKey=null) => {
    const breached = breachedFields.has(field);
    const cls = breached ? 'snap-cell snap-breach' : 'snap-cell';
    const display = val == null ? '—' : `${val}${suffix}`;
    let tag = '';
    if (labKey && labMeta[labKey]) {
      const m = labMeta[labKey];
      const staleCls = m.stale ? ' snap-tag-stale' : '';
      tag = `<span class="snap-tag${staleCls}" title="Lab result ${m.ageDays} day(s) ago">LAB · ${m.ageDays}d${m.stale?' STALE':''}</span>`;
    }
    return `<div class="${cls}"><span class="snap-lbl">${label}</span><span class="snap-val">${display}</span>${tag}</div>`;
  };
  return `<div class="vitals-snapshot">
    ${cell('BP',   parsed.sbp != null ? `${parsed.sbp}/${parsed.dbp}` : null, 'sbp')}
    ${cell('HR',   parsed.hr,      'hr',   ' bpm')}
    ${cell('RR',   parsed.resp,    'resp', '/min')}
    ${cell('SpO₂', parsed.spo2,    'spo2', '%')}
    ${cell('Temp', parsed.temp,    'temp', '°F')}
    ${cell('BG',   parsed.glucose, 'glucose', '', 'glucose')}
    ${cell('INR',  parsed.inr,     'inr', '', 'inr')}
    ${cell('K⁺',   parsed.k,       'k',   ' mEq/L', 'k')}
    ${cell('Na',   parsed.na,      'na',  ' mEq/L', 'na')}
  </div>`;
}

function openVitalsModal(ptId, medIdx, slot) {
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];
  state.pendingDocTarget = { ptId, medIdx, slot };

  const cfg = VITAL_CONFIG[med.vitalRequired] || { label: med.vitalRequired || 'Vital Sign', unit:'', guidance:'' };
  const parsed   = getPatientReadings(p);
  const evalRes  = evaluateHoldParameters(med, parsed);
  const params   = listHoldParams(med.holdParameters || {});
  const customs  = (med.holdParameters && med.holdParameters.custom) || [];

  qs('#vitals-modal-title').textContent = `Parameter Check: ${cfg.label}`;
  qs('#vitals-interlock-info').innerHTML =
    `<strong>${escHtml(med.name)} ${escHtml(med.dose)}</strong> requires verification of <strong>${cfg.label}</strong> before administration. ` +
    `Current readings are auto-checked against the hold parameters below.`;
  qs('#vitals-field-label').textContent = cfg.label + ' (re-verify)';
  qs('#vitals-unit').textContent        = cfg.unit;
  qs('#vitals-param-guidance').textContent = cfg.guidance;
  qs('#vitals-interlock-value').value   = '';

  // Snapshot of current vitals with breached cells highlighted
  const snapEl = qs('#vitals-snapshot-wrap');
  if (snapEl) snapEl.innerHTML = renderVitalsSnapshot(parsed, evalRes.breaches);

  // Parameter list rendering
  const paramEl = qs('#vitals-param-list');
  if (paramEl) {
    if (!params.length && !customs.length) {
      paramEl.innerHTML = '<div class="param-empty">No threshold rules on this order.</div>';
    } else {
      const breachKeys = new Set(evalRes.breaches.map(b => b.key));
      let html = '<div class="param-chip-row">';
      params.forEach(pInfo => {
        const breached = breachKeys.has(pInfo.key);
        html += `<span class="param-chip ${breached?'param-chip-breach':''}">Hold ${escHtml(pInfo.chipText)}${breached?' ⚠':''}</span>`;
      });
      html += '</div>';
      if (customs.length) {
        html += '<ul class="param-custom-list">' +
          customs.map(c => `<li>• ${escHtml(c)}</li>`).join('') +
        '</ul>';
      }
      paramEl.innerHTML = html;
    }
  }

  // Breach banner + Hold button
  const banner   = qs('#vitals-breach-banner');
  const holdBtn  = qs('#vitals-hold-param');
  if (banner && holdBtn) {
    if (evalRes.breaches.length) {
      banner.innerHTML = '🚫 <strong>HOLD INDICATED</strong> – ' +
        evalRes.breaches.map(b => `<span class="breach-reading">${escHtml(b.reading)}</span>`).join(' · ') +
        '. Verify reading, then hold per parameter and notify provider.';
      banner.hidden = false;
      holdBtn.hidden = false;
      holdBtn.dataset.reason = 'Hold per parameter: ' + evalRes.breaches.map(b => b.rule).join(', ');
    } else {
      banner.hidden = true;
      holdBtn.hidden = true;
    }
  }

  openModal('modal-vitals');
}

// One-click hold from the vitals modal when a breach is detected.
function holdPerParameter() {
  const btn = qs('#vitals-hold-param');
  const reason = (btn && btn.dataset.reason) || 'Lab Value – Hold Per Parameters';
  const { ptId, medIdx, slot } = state.pendingDocTarget;
  const key = `${ptId}-${slot}-${medIdx}`;
  state.docMap.set(key, {
    result: 'Held',
    reason,
    timeGiven: nowForInput(),
    initials: '',
    notes: '',
    ts: Date.now(),
  });
  closeModal('modal-vitals');
  toast('Held per parameter – notify provider', 'warn');
  refreshEmarView();
}

function proceedFromVitals() {
  const { ptId, medIdx, slot } = state.pendingDocTarget;
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];
  const val = qs('#vitals-interlock-value').value.trim();
  // Re-entered reading required only when the order specifies a single-vital
  // interlock (e.g. apical pulse, INR, glucose). Pure parameter-driven checks
  // can be confirmed against the on-screen snapshot.
  if (med.vitalRequired && !val) {
    toast('Please re-verify the vital sign value', 'error');
    return;
  }
  closeModal('modal-vitals');
  continueYAfterVitals(ptId, medIdx, slot, val);
}

// ─── BEHAVIORAL MODAL ─────────────────────────────────────────
function openBehavioralModal(ptId, medIdx, slot, vitalValue) {
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];
  state.pendingDocTarget  = { ptId, medIdx, slot };
  state.pendingVitalValue = vitalValue;

  qs('#behavioral-med-name').textContent = `${med.name} ${med.dose}`;
  qs('#beh-target-behavior').value  = '';
  qs('#beh-current-status').value   = '';
  qs('#beh-notes').value            = '';
  qs('#beh-initials').value         = '';
  openModal('modal-behavioral');
}

function proceedFromBehavioral() {
  const behavior = qs('#beh-target-behavior').value;
  const status   = qs('#beh-current-status').value;
  const notes    = qs('#beh-notes').value.trim();
  const initials = qs('#beh-initials').value.trim().toUpperCase();

  if (!behavior || !status) { toast('Please complete behavioral assessment', 'error'); return; }

  const behavData = { behavior, status, notes, initials };
  closeModal('modal-behavioral');

  const { ptId, medIdx, slot } = state.pendingDocTarget;
  continueYAfterBehavioral(ptId, medIdx, slot, state.pendingVitalValue, behavData);
}

// ─── CS WITNESS MODAL ─────────────────────────────────────────
function openCSWitnessModal(ptId, medIdx, slot, vitalValue, behavData) {
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];
  state.pendingDocTarget  = { ptId, medIdx, slot };
  state.pendingVitalValue = vitalValue;
  state.pendingBehavData  = behavData;

  qs('#cs-med-name').textContent = `${med.name} ${med.dose}`;
  qs('#cs-dispensed-info').textContent = `Dispensed: ${med.dispensedSupply || med.name}`;
  qs('#cs-nurse-initials').value   = '';
  qs('#cs-witness-initials').value = '';
  qs('#cs-waste').value = '';
  qs('#cs-notes').value = '';
  openModal('modal-cs-witness');
}

function saveCSWitness() {
  const nurse   = qs('#cs-nurse-initials').value.trim().toUpperCase();
  const witness = qs('#cs-witness-initials').value.trim().toUpperCase();
  const waste   = qs('#cs-waste').value.trim();
  const notes   = qs('#cs-notes').value.trim();

  if (!nurse || !witness) { toast('Both nurse and witness initials required', 'error'); return; }
  if (nurse === witness)  { toast('Nurse and witness cannot be the same person', 'error'); return; }

  closeModal('modal-cs-witness');

  const { ptId, medIdx, slot } = state.pendingDocTarget;
  documentMedGiven(ptId, medIdx, slot, {
    notes: `[CS Witness: ${witness}] [Waste: ${waste||'N/A'}] ${notes}`,
    initials: nurse,
  });
}

// ─── HIGH ALERT MODAL ─────────────────────────────────────────
function openHighAlertModal(ptId, medIdx, slot) {
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];
  state.pendingDocTarget = { ptId, medIdx, slot };

  qs('#high-alert-med-name').textContent = `${med.name} ${med.dose}`;
  qs('#high-alert-info').innerHTML =
    `<strong>${escHtml(med.name)}</strong> is classified as a HIGH-ALERT medication. Errors may cause significant patient harm.`;
  qs('#ha-check1').checked = false;
  qs('#ha-check2').checked = false;
  qs('#ha-check3').checked = false;
  openModal('modal-high-alert');
}

function proceedFromHighAlert() {
  const c1 = qs('#ha-check1').checked;
  const c2 = qs('#ha-check2').checked;
  const c3 = qs('#ha-check3').checked;
  if (!c1||!c2||!c3) { toast('Please confirm all safety checks', 'error'); return; }
  closeModal('modal-high-alert');
  const { ptId, medIdx, slot } = state.pendingDocTarget;
  continueYAfterHighAlert(ptId, medIdx, slot);
}

// ─── ALLERGY MODAL ────────────────────────────────────────────
function checkAllergyConflict(p, medName) {
  const medLower = medName.toLowerCase();
  return p.allergies.find(a => {
    const al = a.allergen.toLowerCase();
    return medLower.includes(al) || al.includes(medLower) ||
      (al.includes('acei') && (medLower.includes('lisinopril')||medLower.includes('enalapril'))) ||
      (al.includes('nsaid') && (medLower.includes('ibuprofen')||medLower.includes('naproxen')||medLower.includes('ketorolac')));
  });
}

function openAllergyModal(allergyEntry, ptId, medIdx, slot) {
  state.pendingDocTarget = { ptId, medIdx, slot };
  qs('#allergy-alert-content').innerHTML =
    `<strong>Allergen:</strong> ${escHtml(allergyEntry.allergen)}<br>
     <strong>Reaction:</strong> ${escHtml(allergyEntry.reaction)}<br>
     <strong>Severity:</strong> ${escHtml(allergyEntry.severity)}`;
  qs('#allergy-override-reason').value   = '';
  qs('#allergy-override-initials').value = '';
  openModal('modal-allergy-alert');
}

// ─── FULL MED DOC MODAL (row tap) ─────────────────────────────
function openMedDocModal(ptId, medIdx, slot) {
  const p   = getPatientById(ptId);
  const med = p.medications[medIdx];
  const key = `${ptId}-${slot}-${medIdx}`;
  const doc = state.docMap.get(key);

  state.pendingDocTarget = { ptId, medIdx, slot };

  qs('#med-doc-badge').textContent = med.controlledSubstance ? 'CONTROLLED SUBSTANCE' : med.highAlert ? 'HIGH ALERT' : 'SCHEDULED MED';

  const names = ['Lisinopril','ACEi','Penicillin'].filter(n=>med.name.toLowerCase().includes(n.toLowerCase()));
  qs('#med-doc-title').textContent = `${med.name} ${med.dose}`;

  qs('#med-doc-detail-grid').innerHTML = `
    <div class="md-item">
      <div class="md-item-label">Dose / Route</div>
      <div class="md-item-value">${escHtml(med.dose)} ${escHtml(med.route)}</div>
    </div>
    <div class="md-item">
      <div class="md-item-label">Scheduled</div>
      <div class="md-item-value">${fmt12h(slot)}</div>
    </div>
    <div class="md-item">
      <div class="md-item-label">Frequency</div>
      <div class="md-item-value">${escHtml(med.frequency)}</div>
    </div>
    <div class="md-item">
      <div class="md-item-label">Indication</div>
      <div class="md-item-value">${escHtml(med.indication)}</div>
    </div>
    <div class="md-item md-item-full">
      <div class="md-item-label">ICD-10</div>
      <div class="md-item-value">${escHtml(med.icd10||'—')}</div>
    </div>`;

  const instrEl = qs('#med-doc-instruction');
  if (med.specialInstructions) {
    instrEl.textContent = '⚠ ' + med.specialInstructions;
    instrEl.hidden = false;
  } else {
    instrEl.hidden = true;
  }

  // Hold-parameter panel in the detail modal: shows every threshold rule on the
  // order, marks any rule currently breached by the patient's vitals.
  const paramPanel = qs('#med-doc-params');
  if (paramPanel) {
    const params  = listHoldParams(med.holdParameters || {});
    const customs = (med.holdParameters && med.holdParameters.custom) || [];
    if (!params.length && !customs.length) {
      paramPanel.hidden = true;
      paramPanel.innerHTML = '';
    } else {
      const parsed = getPatientReadings(p);
      const ev     = evaluateHoldParameters(med, parsed);
      const breachKeys = new Set(ev.breaches.map(b => b.key));
      let html = '<div class="param-panel-title">Hold Parameters</div>';
      if (params.length) {
        html += '<div class="param-chip-row">' +
          params.map(p2 => `<span class="param-chip ${breachKeys.has(p2.key)?'param-chip-breach':''}">Hold ${escHtml(p2.chipText)}${breachKeys.has(p2.key)?' ⚠':''}</span>`).join('') +
          '</div>';
      }
      if (customs.length) {
        html += '<ul class="param-custom-list">' +
          customs.map(c => `<li>• ${escHtml(c)}</li>`).join('') +
        '</ul>';
      }
      if (ev.breaches.length) {
        html += '<div class="param-breach-line">🚫 Current vitals breach: ' +
          ev.breaches.map(b => escHtml(b.reading)).join(' · ') + '</div>';
      }
      paramPanel.innerHTML = html;
      paramPanel.hidden = false;
    }
  }

  qs('#med-doc-dispensed').innerHTML = med.dispensedSupply
    ? `<strong>Dispensed:</strong> ${escHtml(med.dispensedSupply)}`
    : '';

  qs('#doc-result').value      = doc ? doc.result : '';
  qs('#doc-time-given').value  = doc ? doc.timeGiven : nowForInput();
  qs('#doc-nurse-initials').value = doc ? doc.initials : '';
  qs('#doc-med-notes').value   = doc ? doc.notes : '';
  qs('#field-hold-reason').hidden = true;
  qs('#doc-hold-reason').value = '';
  qs('#med-doc-error').hidden  = true;
  openModal('modal-med-doc');
}

function saveMedDoc() {
  const result   = qs('#doc-result').value;
  const reason   = qs('#doc-hold-reason').value;
  const timeGiven= qs('#doc-time-given').value;
  const initials = qs('#doc-nurse-initials').value.trim().toUpperCase();
  const notes    = qs('#doc-med-notes').value.trim();

  if (!result) {
    qs('#med-doc-error').textContent = 'Please select a result.';
    qs('#med-doc-error').hidden = false;
    return;
  }

  const { ptId, medIdx, slot } = state.pendingDocTarget;
  const key = `${ptId}-${slot}-${medIdx}`;

  state.docMap.set(key, { result, reason, timeGiven, initials, notes, ts: Date.now() });
  closeModal('modal-med-doc');
  toast(`Documented: ${result}`, result==='Given'?'success':'warn');
  refreshEmarView();
}

// ─── PRN GIVE MODAL ───────────────────────────────────────────
function openPRNGiveModal(ptId, prnIdx) {
  const p   = getPatientById(ptId);
  const prn = p.prnMedications[prnIdx];

  state.pendingDocTarget = { ptId, prnIdx, type: 'prn' };

  qs('#prn-med-name').textContent = `${prn.name} ${prn.dose}`;
  qs('#prn-detail-grid').innerHTML = `
    <div class="md-item">
      <div class="md-item-label">Route</div>
      <div class="md-item-value">${escHtml(prn.route)}</div>
    </div>
    <div class="md-item">
      <div class="md-item-label">Indication</div>
      <div class="md-item-value">${escHtml(prn.indication)}</div>
    </div>
    <div class="md-item md-item-full">
      <div class="md-item-label">Max Frequency</div>
      <div class="md-item-value">${escHtml(prn.maxFrequency)}</div>
    </div>`;

  const instrEl = qs('#prn-instruction');
  if (prn.specialInstructions) {
    instrEl.textContent = '⚠ ' + prn.specialInstructions;
    instrEl.hidden = false;
  } else {
    instrEl.hidden = true;
  }

  // Sliding scale
  const ssSection = qs('#prn-sliding-scale-section');
  if (prn.slidingScale) {
    ssSection.hidden = false;
    qs('#scale-glucose-input').value = '';
    qs('#scale-result-box').hidden = true;
    renderScaleTable(qs('#scale-table-wrap'));
  } else {
    ssSection.hidden = true;
  }

  qs('#prn-reason-select').value = '';
  qs('#prn-pain-section').hidden = true;
  qs('#prn-pain-score').value = 5;
  qs('#prn-pain-val').textContent = '5';
  qs('#prn-time').value     = nowForInput();
  qs('#prn-initials').value = '';
  qs('#prn-notes').value    = '';
  qs('#prn-give-error').hidden = true;
  openModal('modal-prn-give');
}

function renderScaleTable(container) {
  let html = '<div class="scale-title">Insulin Sliding Scale</div><div class="scale-table">';
  html += '<div class="scale-row scale-header"><div class="scale-cell">Blood Glucose</div><div class="scale-cell">Action</div></div>';
  SLIDING_SCALE_STANDARD.forEach(row => {
    const rangeText = row.max >= 9000 ? `> ${row.min-1} mg/dL` : `${row.min}–${row.max} mg/dL`;
    const cls = row.dose === null ? 'scale-emergency' : '';
    html += `<div class="scale-row ${cls}"><div class="scale-cell">${rangeText}</div><div class="scale-cell">${escHtml(row.action)}</div></div>`;
  });
  html += '</div>';
  container.innerHTML = html;
}

function savePRNGive() {
  const reason    = qs('#prn-reason-select').value;
  const timeGiven = qs('#prn-time').value;
  const initials  = qs('#prn-initials').value.trim().toUpperCase();
  const notes     = qs('#prn-notes').value.trim();
  const painScore = qs('#prn-pain-score').value;
  const errEl     = qs('#prn-give-error');

  if (!reason) {
    errEl.textContent = 'Please select a reason given.';
    errEl.hidden = false;
    return;
  }

  const { ptId, prnIdx } = state.pendingDocTarget;
  const key = `${ptId}-prn-${prnIdx}`;
  const entries = state.prnDocMap.get(key) || [];
  entries.push({ reason, painScore: +painScore, timeGiven, initials, notes, ts: Date.now(), followup: null });
  state.prnDocMap.set(key, entries);

  closeModal('modal-prn-give');
  toast('PRN medication documented', 'success');
  refreshEmarView();

  // Auto-prompt follow-up for pain meds after a delay
  if (reason === 'Pain') {
    setTimeout(() => openPRNFollowupModal(ptId, prnIdx), 300);
  }
}

// ─── PRN FOLLOW-UP MODAL ──────────────────────────────────────
function openPRNFollowupModal(ptId, prnIdx) {
  const p   = getPatientById(ptId);
  const prn = p.prnMedications[prnIdx];
  const key  = `${ptId}-prn-${prnIdx}`;
  const entries = state.prnDocMap.get(key) || [];
  const last = entries[entries.length-1];

  state.pendingDocTarget = { ptId, prnIdx, type: 'prn-followup' };

  qs('#followup-med-name').textContent = `${prn.name} ${prn.dose}`;
  qs('#followup-given-info').innerHTML = last
    ? `Given at ${fmt12hInput(last.timeGiven)} for: ${escHtml(last.reason)}`
    : 'PRN medication given';

  const isPain = last && last.reason === 'Pain';
  qs('#followup-pain-section').hidden = !isPain;
  qs('#followup-pain-score').value = 3;
  qs('#followup-pain-val').textContent = '3';
  qs('#followup-effectiveness').value = '';
  qs('#followup-initials').value = '';
  qs('#followup-notes').value = '';
  openModal('modal-prn-followup');
}

function saveFollowup() {
  const effectiveness = qs('#followup-effectiveness').value;
  const followupPain  = qs('#followup-pain-score').value;
  const initials      = qs('#followup-initials').value.trim().toUpperCase();
  const notes         = qs('#followup-notes').value.trim();

  const { ptId, prnIdx } = state.pendingDocTarget;
  const key = `${ptId}-prn-${prnIdx}`;
  const entries = state.prnDocMap.get(key) || [];
  if (entries.length) {
    entries[entries.length-1].followup = { effectiveness, followupPain: +followupPain, initials, notes, ts: Date.now() };
  }

  closeModal('modal-prn-followup');
  toast('Follow-up assessment saved', 'success');
  refreshEmarView();
}

// ─── TAR DOC MODAL ────────────────────────────────────────────
function openTARDocModal(ptId, txId) {
  const tx  = TREATMENTS_LIBRARY[txId];
  if (!tx) return;
  const key = `${ptId}-tx-${txId}`;
  const doc = state.txDocMap.get(key);

  state.pendingDocTarget = { ptId, txId, type: 'tar' };

  qs('#tar-doc-title').textContent = tx.name;
  qs('#tar-instructions-box').innerHTML =
    `<strong>${escHtml(tx.frequency)}</strong> · ${escHtml(tx.instructions)}`;
  qs('#tar-doc-result').value = doc ? doc.result : '';
  qs('#tar-time').value       = doc ? doc.timeCompleted : nowForInput();
  qs('#tar-initials').value   = doc ? doc.initials : '';
  qs('#tar-notes').value      = doc ? doc.notes : '';
  qs('#tar-form-error').hidden = true;
  openModal('modal-tar-doc');
}

function saveTARDoc() {
  const result    = qs('#tar-doc-result').value;
  const timeComp  = qs('#tar-time').value;
  const initials  = qs('#tar-initials').value.trim().toUpperCase();
  const notes     = qs('#tar-notes').value.trim();
  const errEl     = qs('#tar-form-error');

  if (!result) {
    errEl.textContent = 'Please select a status.';
    errEl.hidden = false;
    return;
  }

  const { ptId, txId } = state.pendingDocTarget;
  const key = `${ptId}-tx-${txId}`;
  state.txDocMap.set(key, { result, timeCompleted: timeComp, initials, notes, ts: Date.now() });
  closeModal('modal-tar-doc');
  toast(`Treatment: ${result}`, result==='Done'?'success':'warn');
  refreshEmarView();
}

// ─── WOUND DOC (WAR) ──────────────────────────────────────────
function openWoundDocModal(ptId, woundId, txId) {
  // Re-use TAR modal for wound documentation
  const tx = TREATMENTS_LIBRARY[txId];
  if (!tx) return;
  const p2 = getPatientById(ptId);
  const wounds = getPatientWounds(p2);
  const wound  = wounds && wounds.find(w=>w.id===woundId);
  if (!wound) return;

  state.pendingDocTarget = { ptId, txId, woundId, type: 'wound' };

  qs('#tar-doc-title').textContent = wound.location + ' – ' + wound.type;
  qs('#tar-instructions-box').innerHTML = tx
    ? `<strong>${escHtml(tx.frequency)}</strong> · ${escHtml(tx.instructions)}`
    : escHtml(wound.notes);
  qs('#tar-doc-result').value = '';
  qs('#tar-time').value       = nowForInput();
  qs('#tar-initials').value   = '';
  qs('#tar-notes').value      = '';
  qs('#tar-form-error').hidden = true;
  openModal('modal-tar-doc');
}

function saveWoundOrTARDoc() {
  const { type } = state.pendingDocTarget;
  if (type === 'wound') {
    const result   = qs('#tar-doc-result').value;
    const timeComp = qs('#tar-time').value;
    const initials = qs('#tar-initials').value.trim().toUpperCase();
    const notes    = qs('#tar-notes').value.trim();
    if (!result) {
      qs('#tar-form-error').textContent = 'Please select a status.';
      qs('#tar-form-error').hidden = false;
      return;
    }
    const { ptId, woundId } = state.pendingDocTarget;
    const key = `${ptId}-wound-${woundId}`;
    state.woundDocMap.set(key, { result, timeCompleted: timeComp, initials, notes, ts: Date.now() });
    closeModal('modal-tar-doc');
    toast('Wound care documented', 'success');
    refreshEmarView();
  } else {
    saveTARDoc();
  }
}

// ─── BCMA MODAL ───────────────────────────────────────────────
function openBCMAModal() {
  qs('#bcma-barcode-input').value = '';
  qs('#bcma-result').hidden = true;
  openModal('modal-bcma');
}

function verifyBCMA() {
  const val = qs('#bcma-barcode-input').value.trim();
  const resultEl = qs('#bcma-result');
  if (!val) { toast('Enter or scan a barcode', 'error'); return; }

  const p = getPatientById(state.currentPatientId);
  const simMatch = val.length >= 6;

  if (simMatch) {
    resultEl.className = 'bcma-result bcma-match';
    resultEl.textContent = '✓ Barcode verified — medication confirmed for this patient';
  } else {
    resultEl.className = 'bcma-result bcma-no-match';
    resultEl.textContent = '⚠ Barcode not recognized — verify medication manually';
  }
  resultEl.hidden = false;
}

// ─── MODAL HELPERS ────────────────────────────────────────────
function openModal(id) {
  qs('#'+id).hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeModal(id) {
  qs('#'+id).hidden = true;
  document.body.style.overflow = '';
}
function closeAllModals() {
  qsa('.modal-overlay').forEach(m => { m.hidden = true; });
  document.body.style.overflow = '';
}

function refreshEmarView() {
  const p = getPatientById(state.currentPatientId);
  if (!p) return;
  renderMarControls(p);
  renderEmarContent(p);
  renderFilterBar(p);
  renderPatientHeader(p);
}

// ─── INIT & EVENTS ────────────────────────────────────────────
function init() {
  showScreen('screen-login');

  // Login
  qs('#login-form').addEventListener('submit', e => {
    e.preventDefault();
    showScreen('screen-census');
    qs('#census-shift-info').textContent = `${fmtDateFull()} · ${getShiftObj().label}`;
    renderCensus();
  });

  // Sign out
  qs('#btn-logout').addEventListener('click', () => {
    state.docMap.clear();
    state.prnDocMap.clear();
    state.txDocMap.clear();
    state.woundDocMap.clear();
    state.currentPatientId = null;
    showScreen('screen-login');
  });

  // Census search
  let searchDebounce;
  qs('#census-search').addEventListener('input', e => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      state.searchQuery = e.target.value;
      renderCensus();
    }, 200);
  });

  // Sort chips
  qs('.sort-group').addEventListener('click', e => {
    const chip = e.target.closest('.sort-chip');
    if (!chip) return;
    qsa('.sort-chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    state.sortMode = chip.dataset.sort;
    renderCensus();
  });

  // Patient card click
  qs('#census-grid').addEventListener('click', e => {
    const card = e.target.closest('.pt-card');
    if (card) openEmar(card.dataset.ptId);
  });

  // Back button
  qs('#btn-back').addEventListener('click', () => {
    showScreen('screen-census');
    renderCensus();
  });

  // Prev/Next patient
  qs('#btn-prev-pt').addEventListener('click', () => {
    const all = getAllPatients();
    const idx = all.findIndex(p=>p.id===state.currentPatientId);
    if (idx > 0) openEmar(all[idx-1].id);
  });
  qs('#btn-next-pt').addEventListener('click', () => {
    const all = getAllPatients();
    const idx = all.findIndex(p=>p.id===state.currentPatientId);
    if (idx < all.length-1) openEmar(all[idx+1].id);
  });

  // MAR / TAR / WAR tabs
  qs('.main-tab-group').addEventListener('click', e => {
    const tab = e.target.closest('.main-tab');
    if (!tab) return;
    state.currentMainTab = tab.dataset.main;
    state.currentFilter  = 'all';
    state.marPage = 0;
    updateMainTabUI();
    refreshEmarView();
  });

  // Filter bar
  qs('#filter-bar').addEventListener('click', e => {
    const chip = e.target.closest('.filter-chip');
    if (!chip) return;
    state.currentFilter = chip.dataset.filter;
    state.marPage = 0;
    qsa('.filter-chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    refreshEmarView();
  });

  // Display count
  qs('.display-count-group').addEventListener('click', e => {
    const btn = e.target.closest('.dc-btn');
    if (!btn) return;
    state.displayCount = +btn.dataset.count;
    state.marPage = 0;
    qsa('.dc-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    refreshEmarView();
  });

  // EMAR content delegation (Y/N, med rows, PRN, TAR, WAR)
  qs('#emar-content').addEventListener('click', e => {
    // Y button
    const yBtn = e.target.closest('[data-yn="y"]');
    if (yBtn) {
      e.stopPropagation();
      handleYButton(yBtn.dataset.pt, +yBtn.dataset.medIdx, yBtn.dataset.slot);
      return;
    }
    // N button
    const nBtn = e.target.closest('[data-yn="n"]');
    if (nBtn) {
      e.stopPropagation();
      handleNButton(nBtn.dataset.pt, +nBtn.dataset.medIdx, nBtn.dataset.slot);
      return;
    }
    // Med row tap (open full doc modal)
    const medRow = e.target.closest('[data-med-row]');
    if (medRow) {
      openMedDocModal(medRow.dataset.pt, +medRow.dataset.medIdx, medRow.dataset.slot);
      return;
    }
    // PRN give
    const prnGive = e.target.closest('[data-prn-give]');
    if (prnGive) {
      openPRNGiveModal(prnGive.dataset.pt, +prnGive.dataset.prnIdx);
      return;
    }
    // PRN follow-up
    const prnFu = e.target.closest('[data-prn-followup]');
    if (prnFu) {
      openPRNFollowupModal(prnFu.dataset.pt, +prnFu.dataset.prnIdx);
      return;
    }
    // TAR row
    const tarRow = e.target.closest('[data-tar-row]');
    if (tarRow) {
      openTARDocModal(tarRow.dataset.pt, tarRow.dataset.txId);
      return;
    }
    // Wound doc
    const woundDoc = e.target.closest('[data-wound-doc]');
    if (woundDoc) {
      openWoundDocModal(woundDoc.dataset.pt, woundDoc.dataset.woundId, woundDoc.dataset.txId);
      return;
    }
    // Lab card
    const labCard = e.target.closest('[data-lab-card]');
    if (labCard) {
      openLabModal(labCard.dataset.pt, labCard.dataset.labId);
      return;
    }
    // Imaging card
    const imgCard = e.target.closest('[data-img-card]');
    if (imgCard) {
      openImagingModal(imgCard.dataset.pt, imgCard.dataset.imgId);
      return;
    }
    // Note card
    const noteCard = e.target.closest('[data-note-card]');
    if (noteCard) {
      openNoteModal(noteCard.dataset.pt, noteCard.dataset.noteId);
      return;
    }
  });

  // BCMA button
  qs('#btn-bcma').addEventListener('click', openBCMAModal);

  // ── MODAL CLOSE BUTTONS ──
  qs('#modal-vitals').addEventListener('click', e => { if (e.target === qs('#modal-vitals')) closeModal('modal-vitals'); });
  qs('#vitals-modal-close').addEventListener('click', () => closeModal('modal-vitals'));
  qs('#vitals-cancel').addEventListener('click',  () => closeModal('modal-vitals'));
  qs('#vitals-proceed').addEventListener('click', proceedFromVitals);
  const _vHold = qs('#vitals-hold-param');
  if (_vHold) _vHold.addEventListener('click', holdPerParameter);

  // Lab / Imaging / Note viewer modals
  ['lab','imaging','note'].forEach(kind => {
    const id = `modal-${kind}`;
    const ov = qs('#'+id);
    if (!ov) return;
    ov.addEventListener('click', e => { if (e.target === ov) closeModal(id); });
    const x = qs(`#${kind}-modal-close`);
    if (x) x.addEventListener('click', () => closeModal(id));
    const d = qs(`#${kind}-modal-done`);
    if (d) d.addEventListener('click', () => closeModal(id));
  });

  qs('#modal-n-reason').addEventListener('click', e => { if (e.target === qs('#modal-n-reason')) closeModal('modal-n-reason'); });
  qs('#n-reason-close').addEventListener('click',  () => closeModal('modal-n-reason'));
  qs('#n-reason-cancel').addEventListener('click', () => closeModal('modal-n-reason'));
  qs('#n-reason-save').addEventListener('click',   saveNReason);
  qs('#n-reason-grid').addEventListener('click', e => {
    const chip = e.target.closest('.reason-chip');
    if (!chip) return;
    qsa('.reason-chip').forEach(c => c.classList.remove('selected'));
    chip.classList.add('selected');
    state.selectedNReason = chip.dataset.reason;
  });

  qs('#modal-cs-witness').addEventListener('click', e => { if (e.target === qs('#modal-cs-witness')) closeModal('modal-cs-witness'); });
  qs('#cs-witness-close').addEventListener('click',  () => closeModal('modal-cs-witness'));
  qs('#cs-witness-cancel').addEventListener('click', () => closeModal('modal-cs-witness'));
  qs('#cs-witness-save').addEventListener('click',   saveCSWitness);

  qs('#modal-behavioral').addEventListener('click', e => { if (e.target === qs('#modal-behavioral')) closeModal('modal-behavioral'); });
  qs('#behavioral-close').addEventListener('click',  () => closeModal('modal-behavioral'));
  qs('#behavioral-cancel').addEventListener('click', () => closeModal('modal-behavioral'));
  qs('#behavioral-proceed').addEventListener('click', proceedFromBehavioral);

  qs('#modal-high-alert').addEventListener('click', e => { if (e.target === qs('#modal-high-alert')) closeModal('modal-high-alert'); });
  qs('#high-alert-close').addEventListener('click',  () => closeModal('modal-high-alert'));
  qs('#high-alert-cancel').addEventListener('click', () => closeModal('modal-high-alert'));
  qs('#high-alert-proceed').addEventListener('click', proceedFromHighAlert);

  qs('#modal-med-doc').addEventListener('click', e => { if (e.target === qs('#modal-med-doc')) closeModal('modal-med-doc'); });
  qs('#med-doc-close').addEventListener('click',  () => closeModal('modal-med-doc'));
  qs('#med-doc-cancel').addEventListener('click', () => closeModal('modal-med-doc'));
  qs('#med-doc-save').addEventListener('click',   saveMedDoc);
  qs('#doc-result').addEventListener('change', function() {
    const show = this.value === 'Held' || this.value === 'Refused';
    qs('#field-hold-reason').hidden = !show;
  });

  qs('#modal-prn-give').addEventListener('click', e => { if (e.target === qs('#modal-prn-give')) closeModal('modal-prn-give'); });
  qs('#prn-give-close').addEventListener('click',  () => closeModal('modal-prn-give'));
  qs('#prn-give-cancel').addEventListener('click', () => closeModal('modal-prn-give'));
  qs('#prn-give-save').addEventListener('click',   savePRNGive);
  qs('#prn-reason-select').addEventListener('change', function() {
    qs('#prn-pain-section').hidden = this.value !== 'Pain';
  });
  qs('#prn-pain-score').addEventListener('input', function() {
    qs('#prn-pain-val').textContent = this.value;
  });
  qs('#btn-calc-dose').addEventListener('click', () => {
    const bg  = +qs('#scale-glucose-input').value;
    const box = qs('#scale-result-box');
    if (!bg) { toast('Enter a blood glucose value', 'error'); return; }
    const row = SLIDING_SCALE_STANDARD.find(r => bg >= r.min && bg <= r.max);
    if (row) {
      box.className = 'scale-result-box' + (row.dose===null?' scale-emergency':'');
      box.textContent = `BG ${bg} mg/dL → ${row.action}`;
      box.hidden = false;
    }
  });

  qs('#modal-prn-followup').addEventListener('click', e => { if (e.target === qs('#modal-prn-followup')) closeModal('modal-prn-followup'); });
  qs('#followup-close').addEventListener('click',  () => closeModal('modal-prn-followup'));
  qs('#followup-cancel').addEventListener('click', () => closeModal('modal-prn-followup'));
  qs('#followup-save').addEventListener('click',   saveFollowup);
  qs('#followup-pain-score').addEventListener('input', function() {
    qs('#followup-pain-val').textContent = this.value;
  });

  qs('#modal-tar-doc').addEventListener('click', e => { if (e.target === qs('#modal-tar-doc')) closeModal('modal-tar-doc'); });
  qs('#tar-doc-close').addEventListener('click',  () => closeModal('modal-tar-doc'));
  qs('#tar-doc-cancel').addEventListener('click', () => closeModal('modal-tar-doc'));
  qs('#tar-doc-save').addEventListener('click',   saveWoundOrTARDoc);

  qs('#modal-bcma').addEventListener('click', e => { if (e.target === qs('#modal-bcma')) closeModal('modal-bcma'); });
  qs('#bcma-close').addEventListener('click',  () => closeModal('modal-bcma'));
  qs('#bcma-cancel').addEventListener('click', () => closeModal('modal-bcma'));
  qs('#bcma-verify').addEventListener('click', verifyBCMA);
  qs('#bcma-barcode-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') verifyBCMA();
  });

  qs('#modal-allergy-alert').addEventListener('click', e => { if (e.target === qs('#modal-allergy-alert')) closeModal('modal-allergy-alert'); });
  qs('#allergy-stop').addEventListener('click', () => closeModal('modal-allergy-alert'));
  qs('#allergy-override').addEventListener('click', () => {
    const reason   = qs('#allergy-override-reason').value.trim();
    const initials = qs('#allergy-override-initials').value.trim().toUpperCase();
    if (!reason || !initials) { toast('Override reason and initials required', 'error'); return; }
    closeModal('modal-allergy-alert');
    const { ptId, medIdx, slot } = state.pendingDocTarget;
    continueYAfterAllergy(ptId, medIdx, slot);
  });

  qs('#btn-lock').addEventListener('click', () => {
    toast('Screen locked — tap to unlock', '');
  });

  // Escape key closes modals
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeAllModals();
  });
}

// getPatientWounds is defined in database.js — takes patient object

// ─── START ────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);

})();
