# Van de Vusse Reactor — Digital Twin

An interactive, browser-based digital twin of the **Van de Vusse reactor**, the classic benchmark for nonlinear process control. A jacketed CSTR converts cyclopentadiene (A) to the desired intermediate cyclopentenol (B), which reacts on to cyclopentanediol (C), while A also dimerises to dicyclopentadiene (D):

```
A  ──k₁──►  B  ──k₂──►  C            2 A  ──k₃──►  D
```

The twin has a 3D laboratory rig, a live four-state nonlinear simulator, an extended Kalman filter, decentralised PI, linear MPC and nonlinear MPC, 12 plant faults, a parallel-model twin for diagnosis, and a **Labs** workspace for identification, controller comparison, steady-state optimization, monitoring and hybrid modelling.

The twin is one self-contained HTML file (`Van de Vusse Reactor Digital Twin.html`). Open it in any modern desktop browser. There is nothing to install and no server.

> **Fidelity.**
> - **Model:** the four-state model (c<sub>A</sub>, c<sub>B</sub>, T, T<sub>K</sub>) with the kinetic and physical parameters of Chen et al. (1995), as used in the benchmark of Klatt & Engell (1998).
> - **Operating point:** the twin starts at the published operating point (c<sub>A</sub> ≈ 2.14, c<sub>B</sub> ≈ 1.09 mol/L, T ≈ 114.2 °C, T<sub>K</sub> ≈ 112.9 °C, F/V<sub>R</sub> ≈ 14.19 h⁻¹, Q̇<sub>K</sub> ≈ −1113.5 kJ/h) and holds it at steady state.
> - **Additions for teaching:** sensor noise, a sampled and delayed c<sub>B</sub> analyser, actuator limits, a temperature interlock, an economic margin and 12 faults. These are not part of the original benchmark.
> - **Approximations:** the passive by-products C and D are tracked for display only. The operating margin uses illustrative prices, not market data.

> **This folder also contains** the sources the page is built from (`Code/`) and a ~1-hour walkthrough presentation (`van_de_vusse_twin.pdf`). The concept of a digital twin used here — data, physics, decisions, visualization and inference — follows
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

1. **Open the page.** The reactor starts at the published operating point under **decentralised PI** control (T ← Q̇<sub>K</sub>, c<sub>B</sub> ← D), with c<sub>B</sub> fed back from the EKF. The clock runs at **1 s = 5 min**.
2. **Look around.** Drag to orbit, scroll to zoom, right-drag to pan. The bottom bar flies to the reactor, thermostat, feed system, analyser and control PC. The reactor contents change colour from cream (A) to UW red (B) and brown (C, D).
3. **Change the product set-point.** In **Operate → Scenarios**, click *c<sub>B</sub> 1.09 → 1.00*. The target steady state moves to D ≈ 27.8 h⁻¹ on the high-throughput branch.
4. **Switch controller.** In **Control**, choose *Nonlinear MPC*. Its predicted c<sub>B</sub> and T at the horizon end are shown under the tuning box.
5. **Inject a hidden disturbance.** Click *Feed c<sub>A0</sub> −0.7 (hidden)*. The EKF estimates the drop (alarm chip *EKF Δc<sub>A0</sub>*), c<sub>B</sub> = 1.09 becomes unreachable, and NMPC settles at the best value it can reach.
6. **Open the Labs** (white **Labs** button, or press **L**).

---

## 2. The process

```
  feed A (c_A0, T0) ──► metering pump ──► pre-heater ──►┐
                                                        ▼
                         ┌──────── jacket (T_K) ◄──── thermostat, Q̇_K ≤ 0
                         │  ┌─────────────────┐
                         │  │ R-1  10 L CSTR  │ ──► overflow ──► product (A, B, C, D)
                         │  │  T, c_A, c_B    │
                         │  └─────────────────┘
                         └────────────────── stirrer · thermocouple · HPLC sample line
```

