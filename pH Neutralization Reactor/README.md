# pH Neutralization Reactor — Digital Twin

An interactive, browser-based digital twin of the **pH neutralization reactor** of Hall & Seborg (1989) and Henson & Seborg (1994), the standard benchmark for nonlinear pH control. An acid wastewater stream (HNO₃) is neutralized with a base titrant (NaOH with a little NaHCO₃) in a stirred tank, with a bicarbonate buffer stream (NaHCO₃) entering as well. The tank empties by gravity through an outlet valve.

The twin has:
- a 3D bench rig;
- a live reaction-invariant simulator with the full charge balance;
- a pH probe with transport delay and electrode lag;
- an extended Kalman filter;
- five control strategies (manual, PI, gain-scheduled PI, reaction-invariant PI and nonlinear MPC);
- 12 plant faults and a parallel-model twin for diagnosis;
- a **Labs** workspace for identification, controller comparison, titration-curve analysis and design, monitoring, and hybrid modelling.

The twin is one self-contained HTML file (`pH Neutralization Reactor Digital Twin.html`). Open it in any modern desktop browser. There is nothing to install and no server.

> **Fidelity.**
> - **Model:** the three-state reaction-invariant model (h, W<sub>a</sub>, W<sub>b</sub>) with the stream compositions, tank area, outlet coefficient and dissociation constants of Henson & Seborg (1994).
> - **Operating point:** at the published flows (q<sub>1</sub> = 16.6, q<sub>2</sub> = 0.55, q<sub>3</sub> = 15.6 mL/s, h = 14 cm) the model gives pH 7.03. The twin starts at pH 7.00 exactly (q<sub>3</sub> = 15.55 mL/s).
> - **Additions for teaching:**
>   - An outlet control valve (the original uses a fixed outlet, or controls the level with the acid flow).
>   - A 6-s transport delay and a 10-s electrode lag on the pH probe.
>   - Sensor noise, a level interlock, reagent prices, a discharge specification (pH 6–9) and 12 faults.
>   - An optional hidden weak acid (acetic acid) and shifted pK values for the hybrid-modelling lab.
> - **Cost model:** reagent prices and the off-spec penalty are illustrative.

> **This folder also contains** the sources the page is built from (`Code/`) and a ~1-hour walkthrough presentation (`ph_neutralization_twin.pdf`). The concept of a digital twin used here — data, physics, decisions, visualization and inference — follows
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

1. **Open the page.** The plant starts at pH 7.0 and a 14 cm level. A **PI controller** moves the base flow q<sub>3</sub> to hold pH, and a level PI moves the outlet valve. The clock runs at **1 s = 10 s**.
2. **Look around.** Drag to orbit, scroll to zoom, right-drag to pan. The bottom bar flies to the tank, the three reagent feeds, the pH cell, the outlet and the control PC.
   - The tank, the pH cell and the effluent vessel are coloured with a **universal indicator**: red for acid, green near neutral, blue and purple for basic.
   - The pump rotors turn with their flows.
3. **Step into the steep region.** In **Operate → Scenarios**, click *pH 7 → 8.5*. The fixed-gain PI, tuned at pH 7, now faces a process about 4× more sensitive.
4. **Switch strategy.** In **Control**, choose *Reaction-invariant PI* and repeat. The loop now controls the strong-acid equivalent W<sub>a</sub>, and the response is fast and well-damped.
5. **Inject a hidden disturbance.** Click *Buffer surge (hidden)*. The titration curve flattens, the EKF reports an acid-load offset, and the twin's residuals light up.
6. **Open the Labs** (white **Labs** button, or press **L**).

---

## 2. The process

```
 acid wastewater q1 (HNO3 3 mM) ──► pump ─┐
 buffer q2 (NaHCO3 30 mM) ──────► pump ─┼──► STIRRED TANK (A = 207 cm², level h) ──► outlet valve v ──► pH flow cell ──► effluent (spec pH 6–9)
 base q3 (NaOH 3.05 mM) ──────────► pump ─┘           │ LT-1 level                     FV-4        AIC-1 pH          FT-4 flow
                                         ▲ manipulated
```

