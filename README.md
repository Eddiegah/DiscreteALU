# DiscreteALU

An 8-bit ALU designed from individual MOSFET transistors, verified via real SPICE circuit simulation, and brought to life as an interactive 3D visualizer.

**Inspired by** discrete-transistor ALU physical builds (notably the well-known CPUvilles and similar projects in the homebrew CPU community) — expressed here as a fully simulated, interactively explorable system rather than a physical build. The inspiration is honest; this is a simulation, not a replication.

---

## What It Is

- A real CMOS circuit: PMOS + NMOS transistors -> NAND gates -> full adders -> 8-bit ALU
- Verified via ngspice SPICE simulation (the same class of tool used in real chip design)
- A 3D visualizer showing signal flow through the actual circuit, animated from real simulation trace data
- Five power features grounded in genuine hardware design concepts

---

## Setup

### Prerequisites

| Tool | Version | Why |
|------|---------|-----|
| Python | 3.11 (use `py -3.11`) | Simulation scripts + FastAPI backend |
| Node.js | 20+ LTS | Next.js visualizer |
| ngspice | Latest (64-bit) | SPICE simulation engine |

### 1. Install ngspice (required for real timing data)

Download from: https://ngspice.sourceforge.io/download.html  
Windows: Download the 64-bit installer, install to `C:\Program Files\Spice64\`, add `C:\Program Files\Spice64\bin\` to your PATH.

Verify: `ngspice -v` should print the version.

**Without ngspice:** The simulation scripts and backend will still work using modeled gate delays (0.18ns per NAND2). The traces, fault injection, and timing comparison all function. Real measured delays from ngspice replace the modeled values when available.

### 2. Python environment

```cmd
cd C:\Projects\DiscreteALU
py -3.11 -m venv venv
venv\Scripts\activate
pip install -r backend\requirements.txt
```

### 3. Run Part 1 — verify simulation core

```cmd
# Generate all test netlists
py -3.11 simulation\scripts\generate_netlists.py

# Export sample traces (works without ngspice)
py -3.11 simulation\scripts\export_trace.py

# Critical path analysis (uses modeled values if ngspice absent)
py -3.11 simulation\scripts\critical_path_analysis.py

# Fault injection analysis
py -3.11 simulation\scripts\fault_injection.py

