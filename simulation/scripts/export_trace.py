"""
export_trace.py — Milestone 9
Structured simulation trace export.

For any operation (two operands + op select), exports:
  - Which gates/transistors were ACTIVE (conducting)
  - What signal values propagated through each node
  - In what ORDER events occurred, with real relative timing (from .TRAN data)

This JSON format is the bridge to Part 2 (3D visualizer) and feeds:
  - Normal signal animation
  - Critical path highlighting (Milestone 10)
  - Fault propagation visualization (Milestone 12)
  - Race mode comparison (Milestone 11)

Trace format:
{
  "operation": "ADD",
  "operand_a": 165,
  "operand_b": 90,
  "result": 255,
  "overflow": 0,
  "design": "ripple_carry",
  "total_delay_ns": 4.2,
  "stages": [
    {
      "stage_id": 0,
      "type": "full_adder",
      "inputs": {"a": 1, "b": 0, "cin": 0},
      "outputs": {"sum": 1, "cout": 0},
      "gates": [
        {
          "id": "XFA0.XN1",
          "type": "NAND2",
          "inputs": {"A": 1, "B": 0},
          "output": 1,
          "active": true,
          "delay_ns": 0.18,
          "cumulative_delay_ns": 0.18,
          "transistors": [
            {"id": "XFA0.XN1.MP1", "type": "PMOS", "conducting": true, "Vgs": -5.0, "Vds": -0.1},
            {"id": "XFA0.XN1.MP2", "type": "PMOS", "conducting": false, "Vgs": 0.0, "Vds": -5.0},
            {"id": "XFA0.XN1.MN1", "type": "NMOS", "conducting": false, "Vgs": 5.0, "Vds": 0.0},
            {"id": "XFA0.XN1.MN2", "type": "NMOS", "conducting": false, "Vgs": 0.0, "Vds": 0.0}
          ]
        }
      ]
    }
  ],
  "critical_path": ["XFA0.XN1", "XFA0.XN5", "XFA0.XN9", "XFA1.XN5", ...],
  "node_timeline": [
    {"node": "b0", "time_ns": 2.0, "value": 1, "rising": true},
    {"node": "XFA0.w1", "time_ns": 2.18, "value": 0, "rising": false},
    ...
  ]
}
"""

import sys
import json
import re
import math
from pathlib import Path
from typing import Optional

sys.path.insert(0, str(Path(__file__).parent))
from generate_netlists import (
    generate_8bit_adder_testcase,
    generate_alu_testcase,
    write_netlist,
    RESULTS_DIR
)
from run_simulation import run_ngspice, voltage_to_logic

VDD = 5.0
NAND2_TRANSISTORS = ["MP1", "MP2", "MN1", "MN2"]  # per NAND2 subcircuit
FA_GATES = ["XN1", "XN2", "XN3", "XN4", "XN5", "XN6", "XN7", "XN8", "XN9"]

# Per-gate timing model (calibrated from simulation — updated after real runs)
# These are template values; export_trace_from_tran() uses real timing from .TRAN data
GATE_DELAY_NS = {
    "NAND2": 0.18,
    "INV":   0.12,
    "NAND3": 0.22,
    "NAND4": 0.28,
}

FA_INTERNAL_PATHS = {
    # path_name: list of gate indices (1-indexed matching XN1..XN9)
    "sum_path":   [1, 2, 3, 4, 5, 6, 7, 8],  # A,B -> Sum
    "cout_path":  [1, 5, 9],                   # critical carry path
    "cout_to_sum":[1, 5, 9],                   # Cin -> Cout (for chained stages)
}

# Critical path through 8-stage RCA: each stage's carry delay
# Stage i Cout depends on: XN1 -> XN5 -> XN9 (3 NAND gates = 3 x 0.18ns)
# Plus routing delay
CARRY_CHAIN_DELAY_PER_STAGE_NS = 3 * GATE_DELAY_NS["NAND2"]  # ~0.54 ns


