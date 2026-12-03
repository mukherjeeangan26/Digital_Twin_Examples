# Digital Twins

**Interactive digital twins of benchmark chemical processes for modeling, optimization, control, and other process systems engineering (PSE) concepts.**

Each twin pairs a 3D model of the plant with a live dynamic simulator, a control system, disturbance and fault scenarios, and built-in experiments. Every twin is one self-contained HTML file that runs in a web browser, with no installation, server, or license.

---

## Purpose

This repository is meant to serve four audiences:

| Audience | How the twins help |
|---|---|
| **Teaching** | Live lecture demonstrations and lab assignments for courses such as process dynamics and control, plant-wide control, process design, reaction engineering, separations, and process data analytics/ML. |
| **Self-learning** | Students can experiment safely: step tests, controller tuning, faults, shutdowns, and optimization, with the model equations shown alongside live values. |
| **Research** | Quick prototyping and illustration of PSE methods, including system identification, control-structure selection, steady-state optimization, state and parameter estimation, soft sensing, and hybrid physics + machine-learning modeling. |
| **Outreach and demonstration** | Visual, intuitive showcases of what digital twins can do for chemical processes, for open houses, seminars, industry partners, and prospective students. |

The common thread is **one consistent environment** in which modeling, simulation, optimization, control, and data-driven methods can be shown working together on recognizable benchmark problems.

---

## Processes

| # | Process | Folder | Highlights | Status |
|---|---|---|---|---|
| 1 | **Tennessee Eastman Process (TEP)** | [`Tennessee Eastman Process/`](Tennessee%20Eastman%20Process/) | Reactor, condenser, separator, recycle compressor and stripper; 8 components and 4 reactions; 11 PI loops; all 15 standard disturbances (IDVs); shutdown interlocks; operating cost. **Labs:** step-test identification and PI tuning, comparison of two control structures, relative gain array (RGA), design and steady-state optimization, hybrid soft sensors with online catalyst and fouling estimation. | ✅ Available |
| 2 | **Quadruple-Tank Process (QTP)** | [`Quadruple Tank/`](Quadruple%20Tank/) | Johansson's four-tank laboratory rig with two pumps and two three-way valves; adjustable multivariable zero, switching between minimum-phase (P−) and non-minimum-phase (P+) operation; manual, decentralized PI, decoupled PI and constrained MPC control; 12 faults; extended Kalman filter. **Labs:** 2×2 step-test identification and SIMC tuning, controller comparison, RGA and valve-split design map with steady-state optimization, PCA monitoring and model-based fault diagnosis, gray-box / neural-net / hybrid modelling. | ✅ Available |
| 3 | **Wastewater Treatment: Benchmark Simulation Model No. 1 (BSM1)** | [`BSM1 Wastewater Treatment/`](BSM1%20Wastewater%20Treatment/) | IWA/COST activated-sludge benchmark: ASM1 biology in two anoxic and three aerated tanks with a Takács 10-layer secondary clarifier; internal and return-sludge recycles; dry-weather, rain and storm influent (synthetic, or load the official files); BSM1 default DO and nitrate PI control plus ammonium-based aeration control; EQI/OCI evaluation; 12 faults; temperature effects; parallel-model twin. **Labs:** DO/nitrate loop identification and SIMC tuning, BSM1 strategy evaluation (EQI, OCI, violations), EQI–OCI trade-off sweeps for set-points, sludge age and anoxic volume, PCA and model-based fault diagnosis, gray-box / neural-net / hybrid modelling of temperature effects. | ✅ Available |
| … | *More benchmark processes to come* | | | 🛠 Planned |

<!--
To add a process, append a row to the table above and create a subfolder with:
  <Process Name>/
    ├── <Process-Name>-Digital-Twin.html   # self-contained twin
    └── README.md                          # walkthrough, features, course mapping, references
-->

Each process folder has its own `README.md` with a full walkthrough, a feature list, suggested course exercises, and references.

---

## Getting started

1. Clone or download this repository, or download a single twin's `.html` file.
2. Open the `.html` file in a recent desktop browser (Chrome, Edge, Firefox, or Safari).
3. Follow the process folder's `README.md` for a guided tour.

> **Tip:** GPU-accelerated graphics give the smoothest experience. Fonts load from Google Fonts when online, and the page falls back to system fonts when offline.

---

## Design principles

- **Self-contained:** one HTML file per twin, with no dependencies to install.
- **Transparent:** model equations are shown in the app with live values.
- **Experiment-ready:** labs run on copies of the live plant, so experiments never disturb the running twin.
- **Benchmark-anchored:** each twin is calibrated to a published base case from the literature.

> **Note on fidelity:** the twins are teaching and research-illustration models. They are calibrated to the published base cases but are reduced-order versions, not the original benchmark codes. For formal benchmarking (for example, published fault-detection studies), use the official benchmark simulators and data sets referenced in each process folder.

---

## How to cite

If you use this repository in teaching materials, presentations, or publications, please cite it as:

> Mukherjee, A. (2026). **Digital Twins: interactive digital twins of benchmark chemical processes for process systems engineering.** GitHub repository. https://github.com/mukherjeeangan26/Digital_Twin_Examples

```bibtex
@misc{mukherjee2026digitaltwins,
  author       = {Mukherjee, Angan},
  title        = {Digital Twins: Interactive Digital Twins of Benchmark Chemical Processes for Process Systems Engineering},
  year         = {2026},
  howpublished = {\url{https://github.com/mukherjeeangan26/Digital_Twin_Examples}},
  note         = {Version 1.0}
}
```

Please also cite the original publication for each benchmark you use:

| Process | Original reference |
|---|---|
| Tennessee Eastman Process | Downs, J. J., & Vogel, E. F. (1993). A plant-wide industrial process control problem. *Computers & Chemical Engineering*, 17(3), 245–255. |
| Quadruple-Tank Process | Johansson, K. H. (2000). The quadruple-tank process: A multivariable laboratory process with an adjustable zero. *IEEE Transactions on Control Systems Technology*, 8(3), 456–465. |
| BSM1 (wastewater) | Alex, J., Benedetti, L., Copp, J., Gernaey, K. V., Jeppsson, U., Nopens, I., Pons, M.-N., Rieger, L., Rosen, C., Steyer, J.-P., Vanrolleghem, P., & Winkler, S. (2008). *Benchmark Simulation Model no. 1 (BSM1)*. Technical report, Lund University; and Copp, J. B. (Ed.) (2002). *The COST Simulation Benchmark: Description and Simulator Manual*. Office for Official Publications of the European Communities. |

*Tip:* adding a `CITATION.cff` file to the repository root makes GitHub show a "Cite this repository" button automatically.

---

## Contributing

Contributions are welcome, including new benchmark processes, new lab modules, bug fixes, and course materials. Please open an [issue](https://github.com/mukherjeeangan26/Digital_Twin_Examples/issues) to discuss an idea before submitting a pull request. New twins should follow the folder layout above and include a process `README.md`.

## Contact

Angan Mukherjee · [@mukherjeeangan26](https://github.com/mukherjeeangan26)

Questions and suggestions: please open an [issue](https://github.com/mukherjeeangan26/Digital_Twin_Examples/issues).
