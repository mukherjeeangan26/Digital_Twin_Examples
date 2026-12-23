# Wastewater Treatment (BSM1) — Digital Twin

An interactive, browser-based digital twin of the IWA/COST **Benchmark Simulation Model No. 1 (BSM1)**, the standard benchmark for control of activated-sludge wastewater treatment plants. It has a 3D plant, a live **ASM1** simulator with a **Takács 10-layer secondary settler**, the BSM1 default control loops and an ammonium-based aeration controller, the BSM1 **EQI/OCI** evaluation criteria, 12 plant faults, a parallel-model twin for diagnosis, and a **Labs** workspace for identification, strategy evaluation, design optimization, monitoring and hybrid modelling.

The twin is one self-contained HTML file (`BSM1 Wastewater Treatment Digital Twin.html`). Open it in any modern desktop browser. There is nothing to install and no server.

> **Fidelity.**
> - **Model:** BSM1 plant layout, ASM1 stoichiometry, kinetics and parameters at 15 °C, Takács settler, aeration and default PI controllers.
> - **Steady state:** the open-loop steady state is close to the published benchmark (tank 5: S<sub>S</sub> 0.89, S<sub>O</sub> 0.49, S<sub>NO</sub> 10.4, S<sub>NH</sub> 1.66 against 1.73 published, X<sub>B,A</sub> 151 against 150 g/m³).
> - **Influent:** the built-in dry, rain and storm profiles are *synthetic*. They follow the same diurnal and weekly patterns and event structure as the official influent files but are not them. Strategy rankings come out the same as in the literature; absolute EQI/OCI numbers differ.
> - **Formal benchmarking:** load the official 15-minute influent files (**Operate → Influent → Load influent file**) for results comparable with publications.
> - **Approximation:** the effluent BOD₅ is the usual ASM1 estimate. Sensor and actuator models are simplified relative to the full BSM1 sensor classes.

> **This folder also contains** the sources the page is built from (`Code/`) and a ~1-hour walkthrough presentation (`bsm1_wastewater_twin.pdf`). The concept of a digital twin used here — data, physics, decisions, visualization and inference — follows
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

1. **Open the page.** The plant starts at midnight on day 0 at a closed-loop quasi-steady state, with **dry-weather** influent and the **BSM1 default control**: tank-5 DO at 2 g/m³ via K<sub>La5</sub>, and tank-2 nitrate at 1 g N/m³ via the internal recycle Q<sub>a</sub>. The clock runs at **1 s = 1 h**.
2. **Look around.** Drag to orbit, scroll to zoom, right-drag to pan. The bottom bar flies to the influent works, bioreactor, tank 5, blowers, clarifier, sludge pumps or effluent outfall.
3. **Watch a day.** Set the speed to *1 s = 6 h*. Influent flow and ammonium peak in the afternoon, effluent ammonium follows, and the DO controller raises K<sub>La5</sub>, which you can see as more bubbles in tank 5.
4. **Change the strategy.** In **Control**, switch to *Ammonium-based aeration control*: tank-5 ammonium now sets the DO set-point.
5. **Inject a fault.** In **Faults**, tick *F4 diffuser fouling*. The DO controller compensates, so effluent quality hardly changes, but the twin's residual on DO tank 5 rises and the alarm appears.
6. **Open the Labs** (white **Labs** button, or press **L**).

---

## 2. The process

```
 influent ─► [Tank 1]─►[Tank 2]─►[Tank 3]─►[Tank 4]─►[Tank 5] ─────────► SECONDARY CLARIFIER ─► effluent → river
  Q0, Z0      anoxic    anoxic    aerated   aerated   aerated              (10 layers, Takács)
                ▲  1000 m³  1000 m³   1333 m³   1333 m³   1333 m³               │ underflow
                │                       ▲ air (K_La3, K_La4, K_La5)            │
                ├──── internal recycle Q_a (nitrate) ◄────────────────┘         │
                └──── return sludge Q_r ◄─────────────────────────────────────────┤
                                                              waste sludge Q_w ◄─┘
```

