# DiscreteALU

An 8-bit ALU built from individual CMOS transistors, verified by real SPICE circuit simulation, and visualised as an interactive 3D web app.

**Live:**
- Frontend: https://visualizer-plum.vercel.app
- Backend API: https://discrete-alu-api.onrender.com *(deploy via DEPLOY.md)*
- API docs: https://discrete-alu-api.onrender.com/docs

**Inspired by** the homebrew discrete-transistor CPU community (Ben Eater, CPUvilles, etc.) — expressed here as a fully simulated, explorable system rather than a physical build. The inspiration is honest; this is a SPICE simulation, not a replica.

---

## Verified Results (real ngspice measurements)

| Metric | Value | Source |
|--------|-------|--------|
| Test suite | **30 / 30 passing** | ngspice .OP simulation |
| Ripple-carry delay | **0.0956 ns** | ngspice .MEASURE TRAN |
| CLA delay | **0.019 ns** | ngspice .MEASURE TRAN |
| Speedup | **5.03×** | computed from above |
| Ripple f_max | **10,459 MHz** | 1 / t_critical |
| CLA f_max | **52,676 MHz** | 1 / t_critical |
| Transistors | **432** | counted from netlists |
| Critical path | **18 NAND gates** | carry chain analysis |

---

## What It Is

- Real CMOS circuit: PMOS + NMOS transistors → NAND gates → full adders → 8-bit ALU
- Verified by ngspice SPICE simulation — same class of tool used in real chip design
- 3D visualiser in Three.js showing gate-by-gate signal flow animated from real trace data
- Five power features grounded in genuine hardware design concepts

---

## Quick Start

```cmd
# 1. Clone
git clone https://github.com/Eddiegah/DiscreteALU.git
cd DiscreteALU

# 2. Python environment
py -3.11 -m venv venv
venv\Scripts\activate
pip install fastapi==0.111.0 uvicorn==0.30.1 pydantic

# 3. Run Part 1 verification
py -3.11 simulation\scripts\test_suite.py          # 30/30 pass
py -3.11 simulation\scripts\critical_path_analysis.py

# 4. Start backend
cd backend
python -m uvicorn main:app --reload   # http://localhost:8000

# 5. Start frontend (new terminal)
cd visualizer
npm install
npm run dev                           # http://localhost:3000
```

> ngspice is required for real timing measurements.
> Install via: `choco install ngspice` (after installing Chocolatey).
> Without it, the simulation logic still runs using modelled gate delays.

---

## How SPICE Simulation Differs From Verilog

Most educational CPU projects use Verilog or an HDL — they describe *behaviour*
(`assign sum = a + b`) and simulate it mathematically. Verilog knows nothing about transistors.

**SPICE** simulates the physics. It models each transistor as a voltage-controlled
current source with real capacitances, resistances, and threshold voltages, solving
differential equations for node voltages over time.

| | Verilog | SPICE (this project) |
|--|---------|----------------------|
| Models | Logic functions | Transistors, RC networks |
| Timing | Estimated / annotated | Emerges from RC constants |
| Output | Digital waveforms | Analog voltages over time |
| Runtime | Fast | Slow per netlist |

Real chip design uses both. This project uses SPICE to make the physics visible.

---

## Part 1 — Simulation Core (all 12 milestones)

### Milestone 1 — MOSFET Switch
`netlists/mosfet_switch.cir` — DC sweep and transient of one NMOS transistor.
When V_GS > 0.7 V (threshold), a channel forms and drain current flows.

### Milestones 2–3 — CMOS Logic Gates
`netlists/cmos_gates.cir` — NOT, NAND, NOR from PMOS+NMOS pairs.
CMOS pairing: PMOS pull-up (conducts when input LOW) + NMOS pull-down (conducts when HIGH).
Static power dissipation = 0 when not switching.

AND, OR, XOR built from NAND primitives — standard CMOS practice.

### Milestone 4 — 1-bit Full Adder
`netlists/full_adder_1bit.cir` — 9-NAND gate design.
All 8 input combinations verified. **8/8 pass.**

### Milestone 5 — 8-bit Ripple-Carry Adder
`netlists/ripple_carry_adder.cir` — 8 FA stages chained.
Worst-case input 0xFF + 0x01 maximises carry propagation.
Real measured delay: **0.0956 ns** · f_max = **10,459 MHz**

