'use client'

import { useState, useCallback } from 'react'
import { useALUStore } from '../lib/store'
import { api } from '../lib/api'

export default function RaceModeView() {
  const {
    operandA, operandB,
    raceModeResult, setRaceModeResult,
    setMode, mode,
    setLoading, setError, isLoading,
    setTrace, setIsAnimating, setAnimationProgress,
    setDesign,
  } = useALUStore()

  const [isOpen, setIsOpen] = useState(false)
  const [isRunning, setIsRunning] = useState(false)

  const handleRaceMode = useCallback(async () => {
    setIsRunning(true)
    setError(null)

    try {
      // Fetch both designs in parallel
      const [rippleTrace, claTrace, raceSummary] = await Promise.all([
        api.simulate(operandA, operandB, 'ADD', 'ripple_carry'),
        api.simulate(operandA, operandB, 'ADD', 'carry_lookahead'),
        api.raceMode(),
      ])

      setRaceModeResult({
        ...raceSummary,
        ripple_carry: {
          ...raceSummary.ripple_carry,
          trace: rippleTrace,
          total_delay_ns: rippleTrace.total_delay_ns,
        },
        carry_lookahead: {
          ...raceSummary.carry_lookahead,
          trace: claTrace,
          total_delay_ns: claTrace.total_delay_ns,
        },
      })

      // Show ripple-carry in main scene first
      setTrace(rippleTrace)
      setDesign('ripple_carry')
      setMode('race')
      setAnimationProgress(0)
      setIsAnimating(true)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Race mode failed')
    } finally {
      setIsRunning(false)
    }
  }, [operandA, operandB])

  const result = raceModeResult
  const rippleDelay = result?.ripple_carry?.total_delay_ns ?? 0
  const claDelay = result?.carry_lookahead?.total_delay_ns ?? 0
  const maxDelay = Math.max(rippleDelay, claDelay, 0.01)
  const speedup = rippleDelay > 0 && claDelay > 0 ? rippleDelay / claDelay : null

  return (
    <>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`px-3 py-1.5 text-xs font-mono rounded-lg border transition-all ${
          mode === 'race'
            ? 'bg-yellow-600/20 text-yellow-300 border-yellow-500/40'
            : 'bg-slate-800/60 text-slate-400 border-slate-700/40 hover:border-slate-600/60'
        }`}
        aria-expanded={isOpen}
        aria-label="Open race mode panel"
      >
        ⚔ RACE MODE
      </button>

      {isOpen && (
        <div className="absolute left-4 top-20 w-80 bg-slate-900/98 border border-yellow-800/30 rounded-xl backdrop-blur-sm shadow-2xl shadow-black/50 z-30">
          <div className="p-3 border-b border-slate-700/40 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-yellow-300">Ripple vs Lookahead</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">
                Both adders — same input — real timing comparison
              </p>
            </div>
            <button onClick={() => setIsOpen(false)} className="text-slate-500 hover:text-slate-300" aria-label="Close race mode panel">×</button>
          </div>

          <div className="p-3 space-y-3">
            <p className="text-[10px] text-slate-400">
              Uses the current operand A and B. Shows both adder designs computing
              the same addition simultaneously with their real simulated delays.
            </p>

            <button
              onClick={handleRaceMode}
              disabled={isRunning}
              className="w-full py-2 text-xs font-semibold bg-yellow-600/70 hover:bg-yellow-500/80 text-white rounded-lg transition-all disabled:opacity-50"
              aria-busy={isRunning}
            >
              {isRunning ? 'Racing…' : '▶  Start Race'}
            </button>

            {result && (
              <div className="space-y-3">
                {/* Ripple-carry bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-orange-300 font-mono">Ripple-Carry</span>
                    <span className="text-xs text-orange-400 font-mono">
                      {result.ripple_carry.total_delay_ns.toFixed(2)}ns
                    </span>
                  </div>
                  <div className="h-3 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-orange-500/60 rounded-full transition-all duration-1000"
                      style={{ width: `${(rippleDelay / maxDelay) * 100}%` }}
                    />
                  </div>
                  {result.ripple_carry.f_max_mhz && (
                    <p className="text-[9px] text-slate-500">
                      f_max = {result.ripple_carry.f_max_mhz.toFixed(0)} MHz
                    </p>
                  )}
                </div>

                {/* CLA bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-cyan-300 font-mono">Carry-Lookahead</span>
                    <span className="text-xs text-cyan-400 font-mono">
                      {result.carry_lookahead.total_delay_ns.toFixed(2)}ns
                    </span>
                  </div>
                  <div className="h-3 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-cyan-500/60 rounded-full transition-all duration-1000"
                      style={{ width: `${(claDelay / maxDelay) * 100}%` }}
                    />
                  </div>
                  {result.carry_lookahead.f_max_mhz && (
                    <p className="text-[9px] text-slate-500">
                      f_max = {result.carry_lookahead.f_max_mhz.toFixed(0)} MHz
                    </p>
                  )}
                </div>

                {/* Speedup callout */}
                {speedup && (
                  <div className="p-2.5 bg-slate-800/60 rounded-lg text-center">
                    <p className="text-lg font-bold text-yellow-400">
                      {speedup.toFixed(1)}×
                    </p>
                    <p className="text-[10px] text-slate-400">
                      CLA speedup over ripple-carry
                    </p>
                    <p className="text-[9px] text-slate-500 mt-1">
                      CLA uses ~{Math.round((result.carry_lookahead.trace.transistor_count / result.ripple_carry.trace.transistor_count - 1) * 100)}% more transistors
                    </p>
                  </div>
                )}

                <div className="p-2 bg-slate-800/40 rounded-lg">
                  <p className="text-[9px] text-slate-400 leading-relaxed">
                    CLA computes all carry bits simultaneously using parallel logic — O(log n) depth vs O(n) for ripple. 
                    The tradeoff: more transistors, wider gates. Every real CPU ALU makes this choice.
                  </p>
                </div>

                <p className="text-[9px] text-slate-600">
                  Source: {result.timing_source}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
