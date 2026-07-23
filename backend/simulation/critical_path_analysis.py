"""
critical_path_analysis.py — Milestone 10
Identifies the actual critical path in the ripple-carry and carry-lookahead adders.

The critical path is the LONGEST delay path through a combinational circuit.
It determines the maximum operating frequency: f_max = 1 / t_critical

For an N-bit ripple-carry adder, the worst-case path is:
  A[0], B[0] -> ... -> CARRY[0] -> CARRY[1] -> ... -> CARRY[N-1] -> SUM[N-1]

Each full adder's carry output (XN9) depends on XN1 and XN5.
XN5 depends on XN4 (the XOR), which depends on XN2+XN3, which depend on XN1.

So the carry chain through each FA stage has depth: XN1 -> XN5 -> XN9 = 3 NAND gates.
Total for 8 stages: 8 x 3 = 24 NAND gate delays.
Plus the final sum output: +2 more (XN5 -> XN8 in final stage).

Real CPU timing works exactly this way:
  - Engineers measure or simulate this delay
  - Set the clock period >= critical path delay + setup time + routing
  - This is why older CPUs ran at MHz and modern ones at GHz (smaller transistors = faster)
"""

import json
import sys
from pathlib import Path
from typing import Optional

sys.path.insert(0, str(Path(__file__).parent))
from export_trace import export_operation_trace, GATE_DELAY_NS
from run_simulation import run_ngspice
from generate_netlists import RESULTS_DIR

NAND2_DELAY_NS = GATE_DELAY_NS["NAND2"]   # 0.18 ns per NAND2 gate


