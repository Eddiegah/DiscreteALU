'use client'

import { useState, useCallback, useEffect } from 'react'
import { useALUStore } from '../lib/store'
import { api } from '../lib/api'
import type { Operation } from '../lib/types'

const OPERATIONS: Operation[] = ['ADD', 'AND', 'OR', 'XOR', 'NOT_A']

const OP_CONFIG: Record<Operation, { label: string; symbol: string; color: string }> = {
  ADD:   { label: 'ADD',  symbol: '+',  color: 'from-cyan-600/30 to-cyan-600/10 border-cyan-500/40 text-cyan-300' },
  AND:   { label: 'AND',  symbol: '&',  color: 'from-blue-600/30 to-blue-600/10 border-blue-500/40 text-blue-300' },
  OR:    { label: 'OR',   symbol: '|',  color: 'from-violet-600/30 to-violet-600/10 border-violet-500/40 text-violet-300' },
  XOR:   { label: 'XOR',  symbol: '^',  color: 'from-purple-600/30 to-purple-600/10 border-purple-500/40 text-purple-300' },
  NOT_A: { label: 'NOT',  symbol: '~',  color: 'from-pink-600/30 to-pink-600/10 border-pink-500/40 text-pink-300' },
}

// Backend connection status
function BackendDot() {
  const [status, setStatus] = useState<'checking'|'online'|'waking'|'offline'>('checking')
  useEffect(() => {
    let tries = 0
    const check = async () => {
      try {
        await api.health()
        setStatus('online')
      } catch {
        tries++
        if (tries === 1) setStatus('waking')
        else if (tries > 8) setStatus('offline')
        else setTimeout(check, 4000)
      }
    }
    check()
  }, [])

  const dot: Record<string, string> = {
    checking: 'bg-slate-500 animate-pulse',
    waking:   'bg-yellow-400 animate-pulse',
    online:   'bg-emerald-400',
    offline:  'bg-red-500',
  }
  const tip: Record<string, string> = {
    checking: 'Connecting…',
    waking:   'Waking up (~30s)',
    online:   'Online',
    offline:  'Offline',
  }
  return (
    <div className="flex items-center gap-1.5" title={tip[status]}>
      <div className={`w-1.5 h-1.5 rounded-full ${dot[status]}`} />
      <span className="text-[9px] font-mono text-slate-500">{tip[status]}</span>
    </div>
  )
}

// 8-bit binary display
function BitRow({ value, activeColor = 'bg-cyan-400/80 text-cyan-100' }: {
  value: number; activeColor?: string
}) {
  return (
    <div className="flex gap-0.5">
      {Array.from({ length: 8 }, (_, i) => {
        const bit = (value >> (7 - i)) & 1
        return (
          <div key={i}
            className={`flex-1 h-6 flex items-center justify-center text-[10px] font-mono rounded
              transition-all duration-150 ${bit
              ? activeColor
              : 'bg-slate-800/60 text-slate-600'}`}>
            {bit}
          </div>
        )
      })}
    </div>
  )
}

// Operand slider + display
function OperandInput({ label, value, onChange, color = 'cyan' }: {
  label: string; value: number; onChange: (v: number) => void; color?: string
}) {
  const [editing, setEditing] = useState(false)
  const [inputVal, setInputVal] = useState('')

  const hex = '0x' + value.toString(16).toUpperCase().padStart(2, '0')

  const accentMap: Record<string, string> = {
    cyan:   'accent-cyan-400',
    violet: 'accent-violet-400',
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider">{label}</span>
        <div className="flex items-center gap-2">
          {editing ? (
            <input
              type="text" defaultValue={hex}
              className="w-20 bg-slate-800 border border-slate-600 rounded px-2 py-0.5 text-xs font-mono text-cyan-300 focus:outline-none focus:border-cyan-500"
              onBlur={(e) => {
                const parsed = parseInt(e.target.value, 16)
                if (!isNaN(parsed)) onChange(Math.min(255, Math.max(0, parsed)))
                setEditing(false)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                if (e.key === 'Escape') setEditing(false)
              }}
              autoFocus
            />
          ) : (
            <button onClick={() => setEditing(true)}
              className="font-mono text-xs text-cyan-400 hover:text-cyan-300 transition-colors">
              {hex}
            </button>
          )}
          <span className="text-[10px] text-slate-600 font-mono">({value})</span>
        </div>
      </div>
      <input type="range" min={0} max={255} value={value}
        onChange={e => onChange(parseInt(e.target.value))}
        className={`w-full h-1.5 rounded-full ${accentMap[color] ?? accentMap.cyan}`}
        aria-label={`${label} value`} />
      <BitRow value={value} />
    </div>
  )
}

