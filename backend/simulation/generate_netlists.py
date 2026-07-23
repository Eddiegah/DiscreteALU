"""
generate_netlists.py
Milestone support: programmatically generates SPICE netlists for:
  - All 8 input combinations of the 1-bit full adder (Milestone 4)
  - All 256 combinations of the 8-bit adder for automated testing (Milestone 8)
  - Full ALU test cases (Milestone 7)
  - Fault-injected variants (Milestone 12)

Approach: Pure Python generating .cir files, run via subprocess calling ngspice.
No PySpice dependency — direct netlist text generation for maximum Windows compatibility.
"""

import os
import itertools
from pathlib import Path

NETLISTS_DIR = Path(__file__).parent.parent / "netlists"
RESULTS_DIR = Path(__file__).parent.parent / "results"
RESULTS_DIR.mkdir(exist_ok=True)

VDD = 5.0
LOGIC_HIGH = VDD
LOGIC_LOW = 0.0

NMOS_MODEL = ".MODEL NMOS_STD NMOS LEVEL=1 Vto=0.7  Kp=120e-6 Lambda=0.01 Gamma=0.4 Phi=0.65"
PMOS_MODEL = ".MODEL PMOS_STD PMOS LEVEL=1 Vto=-0.7 Kp=60e-6  Lambda=0.01 Gamma=0.4 Phi=0.65"

SUBCKT_NAND2 = """.SUBCKT NAND2 A B OUT VDD VSS
MP1 OUT A VDD VDD PMOS_STD W=20u L=1u
MP2 OUT B VDD VDD PMOS_STD W=20u L=1u
MN1 OUT A mid VSS NMOS_STD W=10u L=1u
MN2 mid B VSS VSS NMOS_STD W=10u L=1u
COUT OUT VSS 10fF
.ENDS NAND2"""

SUBCKT_FA = """.SUBCKT FA A B CIN SUM COUT VDD VSS
XN1 A   B   w1   VDD VSS NAND2
XN2 A   w1  w2   VDD VSS NAND2
XN3 B   w1  w3   VDD VSS NAND2
XN4 w2  w3  w4   VDD VSS NAND2
XN5 w4  CIN w5   VDD VSS NAND2
XN6 w4  w5  w6   VDD VSS NAND2
XN7 CIN w5  w7   VDD VSS NAND2
XN8 w6  w7  SUM  VDD VSS NAND2
XN9 w1  w5  COUT VDD VSS NAND2
.ENDS FA"""


def v(val: float) -> str:
    """Format voltage for SPICE."""
    return f"{val:.1f}V"


def generate_full_adder_testcase(a: int, b: int, cin: int, fault: dict | None = None) -> str:
    """
    Generate a 1-bit full adder netlist for given inputs.
    fault: {"element": "XN1.MN1", "param": "Kp", "value": "1e-12"} for stuck faults
    """
    expected_sum = (a + b + cin) % 2
    expected_cout = (a + b + cin) // 2

    lines = [
        f"* 1-bit Full Adder: A={a} B={b} Cin={cin} -> Sum={expected_sum} Cout={expected_cout}",
        ".title Full Adder Test",
        "",
        NMOS_MODEL,
        PMOS_MODEL,
        "",
        "VDD vdd 0 DC 5V",
        f"VA  fa_a   0 DC {v(a * LOGIC_HIGH)}",
        f"VB  fa_b   0 DC {v(b * LOGIC_HIGH)}",
        f"VC  fa_cin 0 DC {v(cin * LOGIC_HIGH)}",
        "",
        SUBCKT_NAND2,
        "",
        SUBCKT_FA,
        "",
    ]

    if fault:
        lines.append(f"* FAULT INJECTED: {fault}")
        lines.append(f".PARAM {fault['element']}_{fault['param']}={fault['value']}")

    lines += [
        "XFA fa_a fa_b fa_cin fa_sum fa_cout vdd 0 FA",
        "CL_SUM  fa_sum  0 20fF",
        "CL_COUT fa_cout 0 20fF",
        "",
        ".OP",
        ".PRINT DC V(fa_sum) V(fa_cout)",
        ".END",
        ""
    ]
    return "\n".join(lines)