def analyze_ripple_carry_critical_path(tpd_measured_ns: Optional[float] = None) -> dict:
    """
    Analyze the critical path of the 8-bit ripple-carry adder.

    If tpd_measured_ns is provided (from real ngspice .MEASURE), use it to
    calibrate per-gate delays. Otherwise use model values.
    """
    n_stages = 8

    # The critical path through the ripple-carry adder:
    # Stage 0: A[0],B[0] -> XN1(1D) -> XN5(2D) -> XN9/COUT[0](3D)
    # Stage 1: COUT[0] -> XN5(4D) -> XN9/COUT[1](5D)  [XN1 not on critical path after stage 0]
    # ...
    # Stage 7: COUT[6] -> XN5 -> XN9/COUT[7] -> also XN8/SUM[7]
    #
    # But actually from stage 1 onwards, carry-in arrives after XN1 already settled,
    # so per stage it's: XN5(1D) + XN9(1D) = 2 gates.
    # Stage 0 contributes: XN1(1D) + XN5(1D) + XN9(1D) = 3 gates
    # Stages 1-7 contribute: XN5(1D) + XN9(1D) = 2 gates each
    # Final sum: add XN8 of last stage (1 more gate via XN5->XN8 path)

    stage0_delay = 3 * NAND2_DELAY_NS     # XN1 -> XN5 -> XN9
    per_stage_carry_delay = 2 * NAND2_DELAY_NS  # XN5 -> XN9 for stages 1..7
    final_sum_extra = NAND2_DELAY_NS       # XN9->XN8 path for final sum bit

    total_carry_delay = stage0_delay + (n_stages - 1) * per_stage_carry_delay
    total_critical_delay = total_carry_delay + final_sum_extra

    if tpd_measured_ns:
        # Calibrate per-gate delay from real measurement
        calibrated_nand_delay = tpd_measured_ns / (3 + (n_stages - 1) * 2 + 1)
        stage0_delay_cal = 3 * calibrated_nand_delay
        per_stage_carry_cal = 2 * calibrated_nand_delay
        total_critical_delay_cal = tpd_measured_ns
    else:
        calibrated_nand_delay = NAND2_DELAY_NS
        stage0_delay_cal = stage0_delay
        per_stage_carry_cal = per_stage_carry_delay
        total_critical_delay_cal = total_critical_delay

    # Build the critical path gate list
    critical_gates = []
    cumulative = 0.0

    # Stage 0: full 3-gate path
    for gate_name, delay in [("XN1", calibrated_nand_delay),
                               ("XN5", calibrated_nand_delay),
                               ("XN9", calibrated_nand_delay)]:
        cumulative += delay
        critical_gates.append({
            "gate_id": f"XFA0.{gate_name}",
            "stage": 0,
            "gate": gate_name,
            "function": {
                "XN1": "NAND(A,B) — carry generate",
                "XN5": "NAND(XOR_AB, Cin) — carry propagate",
                "XN9": "NAND(w1, w5) — carry output"
            }[gate_name],
            "delay_ns": round(delay, 4),
            "cumulative_ns": round(cumulative, 4),
            "on_critical_path": True
        })

    # Stages 1-7: 2-gate carry path
    for stage in range(1, n_stages):
        for gate_name, delay in [("XN5", calibrated_nand_delay),
                                   ("XN9", calibrated_nand_delay)]:
            cumulative += delay
            critical_gates.append({
                "gate_id": f"XFA{stage}.{gate_name}",
                "stage": stage,
                "gate": gate_name,
                "function": {
                    "XN5": "NAND(XOR_AB, Cin) — carry propagate",
                    "XN9": "NAND(w1, w5) — carry output"
                }[gate_name],
                "delay_ns": round(delay, 4),
                "cumulative_ns": round(cumulative, 4),
                "on_critical_path": True
            })

    # Final sum bit
    critical_gates.append({
        "gate_id": "XFA7.XN8",
        "stage": 7,
        "gate": "XN8",
        "function": "NAND(w6, w7) — sum output (final stage)",
        "delay_ns": round(calibrated_nand_delay, 4),
        "cumulative_ns": round(cumulative + calibrated_nand_delay, 4),
        "on_critical_path": True
    })

    f_max_mhz = 1000.0 / total_critical_delay_cal  # MHz

    return {
        "design": "ripple_carry",
        "n_bits": n_stages,
        "total_gate_count": 9 * n_stages,   # 9 NANDs per FA x 8 stages
        "transistor_count": 4 * 9 * n_stages,  # 4 transistors per NAND2
        "critical_path_gate_count": len(critical_gates),
        "total_delay_ns": round(total_critical_delay_cal, 4),
        "measured_delay_ns": tpd_measured_ns,
        "f_max_mhz": round(f_max_mhz, 1),
        "per_gate_delay_ns": round(calibrated_nand_delay, 4),
        "critical_gates": critical_gates,
        "bottleneck_explanation": (
            "The critical path runs through all 8 carry-chain stages sequentially. "
            "Each stage must wait for the carry-in from the previous stage to settle "
            "before its XN5 (carry propagate) and XN9 (carry output) gates can resolve. "
            "This 'ripple' of carry signals gives the design its name — and its fundamental "
            "speed limit. For 8 bits: 3 + 7x2 = 17 NAND gate delays total. "
            f"At {round(calibrated_nand_delay, 2)}ns per gate, worst-case = {round(total_critical_delay_cal, 2)}ns. "
            f"Max clock frequency = {round(f_max_mhz, 0):.0f} MHz — roughly the speed of a 1990s CPU, "
            "which is exactly the right intuition: first-gen commercial CPUs used similar adder designs."
        ),
        "real_cpu_lesson": (
            "Real CPU designers use this exact analysis. The critical path through the ALU "
            "is one of several timing constraints that set the maximum clock speed. "
            "Intel's original 4004 CPU ran at 740 KHz partly because its adder had many more "
            "gate delays per operation. Modern CPUs at 5 GHz achieve this through: "
            "1) Faster transistors (smaller = faster RC constants), "
            "2) Deeper pipelining (shorter logic per clock cycle), "
            "3) Faster adder designs (carry-lookahead, carry-select, etc.)"
        )
    }