- **Biology (ASM1):** 13 state variables and 8 processes. In the aerated tanks, autotrophs oxidise ammonium to nitrate (**nitrification**). In the anoxic tanks, heterotrophs use the nitrate returned by Q<sub>a</sub> instead of oxygen (**denitrification**), so nitrogen leaves as N₂.
- **Settler:** 1500 m², 4 m deep, 10 layers, fed at layer 6 from the top. It uses the double-exponential settling velocity (Takács et al. 1991).
- **Default flows:** Q<sub>0</sub> ≈ 18 446 m³/d, Q<sub>a</sub> = 55 338 (open loop), Q<sub>r</sub> = 18 446, Q<sub>w</sub> = 385 m³/d. K<sub>La3</sub> = K<sub>La4</sub> = 240 d⁻¹, K<sub>La5</sub> = 84 d⁻¹ (open loop).
- **Effluent limits:** N<sub>tot</sub> < 18, COD < 100, NH₄ < 4, TSS < 30, BOD₅ < 10 g/m³.

---

## 3. Screen layout and navigation

| Area | Content |
|---|---|
| **Top bar** | Play/pause; plant time (day · hh:mm); speed (1 s = 15 min, 1 h, 6 h or 1 day); ⏩ +1 day; Reset; ∑ Equations; **Labs**; alarm chips |
| **Left panel** | Operate · Control · Faults · View |
| **3D plant** | Influent pumping station; five concrete basins with mixed-liquor colour that changes with DO and TSS; submersible mixers in the anoxic tanks; aeration bubbles and foam scaled to each tank's K<sub>La</sub>; blowers with air headers; internal-recycle, return-sludge and waste-sludge pumps; a cut-away clarifier whose 10 layers are coloured by TSS (the sludge blanket is visible), with a rotating scraper bridge; effluent outfall and river; control room. Live tags: DO₃₋₅, NO₃ (tank 2), NH₄ and TSS (tank 5), K<sub>La</sub>, Q<sub>in</sub>, Q<sub>a</sub>, Q<sub>r</sub>, Q<sub>w</sub>, aeration energy, sludge blanket, effluent NH₄/N<sub>tot</sub>/COD/TSS. |
| **Right panel** | Inspector (with a live close-up), then **Trends** and **Events** |

**Mouse:** drag to orbit · scroll to zoom · right-drag to pan · click a unit to inspect it · double-click to fly to it · **Esc** for the overview.

---

## 4. Left panel: Operate, Control, Faults, View

### Operate

- **Influent scenario:**
  - constant (BSM1 average)
  - dry weather (synthetic diurnal with a weekend dip)
  - rain (a 2.5-day high-flow, diluted event)
  - storm (two short storms with a first flush of particulates)
  - a **loaded file**

  The synthetic scenarios repeat on a 14-day cycle, with events in the second week.
- **Load influent file:** whitespace- or comma-separated rows with 15 columns, `t SI SS XI XS XBH XBA XP SO SNO SNH SND XND SALK Q`, time in days. This is the format of the official BSM1 influent files. The file is looped.
- **Temperature:** 15 °C (BSM1), varying 11–19 °C, or cold 11 °C. The plant's kinetics follow temperature, but **the twin's ASM1 model stays at 15 °C**. This is the basis of the hybrid-modelling lab.
- **Set-points:** DO in tank 5, nitrate in tank 2, ammonium in tank 5 (used by ABAC).
- **Hand-set flows:** Q<sub>r</sub>, Q<sub>w</sub> (which set the sludge age), and K<sub>La</sub> for tanks 3 and 4. A live line shows sludge age (SRT), HRT and MLSS.

### Control