- **Reactions:** H⁺ + OH⁻ ⇌ H₂O and the carbonate equilibria H₂CO₃ ⇌ HCO₃⁻ + H⁺ (pK₁ = 6.35) and HCO₃⁻ ⇌ CO₃²⁻ + H⁺ (pK₂ = 10.33). All are effectively instantaneous.
- **Reaction invariants:** W<sub>a</sub> = [H⁺] − [OH⁻] − [HCO₃⁻] − 2[CO₃²⁻] (charge-related) and W<sub>b</sub> = [H₂CO₃] + [HCO₃⁻] + [CO₃²⁻] (total carbonate). Neither is changed by the reactions, so they obey simple mixing balances.
- **pH** follows from the invariants through the charge balance, a static and strongly nonlinear map. The model is therefore a **Wiener system**: linear-like mixing dynamics followed by a static titration nonlinearity.
- **Why it is a benchmark:**
  - The steady-state gain dpH/dq<sub>3</sub> varies by more than an order of magnitude between pH 4 and 10. It is low in the bicarbonate buffer zone around pK₁ and high in the steep region around pH 8.
  - Changes in buffering shift and reshape the titration curve.
  - The pH probe adds delay and lag.

---

## 3. Screen layout and navigation

| Area | Content |
|---|---|
| **Top bar** | Play/pause; plant time (h:mm:ss); speed (real time, 1 s = 10 s, 1 min or 5 min); ⏩ +10 min; Reset; ∑ Equations; **Labs**; alarm chips (hover for the full text) |
| **Left panel** | Operate · Control · Faults · View |
| **3D rig** | Bench with three reagent carboys (acid, buffer, base) on bases, three peristaltic pumps with turning rotors, and dosing lines into a glass tank with graduations, stirrer, impeller and ultrasonic level sensor. The liquid level and indicator colour are live. The outlet has a control valve with a moving stem, a pH flow cell with electrode and cable, an effluent vessel that fills, and a control PC with a live pH trend. Tags: LT-1 level, FT-1 acid flow, q<sub>2</sub>, FT-3 base flow, FV-4 valve, FT-4 outlet flow, AIC-1 pH, EKF Ŵ<sub>a</sub> and Ŵ<sub>b</sub>. |
| **Right panel** | Inspector (with a live close-up), then **Trends** and **Events** |

**Mouse:** drag to orbit · scroll to zoom · right-drag to pan · click a unit to inspect it · double-click to fly to it · **Esc** for the overview.

---

## 4. Left panel: Operate, Control, Faults, View

### Operate

| Control | What it does |
|---|---|
| **Effluent pH** set-point | 3 to 11. Set-points that need more than 40 mL/s of base are flagged as infeasible. |
| **Tank level** set-point | 6 to 22 cm |
| **Steady-state note** | The base flow and valve opening needed at the set-point, the target W<sub>a</sub>, and the local titration slope (and how many times steeper it is than at pH 7) |
| **Acid wastewater q<sub>1</sub>** | Metered flow, known to the twin and the estimator |
| **Buffer q<sub>2</sub>** | Known buffer dosing; the twin is told about changes made here |
| **Scenarios** | pH 7 → 8.5 · pH 7 → 6.3 · acid flow +25 % (measured, F7) · acid strength +25 % (hidden, F2) · buffer surge (hidden, F1) · random acid strength (F10) |

### Control

| Strategy | Description |
|---|---|
| **Manual** | Sliders for q<sub>3</sub> and the valve; use them to trace the titration curve. |
| **PI on pH** | Velocity-form PI: K<sub>c</sub> = 0.6 (mL/s)/pH, τ<sub>I</sub> = 60 s by default. |
| **Gain-scheduled PI** | K<sub>c</sub>(pH) = K<sub>c,7</sub>·g(7)/g(pH<sub>m</sub>), where g is the nominal titration slope at the measured pH (limited to 0.05–25×). It assumes nominal buffering. |
| **Reaction-invariant PI** | Converts the measured pH and the EKF's Ŵ<sub>b</sub> to W<sub>a</sub> through the charge balance, and controls W<sub>a</sub> with K<sub>c</sub> = 25 (mL/s)/mM and τ<sub>I</sub> = 80 s. This inverts the Wiener nonlinearity (Gustafsson & Waller 1983). |
| **Nonlinear MPC** | Single shooting with the full invariant model and charge balance: 16 steps × 8 s and 5 move blocks, solved by projected gradient with backtracking. It moves the base pump and the outlet valve together from the EKF state and acid-load estimate, uses the metered acid flow as feedforward, and has a terminal cost on W<sub>a</sub>. |

