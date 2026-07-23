'use client'

import { useEffect } from 'react'
import { useALUStore } from '../lib/store'
import { api } from '../lib/api'

export default function SiliconScalePanel() {
  const { siliconCtx, setSiliconCtx, showSiliconPanel, toggleSiliconPanel } = useALUStore()

  useEffect(() => {
    if (showSiliconPanel && !siliconCtx) {
      api.siliconContext().then(setSiliconCtx).catch(console.error)
    }
  }, [showSiliconPanel, siliconCtx])

  const ctx = siliconCtx

  // Format large numbers with commas
  const fmt = (n: number) => n.toLocaleString()

  // Calculate bar width relative to the largest reference
  const maxCount = ctx
    ? Math.max(...ctx.historical_references.map((r) => r.transistors))
    : 1

  const barWidth = (n: number) =>
    `${Math.max(2, Math.log10(n + 1) / Math.log10(maxCount + 1) * 100)}%`

  return (
    <>
      {/* Toggle button */}
      <button
        onClick={toggleSiliconPanel}
        className={`px-3 py-1.5 text-xs font-mono rounded-lg border transition-all ${
          showSiliconPanel
            ? 'bg-purple-600/20 text-purple-300 border-purple-500/40'
            : 'bg-slate-800/60 text-slate-400 border-slate-700/40 hover:border-slate-600/60'
        }`}
        aria-expanded={showSiliconPanel}
        aria-label="Toggle silicon scale context panel"
      >
        ◈  SILICON SCALE
      </button>

      {/* Panel */}
      {showSiliconPanel && (
        <div className="absolute right-4 top-20 w-80 bg-slate-900/98 border border-slate-700/60 rounded-xl backdrop-blur-sm shadow-2xl shadow-black/50 z-30">
          <div className="p-4 border-b border-slate-700/40 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-200">Silicon Scale Context</h3>
              <p className="text-xs text-slate-500 mt-0.5">Transistor count — computed from circuit</p>
            </div>
            <button
              onClick={toggleSiliconPanel}
              className="text-slate-500 hover:text-slate-300 transition-colors text-lg leading-none"
              aria-label="Close silicon scale panel"
            >
              ×
            </button>
          </div>

          <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">
            {!ctx ? (
              <div className="flex items-center justify-center py-8">
                <span className="inline-block w-4 h-4 border-2 border-slate-600 border-t-slate-400 rounded-full animate-spin" />
              </div>
            ) : (
              <>
                {/* This design */}
                <div className="p-3 bg-purple-900/20 border border-purple-700/30 rounded-lg">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-purple-300">This Design</span>
                    <span className="text-xs font-mono text-purple-400">
                      {fmt(ctx.this_design.transistor_count)}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400">{ctx.this_design.count_source}</p>
                  <div className="mt-2 space-y-0.5">
                    {Object.entries(ctx.this_design.breakdown).map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-500">{k.replace(/_/g, ' ')}</span>
                        <span className="text-slate-400 font-mono">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Historical references */}
                <div className="space-y-2">
                  <p className="text-[10px] text-slate-500 font-mono">HISTORICAL REFERENCE POINTS</p>
                  {ctx.historical_references.map((ref) => (
                    <div key={ref.name} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-xs text-slate-300">{ref.name}</span>
                          <span className="text-[10px] text-slate-600 ml-1.5">({ref.year})</span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400">
                          {fmt(ref.transistors)}
                        </span>
                      </div>
                      <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-purple-600/60 to-cyan-600/60 rounded-full transition-all duration-700"
                          style={{ width: barWidth(ref.transistors) }}
                        />
                      </div>
                      <p className="text-[9px] text-slate-600">{ref.note}</p>
                    </div>
                  ))}
                </div>

                {/* Context note */}
                <div className="p-2.5 bg-slate-800/40 rounded-lg">
                  <p className="text-[10px] text-slate-400 leading-relaxed">{ctx.context_note}</p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