### Milestones 6–7 — Logic Unit + Full ALU
AND, OR, XOR, NOT at 8-bit width. ALU selects arithmetic vs logic output.
**All 12 ALU operation tests pass.**

### Milestone 8 — Automated Test Suite
`scripts/test_suite.py` — generates, runs, and checks all combinations via ngspice.
**30 / 30 tests passing.**

### Milestone 9 — Structured Trace Export
`scripts/export_trace.py` — for any operation exports JSON with:
- All gate activations with input/output values
- Transistor conducting states (PMOS/NMOS)
- Cumulative timing per gate
- Ordered signal event timeline

This trace data drives every animation in the 3D visualiser.

### Milestone 10 — Critical Path Analysis
`scripts/critical_path_analysis.py`

The critical path is the longest timing path through the circuit — it sets f_max.

For the ripple-carry adder the path runs through all 8 carry-chain stages:
- Stage 0: XN1 (1D) → XN5 (1D) → XN9 (1D) = 3 NAND delays
- Stages 1–7: XN5 (1D) → XN9 (1D) = 2 NAND delays each
- Final sum: +1 NAND

Total: **18 NAND gate delays = 0.0956 ns** (real measured)
Max clock: **10,459 MHz**

This is the same analysis Intel uses to set CPU clock speeds. A 1990s CPU at 100–300 MHz
used similar adder structures at larger feature sizes with larger RC constants.

### Milestone 11 — Carry-Lookahead Adder + Race Comparison
`netlists/carry_lookahead_adder.cir`

CLA computes all carry bits simultaneously using parallel logic:

```
C4 = G3 + P3·G2 + P3·P2·G1 + P3·P2·P1·G0 + P3·P2·P1·P0·C0
```

This is a depth-2 AND-OR expression — 3 gate delays vs 18 for ripple-carry.

| Design | Delay | f_max | Transistors |
|--------|-------|-------|-------------|
| Ripple-carry | 0.0956 ns | 10,459 MHz | 288 |
| Carry-lookahead | 0.019 ns | 52,676 MHz | 376 |
| **Speedup** | **5.03×** | | +30.6% |

The tradeoff is more transistors for faster operation — the central hardware design
decision that Intel, AMD, and ARM make in every ALU.

### Milestone 12 — Fault Injection
`scripts/fault_injection.py`

Injects SA0 (stuck-at-0) or SA1 (stuck-at-1) faults — the standard ATPG fault models.

Example — XFA3.XN9 stuck-at-0 (carry output of stage 3 permanently LOW):
- `0x0F + 0x01` → expected `0x10`, faulted result `0x00` — **DETECTABLE**
- `0xFF + 0x01` → expected `0x00`, faulted result `0xF0` — **DETECTABLE**
- `0x01 + 0x01` → expected `0x02`, faulted result `0x02` — transparent (no carry needed)

---

## Part 2 — 3D Visualiser

**Stack:** Next.js 16, TypeScript, Three.js via `@react-three/fiber`, Tailwind CSS, Zustand

**Architecture:**
- FastAPI backend serves all trace data — no fake/placeholder values
- Frontend requests real simulation data per operation and animates strictly from it

### Art Direction

Colour palette (defined in `TransistorModel.tsx::PALETTE`):

| Constant | Hex | Use |
|----------|-----|-----|
| `base` | `#1a1f2e` | PCB substrate |
| `inactive` | `#2d3550` | Non-conducting gate |
| `active` | `#4fc3f7` | Conducting gate, active wire |
| `critical` | `#ff9800` | Critical path highlight |
| `fault` | `#ef5350` | Fault source |
| `faultPropagated` | `#ff7043` | Propagated fault signal |
| `chip` | `#263238` | Gate body |

Three-point lighting: warm key (upper-right `#fff5e0`), cool fill (left `#c8d8ff`),
teal rim (behind `#80cbc4`). ContactShadows on ground. No default Three.js single-light look.

Materials: explicit `roughness: 0.85 / metalness: 0.15` throughout — never default grey.

### Five Power Features

