# Digital Twins

**Interactive digital twins of benchmark chemical processes for modeling, optimization, control, and other process systems engineering (PSE) concepts.**

Each twin pairs a 3D model of the plant with a live dynamic simulator, a control system, disturbance and fault scenarios, and built-in experiments. Every twin is one self-contained HTML file that runs in a web browser, with no installation, server, or license.

---

## Purpose

This repository is meant to serve four audiences:

| Audience | How the twins help |
|---|---|
| **Teaching** | Live lecture demonstrations and lab assignments for courses such as process dynamics and control, plant-wide control, process design, reaction engineering, bioprocess engineering, separations, and process data analytics/ML. |
| **Self-learning** | Students can experiment safely: step tests, controller tuning, faults, shutdowns, and optimization, with the model equations shown alongside live values. |
| **Research** | Quick prototyping and illustration of PSE methods, including system identification, control-structure selection, nonlinear and model predictive control, steady-state optimization, state and parameter estimation, soft sensing, and hybrid physics + machine-learning modeling. |
| **Outreach and demonstration** | Visual, intuitive showcases of what digital twins can do for chemical processes, for open houses, seminars, industry partners, and prospective students. |

The common thread is **one consistent environment** in which modeling, simulation, optimization, control, and data-driven methods can be shown working together on recognizable benchmark problems.

---

## Processes

| # | Process | Folder | Highlights | Status |
|---|---|---|---|---|
| 1 | **Tennessee Eastman Process (TEP)** | [`Tennessee Eastman Process/`](Tennessee%20Eastman%20Process/) | Reactor, condenser, separator, recycle compressor and stripper; 8 components and 4 reactions; 11 PI loops; all 15 standard disturbances (IDVs); shutdown interlocks; operating cost. **Labs:** step-test identification and PI tuning, comparison of two control structures, relative gain array (RGA), design and steady-state optimization, hybrid soft sensors with online catalyst and fouling estimation. | ✅ Available |
| 2 | **Quadruple-Tank Process (QTP)** | [`Quadruple Tank/`](Quadruple%20Tank/) | Johansson's four-tank laboratory rig with two pumps and two three-way valves; adjustable multivariable zero, switching between minimum-phase (P−) and non-minimum-phase (P+) operation; manual, decentralized PI, decoupled PI and constrained MPC control; 12 faults; extended Kalman filter. **Labs:** 2×2 step-test identification and SIMC tuning, controller comparison, RGA and valve-split design map with steady-state optimization, PCA monitoring and model-based fault diagnosis, gray-box / neural-net / hybrid modelling. | ✅ Available |
| 3 | **Wastewater Treatment: Benchmark Simulation Model No. 1 (BSM1)** | [`BSM1 Wastewater Treatment/`](BSM1%20Wastewater%20Treatment/) | IWA/COST activated-sludge benchmark: ASM1 biology in two anoxic and three aerated tanks with a Takács 10-layer secondary clarifier; internal and return-sludge recycles; dry-weather, rain and storm influent (synthetic, or load the official files); BSM1 default DO and nitrate PI control plus ammonium-based aeration control; EQI/OCI evaluation; 12 faults; temperature effects; parallel-model twin. **Labs:** DO/nitrate loop identification and SIMC tuning, BSM1 strategy evaluation (EQI, OCI, violations), EQI–OCI trade-off sweeps for set-points, sludge age and anoxic volume, PCA and model-based fault diagnosis, gray-box / neural-net / hybrid modelling of temperature effects. | ✅ Available |
| 4 | **Van de Vusse Reactor** | [`Van de Vusse Reactor/`](Van%20de%20Vusse%20Reactor/) | Jacketed CSTR with the series–parallel reactions A → B → C, 2A → D (Chen et al. 1995 parameters); input multiplicity, a gain sign change at the c<sub>B</sub> maximum and non-minimum-phase behaviour on the low branch; decentralised PI, offset-free linear MPC and nonlinear MPC; EKF with feed-disturbance states and a delayed online analyser; 12 faults; temperature interlock. **Labs:** step-test identification on both branches with SIMC tuning, PI / MPC / NMPC comparison, steady-state operating map and economic RTO (adaptive with EKF estimates), PCA and model-based fault diagnosis, gray-box / neural-net / hybrid kinetic modelling. | ✅ Available |
| 5 | **pH Neutralization Reactor** | [`pH Neutralization Reactor/`](pH%20Neutralization%20Reactor/) | Henson & Seborg acid–base–buffer CSTR (HNO₃ / NaHCO₃ / NaOH) in reaction-invariant form with the full charge balance; process gain varying more than tenfold along the titration curve; pH probe with transport delay and electrode lag; PI, gain-scheduled PI, reaction-invariant (Wiener-inverse) PI and nonlinear MPC; EKF with an acid-load disturbance state; discharge-compliance and reagent-cost accounting; 12 faults; level interlock. **Labs:** step tests that build a gain map along the titration curve with SIMC tuning, five-way controller comparison, titration curves and buffer/tank-size design sweeps, PCA and model-based fault diagnosis, gray-box (pK fitting) / NARX / hybrid charge-balance modelling. | ✅ Available |
| 6 | **Fed-Batch Penicillin Bioreactor (IndPenSim-style)** | [`Fed-Batch Penicillin Bioreactor/`](Fed-Batch%20Penicillin%20Bioreactor/) | 100 m³ industrial *Penicillium chrysogenum* fed-batch in the spirit of IndPenSim (reduced-order, PenSim kinetics): growth and production phases, quasi-steady dissolved oxygen, off-gas OUR/CER, heat and pH loops, PAA precursor, broth discharges; recipe, DO-stat, µ-control and sugar-concentration feeding; EKF soft sensor fusing off-gas with 12-h assays; batch-to-batch variability and a batch library; 12 faults. **Labs:** loop tuning in a time-varying process, whole-batch feeding-strategy comparison, recipe and harvest-time optimization with run-to-run model updating, multiway PCA batch monitoring with end-of-batch quality prediction, serial hybrid modelling of the specific production rate. | ✅ Available |
| … | *More benchmark processes to come* | | | 🛠 Planned |

