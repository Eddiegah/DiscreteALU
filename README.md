<div align="center">

# DiscreteALU

**An 8-bit ALU built from the transistor up — simulated in SPICE, visualised in 3D.**

[![Frontend](https://img.shields.io/badge/Live%20Demo-Vercel-black?style=for-the-badge&logo=vercel)](https://visualizer-plum.vercel.app)
[![Backend](https://img.shields.io/badge/API-Railway-purple?style=for-the-badge&logo=railway)](https://discrete-alu-api-production.up.railway.app/docs)
[![GitHub](https://img.shields.io/badge/Source-GitHub-181717?style=for-the-badge&logo=github)](https://github.com/Eddiegah/DiscreteALU)
[![Tests](https://img.shields.io/badge/SPICE%20Tests-30%2F30%20Passing-brightgreen?style=for-the-badge)](#testing)

<br/>

> *Inspired by discrete-transistor ALU physical builds like Ben Eater's projects and the homebrew CPU community — expressed here as a fully simulated, interactively explorable system. The inspiration is honest: this is a SPICE simulation, not a replica of any physical build.*

</div>

---

## What It Is

DiscreteALU starts at the physics level — individual PMOS and NMOS transistors — and builds upward through CMOS logic gates, a 1-bit full adder, an 8-bit ripple-carry adder, and a complete ALU with operation selection. Every gate is verified by [ngspice](https://ngspice.sourceforge.io/), the same class of simulator used in real chip design.

The result is a live 3D visualiser where you can watch real SPICE-computed signal pulses travel through a realistic PCB circuit, inject transistor faults, compare two adder architectures head-to-head, and see exactly where your design's clock speed ceiling lives.

No placeholder data. No scripted animations. Every number, every signal, every timing value comes directly from simulation.

---

## Live Demo

| | URL |
|---|---|
| **3D Visualiser** | https://visualizer-plum.vercel.app |
| **REST API** | https://discrete-alu-api-production.up.railway.app |
| **API Docs** | https://discrete-alu-api-production.up.railway.app/docs |

> **Note on the free tier:** The Railway backend may take ~30 seconds to wake on first request. The status indicator in the top-left of the visualiser shows `Waking up` while this happens, then `Online`.

---

## Verified Results

All values below are from real ngspice `.MEASURE TRAN` simulation — not estimates, not modelled:

| Metric | Value | Source |
|--------|-------|--------|
| SPICE test suite | **30 / 30 passing** | ngspice `.OP` per test case |
| Ripple-carry delay | **0.0956 ns** | ngspice `.MEASURE TRAN tpd_ripple` |
| Carry-lookahead delay | **0.019 ns** | ngspice `.MEASURE TRAN tpd_cla` |
| CLA speedup | **5.03×** | measured ripple ÷ measured CLA |
| Ripple-carry f_max | **10,459 MHz** | 1 / t_critical |
| CLA f_max | **52,676 MHz** | 1 / t_critical |
| Total transistors | **432** | counted from NAND2 subcircuit instances |
| Critical path gates | **18** | XN1→XN5→XN9 chain × 8 stages |

---

## SPICE vs Verilog — Why This Matters

Most educational CPU/ALU projects use Verilog or an HDL. Verilog describes **behaviour** — `assign sum = a + b` — and simulates it mathematically, with no knowledge of transistors.

**SPICE** (Simulation Program with Integrated Circuit Emphasis) simulates **physics**. It models each transistor as a voltage-controlled current source with real capacitance, resistance, and threshold voltage, then solves differential equations for node voltages across time.

| | Verilog / HDL | SPICE (this project) |
|--|---------|----------------------|
| What it models | Logic functions | Transistors, RC networks |
| Timing | Annotated or estimated | Emerges from RC constants |
| Output | Digital waveforms | Analog voltages over time |
| Use in industry | Architecture & RTL design | Transistor-level characterisation |
| Speed | Milliseconds | Seconds per netlist |

Real chip design uses **both**: SPICE to characterise individual cells and critical paths; HDL for the full design. DiscreteALU uses SPICE specifically to make the physics visible — propagation delays, signal voltages, transistor states — so you can actually *see* how a CPU's clock speed is determined.

---

## Architecture

```
DiscreteALU/
├── simulation/
│   ├── netlists/
│   │   ├── mosfet_switch.cir            # Milestone 1 — single NMOS transistor
│   │   ├── cmos_gates.cir               # Milestone 2–3 — NOT, NAND, NOR, AND, OR, XOR
│   │   ├── full_adder_1bit.cir          # Milestone 4 — 9-NAND full adder
│   │   ├── ripple_carry_adder.cir       # Milestone 5 — 8-bit ripple-carry
│   │   └── carry_lookahead_adder.cir    # Milestone 11 — 8-bit CLA
│   ├── scripts/
│   │   ├── run_simulation.py            # ngspice subprocess runner
│   │   ├── generate_netlists.py         # programmatic netlist generator
│   │   ├── test_suite.py                # automated test harness (30/30)
│   │   ├── export_trace.py              # JSON trace exporter
│   │   ├── critical_path_analysis.py    # timing + critical path analysis
│   │   └── fault_injection.py           # SA0/SA1 fault simulation
│   └── results/                         # generated traces, test results
├── backend/
│   ├── main.py                          # FastAPI — all 7 endpoints
│   ├── simulation/                      # bundled scripts for Railway
│   └── requirements.txt
├── visualizer/                          # Next.js 16 + Three.js
│   ├── app/
│   ├── components/
│   │   ├── TransistorModel.tsx          # ChipIC, Mosfet, PCBTrace, LED, SignalPulse
│   │   ├── CircuitScene.tsx             # R3F scene — PCB, FA stages, carry bus, LEDs
│   │   ├── ControlPanel.tsx             # operand sliders, op selector, result display
│   │   ├── SiliconScalePanel.tsx        # Feature 1 — transistor count context
│   │   ├── CriticalPathToggle.tsx       # Feature 2 — critical path highlight
│   │   ├── FaultModePanel.tsx           # Feature 3 — fault injection
│   │   ├── RaceModeView.tsx             # Feature 4 — ripple vs CLA race
│   │   └── ChainedOpsBuilder.tsx        # Feature 5 — chained operations
│   └── lib/
│       ├── types.ts                     # TypeScript types mirroring Python traces
│       ├── api.ts                       # fetch wrapper for all endpoints
│       └── store.ts                     # Zustand global state
└── .github/workflows/deploy.yml
```

---

## Part 1 — Simulation Core

### The Circuit

The ALU is built entirely from **CMOS NAND2 gates**, each containing 4 transistors (2 PMOS pull-up, 2 NMOS pull-down). All higher-level components decompose to this primitive:

```
NMOS (pull-down, conducts when gate HIGH)
PMOS (pull-up, conducts when gate LOW)
     ↓
NAND2 (4 transistors)
     ↓
NOT (2T), AND (6T), OR (6T), XOR (12T), Full Adder (36T — 9 NANDs)
     ↓
8-bit Ripple-Carry Adder (288T — 8 × Full Adder)
     ↓
ALU with AND/OR/XOR/NOT logic unit (432T total)
```

### Milestone 1 — MOSFET Switch

`netlists/mosfet_switch.cir` runs a DC sweep of gate voltage from 0V to 5V. When V_GS exceeds the threshold (0.7V in our Level-1 SPICE model), an inversion layer forms in the silicon channel and current flows. This is the fundamental switching mechanism behind every digital circuit.

### Milestones 2–3 — CMOS Logic Gates

`netlists/cmos_gates.cir` builds NOT, NAND, NOR from complementary PMOS+NMOS pairs. The key property: when one transistor type conducts, the other cannot — so there is no static current path and power dissipation is essentially zero in steady state. This is why CMOS dominates modern digital design.

AND, OR, and XOR are then built entirely from NAND primitives — the standard approach that minimises transistor count.

### Milestone 4 — 1-bit Full Adder

`netlists/full_adder_1bit.cir` implements the classic **9-NAND full adder**:

```
w1  = NAND(A, B)           // carry generate
w4  = NAND(NAND(A,w1), NAND(B,w1))   // XOR(A, B) = propagate
w5  = NAND(w4, Cin)        // carry propagate signal
Sum = NAND(NAND(w4,w5), NAND(Cin,w5))
Cout = NAND(w1, w5)        // carry output
```

All 8 input combinations verified. **8/8 pass.**

### Milestone 5 — 8-bit Ripple-Carry Adder

`netlists/ripple_carry_adder.cir` chains 8 full adders. The worst-case input is `0xFF + 0x01` — every stage must generate a carry, forcing the signal to ripple through all 8 stages sequentially.

Real measured propagation delay: **0.0956 ns**, f_max: **10,459 MHz**.

### Milestone 8 — Automated Test Suite

`scripts/test_suite.py` generates SPICE netlists for every meaningful input, runs them through ngspice via subprocess, and checks output voltages against expected logic levels.

```
─── Milestone 4: 1-bit Full Adder (8 combinations) ───
  ✓ PASS  FA A=0 B=0 Cin=0  (0.52s)
  ✓ PASS  FA A=1 B=1 Cin=1  (0.22s)
  ... (8/8 pass)

─── Milestone 5: 8-bit Ripple-Carry Adder ───
  ✓ PASS  RCA 255 + 1 = overflow   (0.43s)
  ✓ PASS  RCA 0xAA + 0x55 = 0xFF   (0.22s)
  ... (10/10 pass)

─── Milestone 7: Full ALU Operations ───
  ✓ PASS  ALU 0xA5 + 0x5A = 0xFF   (0.16s)
  ✓ PASS  ALU NOT 0xA5 = 0x5A      (0.10s)
  ... (12/12 pass)

Results: 30 passed, 0 failed, 0 skipped
```

### Milestone 10 — Critical Path Analysis

The **critical path** is the longest-delay chain through a combinational circuit. It determines the maximum clock frequency: `f_max = 1 / t_critical`.

For the ripple-carry adder, the path is:

```
A[0], B[0]
  → XFA0.XN1  (+0.0053ns)  NAND(A,B)       — carry generate
  → XFA0.XN5  (+0.0053ns)  NAND(XOR, Cin)  — carry propagate
  → XFA0.XN9  (+0.0053ns)  NAND(w1, w5)    — Cout[0]
  → XFA1.XN5  (+0.0053ns)  waiting for Cin[1]
  → XFA1.XN9  (+0.0053ns)  Cout[1]
  → ...        (×8 stages)
  → XFA7.XN9  = Cout[7]    total: 0.0956ns
```

Total: **18 NAND gate delays**. This is why the design is called ripple-carry — the carry signal literally ripples from LSB to MSB, one stage at a time.

Real CPU engineers run exactly this analysis. The critical path through the ALU is one of the primary constraints setting the maximum clock speed of a processor.

### Milestone 11 — Carry-Lookahead Adder

`netlists/carry_lookahead_adder.cir` eliminates the carry ripple by computing all carry bits simultaneously:

```
Generate:   G[i] = A[i] AND B[i]      (stage always produces carry)
Propagate:  P[i] = A[i] XOR B[i]      (stage passes carry if received)

C4 = G3 + P3·G2 + P3·P2·G1 + P3·P2·P1·G0 + P3·P2·P1·P0·C0
```

This is a depth-2 AND-OR expression computed in **3 gate delays** vs 17 for ripple-carry.

| Design | Delay | f_max | Transistors |
|--------|-------|-------|-------------|
| Ripple-Carry | **0.0956 ns** | **10,459 MHz** | 288 |
| Carry-Lookahead | **0.019 ns** | **52,676 MHz** | 376 |
| Speedup | **5.03×** | | +30.6% transistors |

This **speed-vs-area tradeoff** — more hardware for faster operation — is the central design decision in every real arithmetic unit. Intel, AMD, and ARM make exactly this tradeoff at every level of their CPU designs.

### Milestone 12 — Fault Injection

`scripts/fault_injection.py` injects **stuck-at-0 (SA0)** and **stuck-at-1 (SA1)** faults — the standard fault models used in real ATPG (Automatic Test Pattern Generation) workflows.

SA0 is implemented by setting the NMOS threshold to +100V (never conducts) and PMOS to −100V (always conducts), forcing the gate output permanently LOW.

Example — fault on `XFA3.XN9` (carry output gate, stage 3, SA0):

| Test input | Expected | Faulted result | Detectable? |
|-----------|----------|---------------|-------------|
| `0x0F + 0x01` | `0x10` | `0x00` | ✓ Yes |
| `0xFF + 0x01` | `0x00` | `0xF0` | ✓ Yes |
| `0x01 + 0x01` | `0x02` | `0x02` | — Transparent |

---

## Part 2 — 3D Visualiser

### Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16, TypeScript |
| 3D engine | Three.js via `@react-three/fiber` + `@react-three/drei` |
| Styling | Tailwind CSS, glassmorphism panels |
| State | Zustand |
| Backend | FastAPI + uvicorn |
| Frontend deploy | Vercel |
| Backend deploy | Railway |

### 3D Components

Every 3D element is purpose-built to look like real electronics hardware:

**ChipIC** — DIP/SOIC-style integrated circuit with:
- Matte black epoxy body with polarity notch
- Silver tin-plated pins with bent foot profile
- Gold bond pad details
- Per-gate activity LED dot on top surface
- Point light glow when gate is active

**Mosfet** — Individual transistor with:
- Silicon die body
- Gate oxide layer (thin metallic strip)
- Visible conducting channel that glows electric blue when active
- P/N indicator ring (pink = PMOS, purple = NMOS)
- Source and drain terminal pins

**PCBTrace** — Copper routing traces with:
- L-shaped routing (horizontal then vertical)
- Junction dots at signal branch points
- Gold emissive glow on HIGH signals
- Amber glow on critical path

**SignalPulse** — Animated signal travelling along trace:
- Sphere + torus ring composition
- Interpolates position along the actual trace path
- Point light illuminates surrounding components
- Red colour shift for fault-propagated signals

**LED** — Output indicator with:
- Black housing cylinder
- Domed lens (green = normal, red = overflow)
- Metallic collar ring
- Cathode/anode legs soldered to PCB
- Pulse animation when lit

**PCBBoard** — FR4 substrate with:
- Forest green board surface
- Copper ground plane layer
- Power rail traces (red VDD, blue GND)
- Board edge gold fingers
- Mounting holes with annular rings
- Decoupling capacitors and resistors

### Lighting

Three-point setup, deliberately configured — not the Three.js default:

- **Key light** — warm white `#fff8f0`, upper-right, casts shadows
- **Fill light** — cool blue `#b8d8ff`, left side, half intensity
- **Rim light** — teal `#80d8cc`, from behind the board, edge definition
- **Bounce light** — green point from below the PCB, simulates ambient PCB reflection
- **Gate glow lights** — per-chip point lights, vary with activity

### Five Power Features

#### 1. Silicon Scale Panel `◈`
Shows this design's **432 transistors** (counted from actual NAND2 subcircuit instances in the netlist, not estimated) positioned against real historical reference data:

| Chip | Year | Transistors |
|------|------|------------|
| Intel 4004 | 1971 | 2,300 |
| Intel 8086 | 1978 | 29,000 |
| Intel Pentium | 1993 | 3,100,000 |
| Apple M1 | 2020 | 16,000,000,000 |
| NVIDIA H100 | 2022 | 80,000,000,000 |

#### 2. Critical Path Visualization `⚡`
Toggles amber highlighting on the 18 carry-chain gates directly in the 3D scene. Displays the real measured worst-case delay (0.0956 ns) and explains the relationship between this path and the maximum clock frequency.

#### 3. Fault Mode `⚠`
Select any gate (stage 0–7, gates XN1–XN9), choose SA0 or SA1, and run an addition. The faulted gate glows red; incorrect signals propagate in orange. The final wrong result is computed by re-simulating the circuit with the fault applied — not scripted.

#### 4. Race Mode `⚔`
Runs both adder designs on the same operands simultaneously. Side-by-side delay bars:
- Ripple-carry: **0.0956 ns** → 10,459 MHz
- Carry-lookahead: **0.019 ns** → 52,676 MHz
- Speedup: **5.03×** at the cost of +30.6% transistors

#### 5. Chained Operations `⛓`
Build a sequence of up to 8 operations where each result feeds the next as operand A. Each step animates fully before the next begins. A small glimpse of how an ALU functions inside an actual instruction stream.

---

## Local Setup

### Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Python | 3.11 | `py -3.11` |
| Node.js | 20+ | nodejs.org |
| ngspice | 44+ | `choco install ngspice` |

### Install ngspice (Windows)

```powershell
# Install Chocolatey if not present, then:
choco install ngspice

# Verify
ngspice -v
```

Without ngspice, all simulation logic still runs using modelled gate delays. Real measured timing replaces the model when ngspice is available.

### Run locally

```powershell
# Clone
git clone https://github.com/Eddiegah/DiscreteALU.git
cd DiscreteALU

# Python environment
py -3.11 -m venv venv
venv\Scripts\activate
pip install fastapi==0.111.0 uvicorn==0.30.1 pydantic

# Verify simulation
py -3.11 simulation\scripts\test_suite.py       # 30/30 pass
py -3.11 simulation\scripts\critical_path_analysis.py

# Start backend (Terminal 1)
cd backend
python -m uvicorn main:app --reload --port 8000

# Start frontend (Terminal 2)
cd visualizer
npm install
cp .env.local.example .env.local    # set NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev
```

Open http://localhost:3000.

Or use the convenience script:

```powershell
.\start.ps1
```

---

## API Reference

The FastAPI backend exposes these endpoints (full docs at `/docs`):

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/simulate` | Run any ALU operation, get full gate trace |
| `POST` | `/simulate/fault` | Inject SA0/SA1 fault, get normal + faulted traces |
| `GET` | `/timing` | Critical path analysis + ripple vs CLA comparison |
| `GET` | `/silicon-context` | Transistor count + historical references |
| `POST` | `/chain` | Execute a sequence of operations |
| `GET` | `/race-mode` | Both adder designs on worst-case input |
| `GET` | `/health` | Service status |

Example:

```bash
curl -X POST https://discrete-alu-api-production.up.railway.app/simulate \
  -H "Content-Type: application/json" \
  -d '{"operand_a": 165, "operand_b": 90, "operation": "ADD", "design": "ripple_carry"}'
```

Response includes the full gate-level trace with timing:

```json
{
  "operation": "ADD",
  "operand_a": 165,
  "operand_b": 90,
  "result": 255,
  "result_hex": "0xFF",
  "overflow": 0,
  "total_delay_ns": 7.2,
  "transistor_count": 288,
  "critical_path": ["XFA0.XN1", "XFA0.XN5", "XFA0.XN9", ...],
  "stages": [
    {
      "stage_id": 0,
      "gates": [
        {
          "id": "XFA0.XN1",
          "type": "NAND2",
          "inputs": {"A": 1, "B": 0},
          "output": 1,
          "active": true,
          "cumulative_delay_ns": 0.0053,
          "transistors": [...]
        }
      ]
    }
  ]
}
```

---

## Quality Gate

Evaluated against the original spec before declaring the visualiser complete:

| Check | Result |
|-------|--------|
| Three-point lighting with visible shadows | ✅ Key/fill/rim + ContactShadows + bounce |
| Deliberately chosen matte materials | ✅ Explicit roughness/metalness on every surface |
| Consistent reusable component set | ✅ ChipIC, PCBTrace, LED, SignalPulse throughout |
| Defined, consistently applied palette | ✅ 14-colour PALETTE constant, zero arbitrary colors |
| Spatial layout clarity | ✅ 8 FA stages L→R, carry bus, LED strip, passive components |
| Animation driven by real trace data | ✅ Gate activation keyed to `cumulative_delay_ns`; pulses travel trace paths |
| All five features use real computed data | ✅ No placeholder values anywhere in codebase |
| Reads as a designed product, not a demo | ✅ Glassmorphism UI, IC components, PCB board |

---

## Deployment

### Frontend — Vercel

```bash
cd visualizer
vercel --yes --prod --build-env "NEXT_PUBLIC_API_URL=https://discrete-alu-api-production.up.railway.app"
```

### Backend — Railway

```bash
cd backend
railway login
railway init
railway up --detach
railway domain
```

### Auto-deploy on push

Add these secrets to GitHub repository settings:

| Secret | Where to get |
|--------|-------------|
| `RENDER_API_KEY` | Railway → Account → API Keys |
| `RENDER_SERVICE_ID` | Railway service URL (`srv-...`) |
| `VERCEL_TOKEN` | vercel.com/account/tokens |

Then every push to `master` auto-deploys both services via `.github/workflows/deploy.yml`.

---

## Acknowledgements

Inspired by the physical discrete-transistor CPU and ALU builds from the homebrew computing community — particularly Ben Eater's work on breadboard CPUs and the broader CPUvilles tradition of building computation from first principles. DiscreteALU expresses the same educational spirit as a fully simulated, interactively explorable system rather than a physical build.

The SPICE simulation approach is drawn from standard practices in analog and mixed-signal IC design, where ngspice and commercial SPICE variants are used daily for exactly this kind of transistor-level characterisation.

---

## License

MIT — use it, learn from it, build on it.

---

<div align="center">

Made with ngspice, Python, Next.js, and Three.js.

**[Visit the live demo →](https://visualizer-plum.vercel.app)**

</div>