| Strategy | Loops |
|---|---|
| **Open loop** | Fixed K<sub>La5</sub> and Q<sub>a</sub>, each with a slider |
| **BSM1 default** | DO PI: S<sub>O,5</sub> → K<sub>La5</sub> (K<sub>c</sub> = 25, τ<sub>I</sub> = 2.88 min). Nitrate PI: S<sub>NO,2</sub> → Q<sub>a</sub> (K<sub>c</sub> = 10 000, τ<sub>I</sub> = 36 min, 10-min analyser delay). Back-calculation anti-windup. |
| **Ammonium-based aeration control (ABAC)** | Cascade: tank-5 NH₄ (10-min analyser) → DO set-point (0.4–3 g/m³) → DO PI → K<sub>La5</sub>, plus the nitrate loop |

Each loop has editable K<sub>c</sub> and τ<sub>I</sub> and a running 24-hour IAE. Strategy changes are bumpless and logged.

### Faults

| F | Fault | F | Fault |
|---|---|---|---|
| 1 | DO sensor bias +0.5 g/m³ | 7 | Sludge bulking (settling velocity −45 %, develops over ~1.5 d) |
| 2 | DO sensor drift +0.4 g/m³ per day | 8 | Return-sludge pump degraded (Q<sub>r</sub> −60 %) |
| 3 | Nitrate sensor fouling (gain −30 %) | 9 | Waste-sludge pump stuck off |
| 4 | Diffuser fouling, tank 5 (−35 % oxygen transfer) | 10 | Ammonium shock load (+60 % influent N) |
| 5 | Blower capacity limit (K<sub>La5</sub> ≤ 110 d⁻¹) | 11 | Internal recycle pump trip (Q<sub>a</sub> ≤ 20 % of max) |
| 6 | Nitrification inhibition (μ<sub>A</sub> −50 %) | 12 | Ammonium analyser frozen |

The **twin** (a nominal ASM1 model driven by the same influent and actuator commands) produces normalised residuals on six signals and raises an alarm above an adjustable threshold. **Re-synchronise** copies the plant state into the twin.

### View

Toggles for flow animation, tags, K<sub>La</sub> tags, unit names and slow orbit, plus the pipe-colour legend.

---

## 5. Right panel and top bar

- **Overview inspector:**
  - effluent NH₄ and N<sub>tot</sub>
  - **EQI and OCI over the last 24 h**
  - gauges for all five effluent limits
  - operating data: influent, DO in tanks 3–5, K<sub>La</sub>, Q<sub>a</sub>/Q<sub>r</sub>/Q<sub>w</sub>, sludge age, temperature
  - 24-hour aeration energy, pumping energy and sludge production
  - **twin soft sensors** for effluent COD, BOD₅ and N<sub>tot</sub> (not measured online)
- **Unit inspectors:**
  - **Tanks:** ASM1 states, process rates (aerobic growth, denitrification, nitrification, hydrolysis), K<sub>La</sub>, throughflow and twin estimates
  - **Clarifier:** blanket height, TSS profile for all 10 layers, overflow rate, underflow, bulking factor
  - **Blowers, influent, internal recycle, sludge pumps, effluent, control room**
- **Trends:**
  - effluent quality, with limits
  - control loops (DO with its set-point, K<sub>La5</sub>, NO₃ with its set-point, Q<sub>a</sub>)
  - influent and temperature
  - energy and pollution load
  - clarifier
  - twin residuals

  Windows run from 12 h to 14 days. Dashed vertical lines mark your actions.
- **Events:** a timestamped log of every action, fault and alarm.
- **∑ Equations** shows, with live values:
  - ASM1 rates and conversion rates
  - the reactor balances and aeration
  - the Takács settler
  - the PI law with anti-windup
  - EQI and OCI
  - the twin residuals

---

## 6. Labs workspace

All experiments run on **copies of the live plant**. Results reach the live plant only when you press *Apply*.

### 6.1 Identification & tuning

- **Loops:** DO tank 5 ← K<sub>La5</sub>, nitrate tank 2 ← Q<sub>a</sub>, or ammonium tank 5 ← DO set-point (the ABAC outer loop).
- **Test:** an open-loop step on a plant copy, optionally with constant influent for clean data, fitted with a **first-order-plus-dead-time model**.
- **Tuning:** **SIMC** PI settings with adjustable τ<sub>c</sub>/θ, compared with the current tuning, with one-click apply.