The level loop (LIC-1, outlet valve) is active in all modes except Manual and NMPC; NMPC moves the valve itself. Every tuning value is editable, and the live IAE over the last 30 min is shown. If the level exceeds **28 cm**, the interlock trips: the base pump stops and the outlet opens fully until you reset it.

### Faults

| # | Fault | Type |
|---|---|---|
| F1 | Buffer flow surge (q<sub>2</sub> 0.55 → 1.6 mL/s) | Step |
| F2 | Acid concentration +25 % (unmeasured) | Step |
| F3 | Base titrant weakened −20 % | Step |
| F4 | pH electrode drift (+0.6 pH/h) | Sensor |
| F5 | pH electrode coating (lag 10 → 60 s) | Sensor |
| F6 | Base pump stuck | Actuator |
| F7 | Acid wastewater flow +25 % (measured) | Step |
| F8 | Outlet valve stiction (3 % dead band) | Actuator |
| F9 | Level transmitter bias +2 cm | Sensor |
| F10 | Random acid-concentration fluctuations | Random |
| F11 | Base contaminated with CO₂ (carbonate ×10) | Step |
| F12 | Probe moved downstream (dead time +20 s) | Sensor |

Faults act on the plant only. You can set the residual alarm threshold and re-synchronise the twin with the plant.

### View

Toggles for animated flows, instrument tags, actuator tags, unit names and a slow orbit, plus the indicator colour legend.

---

## 5. Right panel and top bar

**Inspector.** With nothing selected, it shows the plant overview:
- **KPIs:** measured and true pH, level, time in spec (pH 6–9) with off-spec volume, and the cost rate with the running total.
- **Gauges:** pH, base pump and level.
- **Details:** flows and residence time, true and estimated invariants, the EKF acid-load offset, the local titration slope, the controller and the twin residuals.

Selecting a unit shows its own details:
- **Tank:** W<sub>a</sub> and W<sub>b</sub> with their definitions, every species (H⁺, OH⁻, H₂CO₃, HCO₃⁻, CO₃²⁻) and the hydraulics.
- **Each feed:** flows, compositions, true against nominal strength, and cost.
- **pH cell:** measured against true pH, delay, lag and drift.
- **Outlet:** valve command and position, flow and discharge compliance.
- **Control PC:** mode, scheduled gain and NMPC cost.

**Trends** (5 min to 3 h): pH and level · manipulated inputs · reaction invariants (EKF against truth) · disturbances (acid-load estimate, true acid strength, true buffer flow) · cost and compliance · twin residuals. Set-points and true values are dashed, the pH 6–9 limits are drawn, and your actions are marked as vertical lines.

**Events** log set-point and mode changes, faults, alarms and interlock trips.

**∑ Equations** shows the invariant definitions, tank balances, the implicit charge balance with the live titration slope, PI and gain scheduling, invariant control, the EKF and NMPC formulations, and the twin residuals, all with live values.

---

## 6. Labs workspace

Every experiment runs on **copies** of the plant, so the live twin keeps running.

### 6.1 Identification & tuning
- **Test:** a base-flow step test from the live state or from pH 5, 6, 7, 8 or 9, on measured pH or on the invariant W<sub>a</sub>.
- **Fit:** FOPDT (K, τ, θ, R²) compared with the nominal titration slope, plus SIMC PI settings that you can apply to the PI or invariant loop. Apply is disabled when the fit is poor.
- **Gain map:** every pH test adds a dot to a log-scale map of |dpH/dq<sub>3</sub>| against operating pH, drawn over the nominal titration slope. Students see the gain vary more than tenfold.
- **Invariant output:** on W<sub>a</sub>, the gain is almost the same at every pH.

### 6.2 Control comparison
- **Setup:** PI, gain-scheduled PI, reaction-invariant PI, NMPC and open loop each run on a fresh plant at pH 7. You choose the duration.
- **Scenarios:** pH 7 → 8.5 · pH 7 → 6.3 · measured acid flow +25 % · hidden acid strength +25 % · buffer surge · weak titrant · random acid strength · extra probe dead time.
- **Outputs:**
  - Plots of pH (with the spec limits), base flow and level.
  - A table of IAE, maximum error, time off spec, base travel, cost and computing time.
  - A scenario-specific explanation.

