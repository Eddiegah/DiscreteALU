'use client'

import { useState, useCallback } from 'react'
import { useALUStore } from '../lib/store'
import { api } from '../lib/api'
import type { FaultType } from '../lib/types'

const GATE_NAMES = ['XN1', 'XN2', 'XN3', 'XN4', 'XN5', 'XN6', 'XN7', 'XN8', 'XN9']
const GATE_FUNCTIONS: Record<string, string> = {
  XN1: 'NAND(A,B) — generate',
  XN2: 'NAND(A,w1)',
  XN3: 'NAND(B,w1)',
  XN4: 'XOR stage — NAND(w2,w3)',
  XN5: 'NAND(XOR,Cin) — propagate',
  XN6: 'NAND(w4,w5)',
  XN7: 'NAND(Cin,w5)',
  XN8: 'NAND(w6,w7) — SUM output',
  XN9: 'NAND(w1,w5) — CARRY output',
}

export default function FaultModePanel() {
  const {
    operandA, operandB, mode, setMode,
    faultTrace, setFaultTrace,
    activeFault, setActiveFault, clearFault,
    setLoading, setError, isLoading,
    setIsAnimating, setAnimationProgress,
  } = useALUStore()

  const [selectedStage, setSelectedStage] = useState(3)
  const [selectedGate, setSelectedGate] = useState('XN9')
  const [selectedFaultType, setSelectedFaultType] = useState<FaultType>('stuck_at_0')
  const [isOpen, setIsOpen] = useState(false)

  const handleInjectFault = useCallback(async () => {
    setError(null)
    setLoading(true)
    setAnimationProgress(0)
    setMode('fault')

    try {
      const result = await api.simulateFault(
        operandA, operandB,
        selectedStage, selectedGate, selectedFaultType
      )
      setFaultTrace(result)
      setActiveFault({
        stage: selectedStage,
        gate: selectedGate,
        type: selectedFaultType,
        id: `XFA${selectedStage}.${selectedGate}_${selectedFaultType}`,
        description: `${selectedGate} in stage ${selectedStage}: ${selectedFaultType.replace('_', '-')}`
      })
      setIsAnimating(true)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Fault simulation failed')
    } finally {
      setLoading(false)
    }
  }, [operandA, operandB, selectedStage, selectedGate, selectedFaultType])

  const handleRepair = () => {
    clearFault()
    setMode('normal')
    setIsOpen(false)
  }

  const diff = faultTrace?.fault_analysis

  return (
    <>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`px-3 py-1.5 text-xs font-mono rounded-lg border transition-all ${
          mode === 'fault'
            ? 'bg-red-600/20 text-red-300 border-red-500/40'
            : 'bg-slate-800/60 text-slate-400 border-slate-700/40 hover:border-slate-600/60'
        }`}
        aria-expanded={isOpen}
        aria-label="Open fault injection panel"
      >
        ⚠ FAULT MODE
      </button>

      {isOpen && (
        <div className="absolute left-4 bottom-24 w-72 bg-slate-900/98 border border-red-800/30 rounded-xl backdrop-blur-sm shadow-2xl shadow-black/50 z-30">
          <div className="p-3 border-b border-slate-700/40 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-red-300">Fault Injection</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">
                Real stuck-at fault — standard ATPG model
              </p>
            </div>
            <button onClick={() => setIsOpen(false)} className="text-slate-500 hover:text-slate-300" aria-label="Close fault panel">×</button>
          </div>

          <div className="p-3 space-y-3">
            {/* Stage selector */}
            <div className="space-y-1">
              <span className="text-[10px] text-slate-400 font-mono">ADDER STAGE (0-7)</span>
              <div className="grid grid-cols-8 gap-0.5">
                {Array.from({ length: 8 }, (_, i) => (
                  <button
                    key={i}
                    onClick={() => setSelectedStage(i)}
                    className={`py-1 text-[10px] font-mono rounded transition-all ${
                      selectedStage === i
                        ? 'bg-red-600/30 text-red-300'
                        : 'bg-slate-800/60 text-slate-500 hover:text-slate-400'
                    }`}
                    aria-pressed={selectedStage === i}
                    aria-label={`Select stage ${i}`}
                  >
                    {i}
                  </button>
                ))}
              </div>
            </div>

            {/* Gate selector */}
            <div className="space-y-1">
              <span className="text-[10px] text-slate-400 font-mono">GATE</span>
              <div className="grid grid-cols-3 gap-0.5">
                {GATE_NAMES.map((g) => (
                  <button
                    key={g}
                    onClick={() => setSelectedGate(g)}
                    className={`py-1 px-1.5 text-[10px] font-mono rounded transition-all ${
                      selectedGate === g
                        ? 'bg-red-600/30 text-red-300 border border-red-500/30'
                        : 'bg-slate-800/60 text-slate-500 border border-transparent hover:border-slate-700/60'
                    }`}
                    aria-pressed={selectedGate === g}
                    aria-label={`Select gate ${g}`}
                    title={GATE_FUNCTIONS[g]}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <p className="text-[9px] text-slate-500">{GATE_FUNCTIONS[selectedGate]}</p>
            </div>

            {/* Fault type */}
            <div className="space-y-1">
              <span className="text-[10px] text-slate-400 font-mono">FAULT TYPE</span>
              <div className="grid grid-cols-2 gap-1">
                {(['stuck_at_0', 'stuck_at_1'] as FaultType[]).map((ft) => (
                  <button
                    key={ft}
                    onClick={() => setSelectedFaultType(ft)}
                    className={`py-1.5 px-2 text-[10px] font-mono rounded transition-all ${
                      selectedFaultType === ft
                        ? 'bg-red-600/30 text-red-300 border border-red-500/30'
                        : 'bg-slate-800/60 text-slate-500 border border-transparent hover:border-slate-700/60'
                    }`}
                    aria-pressed={selectedFaultType === ft}
                  >
                    {ft === 'stuck_at_0' ? 'Stuck-at-0 (SA0)' : 'Stuck-at-1 (SA1)'}
                  </button>
                ))}
              </div>
            </div>

            {/* Action buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={handleInjectFault}
                disabled={isLoading}
                className="py-2 text-xs font-semibold bg-red-600/70 hover:bg-red-500/80 text-white rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                aria-busy={isLoading}
              >
                {isLoading ? '…' : '⚡ Inject'}
              </button>
              <button
                onClick={handleRepair}
                className="py-2 text-xs font-semibold bg-slate-700/60 hover:bg-slate-600/70 text-slate-300 rounded-lg transition-all"
                aria-label="Repair fault and restore circuit"
              >
                🔧 Repair
              </button>
            </div>

            {/* Fault result */}
            {diff && (
              <div className={`p-2.5 rounded-lg border ${
                diff.result_differs
                  ? 'bg-red-900/20 border-red-700/30'
                  : 'bg-green-900/20 border-green-700/30'
              }`}>
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-400">Normal:</span>
                  <span className="text-slate-300">
                    0x{diff.normal_result.toString(16).toUpperCase().padStart(2, '0')}
                    ({diff.normal_result})
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs font-mono mt-0.5">
                  <span className="text-slate-400">Faulted:</span>
                  <span className={diff.result_differs ? 'text-red-400' : 'text-green-400'}>
                    0x{diff.faulted_result.toString(16).toUpperCase().padStart(2, '0')}
                    ({diff.faulted_result})
                  </span>
                </div>
                <p className={`text-[9px] mt-1.5 ${diff.result_differs ? 'text-red-400' : 'text-green-400'}`}>
                  {diff.result_differs
                    ? `✗ FAULT DETECTED — wrong result (affected stages: ${diff.affected_stages.join(', ')})`
                    : '✓ Fault transparent for this input — try different operands'}
                </p>
                {diff.result_differs && (
                  <p className="text-[9px] text-slate-500 mt-1">
                    Red glow = fault source, orange = fault propagation
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
