# Quadruple-Tank Process — Digital Twin

An interactive, browser-based digital twin of **Johansson's quadruple-tank process** (Johansson, 2000), the classic laboratory benchmark for **multivariable control, interaction and non-minimum-phase behaviour**. It combines a 3D lab rig, a live nonlinear simulator, four controller types (manual, decentralized PI, decoupled PI and constrained MPC), twelve faults, a state estimator, and a **Labs** workspace for identification, controller comparison, design optimization, fault diagnosis and hybrid modelling.

The twin is a single self-contained HTML file (`Quadruple Tank Digital Twin.html`). Open it in any modern desktop browser. There is nothing to install and no server.

> **Fidelity.** The simulator solves the nonlinear mass balances of Johansson (2000) with the published parameters and both published operating points (P− and P+). The linearised time constants, gains, zeros and relative gain array (RGA) it reports match the paper: for example T = 63/90/24/30 s and λ₁₁ = 1.40 in P−; a right-half-plane zero at +0.013 s⁻¹ and λ₁₁ = −0.64 in P+. An optional "real-rig non-idealities" switch adds effects the textbook model leaves out, for hybrid-modelling exercises.

> **This folder also contains** the sources the page is built from (`Code/`) and a ~1-hour walkthrough presentation (`quadruple_tank_twin.pdf`). The concept of a digital twin used here — data, physics, decisions, visualization and inference — follows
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
10. [Variable reference](#10-variable-reference)
11. [Limitations](#11-limitations)
12. [The code in this folder](#12-the-code-in-this-folder)
13. [Slides](#13-slides)
14. [References](#14-references)

---

## 1. Quick start

1. **Open the page.** The rig starts at the **P− (minimum-phase)** operating point of Johansson (2000), with decentralized PI control (h₁ ← v₁, h₂ ← v₂) using Johansson's own tuning. The clock runs at **5×**.
2. **Look around.** Drag to orbit, scroll to zoom, right-drag to pan. The bottom bar flies to the upper tanks, the lower tanks, either pump-and-valve set, or the DAQ/PC.
3. **Step a set-point.** In **Operate → Scenarios**, click *h₁ +2 cm*. Watch tank 1 rise, and tank 2 move too, because the loops interact through the cross-feed.
4. **Switch to P+.** Click *P+ non-minimum phase*. The inspector now shows a **right-half-plane zero** and λ₁₁ < 0. Step *h₁ +2 cm* again: h₁ first goes the wrong way (inverse response), and the diagonal PI is very slow.
5. **Try MPC.** In **Control**, select *Model predictive control*. The level trend now shows the controller's prediction in a shaded band.
6. **Open the Labs** (white **Labs** button, or press **L**).

---

## 2. The process

```
            ┌────────── pump 1 → V1 ──────────────┐   ┌────────── pump 2 → V2 ─────────────┐
            │  (1−γ₁) to tank 4 (upper, right)    │   │  (1−γ₂) to tank 3 (upper, left)     │
            │                                     ▼   ▼                                     │
            │                 TANK 3 ─────────────┐   ┌───────────── TANK 4                 │
            │                    │ drains into    │   │   drains into │                     │
            │ γ₁ to tank 1       ▼                    ▼               │      γ₂ to tank 2   │
            └──────────────► TANK 1                 TANK 2 ◄──────────┘◄────────────────────┘
                                │                      │
                                └────────► SUMP ◄──────┘  ← both pumps draw from the sump
```

Two pumps (inputs v₁, v₂, 0–10 V) feed four tanks through two **three-way valves**. Valve 1 sends a fraction **γ₁** of pump 1's flow to tank 1 and the rest to tank 4. Valve 2 sends **γ₂** of pump 2's flow to tank 2 and the rest to tank 3. Upper tanks drain into the lower tanks, and the lower tanks drain to the sump. The controlled outputs are the lower-tank levels h₁ and h₂.

**Key result (Johansson 2000).** The valve splits decide where the multivariable zero lies:

| γ₁ + γ₂ | Zero | Behaviour | RGA λ₁₁ | Natural pairing |
|---|---|---|---|---|
| 1 < γ₁+γ₂ ≤ 2 (e.g. **P−**: 0.70 + 0.60) | left half-plane | minimum phase, easy to control | > 1 (1.40) | h₁←v₁, h₂←v₂ |
| 0 ≤ γ₁+γ₂ < 1 (e.g. **P+**: 0.43 + 0.34) | **right half-plane** | non-minimum phase, inverse response, limited bandwidth | < 0 (−0.64) | h₁←v₂, h₂←v₁ |

The same physical rig turns from "easy" into "hard" just by turning two valves. That is why it is used so widely in teaching.

---

## 3. Screen layout and navigation

| Area | Content |
|---|---|
| **Top bar** | Play/pause, rig clock, speed (1×, 5×, 20×, 60×), ⏩ +10 min, Reset, ∑ Equations, **Labs**, alarm chips |
| **Left panel** | Operate · Control · Faults · View |
| **3D rig** | Transparent tanks with live water levels and scale strips; falling water jets sized by flow; pumps that spin with voltage; three-way valve levers that turn with γ; animated pipe flows; level transmitters LT-1…4; EKF estimates ĥ₃, ĥ₄; pump voltage and flow tags; a DAQ/PC whose screen shows the live trend |
| **Right panel** | Inspector for the selected item (with a live close-up), then charts: **Trends** and **Events** |

**Mouse:** drag to orbit · scroll to zoom · right-drag to pan · click a tank, pump, valve, sump or DAQ to inspect it · double-click to fly to it · **Esc** to return to the rig overview.

Tank radii are drawn 1.4× real size so the water is visible; levels are to scale (1 cm of water = 1 cm on the scale strip).

---

## 4. Left panel: Operate, Control, Faults, View

### Operate

- **Configuration:** buttons for **P−** and **P+**. Each loads Johansson's valve splits, pump constants and set-points. A live note shows γ₁+γ₂, minimum or non-minimum phase, both zeros and the RGA λ₁₁.
- **Valve splits** γ₁ and γ₂ (0.05–0.95): move them continuously to watch the zero cross into the right half-plane.
- **Set-points** h₁ and h₂ (2–19 cm), with the steady-state pump voltages and upper-tank levels they require, and a warning if they are unreachable (pumps outside 0–10 V or an upper tank overflowing).
- **Scenarios:** h₁ +2 cm, h₂ +2 cm, both +1.5 cm, back to nominal.
- **Real-rig non-idealities:** a level-dependent discharge coefficient, a nonlinear pump curve with dead-zone, and valve leakage. The textbook model does not include these.

### Control

| Mode | What it does |
|---|---|
| **Manual** | Open loop; a slider for each pump |
| **Decentralized PI** | Two PI loops with anti-windup. **Pairing**: diagonal (h₁←v₁, h₂←v₂) or off-diagonal (h₁←v₂, h₂←v₁). K<sub>c</sub> and τ<sub>I</sub> are editable, with a running IAE. **Auto-tune (SIMC)** derives settings from the linearised model. Defaults for the diagonal pairing are Johansson's settings, including the negative, slow loop-2 gain he needed in P+. |
| **Decoupled PI** | v = v<sub>ss</sub>(r) + G(0)⁻¹w, with one PI per virtual input w<sub>i</sub>, so each loop sees unit gain at steady state |
| **MPC** | Constrained linear MPC: T<sub>s</sub> = 3 s, 80-step (4 min) horizon with 9 move blocks, inputs held within 0–10 V, a soft limit keeping the upper tanks below 19 cm, and a Kalman filter with output-disturbance states for offset-free tracking. Weights q₁, q₂ (tracking) and r (move suppression) are adjustable. Its predictions are drawn on the level trend. |

Mode switches are bumpless and logged.

### Faults

| F | Fault | Type | F | Fault | Type |
|---|---|---|---|---|---|
| 1 | Leak in tank 1 | Step | 7 | Level sensor 1 bias (+1.5 cm) | Sensor |
| 2 | Partial clog, tank 3 outlet | Step | 8 | Level sensor 2 drift (+0.1 cm/min) | Sensor |
| 3 | Partial clog, tank 2 outlet | Step | 9 | Level sensor 4 frozen | Sensor |
| 4 | Pump 1 wear (−20 % flow) | Step | 10 | Inflow disturbance into tank 3 | Step |
| 5 | Pump 2 trip | Step | 11 | Random inflows into tanks 3 and 4 | Random |
| 6 | Valve 1 split drift | Slow drift | 12 | Measurement noise ×5 | Sensor |

The twin is not told which fault is active. It raises a **model-residual alarm** when the measured levels drift from its own nominal model by more than an adjustable threshold. **Re-synchronise** resets that model to the measured levels.

### View

Toggles for pipe-flow animation, instrument tags, valve tags, equipment names and slow orbit.

---

## 5. Right panel and top bar

- **Overview inspector:**
  - h₁ and h₂ against their set-points
  - transmission zero (left or right half-plane) and RGA λ₁₁ with the suggested pairing
  - level gauges for all four tanks
  - pump voltages and flows, valve splits
  - linearised time constants T₁…T₄ and the steady-state gain matrix G(0)
  - IAE over the last 5 minutes
- **Unit inspectors:**
  - **Tanks:** measured level, EKF estimate, residual, in- and outflows, overflow, area, outlet and time constant
  - **Pumps:** voltage, command, flow, split to each tank
  - **Valves:** split and branch flows
  - **Sump:** return flow and pump draw
  - **DAQ:** controller mode, sample time, sensor noise
- **Trends:** controlled levels with set-points (and the MPC prediction in MPC mode); upper tanks, measured against EKF; pumps and valve splits; twin residuals against the alarm threshold. Windows of 5, 15, 30 or 60 minutes. Dashed vertical lines mark your actions.
- **Events:** a timestamped log of set-point, mode, tuning and configuration changes, faults, and alarms raised or cleared.
- **Alarms** (with hysteresis): overflow risk (above about 19.3 cm), a nearly empty lower tank, pump saturation, a level off its set-point, and the twin's model residual.
- **∑ Equations** shows, with live values:
  - the nonlinear balances
  - linearisation and time constants
  - the transfer matrix and G(0)
  - the zero condition and λ₁₁
  - the PI, decoupling and MPC formulations
  - the EKF and residual equations

---

## 6. Labs workspace

All experiments run on **copies of the live rig**, so the rig keeps running. Results are applied to the live rig only when you press an *Apply* button.

### 6.1 Identification & tuning

- Steps pump 1 and then pump 2 (±0.1–1.5 V) in open loop. It records all four levels for 3–25 minutes and fits **first-order-plus-dead-time models** to h₁ and h₂, giving the full **2×2 model** (gain, τ, θ and R² for each element).
- Compares the identified gains with the **linearised theory**. It reports the **RGA from data** against the theoretical λ₁₁ = γ₁γ₂/(γ₁+γ₂−1), and the recommended pairing.
- Works out **SIMC** PI settings for either pairing, with an adjustable closed-loop speed τ<sub>c</sub>/τ, and can **apply them to the live loops**.

*Example (P−):* the identified diagonal elements come out close to the linearised values (about 5 cm/V and τ of about 60–90 s). The data-based λ₁₁ is above 1, as is the theoretical 1.40, so the recommended pairing is diagonal. Small differences come from nonlinearity and the finite test length.

### 6.2 Control comparison

- Runs the same scenario on copies of the rig under up to four controllers: **PI diagonal**, **PI off-diagonal**, **decoupled PI** and **MPC**.
- Scenarios: a set-point step on h₁, h₂ or both; an inflow disturbance into tank 3; random inflows; pump wear.
- Plots h₁ and h₂ with their set-points, and both pump voltages against the 10 V limit.
- Reports **IAE for each level**, **maximum overshoot**, **maximum upper-tank level** (overflow flagged) and **total pump travel**.

*Typical results:* in **P−**, the off-diagonal pairing fails: it saturates a pump and drives an upper tank towards overflow, because the relative gain for that pairing is negative (1 − 1.40 = −0.40). Diagonal PI, decoupling and MPC all work. In **P+** the roles reverse, and MPC handles the inverse response and input limits best.

### 6.3 Design & optimization

- **Valve-split design map:** a (γ₁, γ₂) map coloured by RGA λ₁₁, with the γ₁+γ₂ = 1 boundary between minimum and non-minimum phase. It marks P−, P+, the live design and the optimum, and fades designs that cannot reach the current set-points. Click to **pick** a design and see its zeros, RGA, required pump voltages and upper-tank levels, then apply it.
- **Operating window:** every steady state (h₁, h₂) reachable with 0–10 V for the current γ. Points where an upper tank would overflow are marked separately.
- **Steady-state optimization:** finds the valve splits that hold the current set-points while minimising:
  - **pump power Σv²**,
  - **overflow risk** (maximising the margin below the upper-tank limit), or
  - **interaction |λ₁₁ − 1|**,

  subject to an upper-tank limit, keeping the pumps between 0.2 and 9.8 V and, optionally, requiring minimum phase. *Example (P−):* about γ = (0.95, 0.84) holds the same levels with less cross-feed, shown alongside the λ₁₁ it implies.

### 6.4 Monitoring & fault diagnosis

- **PCA monitoring:**
  - Train a principal-component model on the last 3–30 minutes of fault-free operation (h₁…h₄, v₁, v₂, noise-filtered).
  - Watch **Hotelling's T²** and the squared prediction error **Q**, each with a 99 % control limit.
  - A **contribution plot** shows which variables are responsible.
- **Model-based diagnosis:**
  - A **parallel nominal model** produces residuals r = y − ŷ for every tank.
  - **Build fault-signature library** simulates each fault on copies of the rig at the current operating point and controller and records its residual signature.
  - Live residuals are ranked against the library by cosine similarity. *Example:* F7 (sensor-1 bias) is identified with a 100 % match.
- **State estimation:** an **extended Kalman filter** estimates all four levels from the two lower-tank sensors only. Comparing ĥ₃ and ĥ₄ with the measured upper levels shows how well soft sensing works, and how it degrades under model-changing faults such as a clogged outlet.
- **Inject buttons** for F1, F2, F4 and F7, plus Clear.

### 6.5 Hybrid modelling

1. **Collect data:** a random binary signal on both pumps, in open loop, on a rig copy with or without non-idealities. Set the excitation amplitude and training length, plus a **test set with a shifted mean voltage** to probe extrapolation.
2. **Fit and validate four models:**

| Model | Description |
|---|---|
| Physics, textbook parameters | Johansson's equations with nominal a, k |
| Physics, re-estimated a and k | **Gray-box**: a₁…a₄, k₁, k₂ re-estimated by linear least squares (the balances are linear in these parameters) |
| Neural net only | **Black-box** network (6 inputs → tanh hidden layer → 4 level derivatives), Adam-trained |
| Hybrid | Nominal physics plus a network trained on the **residual derivative** |

Validation is by **free-run simulation** on unseen test data: models see only the recorded pump voltages, never the measured levels. The lab reports RMSE for all four levels and the re-estimated parameters.

*Typical result (non-ideal rig, 30 min of training):* RMSE on h₁ is about **0.13 cm for the hybrid**, 0.22 cm for gray-box, 0.34 cm for the neural net alone, and 0.36 cm for textbook physics. Shifting the test mean shows the pure neural net degrading outside its training range.

---

## 7. What is under the hood

| Layer | Implementation |
|---|---|
| Model | Four nonlinear Torricelli balances; RK4, Δt = 0.25 s; overflow at 20 cm returns to the sump; pump lag (0.8 s) and valve lag (3 s) |
| Parameters | A = (28, 32, 28, 32) cm², a = (0.071, 0.057, 0.071, 0.057) cm², g = 981 cm/s²; P− and P+ settings as published (Johansson 2000, Table 1) |
| Sensors | All four levels, Gaussian noise σ = 0.04 cm (adjustable by fault); bias, drift and frozen-sensor faults |
| Linear analysis | Analytic linearisation, transfer matrix, zeros, RGA; zero-order-hold discretisation via the matrix exponential |
| Control | PI (anti-windup, bumpless), static decoupler, MPC (condensed prediction, move blocking, FISTA projected-gradient solver, soft output constraint, Kalman filter with disturbance states) |
| Twin layer | Continuous-discrete EKF; parallel nominal model with filtered residuals and alarm |
| Labs | FOPDT fitting by grid search plus least squares; SIMC; PCA by Jacobi eigen-decomposition with Wilson–Hilferty and Jackson–Mudholkar limits; cosine-similarity fault isolation; least-squares gray-box estimation; small neural networks trained in the browser |
| Graphics | three.js, KaTeX, UW–Madison red/white UI, Red Hat typefaces |

---

## 8. Courses and suggested exercises

**Process dynamics & control (undergraduate)**
- First-order systems and time constants: step a pump in Identification and compare τ with T₁ = (A₁/a₁)√(2h₁/g).
- PI tuning: SIMC against Johansson's settings; IAE against pump travel (noise amplification).
- Interaction: step h₁ and watch h₂ respond; compare decentralized and decoupled control.

**Multivariable & advanced control (senior/graduate)**
- **Non-minimum-phase systems:** switch P− to P+, see the inverse response, and relate it to the RHP zero and the achievable bandwidth (ω<sub>B</sub> < z/2).
- **RGA and pairing:** λ₁₁ = γ₁γ₂/(γ₁+γ₂−1); prove why the off-diagonal pairing fails in P− and wins in P+, and verify it in the Control comparison lab.
- **Decoupling:** static inverse decoupling and its sensitivity to model error (turn on non-idealities).
- **MPC:** horizons, move suppression, input constraints, soft output constraints, offset-free tracking with disturbance estimation.

**Process design & controllability**
- Design for controllability: choose valve splits with the design map, trading pump power against interaction and minimum-phase behaviour.
- Operating windows and feasibility: which set-points can a given design reach?

**State estimation, monitoring and fault diagnosis**
- EKF observability: estimating the upper tanks from the lower tanks only.
- PCA (T² and Q), contribution plots and false alarms.
- Model-based fault detection and isolation: residual generation, fault signatures, sensor versus process faults.

**Data-driven and hybrid modelling / ML for engineers**
- Gray-box parameter estimation, black-box neural networks, hybrid (residual) models.
- Free-run validation against one-step-ahead fits; extrapolation and data coverage.

**Suggested 50-minute session**

| Time | Activity |
|---|---|
| 0–10 min | Tour; step h₁ in P−; watch the interaction |
| 10–20 min | Identification lab: 2×2 model, RGA from data, SIMC |
| 20–35 min | Control comparison in P− and P+ (PI diagonal/off-diagonal, decoupled, MPC) |
| 35–45 min | Design map: move γ across γ₁+γ₂ = 1; optimize the valve splits |
| 45–50 min | Inject F2 and F7; diagnose them with residuals and PCA |

---

## 9. Keyboard shortcuts

| Key | Action |
|---|---|
| **Space** | Play / pause |
| **E** | Equations panel |
| **L** | Labs |
| **Esc** | Close the panel, or return to the rig overview |

---

## 10. Variable reference

| Symbol | Meaning | Unit |
|---|---|---|
| h₁…h₄ | Tank levels (1, 2 lower; 3, 4 upper) | cm |
| v₁, v₂ | Pump voltages (0–10) | V |
| γ₁, γ₂ | Valve splits to the lower tanks | – |
| k₁, k₂ | Pump constants | cm³/(V s) |
| A<sub>i</sub>, a<sub>i</sub> | Tank cross-section, outlet area | cm² |
| T<sub>i</sub> | Linearised time constants | s |
| λ₁₁ | Relative gain for the diagonal pairing | – |
| LT-i | Level transmitter i | cm |
| ĥ<sub>i</sub> | EKF estimate of h<sub>i</sub> | cm |
| r<sub>i</sub> | Parallel-model residual | cm |

| Configuration | γ₁, γ₂ | k₁, k₂ | v⁰ | h⁰ (cm) |
|---|---|---|---|---|
| P− | 0.70, 0.60 | 3.33, 3.35 | 3.00, 3.00 | 12.4, 12.7, 1.8, 1.4 |
| P+ | 0.43, 0.34 | 3.14, 3.29 | 3.15, 3.15 | 12.6, 13.0, 4.8, 4.9 |

---

## 11. Limitations

- **Idealised valves:** they split instantaneously (apart from a 3 s lag) with no hysteresis. The pumps are linear unless non-idealities are switched on.
- **Illustrative fault magnitudes:** fault sizes are chosen for teaching, not taken from a particular rig.
- **Approximate PCA limits:** they assume roughly Gaussian, independent samples. Closed-loop data are autocorrelated, so expect occasional false alarms at 99 %.
- **Fault-signature context:** signatures depend on the operating point and controller; rebuild the library after changing either.
- **Browser compute:** lab experiments run in the browser and take seconds. MPC adds about 1–3 ms per control step.
- **No persistence:** reloading the page restarts the rig. Not for safety decisions.

---

## 12. The code in this folder

The published page is a single self-contained HTML file. The `Code/` subfolder holds the sources it is built from,
so the model, the estimator, the controllers and every lab algorithm can be read, checked and modified.

```
Code/
├── package.json          # three.js, KaTeX and esbuild; npm run build
├── build.mjs             # bundles src/ and writes ../Quadruple Tank Digital Twin.html
├── tests/run_checks.mjs  # runs the model checks in Node, without a browser
└── src/
    ├── body.html         # the page markup (panels, tabs, canvases)
    ├── style.css         # the stylesheet
    ├── linalg.js         # small dense linear algebra (inverse, matrix exponential, …
    ├── model.js          # Johansson's balances, steady states, linearisation, zeros …
    ├── mpc.js            # constrained linear MPC: condensed prediction, move …
    ├── plant.js          # the rig: RK4 integration, actuators, sensors, twelve …
    ├── twin.js           # extended Kalman filter and the parallel nominal model …
    ├── scene.js          # the 3D rig (three.js)
    ├── chart.js          # canvas charts for the trends and the labs
    ├── labtools.js       # FOPDT identification, neural network, PCA monitoring
    ├── labs.js           # the five labs: identification, control comparison, …
    └── main.js           # entry point: renderer, panels, inspector, trends, …
```

| File | What it contains |
|---|---|
| `src/linalg.js` | small dense linear algebra (inverse, matrix exponential, Jacobi eigenvalues, Kalman gain) |
| `src/model.js` | Johansson's balances, steady states, linearisation, zeros and the relative gain |
| `src/mpc.js` | constrained linear MPC: condensed prediction, move blocking, FISTA, offset-free Kalman filter |
| `src/plant.js` | the rig: RK4 integration, actuators, sensors, twelve faults, four controllers, alarms, history |
| `src/twin.js` | extended Kalman filter and the parallel nominal model with residuals |
| `src/scene.js` | the 3D rig (three.js); it only displays the state of the plant |
| `src/chart.js` | canvas charts for the trends and the labs |
| `src/labtools.js` | FOPDT identification, neural network, PCA monitoring |
| `src/labs.js` | the five labs: identification, control comparison, design, monitoring, hybrid modelling |
| `src/main.js` | entry point: renderer, panels, inspector, trends, equations panel, simulation loop |

**Build it**

```bash
cd Code
npm install          # three.js, KaTeX, esbuild
npm run build        # writes ../Quadruple Tank Digital Twin.html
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

`quadruple_tank_twin.pdf` is a presentation that walks through the system, the twin and the Labs, built in the UW–Madison beamer theme.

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
- Johansson, K. H. (2000). The quadruple-tank process: A multivariable laboratory process with an adjustable zero. *IEEE Transactions on Control Systems Technology*, 8(3), 456–465.
- Bristol, E. H. (1966). On a new measure of interaction for multivariable process control. *IEEE Transactions on Automatic Control*, 11(1), 133–134.
- Skogestad, S., & Postlethwaite, I. (2005). *Multivariable Feedback Control: Analysis and Design* (2nd ed.). Wiley.
- Skogestad, S. (2003). Simple analytic rules for model reduction and PID controller tuning. *Journal of Process Control*, 13(4), 291–309.
- Rawlings, J. B., Mayne, D. Q., & Diehl, M. (2017). *Model Predictive Control: Theory, Computation, and Design* (2nd ed.). Nob Hill Publishing.
- Pannocchia, G., & Rawlings, J. B. (2003). Disturbance models for offset-free model-predictive control. *AIChE Journal*, 49(2), 426–437.
- MacGregor, J. F., & Kourti, T. (1995). Statistical process control of multivariate processes. *Control Engineering Practice*, 3(3), 403–414.
- Jackson, J. E., & Mudholkar, G. S. (1979). Control procedures for residuals associated with principal component analysis. *Technometrics*, 21(3), 341–349.
- Psichogios, D. C., & Ungar, L. H. (1992). A hybrid neural network–first principles approach to process modeling. *AIChE Journal*, 38(10), 1499–1511.