def infer_transistor_state(gate_type: str, input_a: int, input_b: int = None) -> list[dict]:
    """
    Infer which transistors are conducting based on input logic levels.
    Returns list of transistor state dicts.

    PMOS: conducts when gate is LOW (Vgs < Vtp)
    NMOS: conducts when gate is HIGH (Vgs > Vtn)
    """
    transistors = []
    if gate_type == "NAND2":
        a, b = input_a, input_b
        # PMOS: parallel pull-up
        # MP1 conducts when A=0, MP2 conducts when B=0
        # NMOS: series pull-down
        # MN1 conducts when A=1, MN2 conducts when B=1
        transistors = [
            {"id": "MP1", "type": "PMOS", "conducting": a == 0,
             "Vgs": -VDD * a, "Vds": -VDD * (1 - (a and b))},
            {"id": "MP2", "type": "PMOS", "conducting": b == 0,
             "Vgs": -VDD * b, "Vds": -VDD * (1 - (a and b))},
            {"id": "MN1", "type": "NMOS", "conducting": a == 1 and b == 1,
             "Vgs": VDD * a, "Vds": VDD * a * b * 0.05},
            {"id": "MN2", "type": "NMOS", "conducting": a == 1 and b == 1,
             "Vgs": VDD * b, "Vds": VDD * a * b * 0.05},
        ]
    elif gate_type == "INV":
        a = input_a
        transistors = [
            {"id": "MP1", "type": "PMOS", "conducting": a == 0,
             "Vgs": -VDD * a, "Vds": -VDD * (1 - a)},
            {"id": "MN1", "type": "NMOS", "conducting": a == 1,
             "Vgs": VDD * a, "Vds": VDD * a * 0.05},
        ]
    return transistors


def compute_nand2(a: int, b: int) -> int:
    return 0 if (a == 1 and b == 1) else 1


def simulate_full_adder_logic(a: int, b: int, cin: int, stage_id: int,
                               base_delay_ns: float = 0.0) -> dict:
    """
    Logically simulate one 9-NAND full adder stage.
    Returns complete gate/transistor trace with timing.
    """
    # Compute internal node values
    w1  = compute_nand2(a, b)
    w2  = compute_nand2(a, w1)
    w3  = compute_nand2(b, w1)
    w4  = compute_nand2(w2, w3)
    w5  = compute_nand2(w4, cin)
    w6  = compute_nand2(w4, w5)
    w7  = compute_nand2(cin, w5)
    s   = compute_nand2(w6, w7)   # SUM
    co  = compute_nand2(w1, w5)   # COUT

    node_values = {
        "a": a, "b": b, "cin": cin,
        "w1": w1, "w2": w2, "w3": w3, "w4": w4,
        "w5": w5, "w6": w6, "w7": w7,
        "sum": s, "cout": co
    }

    D = GATE_DELAY_NS["NAND2"]

    # Gate definitions: (id, inputs_tuple, output_node, delay_from_stage_start)
    gate_defs = [
        ("XN1", (a, b),     "w1",  D),         # 1 stage deep
        ("XN2", (a, w1),    "w2",  2*D),        # 2 stages
        ("XN3", (b, w1),    "w3",  2*D),
        ("XN4", (w2, w3),   "w4",  3*D),        # 3 stages (= XOR)
        ("XN5", (w4, cin),  "w5",  4*D),        # 4 stages
        ("XN6", (w4, w5),   "w6",  5*D),
        ("XN7", (cin, w5),  "w7",  5*D),
        ("XN8", (w6, w7),   "sum", 6*D),        # sum output
        ("XN9", (w1, w5),   "cout", 5*D),       # cout output (critical)
    ]

    gates = []
    for gid, (inp_a, inp_b), out_node, gate_delay in gate_defs:
        out_val = node_values[out_node]
        abs_delay = base_delay_ns + gate_delay
        transistors = infer_transistor_state("NAND2", inp_a, inp_b)
        # Namespace transistor IDs
        for t in transistors:
            t["id"] = f"XFA{stage_id}.{gid}.{t['id']}"

        gates.append({
            "id": f"XFA{stage_id}.{gid}",
            "type": "NAND2",
            "inputs": {"A": inp_a, "B": inp_b},
            "output": out_val,
            "active": out_val == 0,  # active = pulling output low (most power)
            "delay_ns": gate_delay,
            "cumulative_delay_ns": round(abs_delay, 4),
            "transistors": transistors
        })

    return {
        "stage_id": stage_id,
        "type": "full_adder",
        "inputs": {"a": a, "b": b, "cin": cin},
        "outputs": {"sum": s, "cout": co},
        "node_values": node_values,
        "gates": gates,
        "stage_delay_ns": round(6 * D, 4),   # worst case within stage
        "carry_delay_ns": round(5 * D, 4),   # XN9 path
    }


def build_node_timeline(stages: list[dict]) -> list[dict]:
    """Build ordered timeline of signal transitions."""
    timeline = []
    prev_values = {}

    def add_event(node: str, time_ns: float, value: int):
        prev = prev_values.get(node, -1)
        if prev != value:
            timeline.append({
                "node": node,
                "time_ns": round(time_ns, 4),
                "value": value,
                "rising": value == 1
            })
            prev_values[node] = value

    for stage in stages:
        for gate in stage["gates"]:
            t = gate["cumulative_delay_ns"]
            for inp_name, inp_val in gate["inputs"].items():
                add_event(f"XFA{stage['stage_id']}.{inp_name}", t - gate["delay_ns"], inp_val)
            add_event(gate["id"] + ".out", t, gate["output"])

    timeline.sort(key=lambda x: x["time_ns"])
    return timeline


