"""
fault_injection.py — Milestone 12
Fault injection: modify a transistor's SPICE model parameters to simulate
stuck-at-0 or stuck-at-1 faults — the standard fault models in digital testing.

Stuck-at-0 (SA0): The node is permanently LOW, regardless of inputs.
  Simulated by: raising NMOS threshold voltage so it never conducts (output stays HIGH via PMOS),
  OR by lowering PMOS threshold so it never conducts and NMOS always pulls to GND.
  In this implementation: we rewrite the faulted transistor's model in the netlist.

Stuck-at-1 (SA1): The node is permanently HIGH.
  Simulated by: making PMOS always conduct (output never pulled low).

We then re-run the full test suite and record which operations produce wrong results.
This is exactly how real digital fault testing (ATPG — Automatic Test Pattern Generation) works.
"""

import json
import copy
import sys
from pathlib import Path
from typing import Optional

sys.path.insert(0, str(Path(__file__).parent))
from export_trace import export_operation_trace, save_trace, RESULTS_DIR
from test_suite import TestSuite
from generate_netlists import generate_8bit_adder_testcase, write_netlist
from run_simulation import run_ngspice, voltage_to_logic, parse_op_voltages


# Full list of injectable fault sites in the ripple-carry 8-bit adder
# Each FA has 9 NAND2 gates, each NAND2 has 4 transistors
# We focus on gate-level SA0/SA1 — the standard granularity for ATPG
FAULT_SITES = []
for stage in range(8):
    for gate in [f"XN{i}" for i in range(1, 10)]:
        for fault_type in ["stuck_at_0", "stuck_at_1"]:
            FAULT_SITES.append({
                "stage": stage,
                "gate": gate,
                "type": fault_type,
                "id": f"XFA{stage}.{gate}_{fault_type}"
            })


