# PCC EMAR — Sleepy Shore Nursing & Rehab

A mobile-first, fully-offline mock of the **PointClickCare Electronic Medication Administration Record** (EMAR), built for nursing-education and demo purposes. Pure HTML / CSS / JavaScript — no frameworks, no build step.

## 🔗 Live Demo

**[Open the live app → https://jgdmagz.github.io/pcc-emar-mock/](https://jgdmagz.github.io/pcc-emar-mock/)**

> Login with **any** username and password — credentials are not validated.

## ✨ Features

- **18 diverse residents** across multiple ethnicities, ages, and diagnoses (HTN, CHF, dementia, Parkinson's, ESRD, schizophrenia, sickle cell, MS, post-op, palliative care, and more)
- **MAR / TAR / WAR tabs** — Medication, Treatment, and Wound Administration Records
- **Two-column med grid** with inline **Y / N quick-document buttons**
- **Color-coded status rows**: Red = Overdue, Blue = Due Now, Green = Given, Orange = Held, Purple = Refused
- **Filter bar**: All / Overdue / Now / Shift / PRN / Reminders — with live counts
- **Vitals-parameter interlocks**: Check apical pulse before Digoxin, INR before Warfarin, BG before insulin, BP/HR before beta-blockers
- **High-alert medication double-check** with safety checklist
- **Controlled-substance witness documentation** (Schedule II–V)
- **Behavioral monitoring** for psychotropic meds
- **Drug-allergy interception** with MD override workflow
- **Sliding-scale insulin calculator**
- **PRN follow-up reassessment** tracking
- **BCMA barcode-scan simulation**
- **Patient header** with avatar, vitals panel, allergies, code status, diet, special instructions
- **Precaution banners**: Fall Risk, Swallow Precaution, Isolation, Comfort Care
- **Prev / Next patient navigation** (X of 18)
- **Live med-pass progress bar**
- **Mobile-optimized** with safe-area insets, large touch targets, smooth modals

## 🏗 Architecture

```
PCCEmar/
├── index.html       — All screens & modals (single-page)
├── css/style.css    — PCC green theme, design tokens, mobile-first
└── js/
    ├── database.js  — 18-patient pool, med metadata, treatments, wounds
    └── app.js       — Router, render engine, all documentation workflows
```

- **No frameworks** — vanilla JS, classic `<script>` tags, no bundler
- **In-memory state** — `Map`-based documentation stores (session-only)
- **Offline-capable** — runs from `file://` or any static host
- **Self-contained** — single repo, just open `index.html`

## 🚀 Run Locally

```bash
# Option 1: just open the file
open index.html

# Option 2: serve over HTTP (recommended for mobile testing)
npx serve .
# or
python3 -m http.server 5500
```

Then open `http://localhost:5500` in your browser.

## 📱 Mobile Testing

Best experienced in mobile viewport. In Chrome DevTools, toggle device emulation (iPhone 14 / Pixel 7).

## ⚠️ Disclaimer

This is a **mock / demo application** for educational purposes only. It is **not** affiliated with PointClickCare Corporation. No real patient data is stored or transmitted. Documentation is held only in browser memory and cleared on sign-out.

## 📄 License

MIT — see LICENSE file.