*Example:* K<sub>La5</sub> +20 d⁻¹ gives a DO response with K ≈ 0.027 (g/m³)/(d⁻¹) and τ ≈ 7 min. The BSM1 default K<sub>c</sub> = 25 corresponds to τ<sub>c</sub> + θ ≈ 10 min, a deliberately robust setting.

### 6.2 Strategy evaluation (EQI · OCI)

- **Strategies, run side by side from the current plant state:**
  - **open loop**
  - **BSM1 default PI**
  - **ABAC**
  - your **live settings**
- **Protocol:** each copy is stabilised, then evaluated over days 7–14 of the influent cycle, which contain the rain and storm events.
- **Outputs:**
  - **EQI**, **OCI** and its components (AE, PE, SP)
  - **% of time above each effluent limit**
  - mean effluent NH₄ and N<sub>tot</sub>
  - effluent trajectories and an **EQI–OCI scatter**

*Typical result (synthetic dry weather, 7 days):*

| Strategy | EQI | OCI | NH₄ > 4 | N<sub>tot</sub> > 18 |
|---|---|---|---|---|
| Open loop | 5386 | 15 994 | 33.5 % | 0 % |
| BSM1 default PI | 5119 | 16 120 | 9.1 % | 16.7 % |
| ABAC | 5008 | 16 124 | 0 % | 10.2 % |

The ranking matches the BSM1 literature: closed-loop control improves effluent quality at slightly higher cost, and ammonium-based aeration removes the ammonium violations.

### 6.3 Design & optimization

- **Decision variables:** DO set-point, nitrate set-point, ammonium set-point (ABAC), **Q<sub>w</sub> (sludge age)**, Q<sub>r</sub>, K<sub>La</sub> of tanks 3–4, or **anoxic tank volume** (a design change).
- **Method:** each point settles a plant copy and evaluates it on dry weather. Results are plotted as an **EQI–OCI trade-off (Pareto-type) curve** together with aeration energy and NH₄-violation time.
- **Choosing the best point:** a weighted objective J = OCI + w·EQI, subject to a maximum violation time for NH₄ and N<sub>tot</sub>. The best point can be applied to the live plant.

*Example:* raising the DO set-point from 0.5 to 3 g/m³ cuts NH₄-violation time from 42 % to 0 % while aeration energy rises about 16 %.

### 6.4 Monitoring & fault diagnosis

- **PCA monitoring:**
  - **Variables:** Q<sub>in</sub>, DO₅, NO₃,₂, NH₄,₅, TSS₅, K<sub>La5</sub>, Q<sub>a</sub>, effluent NH₄ and TSS.
  - **Training:** on 6–96 h of fault-free history, which includes the diurnal cycle.
  - **Charts:** **Hotelling's T²** and **Q (SPE)** with 99 % limits, and a contribution plot.
- **Model-based diagnosis:** the twin's residuals on six signals, plus a **fault-signature library** built by simulating every fault on plant copies, each with its own twin. Live residuals are ranked by cosine similarity. *Example:* F4 (diffuser fouling) is identified with a 100 % match.
- **Teaching point:** feedback control can **hide** a fault from data-driven monitoring. With F4, the DO controller restores DO, so PCA stays "normal" while the model residual flags the hidden loss of oxygen transfer. Rain, storms and temperature changes also move both indicators, so separating disturbances from faults is part of the exercise.

### 6.5 Hybrid modelling

