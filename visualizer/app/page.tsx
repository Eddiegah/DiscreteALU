'use client'

import dynamic from 'next/dynamic'
import { Suspense } from 'react'
import ControlPanel from '../components/ControlPanel'
import SiliconScalePanel from '../components/SiliconScalePanel'
import CriticalPathToggle from '../components/CriticalPathToggle'
import FaultModePanel from '../components/FaultModePanel'
import RaceModeView from '../components/RaceModeView'
import ChainedOpsBuilder from '../components/ChainedOpsBuilder'
import IntroOverlay from '../components/IntroOverlay'
import { useALUStore } from '../lib/store'

// Three.js must be client-only — dynamic import with no SSR
const Scene3D = dynamic(() => import('../components/Scene3D'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-[#0f1319]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-slate-700 border-t-cyan-500 rounded-full animate-spin" />
        <p className="text-xs text-slate-500 font-mono">Initializing circuit…</p>
      </div>
    </div>
  ),
})

export default function HomePage() {
  const { mode, isLoading, trace } = useALUStore()

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0f1319]">
      {/* Intro overlay */}
      <IntroOverlay />

      {/* 3D Canvas — fills entire screen */}
      <div className="absolute inset-0">
        <Scene3D />
      </div>

      {/* UI overlay — pointer-events on controls only */}
      <div className="absolute inset-0 pointer-events-none">
        {/* Top bar */}
        <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-4 py-3 pointer-events-auto">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center">
                <span className="text-[9px] text-cyan-400 font-mono font-bold">Ω</span>
              </div>
              <span className="text-sm font-semibold text-slate-200 tracking-wide">
                DiscreteALU
              </span>
            </div>
            <span className="text-[10px] text-slate-600 font-mono hidden sm:block">
              8-bit CMOS · SPICE-verified
            </span>
          </div>

          {/* Mode indicators */}
          <div className="flex items-center gap-2">
            {isLoading && (
              <div className="flex items-center gap-1.5 px-2 py-1 bg-cyan-900/30 border border-cyan-700/30 rounded text-[10px] text-cyan-400 font-mono">
                <span className="w-2 h-2 border border-cyan-400 border-t-transparent rounded-full animate-spin" />
                Simulating
              </div>
            )}
            {mode !== 'normal' && !isLoading && (
              <div className="px-2 py-1 bg-slate-800/80 border border-slate-700/40 rounded text-[10px] text-slate-400 font-mono">
                MODE: {mode.toUpperCase()}
              </div>
            )}
          </div>
        </div>

        {/* Left panel — control */}
        <div className="absolute left-4 top-14 bottom-4 w-64 pointer-events-auto overflow-y-auto">
          <ControlPanel />
        </div>

        {/* Bottom toolbar — power features */}
        <div className="absolute bottom-4 left-72 right-4 flex items-center justify-center gap-2 pointer-events-auto">
          <div className="flex items-center gap-2 px-3 py-2 bg-slate-900/90 border border-slate-700/50 rounded-xl backdrop-blur-sm">
            <SiliconScalePanel />
            <div className="w-px h-5 bg-slate-700/60" />
            <CriticalPathToggle />
            <div className="w-px h-5 bg-slate-700/60" />
            <FaultModePanel />
            <div className="w-px h-5 bg-slate-700/60" />
            <RaceModeView />
            <div className="w-px h-5 bg-slate-700/60" />
            <ChainedOpsBuilder />
          </div>
        </div>

        {/* Bottom-right info */}
        <div className="absolute bottom-4 right-4 text-[9px] text-slate-700 font-mono pointer-events-none">
          Drag to orbit · Scroll to zoom
        </div>

        {/* Circuit legend (top-right) */}
        {trace && (
          <div className="absolute top-14 right-4 flex flex-col gap-1 pointer-events-none">
            {[
              { color: 'bg-cyan-500/60', label: 'Active gate' },
              { color: 'bg-slate-700/60', label: 'Inactive' },
              { color: 'bg-orange-500/60', label: 'Critical path' },
              { color: 'bg-red-500/60', label: 'Fault source' },
              { color: 'bg-orange-400/60', label: 'Fault propagated' },
            ].map(({ color, label }) => (
              <div key={label} className="flex items-center gap-1.5">
                <div className={`w-2 h-2 rounded-sm ${color}`} />
                <span className="text-[9px] text-slate-500">{label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
