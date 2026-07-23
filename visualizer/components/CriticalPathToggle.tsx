'use client'

import { useEffect } from 'react'
import { useALUStore } from '../lib/store'
import { api } from '../lib/api'

export default function CriticalPathToggle() {
  const {
    showCriticalPath,
    toggleCriticalPath,
    timingReport,
    setTimingReport,
    trace,
  } = useALUStore()

  useEffect(() => {
    if (showCriticalPath && !timingReport) {
      api.timing().then(setTimingReport).catch(console.error)
    }
  }, [showCriticalPath, timingReport])

  const report = timingReport

  return (
    <>
      <button
        onClick={toggleCriticalPath}
        className={`px-3 py-1.5 text-xs font-mono rounded-lg border transition-all ${
          showCriticalPath
            ? 'bg-orange-600/20 text-orange-300 border-orange-500/40'
            : 'bg-slate-800/60 text-slate-400 border-slate-700/40 hover:border-slate-600/60'
        }`}
        aria-pressed={showCriticalPath}
        aria-label="Toggle critical path visualization"
      >
        ⚡ CRITICAL PATH
      </button>

      {showCriticalPath && report && (
        <div className="absolute right-4 bottom-24 w-72 bg-slate-900/98 border border-orange-700/30 rounded-xl backdrop-blur-sm shadow-2xl shadow-black/50 z-30">
          <div className="p-3 border-b border-slate-700/40">
            <h3 className="text-sm font-semibold text-orange-300">Critical Path Analysis</h3>
            <p className="text-[10px] text-slate-500 mt-0.5">
              {report.ripple_carry.measured_delay_ns
                ? 'Real ngspice .MEASURE data'
                : 'Modeled gate delays (run ngspice for real data)'}
            </p>
          </div>

          <div className="p-3 space-y-3">
            {/* Ripple-carry */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-300">Ripple-Carry</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-orange-400">
                    {report.comparison.ripple_carry_delay_ns.toFixed(2)}ns
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {report.comparison.ripple_f_max_mhz.toFixed(0)} MHz
                  </span>
                </div>
              </div>
              <div className="h-1.5 bg-slate-800 rounded-full">
                <div className="h-full bg-orange-500/60 rounded-full" style={{ width: '100%' }} />
              </div>
              <p className="text-[9px] text-slate-500">
                {report.ripple_carry.critical_path_gate_count ?? 0} gates on critical path
              </p>
            </div>

            {/* CLA */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-300">Carry-Lookahead</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-cyan-400">
                    {report.comparison.carry_lookahead_delay_ns.toFixed(2)}ns
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {report.comparison.cla_f_max_mhz.toFixed(0)} MHz
                  </span>
                </div>
              </div>
              <div className="h-1.5 bg-slate-800 rounded-full">
                <div
                  className="h-full bg-cyan-500/60 rounded-full"
                  style={{
                    width: `${(report.comparison.carry_lookahead_delay_ns / report.comparison.ripple_carry_delay_ns) * 100}%`
                  }}
                />
              </div>
              <p className="text-[9px] text-slate-500">
                {report.comparison.speedup_factor.toFixed(1)}× faster than ripple-carry
              </p>
            </div>

            {/* Bottleneck explanation */}
            <div className="p-2 bg-slate-800/50 rounded-lg">
              <p className="text-[9px] text-slate-400 leading-relaxed">
                {report.ripple_carry.bottleneck_explanation?.slice(0, 200)}…
              </p>
            </div>

            {/* Orange gates in scene = on critical path */}
            {trace?.operation === 'ADD' && (
              <div className="flex items-center gap-1.5 text-[9px] text-orange-400/70">
                <span className="w-2 h-2 rounded-sm bg-orange-500/60 inline-block" />
                Orange gates in scene are on the critical path
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
