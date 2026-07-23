// Core types mirroring the Python trace format from export_trace.py

export type Operation = 'ADD' | 'AND' | 'OR' | 'XOR' | 'NOT_A'
export type Design = 'ripple_carry' | 'carry_lookahead'
export type FaultType = 'stuck_at_0' | 'stuck_at_1'

export interface Transistor {
  id: string
  type: 'PMOS' | 'NMOS'
  conducting: boolean
  Vgs: number
  Vds: number
}

export interface Gate {
  id: string
  type: 'NAND2' | 'INV' | 'NAND3' | 'NAND4' | 'XOR2'
  inputs: Record<string, number>
  output: number
  active: boolean
  delay_ns: number
  cumulative_delay_ns: number
  transistors: Transistor[]
  faulted?: boolean
  fault_type?: FaultType
  fault_propagated?: boolean
}

export interface Stage {
  stage_id: number
  type: string
  inputs: Record<string, number>
  outputs: Record<string, number>
  gates: Gate[]
  stage_delay_ns: number
  carry_delay_ns?: number
  fault_affected?: boolean
  node_values?: Record<string, number>
}

export interface NodeEvent {
  node: string
  time_ns: number
  value: number
  rising: boolean
}

export interface SimulationTrace {
  operation: Operation
  operand_a: number
  operand_b: number
  operand_a_hex: string
  operand_b_hex: string
  result: number
  result_hex: string
  result_bits: number[]
  overflow: number
  design: Design
  total_delay_ns: number
  transistor_count: number
  stages: Stage[]
  critical_path: string[]
  node_timeline: NodeEvent[]
  fault: FaultInfo | null
  is_faulted: boolean
}

export interface FaultInfo {
  stage: number
  gate: string
  type: FaultType
  id: string
  description?: string
}

export interface FaultDiff {
  fault: FaultInfo
  normal_result: number
  faulted_result: number
  result_differs: boolean
  affected_stages: number[]
  first_affected_gate: string | null
  propagation_path: Array<{
    gate: string
    normal_output: number
    faulted_output: number
    is_fault_source: boolean
    fault_propagated: boolean
  }>
}

export interface FaultTraceResult {
  normal_trace: SimulationTrace
  faulted_trace: SimulationTrace
  fault_analysis: FaultDiff
}

export interface CriticalGate {
  gate_id: string
  stage: number
  gate: string
  function: string
  delay_ns: number
  cumulative_ns: number
  on_critical_path: boolean
}

export interface TimingAnalysis {
  design: Design
  n_bits: number
  total_gate_count: number
  transistor_count: number
  critical_path_gate_count?: number
  total_delay_ns?: number
  critical_path_delay_ns?: number
  measured_delay_ns: number | null
  f_max_mhz: number
  per_gate_delay_ns?: number
  critical_gates?: CriticalGate[]
  bottleneck_explanation?: string
  real_cpu_lesson?: string
  why_faster?: string
}

export interface TimingReport {
  comparison: {
    ripple_carry_delay_ns: number
    carry_lookahead_delay_ns: number
    speedup_factor: number
    ripple_f_max_mhz: number
    cla_f_max_mhz: number
    ripple_transistors: number
    cla_transistors: number
    transistor_overhead_pct: number
  }
  ripple_carry: TimingAnalysis
  carry_lookahead: TimingAnalysis
  key_insight: string
  silicon_context: SiliconContext
}

export interface SiliconRef {
  name: string
  year: number
  transistors: number
  note: string
  source: string
}

export interface SiliconContext {
  this_design: {
    name: string
    transistor_count: number
    count_source: string
    breakdown: Record<string, number>
  }
  historical_references: SiliconRef[]
  context_note: string
}

export interface ChainStep {
  step: number
  operation: Operation
  operand_a: number
  operand_b: number
  result: number
  result_hex: string
  overflow: number
  trace: SimulationTrace
}

export interface ChainResult {
  initial_a: number
  steps: ChainStep[]
  final_result: number
  final_result_hex: string
}

export interface RaceModeResult {
  description: string
  operand_a: number
  operand_b: number
  ripple_carry: {
    trace: SimulationTrace
    total_delay_ns: number
    f_max_mhz: number | null
  }
  carry_lookahead: {
    trace: SimulationTrace
    total_delay_ns: number
    f_max_mhz: number | null
  }
  speedup: number | null
  timing_source: string
}

// UI state
export type AppMode = 'normal' | 'fault' | 'race' | 'chain' | 'critical_path'
