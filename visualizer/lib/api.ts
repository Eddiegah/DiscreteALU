import type {
  SimulationTrace,
  FaultTraceResult,
  TimingReport,
  SiliconContext,
  ChainResult,
  RaceModeResult,
  Operation,
  Design,
  FaultType,
  ChainStep,
} from './types'

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

async function apiFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(error.detail || `API error ${res.status}`)
  }
  return res.json()
}

export const api = {
  simulate: (
    operand_a: number,
    operand_b: number,
    operation: Operation,
    design: Design = 'ripple_carry'
  ): Promise<SimulationTrace> =>
    apiFetch('/simulate', {
      method: 'POST',
      body: JSON.stringify({ operand_a, operand_b, operation, design }),
    }),

  simulateFault: (
    operand_a: number,
    operand_b: number,
    fault_stage: number,
    fault_gate: string,
    fault_type: FaultType
  ): Promise<FaultTraceResult> =>
    apiFetch('/simulate/fault', {
      method: 'POST',
      body: JSON.stringify({
        operand_a,
        operand_b,
        fault_stage,
        fault_gate,
        fault_type,
      }),
    }),

  timing: (): Promise<TimingReport> => apiFetch('/timing'),

  siliconContext: (): Promise<SiliconContext> => apiFetch('/silicon-context'),

  chain: (
    initial_a: number,
    steps: Array<{ operand_b: number; operation: Operation }>
  ): Promise<ChainResult> =>
    apiFetch('/chain', {
      method: 'POST',
      body: JSON.stringify({ initial_a, steps }),
    }),

  raceMode: (): Promise<RaceModeResult> => apiFetch('/race-mode'),

  health: (): Promise<{ status: string }> => apiFetch('/health'),
}
