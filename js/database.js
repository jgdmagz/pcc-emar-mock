'use strict';

// ─── TIME SLOT CONSTANTS ──────────────────────────────────────────────────────
const TIME_SLOTS = ['0600','0700','0800','0900','1000','1100','1200','1400','1600','1700','1800','2000','2200'];

const SHIFTS = {
  day:     { label: 'Day',     code: 'day',     hours: [7,8,9,10,11,12,13,14],   slots: ['0700','0800','0900','1000','1100','1200','1400'] },
  evening: { label: 'Evening', code: 'evening', hours: [15,16,17,18,19,20,21,22],slots: ['1600','1700','1800','2000'] },
  night:   { label: 'Night',   code: 'night',   hours: [23,0,1,2,3,4,5,6],       slots: ['2200','0600'] },
};

// ─── MED METADATA LOOKUP ──────────────────────────────────────────────────────
// cs=controlled substance, vital=parameter required before giving, alert=high alert,
// behavioral=psych med, params=hold-parameter defaults applied automatically.
//
// Hold-parameter schema (all keys optional; null means "no rule"):
//   sbpMin / sbpMax       — systolic BP (mmHg)
//   dbpMin / dbpMax       — diastolic BP (mmHg)
//   mapMin                — mean arterial pressure (mmHg)
//   hrMin  / hrMax        — heart rate (bpm)
//   apicalMin / apicalMax — apical pulse (bpm) — requires 1-min auscultation
//   respMin / respMax     — respiratory rate (/min)
//   spo2Min               — pulse oximetry (%)
//   tempMin / tempMax     — temperature (°F)
//   glucoseMin / glucoseMax — capillary blood glucose (mg/dL)
//   inrMin / inrMax       — international normalised ratio
//   kMin   / kMax         — serum potassium (mEq/L) — manual lab entry
//   weightGainMax         — daily weight gain (lb) — heart-failure trigger
//   sedationMax           — Pasero sedation scale (1–4)
//   painMin               — minimum NRS to administer (PRN)
//   custom                — array of free-text rules that cannot be auto-checked
const MED_METADATA = {
  // ── Opioids (respiratory depression) ─────────────────────────────────────
  'Morphine SR':              { cs:true,  vital:'resp',    alert:true,  behavioral:false, cytotoxic:false, params:{ respMin:10, sedationMax:3, sbpMin:90 } },
  'Morphine Concentrate':     { cs:true,  vital:'resp',    alert:true,  behavioral:false, cytotoxic:false, params:{ respMin:10, sedationMax:3, sbpMin:90 } },
  'Morphine IR':              { cs:true,  vital:'resp',    alert:true,  behavioral:false, cytotoxic:false, params:{ respMin:10, sedationMax:3, sbpMin:90 } },
  'Oxycodone IR':             { cs:true,  vital:'resp',    alert:true,  behavioral:false, cytotoxic:false, params:{ respMin:10, sedationMax:3, sbpMin:90 } },
  'Oxycodone CR':             { cs:true,  vital:'resp',    alert:true,  behavioral:false, cytotoxic:false, params:{ respMin:10, sedationMax:3, sbpMin:90 } },
  'Hydromorphone':            { cs:true,  vital:'resp',    alert:true,  behavioral:false, cytotoxic:false, params:{ respMin:10, sedationMax:3, sbpMin:90 } },
  'Fentanyl':                 { cs:true,  vital:'resp',    alert:true,  behavioral:false, cytotoxic:false, params:{ respMin:10, sedationMax:3, sbpMin:90 } },
  'Tramadol':                 { cs:true,  vital:'resp',    alert:false, behavioral:false, cytotoxic:false, params:{ respMin:12, sedationMax:3 } },
  // ── Adjuvant analgesics ──────────────────────────────────────────────────
  'Pregabalin':               { cs:true,  vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ sedationMax:3 } },
  'Gabapentin':               { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ sedationMax:3 } },
  // ── Benzodiazepines (respiratory + sedation) ─────────────────────────────
  'Lorazepam':                { cs:true,  vital:'resp',    alert:false, behavioral:true,  cytotoxic:false, params:{ respMin:12, sedationMax:3 } },
  'Clonazepam':               { cs:true,  vital:'resp',    alert:false, behavioral:true,  cytotoxic:false, params:{ respMin:12, sedationMax:3 } },
  'Diazepam':                 { cs:true,  vital:'resp',    alert:false, behavioral:true,  cytotoxic:false, params:{ respMin:12, sedationMax:3 } },
  'Midazolam':                { cs:true,  vital:'resp',    alert:true,  behavioral:false, cytotoxic:false, params:{ respMin:12, sedationMax:3, spo2Min:92 } },
  // ── Antipsychotics / behavioural ─────────────────────────────────────────
  'Glycopyrrolate':           { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ hrMax:120 } },
  'Haloperidol':              { cs:false, vital:'bp',      alert:false, behavioral:true,  cytotoxic:false, params:{ sbpMin:90, custom:['Assess QTc if available – hold if QTc > 500 ms'] } },
  'Quetiapine':               { cs:false, vital:'bp',      alert:false, behavioral:true,  cytotoxic:false, params:{ sbpMin:90, hrMax:120 } },
  'Risperidone':              { cs:false, vital:'bp',      alert:false, behavioral:true,  cytotoxic:false, params:{ sbpMin:90 } },
  'Olanzapine':               { cs:false, vital:'bp',      alert:false, behavioral:true,  cytotoxic:false, params:{ sbpMin:90 } },
  'Mirtazapine':              { cs:false, vital:null,      alert:false, behavioral:true,  cytotoxic:false, params:{ sedationMax:3 } },
  'Sertraline':               { cs:false, vital:null,      alert:false, behavioral:true,  cytotoxic:false },
  'Benztropine':              { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ hrMax:120 } },
  // ── Spasmolytics / muscle relaxants ──────────────────────────────────────
  'Baclofen':                 { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ sedationMax:3, custom:['Do NOT discontinue abruptly – withdrawal seizure risk'] } },
  'Tizanidine':               { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, hrMin:50 } },
  // ── Cardiac glycosides / antiarrhythmics ─────────────────────────────────
  'Digoxin':                  { cs:false, vital:'apical',  alert:true,  behavioral:false, cytotoxic:false, params:{ apicalMin:60, apicalMax:100, kMin:3.5, custom:['Auscultate apical pulse × 1 full minute','Verify most recent serum K⁺ ≥ 3.5 mEq/L'] } },
  'Amiodarone':               { cs:false, vital:'bp_hr',   alert:true,  behavioral:false, cytotoxic:false, params:{ hrMin:55, sbpMin:90 } },
  // ── Anticoagulants ───────────────────────────────────────────────────────
  'Warfarin':                 { cs:false, vital:'inr',     alert:true,  behavioral:false, cytotoxic:false, params:{ inrMax:3.5, custom:['Verify INR drawn within last 7 days','Assess for active bleeding'] } },
  'Enoxaparin':               { cs:false, vital:null,      alert:true,  behavioral:false, cytotoxic:false, params:{ custom:['Assess for active bleeding / black stool','Verify platelets ≥ 100 K/µL'] } },
  'Heparin':                  { cs:false, vital:null,      alert:true,  behavioral:false, cytotoxic:false, params:{ custom:['Verify aPTT/anti-Xa within order range','Assess for bleeding'] } },
  // ── Insulin / glucose ────────────────────────────────────────────────────
  'Insulin Glargine':         { cs:false, vital:'glucose', alert:true,  behavioral:false, cytotoxic:false, params:{ glucoseMin:70 } },
  'Insulin Lispro':           { cs:false, vital:'glucose', alert:true,  behavioral:false, cytotoxic:false, params:{ glucoseMin:70 } },
  'Insulin Lispro (SS)':      { cs:false, vital:'glucose', alert:true,  behavioral:false, cytotoxic:false, params:{ glucoseMin:70 } },
  'Insulin Regular SS':       { cs:false, vital:'glucose', alert:true,  behavioral:false, cytotoxic:false, params:{ glucoseMin:70 } },
  'Insulin Aspart':           { cs:false, vital:'glucose', alert:true,  behavioral:false, cytotoxic:false, params:{ glucoseMin:70 } },
  'Glipizide':                { cs:false, vital:'glucose', alert:false, behavioral:false, cytotoxic:false, params:{ glucoseMin:80 } },
  'Metformin':                { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ custom:['Hold 48 h before IV contrast','Hold if eGFR < 30 mL/min/1.73 m²'] } },
  // ── Beta-blockers (HR + BP) ──────────────────────────────────────────────
  'Carvedilol':               { cs:false, vital:'bp_hr',   alert:false, behavioral:false, cytotoxic:false, params:{ hrMin:55, sbpMin:90 } },
  'Metoprolol Tartrate':      { cs:false, vital:'bp_hr',   alert:false, behavioral:false, cytotoxic:false, params:{ hrMin:55, sbpMin:90 } },
  'Metoprolol Succinate':     { cs:false, vital:'bp_hr',   alert:false, behavioral:false, cytotoxic:false, params:{ hrMin:55, sbpMin:90 } },
  'Atenolol':                 { cs:false, vital:'bp_hr',   alert:false, behavioral:false, cytotoxic:false, params:{ hrMin:55, sbpMin:90 } },
  'Bisoprolol':               { cs:false, vital:'bp_hr',   alert:false, behavioral:false, cytotoxic:false, params:{ hrMin:55, sbpMin:90 } },
  'Propranolol':              { cs:false, vital:'bp_hr',   alert:false, behavioral:false, cytotoxic:false, params:{ hrMin:55, sbpMin:90 } },
  // ── ACEi / ARB (renin-angiotensin) ───────────────────────────────────────
  'Lisinopril':               { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, kMax:5.5 } },
  'Enalapril':                { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, kMax:5.5 } },
  'Captopril':                { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, kMax:5.5 } },
  'Ramipril':                 { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, kMax:5.5 } },
  'Losartan':                 { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, kMax:5.5 } },
  'Valsartan':                { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, kMax:5.5 } },
  // ── Calcium-channel blockers ─────────────────────────────────────────────
  'Amlodipine':               { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90 } },
  'Diltiazem':                { cs:false, vital:'bp_hr',   alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, hrMin:55 } },
  'Verapamil':                { cs:false, vital:'bp_hr',   alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, hrMin:55 } },
  // ── Diuretics ────────────────────────────────────────────────────────────
  'Furosemide':               { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, kMin:3.0, custom:['Document daily weight','Strict I&O'] } },
  'Bumetanide':               { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, kMin:3.0 } },
  'Hydrochlorothiazide':      { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90, kMin:3.0 } },
  'Spironolactone':           { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ kMax:5.5 } },
  // ── Potassium replacement ────────────────────────────────────────────────
  'Potassium Chloride':       { cs:false, vital:null,      alert:true,  behavioral:false, cytotoxic:false, params:{ kMax:5.0, custom:['Verify K⁺ < 5.0 mEq/L before administration','Verify adequate urine output'] } },
  // ── Cytotoxic / hematology ───────────────────────────────────────────────
  'Hydroxyurea':              { cs:false, vital:null,      alert:true,  behavioral:false, cytotoxic:true,  params:{ custom:['Verify ANC ≥ 2000 / platelets ≥ 80 K','Wear chemo gloves; double-bag waste'] } },
  'Epoetin Alfa':             { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMax:180, custom:['Hold if Hgb > 11 g/dL','Verify BP controlled'] } },
  'Ferrous Sulfate':          { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false },
  // ── Nitrates / antianginals ──────────────────────────────────────────────
  'Nitroglycerin SL':         { cs:false, vital:'bp',      alert:true,  behavioral:false, cytotoxic:false, params:{ sbpMin:90, hrMin:50, custom:['Verify no PDE-5 inhibitor (sildenafil) within 24 h'] } },
  'Isosorbide Mononitrate':   { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90 } },
  'Isosorbide Dinitrate':     { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90 } },
  // ── Respiratory ──────────────────────────────────────────────────────────
  'Albuterol Inhaler':        { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ hrMax:130 } },
  'Albuterol Nebulizer':      { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ hrMax:130 } },
  // ── Anti-Parkinson (timing not vitals-based) ─────────────────────────────
  'Carbidopa-Levodopa':       { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ custom:['Give 30 min BEFORE meals','Avoid high-protein foods/dairy within 2 h'] } },
  // ── Other commonly-held meds ─────────────────────────────────────────────
  'Tamsulosin':               { cs:false, vital:'bp',      alert:false, behavioral:false, cytotoxic:false, params:{ sbpMin:90 } },
  'Oxybutynin':               { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ hrMax:120 } },
  'Levothyroxine':            { cs:false, vital:'hr',      alert:false, behavioral:false, cytotoxic:false, params:{ hrMax:120 } },
  'Donepezil':                { cs:false, vital:'hr',      alert:false, behavioral:false, cytotoxic:false, params:{ hrMin:55 } },
  'Memantine':                { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false },
  'Sevelamer Carbonate':      { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ custom:['Give WITH meals','Do not crush'] } },
  'Calcitriol':               { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ custom:['Verify serum Ca within target before dosing'] } },
  'Allopurinol':              { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false },
  'Colchicine':               { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ custom:['Renal-adjust per eGFR','Hold for diarrhoea / GI symptoms'] } },
  'Alendronate':              { cs:false, vital:null,      alert:false, behavioral:false, cytotoxic:false, params:{ custom:['Empty stomach','Remain UPRIGHT ≥ 30 min after dose'] } },
};

function getMedMeta(name) {
  return MED_METADATA[name] || { cs:false, vital:null, alert:false, behavioral:false, cytotoxic:false, params:null };
}

// ─── HOLD-PARAMETER UTILITIES ─────────────────────────────────────────────────
// Authoritative key order – used for stable chip rendering & summary formatting.
const HOLD_PARAM_KEYS = [
  'sbpMin','sbpMax','dbpMin','dbpMax','mapMin',
  'hrMin','hrMax','apicalMin','apicalMax',
  'respMin','respMax','spo2Min',
  'tempMin','tempMax',
  'glucoseMin','glucoseMax',
  'inrMin','inrMax',
  'kMin','kMax',
  'weightGainMax','sedationMax','painMin',
];

// Friendly chip text per key. The "Hold " prefix is added by the renderer.
function formatHoldChip(key, val) {
  switch (key) {
    case 'sbpMin':       return `SBP < ${val}`;
    case 'sbpMax':       return `SBP > ${val}`;
    case 'dbpMin':       return `DBP < ${val}`;
    case 'dbpMax':       return `DBP > ${val}`;
    case 'mapMin':       return `MAP < ${val}`;
    case 'hrMin':        return `HR < ${val}`;
    case 'hrMax':        return `HR > ${val}`;
    case 'apicalMin':    return `Apical < ${val}`;
    case 'apicalMax':    return `Apical > ${val}`;
    case 'respMin':      return `RR < ${val}`;
    case 'respMax':      return `RR > ${val}`;
    case 'spo2Min':      return `SpO₂ < ${val}%`;
    case 'tempMin':      return `Temp < ${val}°F`;
    case 'tempMax':      return `Temp > ${val}°F`;
    case 'glucoseMin':   return `BG < ${val}`;
    case 'glucoseMax':   return `BG > ${val}`;
    case 'inrMin':       return `INR < ${val}`;
    case 'inrMax':       return `INR > ${val}`;
    case 'kMin':         return `K⁺ < ${val}`;
    case 'kMax':         return `K⁺ > ${val}`;
    case 'weightGainMax':return `Wt gain > ${val} lb`;
    case 'sedationMax':  return `Sedation > ${val}`;
    case 'painMin':      return `Pain < ${val}`;
    default:             return `${key}=${val}`;
  }
}

// Returns an array of { key, value, chipText } in canonical order.
function listHoldParams(params) {
  if (!params) return [];
  return HOLD_PARAM_KEYS
    .filter(k => params[k] != null)
    .map(k => ({ key:k, value:params[k], chipText:formatHoldChip(k, params[k]) }));
}

// Parse the patient.vitals object into numeric fields used for breach checks.
function parsePatientVitals(v) {
  if (!v) return {};
  const out = {};
  if (v.bp) {
    const m = String(v.bp).match(/(\d+)\s*\/\s*(\d+)/);
    if (m) { out.sbp = +m[1]; out.dbp = +m[2]; out.map = Math.round((+m[1] + 2*+m[2]) / 3); }
  }
  if (v.hr)   { const n = parseInt(v.hr, 10);   if (!isNaN(n)) { out.hr = n; out.apical = n; } }
  if (v.resp) { const n = parseInt(v.resp, 10); if (!isNaN(n)) out.resp = n; }
  if (v.spo2) { const m = String(v.spo2).match(/\d+/); if (m) out.spo2 = +m[0]; }
  if (v.temp) { const m = String(v.temp).match(/[\d.]+/); if (m) out.temp = parseFloat(m[0]); }
  if (v.bs && v.bs !== '—') { const n = parseInt(v.bs, 10); if (!isNaN(n)) out.glucose = n; }
  if (v.inr)  { const n = parseFloat(v.inr); if (!isNaN(n)) out.inr = n; }
  if (v.k)    { const n = parseFloat(v.k);   if (!isNaN(n)) out.k = n; }
  if (v.weightGain != null) { const n = parseFloat(v.weightGain); if (!isNaN(n)) out.weightGain = n; }
  if (v.sedation != null)   { const n = parseFloat(v.sedation);   if (!isNaN(n)) out.sedation = n; }
  return out;
}