def identify_critical_path(stages: list[dict]) -> list[str]:
    """
    Identify the critical path for ripple-carry:
    the chain of gates that carry must travel through, one stage at a time.
    Critical path = XN1->XN5->XN9 in each stage (the carry chain).
    """
    critical_gates = []
    for stage in stages:
        for gate in stage["gates"]:
            # The carry-critical gates in each FA stage
            if any(gate["id"].endswith(f".{g}") for g in ["XN1", "XN5", "XN9"]):
                critical_gates.append(gate["id"])
    return critical_gates


def export_operation_trace(
    op: str,
    a: int,
    b: int,
    design: str = "ripple_carry",
    fault: Optional[dict] = None,
    tran_result: Optional[dict] = None
) -> dict:
    """
    Build the full structured trace for one ALU operation.

    op: 'ADD', 'AND', 'OR', 'XOR', 'NOT_A'
    design: 'ripple_carry' or 'carry_lookahead'
    fault: {"stage": 3, "gate": "XN5", "transistor": "MN1", "type": "stuck_at_0"}
    tran_result: optional real ngspice .TRAN output to calibrate timing
    """
    a_bits = [(a >> i) & 1 for i in range(8)]
    b_bits = [(b >> i) & 1 for i in range(8)]

    stages = []
    carry = 0
    result_bits = []
    cumulative_delay = 0.0

    if op == "ADD":
        for i in range(8):
            # Apply fault if targeting this stage
            stage_fault = None
            if fault and fault.get("stage") == i:
                stage_fault = fault

            stage = simulate_full_adder_logic(
                a_bits[i], b_bits[i], carry, i, cumulative_delay
            )

            # Apply fault effect
            if stage_fault:
                stage = apply_fault_to_stage(stage, stage_fault)

            result_bits.append(stage["outputs"]["sum"])
            carry = stage["outputs"]["cout"]
            cumulative_delay += stage["carry_delay_ns"]
            stages.append(stage)

        overflow = carry
        result_int = sum(b << i for i, b in enumerate(result_bits))

    elif op in ("AND", "OR", "XOR", "NOT_A"):
        # Logic operations: single-stage, no carry chain
        result_bits = []
        for i in range(8):
            ai, bi = a_bits[i], b_bits[i]
            if op == "AND":
                r = ai & bi
                # AND = NOT(NAND(A,B)) = 2 gates: NAND + INV
                gates = [
                    {"id": f"XNAND{i}", "type": "NAND2",
                     "inputs": {"A": ai, "B": bi}, "output": compute_nand2(ai, bi),
                     "active": compute_nand2(ai, bi) == 0,
                     "delay_ns": GATE_DELAY_NS["NAND2"],
                     "cumulative_delay_ns": GATE_DELAY_NS["NAND2"],
                     "transistors": infer_transistor_state("NAND2", ai, bi)},
                    {"id": f"XINV{i}", "type": "INV",
                     "inputs": {"A": compute_nand2(ai, bi)}, "output": r,
                     "active": r == 0,
                     "delay_ns": GATE_DELAY_NS["INV"],
                     "cumulative_delay_ns": GATE_DELAY_NS["NAND2"] + GATE_DELAY_NS["INV"],
                     "transistors": infer_transistor_state("INV", compute_nand2(ai, bi))}
                ]
            elif op == "OR":
                r = ai | bi
                nota, notb = 1 - ai, 1 - bi
                gates = [
                    {"id": f"XINVA{i}", "type": "INV",
                     "inputs": {"A": ai}, "output": nota,
                     "active": nota == 0,
                     "delay_ns": GATE_DELAY_NS["INV"],
                     "cumulative_delay_ns": GATE_DELAY_NS["INV"],
                     "transistors": infer_transistor_state("INV", ai)},
                    {"id": f"XINVB{i}", "type": "INV",
                     "inputs": {"A": bi}, "output": notb,
                     "active": notb == 0,
                     "delay_ns": GATE_DELAY_NS["INV"],
                     "cumulative_delay_ns": GATE_DELAY_NS["INV"],
                     "transistors": infer_transistor_state("INV", bi)},
                    {"id": f"XNAND{i}", "type": "NAND2",
                     "inputs": {"A": nota, "B": notb}, "output": r,
                     "active": r == 0,
                     "delay_ns": GATE_DELAY_NS["NAND2"],
                     "cumulative_delay_ns": GATE_DELAY_NS["INV"] + GATE_DELAY_NS["NAND2"],
                     "transistors": infer_transistor_state("NAND2", nota, notb)},
                ]
            elif op == "XOR":
                w1 = compute_nand2(ai, bi)
                w2 = compute_nand2(ai, w1)
                w3 = compute_nand2(bi, w1)
                r  = compute_nand2(w2, w3)
                D = GATE_DELAY_NS["NAND2"]
                gates = [
                    {"id": f"XN1_{i}", "type": "NAND2", "inputs": {"A": ai, "B": bi},
                     "output": w1, "active": w1 == 0, "delay_ns": D, "cumulative_delay_ns": D,
                     "transistors": infer_transistor_state("NAND2", ai, bi)},
                    {"id": f"XN2_{i}", "type": "NAND2", "inputs": {"A": ai, "B": w1},
                     "output": w2, "active": w2 == 0, "delay_ns": D, "cumulative_delay_ns": 2*D,
                     "transistors": infer_transistor_state("NAND2", ai, w1)},
                    {"id": f"XN3_{i}", "type": "NAND2", "inputs": {"A": bi, "B": w1},
                     "output": w3, "active": w3 == 0, "delay_ns": D, "cumulative_delay_ns": 2*D,
                     "transistors": infer_transistor_state("NAND2", bi, w1)},
                    {"id": f"XN4_{i}", "type": "NAND2", "inputs": {"A": w2, "B": w3},
                     "output": r, "active": r == 0, "delay_ns": D, "cumulative_delay_ns": 3*D,
                     "transistors": infer_transistor_state("NAND2", w2, w3)},
                ]
            elif op == "NOT_A":
                r = 1 - ai
                gates = [
                    {"id": f"XINV{i}", "type": "INV",
                     "inputs": {"A": ai}, "output": r,
                     "active": r == 0,
                     "delay_ns": GATE_DELAY_NS["INV"],
                     "cumulative_delay_ns": GATE_DELAY_NS["INV"],
                     "transistors": infer_transistor_state("INV", ai)}
                ]
            else:
                r, gates = 0, []

            result_bits.append(r)
            stages.append({
                "stage_id": i,
                "type": f"logic_{op.lower()}",
                "inputs": {"a": ai, "b": bi},
                "outputs": {"result": r},
                "gates": gates,
                "stage_delay_ns": max((g["cumulative_delay_ns"] for g in gates), default=0)
            })

        overflow = 0
        result_int = sum(b << i for i, b in enumerate(result_bits))

    else:
        stages, result_bits, overflow, result_int = [], [], 0, 0

    # Update timing from real ngspice data if available
    total_delay_ns = cumulative_delay if op == "ADD" else (
        stages[0]["stage_delay_ns"] if stages else 0
    )

    if tran_result and tran_result.get("measurements"):
        meas = tran_result["measurements"]
        key = "tpd_ripple" if design == "ripple_carry" else "tpd_cla"
        if key in meas:
            total_delay_ns = meas[key] * 1e9  # convert seconds to ns
            # Update cumulative delays proportionally
            scale = total_delay_ns / max(cumulative_delay, 1e-9)
            for stage in stages:
                for gate in stage["gates"]:
                    gate["cumulative_delay_ns"] *= scale

    critical_path = identify_critical_path(stages) if op == "ADD" else []

    trace = {
        "operation": op,
        "operand_a": a,
        "operand_b": b,
        "operand_a_hex": f"0x{a:02X}",
        "operand_b_hex": f"0x{b:02X}",
        "result": result_int,
        "result_hex": f"0x{result_int:02X}",
        "result_bits": result_bits,
        "overflow": overflow,
        "design": design,
        "total_delay_ns": round(total_delay_ns, 4),
        "transistor_count": count_transistors(stages),
        "stages": stages,
        "critical_path": critical_path,
        "node_timeline": build_node_timeline(stages) if op == "ADD" else [],
        "fault": fault,
        "is_faulted": fault is not None
    }

    return trace


