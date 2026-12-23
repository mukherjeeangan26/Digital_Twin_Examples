# Fed-Batch Penicillin Bioreactor — Digital Twin

An interactive, browser-based digital twin of an **industrial fed-batch penicillin fermentation** in the spirit of **IndPenSim** (Goldrick et al. 2015, 2019): a 100 m³ stirred, aerated fermenter growing *Penicillium chrysogenum* on a sugar feed with a phenylacetic-acid (PAA) precursor.

The twin includes:
- a 3D production bay;
- a live reduced-order simulator with quasi-steady dissolved oxygen, off-gas analysis, heat and pH balances, and broth discharges;
- recipe-driven operation plus four feedback feeding strategies;
- an EKF soft sensor fusing online off-gas data with 12-h offline assays;
- 12 faults, batch-to-batch variability and a batch library;
- a **Labs** workspace for loop tuning, feeding-strategy comparison, batch optimization with run-to-run learning, multiway PCA monitoring with end-of-batch quality prediction, and hybrid modelling.

The twin is one self-contained HTML file (`Fed-Batch Penicillin Bioreactor Digital Twin.html`). Open it in any modern desktop browser. There is nothing to install and no server.

> **Fidelity — read this first.**
> - **Not IndPenSim itself.** IndPenSim is a 33-state model that includes morphology, viscosity, Raman spectra and many process details. This twin is a **reduced-order model built in its spirit** on the PenSim kinetics of Birol et al. (2002) and Bajpai & Reuss (1980), recalibrated to IndPenSim-like scale and behaviour.
> - **Scale and behaviour:** a 58 m³ initial volume rising to about 85–95 m³, about 30 g/L biomass, 25–30 g/L final titer at 230 h, DO at 40–70 % in production, and sugar feeds of 100–120 L/h of 600 g/L glucose.
> - **Parameters:** kinetic, transfer and economic parameters were chosen by the author for plausible behaviour, not fitted to IndPenSim data.
> - **Formal benchmarking:** use the official IndPenSim simulator and data sets (www.industrialpenicillinsimulation.com) for published fault-detection or Raman studies.