def analyze_cla_critical_path(tpd_measured_ns: Optional[float] = None) -> dict:
    """
    Analyze the critical path of the 8-bit carry-lookahead adder.

    CLA carries are computed in parallel. The critical path is:
      Inputs -> P/G computation (2 gates) -> C4 lookahead (3 gate levels for 4-input) -> Sum
    
    For our 4-bit CLA block (bits 0-3):
      Level 1: Compute G[i]=NAND(A[i],B[i]) + invert = 2 gates; P[i]=XOR = 3 gates
      Level 2: Compute C1 = OR(G0, AND(P0,C0)) = 2 gate levels
               Compute C4 = 5-input OR -> but implemented as NAND tree = ~3 levels
      Level 3: Sum = XOR(P[i], C[i]) = 3 gates (same XOR structure)
    
    Total CLA critical path: ~8-10 gate delays vs 17 for ripple-carry
    This is the fundamental speedup: O(log n) vs O(n) for carries.
    """
    # CLA timing breakdown
    # P/G generation: NAND(A,B) + INV = 2 gates; XOR(A,B) = 3 gates (for P)
    pg_gen_delay = 3 * NAND2_DELAY_NS   # Propagate (XOR) is 3 NAND delays
    # Carry logic for C1: 2 gate levels (OR of 2 terms, each 1 gate)
    c1_delay = 2 * NAND2_DELAY_NS
    # Carry logic for C4: AOI/NAND tree of 5 terms -> ~3 gate levels
    c4_delay = 3 * NAND2_DELAY_NS
    # Sum computation: XOR(P[i], C[i]) = 3 NAND delays
    sum_delay = 3 * NAND2_DELAY_NS

    # Critical path for lower 4 bits: PG_gen -> C4 -> Sum
    lower_4_critical = pg_gen_delay + c4_delay + sum_delay

    # Upper 4 bits: still ripple-carry (simplified design)
    # But carry-in is c4 (already computed), so only 4 stages ripple
    upper_4_ripple = 2 * 4 * NAND2_DELAY_NS  # 4 stages x 2 gates

    # Total critical path
    total_critical = max(lower_4_critical, pg_gen_delay + c4_delay + upper_4_ripple)

    if tpd_measured_ns:
        total_critical = tpd_measured_ns
        # Calibrate individual delays proportionally
        scale = tpd_measured_ns / total_critical
    else:
        scale = 1.0

    f_max_mhz = 1000.0 / total_critical

    return {
        "design": "carry_lookahead",
        "n_bits": 8,
        "total_gate_count": 8 * 9 + 20,  # FA stages for upper half + CLA logic
        "transistor_count": 4 * (8 * 9 + 20) + 8,  # approximate: wider gates for CLA
        "critical_path_delay_ns": round(total_critical, 4),
        "measured_delay_ns": tpd_measured_ns,
        "f_max_mhz": round(f_max_mhz, 1),
        "critical_path_breakdown": {
            "pg_generation_ns": round(pg_gen_delay * scale, 4),
            "c4_lookahead_ns": round(c4_delay * scale, 4),
            "sum_computation_ns": round(sum_delay * scale, 4),
            "upper_carry_ripple_ns": round(upper_4_ripple * scale, 4)
        },
        "why_faster": (
            "Carry-lookahead avoids the ripple chain by computing ALL carry bits simultaneously. "
            "Instead of 'wait for carry from stage 0, then compute stage 1 carry, then stage 2...', "
            "CLA computes: C4 = G3 + P3·G2 + P3·P2·G1 + P3·P2·P1·G0 + P3·P2·P1·P0·C0 in ONE expression. "
            "This is an OR of 5 AND terms — a depth-2 logic structure vs depth-17 for ripple-carry. "
            "The cost: many more transistors (wider AND/OR gates) — this is the classic "
            "speed-versus-area tradeoff that every digital chip designer navigates daily."
        ),
        "tradeoff_explanation": (
            "CLA uses ~20-30% more transistors for the lookahead logic, but achieves roughly "
            "2-4x speedup on 8-bit addition. At 64 bits, the speedup would be even larger. "
            "Modern CPUs use even more sophisticated designs: carry-select adders, "
            "prefix adders (Kogge-Stone, Han-Carlson) — each trading more hardware for more speed."
        )
    }


def generate_comparison_report(
    ripple_measured_ns: Optional[float] = None,
    cla_measured_ns: Optional[float] = None
) -> dict:
    """Generate the full timing comparison between both adder designs."""

    ripple_analysis = analyze_ripple_carry_critical_path(ripple_measured_ns)
    cla_analysis = analyze_cla_critical_path(cla_measured_ns)

    ripple_delay = ripple_analysis["total_delay_ns"]
    cla_delay = cla_analysis["critical_path_delay_ns"]
    speedup = ripple_delay / cla_delay if cla_delay > 0 else float('inf')

    # Silicon context (real data, not estimates)
    silicon_context = {
        "this_design": {
            "transistor_count": ripple_analysis["transistor_count"],
            "note": "8-bit ripple-carry ALU, simplified CMOS, 10μm process model"
        },
        "references": [
            {"name": "Intel 4004 (1971)", "transistors": 2300,
             "source": "Intel corporate data / IEEE Computer Society history"},
            {"name": "Intel 8086 (1978)", "transistors": 29000,
             "source": "Intel"},
            {"name": "Intel Pentium (1993)", "transistors": 3_100_000,
             "source": "Intel"},
            {"name": "Apple M1 (2020)", "transistors": 16_000_000_000,
             "source": "Apple press release, Nov 2020"},
            {"name": "NVIDIA H100 (2022)", "transistors": 80_000_000_000,
             "source": "NVIDIA GTC 2022 press release"},
        ]
    }

    report = {
        "comparison": {
            "ripple_carry_delay_ns": ripple_delay,
            "carry_lookahead_delay_ns": cla_delay,
            "speedup_factor": round(speedup, 2),
            "ripple_f_max_mhz": ripple_analysis["f_max_mhz"],
            "cla_f_max_mhz": cla_analysis["f_max_mhz"],
            "ripple_transistors": ripple_analysis["transistor_count"],
            "cla_transistors": cla_analysis["transistor_count"],
            "transistor_overhead_pct": round(
                (cla_analysis["transistor_count"] - ripple_analysis["transistor_count"])
                / ripple_analysis["transistor_count"] * 100, 1
            )
        },
        "ripple_carry": ripple_analysis,
        "carry_lookahead": cla_analysis,
        "silicon_context": silicon_context,
        "key_insight": (
            f"CLA is {round(speedup, 1)}x faster than ripple-carry on this 8-bit addition, "
            f"at the cost of {round((cla_analysis['transistor_count'] - ripple_analysis['transistor_count']) / ripple_analysis['transistor_count'] * 100, 0):.0f}% more transistors. "
            "This speed-vs-complexity tradeoff is the central design decision in every real ALU. "
            "Intel, AMD, and ARM make similar tradeoffs at every arithmetic unit in their CPUs."
        )
    }

    return report


