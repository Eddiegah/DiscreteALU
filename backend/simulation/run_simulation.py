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
# ngspice_con is the console (non-GUI) version — better for batch/subprocess use on Windows
NGSPICE_CANDIDATES = [
    r"C:\Users\gahed\choco\lib\ngspice\tools\Spice64\bin\ngspice_con.exe",
    r"C:\Users\gahed\choco\lib\ngspice\tools\Spice64\bin\ngspice.exe",
    "ngspice_con",
    "ngspice",
    r"C:\Program Files\Spice64\bin\ngspice_con.exe",
    r"C:\Program Files\Spice64\bin\ngspice.exe",
    r"C:\Program Files (x86)\Spice64\bin\ngspice.exe",
    r"C:\ngspice\bin\ngspice.exe",
]


def find_ngspice() -> Optional[str]:
    """Find ngspice binary on this system."""
    import os
    # Also check choco bin shim
    choco_bin = os.path.expandvars(r"%USERPROFILE%\choco\lib\ngspice\tools\Spice64\bin\ngspice_con.exe")
    if os.path.exists(choco_bin):
        return choco_bin

    for candidate in NGSPICE_CANDIDATES:
        if os.path.exists(candidate):
            return candidate
        try:
            # Quick version check using file-based output to avoid pipe issues on Windows
            import tempfile
            with tempfile.NamedTemporaryFile(suffix='.txt', delete=False) as tf:
                tmp = tf.name
            result = subprocess.run(
                [candidate, "-b", "-o", tmp],
                capture_output=True, text=True, timeout=5,
                creationflags=subprocess.CREATE_NO_WINDOW if hasattr(subprocess, 'CREATE_NO_WINDOW') else 0
            )
            if os.path.exists(tmp):
                os.unlink(tmp)
            return candidate
        except (FileNotFoundError, subprocess.TimeoutExpired, OSError):
            continue
    return None


def run_ngspice(netlist_path: str | Path, timeout: int = 60) -> dict:
    """
    Run ngspice on a netlist file and return parsed results.
    Uses -o file output (more reliable than pipe capture on Windows).
    """
    ngspice = find_ngspice()
    if not ngspice:
        return {
            "success": False,
            "error": "ngspice not found. Install via: choco install ngspice  OR  https://ngspice.sourceforge.io/download.html",
            "stdout": "", "stderr": "", "measurements": {}, "print_data": [], "print_headers": []
        }

    netlist_path = Path(netlist_path)
    if not netlist_path.exists():
        return {
            "success": False,
            "error": f"Netlist not found: {netlist_path}",
            "stdout": "", "stderr": "", "measurements": {}, "print_data": [], "print_headers": []
        }

    import tempfile, os
    with tempfile.NamedTemporaryFile(suffix='.txt', delete=False, dir=str(netlist_path.parent)) as tf:
        out_file = tf.name

    try:
        # -b = batch mode, -o = output file (avoids Windows pipe buffering issues)
        NO_WINDOW = 0x08000000  # CREATE_NO_WINDOW flag
        cmd = [str(ngspice), "-b", "-o", out_file, str(netlist_path)]

        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            cwd=str(netlist_path.parent),
            creationflags=NO_WINDOW
        )
        try:
            _, stderr_bytes = proc.communicate(timeout=timeout)
            stderr = stderr_bytes.decode('utf-8', errors='replace')
            returncode = proc.returncode
        except subprocess.TimeoutExpired:
            proc.kill()
            return {
                "success": False,
                "error": f"ngspice timed out after {timeout}s",
                "stdout": "", "stderr": "", "measurements": {}, "print_data": [], "print_headers": []
            }

        # Read the output file
        stdout = ""
        if os.path.exists(out_file):
            with open(out_file, 'r', errors='replace') as f:
                stdout = f.read()
            os.unlink(out_file)

        # Combine stdout and stderr for parsing
        full_output = stdout + "\n" + stderr

        # Determine success
        error = None
        if returncode != 0 and returncode != 1:  # ngspice exits 1 on some warnings
            error = f"ngspice exited with code {returncode}"
        fatal_errors = ["fatal error", "syntax error", "unknown device"]
        if any(e in full_output.lower() for e in fatal_errors):
            error = f"ngspice circuit error: {stderr[:300]}"

        return {
            "success": error is None,
            "stdout": stdout,
            "stderr": stderr,
            "measurements": parse_measurements(full_output),
            "print_data": parse_print_output(full_output),
            "print_headers": parse_print_headers(full_output),
            "error": error
        }

    except Exception as e:
        if os.path.exists(out_file):
            try:
                os.unlink(out_file)
            except Exception:
                pass
        return {
            "success": False,
            "error": str(e),
            "stdout": "", "stderr": "", "measurements": {}, "print_data": [], "print_headers": []
        }


