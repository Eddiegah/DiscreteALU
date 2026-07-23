import { create } from 'zustand'
import type {
  SimulationTrace,
  FaultTraceResult,
  TimingReport,
  SiliconContext,
  ChainResult,
  RaceModeResult,
  AppMode,
  Operation,
  Design,
  FaultType,
  FaultInfo,
} from './types'

interface ALUState {
  // Inputs
  operandA: number
  operandB: number
  operation: Operation
  design: Design

  // Mode
  mode: AppMode

  // Simulation results
  trace: SimulationTrace | null
  faultTrace: FaultTraceResult | null
  timingReport: TimingReport | null
  siliconCtx: SiliconContext | null
  chainResult: ChainResult | null
  raceModeResult: RaceModeResult | null

  // UI state
  isLoading: boolean
  error: string | null
  showIntro: boolean
  showSiliconPanel: boolean
  showCriticalPath: boolean
  activeFault: FaultInfo | null

  // Chained ops builder
  chainSteps: Array<{ operand_b: number; operation: Operation }>

  // Animation playback
  animationProgress: number  // 0-1
  isAnimating: boolean

  // Actions
  setOperandA: (v: number) => void
  setOperandB: (v: number) => void
  setOperation: (op: Operation) => void
  setDesign: (d: Design) => void
  setMode: (m: AppMode) => void
  setTrace: (t: SimulationTrace | null) => void
  setFaultTrace: (t: FaultTraceResult | null) => void
  setTimingReport: (r: TimingReport | null) => void
  setSiliconCtx: (c: SiliconContext | null) => void
  setChainResult: (r: ChainResult | null) => void
  setRaceModeResult: (r: RaceModeResult | null) => void
  setLoading: (v: boolean) => void
  setError: (e: string | null) => void
  dismissIntro: () => void
  toggleSiliconPanel: () => void
  toggleCriticalPath: () => void
  setActiveFault: (f: FaultInfo | null) => void
  clearFault: () => void
  addChainStep: (step: { operand_b: number; operation: Operation }) => void
  removeChainStep: (index: number) => void
  clearChain: () => void
  setAnimationProgress: (v: number) => void
  setIsAnimating: (v: boolean) => void
}

export const useALUStore = create<ALUState>((set) => ({
  operandA: 0xA5,
  operandB: 0x5A,
  operation: 'ADD',
  design: 'ripple_carry',

  mode: 'normal',

  trace: null,
  faultTrace: null,
  timingReport: null,
  siliconCtx: null,
  chainResult: null,
  raceModeResult: null,

  isLoading: false,
  error: null,
  showIntro: true,
  showSiliconPanel: false,
  showCriticalPath: false,
  activeFault: null,

  chainSteps: [],

  animationProgress: 0,
  isAnimating: false,

  setOperandA: (v) => set({ operandA: v }),
  setOperandB: (v) => set({ operandB: v }),
  setOperation: (op) => set({ operation: op }),
  setDesign: (d) => set({ design: d }),
  setMode: (m) => set({ mode: m }),
  setTrace: (t) => set({ trace: t }),
  setFaultTrace: (t) => set({ faultTrace: t }),
  setTimingReport: (r) => set({ timingReport: r }),
  setSiliconCtx: (c) => set({ siliconCtx: c }),
  setChainResult: (r) => set({ chainResult: r }),
  setRaceModeResult: (r) => set({ raceModeResult: r }),
  setLoading: (v) => set({ isLoading: v }),
  setError: (e) => set({ error: e }),
  dismissIntro: () => set({ showIntro: false }),
  toggleSiliconPanel: () => set((s) => ({ showSiliconPanel: !s.showSiliconPanel })),
  toggleCriticalPath: () => set((s) => ({ showCriticalPath: !s.showCriticalPath })),
  setActiveFault: (f) => set({ activeFault: f }),
  clearFault: () => set({ activeFault: null, faultTrace: null }),
  addChainStep: (step) => set((s) => ({ chainSteps: [...s.chainSteps, step] })),
  removeChainStep: (i) => set((s) => ({
    chainSteps: s.chainSteps.filter((_, idx) => idx !== i),
  })),
  clearChain: () => set({ chainSteps: [], chainResult: null }),
  setAnimationProgress: (v) => set({ animationProgress: v }),
  setIsAnimating: (v) => set({ isAnimating: v }),
}))