- **Reactions:** A → B (k₁, endothermic, ΔH = +4.2 kJ/mol); B → C (k₂, ΔH = −11.0 kJ/mol); 2A → D (k₃, ΔH = −41.85 kJ/mol). All rates follow Arrhenius laws.
- **Inputs:** dilution rate D = F/V<sub>R</sub> (3 to 35 h⁻¹) and jacket heat Q̇<sub>K</sub> (−9000 to 0 kJ/h; the rig can only cool).
- **Outputs:** reactor temperature T (fast, noisy), jacket temperature T<sub>K</sub>, and c<sub>B</sub> from an online HPLC (one sample every 2 min, result 2 min later).
- **Why it is a benchmark:**
  - **Input multiplicity.** At fixed T, c<sub>B</sub> has a maximum in D. Short residence leaves A unconverted, long residence lets B over-react to C. Any c<sub>B</sub> below the maximum is reached by two dilution rates (the *high* and *low* branches).
  - **Gain sign change.** The steady-state gain ∂c<sub>B</sub>/∂D is negative on the high branch, positive on the low branch and zero at the maximum.
  - **Non-minimum phase.** On the low branch the D → c<sub>B</sub> response has a right-half-plane zero: c<sub>B</sub> first moves the wrong way.
  - **Interaction.** D also moves T (through convection and reaction heat), so the two loops interact.

---

## 3. Screen layout and navigation

| Area | Content |
|---|---|
| **Top bar** | Play/pause; plant time (h · min); speed (real time, 1 s = 1 min, 5 min, 15 min or 1 h); ⏩ +1 h; Reset; ∑ Equations; **Labs**; alarm chips (hover for the full text) |
| **Left panel** | Operate · Control · Faults · View |
| **3D rig** | Fume hood with lattice; 10-L jacketed glass CSTR with baffles, a rotating impeller, stirrer motor, thermocouple and relief valve; jacket fluid coloured by T<sub>K</sub> (pale = cold, red = hot); swirling liquid surface; feed reservoir on a balance, peristaltic pump with a turning rotor, glowing pre-heater coil; overflow product vessel that fills; thermostat with a live display and hoses; online HPLC cabinet with sample line; control PC with a live c<sub>B</sub> trend. Live tags: TI-1 (T), TI-2 (T<sub>K</sub>), FI-1 (F), Q̇<sub>K</sub>, AI-1 (HPLC c<sub>B</sub>), EKF ĉ<sub>A</sub> and ĉ<sub>B</sub>, feed T<sub>0</sub>. |
| **Right panel** | Inspector (with a live close-up), then **Trends** and **Events** |

**Mouse:** drag to orbit · scroll to zoom · right-drag to pan · click a unit to inspect it · double-click to fly to it · **Esc** for the overview.

---

## 4. Left panel: Operate, Control, Faults, View

### Operate

| Control | What it does |
|---|---|
| **Product c<sub>B</sub>** set-point | 0.60 to 1.15 mol/L. Values above the maximum at the chosen temperature are flagged as infeasible. |
| **Reactor temperature T** set-point | 100 to 135 °C. Temperatures that would need heating (Q̇<sub>K</sub> > 0) are flagged as infeasible. |
| **Operating branch** | *High throughput* (D above the c<sub>B</sub> maximum) or *Low throughput* (D below it). Sets the target steady state and the sign of the composition loop. |
| **Feed c<sub>A0</sub>, T<sub>0</sub>** | Feed changes the twin is told about (the nominal model is updated). |
| **Steady-state note** | Target D, F, Q̇<sub>K</sub> and T<sub>K</sub>, and the maximum reachable c<sub>B</sub> at the set-point temperature. |
| **Scenarios** | c<sub>B</sub> 1.09 → 1.00 · T → 110 °C with c<sub>B</sub> 1.00 · Push to the c<sub>B</sub> maximum · Switch to the low branch · Feed c<sub>A0</sub> −0.7 (hidden, F3) · Hot feed +8 °C (hidden, F4) |