- **Scenario:** the real plant's kinetics follow temperature (11–19 °C), but the twin's ASM1 runs at 15 °C.
- **Data:** a plant copy with varying temperature is run under default control. A training period of 2–8 days is followed by 2 test days, either in the same temperature regime or during an 11 °C cold snap (extrapolation).
- **Four models of tank-5 ammonium:**
  1. **ASM1 at 15 °C** (textbook)
  2. **Gray-box:** ASM1 with the nitrifier Arrhenius coefficient θ<sub>A</sub> **estimated** by golden-section search on the training data
  3. **Neural net only:** inputs are temperature, influent flow and NH₄, K<sub>La5</sub>, DO₅, Q<sub>a</sub> and time of day
  4. **Hybrid:** the gray-box model plus a neural-network correction
- **Validation:** the ASM1 models run in free run from the recorded aeration and pumping inputs. The lab reports test RMSE and the estimated θ<sub>A</sub> against the plant's true 1.103.
- *Typical result (same temperature regime):* textbook ASM1 RMSE ≈ 1.5, neural net ≈ 0.5, gray-box ≈ 0.1 g N/m³, with θ<sub>A</sub> estimated at about 1.09. Adding physics in the right place beats a black box. Try the cold-snap test to compare how each model extrapolates.

---

## 7. What is under the hood

| Layer | Implementation |
|---|---|
| Biology | ASM1: 13 states, 8 processes; BSM1 parameters at 15 °C; optional Arrhenius temperature correction in the plant (μ<sub>H</sub> θ = 1.072, μ<sub>A</sub> θ = 1.103, decay and hydrolysis θ = 1.04) |
| Reactors | 5 CSTRs (2 × 1000 m³ anoxic, 3 × 1333 m³ aerated); aeration K<sub>La</sub>(S<sub>O,sat</sub> − S<sub>O</sub>) with S<sub>O,sat</sub> = 8 g/m³ |
| Settler | Takács double-exponential model, 10 layers, X<sub>t</sub> = 3000 g/m³, feed at layer 6 from top; solubles in all 10 layers; particulate fractions follow the settler feed |
| Numerics | 145 states; RK4 with Δt = 15 s; about 0.1 s of computing per simulated day (about 0.3 s with the twin) |
| Influent | Synthetic dry, rain and storm generators (14-day cycle) and a loader for official BSM1 files |
| Sensors | Noise; 10-min delay on the NO₃ and NH₄ analysers; bias, drift, fouling and frozen-sensor faults |
| Control | PI with back-calculation anti-windup; ABAC cascade |
| Evaluation | EQI, OCI (AE, PE, SP, ME), limit-violation times, mean effluent concentrations, following the BSM1 definitions |
| Twin | Parallel nominal ASM1 plant driven by influent and actuator commands; normalised residuals; soft sensors |
| Labs | FOPDT fitting and SIMC; multi-strategy evaluation; parameter sweeps with Pareto plots; PCA (T², Q, contributions); fault-signature isolation; golden-section parameter estimation; neural networks trained in the browser |
| Graphics | three.js, KaTeX, UW–Madison red/white UI, Red Hat typefaces |

---

## 8. Courses and suggested exercises

**Environmental / wastewater engineering**
- Nitrification and denitrification: follow S<sub>NH</sub> and S<sub>NO</sub> through tanks 1–5 in the inspectors.
- Sludge age: change Q<sub>w</sub>, watch MLSS and SRT over two weeks, and find the washout risk for nitrifiers in cold weather.
- Clarifier operation: bulking (F7) and return-sludge failure (F8) against blanket height and effluent TSS.

**Process dynamics & control**
- First-order identification of the DO loop; PI tuning (SIMC against the BSM1 defaults).
- Cascade control (ABAC); controllers with analyser delays (nitrate loop).
- Disturbance rejection: dry against rain against storm, and constraint handling (F5 blower limit).

**Plant-wide control and benchmarking**
- The full BSM1 protocol: compare strategies with EQI, OCI and violations; reproduce the literature's qualitative ranking; load the official influent files.

**Process design & optimization**
- EQI–OCI trade-offs and Pareto analysis; DO and nitrate set-point optimization; anoxic-volume design; economic weighting of the objectives.

**Monitoring, fault detection and diagnosis**
- PCA with T² and Q; model-based residuals; fault signatures; why feedback control masks process faults.