def inject_fault_into_netlist(base_netlist: str, fault: dict) -> str:
    """
    Rewrite a netlist to inject a stuck-at fault on a specific gate.

    For stuck-at-0 on gate XFAn.XNm:
      - We add a .PARAM override making the NMOS model threshold very high
        (so it never pulls output low — output stuck high via PMOS)
        Wait — SA0 means OUTPUT is stuck at 0 (LOW).
        To force output LOW: make NMOS always conduct, PMOS never conduct.
        -> Lower NMOS Vto to -100V (always on), raise PMOS Vto to +100V (always off).

    For stuck-at-1 on gate XFAn.XNm:
      -> Raise NMOS Vto to 100V (never on), lower PMOS Vto to -100V (always on).

    Implementation: inject a subcircuit override for the specific faulted gate.
    """
    stage = fault["stage"]
    gate = fault["gate"]
    fault_type = fault["type"]

    # Insert fault model after existing model definitions
    fault_comment = f"\n* ═══ FAULT INJECTION: XFA{stage}.{gate} = {fault_type} ═══\n"

    if fault_type == "stuck_at_0":
        # Output permanently LOW: NMOS always ON, PMOS always OFF
        fault_models = (
            ".MODEL NMOS_FAULT NMOS LEVEL=1 Vto=-100 Kp=120e-6 Lambda=0.01 Gamma=0.4 Phi=0.65\n"
            ".MODEL PMOS_FAULT PMOS LEVEL=1 Vto=100  Kp=60e-6  Lambda=0.01 Gamma=0.4 Phi=0.65\n"
        )
    else:  # stuck_at_1
        # Output permanently HIGH: PMOS always ON, NMOS always OFF
        fault_models = (
            ".MODEL NMOS_FAULT NMOS LEVEL=1 Vto=100  Kp=120e-6 Lambda=0.01 Gamma=0.4 Phi=0.65\n"
            ".MODEL PMOS_FAULT PMOS LEVEL=1 Vto=-100 Kp=60e-6  Lambda=0.01 Gamma=0.4 Phi=0.65\n"
        )

    # Override the specific FA stage's gate by replacing its subcircuit instance
    # with one using fault models
    fault_subckt = f"""
* Faulted gate subcircuit for XFA{stage}.{gate}
.SUBCKT NAND2_FAULT A B OUT VDD VSS
MP1 OUT A VDD VDD PMOS_FAULT W=20u L=1u
MP2 OUT B VDD VDD PMOS_FAULT W=20u L=1u
MN1 OUT A mid VSS NMOS_FAULT W=10u L=1u
MN2 mid B VSS VSS NMOS_FAULT W=10u L=1u
COUT OUT VSS 10fF
.ENDS NAND2_FAULT
"""

    # Find and replace the specific gate instance in the FA subcircuit
    # The FA subcircuit is instantiated as XFA{stage}, and internally has X{gate}
    # We need to target: XFA{stage}.{gate}
    # In SPICE, subcircuit instances can't be directly overridden, so we
    # inject a modified FA subcircuit for the specific stage
    fault_fa_name = f"FA_FAULT_S{stage}"

    # Build a modified FA subcircuit where the target gate uses NAND2_FAULT
    fa_gates = [f"XN{i}" for i in range(1, 10)]
    fa_gate_connections = {
        "XN1": ("A", "B", "w1"),
        "XN2": ("A", "w1", "w2"),
        "XN3": ("B", "w1", "w3"),
        "XN4": ("w2", "w3", "w4"),
        "XN5": ("w4", "CIN", "w5"),
        "XN6": ("w4", "w5", "w6"),
        "XN7": ("CIN", "w5", "w7"),
        "XN8": ("w6", "w7", "SUM"),
        "XN9": ("w1", "w5", "COUT"),
    }

    fault_fa_lines = [f".SUBCKT {fault_fa_name} A B CIN SUM COUT VDD VSS"]
    for g in fa_gates:
        ports = fa_gate_connections[g]
        subckt = "NAND2_FAULT" if g == gate else "NAND2"
        fault_fa_lines.append(
            f"X{g} {' '.join(ports)} VDD VSS {subckt}"
        )
    fault_fa_lines.append(f".ENDS {fault_fa_name}")
    fault_fa_subckt = "\n".join(fault_fa_lines) + "\n"

    # Replace the specific stage's FA instance to use the faulted subcircuit
    # Find line like: XFA{stage} a{stage} b{stage} cout{stage-1} sum{stage} cout{stage} vdd 0 FA
    stage_cin = "cin0" if stage == 0 else f"cout{stage - 1}"
    old_instance = f"XFA{stage} a{stage} b{stage} {stage_cin} sum{stage} cout{stage} vdd 0 FA"
    new_instance = f"XFA{stage} a{stage} b{stage} {stage_cin} sum{stage} cout{stage} vdd 0 {fault_fa_name}"

    if old_instance not in base_netlist:
        # Try without specific carry names
        import re
        pattern = re.compile(rf"XFA{stage}\s+\w+\s+\w+\s+\w+\s+sum{stage}\s+cout{stage}\s+\w+\s+\w+\s+FA")
        match = pattern.search(base_netlist)
        if match:
            old_instance = match.group(0)
            new_instance = old_instance.replace(" FA", f" {fault_fa_name}")

    modified = (
        fault_comment +
        fault_models +
        fault_subckt +
        fault_fa_subckt +
        base_netlist.replace(old_instance, new_instance)
    )

    return modified