### Control

| Mode | Description |
|---|---|
| **Manual** | Sliders for D and Q̇<sub>K</sub>; inputs are held otherwise. |
| **Decentralised PI** | TC-1: T → Q̇<sub>K</sub> (K<sub>c</sub> 400 (kJ/h)/K, τ<sub>I</sub> 3 min). AC-1: c<sub>B</sub> → D (K<sub>c</sub> 40 h⁻¹/(mol/L), τ<sub>I</sub> 9 min), reverse-acting on the high branch and direct-acting on the low branch. Anti-windup by conditional integration; live IAE over the last hour. |
| **Linear MPC** | Linearised at the target steady state, discretised at T<sub>s</sub> = 20 s, horizon 30 steps with 6 move blocks. Box constraints on D and Q̇<sub>K</sub>; the QP is solved by accelerated projected gradient. The EKF feed-concentration estimate enters as a measured disturbance, which makes it offset-free near the operating point. |
| **Nonlinear MPC** | Single shooting with the full RK4 model, 24 steps × 20 s, 5 move blocks, projected gradient with backtracking (about 2 ms per move). Uses the EKF state and both feed-offset estimates. A terminal cost on c<sub>A</sub> and a soft target on D keep it on the chosen branch; a soft penalty holds T below 140 °C. |

Common settings: **c<sub>B</sub> feedback** from the EKF (every 5 s) or straight from the HPLC (sampled and delayed); MPC weights q<sub>B</sub>, q<sub>T</sub>, move penalty r and sample time. If T exceeds **150 °C** the interlock trips: feed stops and full cooling is applied until you reset it.

### Faults

| # | Fault | Type |
|---|---|---|
| F1 | Jacket fouling (k<sub>w</sub> −35 %) | Step |
| F2 | Kinetic drift: k₁ −25 % over 3 h (inhibitor) | Slow drift |
| F3 | Feed concentration drop (c<sub>A0</sub> 5.1 → 4.4 mol/L) | Step |
| F4 | Feed temperature +8 °C (pre-heater) | Step |
| F5 | Feed pump degraded (actual flow −15 %) | Step |
| F6 | Cooling capacity limit (Q̇<sub>K</sub> ≥ −2500 kJ/h) | Step |
| F7 | Reactor temperature sensor bias +1.5 °C | Sensor |
| F8 | c<sub>B</sub> analyser drift (+0.2 mol/L per h) | Sensor |
| F9 | Jacket temperature sensor frozen | Sensor |
| F10 | Stirrer failure (heat transfer −60 %) | Step |
| F11 | Random feed-concentration fluctuations | Random |
| F12 | Exothermic impurity in feed (+1500 kJ/h) | Step |

Faults act on the plant only. You can set the residual alarm threshold and re-synchronise the twin with the plant.

### View

Toggles for animated flows, instrument tags, actuator tags, unit names and a slow orbit, plus a colour legend.

---

## 5. Right panel and top bar

**Inspector.** With nothing selected, it shows the reactor overview:
- **KPIs:** c<sub>B</sub> (EKF and HPLC), T, production of B and operating margin.
- **Gauges:** temperature against the alarm and trip limits, D within its range, and cooling used.
- **True state:** c<sub>A</sub>–c<sub>D</sub>, T, T<sub>K</sub>, selectivity and yield.
- **Estimator:** EKF estimates against the true feed.
- **Operation:** controller, c<sub>B</sub> source, branch and twin residuals.

Selecting a unit shows its own details:
- **Reactor:** concentrations, the three reaction rates and rate constants, heat released, residence time and the target steady state.
- **Thermostat:** commanded and delivered Q̇<sub>K</sub>, T<sub>K</sub> and k<sub>w</sub>A<sub>R</sub>.
- **Feed, product, analyser and control PC:** flows, concentrations, analyser drift and MPC status.