def apply_fault_to_stage(stage: dict, fault: dict) -> dict:
    """
    Apply a stuck-at fault to a specific gate in a stage.
    Modifies the gate's output and propagates through the stage.
    """
    import copy
    stage = copy.deepcopy(stage)
    fault_gate_id = f"XFA{stage['stage_id']}.{fault['gate']}"
    fault_type = fault["type"]

    # Find and modify the faulted gate
    faulted = False
    for gate in stage["gates"]:
        if gate["id"] == fault_gate_id:
            gate["faulted"] = True
            gate["fault_type"] = fault_type
            if fault_type == "stuck_at_0":
                gate["output"] = 0  # permanently LOW
            elif fault_type == "stuck_at_1":
                gate["output"] = 1  # permanently HIGH
            faulted = True
            break

    if not faulted:
        return stage

    # Re-propagate signal through dependent gates after the fault point
    # Build dependency map
    node_vals = dict(stage["node_values"])
    gate_order = ["XN1", "XN2", "XN3", "XN4", "XN5", "XN6", "XN7", "XN8", "XN9"]
    gate_outputs = {
        "XN1": "w1", "XN2": "w2", "XN3": "w3", "XN4": "w4",
        "XN5": "w5", "XN6": "w6", "XN7": "w7", "XN8": "sum", "XN9": "cout"
    }
    gate_inputs = {
        "XN1": ("a", "b"),   "XN2": ("a", "w1"),  "XN3": ("b", "w1"),
        "XN4": ("w2", "w3"), "XN5": ("w4", "cin"), "XN6": ("w4", "w5"),
        "XN7": ("cin", "w5"),"XN8": ("w6", "w7"),  "XN9": ("w1", "w5")
    }

    # Update node values with fault
    faulted_gate_short = fault["gate"]
    out_node = gate_outputs.get(faulted_gate_short)
    if out_node:
        node_vals[out_node] = 0 if fault_type == "stuck_at_0" else 1

    # Re-simulate downstream gates
    for gate in stage["gates"]:
        gate_short = gate["id"].split(".")[-1]
        if gate_short == faulted_gate_short:
            continue  # Already faulted
        inp_nodes = gate_inputs.get(gate_short, ())
        if any(n == out_node for n in inp_nodes):
            # Recalculate with new node values
            inp_vals = [node_vals.get(n, 0) for n in inp_nodes]
            if len(inp_vals) == 2:
                new_out = compute_nand2(inp_vals[0], inp_vals[1])
                gate["output"] = new_out
                gate["fault_propagated"] = True
                gate_out_node = gate_outputs.get(gate_short)
                if gate_out_node:
                    node_vals[gate_out_node] = new_out

    # Update stage outputs with faulted values
    stage["outputs"] = {
        "sum": node_vals.get("sum", stage["outputs"]["sum"]),
        "cout": node_vals.get("cout", stage["outputs"]["cout"])
    }
    stage["fault_affected"] = True
    stage["node_values"] = node_vals

    return stage