def run_fault_test_suite(fault: dict, test_cases: list[tuple]) -> dict:
    """
    Run the test suite with a specific fault injected.
    Returns which test cases now produce wrong results.
    """
    fault_results = {
        "fault": fault,
        "tests_run": 0,
        "tests_failed": 0,
        "affected_operations": [],
        "details": []
    }

    for a, b, cin, description in test_cases:
        expected_result = (a + b + cin) & 0x1FF
        expected_sum = expected_result & 0xFF
        expected_cout = (expected_result >> 8) & 1

        # Generate base netlist
        base_netlist = generate_8bit_adder_testcase(a, b, cin)

        # Inject fault
        faulted_netlist = inject_fault_into_netlist(base_netlist, fault)

        # Write and run
        fname = f"fault_{fault['id']}_a{a:02X}_b{b:02X}.cir"
        netlist_path = write_netlist(fname, faulted_netlist)
        sim_result = run_ngspice(netlist_path)

        fault_results["tests_run"] += 1

        if not sim_result["success"]:
            fault_results["details"].append({
                "test": description,
                "a": hex(a), "b": hex(b), "cin": cin,
                "status": "SIM_ERROR",
                "error": sim_result.get("error")
            })
            continue

        # Compare actual vs expected
        voltages = parse_op_voltages(sim_result)
        actual_bits = [voltage_to_logic(v) for v in voltages]
        expected_bits = [(expected_sum >> i) & 1 for i in range(8)] + [expected_cout]

        passed = actual_bits == expected_bits
        detail = {
            "test": description,
            "a": f"0x{a:02X}", "b": f"0x{b:02X}", "cin": cin,
            "expected_sum": f"0x{expected_sum:02X}",
            "expected_cout": expected_cout,
            "actual_bits": actual_bits,
            "actual_sum": sum(b << i for i, b in enumerate(actual_bits[:8])),
            "actual_cout": actual_bits[8] if len(actual_bits) > 8 else None,
            "passed": passed,
            "status": "PASS" if passed else "FAIL"
        }

        if not passed:
            fault_results["tests_failed"] += 1
            fault_results["affected_operations"].append(description)

        fault_results["details"].append(detail)

    fault_results["fault_detectable"] = fault_results["tests_failed"] > 0
    fault_results["detection_rate"] = (
        fault_results["tests_failed"] / fault_results["tests_run"]
        if fault_results["tests_run"] > 0 else 0
    )

    return fault_results


def export_fault_trace(fault: dict, a: int, b: int) -> dict:
    """
    Generate a structured trace showing fault propagation for the visualizer.
    Uses the logical simulation from export_trace.py with fault override.
    """
    # Normal trace
    normal_trace = export_operation_trace("ADD", a, b, design="ripple_carry")

    # Faulted trace
    faulted_trace = export_operation_trace("ADD", a, b, design="ripple_carry", fault=fault)

    # Build diff: which nodes differ between normal and faulted
    fault_diff = {
        "fault": fault,
        "normal_result": normal_trace["result"],
        "faulted_result": faulted_trace["result"],
        "result_differs": normal_trace["result"] != faulted_trace["result"],
        "affected_stages": [],
        "first_affected_gate": None,
        "propagation_path": []
    }

    for i, (s_norm, s_fault) in enumerate(
        zip(normal_trace["stages"], faulted_trace["stages"])
    ):
        if s_norm["outputs"] != s_fault["outputs"]:
            fault_diff["affected_stages"].append(i)
            # Find first gate where output differs
            for g_norm, g_fault in zip(s_norm["gates"], s_fault["gates"]):
                if g_norm["output"] != g_fault["output"]:
                    if fault_diff["first_affected_gate"] is None:
                        fault_diff["first_affected_gate"] = g_fault["id"]
                    fault_diff["propagation_path"].append({
                        "gate": g_fault["id"],
                        "normal_output": g_norm["output"],
                        "faulted_output": g_fault["output"],
                        "is_fault_source": g_fault.get("faulted", False),
                        "fault_propagated": g_fault.get("fault_propagated", False)
                    })

    return {
        "normal_trace": normal_trace,
        "faulted_trace": faulted_trace,
        "fault_analysis": fault_diff
    }