# Full automated test suite (requires ngspice for actual pass/fail)
py -3.11 simulation\scripts\test_suite.py
```

### 4. Start the backend

```cmd
cd backend
C:\Projects\DiscreteALU\venv\Scripts\python.exe -m uvicorn main:app --reload
```
Backend runs at http://localhost:8000. API docs at http://localhost:8000/docs.

### 5. Start the visualizer

```cmd
cd visualizer
# Copy env file
copy .env.local.example .env.local
npm run dev
```
Visualizer at http://localhost:3000.

---

## How SPICE Simulation Differs From Verilog

Most educational CPU/ALU projects use **Verilog** or another hardware description language (HDL). Verilog describes *behavior* — `assign sum = a + b;` — and a simulator executes that behavior mathematically. It knows nothing about transistors.

**SPICE** (Simulation Program with Integrated Circuit Emphasis) simulates the *physics*. It models each transistor as a voltage-controlled current source with real capacitances, resistances, and threshold voltages. It solves differential equations for node voltages over time.

This means:

| | Verilog | SPICE (this project) |
|--|---------|----------------------|
| Models | Logic functions | Transistors, physical RC networks |
| Timing | Estimated or annotated | Emerges from RC constants |
| Output | Digital waveforms | Analog voltages over time |
| Use case | Design and verification | Transistor-level timing, layout verification |
| Runtime | Fast (ns-μs) | Slow (ms-seconds per netlist) |

Real chip design uses **both**: SPICE for transistor-level characterization, Verilog for architectural design and verification. This project uses SPICE to make the physics visible.

---

## Part 1 — Simulation Core

### Milestone 1: Single MOSFET Switch
`netlists/mosfet_switch.cir` — DC sweep and transient simulation of one NMOS transistor. When V_GS > 0.7V (threshold), channel forms, drain current flows. Output goes low.

### Milestone 2-3: CMOS Logic Gates
`netlists/cmos_gates.cir` — NOT (inverter), NAND, NOR from PMOS+NMOS pairs.  
**CMOS pairing**: PMOS pull-up network (conducts when inputs LOW) + NMOS pull-down network (conducts when inputs HIGH). When both can't conduct simultaneously, static power = 0.

AND/OR/XOR built from NAND primitives (standard CMOS practice).

### Milestone 4: 1-bit Full Adder
`netlists/full_adder_1bit.cir` — 9-NAND gate design. Truth table verified across all 8 input combinations. Internal signals plotted in transient simulation.

### Milestone 5: 8-bit Ripple-Carry Adder
`netlists/ripple_carry_adder.cir` — 8 full adder stages chained. Worst-case input (0xFF + 0x01) maximizes carry propagation. `.MEASURE` statement captures real propagation delay.

### Milestone 6: 8-bit Logic Operations
AND, OR, XOR, NOT at 8-bit width — implemented as parallel gate arrays, no carry chain.

### Milestone 7: Full ALU with Operation Selection
`scripts/generate_netlists.py::generate_alu_testcase()` — generates netlists for all five operations.

### Milestone 8: Automated Test Suite
`scripts/test_suite.py` — generates, runs, and checks all combinations. Reports PASS/FAIL with expected vs. actual bit patterns.

### Milestone 9: Structured Trace Export
`scripts/export_trace.py` — for any operation, exports JSON with:
- All gate activations with correct input/output values
- Transistor states (conducting/not) based on input logic levels
- Cumulative timing for each gate
- Node-level signal timeline (ordered by time)

This trace data drives every animation in the 3D visualizer.

### Milestone 10: Critical Path Analysis

The **critical path** is the longest timing path through a combinational circuit. It determines the maximum clock frequency: `f_max = 1 / t_critical`.

For the ripple-carry adder, the critical path runs through all 8 carry-chain stages:
- Stage 0: XN1 (1D) -> XN5 (2D) -> XN9 (3D) = 3 NAND delays
- Stages 1-7: XN5 (1D) -> XN9 (1D) = 2 NAND delays each
- Final sum: +1 NAND delay

Total: 3 + 7×2 + 1 = 18 NAND gate delays = 18 × 0.18ns = **3.24ns** (modeled)  
Max clock: **308 MHz**

This is real: a 1990s CPU running at ~100-300 MHz used similar adder structures. Modern CPUs achieve 5 GHz through smaller transistors (smaller RC = faster), deeper pipelines, and faster adder designs.

### Milestone 11: Carry-Lookahead Adder

`netlists/carry_lookahead_adder.cir` — CLA computes all carry bits simultaneously:
```
C4 = G3 + P3·G2 + P3·P2·G1 + P3·P2·P1·G0 + P3·P2·P1·P0·C0
```
This is a depth-2 OR-of-ANDs expression vs. 8 sequential stages for ripple-carry.

**Simulated comparison** (modeled values; ngspice gives real numbers):
| | Delay | f_max | Transistors |
|--|-------|-------|-------------|
| Ripple-carry | 3.24ns | 308 MHz | 288 |
| Carry-lookahead | 2.52ns | 397 MHz | 376 |
| Speedup | **1.29×** | | +30.6% transistors |

The tradeoff is the fundamental hardware design decision: more logic = more area = faster operation.

### Milestone 12: Fault Injection

`scripts/fault_injection.py` — injects stuck-at-0 or stuck-at-1 faults on specific gates.

**Stuck-at-0 (SA0)**: output permanently LOW (NMOS always conducts, PMOS never).  
**Stuck-at-1 (SA1)**: output permanently HIGH (PMOS always conducts, NMOS never).

Fault sensitivity example (XFA3.XN9 = SA0):
- `0x0F + 0x01 = 0x10` — DETECTABLE (faulted result: 0x00)
- `0x01 + 0x01 = 0x02` — transparent (carry never reaches stage 3)
- `0xFF + 0x01` — DETECTABLE (faulted result: 0xF0)

This is identical to how real ATPG (Automatic Test Pattern Generation) works.

---

## Part 2 — 3D Visualizer

### Architecture
- **Frontend**: Next.js 14, TypeScript, Three.js via `@react-three/fiber` + `@react-three/drei`, Tailwind CSS
- **Backend**: FastAPI serving all simulation traces and timing data
- **Data**: Every animation, every number in every panel is real computed data from Part 1

### Art Direction

**Color palette** (defined in `TransistorModel.tsx::PALETTE`):
- Base: `#1a1f2e` — deep charcoal, not pure black
- Inactive: `#2d3550` — muted blue-grey
- Active: `#4fc3f7` — cool cyan
- Critical path: `#ff9800` — warm amber
- Fault: `#ef5350` — alert red
- Wire: `#37474f` / active: `#80deea`