**Trends** (15 min to 24 h): concentrations · temperatures · manipulated inputs · economics · EKF estimates against truth · twin residuals. Set-points and true values are dashed; your actions are marked as vertical lines.

**Events** log set-point and mode changes, faults, alarms and interlock trips.

**∑ Equations** shows the kinetics, the material and energy balances, the closed-form steady state with the c<sub>B</sub> maximum, the live D → c<sub>B</sub> gain and right-half-plane zero, the EKF, the MPC problem, the operating margin and the twin residuals, all with live values.

---

## 6. Labs workspace

Every experiment runs on **copies** of the plant, so the live twin keeps running.

### 6.1 Identification & tuning

- **Pairs:** D → c<sub>B</sub>, Q̇<sub>K</sub> → T or D → T.
- **Starting point:** the live state, the high or low branch at c<sub>B</sub> = 1.00, or the c<sub>B</sub> maximum.
- **What it reports:**
  - A FOPDT fit (K, τ, θ, R²) next to the linearised-model gain.
  - Detection of inverse response, with the right-half-plane zero of the linear model.
  - A plot of steady-state c<sub>B</sub> and ∂c<sub>B</sub>/∂D along D, marking the test point.
  - SIMC PI settings for the chosen τ<sub>c</sub>, which you can apply to the live loop. Apply is disabled when the fit is poor (R² < 0.6), as happens near the maximum.

### 6.2 Control comparison

- **Setup:** PI, linear MPC, NMPC and open loop each run on a fresh reactor at the nominal point. You choose the duration and the c<sub>B</sub> feedback source.
- **Scenarios:** c<sub>B</sub> step · lower temperature · branch switch · F3 · F4 · F2 · F12 · F6 with a colder set-point.
- **Outputs:**
  - Plots of c<sub>B</sub>, T and D.
  - A table of IAE (c<sub>B</sub> and T), maximum T, final c<sub>B</sub>, mean margin, input travel and computing time.
  - A scenario-specific explanation.

**Typical result:** all three controllers handle a small set-point change. Under a hidden feed drop or catalyst loss, the PI and linear MPC drive D to its lower limit, which is the wrong direction once c<sub>B</sub> = 1.09 is unreachable. NMPC settles near the new maximum.

### 6.3 Steady state & optimization

- **Operating map:**
  - c<sub>B</sub> against D for five temperatures. Curves are dashed where the jacket would need heating or more than 9000 kJ/h of cooling.
  - The locus of c<sub>B</sub> maxima.
  - The live plant and the optimum.
- **Margin and duty:** the margin Φ against D, and the jacket duty needed against D.
- **Optimizer:**
  - **Objectives:** maximum margin, maximum production of B, or maximum c<sub>B</sub>.
  - **Settings:** prices of B and A, cooling cost, and an upper limit on T.
  - **Method:** grid search plus pattern search.
- **Adaptive RTO:** an option corrects the feed with the EKF's Δĉ<sub>A0</sub>.
- **Apply:** the optimum is sent to the live plant as set-points with the right branch (and the prices).
- **Default result:** the economic optimum lies on the high branch at the edge of adiabatic operation (Q̇<sub>K</sub> ≈ 0).

### 6.4 Monitoring, EKF & diagnosis

- **PCA:**
  - Variables: T, T<sub>K</sub>, F, Q̇<sub>K</sub>, HPLC c<sub>B</sub>, EKF ĉ<sub>A</sub>, ĉ<sub>B</sub>, Δĉ<sub>A0</sub> and ΔT̂<sub>0</sub>.
  - Trained on live history, with T² and Q charts (99 % limits) and Q contributions.
- **EKF tracking:** ĉ<sub>B</sub> and Δĉ<sub>A0</sub> plotted against the truth.
- **Twin residuals:** T, T<sub>K</sub>, HPLC c<sub>B</sub>, Δĉ<sub>A0</sub> and ΔT̂<sub>0</sub>, each normalised.
- **Fault-signature library:**
  - Each fault is simulated for 45 min on a copy with its own twin.
  - Live residuals are ranked by cosine similarity.
  - The lab lists faults whose signatures stay below threshold, because feedback and the EKF absorb them.

