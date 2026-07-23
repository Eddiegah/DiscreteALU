'use client'

import { useState, useCallback, useEffect } from 'react'
import { useALUStore } from '../lib/store'
import { api } from '../lib/api'
import type { Operation } from '../lib/types'

const OPERATIONS: Operation[] = ['ADD', 'AND', 'OR', 'XOR', 'NOT_A']
const OP_LABELS: Record<Operation, string> = {
  ADD: 'ADD  +',
  AND: 'AND  &',
  OR:  'OR   |',
  XOR: 'XOR  ⊕',
  NOT_A: 'NOT  ~A',
}

function BinaryDisplay({ value }: { value: number }) {
  const bits = Array.from({ length: 8 }, (_, i) => (value >> (7 - i)) & 1)
  return (
    <div className="flex gap-0.5">
      {bits.map((b, i) => (
        <span
          key={i}
          className={`w-5 h-5 flex items-center justify-center text-xs font-mono rounded ${
            b ? 'bg-cyan-500/30 text-cyan-300' : 'bg-slate-700/50 text-slate-500'
          }`}
        >
          {b}
        </span>
      ))}
    </div>
  )
}

// Backend connection status indicator
function BackendStatus() {
  const [status, setStatus] = useState<'checking' | 'online' | 'offline' | 'waking'>('checking')

  useEffect(() => {
    let attempts = 0
    const check = async () => {
      try {
        await api.health()
        setStatus('online')
      } catch {
        attempts++
        if (attempts === 1) setStatus('waking')
        else if (attempts > 6) setStatus('offline')
        else setTimeout(check, 5000)
      }
    }
    check()
  }, [])

  const configs = {
    checking: { dot: 'bg-slate-500 animate-pulse', text: 'Connecting...', color: 'text-slate-500' },
    waking:   { dot: 'bg-yellow-500 animate-pulse', text: 'Waking backend (30s)', color: 'text-yellow-400' },
    online:   { dot: 'bg-green-500', text: 'Backend online', color: 'text-green-400' },
    offline:  { dot: 'bg-red-500', text: 'Backend offline', color: 'text-red-400' },
  }
  const c = configs[status]

  return (
    <div className="flex items-center gap-1.5">
      <div className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />
      <span className={`text-[9px] font-mono ${c.color}`}>{c.text}</span>
    </div>
  )
}

function NumberInput({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (v: number) => void
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-400 font-mono">{label}</span>
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-cyan-400">
            0x{value.toString(16).toUpperCase().padStart(2, '0')}
          </span>
          <span className="text-xs font-mono text-slate-400">
            ({value})
          </span>
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={255}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value))}
        className="w-full h-1.5 bg-slate-700 rounded-full appearance-none cursor-pointer accent-cyan-500"
        aria-label={`${label} value slider`}
      />
      <BinaryDisplay value={value} />
    </div>
  )
}