**Typical result for pH 7 → 8.5:** the invariant PI has the lowest IAE. The fixed PI and gain-scheduled PI are slower; NMPC is fast but overshoots unless its move penalty is raised.

### 6.3 Titration & design
- **Titration curves:** pH against q<sub>3</sub> for buffer flows of 0, 0.55, 1.5 and 3 mL/s at an adjustable acid flow, with the live plant marked and the spec limits drawn.
- **Gain curves:** log₁₀ dpH/dq<sub>3</sub> against pH for the same buffer flows.
- **Design sweep:**
  - Choose buffer flow q<sub>2</sub> or tank cross-section A, then run a 30-min random acid-strength test at each design point with the PI or invariant controller.
  - Outputs: pH standard deviation, time off spec and cost (reagents plus the off-spec penalty).
  - The cheapest design that stays in spec more than 99.5 % of the time is highlighted. The best buffer flow can be applied to the live plant.

**Typical result:** with no buffer, the fixed PI goes unstable (the curve is far steeper than it was tuned for). Moderate buffering trades reagent cost for compliance.

### 6.4 Monitoring, EKF & diagnosis
- **PCA:** on pH, level, q<sub>1</sub>, q<sub>3</sub>, valve, q<sub>4</sub>, EKF Ŵ<sub>a</sub>, Ŵ<sub>b</sub> and the acid-load estimate, with T² and Q charts (99 % limits) and Q contributions.
- **EKF tracking:** Ŵ<sub>b</sub> against the true W<sub>b</sub>, plus the acid-load estimate.
- **Twin residuals:** pH, level, outlet flow (against C<sub>v</sub>·v·√h) and EKF acid load.
- **Fault-signature library:** each fault is simulated for 15 min on a copy with its own twin. Live residuals are ranked by cosine similarity. The lab lists dynamic faults that are invisible at steady state (probe lag and dead time, stuck pump).

**Observability lesson:** with one pH probe, the EKF cannot tell extra buffer from less acid. A buffer surge appears as a negative acid-load offset, while Ŵ<sub>b</sub> stays near nominal.

### 6.5 Hybrid modelling
- **Hidden chemistry:** the "real" wastewater has shifted equilibria (pK₁ 6.6, pK₂ 10.0), optionally with acetic acid (0.4 or 1.2 mM).
- **Campaign:** random base-flow steps with pH logged every 5 s.
- **Four models**, each simulated from the inputs alone on an unseen run (same range or a wider range):
  1. Textbook invariants and charge balance.
  2. Gray-box: pK₁ and pK₂ fitted by Gauss–Newton.
  3. A NARX neural network alone.
  4. Hybrid: the gray-box plus a neural network that corrects the charge balance as a function of the invariants.
- **Outputs:** RMSE on test, the fitted against the true pK values, and the training losses.

**Typical result:** textbook RMSE ≈ 0.7 pH, gray-box ≈ 0.02, NARX ≈ 0.04, hybrid ≈ 0.016. Mixing is known exactly, so the remaining uncertainty is in the static charge balance. When pK values are fitted far from the truth, they are compensating for missing structure.

---

## 7. What is under the hood

| Layer | Implementation |
|---|---|
| Model | Level h plus invariants W<sub>a</sub> and W<sub>b</sub> (plus a hidden weak-acid invariant W<sub>c</sub> in the "real" plant); outlet q<sub>4</sub> = C<sub>v</sub>·v·√h; time in seconds; concentrations in mM |
| Chemistry | Implicit charge balance solved by bisection (32 iterations) every step |
| Numerics | RK4 with Δt = 1 s; about 0.1 s of computing per simulated 10 min with PI, about 2 ms per simulated second with NMPC |
| Sensors | pH: 6-s transport delay, 10-s first-order electrode, 0.01 noise; level 0.04 cm noise; metered q<sub>1</sub>, q<sub>3</sub> and q<sub>4</sub> with 0.5–1 % noise |
| Actuators | Pump lag 2 s; valve lag 3 s; stiction and stuck-pump faults |
| Estimator | EKF on [h, W<sub>a</sub>, W<sub>b</sub>, d<sub>L</sub>] with an acid-load disturbance state; finite-difference Jacobians; measurements h and pH |
| Control | Velocity-form PI; gain scheduling from a precomputed slope table; invariant (Wiener-inverse) PI; NMPC (single shooting, move blocking, projected gradient, terminal cost, input target) |
| Twin | Parallel nominal model driven by the commanded inputs and the metered acid flow, with the same nominal probe dynamics; residuals filtered with τ = 60 s |
| Labs | FOPDT and SIMC; gain mapping; multi-strategy comparison; titration and design sweeps; PCA (T², Q, contributions); fault signatures; Gauss–Newton pK fitting; NARX and residual neural networks trained in the browser |
| Graphics | three.js, KaTeX, UW–Madison red/white UI, Red Hat typefaces |

