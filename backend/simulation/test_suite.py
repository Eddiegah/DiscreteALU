"""
test_suite.py — Milestone 8
Automated test harness: generates netlists for all meaningful input combinations,
runs each through ngspice, checks output against expected values, reports pass/fail.

Tests:
  - All 8 combinations of 1-bit full adder
  - Representative set of 8-bit ripple-carry adder cases (including edge cases)
  - All 5 ALU operations with multiple operand pairs
  - Both adder designs on same inputs (Milestone 11 timing comparison)
"""

import sys
import json
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from generate_netlists import (
    generate_full_adder_testcase,
    generate_8bit_adder_testcase,
    generate_alu_testcase,
    write_netlist,
    RESULTS_DIR
)
from run_simulation import run_ngspice, voltage_to_logic, parse_op_voltages

VDD = 5.0
PASS = "✓ PASS"
FAIL = "✗ FAIL"
SKIP = "⚠ SKIP (ngspice not found)"


class TestSuite:
    def __init__(self):
        self.results = []
        self.pass_count = 0
        self.fail_count = 0
        self.skip_count = 0

    def run_test(self, name: str, netlist_content: str, expected: dict) -> dict:
        """Run a single test and check outputs."""
        # Write netlist
        safe_name = name.replace(" ", "_").replace("/", "_").replace(":", "").replace("=", "").replace(">", "").replace("<", "").replace("?", "").replace("*", "").replace("|", "").replace("\\", "").replace('"', '')
        netlist_path = write_netlist(f"test_{safe_name}.cir", netlist_content)

        # Run simulation
        t0 = time.time()
        result = run_ngspice(netlist_path)
        elapsed = time.time() - t0

        test_result = {
            "name": name,
            "elapsed_s": round(elapsed, 3),
            "ngspice_success": result["success"],
            "error": result.get("error"),
            "expected": expected,
            "actual": {},
            "status": None
        }

        if not result["success"]:
            if "not found" in (result.get("error") or ""):
                test_result["status"] = "SKIP"
                self.skip_count += 1
            else:
                test_result["status"] = "FAIL"
                test_result["reason"] = f"Simulation error: {result['error']}"
                self.fail_count += 1
            self.results.append(test_result)
            return test_result

        # Parse output voltages
        voltages = parse_op_voltages(result)
        actual_bits = [voltage_to_logic(v, VDD) for v in voltages]
        test_result["actual"]["voltages"] = voltages
        test_result["actual"]["bits"] = actual_bits

        # Compare against expected
        passed = True
        if "bits" in expected:
            if actual_bits != expected["bits"]:
                passed = False
                test_result["reason"] = (
                    f"Expected bits {expected['bits']}, got {actual_bits}"
                )
        if "measurements" in expected:
            for k, v_exp in expected["measurements"].items():
                v_act = result["measurements"].get(k)
                if v_act is None:
                    passed = False
                    test_result["reason"] = f"Missing measurement: {k}"
                elif abs(v_act - v_exp) / max(abs(v_exp), 1e-15) > 0.5:
                    passed = False
                    test_result["reason"] = (
                        f"Measurement {k}: expected ~{v_exp:.3e}, got {v_act:.3e}"
                    )

        test_result["status"] = "PASS" if passed else "FAIL"
        if passed:
            self.pass_count += 1
        else:
            self.fail_count += 1

        self.results.append(test_result)
        return test_result

    def print_result(self, r: dict):
        icon = {"PASS": PASS, "FAIL": FAIL, "SKIP": SKIP}.get(r["status"], "?")
        print(f"  {icon}  {r['name']}  ({r['elapsed_s']}s)")
        if r["status"] == "FAIL":
            print(f"         -> {r.get('reason', 'unknown reason')}")
            if r.get("actual"):
                print(f"         -> actual bits: {r['actual'].get('bits')}")

    def summary(self) -> dict:
        return {
            "total": len(self.results),
            "pass": self.pass_count,
            "fail": self.fail_count,
            "skip": self.skip_count,
            "results": self.results
        }


def run_full_adder_tests(suite: TestSuite):
    print("\n─── Milestone 4: 1-bit Full Adder (all 8 combinations) ───")
    for a in range(2):
        for b in range(2):
            for cin in range(2):
                expected_sum = (a + b + cin) % 2
                expected_cout = (a + b + cin) // 2
                netlist = generate_full_adder_testcase(a, b, cin)
                suite.run_test(
                    name=f"FA A={a} B={b} Cin={cin} -> Sum={expected_sum} Cout={expected_cout}",
                    netlist_content=netlist,
                    expected={"bits": [expected_sum, expected_cout]}
                )
                suite.print_result(suite.results[-1])