def parse_measurements(output: str) -> dict:
    """
    Parse .MEASURE results from ngspice output.
    ngspice outputs: tpd_ripple = 1.234e-09 targ=... trig=...
    or for .OP:      b   2.500000e+00
    """
    measurements = {}
    # .MEASURE results: "name = value"
    pattern = re.compile(
        r'^\s*(\w+)\s*=\s*([+-]?\d+\.?\d*[eE][+-]?\d+|[+-]?\d+\.?\d+)',
        re.MULTILINE | re.IGNORECASE
    )
    for match in pattern.finditer(output):
        name = match.group(1).lower()
        if name in ('index', 'no', 'sweep'):
            continue
        try:
            value = float(match.group(2))
            measurements[name] = value
        except ValueError:
            pass

    # .OP node voltages: "  nodename   voltage"
    op_pattern = re.compile(
        r'^\s+(\w[\w#]*)\s+([+-]?\d+\.?\d*[eE][+-]?\d+|[+-]?\d+\.?\d+)\s*$',
        re.MULTILINE
    )
    for match in op_pattern.finditer(output):
        name = match.group(1).lower()
        if name in ('voltage', 'node', 'source', 'current', 'device', 'model'):
            continue
        try:
            value = float(match.group(2))
            measurements[f"v_{name}"] = value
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
    For .OP (DC operating point) runs, extract node voltages from output.
    Handles both 1-bit FA (fa_sum, fa_cout) and 8-bit adder (sum0..sum7, cout7).
    """
    output = result.get("stdout", "") + "\n" + result.get("stderr", "")

    node_voltages = {}
    # Match node voltage lines from ngspice .OP output
    op_pattern = re.compile(
        r'^\s+([\w#]+)\s+([+-]?\d+\.?\d*[eE][+-]?\d+)',
        re.MULTILINE | re.IGNORECASE
    )
    skip_words = {'voltage', 'node', 'source', 'current', 'device', 'model',
                  'resistance', 'index', 'no', 'sweep', 'temp', 'tnom'}
    for match in op_pattern.finditer(output):
        node = match.group(1).lower()
        if node in skip_words:
            continue
        try:
            node_voltages[node] = float(match.group(2))
        except ValueError:
            pass

    if not node_voltages:
        # Fall back to print_data rows
        return result["print_data"][0] if result.get("print_data") else []

    # 1-bit FA: return [fa_sum, fa_cout]
    if 'fa_sum' in node_voltages or 'fa_cout' in node_voltages:
        return [
            node_voltages.get('fa_sum', 0.0),
            node_voltages.get('fa_cout', 0.0)
        ]

    # 8-bit adder/ALU: return sum0..sum7 + cout7 (or result0..result7)
    voltages = []
    for i in range(8):
        for prefix in ("sum", "result"):
            key = f"{prefix}{i}"
            if key in node_voltages:
                voltages.append(node_voltages[key])
                break
        else:
            voltages.append(0.0)

    for key in ("cout7", "fa_cout"):
        if key in node_voltages:
            voltages.append(node_voltages[key])
            break

    return voltages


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