**Data-driven & hybrid modelling**
- Gray-box parameter estimation (Arrhenius θ), neural networks, hybrid residual models, extrapolation tests.

**Suggested 50-minute session**

| Time | Activity |
|---|---|
| 0–10 min | Tour: biology in the tanks, the clarifier blanket, a day of dry weather at 6 h/s |
| 10–20 min | Identification lab: DO loop step test and SIMC |
| 20–35 min | Strategy evaluation: open loop against PI against ABAC (EQI, OCI, violations) |
| 35–45 min | Design: sweep the DO set-point and read the EQI–OCI trade-off |
| 45–50 min | Inject F4 and F6; diagnose them with residuals and PCA |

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

**ASM1 states**

| | | | |
|---|---|---|---|
| S<sub>I</sub> soluble inert COD | S<sub>S</sub> readily biodegradable substrate | X<sub>I</sub> particulate inert COD | X<sub>S</sub> slowly biodegradable substrate |
| X<sub>B,H</sub> heterotrophs | X<sub>B,A</sub> autotrophs | X<sub>P</sub> decay products | S<sub>O</sub> oxygen |
| S<sub>NO</sub> nitrate + nitrite N | S<sub>NH</sub> ammonium N | S<sub>ND</sub> soluble organic N | X<sub>ND</sub> particulate organic N |
| S<sub>ALK</sub> alkalinity | | | |

**Key ASM1 parameters (15 °C):** Y<sub>H</sub> 0.67, Y<sub>A</sub> 0.24, μ<sub>H</sub> 4.0 d⁻¹, μ<sub>A</sub> 0.5 d⁻¹, K<sub>S</sub> 10, K<sub>OH</sub> 0.2, K<sub>NO</sub> 0.5, K<sub>NH</sub> 1.0, K<sub>OA</sub> 0.4, b<sub>H</sub> 0.3 d⁻¹, b<sub>A</sub> 0.05 d⁻¹, η<sub>g</sub> 0.8, η<sub>h</sub> 0.8, k<sub>h</sub> 3.0 d⁻¹, K<sub>X</sub> 0.1, k<sub>a</sub> 0.05, f<sub>P</sub> 0.08, i<sub>XB</sub> 0.08, i<sub>XP</sub> 0.06.

**Settler:** v<sub>0</sub>′ = 250 m/d, v<sub>0</sub> = 474 m/d, r<sub>h</sub> = 0.000576, r<sub>p</sub> = 0.00286 m³/g, f<sub>ns</sub> = 0.00228.

**EQI weights:** TSS 2, COD 1, S<sub>NKj</sub> 30, S<sub>NO</sub> 10, BOD₅ 2. **OCI** = AE + PE + 5·SP + 3·EC + ME (EC = 0 here).

---

## 11. Limitations

- **Synthetic influent:** the built-in influent is synthetic. Use the official files for benchmark numbers.
- **Simplified sensors:** sensors are simplified (noise and a fixed 10-min delay), not the full BSM sensor-class models.
- **Temperature:** temperature correction applies to the plant kinetics only. Oxygen saturation stays at 8 g/m³.
- **Pumps and fan:** pumping energy uses the BSM1 coefficients. Blower and pump curves are not modelled.
- **Approximate PCA limits:** they assume independent, Gaussian samples. Diurnal and closed-loop data cause some false alarms.
- **Context-specific signatures:** fault signatures depend on the operating point, influent and controller; rebuild them after changes.
- **Browser compute:** long lab runs (many strategies or sweep points over 7–15 days) take tens of seconds.
- **No persistence:** reloading the page restarts the plant. Not for operational decisions.

---

## 12. The code in this folder

The published page is a single self-contained HTML file. The `Code/` subfolder holds the sources it is built from,
so the model, the estimator, the controllers and every lab algorithm can be read, checked and modified.