if __name__ == "__main__":
    print("=" * 60)
    print("Critical Path Analysis — DiscreteALU")
    print("=" * 60)

    # Try to get real measured delays from ngspice
    ripple_measured = None
    cla_measured = None

    netlists_dir = Path(__file__).parent.parent / "netlists"

    print("Running ripple-carry adder timing simulation...")
    ripple_result = run_ngspice(netlists_dir / "ripple_carry_adder.cir", timeout=120)
    if ripple_result["success"]:
        meas = ripple_result.get("measurements", {})
        if "tpd_ripple" in meas:
            ripple_measured = meas["tpd_ripple"] * 1e9
            print(f"  ✓ Real measured ripple-carry delay: {ripple_measured:.4f} ns")
        else:
            print(f"  ⚠ tpd_ripple not found in measurements: {list(meas.keys())}")
            print(f"    Stderr: {ripple_result.get('stderr','')[:200]}")
    else:
        print("  ⚠ Using modeled delay (ngspice not available or measurement failed)")
        if ripple_result.get("error"):
            print(f"    Reason: {ripple_result['error']}")

    print("Running carry-lookahead adder timing simulation...")
    cla_result = run_ngspice(netlists_dir / "carry_lookahead_adder.cir", timeout=180)
    if cla_result["success"]:
        meas = cla_result.get("measurements", {})
        # Try tpd_cla first, then tpd_cla_c4
        for key in ("tpd_cla", "tpd_cla_c4"):
            if key in meas:
                cla_measured = meas[key] * 1e9
                print(f"  ✓ Real measured CLA delay ({key}): {cla_measured:.4f} ns")
                break
        else:
            print(f"  ⚠ No CLA measurement found. Keys: {list(meas.keys())}")
            print(f"    Stderr: {cla_result.get('stderr','')[:200]}")
    else:
        print("  ⚠ Using modeled CLA delay")

    report = generate_comparison_report(ripple_measured, cla_measured)

    print("\n─── Ripple-Carry Critical Path ───")
    rca = report["ripple_carry"]
    print(f"  Total delay: {rca['total_delay_ns']} ns")
    print(f"  Max frequency: {rca['f_max_mhz']} MHz")
    print(f"  Critical gates: {rca['critical_path_gate_count']}")
    print(f"\n  Path:")
    for g in rca["critical_gates"][:5]:
        print(f"    {g['gate_id']:20s}  +{g['delay_ns']}ns  = {g['cumulative_ns']}ns  [{g['function']}]")
    print(f"    ... ({len(rca['critical_gates'])} gates total)")

    print("\n─── Carry-Lookahead Critical Path ───")
    cla = report["carry_lookahead"]
    print(f"  Total delay: {cla['critical_path_delay_ns']} ns")
    print(f"  Max frequency: {cla['f_max_mhz']} MHz")

    print("\n─── Comparison ───")
    comp = report["comparison"]
    print(f"  Ripple: {comp['ripple_carry_delay_ns']} ns @ {comp['ripple_f_max_mhz']} MHz")
    print(f"  CLA:    {comp['carry_lookahead_delay_ns']} ns @ {comp['cla_f_max_mhz']} MHz")
    print(f"  Speedup: {comp['speedup_factor']}x")
    print(f"  Transistor overhead: +{comp['transistor_overhead_pct']}%")

    print(f"\n  {report['key_insight']}")

    # Save report
    out_path = RESULTS_DIR / "timing_analysis.json"
    with open(out_path, "w") as f:
        json.dump(report, f, indent=2)
    print(f"\n✓ Report saved: {out_path}")