def generate_8bit_adder_testcase(
    a: int, b: int, cin: int = 0,
    fault_stage: int | None = None,
    fault_gate: str | None = None,
    fault_type: str | None = None
) -> str:
    """
    Generate an 8-bit ripple-carry adder netlist for given inputs.
    a, b: integers 0-255
    fault_stage: which adder stage (0-7) to inject fault into
    fault_gate: which NAND gate within the FA ('XN1'..'XN9')
    fault_type: 'stuck_at_0' or 'stuck_at_1'
    """
    expected = (a + b + cin) & 0x1FF  # 9 bits (8 sum + overflow)
    expected_sum = expected & 0xFF
    expected_cout = (expected >> 8) & 1

    a_bits = [(a >> i) & 1 for i in range(8)]
    b_bits = [(b >> i) & 1 for i in range(8)]

    lines = [
        f"* 8-bit Ripple-Carry Adder: A=0x{a:02X}({a}) B=0x{b:02X}({b}) Cin={cin}",
        f"* Expected: Sum=0x{expected_sum:02X}({expected_sum}) Cout={expected_cout}",
        ".title 8-bit RCA Test",
        "",
        NMOS_MODEL,
        PMOS_MODEL,
        "",
        "VDD vdd 0 DC 5V",
        "",
    ]

    # Input voltages
    for i in range(8):
        lines.append(f"VA{i} a{i} 0 DC {v(a_bits[i] * LOGIC_HIGH)}")
    for i in range(8):
        lines.append(f"VB{i} b{i} 0 DC {v(b_bits[i] * LOGIC_HIGH)}")
    lines.append(f"VCIN cin0 0 DC {v(cin * LOGIC_HIGH)}")
    lines.append("")

    lines += [SUBCKT_NAND2, "", SUBCKT_FA, ""]

    # 8 FA stages
    for i in range(8):
        cin_node = "cin0" if i == 0 else f"cout{i-1}"
        lines.append(f"XFA{i} a{i} b{i} {cin_node} sum{i} cout{i} vdd 0 FA")

    # Load caps
    lines.append("")
    for i in range(8):
        lines.append(f"CL{i} sum{i} 0 20fF")
    lines.append("CLCO cout7 0 20fF")

    # Inject fault by overriding transistor model parameters
    if fault_stage is not None and fault_gate and fault_type:
        lines.append("")
        lines.append(f"* ═══ FAULT INJECTION: Stage {fault_stage}, Gate {fault_gate}, Type={fault_type} ═══")
        if fault_type == "stuck_at_0":
            # Permanently non-conducting NMOS (Vto very high) + non-conducting PMOS (Vto very negative)
            lines.append(f"* stuck-at-0: NMOS threshold raised so it never turns on")
            lines.append(f".MODEL NMOS_FAULT NMOS LEVEL=1 Vto=100 Kp=120e-6 Lambda=0.01 Gamma=0.4 Phi=0.65")
            lines.append(f"* Redefine faulted transistor in stage {fault_stage}")
            # Note: full fault injection with subcircuit element override requires
            # parameter passing — handled in fault_injection.py via netlist rewriting
        elif fault_type == "stuck_at_1":
            lines.append(f"* stuck-at-1: PMOS threshold set so it always conducts")
            lines.append(f".MODEL PMOS_FAULT PMOS LEVEL=1 Vto=100 Kp=60e-6 Lambda=0.01 Gamma=0.4 Phi=0.65")

    lines += [
        "",
        ".OP",
        ".PRINT DC V(sum0) V(sum1) V(sum2) V(sum3) V(sum4) V(sum5) V(sum6) V(sum7) V(cout7)",
        ".END",
        ""
    ]
    return "\n".join(lines)