if __name__ == "__main__":
    print("=" * 60)
    print("Fault Injection Analysis — DiscreteALU")
    print("=" * 60)

    # Representative fault: stuck-at-0 on carry output gate (XN9) in stage 3
    # This will corrupt all operations where stage 3 would produce a carry
    demo_fault = {
        "stage": 3,
        "gate": "XN9",
        "type": "stuck_at_0",
        "id": "XFA3.XN9_stuck_at_0",
        "description": "Carry output of stage 3 stuck permanently LOW"
    }

    print(f"\nFault under test: {demo_fault['description']}")
    print(f"  Location: Stage {demo_fault['stage']}, Gate {demo_fault['gate']}")
    print(f"  Type: {demo_fault['type']}")
    print(f"  Effect: Stage 3 can never produce a carry-out, even when A[3]+B[3]≥2")

    # Generate logical fault traces
    print("\nGenerating fault propagation traces...")

    # Case that IS affected (requires carry from stage 3)
    test_a, test_b = 0x0F, 0x01  # 0x0F + 0x01 = 0x10, needs carry from bit 3
    trace_data = export_fault_trace(demo_fault, test_a, test_b)

    normal = trace_data["normal_trace"]
    faulted = trace_data["faulted_trace"]
    diff = trace_data["fault_analysis"]

    print(f"\n  Test: 0x{test_a:02X} + 0x{test_b:02X}")
    print(f"  Normal result:  0x{normal['result']:02X} ({normal['result']})")
    print(f"  Faulted result: 0x{faulted['result']:02X} ({faulted['result']})")
    print(f"  Result differs: {diff['result_differs']}")
    if diff["affected_stages"]:
        print(f"  Affected stages: {diff['affected_stages']}")
    if diff["propagation_path"]:
        print(f"  Fault propagation:")
        for p in diff["propagation_path"][:5]:
            src = " <- FAULT SOURCE" if p["is_fault_source"] else ""
            prop = " (propagated)" if p["fault_propagated"] else ""
            print(f"    {p['gate']}: {p['normal_output']} -> {p['faulted_output']}{src}{prop}")

    # Case that might NOT be affected (no carry needed from stage 3)
    test_a2, test_b2 = 0x01, 0x01
    trace_data2 = export_fault_trace(demo_fault, test_a2, test_b2)
    diff2 = trace_data2["fault_analysis"]
    print(f"\n  Test: 0x{test_a2:02X} + 0x{test_b2:02X}")
    print(f"  Normal:  0x{trace_data2['normal_trace']['result']:02X}")
    print(f"  Faulted: 0x{trace_data2['faulted_trace']['result']:02X}")
    print(f"  Affected: {diff2['result_differs']} (fault in carry-unused stage for this input)")

    # Save traces
    fault_out = RESULTS_DIR / "fault_trace_demo.json"
    with open(fault_out, "w") as f:
        json.dump(trace_data, f, indent=2)
    print(f"\n✓ Fault trace saved: {fault_out}")

    # Quick scan of which fault types on XN9 affect common operations
    print("\n─── Fault Sensitivity Analysis (XN9 carry gates) ───")
    sensitivity_cases = [
        (0x0F, 0x01, 0, "0x0F+0x01=0x10 (cross-nibble carry)"),
        (0xFF, 0x01, 0, "0xFF+0x01 (full overflow)"),
        (0x01, 0x01, 0, "0x01+0x01=0x02 (no carry needed)"),
        (0x08, 0x08, 0, "0x08+0x08 (bit-3 carry)"),
    ]

    for a, b, cin, desc in sensitivity_cases:
        trace = export_fault_trace(demo_fault, a, b)
        affected = trace["fault_analysis"]["result_differs"]
        norm_r = trace["normal_trace"]["result"]
        fault_r = trace["faulted_trace"]["result"]
        status = "DETECTABLE" if affected else "transparent"
        print(f"  {desc}: {status} (normal=0x{norm_r:02X}, faulted=0x{fault_r:02X})")

    print("\n✓ Fault injection analysis complete")