---

## 8. Courses and suggested exercises

**Chemical engineering fundamentals / analytical chemistry**
- Titration curves, buffers and pK values; reaction invariants; why bicarbonate flattens the curve near pK₁.

**Process dynamics & control**
- Gain variation along the titration curve (Labs → Identification at several pHs); SIMC tuning that is right at one pH only.
- Gain scheduling and its weakness when buffering changes.
- Effect of measurement delay and electrode lag (F5, F12).

**Nonlinear and model-based control**
- Wiener models and inverse-based linearization (reaction-invariant control); NMPC with feedforward from a measured load; state estimation with an unknown load.

**Process design**
- Buffer dosing and tank size against controllability and cost (Labs → Titration & design); disturbance attenuation by holdup.

**Environmental engineering / wastewater**
- Discharge compliance (pH 6–9), off-spec volume and the reagent bill.

**Monitoring, fault detection and diagnosis**
- PCA, model residuals and signature-based isolation; sensor faults (F4, F9) against process faults (F1, F2); faults that are invisible at steady state.

**Data-driven & hybrid modelling**
- Gray-box parameter estimation of equilibrium constants; NARX models; hybrid residual correction; parameter compensation for missing structure.

**Suggested 50-minute session**

| Time | Activity |
|---|---|
| 0–10 min | Tour; titration curves for several buffer flows (Labs → Titration & design) |
| 10–20 min | Identification at pH 5, 7 and 9: build the gain map |
| 20–35 min | Control comparison: pH 7 → 8.5, then the buffer surge |
| 35–45 min | Design sweep on buffer flow: variability against cost |
| 45–50 min | Inject F4 against F2 and diagnose them with residuals |

---

## 9. Keyboard shortcuts

| Key | Action |
|---|---|
| **Space** | Play / pause |
| **E** | Equations panel |
| **L** | Labs |
| **Esc** | Close the panel, or return to the rig overview |

---

## 10. Reference tables

**Streams (Henson & Seborg 1994)**

| Stream | Composition | W<sub>a</sub> (mM) | W<sub>b</sub> (mM) | Nominal flow (mL/s) |
|---|---|---|---|---|
| q<sub>1</sub> acid | 3 mM HNO₃ | 3 | 0 | 16.6 |
| q<sub>2</sub> buffer | 30 mM NaHCO₃ | −30 | 30 | 0.55 |
| q<sub>3</sub> base | 3 mM NaOH + 0.05 mM NaHCO₃ | −3.05 | 0.05 | 15.6 |

**Tank and equilibria:** A = 207 cm², C<sub>v</sub>·v<sub>0</sub> = 8.75 mL/(s·cm<sup>½</sup>) (C<sub>v</sub> = 14 at full opening in the twin), h = 14 cm, pK₁ = 6.35, pK₂ = 10.33, pK<sub>w</sub> = 14.

**Limits used in the twin:** 0 ≤ q<sub>3</sub> ≤ 40 mL/s; 5 % ≤ valve ≤ 100 %; level alarms at 5 and 24 cm; interlock at 28 cm; discharge specification pH 6–9.

**Default prices (illustrative):** base 0.8 €/L, buffer 2.5 €/L, off-spec discharge 40 €/m³.

---

## 11. Limitations

- **Additions to the benchmark:** the probe delay and lag, outlet valve, sensors, faults, prices and interlock are teaching additions, not part of the published benchmark.
- **Ideal chemistry:** activity coefficients and temperature effects are ignored, as in the original benchmark.
- **EKF observability:** the EKF has a single disturbance state, so buffer and acid-strength changes cannot be separated with one pH probe.
- **NMPC solver:** a simple first-order method with limited iterations; it is not guaranteed to find the global optimum.
- **Approximate PCA limits:** they assume independent, Gaussian samples. Closed-loop data cause some false alarms.
- **Context-specific signatures:** fault signatures depend on the operating point and controller; rebuild them after changes.
- **No persistence:** reloading the page restarts the plant. Not for operational decisions.

