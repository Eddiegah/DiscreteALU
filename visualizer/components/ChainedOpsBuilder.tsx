'use client'

import { useState, useCallback } from 'react'
import { useALUStore } from '../lib/store'
import { api } from '../lib/api'
import type { Operation } from '../lib/types'

const OPS: Operation[] = ['ADD', 'AND', 'OR', 'XOR', 'NOT_A']

export default function ChainedOpsBuilder() {
  const {
    operandA,
    chainSteps, addChainStep, removeChainStep, clearChain,
    chainResult, setChainResult,
    setMode, mode,
    setError, isLoading, setLoading,
    setTrace, setIsAnimating, setAnimationProgress,
  } = useALUStore()

  const [isOpen, setIsOpen] = useState(false)
  const [stepB, setStepB] = useState(0)
  const [stepOp, setStepOp] = useState<Operation>('ADD')
  const [isRunning, setIsRunning] = useState(false)
  const [currentStep, setCurrentStep] = useState<number | null>(null)

  const handleAddStep = () => {
    addChainStep({ operand_b: stepB, operation: stepOp })
  }

  const handleRun = useCallback(async () => {
    if (chainSteps.length === 0) return
    setIsRunning(true)
    setError(null)
    setMode('chain')

    try {
      const result = await api.chain(operandA, chainSteps)
      setChainResult(result)

      // Animate each step sequentially
      for (let i = 0; i < result.steps.length; i++) {
        setCurrentStep(i)
        setTrace(result.steps[i].trace)
        setAnimationProgress(0)
        setIsAnimating(true)
        // Wait for animation to complete (approximate)
        await new Promise((r) => setTimeout(r, 1800))
      }
      setCurrentStep(null)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Chain execution failed')
    } finally {
      setIsRunning(false)
    }
  }, [operandA, chainSteps])

  return (
    <>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`px-3 py-1.5 text-xs font-mono rounded-lg border transition-all ${
          mode === 'chain'
            ? 'bg-green-600/20 text-green-300 border-green-500/40'
            : 'bg-slate-800/60 text-slate-400 border-slate-700/40 hover:border-slate-600/60'
        }`}
        aria-expanded={isOpen}
        aria-label="Open chained operations builder"
      >
        ⛓ CHAIN OPS
      </button>

      {isOpen && (
        <div className="absolute right-4 bottom-24 w-72 bg-slate-900/98 border border-green-800/30 rounded-xl backdrop-blur-sm shadow-2xl shadow-black/50 z-30">
          <div className="p-3 border-b border-slate-700/40 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-green-300">Chained Operations</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">
                Result from each step feeds next as operand A
              </p>
            </div>
            <button onClick={() => setIsOpen(false)} className="text-slate-500 hover:text-slate-300" aria-label="Close chain panel">×</button>
          </div>

          <div className="p-3 space-y-3">
            <div className="p-2 bg-slate-800/40 rounded-lg">
              <p className="text-[10px] text-slate-400">
                Start: A = 0x{operandA.toString(16).toUpperCase().padStart(2, '0')} (from control panel)
              </p>
            </div>

            {/* Step builder */}
            <div className="space-y-2">
              <span className="text-[10px] text-slate-400 font-mono">ADD STEP</span>
              <div className="flex gap-1.5">
                <div className="flex-1 space-y-0.5">
                  <span className="text-[9px] text-slate-500">Op B (0-255)</span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={stepB}
                    onChange={(e) => setStepB(Math.min(255, Math.max(0, parseInt(e.target.value) || 0)))}
                    className="w-full bg-slate-800 border border-slate-700/60 text-slate-300 text-xs font-mono px-2 py-1 rounded"
                    aria-label="Step operand B value"
                  />
                </div>
                <div className="flex-1 space-y-0.5">
                  <span className="text-[9px] text-slate-500">Operation</span>
                  <select
                    value={stepOp}
                    onChange={(e) => setStepOp(e.target.value as Operation)}
                    className="w-full bg-slate-800 border border-slate-700/60 text-slate-300 text-xs font-mono px-2 py-1 rounded"
                    aria-label="Step operation"
                  >
                    {OPS.map((op) => (
                      <option key={op} value={op}>{op}</option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                onClick={handleAddStep}
                disabled={chainSteps.length >= 8}
                className="w-full py-1.5 text-xs font-mono bg-green-700/40 hover:bg-green-600/50 text-green-300 rounded transition-all disabled:opacity-40"
                aria-label="Add this step to the chain"
              >
                + Add Step
              </button>
            </div>

            {/* Steps list */}
            {chainSteps.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-400 font-mono">CHAIN ({chainSteps.length} steps)</span>
                  <button
                    onClick={clearChain}
                    className="text-[9px] text-slate-600 hover:text-slate-400 transition-colors"
                    aria-label="Clear all steps"
                  >
                    clear
                  </button>
                </div>
                {chainSteps.map((step, i) => (
                  <div
                    key={i}
                    className={`flex items-center justify-between p-2 rounded text-xs font-mono transition-all ${
                      currentStep === i
                        ? 'bg-green-700/30 border border-green-600/40 text-green-300'
                        : chainResult?.steps[i]
                        ? 'bg-slate-800/60 text-slate-400'
                        : 'bg-slate-800/40 text-slate-500'
                    }`}
                  >
                    <span>{i + 1}. {step.operation} + 0x{step.operand_b.toString(16).toUpperCase().padStart(2, '0')}</span>
                    <div className="flex items-center gap-2">
                      {chainResult?.steps[i] && (
                        <span className="text-green-400">
                          = 0x{chainResult.steps[i].result.toString(16).toUpperCase().padStart(2, '0')}
                        </span>
                      )}
                      <button
                        onClick={() => removeChainStep(i)}
                        className="text-slate-600 hover:text-red-400 transition-colors text-xs"
                        aria-label={`Remove step ${i + 1}`}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Run */}
            <button
              onClick={handleRun}
              disabled={isRunning || chainSteps.length === 0}
              className="w-full py-2 text-xs font-semibold bg-green-600/70 hover:bg-green-500/80 text-white rounded-lg transition-all disabled:opacity-50"
              aria-busy={isRunning}
            >
              {isRunning
                ? `Step ${(currentStep ?? 0) + 1}/${chainSteps.length}…`
                : '▶  Execute Chain'}
            </button>

            {/* Final result */}
            {chainResult && !isRunning && (
              <div className="p-2.5 bg-slate-800/60 rounded-lg text-center">
                <p className="text-[10px] text-slate-500">Final Result</p>
                <p className="text-lg font-bold text-green-400 font-mono">
                  {chainResult.final_result_hex}
                </p>
                <p className="text-xs text-slate-400">({chainResult.final_result})</p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