### 6.5 Hybrid modelling

- **Hidden kinetics:** the "real" reactor is given kinetics that differ from the textbook model, at three levels:
  - Catalyst ageing: k₁ −15 %, k₃ +30 %.
  - The above plus a higher activation energy for B → C.
  - A strong mismatch.
- **Campaign:** random steps in D and Q̇<sub>K</sub>, with all states sampled every 30 s.
- **Four models**, each simulated from the inputs alone on an unseen run (same region, or hotter and faster):
  1. Textbook physics.
  2. Gray-box: k₁, k₂ and k₃ multipliers fitted by Gauss–Newton on one-step predictions.
  3. A neural network alone.
  4. Hybrid: the gray-box plus a neural network trained on its residuals.
- **Outputs:** RMSE of c<sub>B</sub> and T, the fitted against the true multipliers, and the training losses.

**Typical result:** textbook physics is far off (RMSE c<sub>B</sub> ≈ 0.16 mol/L, T ≈ 4 K). Gray-box, neural-net-only and hybrid models are all within about 0.015–0.02 mol/L on the same region, with the hybrid best. Choose the hotter test conditions to probe extrapolation.

---

## 7. What is under the hood

| Layer | Implementation |
|---|---|
| Model | 4 ODEs (c<sub>A</sub>, c<sub>B</sub>, T, T<sub>K</sub>) plus passive c<sub>C</sub>, c<sub>D</sub>; Arrhenius kinetics; Chen et al. (1995) parameters; time in hours |
| Numerics | RK4 with Δt = 1 s; about 0.25 s of computing per simulated hour, including the EKF (about 0.5 s with NMPC) |
| Sensors | T and T<sub>K</sub> with noise every second; HPLC c<sub>B</sub> and c<sub>A</sub> every 2 min with a 2-min delay; F with 0.5 % noise |
| Estimator | EKF on [c<sub>A</sub>, c<sub>B</sub>, T, T<sub>K</sub>, Δc<sub>A0</sub>, ΔT<sub>0</sub>]; Jacobians by finite differences; T and T<sub>K</sub> updates every second, HPLC updates on arrival |
| Control | PI (5 s); linear MPC (offset-free with the Δc<sub>A0</sub> disturbance, accelerated projected-gradient QP); NMPC (single shooting, move blocking, projected gradient with backtracking, terminal cost) |
| Steady state | Closed form at fixed T; c<sub>B</sub> maximum by ternary search; branch selection by bisection |
| Safety | High-temperature alarm at 140 °C; interlock at 150 °C |
| Twin | Parallel nominal model driven by the commanded inputs; residuals filtered with τ = 6 min |
| Labs | FOPDT and SIMC; linearisation, gains and zeros; grid and pattern-search RTO; PCA (T², Q, contributions); fault signatures; Gauss–Newton gray-box fitting; neural networks trained in the browser |
| Graphics | three.js, KaTeX, UW–Madison red/white UI, Red Hat typefaces |

---

## 8. Courses and suggested exercises

**Chemical reaction engineering**
- Series–parallel reactions and selectivity: find the residence time that maximises c<sub>B</sub>, and explain it with the closed-form steady state.
- Temperature effects: how k₁, k₂ and k₃ change with T and move the maximum (Labs → Steady state).
- Energy balance: adiabatic operation and why the rig cannot run hotter than about 116 °C on the high branch at c<sub>B</sub> = 1.0.

**Process dynamics & control**
- Gain sign change and non-minimum-phase behaviour (Labs → Identification on both branches).
- SIMC tuning and its failure near the optimum (zero gain).
- Interaction between the T and c<sub>B</sub> loops; decentralised against multivariable control.