```
Code/
├── package.json          # three.js, KaTeX and esbuild; npm run build
├── build.mjs             # bundles src/ and writes ../Wastewater Treatment Digital Twin.html
├── tests/run_checks.mjs  # runs the model checks in Node, without a browser
└── src/
    ├── body.html         # the page markup (panels, tabs, canvases)
    ├── style.css         # the stylesheet
    ├── model.js          # ASM1 rates and stoichiometry, the influent generators and …
    ├── plant.js          # five reactors, the Takács settler, sensors, twelve …
    ├── twin.js           # the parallel nominal ASM1 plant, its residuals and the …
    ├── init.js           # the closed-loop quasi-steady state the page starts from
    ├── scene.js          # the 3D plant (three.js)
    ├── chart.js          # canvas charts for the trends and the labs
    ├── labtools.js       # FOPDT identification, neural network, PCA monitoring
    ├── labs.js           # the five labs: identification, strategy evaluation, …
    └── main.js           # entry point: renderer, panels, inspector, trends, …
```

| File | What it contains |
|---|---|
| `src/model.js` | ASM1 rates and stoichiometry, the influent generators and file reader, effluent quality |
| `src/plant.js` | five reactors, the Takács settler, sensors, twelve faults, the control strategies, the energy and sludge accounting, and the EQI/OCI evaluation |
| `src/twin.js` | the parallel nominal ASM1 plant, its residuals and the effluent soft sensors |
| `src/init.js` | the closed-loop quasi-steady state the page starts from |
| `src/scene.js` | the 3D plant (three.js); it only displays the state of the plant |
| `src/chart.js` | canvas charts for the trends and the labs |
| `src/labtools.js` | FOPDT identification, neural network, PCA monitoring |
| `src/labs.js` | the five labs: identification, strategy evaluation, design, monitoring, hybrid modelling |
| `src/main.js` | entry point: renderer, panels, inspector, trends, equations panel, simulation loop |

**Build it**

```bash
cd Code
npm install          # three.js, KaTeX, esbuild
npm run build        # writes ../Wastewater Treatment Digital Twin.html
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

`bsm1_wastewater_twin.pdf` is a presentation that walks through the system, the twin and the Labs, built in the UW–Madison beamer theme.

It is a ~1-hour walkthrough of the plant, the twin and every Labs tab, in seven parts:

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
- Copp, J. B. (Ed.) (2002). *The COST Simulation Benchmark: Description and Simulator Manual*. Office for Official Publications of the European Communities, Luxembourg.
- Alex, J., Benedetti, L., Copp, J., Gernaey, K. V., Jeppsson, U., Nopens, I., Pons, M.-N., Rieger, L., Rosen, C., Steyer, J.-P., Vanrolleghem, P., & Winkler, S. (2008). *Benchmark Simulation Model no. 1 (BSM1)*. Technical report, Lund University / IWA Task Group on Benchmarking of Control Strategies for WWTPs.
- Gernaey, K. V., Jeppsson, U., Vanrolleghem, P. A., & Copp, J. B. (Eds.) (2014). *Benchmarking of Control Strategies for Wastewater Treatment Plants*. IWA Scientific and Technical Report No. 23. IWA Publishing.
- Henze, M., Grady, C. P. L., Gujer, W., Marais, G. v. R., & Matsuo, T. (1987). *Activated Sludge Model No. 1*. IAWPRC Scientific and Technical Report No. 1.
- Takács, I., Patry, G. G., & Nolasco, D. (1991). A dynamic model of the clarification–thickening process. *Water Research*, 25(10), 1263–1271.
- Rieger, L., Jones, R. M., Dold, P. L., & Bott, C. B. (2014). Ammonia-based feedforward and feedback aeration control in activated sludge processes. *Water Environment Research*, 86(1), 63–73.
- Rosen, C., & Lennox, J. A. (2001). Multivariate and multiscale monitoring of wastewater treatment operation. *Water Research*, 35(14), 3402–3410.
- Skogestad, S. (2003). Simple analytic rules for model reduction and PID controller tuning. *Journal of Process Control*, 13(4), 291–309.
