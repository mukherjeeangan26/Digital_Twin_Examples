# Tennessee Eastman Process — Digital Twin

An interactive, browser-based digital twin of the **Tennessee Eastman (TE) challenge process** (Downs & Vogel, 1993) for teaching process control, process design, dynamic modelling and hybrid (physics + data) modelling. It is a 3D plant with a live dynamic simulator underneath, a plant-wide control system, the 15 standard TE disturbances, safety interlocks, and a **Labs** workspace for classroom experiments.

The twin is a single self-contained HTML page. Open it in any modern desktop browser (Chrome, Edge, Firefox or Safari). There is nothing to install and no server.

> **Teaching tool, not the official benchmark.** The simulator is a *reduced-order mechanistic model* written for this twin. Its parameters are tuned so the closed-loop steady state reproduces the published Mode 1 base case (reactor at 2705 kPa, 120.4 °C and 75 % level, about 22.9 m³/h of product at roughly 54/45 mol % G/H). It is **not** the original Downs & Vogel Fortran code. Responses are realistic in direction and size but will not match the original benchmark number for number. Do not use it to publish TEP fault-detection benchmark results.

> **This folder also contains** the sources the page is built from (`Code/`) and a ~1-hour walkthrough presentation (`slides/`). The concept of a digital twin used here — data, physics, decisions, visualization and inference — follows
> Zavala, Mukherjee and Flory, *Digital Twins for Chemical Engineering: Research, Education, and Outreach*, [arXiv:2612.27644](https://doi.org/10.48550/arXiv.2612.27644).

---

## Contents

1. [Quick start (5 minutes)](#1-quick-start-5-minutes)
2. [The process in one page](#2-the-process-in-one-page)
3. [Screen layout](#3-screen-layout)
4. [Navigating the 3D plant](#4-navigating-the-3d-plant)
5. [Left panel: Operate, Loops, Faults, View](#5-left-panel-operate-loops-faults-view)
6. [Right panel: inspector, trends, analyzers, valves, events](#6-right-panel-inspector-trends-analyzers-valves-events)
7. [Top bar: clock, speed, alarms, equations](#7-top-bar-clock-speed-alarms-equations)
8. [Labs workspace](#8-labs-workspace)
9. [What is under the hood](#9-what-is-under-the-hood)
10. [Courses and suggested class exercises](#10-courses-and-suggested-class-exercises)
11. [Keyboard shortcuts](#11-keyboard-shortcuts)
12. [Tag and variable reference](#12-tag-and-variable-reference)
13. [Limitations and good practice](#13-limitations-and-good-practice)
14. [The code in this folder](#14-the-code-in-this-folder)
15. [Slides](#15-slides)
16. [References](#16-references)

---

## 1. Quick start (5 minutes)

1. **Open the page.** The plant starts at the Mode 1 base-case steady state with every control loop in AUTO. The plant clock runs at **60×**, so one second on screen is one minute of plant time.
2. **Look around.** Drag to orbit, scroll to zoom, and right-drag to pan. Use the **View** bar at the bottom (Plant, Feeds, Reactor, Condenser, Separator, Compressor, Stripper, Flare) to fly to a unit.
3. **Click the reactor.** The right panel shows its pressure, level and temperature gauges, live reaction rates, cooling duty, the twin's health estimates and composition bars. A small live close-up camera appears above it.
4. **Make a change.** In **Operate**, move the *Product G* set-point from 53.7 to 60 mol %. Set the speed to **1200×** and watch the trends: the D feed rises, product G climbs towards 60 and the reactor level moves while the control system re-balances.
5. **Break something.** In **Faults**, tick **IDV(6) A feed loss**. Alarms appear in the top bar. Within about 3–4 h of plant time the reactor pressure reaches 3000 kPa and the **Emergency shutdown** dialog appears. Click **Restart plant**.
6. **Open the Labs** (white **Labs** button, or press **L**) for structured experiments: step testing, tuning, control-structure comparison, RGA, design optimization and hybrid modelling.

---

## 2. The process in one page

The TE process makes two liquid products, **G** and **H**, from four gaseous reactants, **A, C, D, E**, with an inert **B** and a by-product **F**:

| Reaction | Notes |
|---|---|
| A(g) + C(g) + D(g) → G(liq) | product; high activation energy, so it is favoured by higher temperature |
| A(g) + C(g) + E(g) → H(liq) | product |
| A(g) + E(g) → F(liq) | by-product |
| 3 D(g) → 2 F(liq) | by-product |

**Flowsheet (streams numbered as in Downs & Vogel):**

```
 A feed (1) ┐
 D feed (2) ├─► reactor feed header (6) ─► R-101 REACTOR ─(7)─► E-101 CONDENSER ─► V-101 SEPARATOR
 E feed (3) ┘          ▲          ▲         (cooling coil,                         │ vapour        │ liquid (10)
                       │          │          agitator)                              ▼               ▼
                       │          └──── recycle (8) ◄─── K-101 COMPRESSOR ◄─────────┤          P-102 pump
                       │                (recycle bypass valve XMV5)                 │               │
                       │                                                            └► purge (9) ─► FLARE
                       │                                                                            ▼
                       └────── stripper overhead (5) ◄───────── C-101 STRIPPER ◄── A & C feed (4) (stripping gas)
                                                                     │ steam reboiler
                                                                     ▼
                                                    product (11) ─► P-101 ─► T-201 product tank
```

The features that make TE a classic control problem are all present in the model:

- a **large gas recycle**, so units interact strongly
- an **exothermic reactor** whose temperature control is critical
- **integrating inventories**: reactor level, pressure and inert build-up
- **sampled, delayed analyzers**
- **tight shutdown limits**

---

## 3. Screen layout

| Area | What it is |
|---|---|
| **Top bar** (red) | Play/pause, plant clock, speed, ⏩ +1 h, Reset, ∑ Equations, **Labs**, live alarm chips |
| **Left panel** | Tabs: **Operate** (set-points and scenarios), **Loops** (controller faceplates), **Faults** (IDV 1–15), **View** (display options and stream-colour legend) |
| **Centre** | The 3D plant. Equipment labels can be clicked; instrument tags (e.g. `PI-7 2705 kPa`) and valve positions (e.g. `XMV10 41 %`) are live. |
| **Bottom** | View switcher: camera fly-to presets |
| **Right panel** | Inspector for the selected unit (with a live close-up), then charts: **Trends**, **Analyzers**, **Valves**, **Events** |
| **Overlays** | Model-equations panel, Labs workspace, emergency-shutdown dialog |

---

## 4. Navigating the 3D plant

| Action | Effect |
|---|---|
| Left-drag | Orbit |
| Scroll / pinch | Zoom |
| Right-drag (or two-finger drag) | Pan |
| Click a unit or its label | Select it: the inspector shows its details and a live close-up camera |
| Double-click a unit | Fly the camera to it |
| Bottom **View** bar | Fly to Plant, Feeds, Reactor, Condenser, Separator, Compressor, Stripper or Flare |
| **Esc** | Deselect and return to the plant overview |

**What the 3D view shows live:**

- **Cut-away vessels.** The reactor, separator, stripper, condenser and product tank are opened so you can see inside. Liquid heights follow the measured levels. The reactor shows its cooling coil, its gas sparger with rising bubbles, and an agitator that turns at the XMV12 speed. The stripper shows its sieve trays and rising vapour, and the condenser its tube bundle and dripping condensate.
- **Animated stream flows.** Chevrons move along each pipe at a speed proportional to the actual flow. Colours: process gas (red), fresh feeds (pink), liquid (dark red), purge (orange), cooling water (slate), steam (grey).
- **Valves.** The actuator stem and indicator move with the valve opening.
- **Rotating equipment.** The compressor, pumps and cooling-tower fan spin at speeds tied to the process.
- **Flare.** Flame size follows the purge rate.
- **Instrument bubbles.** ISA-style tags (FI, PI, LI, TI, JI and AI analyzers) show live values. To limit clutter, minor tags hide when you zoom out; the key tags stay visible.

Tags, valve labels, equipment names, flow animation, cut-aways and a slow auto-orbit can be switched on or off in **View**.

---

## 5. Left panel: Operate, Loops, Faults, View

### Operate

- **Set-point sliders** for the plant-wide control system:
  - production rate (FC-111)
  - product G mol % (AC-140)
  - reactor pressure (PC-101), level (LC-101) and temperature (TC-101)
  - separator level (LC-102)
  - stripper level (LC-103) and temperature (TC-103)
  - reactor-feed A (AC-123)
  - purge B (AC-130)

  Each slider shows its live process value (PV). Changes are applied when you release the slider, logged in **Events**, and marked on the trends with a dashed line.
- **Hand-set valves:** the compressor recycle valve (XMV5) and agitator speed (XMV12).
- **Scenarios:** one-click presets — *Base case*, *Production −15 %*, *Production +8 %*, *G/H 60/40*, *G/H 40/60*, *Pressure −100 kPa*.

### Loops

One faceplate per PI controller showing:

- PV, SP and output, with an output bar and the valve or cascade target it drives
- an **AUTO/MAN** toggle; in MAN, a slider drives the valve directly
- editable **Kc** and **τI** (hours), which take effect immediately and are logged
- a running **IAE** (integral of absolute error)
- a note when the loop is unused in the current control structure, or when it is reading a soft sensor instead of the analyzer

### Faults

The 15 classic Tennessee Eastman disturbances, each with its type (step, random, slow drift or sticking):

| IDV | Disturbance | IDV | Disturbance |
|---|---|---|---|
| 1 | A/C feed ratio, B constant (step) | 9 | D feed temperature (random) |
| 2 | B composition, A/C ratio constant (step) | 10 | C feed temperature (random) |
| 3 | D feed temperature (step) | 11 | Reactor CW inlet temperature (random) |
| 4 | Reactor CW inlet temperature (step) | 12 | Condenser CW inlet temperature (random) |
| 5 | Condenser CW inlet temperature (step) | 13 | Reaction kinetics (slow drift) |
| 6 | A feed loss (step) | 14 | Reactor CW valve sticking |
| 7 | C header pressure loss (step) | 15 | Condenser CW valve sticking |
| 8 | A, B, C feed composition (random) | | |

**Clear all disturbances** switches every IDV off.

### View

Display toggles, the stream-colour legend and navigation hints.

---

## 6. Right panel: inspector, trends, analyzers, valves, events

### Inspector

With **nothing selected**, it shows the **Plant overview**:

- production in m³/h and t/h
- product G/H
- **operating cost in $/h and $/t**, using the Downs & Vogel cost function: purge losses + D, E, F lost in product + compressor power + steam
- reactor state
- gauges showing pressure and liquid inventories against their **trip limits**

With **a unit selected**, it shows unit-specific detail:

- **Reactor:**
  - pressure, level and temperature gauges with the set-point marked
  - all four reaction rates and the heat released
  - cooling-coil flow, inlet/outlet temperatures and duty
  - **twin estimates of catalyst activity and coil fouling**
  - vapour and liquid composition bars against the base case
- **Condenser:** process and cooling-water duty, condensed flow, vapour fraction
- **Separator:** state, flows, vapour and liquid compositions
- **Compressor:** work, suction flow, recycle bypass, head
- **Stripper:** state, fraction of each component stripped overhead, flows, product composition
- **Flare/purge:** purge flow, value lost, purge analyzer
- **Product:** flow, mass rate, G : H mass ratio, product analyzer
- **Feeds:** flow, valve, base value, and which loop adjusts it
- **Cooling tower** and **control room** summaries

### Charts

- **Trends.** Pick a group:
  - Reactor
  - Separator & stripper
  - Product
  - Feeds
  - Gas loop & purge
  - Key valves
  - Economics (cost and reaction rates)

  Pick a window of 1, 4, 12 or 48 h. Each group is drawn as stacked strips with the set-point dashed, event markers, and current, minimum and maximum values. **Forecast 2 h** runs a copy of the plant ahead from now and draws the predicted trajectory in a shaded band, with a warning if it predicts a trip.
- **Analyzers.** Latest reactor-feed, purge and product analyses against the base case. Feed and purge are sampled every 6 min, product every 15 min, each reported one sample late, as in TE.
- **Valves.** All 12 manipulated variables (XMVs) against their base-case positions, flagged MAN when hand-set.
- **Events.** A timestamped log of set-point and tuning changes, disturbances, alarms raised and cleared, structure and design changes, and trips.

---

## 7. Top bar: clock, speed, alarms, equations

- **Play/pause** (Space) and the **plant clock** (hh:mm:ss of plant time).
- **Speed:** 1×, 10×, 60×, 300× or 1200× (1 s = 20 min). Reactor-temperature dynamics take minutes, while composition and inventory responses take hours, so use 300–1200× for composition and economic studies.
- **⏩ +1 h** integrates one hour of plant time immediately.
- **↺ Reset** restarts from the base-case steady state and clears disturbances.
- **∑ Equations** (E) opens the model equations with **live values**:
  - kinetics (Arrhenius with partial-pressure power laws)
  - reactor vapour and liquid balances with interphase transfer
  - Antoine vapour pressures
  - reactor energy balance and ε-NTU cooling coil
  - pressure-driven flows
  - Rachford–Rice flash
  - Kremser stripping
  - velocity-form PI law and the loop table
  - the cost function
  - the digital-twin estimators and the recursive least squares (RLS) update
- **Alarms.** Chips for high reactor pressure, temperature out of range, abnormal levels, A-feed loss, a saturated cooling-water valve, product G off its set-point, and **PLANT TRIPPED**. Alarms have hysteresis so they do not chatter.

**Interlocks (emergency shutdown):**

- reactor pressure above 3000 kPa
- reactor liquid below 2 or above 24 m³
- reactor temperature above 175 °C
- separator liquid below 1 or above 12 m³
- stripper liquid below 1 or above 8 m³

On a trip the simulation stops. Choose **Restart plant**, or **Inspect first** to study the trends that led to it.

---

## 8. Labs workspace

Open **Labs** (or press L). **Every experiment runs on copies of the live plant**, so the main simulation keeps running and nothing you try in a lab affects it until you press an *Apply…* button. Long runs show their progress and can be read while they compute.

### 8.1 Step test & identification

**Purpose:** open-loop identification and model-based PI tuning.

1. Choose a **manipulated variable** (any XMV) and a **measured response** (any of XMEAS 1–22, the product-G analyzer, or the true product-G composition).
2. Set the step size (±15 %) and the recording time (0.5–10 h). By default the loop that controls the response is also opened, so you see the open-loop process.
3. **Run step test.** The lab records the response every 30 s and fits:
   - a **first-order-plus-dead-time model** *K e^(−θs)/(τs+1)*: gain K, time constant τ, dead time θ, and R²; or
   - an **integrator plus dead time** (slope k′, θ) when the response does not settle, as for levels and pressure.
4. It works out PI settings by **SIMC (Skogestad)** with an adjustable τc/θ, **IMC-PI**, **Ziegler–Nichols (reaction curve)** and **Cohen–Coon**. It also states the controller action implied by the sign of the gain.
5. If an existing loop pairs that input and output, **To tuning lab** sends the chosen settings to Loop tuning.

*Example:* a 5 % step in D feed gives a product-G response with K ≈ 0.66 mol %/%, τ ≈ 86 min, θ ≈ 14 min and R² ≈ 0.999.

### 8.2 Loop tuning

**Purpose:** closed-loop comparison of the current and candidate PI settings.

- Choose a loop and a test: a **set-point step** of adjustable size, or **any IDV disturbance**.
- Enter a candidate Kc and τI (or receive them from identification) and click **Compare**. Two identical plant copies run side by side.
- **Outputs:** PV with the set-point, the controller-output trajectories, and a table of **IAE**, **overshoot**, **settling time (±5 %)**, **total valve travel** and trip status.
- **Apply candidate to the live loop** writes the new tuning to the plant. It is logged and marked on the trends.

### 8.3 Control structure & RGA

**Purpose:** plant-wide control-structure design.

**Two control structures:**

| | Structure A, plant-wide (default) | Structure B, P&ID pairing |
|---|---|---|
| Reactor level | → separator-temperature set-point (cascade through the condenser) | → E feed |
| Reactor pressure | → A & C feed | → purge valve |
| Production rate | → E feed | → A & C feed |
| Purge | → purge B composition (AC-130) | used for pressure |

- **Apply selected structure** switches the live plant. Switching is bumpless and logged.
- **Compare A vs B (8 h)** runs both structures under the same upset: production +8 % or −15 %, G/H 60/40, IDV(1), IDV(8) or IDV(13). It plots reactor pressure and level, marks trips, and reports total IAE and cost. In testing, **structure B trips on high pressure within about 1.5–6 h in every scenario, while A rides through.** This is a striking lesson in why pressure should be paired with the large A & C feed rather than the small purge stream.

**Relative gain array (RGA):**

- Choose three outputs and three inputs and a horizon. The lab steps each input by +2 % on a plant copy, with the loops being paired opened, and builds the **gain matrix G**, the **RGA Λ = G ∘ (G⁻¹)ᵀ** (as a colour-coded heat map), the **suggested pairing** (relative gains closest to 1, none negative) and the **Niederlinski index**.
- With the defaults (production, product G, reactor pressure × E, D, A & C feeds), the RGA recommends production–E, G–D and pressure–A & C: the structure-A pairing.
- Gains are taken at a finite horizon because pressure and level are integrating when their loops are open. This is a good discussion point in itself.

### 8.4 Design & optimization

**Purpose:** steady-state economics and design trade-offs.

**Equipment design sliders:** stripper equilibrium stages *N*, reactor cooling-coil area ×, condenser area × and compressor capacity ×. The panel shows an **annualised capital-cost proxy** next to the live operating cost.

> The capital-cost scaling is a rough illustrative formula, not a real costing method. Use it to show the shape of capital-versus-operating trade-offs, not to quote numbers.

- **Apply to live plant** changes the design while the plant runs; **Reset design** restores the base design.

**Steady-state sweep:**

1. Choose a **decision variable**:
   - set-points: reactor pressure, temperature or level; purge B; stripper temperature; reactor-feed A
   - valves: compressor recycle valve, agitator speed
   - design: stripper stages, coil area, condenser area
2. Set the range, number of points and settling time per point.
3. Choose the **objective**: operating cost ($/h), operating + capital ($/h), or cost per tonne ($/t).

For each point the lab settles a plant copy with every loop in AUTO and averages the last hour. It reports cost, production, pressure and G %, and marks points that are **infeasible**: a trip, pressure at or above the 2895 kPa alarm, or a saturated valve. The best feasible point is highlighted and **Apply best point to the live plant** implements it.

*Example:* sweeping the reactor-pressure set-point from 2600 to 2900 kPa gives a minimum operating cost of about **$177/h near 2800 kPa**, against about $179/h at the base case, just inside the alarm limit. Pushing economics against a constraint like this is the classic TE optimization result.

### 8.5 Hybrid twin & soft sensor

**Purpose:** digital-twin calibration, soft sensing, and hybrid (physics + machine-learning) modelling.

**Plant truth, hidden from the twin:**

- **Catalyst deactivation** (%/h) and **reactor-coil fouling** (%/h) degrade the plant without telling the twin.
- **Regenerate catalyst** and **Clean coil** restore them.

**Online estimation (twin calibration):**

- **Catalyst activity α̂.** The D consumed (D feed minus D purged) is compared with the rate predicted by nominal kinetics. The kinetics use the measured temperature, pressure and level and partial pressures from the purge analyzer.
- **Coil UA ratio.** Estimated from the cooling-water ε-NTU relation using measured temperatures and valve position. It relies on an **assumed** CW inlet temperature, which you can change. Turn on **IDV(4)** to see how a wrong assumption biases the estimate.
- A health chart compares the estimates with the hidden truth. In testing both stay within about 2 % of the truth. If deactivation is left running, the reactor eventually trips on pressure, which shows why a twin's health estimate matters.

**Soft sensor for product G.** Three estimators run side by side against the 15-minute-delayed analyzer and the (normally unmeasurable) true composition:

| Model | How it works |
|---|---|
| **Mechanistic** | D/E material balance *G ≈ c₀·100·F_D/(F_D + η·F_E)* passed through first-order lags whose time constants come from **measured holdups ÷ measured flows** |
| **Data-driven** | **Recursive least squares** (linear, adjustable forgetting factor λ) *or* a **neural net** (8 tanh units, trained by Adam on a replay buffer). Inputs are 7 filtered measurements plus a bias, trained online on each analyzer sample aligned with its 15-minute dead time. |
| **Hybrid** | Mechanistic estimate plus a **learned residual** (RLS or neural net) trained on *analyzer − mechanistic* |

**Controls:**

- learner type, λ, *learn online* (switch it off to freeze the models), and *reset models*
- **Inferential control:** AC-140 can use the analyzer, or the mechanistic, data-driven or hybrid soft sensor as its measurement
- quick actions: G/H → 60/40, G/H → 48/52, toggle IDV(8), toggle IDV(4)

**Outputs:**

- a live chart of truth, analyzer samples, mechanistic, data-driven and hybrid estimates against the AC-140 set-point
- a root-mean-square error (RMSE) table, against the truth and against the analyzer
- the learned residual coefficients (or the neural-net training loss)

*Typical result:* after a G/H set-point step, RMSE against the truth was about **0.10 mol % for the hybrid**, 0.5 for the mechanistic model and 0.85 for the data-driven model. Freezing learning and moving the set-point out of the training range shows the data-driven model failing to extrapolate. Catalyst deactivation shows the mechanistic model drifting while the hybrid adapts.

---

## 9. What is under the hood

| Layer | Implementation |
|---|---|
| **Dynamic model** | About 45 states: reactor vapour and liquid holdups for 8 components, separator vapour and liquid, stripper liquid, three energy balances, valve actuator lags. Explicit Euler with Δt = 0.5 s; one plant hour takes about 0.1–0.2 s of computing. |
| **Thermodynamics** | Antoine vapour pressures for D–H, ideal gas, Rachford–Rice isothermal flash in the separator (A, B, C non-condensable), interphase transfer in the reactor |
| **Kinetics** | Four Arrhenius power-law rates in reactor partial pressures, proportional to reactor vapour volume |
| **Equipment** | ε-NTU reactor coil (with agitator effect) and condenser; pressure-driven effluent, purge and compressor curve with a recycle bypass; Kremser stripper with a steam energy balance |
| **Measurements** | XMEAS 1–41 with noise; sampled, delayed analyzers (6 and 15 min) |
| **Control** | 11 velocity-form PI loops with anti-windup, a cascade (LC-101 → TC-102), AUTO/MAN, live retuning, switchable structures A and B |
| **Disturbances and degradation** | IDV 1–15 (steps, Ornstein–Uhlenbeck random processes, kinetic drift, valve stiction); hidden catalyst deactivation and coil fouling |
| **Safety** | TE shutdown interlocks and an alarm system with hysteresis |
| **Economics** | Downs & Vogel operating-cost function |
| **Twin layer** | Health estimators, soft sensors (mechanistic / RLS / neural net / hybrid), inferential control, 2-hour forecast by simulating a copy of the plant |
| **Graphics and UI** | three.js (physically based materials, shadows, live close-up camera), HTML labels, KaTeX equations; UW–Madison red/white palette and Red Hat typefaces |

The base case reproduces the published values closely. For example: A feed 0.26 (published 0.251) kscmh, D feed 3577 (3664) kg/h, E feed 4531 (4509) kg/h, recycle 27.0 (26.9) kscmh, purge 0.33 (0.337) kscmh, compressor work 346 (341) kW, operating cost ≈ $179 (≈ $170) per hour.

---

## 10. Courses and suggested class exercises

### Process Dynamics and Control (undergraduate)

- **First-order and dead-time systems:** step test D feed → product G; compare the fitted τ and θ with the residence times shown in the inspector.
- **PI tuning:** derive SIMC, IMC, Ziegler–Nichols and Cohen–Coon settings, then compare them on a set-point step in **Loop tuning** (IAE against valve travel).
- **Integrating processes:** step test the separator level against its underflow and see the integrator fit; discuss level-controller tuning.
- **Feedback with analyzer delay:** watch AC-140 cycle with the 15-minute analyzer; compare with inferential control (hybrid soft sensor).
- **Valve stiction:** turn on IDV(14) and watch TC-101 limit-cycle in the trends and valve panel.

### Advanced and Plant-wide Process Control (senior / graduate)

- **Control-structure design:** compare structures A and B under IDV(1), IDV(8) and production changes; explain the trips through material balances (where does excess A & C go?).
- **RGA and Niederlinski index:** compute the RGA for production, G and pressure against D, E and A & C feeds; justify the pairing; discuss finite-horizon gains for integrating units.
- **Inventory and throughput control:** move the production set-point and follow how the inventory loops propagate the change (Luyben/Skogestad plant-wide procedure).
- **Cascade control:** LC-101 → TC-102 → condenser cooling water.
- **Disturbance rejection:** rank IDV 1–15 by their effect on the cost and on loop IAE.

### Process Design / Capstone Design

- **Economics of operation:** the Downs & Vogel cost breakdown; the effect of purge composition on raw-material losses.
- **Steady-state optimization:** sweep reactor pressure, purge B or stripper temperature; find the cost minimum and the active constraint.
- **Equipment trade-offs:** stripper stages against product E loss and steam; coil or condenser area against controllability (valve saturation) and capital (illustrative).
- **Recycle and purge design:** inert B build-up, purge sizing, the snowball effect.

### Reaction Engineering

- Selectivity G : H against temperature (activation energies differ by about a factor of 2); the reactor energy balance and thermal stability; catalyst deactivation and its route to a pressure trip.

### Separations / Thermodynamics

- Vapour–liquid equilibrium in the separator (Rachford–Rice, K-values against temperature); Kremser stripping-factor analysis; the dew-point behaviour that makes the reactor level integrating.

### Chemical Process Modelling and Simulation (numerical methods)

- Formulating differential balances, stiffness and time step, steady-state initialisation, model calibration against published data (open the **Equations** panel with live values).

### Process Data Analytics / Machine Learning for Chemical Engineers

- **Soft sensors:** mechanistic against data-driven against hybrid; online learning (RLS with forgetting) and neural networks; dead-time alignment of lab or analyzer data.
- **Extrapolation and data coverage:** freeze learning, move the set-point, and watch the data-driven model fail.
- **Concept drift:** catalyst deactivation, recalibration and the role of the forgetting factor.
- **Fault scenarios** for anomaly-detection discussion. Use the official TE data sets for published benchmarking.

### Digital Twins / Industry 4.0 / Process Safety

- **Twin calibration:** estimating hidden health states (catalyst activity, fouling) from routine measurements; how a wrong assumption biases them (IDV(4)).
- **Predictive use:** run *Forecast 2 h* before and after an upset to anticipate a trip.
- **Process safety:** interlocks, alarm hysteresis and alarm floods (IDV(6)), and the protection layers between alarm and trip.

### A suggested 50-minute lab session

| Time | Activity |
|---|---|
| 0–10 min | Tour: navigation, inspector, base-case economics |
| 10–20 min | Step test D feed → product G; fit and get SIMC settings |
| 20–30 min | Loop tuning: compare current and SIMC settings for AC-140 |
| 30–40 min | Control structure: compare A and B under IDV(1); compute the RGA |
| 40–50 min | Hybrid twin: catalyst deactivation at 3 %/h, watch the estimate track it and compare the soft sensors |

---

## 11. Keyboard shortcuts

| Key | Action |
|---|---|
| **Space** | Play / pause |
| **E** | Toggle the equations panel |
| **L** | Toggle Labs |
| **Esc** | Close the open panel, or deselect and return to the plant overview |

---

## 12. Tag and variable reference

### Equipment

| Tag | Equipment |
|---|---|
| R-101 | Reactor (cooling coil, agitator, sparger) |
| E-101 | Product condenser (shell and tube) |
| V-101 | Vapour–liquid separator |
| K-101 | Recycle compressor (with recycle bypass) |
| C-101 | Product stripper (8 sieve trays, steam reboiler) |
| P-101 / P-102 | Product pump / separator underflow pump |
| T-201 | Product tank |
| CT-101 | Cooling tower |

### Manipulated variables (XMV)

| XMV | Name | XMV | Name |
|---|---|---|---|
| 1 | D feed | 7 | Separator liquid flow |
| 2 | E feed | 8 | Stripper product flow |
| 3 | A feed | 9 | Stripper steam valve |
| 4 | A & C feed | 10 | Reactor cooling water |
| 5 | Compressor recycle valve | 11 | Condenser cooling water |
| 6 | Purge valve | 12 | Agitator speed |

### Controllers (structure A)

| Loop | Controlled → manipulated |
|---|---|
| TC-101 | Reactor temperature → XMV10 reactor CW |
| PC-101 | Reactor pressure → XMV4 A & C feed |
| LC-101 | Reactor level → TC-102 set-point (cascade) |
| TC-102 | Separator temperature → XMV11 condenser CW |
| LC-102 | Separator level → XMV7 |
| LC-103 | Stripper level → XMV8 |
| TC-103 | Stripper temperature → XMV9 steam |
| FC-111 | Production rate → XMV2 E feed |
| AC-140 | Product G → XMV1 D feed |
| AC-123 | Reactor-feed A → XMV3 A feed |
| AC-130 | Purge B → XMV6 purge |

### Measurements

- **XMEAS 1–22:** continuous flows, pressures, levels, temperatures and compressor work, shown as FI, PI, LI, TI and JI tags in 3D.
- **XMEAS 23–28:** reactor-feed analysis (A–F), 6-minute sampling.
- **XMEAS 29–36:** purge analysis (A–H), 6-minute sampling.
- **XMEAS 37–41:** product analysis (D–H), 15-minute sampling.

---

## 13. Limitations and good practice

- **Reduced-order model.** It reproduces the published base case and the qualitative TE behaviour (integrating level and pressure, recycle interaction, delayed analyzers, IDV effects) but not the original code's exact trajectories. IDV magnitudes are approximate.
- **Finite-horizon RGA.** Gains depend on the chosen horizon because some units are integrating when their loops are open.
- **Capital costs** in the design lab are illustrative.
- **Performance.** Labs run synchronously in short chunks. A long sweep (many points × long settling times) takes 10–30 s; the live plant slows while it runs. Software-only graphics (no GPU) are much slower.
- **No persistence.** Reloading the page restarts the plant at the base case. Use the Events log and trends during a session.
- **Not for safety decisions.** This is an educational simulator.

---

## 14. The code in this folder

The published page is a single self-contained HTML file. The `Code/` subfolder holds the sources it is built from,
so the model, the estimator, the controllers and every lab algorithm can be read, checked and modified.

```
Code/
├── package.json          # three.js, KaTeX and esbuild; npm run build
├── build.mjs             # bundles src/ and writes ../Tennessee Eastman Digital Twin.html
├── tests/run_checks.mjs  # runs the model checks in Node, without a browser
└── src/
    ├── body.html         # the page markup (panels, tabs, canvases)
    ├── style.css         # the stylesheet
    ├── sim.js            # the dynamic model: kinetics, flash, stripper, energy …
    ├── twin.js           # the digital-twin layer: catalyst-activity and …
    ├── init.js           # the base-case steady state the page starts from
    ├── scene.js          # the 3D plant (three.js)
    ├── labs.js           # the five labs: step test, loop tuning, control structure …
    └── main.js           # entry point: renderer, panels, faceplates, inspector, …
```

| File | What it contains |
|---|---|
| `src/sim.js` | the dynamic model: kinetics, flash, stripper, energy balances, pressure-driven flows, the eleven PI loops in two structures, IDV 1–15, interlocks and alarms |
| `src/twin.js` | the digital-twin layer: catalyst-activity and coil-fouling estimators, and the mechanistic, data-driven (RLS / neural net) and hybrid soft sensors for product G |
| `src/init.js` | the base-case steady state the page starts from |
| `src/scene.js` | the 3D plant (three.js); it only displays the state of the model |
| `src/labs.js` | the five labs: step test, loop tuning, control structure and RGA, design and optimization, hybrid twin |
| `src/main.js` | entry point: renderer, panels, faceplates, inspector, trends, forecast, equations panel, loop |

**Build it**

```bash
cd Code
npm install          # three.js, KaTeX, esbuild
npm run build        # writes ../Tennessee Eastman Digital Twin.html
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

## 15. Slides

`slides/` holds a presentation that walks through the system, the twin and the Labs, built in the
UW–Madison beamer theme:

```
slides/
├── tennessee_eastman_twin.pdf # the deck
├── tennessee_eastman_twin.tex # its source
├── twin_preamble.tex          # shared preamble (theme, colours, macros)
├── beamer*.sty, UW_*.pdf      # the Wisconsin beamer theme
└── figs/                      # screenshots captured from this twin
```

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

The figures in `figs/` are screenshots of this twin, captured from the published page, so the slides and the
software cannot drift apart.

Rebuild the deck with:

```bash
cd slides
pdflatex tennessee_eastman_twin.tex && pdflatex tennessee_eastman_twin.tex
```

---

## 16. References

- Zavala, V. M., Mukherjee, A., & Flory, J. C. (2026). Digital twins for chemical engineering: research, education, and outreach. *arXiv preprint* arXiv:2612.27644. [https://doi.org/10.48550/arXiv.2612.27644](https://doi.org/10.48550/arXiv.2612.27644)
- Downs, J. J. & Vogel, E. F. (1993). A plant-wide industrial process control problem. *Computers & Chemical Engineering*, 17(3), 245–255.
- Lyman, P. R. & Georgakis, C. (1995). Plant-wide control of the Tennessee Eastman problem. *Computers & Chemical Engineering*, 19(3), 321–331.
- Ricker, N. L. (1996). Decentralized control of the Tennessee Eastman challenge process. *Journal of Process Control*, 6(4), 205–221.
- Larsson, T., Hestetun, K., Hovland, E. & Skogestad, S. (2001). Self-optimizing control of a large-scale plant: the Tennessee Eastman process. *Industrial & Engineering Chemistry Research*, 40(22), 4889–4901.
- Skogestad, S. (2003). Simple analytic rules for model reduction and PID controller tuning. *Journal of Process Control*, 13(4), 291–309.
- Bristol, E. H. (1966). On a new measure of interaction for multivariable process control. *IEEE Transactions on Automatic Control*, 11(1), 133–134.
- Psichogios, D. C. & Ungar, L. H. (1992). A hybrid neural network–first principles approach to process modeling. *AIChE Journal*, 38(10), 1499–1511.
- Bathelt, A., Ricker, N. L. & Jelali, M. (2015). Revision of the Tennessee Eastman process model. *IFAC-PapersOnLine*, 48(8), 309–314.