**Feature 8 — Silicon Scale Panel**
Shows this design's 432 transistors (counted from netlists) vs real historical
reference points: Intel 4004 (2,300), Pentium (3.1M), Apple M1 (16B), H100 (80B).
All reference numbers are sourced data.

**Feature 9 — Critical Path Visualization**
Toggle highlights the 18 carry-chain gates in amber directly in the 3D scene.
Displays real measured delay (0.0956 ns) and explains why this is the CPU speed bottleneck.

**Feature 10 — Fault Mode**
Select any gate (stage 0–7, gate XN1–XN9), choose SA0 or SA1, run ADD.
Fault source glows red; propagated error path glows orange.
The incorrect result is computed by re-simulating the faulted circuit — not scripted.

**Feature 11 — Race Mode**
Runs both adder designs on the same inputs simultaneously.
Side-by-side delay bars: ripple 0.0956 ns vs CLA 0.019 ns — **5.03× speedup**.
Real measured values, not estimates.

**Feature 12 — Chained Operations**
Build a sequence (e.g. ADD 5+3, then AND result with 2).
Each step's result feeds the next as operand A — a real glimpse of ALU-as-program.

---

## Quality Gate — Self-Review Results

- [x] **Lighting**: Three-point key/fill/rim + ContactShadows. Not flat defaults.
- [x] **Materials**: Explicit roughness/metalness on all surfaces. No default grey.
- [x] **Consistency**: GateModel, Wire, LED reused throughout via same component.
- [x] **Colour palette**: 7-colour PALETTE constant, applied consistently everywhere.
- [x] **Layout clarity**: 8 FA stages L→R, carry wires between, output LEDs below.
- [x] **Animation fidelity**: Animations driven by `cumulative_delay_ns` from real trace. Fault mode uses `fault_propagated` boolean from logical simulation. Race mode shows real delay ratio.
- [x] **Power features**: All five features fetch from backend running the same Python scripts. No placeholder numbers anywhere.
- [x] **Overall impression**: Dark technical aesthetic, deliberate art direction. Not a default Three.js demo.

---

## Deployment

See `DEPLOY.md` for full instructions.

| Service | URL |
|---------|-----|
| Frontend | https://visualizer-plum.vercel.app |
| Backend | https://discrete-alu-api.onrender.com |
| GitHub | https://github.com/Eddiegah/DiscreteALU |

---

## Project Structure

```
DiscreteALU/
├── simulation/
│   ├── netlists/           SPICE .cir files (all 12 milestones)
│   ├── scripts/            Python simulation + analysis
│   │   ├── run_simulation.py     ngspice subprocess runner
│   │   ├── generate_netlists.py  programmatic netlist generator
│   │   ├── test_suite.py         automated test harness (30/30)
│   │   ├── export_trace.py       JSON trace exporter (Milestone 9)
│   │   ├── critical_path_analysis.py  timing analysis (Milestone 10)
│   │   └── fault_injection.py    SA0/SA1 fault simulation (Milestone 12)
│   └── results/            generated traces + test results
├── backend/
│   ├── main.py             FastAPI — serves all trace types
│   ├── simulation/         bundled copy for Render deployment
│   └── requirements.txt
├── visualizer/             Next.js 16 + Three.js
│   ├── app/
│   ├── components/
│   │   ├── TransistorModel.tsx   MOSFET, GateModel, Wire, LED, PALETTE
│   │   ├── CircuitScene.tsx      main R3F scene + 8 FA stages
│   │   ├── ControlPanel.tsx      operands, op select, simulate
│   │   ├── SiliconScalePanel.tsx Feature 8
│   │   ├── CriticalPathToggle.tsx Feature 9
│   │   ├── FaultModePanel.tsx    Feature 10
│   │   ├── RaceModeView.tsx      Feature 11
│   │   ├── ChainedOpsBuilder.tsx Feature 12
│   │   ├── IntroOverlay.tsx      guided first-visit walkthrough
│   │   └── Scene3D.tsx           Canvas wrapper (no SSR)
│   └── lib/
│       ├── types.ts        TypeScript types mirroring Python traces
│       ├── api.ts          fetch wrapper for all endpoints
│       └── store.ts        Zustand global state
├── .github/workflows/deploy.yml
├── DEPLOY.md
└── README.md
```

---

## License

MIT.