export default function ControlPanel() {
  const {
    operandA, operandB, operation, design,
    setOperandA, setOperandB, setOperation, setDesign,
    setTrace, setLoading, setError, isLoading, error, trace,
    setIsAnimating, setAnimationProgress,
  } = useALUStore()

  const handleSimulate = useCallback(async () => {
    setError(null)
    setLoading(true)
    setAnimationProgress(0)
    try {
      const result = await api.simulate(operandA, operandB, operation, design)
      setTrace(result)
      setIsAnimating(true)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Simulation failed')
    } finally {
      setLoading(false)
    }
  }, [operandA, operandB, operation, design])

  const cfg = OP_CONFIG[operation]

  return (
    <div className="glass rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-white/5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-white tracking-widest uppercase">
            ALU Control
          </h2>
          <BackendDot />
        </div>
      </div>

      <div className="p-4 space-y-5">
        {/* Operand A */}
        <OperandInput label="Operand A" value={operandA} onChange={setOperandA} color="cyan" />

        {/* Operand B */}
        {operation !== 'NOT_A' && (
          <OperandInput label="Operand B" value={operandB} onChange={setOperandB} color="violet" />
        )}

        {/* Operation selector */}
        <div className="space-y-2">
          <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider">Operation</span>
          <div className="grid grid-cols-5 gap-1">
            {OPERATIONS.map(op => {
              const c = OP_CONFIG[op]
              const isActive = operation === op
              return (
                <button key={op} onClick={() => setOperation(op)}
                  aria-pressed={isActive}
                  className={`py-2 rounded-lg text-[10px] font-mono font-semibold border transition-all
                    ${isActive
                      ? `bg-gradient-to-b ${c.color}`
                      : 'bg-slate-800/40 border-slate-700/30 text-slate-500 hover:text-slate-400 hover:border-slate-600/50'
                    }`}>
                  <div className="text-base leading-none mb-0.5">{c.symbol}</div>
                  <div className="text-[8px]">{c.label}</div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Adder design (ADD only) */}
        {operation === 'ADD' && (
          <div className="space-y-2">
            <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider">Adder</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(['ripple_carry', 'carry_lookahead'] as const).map(d => (
                <button key={d} onClick={() => setDesign(d)} aria-pressed={design === d}
                  className={`py-2 px-3 rounded-lg text-[10px] font-mono border transition-all text-left
                    ${design === d
                      ? 'bg-gradient-to-b from-amber-600/30 to-amber-600/10 border-amber-500/40 text-amber-300'
                      : 'bg-slate-800/40 border-slate-700/30 text-slate-500 hover:border-slate-600/50 hover:text-slate-400'
                    }`}>
                  <div className="font-semibold">
                    {d === 'ripple_carry' ? 'Ripple-Carry' : 'Lookahead'}
                  </div>
                  <div className="text-[8px] mt-0.5 opacity-60">
                    {d === 'ripple_carry' ? 'O(n) delay' : 'O(log n) delay'}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Simulate button */}
        <button onClick={handleSimulate} disabled={isLoading}
          className={`w-full py-3 rounded-xl text-sm font-semibold tracking-wide transition-all
            ${isLoading
              ? 'bg-slate-700/50 text-slate-500 cursor-not-allowed'
              : `bg-gradient-to-r ${cfg.color} hover:brightness-125 active:scale-[0.98]
                 shadow-lg shadow-cyan-900/30 border`
            }`}
          aria-busy={isLoading}>
          {isLoading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-3.5 h-3.5 border-2 border-slate-500 border-t-slate-300 rounded-full animate-spin" />
              Simulating…
            </span>
          ) : (
            <span className="flex items-center justify-center gap-2">
              <span className="text-base">{cfg.symbol}</span>
              SIMULATE
            </span>
          )}
        </button>

        {/* Error */}
        {error && (
          <div className="p-3 bg-red-950/50 border border-red-800/40 rounded-xl space-y-1">
            <p className="text-[10px] text-red-300 font-mono">{error}</p>
            {(error.includes('fetch') || error.includes('connect')) && (
              <p className="text-[9px] text-red-400/60">Backend waking up — wait ~30s and retry</p>
            )}
          </div>
        )}

        {/* Result */}
        {trace && !isLoading && (
          <div className="space-y-3 p-3 bg-slate-900/60 border border-white/5 rounded-xl">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-500 font-mono uppercase tracking-wider">Result</span>
              <span className="text-[9px] text-emerald-500 font-mono">SPICE ✓</span>
            </div>

            <BitRow value={trace.result}
              activeColor="bg-gradient-to-b from-cyan-500/80 to-cyan-600/60 text-white shadow-sm shadow-cyan-900" />

            <div className="flex items-center gap-3">
              <span className="text-2xl font-bold font-mono text-cyan-400 glow">
                {trace.result_hex}
              </span>
              <div className="text-right">
                <div className="text-xs text-slate-400 font-mono">{trace.result}</div>
                <div className="text-[9px] text-slate-600">{trace.total_delay_ns?.toFixed(3)}ns</div>
              </div>
              {trace.overflow === 1 && (
                <span className="ml-auto text-[9px] font-mono bg-red-500/20 text-red-400
                  border border-red-500/30 px-2 py-0.5 rounded-full">
                  OVERFLOW
                </span>
              )}
            </div>

            <div className="flex items-center justify-between text-[9px] font-mono text-slate-600">
              <span>{trace.transistor_count} transistors</span>
              <span>{trace.stages?.length ?? 0} stages</span>
              <span>{trace.critical_path?.length ?? 0} crit. gates</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