def generate_alu_testcase(a: int, b: int, op: str) -> str:
    """
    Generate ALU operation netlist.
    op: 'ADD', 'AND', 'OR', 'XOR', 'NOT_A'
    """
    lines = [
        f"* ALU Test: A=0x{a:02X} B=0x{b:02X} OP={op}",
        ".title ALU Test",
        "",
        NMOS_MODEL,
        PMOS_MODEL,
        "",
        "VDD vdd 0 DC 5V",
        "",
    ]

    a_bits = [(a >> i) & 1 for i in range(8)]
    b_bits = [(b >> i) & 1 for i in range(8)]

    for i in range(8):
        lines.append(f"VA{i} a{i} 0 DC {v(a_bits[i] * LOGIC_HIGH)}")
    for i in range(8):
        lines.append(f"VB{i} b{i} 0 DC {v(b_bits[i] * LOGIC_HIGH)}")
    lines.append("")

    lines.append(SUBCKT_NAND2)
    lines.append("")
    lines.append(SUBCKT_FA)
    lines.append("")

    # 8-bit logic operation subcircuits
    lines.append(".SUBCKT AND2_GATE A B OUT VDD VSS")
    lines.append("XNAND A B nand_out VDD VSS NAND2")
    lines.append("XINV  nand_out OUT VDD VSS INV")
    lines.append(".ENDS AND2_GATE")
    lines.append("")
    lines.append(".SUBCKT INV A OUT VDD VSS")
    lines.append("MP1 OUT A VDD VDD PMOS_STD W=20u L=1u")
    lines.append("MN1 OUT A VSS VSS NMOS_STD W=10u L=1u")
    lines.append("COUT OUT VSS 8fF")
    lines.append(".ENDS INV")
    lines.append("")

    if op == "ADD":
        lines.append("VCIN cin0 0 DC 0V")
        for i in range(8):
            cin_node = "cin0" if i == 0 else f"cout{i-1}"
            lines.append(f"XFA{i} a{i} b{i} {cin_node} result{i} cout{i} vdd 0 FA")
    elif op == "AND":
        for i in range(8):
            lines.append(f"XNAND{i} a{i} b{i} n_nand{i} vdd 0 NAND2")
            lines.append(f"XINV{i}  n_nand{i} result{i} vdd 0 INV")
    elif op == "OR":
        # OR = NAND(NOT(A), NOT(B))
        for i in range(8):
            lines.append(f"XINVA{i} a{i} n_nota{i} vdd 0 INV")
            lines.append(f"XINVB{i} b{i} n_notb{i} vdd 0 INV")
            lines.append(f"XNAND{i} n_nota{i} n_notb{i} result{i} vdd 0 NAND2")
    elif op == "XOR":
        for i in range(8):
            lines.append(f"XN1_{i} a{i}    b{i}    w1_{i} vdd 0 NAND2")
            lines.append(f"XN2_{i} a{i}    w1_{i}  w2_{i} vdd 0 NAND2")
            lines.append(f"XN3_{i} b{i}    w1_{i}  w3_{i} vdd 0 NAND2")
            lines.append(f"XN4_{i} w2_{i}  w3_{i}  result{i} vdd 0 NAND2")
    elif op == "NOT_A":
        for i in range(8):
            lines.append(f"XINV{i} a{i} result{i} vdd 0 INV")

    # Load caps + measure
    lines.append("")
    for i in range(8):
        lines.append(f"CL{i} result{i} 0 20fF")

    result_nodes = " ".join([f"V(result{i})" for i in range(8)])
    lines += [
        "",
        ".OP",
        f".PRINT DC {result_nodes}",
        ".END",
        ""
    ]
    return "\n".join(lines)


def write_netlist(filename: str, content: str) -> Path:
    """Write a netlist to the results directory for test execution."""
    path = RESULTS_DIR / filename
    path.write_text(content)
    return path


if __name__ == "__main__":
    print("Generating test netlists...")

    # Generate all 8 full adder combinations
    for a, b, cin in itertools.product([0, 1], repeat=3):
        content = generate_full_adder_testcase(a, b, cin)
        fname = f"fa_a{a}_b{b}_cin{cin}.cir"
        write_netlist(fname, content)

    # Generate a sample of 8-bit adder tests
    sample_cases = [
        (0x00, 0x00, 0), (0xFF, 0x01, 0), (0xAA, 0x55, 0),
        (0x7F, 0x01, 0), (0x80, 0x80, 0), (0x3C, 0x2A, 1),
    ]
    for a, b, cin in sample_cases:
        content = generate_8bit_adder_testcase(a, b, cin)
        fname = f"rca_0x{a:02X}_0x{b:02X}_cin{cin}.cir"
        write_netlist(fname, content)

    # Generate ALU test cases
    for op in ["ADD", "AND", "OR", "XOR", "NOT_A"]:
        content = generate_alu_testcase(0xA5, 0x5A, op)
        write_netlist(f"alu_{op}_0xA5_0x5A.cir", content)

    print(f"Generated netlists in: {RESULTS_DIR}")
    print(f"  - {8} full adder test cases")
    print(f"  - {len(sample_cases)} ripple-carry adder test cases")
    print(f"  - 5 ALU operation test cases")