// Compare a parameter against a parsed-vitals reading. Returns a breach descriptor
// when the rule is violated, otherwise null. "Missing" readings are not breaches
// (the nurse will be prompted to obtain the value via the interlock modal).
function checkHoldParam(key, threshold, parsed) {
  const get = (field) => (parsed && parsed[field] != null ? parsed[field] : null);
  let current, op, field, label;
  switch (key) {
    case 'sbpMin':     field='sbp';     label='SBP';     op='<'; break;
    case 'sbpMax':     field='sbp';     label='SBP';     op='>'; break;
    case 'dbpMin':     field='dbp';     label='DBP';     op='<'; break;
    case 'dbpMax':     field='dbp';     label='DBP';     op='>'; break;
    case 'mapMin':     field='map';     label='MAP';     op='<'; break;
    case 'hrMin':      field='hr';      label='HR';      op='<'; break;
    case 'hrMax':      field='hr';      label='HR';      op='>'; break;
    case 'apicalMin':  field='apical';  label='Apical';  op='<'; break;
    case 'apicalMax':  field='apical';  label='Apical';  op='>'; break;
    case 'respMin':    field='resp';    label='RR';      op='<'; break;
    case 'respMax':    field='resp';    label='RR';      op='>'; break;
    case 'spo2Min':    field='spo2';    label='SpO₂';    op='<'; break;
    case 'tempMin':    field='temp';    label='Temp';    op='<'; break;
    case 'tempMax':    field='temp';    label='Temp';    op='>'; break;
    case 'glucoseMin': field='glucose'; label='BG';      op='<'; break;
    case 'glucoseMax': field='glucose'; label='BG';      op='>'; break;
    case 'inrMin':     field='inr';     label='INR';     op='<'; break;
    case 'inrMax':     field='inr';     label='INR';     op='>'; break;
    case 'kMin':       field='k';       label='K⁺';      op='<'; break;
    case 'kMax':       field='k';       label='K⁺';      op='>'; break;
    case 'sedationMax':field='sedation';label='Sedation';op='>'; break;
    default: return null;
  }
  current = get(field);
  if (current == null) return null;
  const breached = op === '<' ? current < threshold : current > threshold;
  if (!breached) return null;
  return { key, label, current, threshold, op, rule:`${label} ${op} ${threshold}`,
           reading:`${label} ${current} ${op} ${threshold}` };
}

// Evaluate all parameters on a med against parsed vitals. Returns breaches & missing.
function evaluateHoldParameters(med, parsedVitals) {
  const params = med.holdParameters || {};
  const breaches = [];
  const missing  = [];
  HOLD_PARAM_KEYS.forEach(k => {
    if (params[k] == null) return;
    const breach = checkHoldParam(k, params[k], parsedVitals);
    if (breach) { breaches.push(breach); return; }
    // Track which thresholds couldn't be evaluated because vitals are missing.
    const fieldMap = { sbpMin:'sbp', sbpMax:'sbp', dbpMin:'dbp', dbpMax:'dbp',
      mapMin:'map', hrMin:'hr', hrMax:'hr', apicalMin:'apical', apicalMax:'apical',
      respMin:'resp', respMax:'resp', spo2Min:'spo2', tempMin:'temp', tempMax:'temp',
      glucoseMin:'glucose', glucoseMax:'glucose', inrMin:'inr', inrMax:'inr',
      kMin:'k', kMax:'k', sedationMax:'sedation' };
    const f = fieldMap[k];
    if (f && (!parsedVitals || parsedVitals[f] == null)) missing.push({ key:k, label:formatHoldChip(k, params[k]) });
  });
  return { shouldHold: breaches.length > 0, breaches, missing };
}

function makeDispensedSupply(name, dose, route) {
  if (route === 'SQ' || route === 'IV') return `${name} ${dose} Injectable Solution`;
  if (route === 'Inhaled') return `${name} ${dose} Inhalation Solution`;
  if (route === 'SL' || route === 'PO/SL') return `${name} ${dose} Sublingual Tablet`;
  if (route === 'PR') return `${name} ${dose} Rectal Suppository`;
  if (/crushed/i.test(route)) return `${name} ${dose} Tablet (crush & mix)`;
  return `${name} ${dose} Tablet`;
}

// Enrich a medication object with metadata
function enrichMed(med) {
  const meta = getMedMeta(med.name);
  // Merge class-default parameters with any per-prescription override.
  // Per-med values win; setting a field to null in `med.holdParameters` removes it.
  const defaults = meta.params || {};
  const override = med.holdParameters || {};
  const merged = { ...defaults };
  Object.keys(override).forEach(k => {
    if (override[k] === null) delete merged[k];
    else merged[k] = override[k];
  });
  // Merge custom-rule arrays.
  const customSet = [];
  if (Array.isArray(defaults.custom)) defaults.custom.forEach(s => customSet.push(s));
  if (Array.isArray(override.custom)) override.custom.forEach(s => customSet.push(s));
  if (customSet.length) merged.custom = Array.from(new Set(customSet));
  return {
    ...med,
    dispensedSupply: med.dispensedSupply || makeDispensedSupply(med.name, med.dose, med.route),
    controlledSubstance: meta.cs,
    vitalRequired: med.vitalRequired !== undefined ? med.vitalRequired : meta.vital,
    highAlert: meta.alert,
    behavioral: meta.behavioral,
    cytotoxic: meta.cytotoxic,
    holdParameters: Object.keys(merged).length ? merged : null,
  };
}

// ─── SLIDING SCALE INSULIN ────────────────────────────────────────────────────
const SLIDING_SCALE_STANDARD = [
  { min: 0,    max: 69,   dose: null, action: 'CALL MD IMMEDIATELY – Hypoglycemia protocol' },
  { min: 70,   max: 150,  dose: 0,    action: 'No insulin required' },
  { min: 151,  max: 200,  dose: 2,    action: '2 units Insulin Lispro SQ' },
  { min: 201,  max: 250,  dose: 4,    action: '4 units Insulin Lispro SQ' },
  { min: 251,  max: 300,  dose: 6,    action: '6 units Insulin Lispro SQ' },
  { min: 301,  max: 350,  dose: 8,    action: '8 units Insulin Lispro SQ + CALL MD' },
  { min: 351,  max: 9999, dose: 10,   action: '10 units Insulin Lispro SQ + CALL MD' },
];

// ─── TREATMENTS LIBRARY ───────────────────────────────────────────────────────
const TREATMENTS_LIBRARY = {
  tx01: { id:'tx01', name:'Wound Care – Right Heel',            instructions:'Clean with NS, apply Mepilex border. Change every 3 days or PRN soiled. Document wound dimensions and appearance.', frequency:'Every 3 days', category:'Wound Care', shiftRequired:'day' },
  tx02: { id:'tx02', name:'Foley Catheter Care',               instructions:'Peri care BID. Keep bag below bladder. Secure tubing. Document urine color, clarity, odor, and volume.', frequency:'BID', category:'Catheter Care', shiftRequired:'any' },
  tx03: { id:'tx03', name:'SCDs – DVT Prevention',             instructions:'Apply bilateral SCDs. Remove q8h for 30-min skin check. Document application time and skin assessment.', frequency:'Continuous', category:'DVT Prophylaxis', shiftRequired:'any' },
  tx04: { id:'tx04', name:'Full Skin Assessment',              instructions:'Complete head-to-toe skin assessment. Document Braden Scale score. Note any new breakdown, redness, or changes.', frequency:'Daily', category:'Skin Integrity', shiftRequired:'day' },
  tx05: { id:'tx05', name:'Blood Glucose Monitoring',          instructions:'Fingerstick BG AC and HS. Document result. Notify MD if BG < 70 or > 300 mg/dL. Follow insulin sliding scale as ordered.', frequency:'AC & HS', category:'Glucose Monitoring', shiftRequired:'any' },
  tx06: { id:'tx06', name:'Range of Motion Exercises',         instructions:'Passive ROM all extremities x 15 min. Progress to active-assisted as tolerated. Document participation level and ROM achieved.', frequency:'BID', category:'Rehab / PT', shiftRequired:'any' },
  tx07: { id:'tx07', name:'Repositioning q2h',                 instructions:'Reposition patient every 2 hours. Document position and skin assessment of bony prominences. Use pressure-relieving cushions.', frequency:'q2h', category:'Pressure Prevention', shiftRequired:'any' },
  tx08: { id:'tx08', name:'O2 Therapy – 2L NC',               instructions:'O2 via nasal cannula 2 L/min. Titrate to maintain SpO2 ≥ 92%. Document SpO2 q4h with O2 in use.', frequency:'Continuous PRN', category:'Respiratory', shiftRequired:'any' },
  tx09: { id:'tx09', name:'O2 Therapy – 3L NC (Continuous)',  instructions:'O2 via nasal cannula 3 L/min continuous. Monitor SpO2 q4h. Notify MD if SpO2 < 88% on O2.', frequency:'Continuous', category:'Respiratory', shiftRequired:'any' },
  tx10: { id:'tx10', name:'Incentive Spirometry',              instructions:'10 deep breaths per hour while awake. Goal volume 1500 mL. Document volume achieved and patient effort each session.', frequency:'q1h awake', category:'Respiratory', shiftRequired:'any' },
  tx11: { id:'tx11', name:'Hemodialysis Transport',            instructions:'NPO 1 hour before transport. Hold morning medications until after HD. Coordinate transport. Assess AV access site pre/post.', frequency:'Mon / Wed / Fri', category:'Renal', shiftRequired:'day' },
  tx12: { id:'tx12', name:'AV Fistula Assessment',             instructions:'Palpate thrill and auscultate bruit of AV access site. No BP or venipuncture in access arm. Document findings.', frequency:'Daily', category:'Renal', shiftRequired:'day' },
  tx13: { id:'tx13', name:'Compression Stocking Application',  instructions:'Apply thigh-high compression stockings each morning before ambulation. Remove at bedtime. Inspect skin beneath stockings daily.', frequency:'Daily AM', category:'Vascular', shiftRequired:'day' },
  tx14: { id:'tx14', name:'Daily Weight',                      instructions:'Weigh same time daily (pre-breakfast, post-void). Use same scale. Document. Report gain > 2 lbs from previous day.', frequency:'Daily', category:'Monitoring', shiftRequired:'day' },
  tx15: { id:'tx15', name:'Strict I&O – q8h',                 instructions:'Strict intake and output every 8 hours. Include all fluid sources (IV, PO, tube feeds). Report UO < 30 mL/hr.', frequency:'q8h', category:'Monitoring', shiftRequired:'any' },
  tx16: { id:'tx16', name:'Mouth Care q2h',                   instructions:'Oral hygiene with moistened sponge swab. Apply mouth moisturizer. Assess mucosa. Document condition and patient comfort.', frequency:'q2h', category:'Comfort Care', shiftRequired:'any' },
  tx17: { id:'tx17', name:'Dysphagia Positioning',             instructions:'Upright at 90° for ALL meals and medications. Remain upright 30 min post-meal. Use prescribed diet texture per SLP order.', frequency:'With all meals & meds', category:'Dysphagia', shiftRequired:'any' },
  tx18: { id:'tx18', name:'Fall Prevention – Hourly Rounding', instructions:'Non-slip footwear. Bed alarm active. Call light in reach. Side rails ×2. Hourly rounding during day shift. Document q2h.', frequency:'q1–2h', category:'Fall Prevention', shiftRequired:'any' },
  tx19: { id:'tx19', name:'Wound Care – Surgical Hip Site',    instructions:'Inspect surgical site. Sterile dressing change. Document drainage amount/character. Staples/sutures intact? Notify MD for signs of infection.', frequency:'Daily', category:'Wound Care', shiftRequired:'day' },
  tx20: { id:'tx20', name:'Pain Assessment',                   instructions:'Assess pain q4h using NRS (0–10) or PAINAD for non-verbal. Document location, quality, radiation. Reassess 1h after any intervention.', frequency:'q4h', category:'Pain Management', shiftRequired:'any' },
  tx21: { id:'tx21', name:'Fluid Restriction – 1500 mL/day',  instructions:'Total fluid ≤ 1500 mL per 24h. Distribute: 600 mL day / 600 mL eve / 300 mL night. Post restriction reminder at bedside.', frequency:'Ongoing', category:'Monitoring', shiftRequired:'any' },
  tx22: { id:'tx22', name:'Fluid Restriction – 1000 mL/day',  instructions:'Total fluid ≤ 1000 mL per 24h (dialysis restriction). Coordinate with dietary. Document all fluid sources each shift.', frequency:'Ongoing', category:'Monitoring', shiftRequired:'any' },
  tx23: { id:'tx23', name:'Comfort Positioning',               instructions:'Position for comfort and dignity. Reposition q2h minimum. Adjust HOB per patient preference. Use pillows and wedges for support.', frequency:'q2h', category:'Comfort Care', shiftRequired:'any' },
  tx24: { id:'tx24', name:'Blood Glucose – AC Breakfast',      instructions:'Fingerstick BG before breakfast only. Document result. Follow sliding scale insulin orders if applicable. Notify if BG < 70 or > 300.', frequency:'Daily AC', category:'Glucose Monitoring', shiftRequired:'day' },
  tx25: { id:'tx25', name:'Wound Care – Sacral Pressure Injury',instructions:'Stage II sacral wound. Clean with NS. Apply Mepilex Ag. Reposition off sacrum immediately after care. Measure and photograph weekly.', frequency:'Every 2 days', category:'Wound Care', shiftRequired:'day' },
  tx26: { id:'tx26', name:'Wound Care – Leg Ulcer (Left Shin)',instructions:'Venous/sickle cell ulcer, left shin. Clean with NS. Apply Xeroform gauze then ABD pad. Wrap with Kerlix. Document wound bed color, size, drainage.', frequency:'Daily', category:'Wound Care', shiftRequired:'day' },
};

// ─── WOUND RECORDS ────────────────────────────────────────────────────────────
const WOUND_RECORDS = {
  p114: [
    { id:'w001', location:'Sacrum', type:'Pressure Injury', stage:'Stage II', dimensions:'3.2 × 2.1 cm, depth 0.3 cm', dressing:'Mepilex Ag 10×10 cm', lastChanged:'2026-05-10', changeFreq:'Every 2 days', woundBed:'90% pink granulation, 10% slough', drainage:'Minimal serous', odor:'None', painScore:2, notes:'Improving. Decreased size from 4×3 cm on 5/8. Continue offloading.', treatmentId:'tx25' },
  ],
  p112: [
    { id:'w002', location:'Left Shin', type:'Venous / Sickle Cell Ulcer', stage:'N/A – Chronic Wound', dimensions:'4.0 × 3.5 cm, depth 0.2 cm', dressing:'Xeroform gauze + ABD + Kerlix wrap', lastChanged:'2026-05-11', changeFreq:'Daily', woundBed:'80% granulation, 20% fibrin slough', drainage:'Moderate serosanguineous', odor:'Minimal', painScore:5, notes:'Chronic ulcer related to SCD vasculopathy. Slow improvement. Encourage fluid intake.', treatmentId:'tx26' },
  ],
  p107: [
    { id:'w003', location:'Right Hip – Surgical Site', type:'Surgical Incision', stage:'Healing – Day 5 Post-Op', dimensions:'14 cm linear incision, well-approximated', dressing:'Primapore adhesive dressing', lastChanged:'2026-05-11', changeFreq:'Daily', woundBed:'Approximated, staples ×10 intact', drainage:'Minimal serosanguineous', odor:'None', painScore:4, notes:'No signs of infection. Staple removal scheduled Day 14. Edges well-approximated.', treatmentId:'tx19' },
  ],
};