---

## 12. The code in this folder

The published page is a single self-contained HTML file. The `Code/` subfolder holds the sources it is built from,
so the model, the estimator, the controllers and every lab algorithm can be read, checked and modified.

```
Code/
├── package.json          # three.js, KaTeX and esbuild; npm run build
├── build.mjs             # bundles src/ and writes ../pH Neutralization Reactor Digital Twin.html
├── tests/run_checks.mjs  # runs the model checks in Node, without a browser
└── src/
    ├── body.html         # the page markup (panels, tabs, canvases)
    ├── style.css         # the stylesheet
    ├── linalg.js         # small dense linear algebra
    ├── model.js          # the reaction-invariant model, the charge balance, steady …
    ├── estimator.js      # the extended Kalman filter on [h, Wa, Wb, acid load]
    ├── nmpc.js           # nonlinear MPC: single shooting with the charge balance …
    ├── plant.js          # the tank: RK4, the delayed and lagged probe, actuators, …
    ├── twin.js           # the parallel nominal model and its residuals
    ├── scene.js          # the 3D bench rig (three.js)
    ├── chart.js          # canvas charts for the trends and the labs
    ├── labtools.js       # FOPDT identification, neural network, PCA monitoring
    ├── labs.js           # the five labs: identification, control comparison, …
    └── main.js           # entry point: renderer, panels, inspector, trends, …
```

| File | What it contains |
|---|---|
| `src/linalg.js` | small dense linear algebra |
| `src/model.js` | the reaction-invariant model, the charge balance, steady states and the titration slope |
| `src/estimator.js` | the extended Kalman filter on [h, Wa, Wb, acid load] |
| `src/nmpc.js` | nonlinear MPC: single shooting with the charge balance inside the prediction |
| `src/plant.js` | the tank: RK4, the delayed and lagged probe, actuators, twelve faults, five strategies, the interlock and the cost |
| `src/twin.js` | the parallel nominal model and its residuals |
| `src/scene.js` | the 3D bench rig (three.js); it only displays the state of the plant |
| `src/chart.js` | canvas charts for the trends and the labs |
| `src/labtools.js` | FOPDT identification, neural network, PCA monitoring |
| `src/labs.js` | the five labs: identification, control comparison, titration and design, monitoring, hybrid |
| `src/main.js` | entry point: renderer, panels, inspector, trends, equations panel, simulation loop |

**Build it**

```bash
cd Code
npm install          # three.js, KaTeX, esbuild
npm run build        # writes ../pH Neutralization Reactor Digital Twin.html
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

`ph_neutralization_twin.pdf` is a presentation that walks through the system, the twin and the Labs, built in the UW–Madison beamer theme.

It is a ~1-hour walkthrough of the rig, the twin and every Labs tab, in seven parts:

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
- Hall, R. C., & Seborg, D. E. (1989). Modelling and self-tuning control of a multivariable pH neutralization process. Part I: Modelling and multiloop control. In *Proceedings of the American Control Conference*, 1822–1827.
- Henson, M. A., & Seborg, D. E. (1994). Adaptive nonlinear control of a pH neutralization process. *IEEE Transactions on Control Systems Technology*, 2(3), 169–182.
- Gustafsson, T. K., & Waller, K. V. (1983). Dynamic modeling and reaction invariant control of pH. *Chemical Engineering Science*, 38(3), 389–398.
- McAvoy, T. J., Hsu, E., & Lowenthal, S. (1972). Dynamics of pH in controlled stirred tank reactor. *Industrial & Engineering Chemistry Process Design and Development*, 11(1), 68–70.
- Henson, M. A., & Seborg, D. E. (Eds.) (1997). *Nonlinear Process Control*. Prentice Hall.
- Skogestad, S. (2003). Simple analytic rules for model reduction and PID controller tuning. *Journal of Process Control*, 13(4), 291–309.
- Psichogios, D. C., & Ungar, L. H. (1992). A hybrid neural network–first principles approach to process modeling. *AIChE Journal*, 38(10), 1499–1511.
- MacGregor, J. F., & Kourti, T. (1995). Statistical process control of multivariate processes. *Control Engineering Practice*, 3(3), 403–414.