export default function ControlPanel() {
  const {
    operandA, operandB, operation, design, mode,
    setOperandA, setOperandB, setOperation, setDesign, setMode,
    setTrace, setFaultTrace, setLoading, setError, isLoading, error, trace,
    setIsAnimating, setAnimationProgress,
  } = useALUStore()

  const handleSimulate = useCallback(async () => {
    setError(null)
    setLoading(true)
    setAnimationProgress(0)
    setIsAnimating(false)

    try {
      const result = await api.simulate(operandA, operandB, operation, design)
      setTrace(result)
      // Start animation
      setIsAnimating(true)
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Simulation failed'
      setError(msg)
    } finally {
      setLoading(false)
    }
  }, [operandA, operandB, operation, design])

  return (
    <div className="flex flex-col gap-4 p-4 bg-slate-900/95 border border-slate-700/60 rounded-xl backdrop-blur-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-200 tracking-wide">
          ALU CONTROL
        </h2>
        <BackendStatus />
      </div>

      {/* Operand A */}
      <NumberInput label="Operand A" value={operandA} onChange={setOperandA} />

      {/* Operand B (hidden for NOT_A) */}
      {operation !== 'NOT_A' && (
        <NumberInput label="Operand B" value={operandB} onChange={setOperandB} />
      )}

      {/* Operation selector */}
      <div className="space-y-1.5">
        <span className="text-xs text-slate-400 font-mono">OPERATION</span>
        <div className="grid grid-cols-3 gap-1">
          {OPERATIONS.map((op) => (
            <button
              key={op}
              onClick={() => setOperation(op)}
              className={`py-1.5 px-2 text-xs font-mono rounded transition-all ${
                operation === op
                  ? 'bg-cyan-600/30 text-cyan-300 border border-cyan-500/50'
                  : 'bg-slate-800/60 text-slate-400 border border-slate-700/40 hover:border-slate-600/60 hover:text-slate-300'
              }`}
              aria-pressed={operation === op}
              aria-label={`Select ${op} operation`}
            >
              {OP_LABELS[op]}
            </button>
          ))}
        </div>
      </div>

      {/* Design selector (ADD only) */}
      {operation === 'ADD' && (
        <div className="space-y-1.5">
          <span className="text-xs text-slate-400 font-mono">ADDER DESIGN</span>
          <div className="grid grid-cols-2 gap-1">
            {(['ripple_carry', 'carry_lookahead'] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDesign(d)}
                className={`py-1.5 px-2 text-xs font-mono rounded transition-all ${
                  design === d
                    ? 'bg-orange-600/20 text-orange-300 border border-orange-500/40'
                    : 'bg-slate-800/60 text-slate-400 border border-slate-700/40 hover:border-slate-600/60'
                }`}
                aria-pressed={design === d}
              >
                {d === 'ripple_carry' ? 'Ripple-Carry' : 'Lookahead'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Simulate button */}
      <button
        onClick={handleSimulate}
        disabled={isLoading}
        className={`w-full py-2.5 px-4 rounded-lg text-sm font-semibold tracking-wide transition-all ${
          isLoading
            ? 'bg-slate-700/50 text-slate-500 cursor-not-allowed'
            : 'bg-cyan-600/80 hover:bg-cyan-500/90 text-white shadow-lg shadow-cyan-900/30 active:scale-[0.98]'
        }`}
        aria-busy={isLoading}
      >
        {isLoading ? (
          <span className="flex items-center justify-center gap-2">
            <span className="inline-block w-3.5 h-3.5 border-2 border-slate-400/40 border-t-slate-300 rounded-full animate-spin" />
            Simulating…
          </span>
        ) : (
          '▶  SIMULATE'
        )}
      </button>

      {/* Error display */}
      {error && (
        <div className="p-2.5 bg-red-900/30 border border-red-700/40 rounded-lg">
          <p className="text-xs text-red-300 font-mono">{error}</p>
          {error.includes('fetch') || error.includes('network') || error.includes('connect') ? (
            <p className="text-xs text-red-400/70 mt-1">
              Backend may be waking up (Render free tier). Wait ~30s and retry.
            </p>
          ) : error.includes('ngspice') ? (
            <p className="text-xs text-red-400/70 mt-1">
              ngspice not found on server. Check backend logs.
            </p>
          ) : null}
        </div>
      )}

      {/* Result display */}
      {trace && !isLoading && (
        <div className="p-3 bg-slate-800/60 border border-slate-700/40 rounded-lg space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-mono">RESULT</span>
            <span className="text-xs text-slate-500 font-mono">
              SPICE-verified ✓
            </span>
          </div>

          <div className="flex items-center justify-between">
            <BinaryDisplay value={trace.result} />
          </div>

          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="text-cyan-400 text-base font-bold">
              {trace.result_hex}
            </span>
            <span className="text-slate-400">({trace.result})</span>
            {trace.overflow === 1 && (
              <span className="text-orange-400 text-[10px] border border-orange-500/40 px-1 py-0.5 rounded">
                OVERFLOW
              </span>
            )}
          </div>

          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
            <span>delay: {trace.total_delay_ns?.toFixed(2) ?? '—'}ns</span>
            <span>{trace.transistor_count} transistors</span>
          </div>
        </div>
      )}
    </div>
  )
}