> **This folder also contains** the sources the page is built from (`Code/`) and a ~1-hour walkthrough presentation (`fed_batch_penicillin_twin.pdf`). The concept of a digital twin used here — data, physics, decisions, visualization and inference — follows
> Zavala, Mukherjee and Flory, *Digital Twins for Chemical Engineering: Research, Education, and Outreach*, [arXiv:2612.27644](https://doi.org/10.48550/arXiv.2612.27644).

---

## Contents

1. [Quick start](#1-quick-start)
2. [The process](#2-the-process)
3. [Screen layout and navigation](#3-screen-layout-and-navigation)
4. [Left panel: Operate, Control, Faults, View](#4-left-panel-operate-control-faults-view)
5. [Right panel and top bar](#5-right-panel-and-top-bar)
6. [Labs workspace](#6-labs-workspace)
7. [What is under the hood](#7-what-is-under-the-hood)
8. [Courses and suggested exercises](#8-courses-and-suggested-exercises)
9. [Keyboard shortcuts](#9-keyboard-shortcuts)
10. [Reference tables](#10-reference-tables)
11. [Limitations](#11-limitations)
12. [The code in this folder](#12-the-code-in-this-folder)
13. [Slides](#13-slides)
14. [References](#14-references)

---

## 1. Quick start

1. **Open the page.** Batch 1 is inoculated: 58 m³ of broth, 0.5 g/L biomass, recipe feeding, 25 °C and pH 6.5. The clock runs at **1 s = 1 h**, so a 230-h batch takes about 4 minutes.
2. **Look around.** Drag to orbit, scroll to zoom, right-drag to pan. The bottom bar flies to the fermenter, sugar and PAA feeds, air compressor, off-gas analyser, cooling water, acid/base dosing, harvest tank and control room.
   - The fermenter is shown in cut-away: the broth rises with the volume and darkens with the biomass.
   - Impellers turn and air bubbles scale with the aeration rate.
3. **Watch a batch.** Open **Trends → Concentrations**. The soft-sensor titer rises after about 40 h, and the offline assays (dots) arrive every 12 h.
   - After harvest, the next batch starts automatically.
   - Completed batches appear under **Batches**.
4. **Inject a fault.** In **Faults**, tick *F2 vessel back-pressure lost*. Oxygen solubility halves, DO collapses, sugar accumulates and synthesis stops. The twin's DO and OUR residuals flag it.
5. **Change strategy.** In **Control**, choose *DO-stat* and restart the batch, then repeat F2. The feed now backs off as DO falls.
6. **Open the Labs** (white **Labs** button, or press **L**).

---

## 2. The process

```
 sugar 600 g/L ──► FIC ─┐                         off-gas ─► PIC (back-pressure) ─► mass spec (O₂, CO₂ → OUR, CER)
 PAA precursor ──► FIC ─┼──► ┌─────────────────────┐ ▲
 base / acid ───► pHIC ─┘    │  F-101 fermenter      │ │
                             │  100 m³, 3 Rushton    │─┘
 air (compressor) ─► FIC ───►│  turbines, sparger    │◄── cooling water (TIC) jacket + coils
                             │  X, S, P, PAA, DO, T  │
                             └──────────┬────────────┘
                                        └──► broth discharge (at 95 m³) ─► harvest tank
```

- **Biology:**
  - Biomass grows on sugar (Monod, oxygen-dependent).
  - Penicillin is a **secondary metabolite**: it is made fastest at low but non-zero sugar (Haldane-type repression), needs dissolved oxygen, and needs the PAA precursor, which becomes toxic at higher levels.
  - Penicillin slowly hydrolyses.
- **Phases:** in the growth phase (0–60 h) the feed ramps up and biomass rises to about 15–20 g/L. In the production phase (60–230 h), sugar-limited feeding keeps growth slow and synthesis high.
- **Oxygen:** solved quasi-steadily from k<sub>L</sub>a(C* − C) = OUR. k<sub>L</sub>a depends on agitation, aeration and (through viscosity) biomass; C* depends on back-pressure.
- **Utilities:**
  - Respiration and agitation heat is removed by cooling water under temperature control.
  - Respiration acidifies the broth, so base is dosed under pH control.
  - When the volume reaches 95 m³, 5 m³ of broth is discharged (counted as product).

---

## 3. Screen layout and navigation

| Area | Content |
|---|---|
| **Top bar** | Play/pause; batch number and time; speed (1 s = 6 min, 30 min, 1 h, 3 h or 8 h); ⏩ +12 h; New batch; ∑ Equations; **Labs**; alarm chips |
| **Left panel** | Operate · Control · Faults · View |
| **3D bay** | Fermenter on legs with load cells, glass cut-away, jacket bands, dished heads, agitator drive, rotating triple Rushton impellers, baffles, sparger ring, bubbles, three probes, top walkway. Sugar tank, PAA tank, base and acid tanks with dosing pumps. Air compressor with turning fan. Off-gas line with pressure valve and a mass-spectrometer display. Cooling-water skid. Harvest tank that fills with discharges. DCS screen showing the titer and DO of the current batch. Flows animate by colour. Tags: TIC, pHIC, DO, WT volume, soft-sensor titer and biomass, agitation, air, sugar, PAA, base, cooling water, back-pressure, OUR and CER. |
| **Right panel** | Inspector (with a live close-up), then **Trends**, **Events** and **Batches** |

---

## 4. Left panel: Operate, Control, Faults, View

### Operate
- **Batch:**
  - Status, harvest time (120–300 h), batch-to-batch variability on or off, and automatic next batch.
  - **Harvest now** and **New batch** buttons.
  - Variability perturbs inoculum, initial sugar and PAA, µ<sub>max</sub>, q<sub>P,max</sub>, feed strength, k<sub>L</sub>a and cooling-water temperature.
- **Recipe multipliers:** sugar feed, PAA feed, aeration, agitation and back-pressure, each applied to the time-based recipe.
- **Set-points:** temperature and pH.

### Control
| Sugar-feeding strategy | Description |
|---|---|
| **Recipe** | Time-based profile (sequential batch control). |
| **DO-stat** | After 30 h, PI trims the recipe to hold DO at its set-point (default 35 %). |
| **µ-control** | F<sub>s</sub> = σ(µ*)·X̂·V/S<sub>f</sub> from the EKF biomass estimate: µ* = 0.04 h⁻¹ until X̂ = 25 g/L, then 0.008 h⁻¹. |
| **Sugar control** | After 60 h, PI on at-line Raman sugar (±0.015 g/L noise), set-point 0.03 g/L. |
| **Optimized recipe** | The profile found in Labs → Batch optimization. |

Options:
- **DO guard** for the feedback strategies: the feed is cut below 25 % DO.
- **PAA feedback** on the soft-sensor PAA estimate (default off; worth about +20 % penicillin).
- Editable PI tuning for the temperature (cooling water) and pH (split-range base/acid) loops.

### Faults
| # | Fault | Type |
|---|---|---|
| F1 | Aeration blower degraded (air −40 %) | Step |
| F2 | Vessel back-pressure lost (→ 0.2 bar g) | Step |
| F3 | Sugar feed pump under-delivers (−25 %, meter reads the set-point) | Actuator |
| F4 | Temperature sensor bias +1.5 °C | Sensor |
| F5 | Cooling water warm (+7 °C) | Step |
| F6 | pH probe drift (−0.2 per day) | Sensor |
| F7 | DO probe fouling (slow, reads high) | Sensor |
| F8 | Bacterial contamination | Process |
| F9 | PAA feed line blocked | Actuator |
| F10 | Agitator motor derated (−30 % rpm) | Actuator |
| F11 | Culture degeneration (q<sub>P</sub> −25 %) | Process |
| F12 | Sugar feed made up too dilute (−15 %) | Step |

Faults are cleared at the next batch. You can set the residual threshold and re-synchronise the twin.

### View

Toggles for animated flows, tags, actuator tags, unit names and a slow orbit, plus a flow-colour legend.

---

## 5. Right panel and top bar

**Inspector.** With nothing selected, it shows the batch overview:
- **KPIs:** soft-sensor titer with the last assay, batch time, penicillin produced (kg, including discharges) with yield on sugar, and batch margin so far.
- **Gauges:** DO against its critical level, volume against the discharge level, cooling water and batch progress.
- **Details:** culture state (true against soft sensor), respiration and operation.

Selecting a unit shows its own details:
- **Fermenter:** broth composition, specific rates (µ, q<sub>P</sub>, σ, k<sub>d</sub>), DO, OUR, k<sub>L</sub>a, C*, agitation power and discharges.
- **Feeds and utilities:** flows, amounts used and costs.
- **Off-gas:** O₂, CO₂, OUR, CER and RQ.
- **Cooling:** metabolic and agitation heat against heat removed.
- **Control room:** soft-sensor parameters and the last assay.

**Trends** (whole batch, last 24 h or last 72 h): concentrations (soft sensor against truth, offline assays as dots) · DO and off-gas · temperature and pH loops · feeds and volume · production (kg, q<sub>P</sub>, µ) · twin residuals.

**Events** log set-point and mode changes, faults, alarms, discharges and harvests. **Batches** lists completed batches with strategy, faults, titer, kg and margin.

**∑ Equations** shows the kinetics, fed-batch balances, quasi-steady DO, the energy balance and off-gas, the EKF, the feeding laws, the margin and the twin residuals, all with live values.

---

## 6. Labs workspace

Every experiment runs on **copies** of the plant, so the live batch keeps running.

### 6.1 Loop tuning
- **Test:** a step test of the temperature loop (cooling water), the pH loop (base), or DO against agitation (information only). It runs at a chosen batch time or from the live state.
- **Fit:** FOPDT plus SIMC PI settings, which you can apply to the live loop.
- **Lesson:** batch processes never sit at steady state. The thermal time constant grows with volume, pH behaves almost as an integrator, and the DO gain changes along the batch.

### 6.2 Feeding strategies
- **Setup:** whole batches from inoculum to harvest, all with the same seed, under each sugar strategy, optionally with PAA feedback.
- **Scenarios:** nominal · aeration loss at 80 h · back-pressure loss at 100 h · dilute feed · degeneration from 60 h · contamination at 120 h.
- **Outputs:**
  - Plots of titer, DO and sugar feed.
  - A table of final titer, kg, sugar used, yield, minimum DO, hours below 20 % DO, and margin.

**Typical result:** in a nominal batch a good recipe is within a few percent of the feedback strategies. Under oxygen-transfer faults, DO-aware strategies protect the culture, and PAA feedback is worth more than any sugar strategy.

### 6.3 Batch optimization and run-to-run
- **Decision variables:** growth-phase feed, switch time, production-phase feed profile (start and end), PAA multiplier and harvest time.
- **Objective:** batch margin, margin per hour of vessel time (including a 20-h turnaround), or kg penicillin, with a penalty on DO below 20 %.
- **Optimizer:** pattern search on the nominal model. The optimized recipe can be applied to the live plant.
- **Run-to-run:** a plant with hidden mismatch (for example, it grows 10 % faster and produces 15 % less) runs the recipe. µ and q<sub>P</sub> multipliers are re-fitted to its offline assays by Gauss–Newton, and the recipe is re-optimized on the corrected model, for three iterations.

**Typical result:** the model optimum lifts the margin from about 80 to 97–103 k€. In run-to-run, the first plant batch disappoints (about 68 k€) because the model is wrong; after re-fitting (q<sub>P</sub> × 0.85 recovered), the plant reaches about 101–105 k€.

### 6.4 Batch monitoring & quality
- **Multiway PCA (Nomikos & MacGregor):**
  - Batch-wise unfolding of DO, OUR, CER, T, pH, sugar feed, cooling water, base and volume on an hourly grid.
  - Reference batches are simulated with variability, or taken from completed fault-free live batches.
- **Live batch monitoring:**
  - The live batch is projected with the data available so far (missing future by projection).
  - Plots show T² against batch time with a 99 % limit, SPE of the current hour against hourly empirical limits, and SPE contributions.
- **Quality prediction:** principal-component regression predicts the final penicillin (kg) as the batch progresses.
- **Twin-residual diagnosis:** a fault-signature library (each fault for 24 h from the live state) ranks the live residuals (DO, OUR, RQ, base demand) by cosine similarity.

### 6.5 Hybrid modelling
- **Hidden truth:** in the historical batches (different recipes, assays every 12 h), q<sub>P</sub> decays with culture age (e<sup>−t/400</sup>) and PAA is more toxic than in the textbook model.
- **Four models** predict the penicillin trajectory of an unseen batch from its recorded inputs:
  1. Textbook kinetics.
  2. Gray-box: a q<sub>P</sub> multiplier and the PAA-toxicity constant fitted by Gauss–Newton.
  3. A neural network alone (12-h steps).
  4. Serial hybrid: mass balances with q<sub>P</sub> from a neural network of batch age, PAA and DO.

**Typical result:** within the training range, the hybrid is best (RMSE about 0.6 g/L against 0.75 gray-box, 0.95 neural network and 6.6 textbook). The lab also plots the learned productivity decline. On the extrapolation test, the fitted toxicity constant can beat the network, a useful discussion of structure against data.

---

## 7. What is under the hood

| Layer | Implementation |
|---|---|
| Model | States X, S, P, PAA, V, T, pH and a contaminant; kinetic forms from PenSim; quasi-steady DO by bisection; off-gas O₂/CO₂ balance; heat balance with an exchanger effectiveness model; broth discharges |
| Numerics | RK4, Δt = 0.02 h; about 0.25 s per 230-h batch (0.45 s with the soft sensor) |
| Sensors | T, pH and DO (probe lag), weight, OUR/CER from the mass spectrometer every step; at-line Raman sugar every 0.2 h; offline X, P and PAA every 12 h |
| Soft sensor | EKF on [X, S, P, PAA, θ<sub>µ</sub>, θ<sub>qP</sub>]; nominal kinetics driven by measured DO, T and pH; OUR update every 0.2 h, assay updates every 12 h |
| Control | Recipe interpolation; PI temperature and split-range pH loops; DO-stat, µ-control, sugar control, DO guard, PAA feedback |
| Twin | Parallel nominal model with metered inputs, re-anchored at every assay; residuals on DO, OUR, RQ and base demand |
| Labs | FOPDT and SIMC; whole-batch strategy comparison; pattern-search dynamic optimization; Gauss–Newton run-to-run model update; MPCA (Gram-matrix PCA, projection to the model plane, PCR quality prediction); fault signatures; hybrid neural networks trained in the browser |
| Graphics | three.js, KaTeX, UW–Madison red/white UI, Red Hat typefaces |

---

## 8. Courses and suggested exercises

**Biochemical engineering / bioprocess engineering**
- Growth and product kinetics, secondary metabolism and catabolite repression; oxygen transfer (k<sub>L</sub>a, back-pressure, agitation); heat removal at scale; fed-batch volume management and discharges.

**Process dynamics & control**
- Loop tuning in a time-varying process; DO-stat and substrate control; soft-sensor-based µ-control; disturbance and fault handling.

**Optimization / batch process operations**
- Dynamic optimization of feed profiles and harvest time; economic objectives (margin against margin per hour); run-to-run (batch-to-batch) optimization with model updating.

**Process monitoring and quality**
- Multiway PCA and batch-wise unfolding; online monitoring with missing future data; end-of-batch quality prediction; contribution plots; twin residuals for diagnosis.

**Data-driven & hybrid modelling**
- Gray-box parameter estimation from sparse offline data; serial hybrid models with learned kinetic rates; black-box limitations with few batches; extrapolation.

**Suggested 50-minute session**

| Time | Activity |
|---|---|
| 0–10 min | Tour; run one batch at 1 s = 3 h and read the phases in the trends |
| 10–20 min | Feeding strategies: nominal, then back-pressure loss |
| 20–35 min | Batch optimization on the model, then run-to-run against the mismatched plant |
| 35–45 min | MPCA: simulate references, inject F1 in the live batch, watch SPE and the contributions |
| 45–50 min | Hybrid modelling: recover the hidden productivity decline |

---

## 9. Keyboard shortcuts

| Key | Action |
|---|---|
| **Space** | Play / pause |
| **E** | Equations panel |
| **L** | Labs |
| **Esc** | Close the panel, or return to the plant overview |

---

## 10. Reference tables

**Kinetic parameters (this twin):** µ<sub>max</sub> 0.10 h⁻¹, K<sub>S</sub> 0.2 g/L, K<sub>oX</sub> 5 % DO, k<sub>d</sub> 0.0015 h⁻¹; q<sub>P,max</sub> 0.018 g/(g·h), K<sub>P</sub> 0.002 g/L, K<sub>I</sub> 0.5 g/L, K<sub>oP</sub> 15 % DO, K<sub>PAA</sub> 0.2 g/L, PAA<sub>tox</sub> 5 g/L; Y<sub>X/S</sub> 0.45, Y<sub>P/S</sub> 0.9, m<sub>S</sub> 0.014 g/(g·h); Y<sub>X/O</sub> 1.1, Y<sub>P/O</sub> 0.6, m<sub>O</sub> 0.02 g/(g·h); k<sub>h</sub> 0.002 h⁻¹; Y<sub>PAA</sub> 0.42 g/g.

**Vessel and utilities:**
- V<sub>0</sub> 58 m³; discharge at 95 m³ (5 m³ each); V<sub>max</sub> 100 m³.
- Sugar feed 600 g/L; PAA feed 530 g/L.
- k<sub>L</sub>a<sub>0</sub> 120 h⁻¹ at 100 rpm and 60 m³/min; C*<sub>0</sub> 0.27 mmol/L × (1 + p<sub>g</sub>).
- ΔH<sub>O₂</sub> 460 kJ/mol; UA 6 × 10⁵ kJ/(h·K); cooling water at 10 °C.

**Default recipe:**
- Sugar (L/h): 8 → 20 (10 h) → 45 (20 h) → 80 (30 h) → 120 (40–55 h) → 100 (70 h) → 115 (230 h).
- PAA (L/h): 1 → 5 (40 h) → 10 (100 h) → 11 (230 h).
- Air (m³/min): 30 → 45 (30 h) → 65 (60 h) → 75 (230 h).
- 100 rpm; back-pressure 0.6 → 0.9 bar g.

**Prices (illustrative):** penicillin 45 €/kg, sugar 0.55 €/kg, PAA 3 €/kg, power 0.12 €/kWh, cooling water 0.4 €/m³.

---

## 11. Limitations

- **Reduced order:** no morphology, viscosity, nitrogen, oil feed or Raman spectra (all present in IndPenSim).
- **Quasi-steady DO:** fast oxygen dynamics are not resolved.
- **Synthetic variability:** batch-to-batch variability is random multipliers, not a physical model.
- **Simplified sensors:** offline assays arrive without the laboratory delay.
- **Fixed parametrisation:** the optimizer uses a 6-parameter recipe and pattern search, and finds a local optimum.
- **MPCA assumptions:** batches are aligned on time (230 h), not on an indicator variable; limits are approximate.
- **No persistence:** reloading the page restarts the plant and clears the batch library. Not for operational decisions.

---

## 12. The code in this folder

The published page is a single self-contained HTML file. The `Code/` subfolder holds the sources it is built from,
so the model, the estimator, the controllers and every lab algorithm can be read, checked and modified.

```
Code/
├── package.json          # three.js, KaTeX and esbuild; npm run build
├── build.mjs             # bundles src/ and writes ../Fed-Batch Penicillin Bioreactor Digital Twin.html
├── tests/run_checks.mjs  # runs the model checks in Node, without a browser
└── src/
    ├── body.html         # the page markup (panels, tabs, canvases)
    ├── style.css         # the stylesheet
    ├── linalg.js         # small dense linear algebra
    ├── model.js          # kinetics, fed-batch balances, quasi-steady dissolved …
    ├── estimator.js      # the EKF soft sensor on [X, S, P, PAA, θ_µ, θ_qP]
    ├── plant.js          # the fermenter: RK4, the feeding strategies, the …
    ├── twin.js           # the parallel nominal model, re-anchored at every assay, …
    ├── scene.js          # the 3D production bay (three.js)
    ├── chart.js          # canvas charts for the trends and the labs
    ├── labtools.js       # FOPDT identification and the neural network
    ├── labs.js           # the five labs: loop tuning, feeding strategies, batch …
    └── main.js           # entry point: renderer, panels, inspector, trends, …
```

| File | What it contains |
|---|---|
| `src/linalg.js` | small dense linear algebra |
| `src/model.js` | kinetics, fed-batch balances, quasi-steady dissolved oxygen, the heat and pH balances, and the recipe interpolation |
| `src/estimator.js` | the EKF soft sensor on [X, S, P, PAA, θ_µ, θ_qP] |
| `src/plant.js` | the fermenter: RK4, the feeding strategies, the temperature and pH loops, discharges, twelve faults, the batch library and the margin |
| `src/twin.js` | the parallel nominal model, re-anchored at every assay, and its residuals |
| `src/scene.js` | the 3D production bay (three.js); it only displays the state of the plant |
| `src/chart.js` | canvas charts for the trends and the labs |
| `src/labtools.js` | FOPDT identification and the neural network |
| `src/labs.js` | the five labs: loop tuning, feeding strategies, batch optimization and run-to-run, multiway PCA monitoring, hybrid modelling |
| `src/main.js` | entry point: renderer, panels, inspector, trends, equations panel, simulation loop |

**Build it**

```bash
cd Code
npm install          # three.js, KaTeX, esbuild
npm run build        # writes ../Fed-Batch Penicillin Bioreactor Digital Twin.html
npm test             # runs the model checks in Node
```

`npm run build` bundles the ES modules with esbuild, inlines the KaTeX stylesheet and its woff2 fonts as data URLs,
and writes the single HTML page one level up, next to this README. There is no server and no runtime dependency:
the only external request the finished page makes is for the Google Fonts stylesheet, and it falls back to system
fonts when offline.

**How the sources relate to the published page.** The page in this folder was produced by this build from these
sources; rebuilding reproduces it (the bundled code is identical up to the short internal names that the minifier
assigns). The numerical core — integrators, estimators, controllers, identification, PCA and the neural networks —
uses no numerical library, so every number the twin displays can be traced to code in `src/`.

---

## 13. Slides

`fed_batch_penicillin_twin.pdf` is a presentation that walks through the system, the twin and the Labs, built in the UW–Madison beamer theme.

It is a ~1-hour walkthrough of the process, the twin and every Labs tab, in seven parts:

1. **What a digital twin is** — the five elements (data, physics, decisions, visualization, inference), why
   visualization is central and inference its complement, and why an on-line connection is not what makes a twin.
2. **The five elements of this twin** — what plays each role here, and how they are wired together.
3. **The system and its physics** — the equations the code actually solves, with the sources of their parameters,
   and an explicit account of what is verified and what is assumed.
4. **Inputs, outputs and disturbances** — every control on the dashboard, every reading it produces, every fault.
5. **Navigating the dashboard** — the 3D scene, the panels, and worked scenarios showing how the outputs answer a
   change you make.
6. **The Labs workspace** — one or two slides per lab, with results captured from the twin itself.
7. **Using the twin** — courses and exercises, research uses, limitations, and the code.

Every screenshot in the deck was captured from the published page of this twin, so the slides and the
software cannot drift apart.


---

## 14. References

- Zavala, V. M., Mukherjee, A., & Flory, J. C. (2026). Digital twins for chemical engineering: research, education, and outreach. *arXiv preprint* arXiv:2612.27644. [https://doi.org/10.48550/arXiv.2612.27644](https://doi.org/10.48550/arXiv.2612.27644)
- Goldrick, S., Ştefan, A., Lovett, D., Montague, G., & Lennox, B. (2015). The development of an industrial-scale fed-batch fermentation simulation. *Journal of Biotechnology*, 193, 70–82.
- Goldrick, S., Duran-Villalobos, C. A., Jankauskas, K., Lovett, D., Farid, S. S., & Lennox, B. (2019). Modern day monitoring and control challenges outlined on an industrial-scale benchmark fermentation process. *Computers & Chemical Engineering*, 130, 106471.
- Birol, G., Ündey, C., & Çınar, A. (2002). A modular simulation package for fed-batch fermentation: penicillin production. *Computers & Chemical Engineering*, 26(11), 1553–1565.
- Bajpai, R. K., & Reuss, M. (1980). A mechanistic model for penicillin production. *Journal of Chemical Technology and Biotechnology*, 30(1), 332–344.
- Nomikos, P., & MacGregor, J. F. (1994). Monitoring batch processes using multiway principal component analysis. *AIChE Journal*, 40(8), 1361–1375.
- Nomikos, P., & MacGregor, J. F. (1995). Multivariate SPC charts for monitoring batch processes. *Technometrics*, 37(1), 41–59.
- Psichogios, D. C., & Ungar, L. H. (1992). A hybrid neural network–first principles approach to process modeling. *AIChE Journal*, 38(10), 1499–1511.
- Srinivasan, B., Palanki, S., & Bonvin, D. (2003). Dynamic optimization of batch processes: I. Characterization of the nominal solution. *Computers & Chemical Engineering*, 27(1), 1–26.
- Skogestad, S. (2003). Simple analytic rules for model reduction and PID controller tuning. *Journal of Process Control*, 13(4), 291–309.