**Advanced and model predictive control**
- Linear MPC against NMPC far from the linearisation point; offset-free MPC with a disturbance model; constraint handling (F6).
- State estimation: an EKF with a slow, delayed analyser, and augmented disturbance states.

**Process optimization / RTO**
- Economic optimization over D and T; active constraints; price sensitivity; adaptive RTO with estimated disturbances.

**Monitoring, fault detection and diagnosis**
- PCA, model residuals and signature-based isolation; why feedback hides faults; sensor faults against process faults (F7 against F4).

**Data-driven & hybrid modelling**
- Gray-box parameter estimation, black-box neural networks and hybrid residual models; extrapolation.

**Suggested 50-minute session**

| Time | Activity |
|---|---|
| 0–10 min | Tour of the rig; the c<sub>B</sub>–D curve in the equations panel and Labs → Steady state |
| 10–20 min | Identification on the high and low branches: sign change and inverse response |
| 20–35 min | Control comparison: set-point step, then the hidden feed drop (F3) |
| 35–45 min | RTO: maximise the margin, apply it, and watch NMPC take the plant there |
| 45–50 min | Inject F7 against F4 and diagnose them with residuals |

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

**Kinetic parameters (Chen et al. 1995)**

| Reaction | k<sub>i0</sub> | E<sub>i</sub>/R (K) | ΔH (kJ/mol) |
|---|---|---|---|
| A → B | 1.287 × 10¹² h⁻¹ | 9758.3 | +4.2 |
| B → C | 1.287 × 10¹² h⁻¹ | 9758.3 | −11.0 |
| 2A → D | 9.043 × 10⁹ L/(mol·h) | 8560 | −41.85 |

**Physical parameters:** ρ = 0.9342 kg/L, c<sub>p</sub> = 3.01 kJ/(kg·K), k<sub>w</sub> = 4032 kJ/(h·m²·K), A<sub>R</sub> = 0.215 m², V<sub>R</sub> = 10 L, m<sub>K</sub> = 5 kg, c<sub>pK</sub> = 2.0 kJ/(kg·K), c<sub>A0</sub> = 5.1 mol/L, T<sub>0</sub> = 104.9 °C.

**Operating point:** c<sub>A</sub> 2.14 mol/L, c<sub>B</sub> 1.09 mol/L, T 114.2 °C, T<sub>K</sub> 112.9 °C, D 14.19 h⁻¹, Q̇<sub>K</sub> −1113.5 kJ/h.

**Limits used in the twin:** 3 ≤ D ≤ 35 h⁻¹; −9000 ≤ Q̇<sub>K</sub> ≤ 0 kJ/h; alarm at T = 140 °C; trip at 150 °C.

**Default prices (illustrative):** B 20 €/mol, A 3 €/mol, cooling 10 €/MJ.

---

## 11. Limitations

- **Additions to the benchmark:** sensors, faults, prices, the interlock and the 3D rig are teaching additions, not part of the published benchmark.
- **Cooling only:** heating is not possible, so some set-points are infeasible by design.
- **NMPC solver:** a simple first-order method with limited iterations. It is not guaranteed to find the global optimum, and the terminal cost and input target are what keep it on the intended branch.
- **Linear MPC:** it is relinearised only when set-points change.
- **Approximate PCA limits:** they assume independent, Gaussian samples. Closed-loop data cause some false alarms.
- **Context-specific signatures:** fault signatures depend on the operating point and controller; rebuild them after changes.
- **Browser compute:** long lab runs take a few seconds to tens of seconds, depending on the computer.
- **No persistence:** reloading the page restarts the plant. Not for operational decisions.

---

## 12. The code in this folder

The published page is a single self-contained HTML file. The `Code/` subfolder holds the sources it is built from,
so the model, the estimator, the controllers and every lab algorithm can be read, checked and modified.