<!--
To add a process, append a row to the table above and create a subfolder with:
  <Process Name>/
    ├── <Process-Name>-Digital-Twin.html   # self-contained twin
    └── README.md                          # walkthrough, features, course mapping, references
-->

Each process folder has its own `README.md` with a full walkthrough, a feature list, suggested course exercises, and references.

Alongside the twin page, each process folder now also carries:

- **`Code/`** — the readable, modular source the twin page is built from (`src/*.js`, `src/body.html`, `src/style.css`), an [esbuild](https://esbuild.github.io/) build script (`build.mjs`, `npm install && npm run build`) that regenerates the single-file `.html`, and a `tests/run_checks.mjs` suite of twelve physics and control checks for that process.
- **`*_twin.pdf`** — an approximately one-hour lecture deck for the process, in the UW–Madison beamer theme, illustrated throughout with screenshots taken from the running twin.

The decks follow the five-element view of a digital twin — physics, data, decisions, visualization and inference — set out in:

> Zavala, V. M., Mukherjee, A., & Flory, J. (2026). *Digital Twins for Chemical Engineering: Research, Education, and Outreach*. arXiv:2612.27644. <https://doi.org/10.48550/arXiv.2612.27644>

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

Please also cite the paper that frames these twins and their use in research, education and outreach:

> Zavala, V. M., Mukherjee, A., & Flory, J. (2026). **Digital Twins for Chemical Engineering: Research, Education, and Outreach.** arXiv:2612.27644. https://doi.org/10.48550/arXiv.2612.27644

```bibtex
@misc{zavala2026digitaltwinscheme,
  author       = {Zavala, Victor M. and Mukherjee, Angan and Flory, Jason},
  title        = {Digital Twins for Chemical Engineering: Research, Education, and Outreach},
  year         = {2026},
  eprint       = {2612.27644},
  archivePrefix= {arXiv},
  doi          = {10.48550/arXiv.2612.27644},
  url          = {https://doi.org/10.48550/arXiv.2612.27644}
}
```

Please also cite the original publication for each benchmark you use:

| Process | Original reference |
|---|---|
| Tennessee Eastman Process | Downs, J. J., & Vogel, E. F. (1993). A plant-wide industrial process control problem. *Computers & Chemical Engineering*, 17(3), 245–255. |
| Quadruple-Tank Process | Johansson, K. H. (2000). The quadruple-tank process: A multivariable laboratory process with an adjustable zero. *IEEE Transactions on Control Systems Technology*, 8(3), 456–465. |
| BSM1 (wastewater) | Alex, J., Benedetti, L., Copp, J., Gernaey, K. V., Jeppsson, U., Nopens, I., Pons, M.-N., Rieger, L., Rosen, C., Steyer, J.-P., Vanrolleghem, P., & Winkler, S. (2008). *Benchmark Simulation Model no. 1 (BSM1)*. Technical report, Lund University; and Copp, J. B. (Ed.) (2002). *The COST Simulation Benchmark: Description and Simulator Manual*. Office for Official Publications of the European Communities. |
| Van de Vusse reactor | van de Vusse, J. G. (1964). Plug-flow type reactor versus tank reactor. *Chemical Engineering Science*, 19(12), 994–996; Chen, H., Kremling, A., & Allgöwer, F. (1995). Nonlinear predictive control of a benchmark CSTR. *Proceedings of the 3rd European Control Conference*, 3247–3252; and Klatt, K.-U., & Engell, S. (1998). Gain-scheduling trajectory control of a continuous stirred tank reactor. *Computers & Chemical Engineering*, 22(4–5), 491–502. |
| pH neutralization reactor | Hall, R. C., & Seborg, D. E. (1989). Modelling and self-tuning control of a multivariable pH neutralization process. Part I: Modelling and multiloop control. *Proceedings of the American Control Conference*, 1822–1827; and Henson, M. A., & Seborg, D. E. (1994). Adaptive nonlinear control of a pH neutralization process. *IEEE Transactions on Control Systems Technology*, 2(3), 169–182. |
| Fed-batch penicillin (IndPenSim) | Goldrick, S., Ştefan, A., Lovett, D., Montague, G., & Lennox, B. (2015). The development of an industrial-scale fed-batch fermentation simulation. *Journal of Biotechnology*, 193, 70–82; Goldrick, S., et al. (2019). Modern day monitoring and control challenges outlined on an industrial-scale benchmark fermentation process. *Computers & Chemical Engineering*, 130, 106471; and Birol, G., Ündey, C., & Çınar, A. (2002). A modular simulation package for fed-batch fermentation: penicillin production. *Computers & Chemical Engineering*, 26(11), 1553–1565. |

*Tip:* adding a `CITATION.cff` file to the repository root makes GitHub show a "Cite this repository" button automatically.

---

## Contributing

Contributions are welcome, including new benchmark processes, new lab modules, bug fixes, and course materials. Please open an [issue](https://github.com/mukherjeeangan26/Digital_Twin_Examples/issues) to discuss an idea before submitting a pull request. New twins should follow the folder layout above and include a process `README.md`.

## Contact

Angan Mukherjee · [@mukherjeeangan26](https://github.com/mukherjeeangan26)

Questions and suggestions: please open an [issue](https://github.com/mukherjeeangan26/Digital_Twin_Examples/issues).
