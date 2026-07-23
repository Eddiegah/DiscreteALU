"""
run_simulation.py
Core simulation runner: takes a .cir netlist, runs it through ngspice via subprocess,
parses the output, and returns structured results.

Approach: Direct subprocess call to ngspice CLI — no PySpice dependency.
This is the most reliable approach on Windows and gives us full control over
netlist generation and output parsing.
"""

import subprocess
import re
import os
import sys
import tempfile
from pathlib import Path
from typing import Optional

# ngspice binary — searches PATH, falls back to common Windows install locations
NGSPICE_CANDIDATES = [
    "ngspice",
    r"C:\Program Files\Spice64\bin\ngspice.exe",
    r"C:\Program Files (x86)\Spice64\bin\ngspice.exe",
    r"C:\ngspice\bin\ngspice.exe",
]


def find_ngspice() -> Optional[str]:
    """Find ngspice binary on this system."""
    for candidate in NGSPICE_CANDIDATES:
        try:
            result = subprocess.run(
                [candidate, "-v"],
                capture_output=True, text=True, timeout=5
            )
            if result.returncode == 0 or "ngspice" in result.stdout.lower():
                return candidate
        except (FileNotFoundError, subprocess.TimeoutExpired):
            continue
    return None


def run_ngspice(netlist_path: str | Path, timeout: int = 60) -> dict:
    """
    Run ngspice on a netlist file and return parsed results.

    Returns:
        {
            "success": bool,
            "stdout": str,
            "stderr": str,
            "measurements": {name: value},   # from .MEASURE statements
            "print_data": [[float, ...]],     # from .PRINT statements
            "print_headers": [str],
            "error": str | None
        }
    """
    ngspice = find_ngspice()
    if not ngspice:
        return {
            "success": False,
            "error": "ngspice not found. Please install from https://ngspice.sourceforge.io/download.html and add to PATH",
            "stdout": "", "stderr": "", "measurements": {}, "print_data": [], "print_headers": []
        }

    netlist_path = Path(netlist_path)
    if not netlist_path.exists():
        return {
            "success": False,
            "error": f"Netlist not found: {netlist_path}",
            "stdout": "", "stderr": "", "measurements": {}, "print_data": [], "print_headers": []
        }

    # Use a temp output file for raw data
    with tempfile.TemporaryDirectory() as tmpdir:
        # ngspice batch mode: -b flag runs without interactive shell
        cmd = [ngspice, "-b", str(netlist_path)]

        try:
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=timeout,
                cwd=str(netlist_path.parent)
            )
            stdout = result.stdout
            stderr = result.stderr

            # Check for error indicators
            error = None
            if result.returncode != 0:
                error = f"ngspice exited with code {result.returncode}"
            elif "error" in stderr.lower() and "warning" not in stderr.lower():
                error = f"ngspice error: {stderr[:500]}"

            return {
                "success": error is None,
                "stdout": stdout,
                "stderr": stderr,
                "measurements": parse_measurements(stdout),
                "print_data": parse_print_output(stdout),
                "print_headers": parse_print_headers(stdout),
                "error": error
            }

        except subprocess.TimeoutExpired:
            return {
                "success": False,
                "error": f"ngspice timed out after {timeout}s",
                "stdout": "", "stderr": "", "measurements": {}, "print_data": [], "print_headers": []
            }
        except Exception as e:
            return {
                "success": False,
                "error": str(e),
                "stdout": "", "stderr": "", "measurements": {}, "print_data": [], "print_headers": []
            }


def parse_measurements(output: str) -> dict:
    """
    Parse .MEASURE results from ngspice output.
    Format: "measure_name = value  from=x  to=y"
    or:     "measure_name = value"
    """
    measurements = {}
    # Match lines like: tpd_ripple = 1.234e-09 from=2.00e-09 to=3.234e-09
    pattern = re.compile(
        r'^\s*(\w+)\s*=\s*([+-]?\d+\.?\d*[eE][+-]?\d+|[+-]?\d+\.?\d*)',
        re.MULTILINE
    )
    for match in pattern.finditer(output):
        name = match.group(1).lower()
        try:
            value = float(match.group(2))
            measurements[name] = value
        except ValueError:
            pass
    return measurements


def parse_print_headers(output: str) -> list[str]:
    """Extract column headers from .PRINT output."""
    # ngspice prints headers before data table
    for line in output.split("\n"):
        line = line.strip()
        # Headers look like: "Index  v(a)  v(b)  v(sum)" etc.
        if line.lower().startswith("index") or (
            line.startswith("v(") or "v(" in line.lower()
        ):
            if not any(c.isdigit() for c in line.split()[0]):
                return line.split()
    return []


def parse_print_output(output: str) -> list[list[float]]:
    """
    Parse tabular data from ngspice .PRINT output.
    Returns list of rows, each row is a list of floats.
    """
    rows = []
    in_data = False
    for line in output.split("\n"):
        line = line.strip()
        if not line:
            continue
        # Data rows start with an index number
        parts = line.split()
        if len(parts) >= 2:
            try:
                # First column is index (int or float)
                float(parts[0])
                # Remaining columns are values
                row = [float(p) for p in parts[1:]]
                rows.append(row)
            except ValueError:
                pass
    return rows


def voltage_to_logic(v: float, vdd: float = 5.0, threshold: float = 0.5) -> int:
    """Convert analog voltage to digital logic level."""
    return 1 if v > vdd * threshold else 0


def parse_op_voltages(result: dict) -> list[float]:
    """
    For .OP (DC operating point) runs, extract the printed node voltages.
    Returns list of voltages in print order.
    """
    if not result["print_data"]:
        return []
    # .OP produces a single-row table
    return result["print_data"][0] if result["print_data"] else []


if __name__ == "__main__":
    # Quick test: run the mosfet_switch netlist
    netlists_dir = Path(__file__).parent.parent / "netlists"
    test_netlist = netlists_dir / "mosfet_switch.cir"

    print(f"Testing ngspice with: {test_netlist}")
    result = run_ngspice(test_netlist)

    if result["success"]:
        print("✓ ngspice simulation successful")
        if result["measurements"]:
            print("Measurements:", result["measurements"])
        if result["print_data"]:
            print(f"Data rows: {len(result['print_data'])}")
            print(f"First row: {result['print_data'][0]}")
    else:
        print(f"✗ Simulation failed: {result['error']}")
        if result["stderr"]:
            print("Stderr:", result["stderr"][:300])