def run_ripple_carry_tests(suite: TestSuite):
    print("\n─── Milestone 5: 8-bit Ripple-Carry Adder ───")
    test_cases = [
        # (a,    b,    cin, description)
        (0x00, 0x00, 0,   "zero + zero"),
        (0x01, 0x01, 0,   "1 + 1 = 2"),
        (0xFF, 0x00, 0,   "255 + 0 = 255"),
        (0xFF, 0x01, 0,   "255 + 1 = overflow"),
        (0xAA, 0x55, 0,   "0xAA + 0x55 = 0xFF"),
        (0x7F, 0x01, 0,   "0x7F + 1 = 0x80 (sign overflow)"),
        (0x80, 0x80, 0,   "0x80 + 0x80 = overflow"),
        (0x3C, 0x2A, 1,   "0x3C + 0x2A + Cin=1"),
        (0x12, 0x34, 0,   "0x12 + 0x34 = 0x46"),
        (0xF0, 0x0F, 0,   "0xF0 + 0x0F = 0xFF"),
    ]

    for a, b, cin, desc in test_cases:
        expected_result = (a + b + cin) & 0x1FF
        expected_sum = expected_result & 0xFF
        expected_cout = (expected_result >> 8) & 1
        expected_bits = [
            (expected_sum >> i) & 1 for i in range(8)
        ] + [expected_cout]

        netlist = generate_8bit_adder_testcase(a, b, cin)
        suite.run_test(
            name=f"RCA {desc} (0x{a:02X}+0x{b:02X}+{cin}=0x{expected_sum:02X} cout={expected_cout})",
            netlist_content=netlist,
            expected={"bits": expected_bits}
        )
        suite.print_result(suite.results[-1])


def run_alu_tests(suite: TestSuite):
    print("\n─── Milestone 7: Full ALU Operations ───")
    test_cases = [
        # (a,    b,    op,      description)
        (0xA5, 0x5A, "ADD",   "0xA5 + 0x5A = 0xFF"),
        (0x12, 0x34, "ADD",   "0x12 + 0x34 = 0x46"),
        (0xFF, 0x01, "ADD",   "0xFF + 0x01 = overflow"),
        (0xAA, 0x55, "AND",   "0xAA AND 0x55 = 0x00"),
        (0xAA, 0x55, "OR",    "0xAA OR 0x55 = 0xFF"),
        (0xAA, 0x55, "XOR",   "0xAA XOR 0x55 = 0xFF"),
        (0xFF, 0x00, "AND",   "0xFF AND 0x00 = 0x00"),
        (0xFF, 0x00, "OR",    "0xFF OR 0x00 = 0xFF"),
        (0xAA, 0xAA, "XOR",   "0xAA XOR 0xAA = 0x00"),
        (0xFF, 0x00, "NOT_A", "NOT 0xFF = 0x00"),
        (0x00, 0x00, "NOT_A", "NOT 0x00 = 0xFF"),
        (0xA5, 0x00, "NOT_A", "NOT 0xA5 = 0x5A"),
    ]

    for a, b, op, desc in test_cases:
        if op == "ADD":
            raw = (a + b) & 0x1FF
            exp_sum = raw & 0xFF
            exp_cout = (raw >> 8) & 1
            expected_bits = [(exp_sum >> i) & 1 for i in range(8)] + [exp_cout]
        elif op == "AND":
            r = a & b
            expected_bits = [(r >> i) & 1 for i in range(8)]
        elif op == "OR":
            r = a | b
            expected_bits = [(r >> i) & 1 for i in range(8)]
        elif op == "XOR":
            r = a ^ b
            expected_bits = [(r >> i) & 1 for i in range(8)]
        elif op == "NOT_A":
            r = (~a) & 0xFF
            expected_bits = [(r >> i) & 1 for i in range(8)]
        else:
            expected_bits = []

        netlist = generate_alu_testcase(a, b, op)
        suite.run_test(
            name=f"ALU {desc}",
            netlist_content=netlist,
            expected={"bits": expected_bits}
        )
        suite.print_result(suite.results[-1])


def run_all_tests() -> dict:
    """Run the complete test suite and return summary."""
    print("=" * 60)
    print("DiscreteALU — Automated SPICE Test Suite")
    print("=" * 60)

    suite = TestSuite()

    run_full_adder_tests(suite)
    run_ripple_carry_tests(suite)
    run_alu_tests(suite)

    summary = suite.summary()

    print("\n" + "=" * 60)
    print(f"Results: {summary['pass']} passed, {summary['fail']} failed, {summary['skip']} skipped")
    print(f"Total: {summary['total']} tests")
    print("=" * 60)

    # Write JSON results for the API and visualizer
    results_file = RESULTS_DIR / "test_suite_results.json"
    with open(results_file, "w") as f:
        json.dump(summary, f, indent=2, default=str)
    print(f"\nResults written to: {results_file}")

    if summary["fail"] > 0:
        print("\nFailed tests:")
        for r in summary["results"]:
            if r["status"] == "FAIL":
                print(f"  - {r['name']}: {r.get('reason', '')}")

    return summary


if __name__ == "__main__":
    run_all_tests()