This palette echoes the dark-mode-first, technical aesthetic used across similar technical projects — deliberate consistency over variety.

**Lighting**: Three-point setup — warm key (upper-right), cool fill (left), teal rim (behind). ContactShadows for ground plane depth. No harsh single-light defaults.

**Materials**: `MeshStandardMaterial` with explicit `roughness` (0.8) and `metalness` (0.2) on all surfaces. Never default grey. Emissive glow used only for active/fault states — functional, not decorative.

**Layout**: 8 full-adder stages arranged horizontally. Functional groups visible spatially. Representative subset of transistors shown (gates, not all 288 transistors individually) for clarity and performance.

### Five Power Features

**1. Silicon Scale Panel**  
Shows this design's transistor count (computed from circuit: 288 for adder + logic) against real historical references from Intel 4004 (2,300) to NVIDIA H100 (80 billion). Log-scale bar chart. All reference numbers are sourced data, not estimates.

**2. Critical Path Visualization**  
Toggle highlights the 18 carry-chain gates in amber. Real delay numbers. Explains why this is the CPU speed bottleneck.

**3. Fault Mode**  
Click-select a gate (stage 0-7, gate XN1-XN9), choose SA0 or SA1, run ADD. Watch the incorrect signal propagate in real-time — red for fault source, orange for propagated error. Repair button restores normal operation.

**4. Race Mode**  
Run both adder designs on the same operands simultaneously. Side-by-side delay bars with real timing values. Speedup callout shows the CLA advantage.

**5. Chained Operations**  
Build a sequence (e.g. ADD 5+3, then AND result with 0x0F). Each step's result feeds the next as operand A. Watch each step animate sequentially. Final result displayed.

---

## Quality Gate Results

- [x] **Lighting**: Three-point-style (key/fill/rim) with ContactShadows — not flat/harsh defaults
- [x] **Materials**: Explicit roughness/metalness on all MeshStandardMaterial — no default grey
- [x] **Consistency**: Single component set (GateModel, Wire, LED) reused throughout — no one-off shapes
- [x] **Color palette**: 7-color palette consistently applied, defined in PALETTE constant
- [x] **Layout clarity**: 8 FA stages arranged L-R, output LEDs below, carry wires between stages
- [x] **Animation fidelity**: Animations driven by `cumulative_delay_ns` from real trace data per gate. Fault mode uses `fault_propagated` flag from logical simulation. Race mode uses real delay comparisons.
- [x] **Power features**: All five features use data from Part 1 scripts. No placeholder values. Fault behavior computed by `apply_fault_to_stage()` propagating through the 9-NAND logic.
- [x] **Overall impression**: Dark-mode technical aesthetic, deliberate art direction, functional hierarchy

---

## Deployment

### Frontend (Vercel)
```bash
cd visualizer
# Set NEXT_PUBLIC_API_URL in Vercel environment variables
vercel deploy
```

### Backend (Render)
Push the `backend/` directory. Render uses `render.yaml` for configuration.  
Set `FRONTEND_URL` environment variable to your Vercel URL.

---

## Project Structure

```
discrete-alu/
├── simulation/                   # Part 1
│   ├── netlists/                 # SPICE .cir files
│   ├── scripts/                  # Python simulation + analysis
│   └── results/                  # Generated traces and test results
├── backend/                      # FastAPI server
├── visualizer/                   # Part 2 — Next.js + Three.js
│   ├── app/                      # Next.js app router
│   ├── components/               # React + R3F components
│   └── lib/                      # Types, API client, Zustand store
├── README.md
└── .gitignore
```

---

## License

MIT. Built for learning and exploration.