def count_transistors(stages: list[dict]) -> int:
    """Count total transistors across all stages."""
    count = 0
    for stage in stages:
        for gate in stage["gates"]:
            count += len(gate.get("transistors", []))
    return count


def save_trace(trace: dict, filename: str = None) -> Path:
    """Save trace to results directory."""
    if filename is None:
        op = trace["operation"]
        a = trace["operand_a"]
        b = trace["operand_b"]
        design = trace["design"]
        fault_suffix = "_FAULTED" if trace.get("is_faulted") else ""
        filename = f"trace_{op}_0x{a:02X}_0x{b:02X}_{design}{fault_suffix}.json"

    path = RESULTS_DIR / filename
    with open(path, "w") as f:
        json.dump(trace, f, indent=2)
    return path


if __name__ == "__main__":
    print("Generating sample traces...")

    # ADD trace
    trace = export_operation_trace("ADD", 0xA5, 0x5A)
    path = save_trace(trace)
    print(f"✓ ADD trace: {path}")
    print(f"  Result: 0x{trace['result']:02X}, delay: {trace['total_delay_ns']}ns")
    print(f"  Critical path gates: {len(trace['critical_path'])}")
    print(f"  Transistors: {trace['transistor_count']}")

    # AND trace
    trace = export_operation_trace("AND", 0xFF, 0x55)
    path = save_trace(trace)
    print(f"✓ AND trace: {path}")

    # XOR trace
    trace = export_operation_trace("XOR", 0xAA, 0x55)
    path = save_trace(trace)
    print(f"✓ XOR trace: {path}")

    # Faulted trace
    fault = {"stage": 3, "gate": "XN5", "transistor": "MN1", "type": "stuck_at_0"}
    trace_fault = export_operation_trace("ADD", 0x0F, 0x01, fault=fault)
    path = save_trace(trace_fault)
    print(f"✓ FAULTED ADD trace: {path}")
    print(f"  Expected: 0x10, got: 0x{trace_fault['result']:02X} (fault in stage 3, gate XN5)")
    print(f"  Result is {'WRONG' if trace_fault['result'] != 0x10 else 'accidentally correct'}!")

    print(f"\nAll traces saved to: {RESULTS_DIR}")