```
Code/
├── package.json          # three.js, KaTeX and esbuild; npm run build
├── build.mjs             # bundles src/ and writes ../Van de Vusse Reactor Digital Twin.html
├── tests/run_checks.mjs  # runs the model checks in Node, without a browser
└── src/
    ├── body.html         # the page markup (panels, tabs, canvases)
    ├── style.css         # the stylesheet
    ├── linalg.js         # small dense linear algebra
    ├── model.js          # Arrhenius kinetics, material and energy balances, …
    ├── estimator.js      # the extended Kalman filter on [cA, cB, T, TK, ΔcA0, ΔT0]
    ├── mpc.js            # linear MPC (condensed QP) and nonlinear MPC (single …
    ├── plant.js          # the reactor: RK4, sensors, the delayed HPLC, twelve …
    ├── twin.js           # the parallel nominal model and its residuals
    ├── scene.js          # the 3D rig (three.js)
    ├── chart.js          # canvas charts for the trends and the labs
    ├── labtools.js       # FOPDT identification, neural network, PCA monitoring
    ├── labs.js           # the five labs: identification, control comparison, steady …
    └── main.js           # entry point: renderer, panels, inspector, trends, …
```

| File | What it contains |
|---|---|
| `src/linalg.js` | small dense linear algebra |
| `src/model.js` | Arrhenius kinetics, material and energy balances, closed-form steady states, the c_B maximum, branch selection and linearisation |
| `src/estimator.js` | the extended Kalman filter on [cA, cB, T, TK, ΔcA0, ΔT0] |
| `src/mpc.js` | linear MPC (condensed QP) and nonlinear MPC (single shooting, move blocking) |
| `src/plant.js` | the reactor: RK4, sensors, the delayed HPLC, twelve faults, four controllers, the interlock, the margin and the history |
| `src/twin.js` | the parallel nominal model and its residuals |
| `src/scene.js` | the 3D rig (three.js); it only displays the state of the plant |
| `src/chart.js` | canvas charts for the trends and the labs |
| `src/labtools.js` | FOPDT identification, neural network, PCA monitoring |
| `src/labs.js` | the five labs: identification, control comparison, steady state and RTO, monitoring, hybrid |
| `src/main.js` | entry point: renderer, panels, inspector, trends, equations panel, simulation loop |

**Build it**

```bash
cd Code
npm install          # three.js, KaTeX, esbuild
npm run build        # writes ../Van de Vusse Reactor Digital Twin.html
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

`van_de_vusse_twin.pdf` is a presentation that walks through the system, the twin and the Labs, built in the UW–Madison beamer theme.

It is a ~1-hour walkthrough of the reactor, the twin and every Labs tab, in seven parts:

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
- van de Vusse, J. G. (1964). Plug-flow type reactor versus tank reactor. *Chemical Engineering Science*, 19(12), 994–996.
- Engell, S., & Klatt, K.-U. (1993). Nonlinear control of a non-minimum-phase CSTR. In *Proceedings of the American Control Conference*, 2941–2945.
- Chen, H., Kremling, A., & Allgöwer, F. (1995). Nonlinear predictive control of a benchmark CSTR. In *Proceedings of the 3rd European Control Conference*, Rome, 3247–3252.
- Klatt, K.-U., & Engell, S. (1998). Gain-scheduling trajectory control of a continuous stirred tank reactor. *Computers & Chemical Engineering*, 22(4–5), 491–502.
- Rawlings, J. B., Mayne, D. Q., & Diehl, M. M. (2017). *Model Predictive Control: Theory, Computation, and Design* (2nd ed.). Nob Hill Publishing.
- Skogestad, S. (2003). Simple analytic rules for model reduction and PID controller tuning. *Journal of Process Control*, 13(4), 291–309.
- Psichogios, D. C., & Ungar, L. H. (1992). A hybrid neural network–first principles approach to process modeling. *AIChE Journal*, 38(10), 1499–1511.
- MacGregor, J. F., & Kourti, T. (1995). Statistical process control of multivariate processes. *Control Engineering Practice*, 3(3), 403–414.