// ─── PATIENT POOL ─────────────────────────────────────────────────────────────
const PATIENT_POOL = [
  {
    id:'p101', name:'Chen, Margaret', firstName:'Margaret', lastName:'Chen', room:'North 101', dob:'1947-03-14', age:78, gender:'Female', ethnicity:'Chinese-American',
    codeStatus:'DNR/DNI', weight:'58 kg', height:'155 cm', physician:'James Nguyen', attending:'Dr. K. Nguyen MD', diet:'Regular / Thin Liquid',
    primaryDx:'Hypertension, DM Type 2, Osteoporosis',
    diagnoses:['Hypertension (I10)','Diabetes Mellitus Type 2 (E11.9)','Osteoporosis (M81.0)','Hyperlipidemia (E78.5)'],
    specialInstructions:'Resident is a fall risk. Encourage fluid intake. Provide translation assistance (Cantonese-speaking family visits Thursdays).',
    allergies:[{allergen:'Penicillin',reaction:'Rash, Hives',severity:'Moderate'},{allergen:'Sulfa',reaction:'Stevens-Johnson Syndrome',severity:'Severe'}],
    precautions:{swallow:false,fallRisk:false,isolation:null},
    vitals:{bp:'138/82',hr:'72',temp:'98.2°F',resp:'16',spo2:'97%',bs:'142',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Lisinopril',dose:'10 mg',route:'PO',scheduledTime:'0800',indication:'Hypertension',icd10:'I10',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Amlodipine',dose:'5 mg',route:'PO',scheduledTime:'0800',indication:'Hypertension',icd10:'I10',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Aspirin',dose:'81 mg',route:'PO',scheduledTime:'0800',indication:'Cardioprotective',icd10:'Z79.82',frequency:'Daily',specialInstructions:'Take with food'}),
      enrichMed({name:'Metformin',dose:'500 mg',route:'PO',scheduledTime:'0800',indication:'DM Type 2',icd10:'E11.9',frequency:'BID',specialInstructions:'Take with food'}),
      enrichMed({name:'Metformin',dose:'500 mg',route:'PO',scheduledTime:'1800',indication:'DM Type 2',icd10:'E11.9',frequency:'BID',specialInstructions:'Take with food'}),
      enrichMed({name:'Atorvastatin',dose:'20 mg',route:'PO',scheduledTime:'2000',indication:'Hyperlipidemia',icd10:'E78.5',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Calcium Carbonate',dose:'500 mg',route:'PO',scheduledTime:'0800',indication:'Osteoporosis',icd10:'M81.0',frequency:'Daily',specialInstructions:'Take with food. Separate from iron by 2h'}),
      enrichMed({name:'Vitamin D3',dose:'1000 IU',route:'PO',scheduledTime:'0800',indication:'Osteoporosis',icd10:'M81.0',frequency:'Daily',specialInstructions:null}),
    ],
    prnMedications:[
      enrichMed({name:'Acetaminophen',dose:'500 mg',route:'PO',indication:'Pain',icd10:'R52',maxFrequency:'q6h PRN, max 4 doses/day',slidingScale:false}),
      enrichMed({name:'Milk of Magnesia',dose:'30 mL',route:'PO',indication:'Constipation',icd10:'K59.00',maxFrequency:'Daily PRN',slidingScale:false}),
    ],
    treatments:['tx04','tx24'],
  },
  {
    id:'p102', name:'Gutierrez, Roberto', firstName:'Roberto', lastName:'Gutierrez', room:'North 102', dob:'1943-08-22', age:82, gender:'Male', ethnicity:'Hispanic',
    codeStatus:'Full Code', weight:'79 kg', height:'170 cm', physician:'Rafael Martinez', attending:'Dr. R. Martinez MD', diet:'Low Sodium (2g) / Thin Liquid',
    primaryDx:'CHF (EF 35%), Atrial Fibrillation, CKD Stage 3',
    diagnoses:['Congestive Heart Failure (I50.9)','Atrial Fibrillation (I48.91)','CKD Stage 3 (N18.3)','Hypertension (I10)'],
    specialInstructions:'Daily weight required. Notify MD if weight gain > 2 lbs. Fluid restriction 1.5L/day. Check apical pulse before Digoxin.',
    allergies:[{allergen:'Aspirin',reaction:'GI Bleed History',severity:'Severe'},{allergen:'Ibuprofen/NSAIDs',reaction:'Renal Impairment, GI Bleed',severity:'Severe'}],
    precautions:{swallow:false,fallRisk:false,isolation:null},
    vitals:{bp:'145/90',hr:'88',temp:'98.6°F',resp:'18',spo2:'94%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Furosemide',dose:'40 mg',route:'PO',scheduledTime:'0800',indication:'CHF – diuresis',icd10:'I50.9',frequency:'Daily',specialInstructions:'Monitor daily weight. Hold if SBP < 90',
        holdParameters:{ weightGainMax:2 }}),
      enrichMed({name:'Carvedilol',dose:'6.25 mg',route:'PO',scheduledTime:'0800',indication:'CHF / AFib rate control',icd10:'I50.9',frequency:'BID',specialInstructions:'Take with food. Hold if HR < 55 or SBP < 90'}),
      enrichMed({name:'Carvedilol',dose:'6.25 mg',route:'PO',scheduledTime:'2000',indication:'CHF / AFib rate control',icd10:'I50.9',frequency:'BID',specialInstructions:'Take with food. Hold if HR < 55 or SBP < 90'}),
      enrichMed({name:'Lisinopril',dose:'5 mg',route:'PO',scheduledTime:'0800',indication:'CHF / HTN',icd10:'I50.9',frequency:'Daily',specialInstructions:'Hold if SBP < 90'}),
      enrichMed({name:'Digoxin',dose:'0.125 mg',route:'PO',scheduledTime:'0800',indication:'AFib – rate control',icd10:'I48.91',frequency:'Daily',specialInstructions:'CHECK APICAL PULSE. Hold if < 60 or > 100 bpm. Check K+ level.'}),
      enrichMed({name:'Warfarin',dose:'2.5 mg',route:'PO',scheduledTime:'1700',indication:'AFib – anticoagulation',icd10:'I48.91',frequency:'Daily',specialInstructions:'CHECK INR before administering. Hold if INR > 3.5. Call MD.'}),
      enrichMed({name:'Potassium Chloride',dose:'20 mEq',route:'PO',scheduledTime:'0800',indication:'Electrolyte replacement',icd10:'E87.6',frequency:'Daily',specialInstructions:'Take with full glass of water. Dilute in juice if needed'}),
    ],
    prnMedications:[
      enrichMed({name:'Nitroglycerin SL',dose:'0.4 mg',route:'SL',indication:'Chest pain / angina',icd10:'I25.10',maxFrequency:'q5 min ×3 then CALL MD',slidingScale:false}),
      enrichMed({name:'Lorazepam',dose:'0.5 mg',route:'PO',indication:'Anxiety',icd10:'F41.9',maxFrequency:'q8h PRN, max 2 doses/day',slidingScale:false}),
    ],
    treatments:['tx14','tx15','tx03'],
  },
  {
    id:'p103', name:'Williams, Dorothy', firstName:'Dorothy', lastName:'Williams', room:'North 103', dob:'1934-11-05', age:91, gender:'Female', ethnicity:'African-American',
    codeStatus:'Comfort Care', weight:'52 kg', height:'157 cm', physician:'Arnold Johnson', attending:'Dr. A. Johnson MD', diet:'Mechanical Soft / Thin Liquid',
    primaryDx:"Dementia (Alzheimer's, Moderate), HTN, Depression",
    diagnoses:["Dementia – Alzheimer's Type, Moderate (G30.9)","Hypertension (I10)","Osteoarthritis (M15.9)","Major Depressive Disorder (F32.9)"],
    specialInstructions:'COMFORT CARE – Goals of care focused on comfort and quality of life. Minimize lab draws and invasive interventions. Family contact: Daughter Gloria (555-0142). Fall risk – bed alarm active.',
    allergies:[{allergen:'Codeine',reaction:'Respiratory Depression, Nausea',severity:'Severe'},{allergen:'Latex',reaction:'Contact Dermatitis',severity:'Mild'}],
    precautions:{swallow:false,fallRisk:true,isolation:null},
    vitals:{bp:'152/88',hr:'76',temp:'98.0°F',resp:'16',spo2:'96%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Donepezil',dose:'10 mg',route:'PO',scheduledTime:'2000',indication:"Alzheimer's disease",icd10:'G30.9',frequency:'Daily QHS',specialInstructions:null}),
      enrichMed({name:'Memantine',dose:'10 mg',route:'PO',scheduledTime:'0800',indication:"Alzheimer's disease",icd10:'G30.9',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Amlodipine',dose:'5 mg',route:'PO',scheduledTime:'0800',indication:'Hypertension',icd10:'I10',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Sertraline',dose:'50 mg',route:'PO',scheduledTime:'0800',indication:'Depression',icd10:'F32.9',frequency:'Daily',specialInstructions:'Take with food to reduce GI upset'}),
      enrichMed({name:'Acetaminophen',dose:'500 mg',route:'PO',scheduledTime:'0800',indication:'Osteoarthritis pain',icd10:'M15.9',frequency:'BID',specialInstructions:null}),
      enrichMed({name:'Acetaminophen',dose:'500 mg',route:'PO',scheduledTime:'1400',indication:'Osteoarthritis pain',icd10:'M15.9',frequency:'BID',specialInstructions:null}),
      enrichMed({name:'Mirtazapine',dose:'7.5 mg',route:'PO',scheduledTime:'2000',indication:'Sleep & appetite stimulation',icd10:'F32.9',frequency:'Daily QHS',specialInstructions:null}),
      enrichMed({name:'Vitamin B12',dose:'1000 mcg',route:'PO',scheduledTime:'0800',indication:'B12 deficiency',icd10:'E53.8',frequency:'Daily',specialInstructions:null}),
    ],
    prnMedications:[
      enrichMed({name:'Quetiapine',dose:'12.5 mg',route:'PO',indication:'Insomnia / agitation',icd10:'F41.9',maxFrequency:'QHS PRN',slidingScale:false}),
      enrichMed({name:'Haloperidol',dose:'0.5 mg',route:'IM',indication:'Acute agitation',icd10:'F41.9',maxFrequency:'q4h PRN – MD order required each dose',slidingScale:false}),
      enrichMed({name:'Acetaminophen',dose:'500 mg',route:'PO',indication:'Pain',icd10:'R52',maxFrequency:'q6h PRN',slidingScale:false}),
    ],
    treatments:['tx07','tx04','tx06','tx18'],
  },
  {
    id:'p104', name:'Kowalski, Harold', firstName:'Harold', lastName:'Kowalski', room:'North 104', dob:'1951-06-30', age:74, gender:'Male', ethnicity:'Polish-American',
    codeStatus:'DNR', weight:'71 kg', height:'178 cm', physician:'Piotr Kowal', attending:'Dr. P. Kowal MD', diet:'Regular / Thin Liquid',
    primaryDx:"COPD (GOLD III), Parkinson's Disease, BPH",
    diagnoses:["COPD, GOLD Stage III (J44.1)","Parkinson's Disease (G20)","Benign Prostatic Hyperplasia (N40.0)","GERD (K21.0)"],
    specialInstructions:"Carbidopa-Levodopa MUST be given 30 min BEFORE meals. Do NOT give with high-protein food or dairy. Risk of 'off' episodes if doses are late. Fall risk.",
    allergies:[{allergen:'Morphine',reaction:'Nausea, Vomiting, Respiratory Depression',severity:'Severe'}],
    precautions:{swallow:false,fallRisk:true,isolation:null},
    vitals:{bp:'128/76',hr:'68',temp:'98.4°F',resp:'20',spo2:'91%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Carbidopa-Levodopa',dose:'25-100 mg',route:'PO',scheduledTime:'0700',indication:"Parkinson's disease",icd10:'G20',frequency:'TID',specialInstructions:'Give 30 min BEFORE meals. NO high-protein foods or dairy within 2h'}),
      enrichMed({name:'Carbidopa-Levodopa',dose:'25-100 mg',route:'PO',scheduledTime:'1200',indication:"Parkinson's disease",icd10:'G20',frequency:'TID',specialInstructions:'Give 30 min BEFORE meals. NO high-protein foods or dairy within 2h'}),
      enrichMed({name:'Carbidopa-Levodopa',dose:'25-100 mg',route:'PO',scheduledTime:'1800',indication:"Parkinson's disease",icd10:'G20',frequency:'TID',specialInstructions:'Give 30 min BEFORE meals. NO high-protein foods or dairy within 2h'}),
      enrichMed({name:'Tiotropium',dose:'18 mcg',route:'Inhaled',scheduledTime:'0800',indication:'COPD maintenance',icd10:'J44.1',frequency:'Daily',specialInstructions:'Rinse mouth and gargle after each use'}),
      enrichMed({name:'Albuterol Inhaler',dose:'2 puffs',route:'Inhaled',scheduledTime:'0800',indication:'COPD – scheduled',icd10:'J44.1',frequency:'BID',specialInstructions:'Shake well. Use spacer device. Wait 1 min between puffs'}),
      enrichMed({name:'Albuterol Inhaler',dose:'2 puffs',route:'Inhaled',scheduledTime:'2000',indication:'COPD – scheduled',icd10:'J44.1',frequency:'BID',specialInstructions:'Shake well. Use spacer device'}),
      enrichMed({name:'Omeprazole',dose:'20 mg',route:'PO',scheduledTime:'0800',indication:'GERD',icd10:'K21.0',frequency:'Daily',specialInstructions:'30 min before breakfast'}),
      enrichMed({name:'Tamsulosin',dose:'0.4 mg',route:'PO',scheduledTime:'2000',indication:'BPH',icd10:'N40.0',frequency:'Daily',specialInstructions:'30 min after same meal daily'}),
    ],
    prnMedications:[
      enrichMed({name:'Albuterol Nebulizer',dose:'2.5 mg/3 mL',route:'Inhaled',indication:'Acute dyspnea / bronchospasm',icd10:'J44.1',maxFrequency:'q4h PRN',slidingScale:false}),
      enrichMed({name:'Acetaminophen',dose:'650 mg',route:'PO',indication:'Pain',icd10:'R52',maxFrequency:'q6h PRN, max 3g/day',slidingScale:false}),
    ],
    treatments:['tx08','tx10','tx18'],
  },
  {
    id:'p105', name:'Patel, Priya', firstName:'Priya', lastName:'Patel', room:'North 105', dob:'1956-01-18', age:69, gender:'Female', ethnicity:'Indian-American',
    codeStatus:'Full Code', weight:'62 kg', height:'160 cm', physician:'Sanjay Patel', attending:'Dr. S. Patel MD', diet:'Mechanical Soft / Nectar-Thick Liquid',
    primaryDx:'Ischemic CVA (L MCA), Dysphagia, HTN, DM2',
    diagnoses:['Ischemic CVA – L MCA territory (I63.50)','Dysphagia – Nectar-thick (R13.10)','Hypertension (I10)','DM Type 2 (E11.9)','Right Hemiplegia (G81.91)'],
    specialInstructions:'⚠ SWALLOW PRECAUTION: Nectar-thick liquids ONLY. Crush ALL oral medications and mix in applesauce. Position upright at 90° for ALL meals and medications. Remain upright 30 min post-meal.',
    allergies:[{allergen:'Lisinopril/ACE Inhibitors',reaction:'Angioedema',severity:'Severe'},{allergen:'Metformin',reaction:'GI Intolerance',severity:'Mild'}],
    precautions:{swallow:true,fallRisk:true,isolation:null},
    vitals:{bp:'142/86',hr:'80',temp:'98.6°F',resp:'16',spo2:'98%',bs:'162',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Amlodipine',dose:'10 mg',route:'PO (crushed)',scheduledTime:'0800',indication:'Hypertension',icd10:'I10',frequency:'Daily',specialInstructions:'CRUSH and mix in applesauce. Ensure patient upright'}),
      enrichMed({name:'Losartan',dose:'50 mg',route:'PO (crushed)',scheduledTime:'0800',indication:'Hypertension',icd10:'I10',frequency:'Daily',specialInstructions:'CRUSH and mix in applesauce'}),
      enrichMed({name:'Clopidogrel',dose:'75 mg',route:'PO (crushed)',scheduledTime:'0800',indication:'CVA secondary prevention',icd10:'I63.50',frequency:'Daily',specialInstructions:'CRUSH and mix in applesauce'}),
      enrichMed({name:'Atorvastatin',dose:'40 mg',route:'PO (crushed)',scheduledTime:'2000',indication:'CVA secondary prevention',icd10:'I63.50',frequency:'Daily QHS',specialInstructions:'CRUSH and mix in applesauce'}),
      enrichMed({name:'Glipizide',dose:'5 mg',route:'PO (crushed)',scheduledTime:'0800',indication:'DM Type 2',icd10:'E11.9',frequency:'Daily',specialInstructions:'CRUSH. Give 30 min before breakfast'}),
      enrichMed({name:'Insulin Glargine',dose:'10 units',route:'SQ',scheduledTime:'2200',indication:'DM Type 2 – basal insulin',icd10:'E11.9',frequency:'Daily QHS',specialInstructions:'Rotate injection sites. Document site used. Check BG before administering'}),
      enrichMed({name:'Thiamine',dose:'100 mg',route:'PO (crushed)',scheduledTime:'0800',indication:'CVA recovery / nutritional support',icd10:'I63.50',frequency:'Daily',specialInstructions:'CRUSH and mix in applesauce'}),
    ],
    prnMedications:[
      enrichMed({name:'Insulin Lispro (SS)',dose:'Per sliding scale',route:'SQ',indication:'Hyperglycemia (AC meals)',icd10:'E11.9',maxFrequency:'AC meals PRN per sliding scale',slidingScale:true,scale:SLIDING_SCALE_STANDARD}),
      enrichMed({name:'Acetaminophen',dose:'650 mg (crushed)',route:'PO',indication:'Pain',icd10:'R52',maxFrequency:'q6h PRN, max 3g/day',slidingScale:false}),
    ],
    treatments:['tx05','tx04','tx17','tx18','tx07'],
  },
  {
    id:'p106', name:"O'Brien, James", firstName:'James', lastName:"O'Brien", room:'North 106', dob:'1940-09-12', age:85, gender:'Male', ethnicity:'Irish-American',
    codeStatus:'DNR/DNI', weight:'76 kg', height:'175 cm', physician:'Connor Murphy', attending:'Dr. C. Murphy MD', diet:'Renal / Low Potassium / Thin Liquid',
    primaryDx:'CKD Stage 4 (eGFR 18), Gout, Anemia of CKD',
    diagnoses:['CKD Stage 4 (N18.4)','Gout – Chronic (M10.9)','Hypertension (I10)','Anemia of CKD (D63.1)','Hyperphosphatemia (E83.39)'],
    specialInstructions:'RENAL DIET. Fluid restriction 1500 mL/day. Sevelamer MUST be given WITH meals. Ferrous Sulfate must be separated from Sevelamer by 2 hours. Avoid all NSAIDs.',
    allergies:[{allergen:'NSAIDs / Ibuprofen',reaction:'Renal Deterioration',severity:'Severe'},{allergen:'Contrast Dye',reaction:'Anaphylaxis',severity:'Severe'}],
    precautions:{swallow:false,fallRisk:false,isolation:null},
    vitals:{bp:'160/95',hr:'74',temp:'98.0°F',resp:'16',spo2:'97%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Amlodipine',dose:'10 mg',route:'PO',scheduledTime:'0800',indication:'Hypertension',icd10:'I10',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Allopurinol',dose:'100 mg',route:'PO',scheduledTime:'0800',indication:'Gout prophylaxis (renal-dosed)',icd10:'M10.9',frequency:'Daily',specialInstructions:'Take with food'}),
      enrichMed({name:'Sevelamer Carbonate',dose:'800 mg',route:'PO',scheduledTime:'0800',indication:'Hyperphosphatemia',icd10:'E83.39',frequency:'TID with meals',specialInstructions:'Give WITH MEALS. Do not crush. Not within 1h of other meds'}),
      enrichMed({name:'Sevelamer Carbonate',dose:'800 mg',route:'PO',scheduledTime:'1200',indication:'Hyperphosphatemia',icd10:'E83.39',frequency:'TID with meals',specialInstructions:'Give WITH MEALS. Do not crush'}),
      enrichMed({name:'Sevelamer Carbonate',dose:'800 mg',route:'PO',scheduledTime:'1800',indication:'Hyperphosphatemia',icd10:'E83.39',frequency:'TID with meals',specialInstructions:'Give WITH MEALS. Do not crush'}),
      enrichMed({name:'Ferrous Sulfate',dose:'325 mg',route:'PO',scheduledTime:'1000',indication:'Iron deficiency anemia',icd10:'D50.9',frequency:'Daily',specialInstructions:'Separate from Sevelamer by at least 2 hours'}),
      enrichMed({name:'Epoetin Alfa',dose:'4000 units',route:'SQ',scheduledTime:'0800',indication:'Anemia of CKD',icd10:'D63.1',frequency:'Mon/Wed/Fri',specialInstructions:'Mon/Wed/Fri only. Rotate injection sites. Check BP before giving'}),
      enrichMed({name:'Colchicine',dose:'0.6 mg',route:'PO',scheduledTime:'0800',indication:'Gout prophylaxis (renal-adjusted)',icd10:'M10.9',frequency:'Daily',specialInstructions:'Renal-adjusted dose. Take with food'}),
    ],
    prnMedications:[
      enrichMed({name:'Colchicine',dose:'0.6 mg',route:'PO',indication:'Acute gout flare',icd10:'M10.9',maxFrequency:'q1h ×3 doses then stop – max 1.8 mg/episode',slidingScale:false}),
      enrichMed({name:'Prochlorperazine',dose:'10 mg',route:'PO',indication:'Nausea',icd10:'R11.0',maxFrequency:'q6h PRN',slidingScale:false}),
    ],
    treatments:['tx04','tx14','tx21'],
  },
  {
    id:'p107', name:'Mendez, Rosa', firstName:'Rosa', lastName:'Mendez', room:'South 107', dob:'1946-04-08', age:79, gender:'Female', ethnicity:'Mexican-American',
    codeStatus:'Full Code', weight:'64 kg', height:'158 cm', physician:'Lucia Hernandez', attending:'Dr. L. Hernandez MD', diet:'Regular / Thin Liquid',
    primaryDx:'Right Hip Fracture (post-ORIF Day 5), Osteoporosis, DM2',
    diagnoses:['Right Hip Fracture – post ORIF (S72.001A)','Osteoporosis (M81.0)','DM Type 2 (E11.9)','Hypertension (I10)'],
    specialInstructions:'Post-op hip precautions: No hip flexion > 90°. No crossing legs. Use abductor pillow. Weight-bearing status: WBAT per PT orders. DVT prophylaxis required. Monitor surgical site daily.',
    allergies:[{allergen:'Penicillin',reaction:'Hives',severity:'Moderate'},{allergen:'Codeine',reaction:'Nausea',severity:'Mild'}],
    precautions:{swallow:false,fallRisk:true,isolation:null},
    vitals:{bp:'132/78',hr:'88',temp:'99.1°F',resp:'18',spo2:'96%',bs:'188',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Enoxaparin',dose:'40 mg',route:'SQ',scheduledTime:'2000',indication:'DVT prophylaxis (post-op)',icd10:'Z79.01',frequency:'Daily',specialInstructions:'Rotate injection sites. Pinch skin 2 inches from navel. Do not rub after'}),
      enrichMed({name:'Celecoxib',dose:'200 mg',route:'PO',scheduledTime:'0800',indication:'Post-surgical pain / inflammation',icd10:'S72.001A',frequency:'Daily',specialInstructions:'Take with food'}),
      enrichMed({name:'Metformin',dose:'500 mg',route:'PO',scheduledTime:'0800',indication:'DM Type 2',icd10:'E11.9',frequency:'BID',specialInstructions:'Take with food. Hold if contrast study ordered'}),
      enrichMed({name:'Metformin',dose:'500 mg',route:'PO',scheduledTime:'1800',indication:'DM Type 2',icd10:'E11.9',frequency:'BID',specialInstructions:'Take with food'}),
      enrichMed({name:'Calcium + Vitamin D3',dose:'1250 mg',route:'PO',scheduledTime:'0800',indication:'Osteoporosis / fracture recovery',icd10:'M81.0',frequency:'BID',specialInstructions:'Take with food'}),
      enrichMed({name:'Calcium + Vitamin D3',dose:'1250 mg',route:'PO',scheduledTime:'2000',indication:'Osteoporosis / fracture recovery',icd10:'M81.0',frequency:'BID',specialInstructions:'Take with food'}),
      enrichMed({name:'Alendronate',dose:'70 mg',route:'PO',scheduledTime:'0700',indication:'Osteoporosis',icd10:'M81.0',frequency:'Weekly (Monday)',specialInstructions:'WEEKLY – Monday only. Empty stomach. Remain UPRIGHT minimum 30 min. Do not lie down'}),
      enrichMed({name:'Docusate Sodium',dose:'100 mg',route:'PO',scheduledTime:'0800',indication:'Constipation prevention (opioid-related)',icd10:'K59.00',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Amlodipine',dose:'5 mg',route:'PO',scheduledTime:'0800',indication:'Hypertension',icd10:'I10',frequency:'Daily',specialInstructions:null}),
    ],
    prnMedications:[
      enrichMed({name:'Oxycodone IR',dose:'5 mg',route:'PO',indication:'Acute pain (post-op)',icd10:'S72.001A',maxFrequency:'q4h PRN, max 5 doses/day',slidingScale:false}),
      enrichMed({name:'Ondansetron',dose:'4 mg',route:'PO',indication:'Nausea',icd10:'R11.0',maxFrequency:'q8h PRN',slidingScale:false}),
    ],
    treatments:['tx19','tx03','tx05','tx06'],
  },
  {
    id:'p108', name:'Johnson, William', firstName:'William', lastName:'Johnson', room:'South 108', dob:'1937-02-17', age:88, gender:'Male', ethnicity:'African-American',
    codeStatus:'DNR', weight:'83 kg', height:'180 cm', physician:'Arnold Johnson', attending:'Dr. A. Johnson MD', diet:'Low Sodium (2g) / Thin Liquid',
    primaryDx:'CHF (EF 40%), Vascular Dementia, CAD',
    diagnoses:['Congestive Heart Failure (I50.9)','Vascular Dementia – Mild-Moderate (F01.51)','Coronary Artery Disease (I25.10)','Hypertension (I10)'],
    specialInstructions:'Daily weight required. Notify MD if weight gain > 2 lbs or SOB increases. Fall risk – bed alarm active. Family POA: Son William Jr. (555-0278).',
    allergies:[{allergen:'Penicillin',reaction:'Rash',severity:'Moderate'}],
    precautions:{swallow:false,fallRisk:true,isolation:null},
    vitals:{bp:'148/92',hr:'80',temp:'98.2°F',resp:'20',spo2:'93%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Furosemide',dose:'80 mg',route:'PO',scheduledTime:'0800',indication:'CHF – diuresis',icd10:'I50.9',frequency:'Daily',specialInstructions:'Monitor daily weight. Notify MD if gain > 2 lbs or SOB increases',
        holdParameters:{ weightGainMax:2 }}),
      enrichMed({name:'Metoprolol Succinate',dose:'50 mg',route:'PO',scheduledTime:'0800',indication:'CHF / HTN / CAD',icd10:'I50.9',frequency:'Daily',specialInstructions:'Hold if HR < 55 or SBP < 90'}),
      enrichMed({name:'Isosorbide Mononitrate',dose:'30 mg',route:'PO',scheduledTime:'0800',indication:'CAD – angina prevention',icd10:'I25.10',frequency:'Daily',specialInstructions:'Do not take if SBP < 90 mmHg. Do NOT crush'}),
      enrichMed({name:'Aspirin',dose:'81 mg',route:'PO',scheduledTime:'0800',indication:'CAD / cardioprotective',icd10:'I25.10',frequency:'Daily',specialInstructions:'Take with food'}),
      enrichMed({name:'Donepezil',dose:'5 mg',route:'PO',scheduledTime:'2000',indication:'Vascular dementia',icd10:'F01.51',frequency:'Daily QHS',specialInstructions:null}),
      enrichMed({name:'Atorvastatin',dose:'40 mg',route:'PO',scheduledTime:'2000',indication:'CAD – hyperlipidemia',icd10:'I25.10',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Thiamine',dose:'100 mg',route:'PO',scheduledTime:'0800',indication:'Nutritional support',icd10:'E51.9',frequency:'Daily',specialInstructions:null}),
    ],
    prnMedications:[
      enrichMed({name:'Nitroglycerin SL',dose:'0.4 mg',route:'SL',indication:'Chest pain / angina',icd10:'I25.10',maxFrequency:'q5 min ×3 then CALL MD',slidingScale:false}),
      enrichMed({name:'Lorazepam',dose:'0.5 mg',route:'PO',indication:'Anxiety / agitation',icd10:'F41.9',maxFrequency:'q8h PRN, max 2 doses/day',slidingScale:false}),
    ],
    treatments:['tx14','tx15','tx07','tx04'],
  },
  {
    id:'p109', name:'Nakamura, Helen', firstName:'Helen', lastName:'Nakamura', room:'South 109', dob:'1942-07-11', age:83, gender:'Female', ethnicity:'Japanese-American',
    codeStatus:'DNR', weight:'55 kg', height:'152 cm', physician:'Michi Tanaka', attending:'Dr. M. Tanaka MD', diet:'Regular / Thin Liquid',
    primaryDx:"Parkinson's Disease (Stage III), Anxiety, Hypothyroidism",
    diagnoses:["Parkinson's Disease, Stage III (G20)","Generalized Anxiety Disorder (F41.1)","Hypothyroidism (E03.9)","GERD (K21.0)"],
    specialInstructions:"Carbidopa-Levodopa MUST be given 30 min BEFORE meals. Do NOT give with dairy or high-protein foods. Levothyroxine MUST be given 30-60 min before breakfast, separate from Ca/Fe by 4 hours. Fall risk.",
    allergies:[{allergen:'Metoclopramide',reaction:'Tardive Dyskinesia risk – CONTRAINDICATED',severity:'Severe'}],
    precautions:{swallow:false,fallRisk:true,isolation:null},
    vitals:{bp:'118/70',hr:'64',temp:'97.8°F',resp:'14',spo2:'97%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Levothyroxine',dose:'75 mcg',route:'PO',scheduledTime:'0600',indication:'Hypothyroidism',icd10:'E03.9',frequency:'Daily',specialInstructions:'Give 30-60 min BEFORE breakfast. Separate from Ca/iron by 4 hours'}),
      enrichMed({name:'Carbidopa-Levodopa',dose:'25-100 mg',route:'PO',scheduledTime:'0700',indication:"Parkinson's disease",icd10:'G20',frequency:'QID',specialInstructions:'30 min BEFORE meals. NO dairy or high-protein foods within 2h'}),
      enrichMed({name:'Carbidopa-Levodopa',dose:'25-100 mg',route:'PO',scheduledTime:'1200',indication:"Parkinson's disease",icd10:'G20',frequency:'QID',specialInstructions:'30 min BEFORE meals. NO dairy or high-protein foods within 2h'}),
      enrichMed({name:'Carbidopa-Levodopa',dose:'25-100 mg',route:'PO',scheduledTime:'1800',indication:"Parkinson's disease",icd10:'G20',frequency:'QID',specialInstructions:'30 min BEFORE meals. NO dairy or high-protein foods within 2h'}),
      enrichMed({name:'Carbidopa-Levodopa',dose:'25-100 mg',route:'PO',scheduledTime:'2200',indication:"Parkinson's disease",icd10:'G20',frequency:'QID',specialInstructions:'30 min BEFORE meals. NO dairy or high-protein foods within 2h'}),
      enrichMed({name:'Clonazepam',dose:'0.5 mg',route:'PO',scheduledTime:'0800',indication:'Anxiety',icd10:'F41.1',frequency:'BID',specialInstructions:'Monitor for sedation. Fall risk – ensure pt seated/lying after dose'}),
      enrichMed({name:'Clonazepam',dose:'0.5 mg',route:'PO',scheduledTime:'2000',indication:'Anxiety',icd10:'F41.1',frequency:'BID',specialInstructions:'Monitor for sedation'}),
      enrichMed({name:'Omeprazole',dose:'20 mg',route:'PO',scheduledTime:'0800',indication:'GERD',icd10:'K21.0',frequency:'Daily',specialInstructions:'30 min before breakfast'}),
      enrichMed({name:'Vitamin D3',dose:'1000 IU',route:'PO',scheduledTime:'0800',indication:'Vitamin D deficiency',icd10:'E55.9',frequency:'Daily',specialInstructions:null}),
    ],
    prnMedications:[
      enrichMed({name:'Lorazepam',dose:'0.5 mg',route:'PO',indication:'Severe anxiety / panic',icd10:'F41.1',maxFrequency:'q8h PRN, max 1 mg/day',slidingScale:false}),
      enrichMed({name:'Senna',dose:'8.6 mg',route:'PO',indication:'Constipation',icd10:'K59.00',maxFrequency:'QHS PRN',slidingScale:false}),
    ],
    treatments:['tx06','tx18','tx13'],
  },
  {
    id:'p110', name:'Burke, Thomas', firstName:'Thomas', lastName:'Burke', room:'South 110', dob:'1948-12-03', age:77, gender:'Male', ethnicity:'Irish-American',
    codeStatus:'Comfort Care', weight:'68 kg', height:'176 cm', physician:"Fiona O'Sullivan", attending:"Dr. F. O'Sullivan MD", diet:'Soft / Thin Liquid (as tolerated)',
    primaryDx:'NSCLC Stage IV (Palliative), COPD, Chronic Pain',
    diagnoses:['Non-Small Cell Lung Cancer, Stage IV (C34.10)','COPD (J44.1)','Chronic Pain Syndrome (G89.29)','Malnutrition (E46)'],
    specialInstructions:'COMFORT CARE – Do not resuscitate. Focus on symptom management and comfort. Morphine orders: do not hold for respiratory rate if patient is comfortable. Pain and dyspnea are priority.',
    allergies:[{allergen:'Penicillin',reaction:'Anaphylaxis',severity:'Severe'}],
    precautions:{swallow:false,fallRisk:false,isolation:null},
    vitals:{bp:'110/68',hr:'92',temp:'99.0°F',resp:'24',spo2:'88%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Morphine SR',dose:'30 mg',route:'PO',scheduledTime:'0800',indication:'Chronic pain / dyspnea (comfort)',icd10:'G89.29',frequency:'BID',specialInstructions:'Do NOT crush – extended release. Do NOT hold for comfort care patient',
        holdParameters:{ respMin:null, sedationMax:null, sbpMin:null, custom:['Comfort-care order – administer regardless of RR/sedation'] }}),
      enrichMed({name:'Morphine SR',dose:'30 mg',route:'PO',scheduledTime:'2000',indication:'Chronic pain / dyspnea (comfort)',icd10:'G89.29',frequency:'BID',specialInstructions:'Do NOT crush – extended release. Do NOT hold for comfort care patient',
        holdParameters:{ respMin:null, sedationMax:null, sbpMin:null, custom:['Comfort-care order – administer regardless of RR/sedation'] }}),
      enrichMed({name:'Pregabalin',dose:'75 mg',route:'PO',scheduledTime:'0800',indication:'Neuropathic pain',icd10:'G89.29',frequency:'BID',specialInstructions:null}),
      enrichMed({name:'Pregabalin',dose:'75 mg',route:'PO',scheduledTime:'2000',indication:'Neuropathic pain',icd10:'G89.29',frequency:'BID',specialInstructions:null}),
      enrichMed({name:'Tiotropium',dose:'18 mcg',route:'Inhaled',scheduledTime:'0800',indication:'COPD',icd10:'J44.1',frequency:'Daily',specialInstructions:'Rinse mouth after use'}),
      enrichMed({name:'Prednisone',dose:'10 mg',route:'PO',scheduledTime:'0800',indication:'COPD / appetite stimulation',icd10:'J44.1',frequency:'Daily',specialInstructions:'Take with food'}),
      enrichMed({name:'Ondansetron',dose:'4 mg',route:'PO',scheduledTime:'0800',indication:'Nausea (chemotherapy-related)',icd10:'R11.0',frequency:'BID',specialInstructions:null}),
      enrichMed({name:'Ondansetron',dose:'4 mg',route:'PO',scheduledTime:'1400',indication:'Nausea',icd10:'R11.0',frequency:'BID',specialInstructions:null}),
      enrichMed({name:'Dexamethasone',dose:'2 mg',route:'PO',scheduledTime:'0800',indication:'Appetite / anti-inflammatory (oncology)',icd10:'C34.10',frequency:'Daily',specialInstructions:'Take with food'}),
      enrichMed({name:'Megestrol',dose:'400 mg',route:'PO',scheduledTime:'0800',indication:'Appetite stimulant (malnutrition)',icd10:'E46',frequency:'Daily',specialInstructions:null}),
    ],
    prnMedications:[
      enrichMed({name:'Morphine Concentrate',dose:'15 mg',route:'PO/SL',indication:'Breakthrough pain / dyspnea',icd10:'G89.29',maxFrequency:'q4h PRN – do NOT hold for comfort care',slidingScale:false,
        holdParameters:{ respMin:null, sedationMax:null, sbpMin:null, custom:['Comfort-care order – administer regardless of RR/sedation'] }}),
      enrichMed({name:'Lorazepam',dose:'1 mg',route:'PO',indication:'Anxiety / dyspnea',icd10:'F41.9',maxFrequency:'q6h PRN',slidingScale:false}),
      enrichMed({name:'Albuterol Nebulizer',dose:'2.5 mg',route:'Inhaled',indication:'Dyspnea / bronchospasm',icd10:'J44.1',maxFrequency:'q4h PRN',slidingScale:false}),
    ],
    treatments:['tx09','tx16','tx23','tx20'],
  },
  {
    id:'p111', name:'Ho, Mei-Ling', firstName:'Mei-Ling', lastName:'Ho', room:'South 111', dob:'1954-05-29', age:71, gender:'Female', ethnicity:'Chinese-American',
    codeStatus:'Full Code', weight:'66 kg', height:'158 cm', physician:'William Chen', attending:'Dr. W. Chen MD', diet:'Regular / Thin Liquid',
    primaryDx:'Schizophrenia (Paranoid), DM2, HTN',
    diagnoses:['Schizophrenia – Paranoid Type (F20.0)','DM Type 2 (E11.9)','Hypertension (I10)','Hyperlipidemia (E78.5)'],
    specialInstructions:'BEHAVIORAL MONITORING required with all antipsychotic medications. Document mood, affect, presence/absence of hallucinations, and response to redirection. Monitor for EPS (rigidity, tremor, akathisia).',
    allergies:[{allergen:'Haloperidol (oral)',reaction:'Severe EPS / Acute Dystonia',severity:'Severe'}],
    precautions:{swallow:false,fallRisk:false,isolation:null},
    vitals:{bp:'144/88',hr:'78',temp:'98.4°F',resp:'16',spo2:'98%',bs:'168',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Quetiapine',dose:'200 mg',route:'PO',scheduledTime:'0800',indication:'Schizophrenia',icd10:'F20.0',frequency:'BID',specialInstructions:'Monitor for orthostatic hypotension. Behavioral documentation required'}),
      enrichMed({name:'Quetiapine',dose:'400 mg',route:'PO',scheduledTime:'2000',indication:'Schizophrenia',icd10:'F20.0',frequency:'BID',specialInstructions:'Monitor for orthostatic hypotension. Behavioral documentation required'}),
      enrichMed({name:'Metformin',dose:'1000 mg',route:'PO',scheduledTime:'0800',indication:'DM Type 2',icd10:'E11.9',frequency:'BID',specialInstructions:'Take with food'}),
      enrichMed({name:'Metformin',dose:'1000 mg',route:'PO',scheduledTime:'1800',indication:'DM Type 2',icd10:'E11.9',frequency:'BID',specialInstructions:'Take with food'}),
      enrichMed({name:'Amlodipine',dose:'5 mg',route:'PO',scheduledTime:'0800',indication:'Hypertension',icd10:'I10',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Atorvastatin',dose:'20 mg',route:'PO',scheduledTime:'2000',indication:'Hyperlipidemia',icd10:'E78.5',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Benztropine',dose:'1 mg',route:'PO',scheduledTime:'0800',indication:'EPS prevention (antipsychotic-related)',icd10:'G25.9',frequency:'Daily',specialInstructions:null}),
    ],
    prnMedications:[
      enrichMed({name:'Haloperidol',dose:'5 mg',route:'IM',indication:'Acute agitation – MD order required',icd10:'F20.0',maxFrequency:'q4h PRN – MD order required each dose',slidingScale:false}),
      enrichMed({name:'Lorazepam',dose:'1 mg',route:'PO',indication:'Anxiety / agitation',icd10:'F41.9',maxFrequency:'q8h PRN',slidingScale:false}),
    ],
    treatments:['tx24','tx04'],
  },
  {
    id:'p112', name:'Okafor, George', firstName:'George', lastName:'Okafor', room:'South 112', dob:'1945-10-14', age:80, gender:'Male', ethnicity:'Nigerian-American',
    codeStatus:'Full Code', weight:'72 kg', height:'173 cm', physician:'Emeka Obi', attending:'Dr. E. Obi MD', diet:'High Fluid (3L/day encouraged) / Thin Liquid',
    primaryDx:'Sickle Cell Disease (HbSS), Chronic Pain, HTN',
    diagnoses:['Sickle Cell Disease – HbSS (D57.1)','Chronic Pain Syndrome (G89.29)','Hypertension (I10)','Chronic Leg Ulcer – Left Shin (L97.929)'],
    specialInstructions:'Encourage fluid intake 3L/day to prevent sickling. NO NSAIDs or aspirin. Monitor for signs of vaso-occlusive crisis (severe pain, fever, swelling). Wound care to left shin ulcer per WAR.',
    allergies:[{allergen:'NSAIDs / Ibuprofen',reaction:'Precipitates sickle cell crisis',severity:'Severe'},{allergen:'Cephalosporins',reaction:'Cross-reactive rash',severity:'Moderate'}],
    precautions:{swallow:false,fallRisk:false,isolation:null},
    vitals:{bp:'150/90',hr:'88',temp:'99.2°F',resp:'18',spo2:'95%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Hydroxyurea',dose:'1000 mg',route:'PO',scheduledTime:'0800',indication:'Sickle cell – reduce vaso-occlusive crises',icd10:'D57.1',frequency:'Daily',specialInstructions:'CYTOTOXIC – wear gloves when handling. Patient must wash hands after taking'}),
      enrichMed({name:'Folic Acid',dose:'1 mg',route:'PO',scheduledTime:'0800',indication:'Sickle cell – support hemolytic anemia',icd10:'D57.1',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Amlodipine',dose:'10 mg',route:'PO',scheduledTime:'0800',indication:'Hypertension',icd10:'I10',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Oxycodone CR',dose:'20 mg',route:'PO',scheduledTime:'0800',indication:'Chronic pain – sickle cell',icd10:'G89.29',frequency:'BID',specialInstructions:'Do NOT crush – extended release'}),
      enrichMed({name:'Oxycodone CR',dose:'20 mg',route:'PO',scheduledTime:'2000',indication:'Chronic pain – sickle cell',icd10:'G89.29',frequency:'BID',specialInstructions:'Do NOT crush – extended release'}),
      enrichMed({name:'Gabapentin',dose:'300 mg',route:'PO',scheduledTime:'0800',indication:'Neuropathic / bone pain',icd10:'G89.29',frequency:'TID',specialInstructions:null}),
      enrichMed({name:'Gabapentin',dose:'300 mg',route:'PO',scheduledTime:'1400',indication:'Neuropathic / bone pain',icd10:'G89.29',frequency:'TID',specialInstructions:null}),
      enrichMed({name:'Gabapentin',dose:'300 mg',route:'PO',scheduledTime:'2000',indication:'Neuropathic / bone pain',icd10:'G89.29',frequency:'TID',specialInstructions:null}),
      enrichMed({name:'Vitamin D3',dose:'2000 IU',route:'PO',scheduledTime:'0800',indication:'Vitamin D deficiency',icd10:'E55.9',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Penicillin V',dose:'250 mg',route:'PO',scheduledTime:'0800',indication:'Infection prophylaxis (functional asplenia)',icd10:'D57.1',frequency:'BID',specialInstructions:null}),
      enrichMed({name:'Penicillin V',dose:'250 mg',route:'PO',scheduledTime:'2000',indication:'Infection prophylaxis (functional asplenia)',icd10:'D57.1',frequency:'BID',specialInstructions:null}),
    ],
    prnMedications:[
      enrichMed({name:'Oxycodone IR',dose:'10 mg',route:'PO',indication:'Breakthrough pain / vaso-occlusive crisis',icd10:'G89.29',maxFrequency:'q4h PRN, max 6 doses/day',slidingScale:false}),
      enrichMed({name:'Ondansetron',dose:'4 mg',route:'PO',indication:'Nausea',icd10:'R11.0',maxFrequency:'q8h PRN',slidingScale:false}),
    ],
    treatments:['tx04','tx20','tx26'],
  },
  {
    id:'p113', name:'Petrov, Svetlana', firstName:'Svetlana', lastName:'Petrov', room:'South 113', dob:'1949-03-22', age:76, gender:'Female', ethnicity:'Russian-American',
    codeStatus:'Full Code', weight:'59 kg', height:'162 cm', physician:'Igor Volkov', attending:'Dr. I. Volkov MD', diet:'Mechanical Soft / Nectar-Thick Liquid',
    primaryDx:'CVA (R MCA), Depression, Dysphagia',
    diagnoses:['Ischemic CVA – R MCA Territory (I63.50)','Major Depressive Disorder (F32.9)','Dysphagia – Nectar-thick (R13.10)','Left Hemiplegia (G81.94)','HTN (I10)'],
    specialInstructions:'⚠ SWALLOW PRECAUTION: Nectar-thick liquids. Crush ALL oral medications. Mix in thickened applesauce. Position upright 90° for all meals and medications. Remain upright 30 min post-meal.',
    allergies:[{allergen:'Sulfa',reaction:'Rash, Hives',severity:'Moderate'}],
    precautions:{swallow:true,fallRisk:true,isolation:null},
    vitals:{bp:'136/84',hr:'74',temp:'98.4°F',resp:'16',spo2:'97%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Clopidogrel',dose:'75 mg',route:'PO (crushed)',scheduledTime:'0800',indication:'CVA secondary prevention',icd10:'I63.50',frequency:'Daily',specialInstructions:'CRUSH and mix in thickened applesauce'}),
      enrichMed({name:'Atorvastatin',dose:'40 mg',route:'PO (crushed)',scheduledTime:'2000',indication:'CVA secondary prevention',icd10:'I63.50',frequency:'Daily QHS',specialInstructions:'CRUSH and mix in thickened applesauce'}),
      enrichMed({name:'Amlodipine',dose:'5 mg',route:'PO (crushed)',scheduledTime:'0800',indication:'Hypertension',icd10:'I10',frequency:'Daily',specialInstructions:'CRUSH and mix in thickened applesauce'}),
      enrichMed({name:'Sertraline',dose:'50 mg',route:'PO (crushed)',scheduledTime:'0800',indication:'Depression',icd10:'F32.9',frequency:'Daily',specialInstructions:'CRUSH and mix in thickened applesauce'}),
      enrichMed({name:'Baclofen',dose:'10 mg',route:'PO (crushed)',scheduledTime:'0800',indication:'Spasticity (post-CVA)',icd10:'G83.90',frequency:'TID',specialInstructions:'CRUSH and mix in thickened applesauce'}),
      enrichMed({name:'Baclofen',dose:'10 mg',route:'PO (crushed)',scheduledTime:'1400',indication:'Spasticity (post-CVA)',icd10:'G83.90',frequency:'TID',specialInstructions:'CRUSH and mix in thickened applesauce'}),
      enrichMed({name:'Baclofen',dose:'10 mg',route:'PO (crushed)',scheduledTime:'2000',indication:'Spasticity (post-CVA)',icd10:'G83.90',frequency:'TID',specialInstructions:'CRUSH and mix in thickened applesauce'}),
    ],
    prnMedications:[
      enrichMed({name:'Acetaminophen',dose:'650 mg (crushed)',route:'PO',indication:'Pain',icd10:'R52',maxFrequency:'q6h PRN, max 3g/day',slidingScale:false}),
      enrichMed({name:'Bisacodyl',dose:'10 mg suppository',route:'PR',indication:'Constipation (> 3 days)',icd10:'K59.00',maxFrequency:'Daily PRN',slidingScale:false}),
    ],
    treatments:['tx17','tx04','tx07','tx06'],
  },
  {
    id:'p114', name:'Washington, Earl', firstName:'Earl', lastName:'Washington', room:'South 114', dob:'1933-06-28', age:92, gender:'Male', ethnicity:'African-American',
    codeStatus:'Comfort Care', weight:'48 kg', height:'170 cm', physician:'Arnold Johnson', attending:'Dr. A. Johnson MD', diet:'Puréed / Honey-Thick Liquid (comfort only)',
    primaryDx:"Dementia – Alzheimer's (Severe), Comfort Care, Pressure Injury",
    diagnoses:["Dementia – Alzheimer's Type, Severe (G30.1)","Dysphagia – Honey-thick (R13.10)","Malnutrition (E43)","Pressure Injury – Stage II Sacrum (L89.152)"],
    specialInstructions:'COMFORT CARE ONLY. No hospitalizations, labs, or invasive interventions per family directive. Pain and comfort are the only clinical priorities. Morphine: do NOT hold regardless of respiratory rate. Family: Son Earl Jr. (555-0311) – notify for any change in status.',
    allergies:[],
    precautions:{swallow:true,fallRisk:false,isolation:null},
    vitals:{bp:'105/62',hr:'96',temp:'99.4°F',resp:'22',spo2:'94%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Morphine Concentrate',dose:'5 mg',route:'PO/SL',scheduledTime:'0800',indication:'Pain / dyspnea (comfort care)',icd10:'G89.29',frequency:'q4h scheduled',specialInstructions:'Use oral syringe. Place under tongue if not swallowing. DO NOT hold for comfort care patient',
        holdParameters:{ respMin:null, sedationMax:null, sbpMin:null, custom:['Comfort-care order – administer regardless of RR/sedation'] }}),
      enrichMed({name:'Morphine Concentrate',dose:'5 mg',route:'PO/SL',scheduledTime:'1200',indication:'Pain / dyspnea (comfort care)',icd10:'G89.29',frequency:'q4h scheduled',specialInstructions:'Use oral syringe. Place under tongue if not swallowing. DO NOT hold',
        holdParameters:{ respMin:null, sedationMax:null, sbpMin:null, custom:['Comfort-care order – administer regardless of RR/sedation'] }}),
      enrichMed({name:'Morphine Concentrate',dose:'5 mg',route:'PO/SL',scheduledTime:'1600',indication:'Pain / dyspnea (comfort care)',icd10:'G89.29',frequency:'q4h scheduled',specialInstructions:'Use oral syringe. DO NOT hold',
        holdParameters:{ respMin:null, sedationMax:null, sbpMin:null, custom:['Comfort-care order – administer regardless of RR/sedation'] }}),
      enrichMed({name:'Morphine Concentrate',dose:'5 mg',route:'PO/SL',scheduledTime:'2000',indication:'Pain / dyspnea (comfort care)',icd10:'G89.29',frequency:'q4h scheduled',specialInstructions:'Use oral syringe. DO NOT hold',
        holdParameters:{ respMin:null, sedationMax:null, sbpMin:null, custom:['Comfort-care order – administer regardless of RR/sedation'] }}),
      enrichMed({name:'Haloperidol',dose:'1 mg',route:'PO',scheduledTime:'0800',indication:'Terminal agitation / delirium',icd10:'F05',frequency:'BID',specialInstructions:'Behavioral documentation required'}),
      enrichMed({name:'Haloperidol',dose:'1 mg',route:'PO',scheduledTime:'2000',indication:'Terminal agitation / delirium',icd10:'F05',frequency:'BID',specialInstructions:'Behavioral documentation required'}),
    ],
    prnMedications:[
      enrichMed({name:'Morphine Concentrate',dose:'2.5 mg',route:'PO/SL',indication:'Breakthrough pain or dyspnea',icd10:'G89.29',maxFrequency:'q1h PRN – do NOT hold for comfort care',slidingScale:false,
        holdParameters:{ respMin:null, sedationMax:null, sbpMin:null, custom:['Comfort-care order – administer regardless of RR/sedation'] }}),
      enrichMed({name:'Lorazepam',dose:'0.5 mg',route:'SL',indication:'Agitation / distress',icd10:'F05',maxFrequency:'q4h PRN',slidingScale:false}),
      enrichMed({name:'Glycopyrrolate',dose:'0.1 mg',route:'SQ',indication:'Excessive secretions (death rattle)',icd10:'R09.89',maxFrequency:'q4h PRN',slidingScale:false}),
    ],
    treatments:['tx16','tx23','tx07','tx25'],
  },
  {
    id:'p115', name:'Reyes, Carmen', firstName:'Carmen', lastName:'Reyes', room:'West 115', dob:'1958-11-14', age:67, gender:'Female', ethnicity:'Puerto Rican',
    codeStatus:'Full Code', weight:'70 kg', height:'163 cm', physician:'Maria Reyes', attending:'Dr. M. Reyes MD', diet:'Regular / Thin Liquid',
    primaryDx:'Multiple Sclerosis (RRMS), Spasticity, Neurogenic Bladder',
    diagnoses:['Multiple Sclerosis – RRMS (G35)','Spasticity (G83.90)','Neurogenic Bladder (N31.9)','Chronic Fatigue (R53.82)','Depression (F32.9)'],
    specialInstructions:'Baclofen: do NOT stop abruptly – gradual taper required. Risk of withdrawal seizure. Foley catheter care BID – document urine appearance. Fall risk. Fatigue management: schedule activities in morning.',
    allergies:[{allergen:'Baclofen (abrupt withdrawal)',reaction:'Withdrawal seizure, severe spasticity',severity:'Severe'}],
    precautions:{swallow:false,fallRisk:true,isolation:null},
    vitals:{bp:'122/76',hr:'70',temp:'98.8°F',resp:'14',spo2:'99%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Baclofen',dose:'20 mg',route:'PO',scheduledTime:'0800',indication:'Spasticity (MS)',icd10:'G35',frequency:'TID',specialInstructions:'Do NOT stop abruptly. Taper required if discontinuing'}),
      enrichMed({name:'Baclofen',dose:'20 mg',route:'PO',scheduledTime:'1400',indication:'Spasticity (MS)',icd10:'G35',frequency:'TID',specialInstructions:'Do NOT stop abruptly'}),
      enrichMed({name:'Baclofen',dose:'20 mg',route:'PO',scheduledTime:'2000',indication:'Spasticity (MS)',icd10:'G35',frequency:'TID',specialInstructions:'Do NOT stop abruptly'}),
      enrichMed({name:'Tizanidine',dose:'4 mg',route:'PO',scheduledTime:'2000',indication:'Spasticity (bedtime)',icd10:'G35',frequency:'QHS',specialInstructions:'Monitor BP – can cause significant hypotension'}),
      enrichMed({name:'Oxybutynin',dose:'5 mg',route:'PO',scheduledTime:'0800',indication:'Neurogenic bladder',icd10:'N31.9',frequency:'BID',specialInstructions:null}),
      enrichMed({name:'Oxybutynin',dose:'5 mg',route:'PO',scheduledTime:'2000',indication:'Neurogenic bladder',icd10:'N31.9',frequency:'BID',specialInstructions:null}),
      enrichMed({name:'Amantadine',dose:'100 mg',route:'PO',scheduledTime:'0800',indication:'MS fatigue',icd10:'R53.82',frequency:'BID',specialInstructions:'Give no later than noon – may cause insomnia'}),
      enrichMed({name:'Amantadine',dose:'100 mg',route:'PO',scheduledTime:'1200',indication:'MS fatigue',icd10:'R53.82',frequency:'BID',specialInstructions:'Give no later than noon – may cause insomnia'}),
      enrichMed({name:'Fampridine',dose:'10 mg',route:'PO',scheduledTime:'0800',indication:'MS walking improvement',icd10:'G35',frequency:'BID (q12h)',specialInstructions:'Do NOT crush. Take at same times daily (q12h exactly)'}),
      enrichMed({name:'Fampridine',dose:'10 mg',route:'PO',scheduledTime:'2000',indication:'MS walking improvement',icd10:'G35',frequency:'BID (q12h)',specialInstructions:'Do NOT crush. Take exactly 12h after morning dose'}),
      enrichMed({name:'Vitamin D3',dose:'4000 IU',route:'PO',scheduledTime:'0800',indication:'MS / Vitamin D deficiency',icd10:'E55.9',frequency:'Daily',specialInstructions:null}),
    ],
    prnMedications:[
      enrichMed({name:'Diazepam',dose:'5 mg',route:'PO',indication:'Severe muscle spasm',icd10:'G83.90',maxFrequency:'q8h PRN, max 2 doses/day',slidingScale:false}),
      enrichMed({name:'Oxycodone IR',dose:'5 mg',route:'PO',indication:'Pain',icd10:'G89.29',maxFrequency:'q6h PRN',slidingScale:false}),
    ],
    treatments:['tx02','tx04','tx06','tx18'],
  },
  {
    id:'p116', name:'DeLuca, Frank', firstName:'Frank', lastName:'DeLuca', room:'West 116', dob:'1941-08-06', age:84, gender:'Male', ethnicity:'Italian-American',
    codeStatus:'Full Code', weight:'82 kg', height:'177 cm', physician:'Vincenzo Romano', attending:'Dr. V. Romano MD', diet:'Cardiac / Low Sodium (2g) / Thin Liquid',
    primaryDx:'CAD (post-CABG), DM2, Peripheral Vascular Disease',
    diagnoses:['CAD – post CABG ×3 (I25.10)','DM Type 2 (E11.9)','Peripheral Vascular Disease (I73.9)','Hypertension (I10)','Hyperlipidemia (E78.5)'],
    specialInstructions:'Dual antiplatelet therapy – do NOT hold either Aspirin or Clopidogrel without MD order. Cilostazol must be taken on empty stomach. Blood glucose monitoring AC and HS.',
    allergies:[{allergen:'Penicillin',reaction:'Anaphylaxis',severity:'Severe'},{allergen:'Simvastatin',reaction:'Myopathy / Rhabdomyolysis',severity:'Severe'}],
    precautions:{swallow:false,fallRisk:false,isolation:null},
    vitals:{bp:'136/82',hr:'66',temp:'98.0°F',resp:'16',spo2:'97%',bs:'188',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Aspirin',dose:'81 mg',route:'PO',scheduledTime:'0800',indication:'CAD / post-CABG antiplatelet',icd10:'I25.10',frequency:'Daily',specialInstructions:'Take with food. Do NOT hold without MD order'}),
      enrichMed({name:'Clopidogrel',dose:'75 mg',route:'PO',scheduledTime:'0800',indication:'CAD / post-CABG antiplatelet',icd10:'I25.10',frequency:'Daily',specialInstructions:'Do NOT hold without MD order'}),
      enrichMed({name:'Metoprolol Succinate',dose:'100 mg',route:'PO',scheduledTime:'0800',indication:'CAD / HTN / post-CABG',icd10:'I25.10',frequency:'Daily',specialInstructions:'Hold if HR < 55 or SBP < 90'}),
      enrichMed({name:'Atorvastatin',dose:'80 mg',route:'PO',scheduledTime:'2000',indication:'CAD – high-intensity statin',icd10:'I25.10',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Lisinopril',dose:'10 mg',route:'PO',scheduledTime:'0800',indication:'CAD / HTN',icd10:'I25.10',frequency:'Daily',specialInstructions:'Hold if SBP < 90'}),
      enrichMed({name:'Insulin Glargine',dose:'24 units',route:'SQ',scheduledTime:'2200',indication:'DM Type 2 – basal insulin',icd10:'E11.9',frequency:'Daily QHS',specialInstructions:'Rotate injection sites. Document site used. Check BG before giving'}),
      enrichMed({name:'Cilostazol',dose:'100 mg',route:'PO',scheduledTime:'0800',indication:'PVD – claudication',icd10:'I73.9',frequency:'BID',specialInstructions:'Take on EMPTY stomach (30 min before or 2h after meals)'}),
      enrichMed({name:'Cilostazol',dose:'100 mg',route:'PO',scheduledTime:'2000',indication:'PVD – claudication',icd10:'I73.9',frequency:'BID',specialInstructions:'Take on empty stomach'}),
      enrichMed({name:'Omeprazole',dose:'40 mg',route:'PO',scheduledTime:'0800',indication:'GI protection (dual antiplatelet)',icd10:'K21.0',frequency:'Daily',specialInstructions:'30 min before breakfast'}),
    ],
    prnMedications:[
      enrichMed({name:'Nitroglycerin SL',dose:'0.4 mg',route:'SL',indication:'Chest pain / angina',icd10:'I25.10',maxFrequency:'q5 min ×3 then CALL MD',slidingScale:false}),
      enrichMed({name:'Insulin Lispro (SS)',dose:'Per sliding scale',route:'SQ',indication:'Hyperglycemia (AC meals)',icd10:'E11.9',maxFrequency:'AC meals PRN per sliding scale',slidingScale:true,scale:SLIDING_SCALE_STANDARD}),
      enrichMed({name:'Acetaminophen',dose:'500 mg',route:'PO',indication:'Pain (avoid all NSAIDs)',icd10:'R52',maxFrequency:'q6h PRN, max 4g/day',slidingScale:false}),
    ],
    treatments:['tx05','tx13','tx04'],
  },
  {
    id:'p117', name:'Kowalczyk, Agnes', firstName:'Agnes', lastName:'Kowalczyk', room:'West 117', dob:'1936-04-17', age:89, gender:'Female', ethnicity:'Polish-American',
    codeStatus:'DNR', weight:'50 kg', height:'153 cm', physician:'Piotr Kowal', attending:'Dr. P. Kowal MD', diet:'Mechanical Soft / Thin Liquid',
    primaryDx:"Dementia (Moderate-Severe), Fall Risk, Osteoporosis, Depression",
    diagnoses:["Dementia – Mixed (Alzheimer's + Vascular, Moderate-Severe) (G30.9)","Osteoporosis (M81.0)","Major Depressive Disorder (F32.9)","History of Falls ×3 in past month"],
    specialInstructions:'HIGH FALL RISK – 3 falls in past 30 days. Bed alarm active at all times. Non-slip footwear. Side rails ×2 up at night. Hourly rounding day shift. Alendronate: weekly, Monday only, empty stomach, upright 30 min.',
    allergies:[{allergen:'Benzodiazepines',reaction:'Paradoxical agitation, Increased fall risk',severity:'Moderate'}],
    precautions:{swallow:false,fallRisk:true,isolation:null},
    vitals:{bp:'130/80',hr:'72',temp:'98.2°F',resp:'16',spo2:'96%',bs:'—',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Donepezil',dose:'5 mg',route:'PO',scheduledTime:'2000',indication:'Dementia',icd10:'G30.9',frequency:'Daily QHS',specialInstructions:null}),
      enrichMed({name:'Memantine',dose:'5 mg',route:'PO',scheduledTime:'0800',indication:'Dementia',icd10:'G30.9',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Sertraline',dose:'25 mg',route:'PO',scheduledTime:'0800',indication:'Depression',icd10:'F32.9',frequency:'Daily',specialInstructions:'Take with food'}),
      enrichMed({name:'Alendronate',dose:'70 mg',route:'PO',scheduledTime:'0700',indication:'Osteoporosis',icd10:'M81.0',frequency:'Weekly (Monday)',specialInstructions:'WEEKLY – Monday only. Empty stomach. Remain UPRIGHT minimum 30 min. Do not lie down'}),
      enrichMed({name:'Calcium + Vitamin D3',dose:'1250 mg',route:'PO',scheduledTime:'0800',indication:'Osteoporosis',icd10:'M81.0',frequency:'BID',specialInstructions:'Take with food'}),
      enrichMed({name:'Calcium + Vitamin D3',dose:'1250 mg',route:'PO',scheduledTime:'2000',indication:'Osteoporosis',icd10:'M81.0',frequency:'BID',specialInstructions:'Take with food'}),
      enrichMed({name:'Acetaminophen',dose:'325 mg',route:'PO',scheduledTime:'0800',indication:'Arthritis pain',icd10:'M15.9',frequency:'TID',specialInstructions:null}),
      enrichMed({name:'Acetaminophen',dose:'325 mg',route:'PO',scheduledTime:'1400',indication:'Arthritis pain',icd10:'M15.9',frequency:'TID',specialInstructions:null}),
      enrichMed({name:'Acetaminophen',dose:'325 mg',route:'PO',scheduledTime:'2000',indication:'Arthritis pain',icd10:'M15.9',frequency:'TID',specialInstructions:null}),
    ],
    prnMedications:[
      enrichMed({name:'Melatonin',dose:'3 mg',route:'PO',indication:'Sleep',icd10:'G47.00',maxFrequency:'QHS PRN',slidingScale:false}),
      enrichMed({name:'Quetiapine',dose:'12.5 mg',route:'PO',indication:'Agitation (non-benzo alternative)',icd10:'F41.9',maxFrequency:'QHS PRN, max 25 mg/day',slidingScale:false}),
    ],
    treatments:['tx18','tx04','tx07'],
  },
  {
    id:'p118', name:'Kim, David', firstName:'David', lastName:'Kim', room:'West 118', dob:'1952-12-09', age:73, gender:'Male', ethnicity:'Korean-American',
    codeStatus:'Full Code', weight:'70 kg', height:'170 cm', physician:'Jennifer Park', attending:'Dr. J. Park MD', diet:'Renal / Low Potassium / Low Phosphorus / 1L Fluid/day',
    primaryDx:'ESRD on Hemodialysis (M/W/F), HTN, Anemia of CKD',
    diagnoses:['ESRD on Hemodialysis – Mon/Wed/Fri (N18.6)','Hypertension (I10)','Anemia of CKD (D63.1)','Secondary Hyperparathyroidism (E21.1)','DM Type 2 (E11.9)'],
    specialInstructions:'DIALYSIS DAYS (Mon/Wed/Fri): NPO 1h before transport. Hold morning meds until after HD session. Assess AV fistula (right forearm): NO BP, NO venipuncture, NO IV in right arm. Fluid restriction 1L/day.',
    allergies:[{allergen:'NSAIDs',reaction:'Residual renal function loss',severity:'Severe'},{allergen:'ACE Inhibitors',reaction:'Hyperkalemia risk in ESRD',severity:'Moderate'}],
    precautions:{swallow:false,fallRisk:false,isolation:null},
    vitals:{bp:'158/96',hr:'78',temp:'98.4°F',resp:'16',spo2:'97%',bs:'204',recordedAt:'06:30'},
    medications:[
      enrichMed({name:'Amlodipine',dose:'10 mg',route:'PO',scheduledTime:'0800',indication:'Hypertension (ESRD-safe)',icd10:'I10',frequency:'Daily',specialInstructions:'Hold on dialysis days until after HD session'}),
      enrichMed({name:'Carvedilol',dose:'12.5 mg',route:'PO',scheduledTime:'0800',indication:'HTN / cardiac protection',icd10:'I10',frequency:'BID',specialInstructions:'Take with food. Hold if HR < 55. Hold on HD days until after dialysis'}),
      enrichMed({name:'Carvedilol',dose:'12.5 mg',route:'PO',scheduledTime:'2000',indication:'HTN / cardiac protection',icd10:'I10',frequency:'BID',specialInstructions:'Take with food. Hold if HR < 55'}),
      enrichMed({name:'Sevelamer Carbonate',dose:'1600 mg',route:'PO',scheduledTime:'0800',indication:'Hyperphosphatemia',icd10:'E83.39',frequency:'TID with meals',specialInstructions:'Give WITH MEALS. Do not crush'}),
      enrichMed({name:'Sevelamer Carbonate',dose:'1600 mg',route:'PO',scheduledTime:'1200',indication:'Hyperphosphatemia',icd10:'E83.39',frequency:'TID with meals',specialInstructions:'Give WITH MEALS. Do not crush'}),
      enrichMed({name:'Sevelamer Carbonate',dose:'1600 mg',route:'PO',scheduledTime:'1800',indication:'Hyperphosphatemia',icd10:'E83.39',frequency:'TID with meals',specialInstructions:'Give WITH MEALS. Do not crush'}),
      enrichMed({name:'Calcitriol',dose:'0.25 mcg',route:'PO',scheduledTime:'0800',indication:'Secondary hyperparathyroidism',icd10:'E21.1',frequency:'Daily',specialInstructions:null}),
      enrichMed({name:'Sodium Bicarbonate',dose:'650 mg',route:'PO',scheduledTime:'0800',indication:'Metabolic acidosis (CKD)',icd10:'N18.6',frequency:'BID',specialInstructions:null}),
      enrichMed({name:'Sodium Bicarbonate',dose:'650 mg',route:'PO',scheduledTime:'2000',indication:'Metabolic acidosis (CKD)',icd10:'N18.6',frequency:'BID',specialInstructions:null}),
    ],
    prnMedications:[
      enrichMed({name:'Prochlorperazine',dose:'10 mg',route:'PO',indication:'Nausea (post-dialysis)',icd10:'R11.0',maxFrequency:'q6h PRN',slidingScale:false}),
      enrichMed({name:'Acetaminophen',dose:'500 mg',route:'PO',indication:'Pain (avoid NSAIDs – ESRD)',icd10:'R52',maxFrequency:'q6h PRN, max 2g/day (renal caution)',slidingScale:false}),
    ],
    treatments:['tx11','tx12','tx14','tx22'],
  },
];

// ─── LABS / IMAGING / NOTES ──────────────────────────────────────────────────
// Each lab panel has typed components. The `paramKey` on a component links it
// into the hold-parameter engine: e.g. component with paramKey:'inr' will be
// pulled by getLatestLabValue() to evaluate Warfarin's inrMax rule.
//
// flag: null | 'L' | 'H' | 'CR' (critical, panic value)
// "Today" inside the demo is 2026-05-12. Recent panels are 2026-05-09 → 11.

// Compact builder helpers — keep the panel definitions readable.
function _c(name, value, unit, refLow, refHigh, opt) {
  return { name, value, unit, refLow, refHigh,
    flag: opt && opt.flag !== undefined ? opt.flag : (
      refLow != null && value < refLow ? 'L' :
      refHigh != null && value > refHigh ? 'H' : null),
    paramKey: opt && opt.paramKey || null,
    critical: !!(opt && opt.critical),
  };
}

const LABS_DB = {
  // ── p101 Margaret Chen – HTN, DM2, Osteoporosis ──────────────────────────
  p101: [
    { id:'l101a', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-10 06:15', resultedAt:'2026-05-10 08:40', status:'Final', orderingMD:'Dr. K. Nguyen MD',
      components:[
        _c('Sodium',       139,  'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',    4.1,  'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('Chloride',     102,  'mEq/L', 98, 107),
        _c('CO₂',          26,   'mEq/L', 22, 29),
        _c('BUN',          18,   'mg/dL', 7, 20),
        _c('Creatinine',   0.9,  'mg/dL', 0.6, 1.1, { paramKey:'cr' }),
        _c('eGFR',         68,   'mL/min/1.73m²', 60, 120, { paramKey:'egfr' }),
        _c('Glucose',      148,  'mg/dL', 70, 99, { paramKey:'glucose' }),
        _c('Calcium',      9.4,  'mg/dL', 8.5, 10.5, { paramKey:'ca' }),
        _c('Total Protein',7.0,  'g/dL', 6.0, 8.3),
        _c('Albumin',      3.9,  'g/dL', 3.5, 5.0),
        _c('AST',          22,   'U/L', 10, 40),
        _c('ALT',          24,   'U/L', 7, 56),
        _c('Alk Phos',     88,   'U/L', 44, 147),
        _c('Total Bili',   0.6,  'mg/dL', 0.1, 1.2),
      ],
      interpretation:'Mild fasting hyperglycemia. Renal function preserved.',
    },
    { id:'l101b', type:'HBA1C', panelName:'Hemoglobin A1c', collectedAt:'2026-05-09 06:20', resultedAt:'2026-05-09 11:15', status:'Final', orderingMD:'Dr. K. Nguyen MD',
      components:[ _c('HbA1c', 7.1, '%', 4.0, 5.6, { paramKey:'a1c' }) ],
      interpretation:'Above goal (<7%). Reinforce dietary education; continue Metformin.' },
    { id:'l101c', type:'LIPID', panelName:'Lipid Panel', collectedAt:'2026-05-09 06:20', resultedAt:'2026-05-09 11:30', status:'Final', orderingMD:'Dr. K. Nguyen MD',
      components:[
        _c('Total Cholesterol', 184, 'mg/dL', 0, 200),
        _c('LDL',                98, 'mg/dL', 0, 100),
        _c('HDL',                52, 'mg/dL', 40, 100),
        _c('Triglycerides',     142, 'mg/dL', 0, 150),
      ],
      interpretation:'LDL at goal on Atorvastatin 20 mg.' },
  ],

  // ── p102 Roberto Gutierrez – CHF, AFib, CKD3 ─────────────────────────────
  p102: [
    { id:'l102a', type:'CBC', panelName:'Complete Blood Count w/ Differential', collectedAt:'2026-05-11 06:10', resultedAt:'2026-05-11 08:25', status:'Final', orderingMD:'Dr. R. Martinez MD',
      components:[
        _c('WBC',         7.8, 'K/µL', 4.5, 11.0),
        _c('RBC',         3.9, 'M/µL', 4.2, 5.9, { paramKey:'rbc' }),
        _c('Hemoglobin',  11.2,'g/dL', 13.5, 17.5, { paramKey:'hgb' }),
        _c('Hematocrit',  34.0,'%',    41, 53,    { paramKey:'hct' }),
        _c('MCV',         88,  'fL',   80, 100),
        _c('Platelets',   215, 'K/µL', 150, 400,  { paramKey:'plt' }),
        _c('RDW',         14.2,'%',    11.5, 14.5),
        _c('Neutrophils', 4.8, 'K/µL', 2.0, 7.0),
        _c('Lymphocytes', 2.1, 'K/µL', 1.0, 4.8),
      ],
      interpretation:'Normocytic anemia consistent with CKD/anemia of chronic disease.' },
    { id:'l102b', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-11 06:10', resultedAt:'2026-05-11 08:35', status:'Final', orderingMD:'Dr. R. Martinez MD',
      components:[
        _c('Sodium',     134, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  4.4, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('Chloride',   101, 'mEq/L', 98, 107),
        _c('CO₂',        24,  'mEq/L', 22, 29),
        _c('BUN',        42,  'mg/dL', 7, 20),
        _c('Creatinine', 1.8, 'mg/dL', 0.7, 1.3, { paramKey:'cr' }),
        _c('eGFR',       38,  'mL/min/1.73m²', 60, 120, { paramKey:'egfr' }),
        _c('Glucose',    102, 'mg/dL', 70, 99,   { paramKey:'glucose' }),
        _c('Calcium',    8.9, 'mg/dL', 8.5, 10.5,{ paramKey:'ca' }),
        _c('Magnesium',  2.0, 'mg/dL', 1.7, 2.2, { paramKey:'mg' }),
      ],
      interpretation:'CKD Stage 3b. Mild hyponatremia – likely dilutional from CHF. Continue fluid restriction.' },
    { id:'l102c', type:'COAG', panelName:'PT / INR', collectedAt:'2026-05-11 06:10', resultedAt:'2026-05-11 08:50', status:'Final', orderingMD:'Dr. R. Martinez MD',
      components:[
        _c('PT',  19.2, 'sec', 11, 13.5),
        _c('INR', 2.4,  '',    2.0, 3.0, { paramKey:'inr' }),
      ],
      interpretation:'INR therapeutic for AFib (goal 2.0–3.0). No dose change.' },
    { id:'l102d', type:'BNP', panelName:'B-Type Natriuretic Peptide', collectedAt:'2026-05-11 06:10', resultedAt:'2026-05-11 09:05', status:'Final', orderingMD:'Dr. R. Martinez MD',
      components:[ _c('BNP', 612, 'pg/mL', 0, 100, { paramKey:'bnp' }) ],
      interpretation:'Elevated – consistent with decompensated CHF. Continue diuresis and recheck after 5 lb loss.' },
  ],

  // ── p103 Dorothy Williams – Dementia, Comfort Care ───────────────────────
  p103: [
    { id:'l103a', type:'BMP', panelName:'Basic Metabolic Panel', collectedAt:'2026-05-09 06:00', resultedAt:'2026-05-09 09:15', status:'Final', orderingMD:'Dr. A. Johnson MD',
      components:[
        _c('Sodium',     141, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  4.0, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('BUN',        16,  'mg/dL', 7, 20),
        _c('Creatinine', 1.0, 'mg/dL', 0.6, 1.1, { paramKey:'cr' }),
        _c('eGFR',       62,  'mL/min/1.73m²', 60, 120, { paramKey:'egfr' }),
        _c('Glucose',    96,  'mg/dL', 70, 99,   { paramKey:'glucose' }),
        _c('Calcium',    9.2, 'mg/dL', 8.5, 10.5,{ paramKey:'ca' }),
      ],
      interpretation:'Stable. Per comfort-care plan, no further routine bloodwork unless symptom-directed.' },
  ],

  // ── p104 Harold Kowalski – COPD, Parkinson's ─────────────────────────────
  p104: [
    { id:'l104a', type:'CBC', panelName:'Complete Blood Count', collectedAt:'2026-05-10 06:20', resultedAt:'2026-05-10 08:55', status:'Final', orderingMD:'Dr. P. Kowal MD',
      components:[
        _c('WBC',         9.4, 'K/µL', 4.5, 11.0),
        _c('Hemoglobin',  15.8,'g/dL', 13.5, 17.5, { paramKey:'hgb' }),
        _c('Hematocrit',  47.2,'%',    41, 53,     { paramKey:'hct' }),
        _c('Platelets',   244, 'K/µL', 150, 400,   { paramKey:'plt' }),
      ],
      interpretation:'Hgb at upper-normal – chronic hypoxic polycythemia from COPD. Continue O₂.' },
    { id:'l104b', type:'ABG', panelName:'Arterial Blood Gas (room air)', collectedAt:'2026-05-10 14:30', resultedAt:'2026-05-10 14:48', status:'Final', orderingMD:'Dr. P. Kowal MD',
      components:[
        _c('pH',    7.36, '',     7.35, 7.45),
        _c('pCO₂',  52,   'mmHg', 35, 45),
        _c('pO₂',   62,   'mmHg', 80, 100),
        _c('HCO₃⁻', 28,   'mEq/L',22, 26),
        _c('SaO₂',  91,   '%',    95, 100, { paramKey:'spo2' }),
      ],
      interpretation:'Compensated respiratory acidosis with hypoxemia. Consistent with COPD baseline.' },
  ],

  // ── p105 Priya Patel – CVA, Dysphagia, DM2 ───────────────────────────────
  p105: [
    { id:'l105a', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-10 06:25', resultedAt:'2026-05-10 09:00', status:'Final', orderingMD:'Dr. S. Patel MD',
      components:[
        _c('Sodium',     136, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  4.0, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('BUN',        14,  'mg/dL', 7, 20),
        _c('Creatinine', 0.8, 'mg/dL', 0.6, 1.1, { paramKey:'cr' }),
        _c('eGFR',       82,  'mL/min/1.73m²', 60, 120, { paramKey:'egfr' }),
        _c('Glucose',    176, 'mg/dL', 70, 99,   { paramKey:'glucose' }),
      ],
      interpretation:'Elevated glucose – correlate with sliding-scale insulin coverage.' },
    { id:'l105b', type:'HBA1C', panelName:'Hemoglobin A1c', collectedAt:'2026-05-09 06:30', resultedAt:'2026-05-09 12:05', status:'Final', orderingMD:'Dr. S. Patel MD',
      components:[ _c('HbA1c', 8.2, '%', 4.0, 5.6, { paramKey:'a1c' }) ],
      interpretation:'Suboptimal control. Consider basal-insulin titration after stroke recovery.' },
    { id:'l105c', type:'LIPID', panelName:'Lipid Panel', collectedAt:'2026-05-09 06:30', resultedAt:'2026-05-09 12:20', status:'Final', orderingMD:'Dr. S. Patel MD',
      components:[
        _c('Total Cholesterol', 208, 'mg/dL', 0, 200),
        _c('LDL',                118,'mg/dL', 0, 100),
        _c('HDL',                42, 'mg/dL', 40, 100),
        _c('Triglycerides',     162, 'mg/dL', 0, 150),
      ],
      interpretation:'LDL above secondary-prevention goal (<70). Atorvastatin 40 mg already prescribed.' },
  ],

  // ── p106 James O'Brien – CKD4, Gout, Anemia of CKD ──────────────────────
  p106: [
    { id:'l106a', type:'CBC', panelName:'Complete Blood Count', collectedAt:'2026-05-10 06:00', resultedAt:'2026-05-10 08:30', status:'Final', orderingMD:'Dr. C. Murphy MD',
      components:[
        _c('WBC',         6.2, 'K/µL', 4.5, 11.0),
        _c('Hemoglobin',  9.4, 'g/dL', 13.5, 17.5, { paramKey:'hgb' }),
        _c('Hematocrit',  28.6,'%',    41, 53,     { paramKey:'hct' }),
        _c('MCV',         84,  'fL',   80, 100),
        _c('Platelets',   192, 'K/µL', 150, 400,   { paramKey:'plt' }),
        _c('RDW',         16.8,'%',    11.5, 14.5),
      ],
      interpretation:'Normocytic anemia of CKD. Continue Epoetin Alfa M/W/F; recheck Hgb in 2 weeks.' },
    { id:'l106b', type:'CMP', panelName:'Comprehensive Metabolic Panel + Phos', collectedAt:'2026-05-10 06:00', resultedAt:'2026-05-10 08:45', status:'Final', orderingMD:'Dr. C. Murphy MD',
      components:[
        _c('Sodium',     138, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  5.0, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('Chloride',   104, 'mEq/L', 98, 107),
        _c('CO₂',        20,  'mEq/L', 22, 29),
        _c('BUN',        62,  'mg/dL', 7, 20),
        _c('Creatinine', 2.6, 'mg/dL', 0.7, 1.3, { paramKey:'cr' }),
        _c('eGFR',       18,  'mL/min/1.73m²', 60, 120, { paramKey:'egfr', critical:true }),
        _c('Glucose',    98,  'mg/dL', 70, 99,   { paramKey:'glucose' }),
        _c('Calcium',    8.2, 'mg/dL', 8.5, 10.5,{ paramKey:'ca' }),
        _c('Phosphate',  5.8, 'mg/dL', 2.5, 4.5, { paramKey:'phos' }),
        _c('Uric Acid',  8.4, 'mg/dL', 3.4, 7.0),
      ],
      interpretation:'CKD Stage 4. Hyperphosphatemia – continue Sevelamer with meals. K+ at upper limit – avoid ACEi.' },
  ],

  // ── p107 Rosa Mendez – Post-op Hip, DM2 ──────────────────────────────────
  p107: [
    { id:'l107a', type:'CBC', panelName:'Complete Blood Count (post-op Day 5)', collectedAt:'2026-05-11 06:15', resultedAt:'2026-05-11 08:30', status:'Final', orderingMD:'Dr. L. Hernandez MD',
      components:[
        _c('WBC',         10.8,'K/µL', 4.5, 11.0),
        _c('Hemoglobin',  10.6,'g/dL', 12.0, 15.5, { paramKey:'hgb' }),
        _c('Hematocrit',  31.8,'%',    36, 46,     { paramKey:'hct' }),
        _c('Platelets',   268, 'K/µL', 150, 400,   { paramKey:'plt' }),
      ],
      interpretation:'Mild post-op anemia (acceptable, no transfusion). WBC at upper limit – monitor wound for infection.' },
    { id:'l107b', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-11 06:15', resultedAt:'2026-05-11 08:45', status:'Final', orderingMD:'Dr. L. Hernandez MD',
      components:[
        _c('Sodium',     137, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  3.9, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('BUN',        18,  'mg/dL', 7, 20),
        _c('Creatinine', 0.9, 'mg/dL', 0.6, 1.1, { paramKey:'cr' }),
        _c('eGFR',       74,  'mL/min/1.73m²', 60, 120, { paramKey:'egfr' }),
        _c('Glucose',    192, 'mg/dL', 70, 99,   { paramKey:'glucose' }),
      ],
      interpretation:'Persistent hyperglycemia – stress response and missed Metformin dose pre-op. Sliding scale active.' },
  ],

  // ── p108 William Johnson – CHF, CAD, Vascular Dementia ──────────────────
  p108: [
    { id:'l108a', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-10 06:10', resultedAt:'2026-05-10 08:35', status:'Final', orderingMD:'Dr. A. Johnson MD',
      components:[
        _c('Sodium',     135, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  3.6, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('BUN',        28,  'mg/dL', 7, 20),
        _c('Creatinine', 1.2, 'mg/dL', 0.7, 1.3, { paramKey:'cr' }),
        _c('eGFR',       58,  'mL/min/1.73m²', 60, 120, { paramKey:'egfr' }),
        _c('Glucose',    104, 'mg/dL', 70, 99,   { paramKey:'glucose' }),
        _c('Magnesium',  1.9, 'mg/dL', 1.7, 2.2, { paramKey:'mg' }),
      ],
      interpretation:'Borderline pre-renal azotemia from diuresis. K+ at low-normal – continue oral KCl if dose increased.' },
    { id:'l108b', type:'BNP', panelName:'B-Type Natriuretic Peptide', collectedAt:'2026-05-10 06:10', resultedAt:'2026-05-10 09:00', status:'Final', orderingMD:'Dr. A. Johnson MD',
      components:[ _c('BNP', 480, 'pg/mL', 0, 100, { paramKey:'bnp' }) ],
      interpretation:'Elevated; trending down from 720 last month. Continue current regimen.' },
  ],

  // ── p109 Helen Nakamura – Parkinson's, Anxiety, Hypothyroid ─────────────
  p109: [
    { id:'l109a', type:'TFT', panelName:'Thyroid Function Panel', collectedAt:'2026-05-09 06:30', resultedAt:'2026-05-09 12:30', status:'Final', orderingMD:'Dr. M. Tanaka MD',
      components:[
        _c('TSH',     1.8, 'mIU/L', 0.4, 4.0, { paramKey:'tsh' }),
        _c('Free T4', 1.2, 'ng/dL', 0.8, 1.8),
      ],
      interpretation:'Euthyroid on current Levothyroxine 75 mcg. Continue dose.' },
    { id:'l109b', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-09 06:30', resultedAt:'2026-05-09 09:20', status:'Final', orderingMD:'Dr. M. Tanaka MD',
      components:[
        _c('Sodium',     140, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  4.2, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('Creatinine', 0.7, 'mg/dL', 0.6, 1.1, { paramKey:'cr' }),
        _c('eGFR',       86,  'mL/min/1.73m²', 60, 120, { paramKey:'egfr' }),
        _c('Glucose',    94,  'mg/dL', 70, 99,   { paramKey:'glucose' }),
        _c('Calcium',    9.6, 'mg/dL', 8.5, 10.5,{ paramKey:'ca' }),
      ],
      interpretation:'Within normal limits.' },
  ],

  // ── p110 Thomas Burke – NSCLC Stage IV, Comfort Care ────────────────────
  p110: [
    { id:'l110a', type:'CBC', panelName:'Complete Blood Count', collectedAt:'2026-05-08 07:00', resultedAt:'2026-05-08 09:15', status:'Final', orderingMD:"Dr. F. O'Sullivan MD",
      components:[
        _c('WBC',         13.6,'K/µL', 4.5, 11.0),
        _c('Hemoglobin',  10.1,'g/dL', 13.5, 17.5, { paramKey:'hgb' }),
        _c('Hematocrit',  30.4,'%',    41, 53,     { paramKey:'hct' }),
        _c('Platelets',   178, 'K/µL', 150, 400,   { paramKey:'plt' }),
      ],
      interpretation:'Mild leukocytosis – paraneoplastic. Anemia of chronic disease. No transfusion per goals of care.' },
    { id:'l110b', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-08 07:00', resultedAt:'2026-05-08 09:30', status:'Final', orderingMD:"Dr. F. O'Sullivan MD",
      components:[
        _c('Sodium',     132, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  4.6, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('Calcium',    10.8,'mg/dL', 8.5, 10.5,{ paramKey:'ca' }),
        _c('Albumin',    2.8, 'g/dL',  3.5, 5.0),
        _c('Glucose',    108, 'mg/dL', 70, 99,   { paramKey:'glucose' }),
      ],
      interpretation:'Hypercalcemia of malignancy + hyponatremia (SIADH). Treat symptoms per comfort plan.' },
  ],

  // ── p111 Mei-Ling Ho – Schizophrenia, DM2, HTN ──────────────────────────
  p111: [
    { id:'l111a', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-09 06:45', resultedAt:'2026-05-09 09:00', status:'Final', orderingMD:'Dr. W. Chen MD',
      components:[
        _c('Sodium',     141, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  4.3, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('Creatinine', 0.9, 'mg/dL', 0.6, 1.1, { paramKey:'cr' }),
        _c('eGFR',       74,  'mL/min/1.73m²', 60, 120, { paramKey:'egfr' }),
        _c('Glucose',    178, 'mg/dL', 70, 99,   { paramKey:'glucose' }),
        _c('ALT',        62,  'U/L',   7, 56),
      ],
      interpretation:'Hepatic steatosis suspected (mild ALT elevation, atypical antipsychotic). Recheck in 3 months.' },
    { id:'l111b', type:'HBA1C', panelName:'Hemoglobin A1c', collectedAt:'2026-05-09 06:45', resultedAt:'2026-05-09 13:00', status:'Final', orderingMD:'Dr. W. Chen MD',
      components:[ _c('HbA1c', 7.8, '%', 4.0, 5.6, { paramKey:'a1c' }) ],
      interpretation:'Goal <7.5% (metabolic monitoring on atypical antipsychotic). Continue Metformin.' },
    { id:'l111c', type:'LIPID', panelName:'Lipid Panel (Antipsychotic Monitoring)', collectedAt:'2026-05-09 06:45', resultedAt:'2026-05-09 13:10', status:'Final', orderingMD:'Dr. W. Chen MD',
      components:[
        _c('Total Cholesterol', 234, 'mg/dL', 0, 200),
        _c('LDL',                146,'mg/dL', 0, 100),
        _c('HDL',                38, 'mg/dL', 40, 100),
        _c('Triglycerides',     220, 'mg/dL', 0, 150),
      ],
      interpretation:'Mixed dyslipidemia, common with Quetiapine. Continue Atorvastatin 20 mg.' },
  ],

  // ── p112 George Okafor – Sickle Cell Disease ────────────────────────────
  p112: [
    { id:'l112a', type:'CBC', panelName:'Complete Blood Count w/ Differential', collectedAt:'2026-05-11 06:00', resultedAt:'2026-05-11 08:20', status:'Final', orderingMD:'Dr. E. Obi MD',
      components:[
        _c('WBC',         11.8,'K/µL', 4.5, 11.0),
        _c('RBC',         3.1, 'M/µL', 4.7, 6.1, { paramKey:'rbc' }),
        _c('Hemoglobin',  8.6, 'g/dL', 13.5, 17.5, { paramKey:'hgb' }),
        _c('Hematocrit',  26.0,'%',    41, 53,     { paramKey:'hct' }),
        _c('MCV',         84,  'fL',   80, 100),
        _c('Platelets',   428, 'K/µL', 150, 400,   { paramKey:'plt' }),
        _c('Reticulocyte',8.2, '%',    0.5, 1.5),
      ],
      interpretation:'Chronic hemolytic anemia from SCD. Reticulocytosis appropriate. No acute crisis.' },
    { id:'l112b', type:'HEMOLYSIS', panelName:'Hemolysis Panel', collectedAt:'2026-05-11 06:00', resultedAt:'2026-05-11 09:10', status:'Final', orderingMD:'Dr. E. Obi MD',
      components:[
        _c('LDH',         412, 'U/L', 140, 280),
        _c('Total Bili',  2.6, 'mg/dL', 0.1, 1.2),
        _c('Haptoglobin', 18,  'mg/dL', 30, 200),
      ],
      interpretation:'Chronic intravascular hemolysis – baseline for SCD.' },
  ],

  // ── p113 Svetlana Petrov – CVA R MCA, Dysphagia ─────────────────────────
  p113: [
    { id:'l113a', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-10 06:30', resultedAt:'2026-05-10 09:10', status:'Final', orderingMD:'Dr. I. Volkov MD',
      components:[
        _c('Sodium',     138, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  4.1, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('Creatinine', 0.8, 'mg/dL', 0.6, 1.1, { paramKey:'cr' }),
        _c('eGFR',       78,  'mL/min/1.73m²', 60, 120, { paramKey:'egfr' }),
        _c('Glucose',    98,  'mg/dL', 70, 99,   { paramKey:'glucose' }),
      ],
      interpretation:'Within normal limits.' },
    { id:'l113b', type:'LIPID', panelName:'Lipid Panel', collectedAt:'2026-05-10 06:30', resultedAt:'2026-05-10 13:00', status:'Final', orderingMD:'Dr. I. Volkov MD',
      components:[
        _c('Total Cholesterol', 174, 'mg/dL', 0, 200),
        _c('LDL',                82, 'mg/dL', 0, 100),
        _c('HDL',                54, 'mg/dL', 50, 100),
        _c('Triglycerides',     128, 'mg/dL', 0, 150),
      ],
      interpretation:'Goal LDL <70 (secondary prevention). Already on Atorvastatin 40 mg; consider PCSK9 if intolerant.' },
  ],

  // ── p114 Earl Washington – Severe Dementia, Comfort Care ────────────────
  p114: [
    { id:'l114a', type:'BMP', panelName:'Basic Metabolic Panel (per comfort plan)', collectedAt:'2026-05-06 07:00', resultedAt:'2026-05-06 09:20', status:'Final', orderingMD:'Dr. A. Johnson MD',
      components:[
        _c('Sodium',     146, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  4.4, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('BUN',        38,  'mg/dL', 7, 20),
        _c('Creatinine', 1.3, 'mg/dL', 0.7, 1.3, { paramKey:'cr' }),
        _c('Glucose',    104, 'mg/dL', 70, 99,   { paramKey:'glucose' }),
      ],
      interpretation:'Pre-renal picture from reduced PO intake. Per family directive, no IV hydration – continue mouth care.' },
  ],

  // ── p115 Carmen Reyes – MS, Neurogenic Bladder ──────────────────────────
  p115: [
    { id:'l115a', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-09 06:50', resultedAt:'2026-05-09 09:30', status:'Final', orderingMD:'Dr. M. Reyes MD',
      components:[
        _c('Sodium',     140, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  4.2, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('Creatinine', 0.8, 'mg/dL', 0.6, 1.1, { paramKey:'cr' }),
        _c('eGFR',       84,  'mL/min/1.73m²', 60, 120, { paramKey:'egfr' }),
        _c('Glucose',    92,  'mg/dL', 70, 99,   { paramKey:'glucose' }),
        _c('Vitamin D',  22,  'ng/mL', 30, 100),
      ],
      interpretation:'Vitamin D insufficiency – continue 4000 IU daily. Otherwise WNL.' },
    { id:'l115b', type:'UA', panelName:'Urinalysis (Foley)', collectedAt:'2026-05-11 06:00', resultedAt:'2026-05-11 08:15', status:'Final', orderingMD:'Dr. M. Reyes MD',
      components:[
        _c('Color', 'Yellow',  '', null, null, { flag:null }),
        _c('Clarity', 'Clear', '', null, null, { flag:null }),
        _c('Specific Gravity', 1.015, '', 1.005, 1.030),
        _c('pH', 6.0, '', 4.5, 8.0),
        _c('Leukocyte Esterase', 'Negative', '', null, null, { flag:null }),
        _c('Nitrites', 'Negative', '', null, null, { flag:null }),
        _c('Bacteria', 'None', '', null, null, { flag:null }),
      ],
      interpretation:'No UTI. Continue routine foley care q-shift.' },
  ],

  // ── p116 Frank DeLuca – CAD post-CABG, DM2, PVD ─────────────────────────
  p116: [
    { id:'l116a', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-09 06:35', resultedAt:'2026-05-09 09:25', status:'Final', orderingMD:'Dr. V. Romano MD',
      components:[
        _c('Sodium',     139, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  4.5, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('BUN',        22,  'mg/dL', 7, 20),
        _c('Creatinine', 1.1, 'mg/dL', 0.7, 1.3, { paramKey:'cr' }),
        _c('eGFR',       64,  'mL/min/1.73m²', 60, 120, { paramKey:'egfr' }),
        _c('Glucose',    198, 'mg/dL', 70, 99,   { paramKey:'glucose' }),
        _c('ALT',        38,  'U/L',   7, 56),
      ],
      interpretation:'Diabetic with mild renal insufficiency. AST/ALT WNL on Atorvastatin 80 mg.' },
    { id:'l116b', type:'HBA1C', panelName:'Hemoglobin A1c', collectedAt:'2026-05-09 06:35', resultedAt:'2026-05-09 13:30', status:'Final', orderingMD:'Dr. V. Romano MD',
      components:[ _c('HbA1c', 7.4, '%', 4.0, 5.6, { paramKey:'a1c' }) ],
      interpretation:'Goal <7%. Insulin Glargine 24 units titrated to fasting BG 110–140.' },
    { id:'l116c', type:'LIPID', panelName:'Lipid Panel (Post-CABG)', collectedAt:'2026-05-09 06:35', resultedAt:'2026-05-09 13:40', status:'Final', orderingMD:'Dr. V. Romano MD',
      components:[
        _c('Total Cholesterol', 142, 'mg/dL', 0, 200),
        _c('LDL',                62, 'mg/dL', 0, 70),
        _c('HDL',                44, 'mg/dL', 40, 100),
        _c('Triglycerides',     176, 'mg/dL', 0, 150),
      ],
      interpretation:'LDL at secondary-prevention goal. Continue high-intensity Atorvastatin.' },
  ],

  // ── p117 Agnes Kowalczyk – Dementia, Osteoporosis, Falls ────────────────
  p117: [
    { id:'l117a', type:'CMP', panelName:'Comprehensive Metabolic Panel', collectedAt:'2026-05-09 06:55', resultedAt:'2026-05-09 09:40', status:'Final', orderingMD:'Dr. P. Kowal MD',
      components:[
        _c('Sodium',     139, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  4.1, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('Calcium',    9.0, 'mg/dL', 8.5, 10.5,{ paramKey:'ca' }),
        _c('Vitamin D',  18,  'ng/mL', 30, 100),
        _c('Creatinine', 0.9, 'mg/dL', 0.6, 1.1, { paramKey:'cr' }),
      ],
      interpretation:'Vitamin D deficient – consider escalating supplementation.' },
  ],

  // ── p118 David Kim – ESRD on Hemodialysis, DM2 ──────────────────────────
  p118: [
    { id:'l118a', type:'CMP', panelName:'Pre-Dialysis Comprehensive Metabolic Panel + Phos/Mg', collectedAt:'2026-05-11 05:45', resultedAt:'2026-05-11 07:55', status:'Final', orderingMD:'Dr. J. Park MD',
      components:[
        _c('Sodium',     136, 'mEq/L', 135, 145, { paramKey:'na' }),
        _c('Potassium',  5.4, 'mEq/L', 3.5, 5.0, { paramKey:'k' }),
        _c('Chloride',   100, 'mEq/L', 98, 107),
        _c('CO₂',        18,  'mEq/L', 22, 29),
        _c('BUN',        78,  'mg/dL', 7, 20),
        _c('Creatinine', 8.4, 'mg/dL', 0.7, 1.3, { paramKey:'cr' }),
        _c('eGFR',       8,   'mL/min/1.73m²', 60, 120, { paramKey:'egfr', critical:true }),
        _c('Glucose',    214, 'mg/dL', 70, 99,   { paramKey:'glucose' }),
        _c('Calcium',    8.4, 'mg/dL', 8.5, 10.5,{ paramKey:'ca' }),
        _c('Phosphate',  6.2, 'mg/dL', 2.5, 4.5, { paramKey:'phos' }),
        _c('Magnesium',  2.3, 'mg/dL', 1.7, 2.2, { paramKey:'mg' }),
      ],
      interpretation:'Pre-dialysis hyperkalemia & hyperphosphatemia – expected. Will correct with today\'s HD session. AVOID ACEi.' },
    { id:'l118b', type:'CBC', panelName:'Complete Blood Count', collectedAt:'2026-05-11 05:45', resultedAt:'2026-05-11 08:00', status:'Final', orderingMD:'Dr. J. Park MD',
      components:[
        _c('WBC',         5.8, 'K/µL', 4.5, 11.0),
        _c('Hemoglobin',  9.8, 'g/dL', 13.5, 17.5, { paramKey:'hgb' }),
        _c('Hematocrit',  29.4,'%',    41, 53,     { paramKey:'hct' }),
        _c('Platelets',   168, 'K/µL', 150, 400,   { paramKey:'plt' }),
      ],
      interpretation:'Anemia of CKD/ESRD – on Epoetin via dialysis unit. Target Hgb 10–11 g/dL.' },
    { id:'l118c', type:'HBA1C', panelName:'Hemoglobin A1c', collectedAt:'2026-05-08 06:00', resultedAt:'2026-05-08 12:40', status:'Final', orderingMD:'Dr. J. Park MD',
      components:[ _c('HbA1c', 7.6, '%', 4.0, 5.6, { paramKey:'a1c' }) ],
      interpretation:'Note: HbA1c unreliable in ESRD due to shortened RBC lifespan. Use glucose averages.' },
  ],
};

const IMAGING_DB = {
  p102: [
    { id:'img102a', modality:'Echocardiogram', study:'Transthoracic Echo with Doppler', performedAt:'2026-05-02 10:15', reportedAt:'2026-05-02 14:30', radiologist:'Dr. T. Andersen MD (Cardiology)', status:'Final',
      findings:'LV chamber moderately dilated. LV systolic function moderately reduced, EF 35%. Diastolic dysfunction Grade II. Mild MR. Mild TR with estimated RVSP 38 mmHg. Left atrium moderately enlarged. No pericardial effusion.',
      impression:'Moderate systolic dysfunction with EF 35%. Findings consistent with chronic ischemic cardiomyopathy. Recommend continued GDMT (beta-blocker + ACEi + diuretic).' },
  ],
  p104: [
    { id:'img104a', modality:'Chest X-Ray', study:'PA / Lateral Chest', performedAt:'2026-05-09 11:00', reportedAt:'2026-05-09 12:45', radiologist:'Dr. H. Park MD', status:'Final',
      findings:'Hyperinflated lung fields with flattened diaphragms. Bullous changes at apices. No focal consolidation or pleural effusion. Cardiac silhouette WNL. No acute osseous abnormality.',
      impression:'COPD with apical bullous emphysematous change. No acute cardiopulmonary process.' },
  ],
  p105: [
    { id:'img105a', modality:'CT Head', study:'Non-Contrast CT of the Head (Day 7 post-CVA)', performedAt:'2026-05-04 09:30', reportedAt:'2026-05-04 11:10', radiologist:'Dr. M. Suzuki MD', status:'Final',
      findings:'Mature hypodensity in the left middle cerebral artery territory involving the frontal and parietal operculum and underlying corona radiata, consistent with subacute infarction. No hemorrhagic transformation. No midline shift. Ventricles and basal cisterns are patent. Chronic small-vessel ischemic disease in the periventricular white matter.',
      impression:'Subacute left MCA territory infarction without hemorrhagic transformation. No new acute findings.' },
  ],
  p107: [
    { id:'img107a', modality:'X-Ray Right Hip', study:'Post-Operative AP and Lateral Right Hip', performedAt:'2026-05-07 14:00', reportedAt:'2026-05-07 15:30', radiologist:'Dr. K. Bergmann MD', status:'Final',
      findings:'Right intertrochanteric femur fracture status post fixation with cephalomedullary nail (gamma-3 type). Hardware in satisfactory alignment without loosening. Fracture lines well reduced. No acute periprosthetic fracture. Soft-tissue swelling present, expected.',
      impression:'Satisfactory post-operative alignment of right intertrochanteric femur fracture fixation.' },
  ],
  p110: [
    { id:'img110a', modality:'CT Chest', study:'CT Chest with Contrast – Restaging', performedAt:'2026-04-28 09:15', reportedAt:'2026-04-28 14:45', radiologist:'Dr. R. Iwanaga MD (Thoracic)', status:'Final',
      findings:'Spiculated 5.4 × 4.8 cm mass in the right upper lobe with invasion of the adjacent mediastinal pleura. Right hilar and subcarinal lymphadenopathy. Multiple bilateral pulmonary nodules, largest 1.4 cm. Stable bony metastasis to right 7th rib. No new metastatic disease.',
      impression:'Stage IV NSCLC with stable primary mass and pulmonary metastases. Goals-of-care discussion ongoing.' },
  ],
  p101: [
    { id:'img101a', modality:'DEXA', study:'Bone Mineral Density – Lumbar Spine and Bilateral Hips', performedAt:'2026-04-22 13:30', reportedAt:'2026-04-22 16:00', radiologist:'Dr. G. Patel MD', status:'Final',
      findings:'Lumbar spine T-score −2.7. Total hip T-score −2.4 right, −2.5 left. Femoral neck T-score −2.6 bilaterally. FRAX 10-year major osteoporotic fracture probability 18%.',
      impression:'Osteoporosis. Continue Calcium/Vitamin D. Consider bisphosphonate therapy.' },
  ],
};

const NOTES_DB = {
  p102: [
    { id:'note102a', type:'Physician Daily Note', author:'Dr. R. Martinez MD', authoredAt:'2026-05-11 09:45', title:'CHF Decompensation – Day 4',
      body:'80 yo M with CHF (EF 35%), AFib on Warfarin, CKD-3. Admitted with volume overload. Diuresis with PO Furosemide 40 mg daily; net negative 1.6 L since admission. Daily weights trending down (−4 lb total). INR 2.4 therapeutic. K+ 4.4. BNP 612, down from 845. Plan: continue current regimen, recheck BMP in 48 h, target net −2 L by Friday. Will reassess for transition to outpatient diuretic.',
      signed:true },
  ],
  p104: [
    { id:'note104a', type:'Pulmonology Consult', author:'Dr. L. Schmidt MD (Pulm)', authoredAt:'2026-05-09 13:30', title:'COPD GOLD III – Stable',
      body:'Patient with GOLD Stage III COPD, on Tiotropium and Albuterol. Recent ABG shows compensated respiratory acidosis with hypoxemia (pO₂ 62 on RA). Continue current home-O₂ 2 L NC. Consider pulmonary rehab if functional. Carbidopa-Levodopa timing adequate.',
      signed:true },
  ],
  p107: [
    { id:'note107a', type:'PT/OT Evaluation', author:'M. Garcia PT, DPT', authoredAt:'2026-05-11 14:20', title:'Initial PT Eval – Post-Op Day 5 R Hip',
      body:'Patient transferred from bed to chair with min A × 2. WBAT per ortho. Tolerated 10 min seated; ambulated 8 ft with rolling walker, contact-guard. No reports of acute pain during transfers; pain score 4/10 at rest, 6/10 with movement. Plan: BID gait training, goal 50 ft with walker × 2 by end of week.',
      signed:true },
  ],
  p110: [
    { id:'note110a', type:'Palliative Care Note', author:'Dr. F. Henderson MD (Pall)', authoredAt:'2026-05-10 11:00', title:'Goals of Care Update',
      body:'Met with patient and family. Pt continues to prioritize comfort and time with family over disease-directed therapy. Pain controlled on Morphine SR 30 mg BID with PRN concentrate. SOB managed with Albuterol nebs and morphine. Family reassured. Plan: continue current regimen, expect gentle decline over weeks. Hospice eligible.',
      signed:true },
  ],
  p118: [
    { id:'note118a', type:'Nephrology Note', author:'Dr. J. Park MD', authoredAt:'2026-05-11 08:30', title:'Pre-Dialysis Assessment – Mon',
      body:'Pre-HD labs reviewed: K+ 5.4, Phos 6.2, BUN 78, Cr 8.4. Patient tolerated last HD session well, target UF 2.5 L today given fluid restriction compliance. Right forearm fistula: thrill +, bruit +, no signs of infection. Hold AM meds (Amlodipine, Carvedilol AM dose) until post-HD. Will see post-session for re-evaluation.',
      signed:true },
  ],
  p114: [
    { id:'note114a', type:'Comfort Care Plan Update', author:'Dr. A. Johnson MD', authoredAt:'2026-05-10 10:15', title:'Goals of Care – Continued Comfort Focus',
      body:'92 yo M with severe Alzheimer\'s dementia, on comfort-only plan per family directive. Eating only sips. Pre-renal azotemia per latest BMP. No hospitalization or IV hydration per family wishes. Symptom-directed care only. Family is at bedside. Notify son Earl Jr. with any change in status.',
      signed:true },
  ],
};

// ─── DOC UTILITY ACCESSORS ────────────────────────────────────────────────────
function getPatientLabs(patientId)     { return LABS_DB[patientId]    || []; }
function getPatientImaging(patientId)  { return IMAGING_DB[patientId] || []; }
function getPatientNotes(patientId)    { return NOTES_DB[patientId]   || []; }

// Find the most-recent lab component matching a paramKey (e.g. 'inr', 'k', 'na').
// Returns { value, unit, ts, lab, component } or null.
function getLatestLabValue(patientId, paramKey) {
  const labs = getPatientLabs(patientId);
  let best = null;
  labs.forEach(lab => {
    (lab.components || []).forEach(c => {
      if (c.paramKey !== paramKey) return;
      const ts = new Date(lab.resultedAt || lab.collectedAt).getTime();
      if (!best || ts > best.ts) best = { value:c.value, unit:c.unit, ts, lab, component:c };
    });
  });
  return best;
}

// Reading object that merges parsed vitals + most-recent lab values. This is
// what the hold-parameter engine evaluates against, so a Warfarin order with
// inrMax:3.5 will be checked against the patient's most-recent INR result.
function getPatientReadings(patient) {
  const parsed = parsePatientVitals(patient.vitals);
  // Always prefer lab value over vitals for these analytes.
  const labKeys = ['inr','k','na','ca','glucose','hgb','egfr','cr','plt','mg','phos','tsh','bnp','a1c'];
  parsed._labMeta = {}; // { key: { ts, stale, days } }
  labKeys.forEach(key => {
    const result = getLatestLabValue(patient.id, key);
    if (!result) return;
    if (key === 'inr')     parsed.inr     = result.value;
    if (key === 'k')       parsed.k       = result.value;
    if (key === 'na')      parsed.na      = result.value;
    if (key === 'ca')      parsed.ca      = result.value;
    if (key === 'glucose' && parsed.glucose == null) parsed.glucose = result.value;
    // Staleness vs. demo "now" (anchor at 2026-05-12 noon so yesterday-morning
    // labs read as "1d" rather than "0d"). Labs > 7 days = stale.
    const demoNow = Date.parse('2026-05-12T12:00:00');
    const ageDays = Math.max(0, Math.floor((demoNow - result.ts) / 86400000));
    parsed._labMeta[key] = { ts:result.ts, ageDays, stale: ageDays > 7 };
  });
  return parsed;
}

// ─── UTILITY FUNCTIONS ────────────────────────────────────────────────────────
function getAllPatients()       { return PATIENT_POOL; }
function getPatientById(id)    { return PATIENT_POOL.find(p => p.id === id) || null; }
function getPatientIndex(id)   { return PATIENT_POOL.findIndex(p => p.id === id); }

function getPatientTreatments(patient) {
  return (patient.treatments || []).map(txId => TREATMENTS_LIBRARY[txId]).filter(Boolean);
}

function getPatientWounds(patient) {
  return WOUND_RECORDS[patient.id] || [];
}

function getSlotShift(slot) {
  const h = parseInt(slot.slice(0, 2), 10);
  if (h >= 7  && h <= 14) return 'day';
  if (h >= 15 && h <= 22) return 'evening';
  return 'night';
}

function getSlidingScaleDose(scale, glucose) {
  const val = parseInt(glucose, 10);
  if (isNaN(val)) return null;
  return scale.find(row => val >= row.min && val <= row.max) || null;
}
