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

const Scene3D = dynamic(() => import('../components/Scene3D'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-[#060c0f]">
      <div className="flex flex-col items-center gap-4">
        <div className="relative w-14 h-14">
          <div className="absolute inset-0 rounded-full border-2 border-cyan-500/20 animate-ping" />
          <div className="absolute inset-2 rounded-full border-2 border-t-cyan-400 border-transparent animate-spin" />
          <div className="absolute inset-4 rounded-full bg-cyan-500/10" />
        </div>
        <p className="text-xs text-slate-500 font-mono tracking-widest uppercase">
          Initializing Circuit
        </p>
      </div>
    </div>
  ),
})

export default function HomePage() {
  const { mode, isLoading, trace } = useALUStore()

  const modeColors: Record<string, string> = {
    fault: 'text-red-400 border-red-500/40 bg-red-500/10',
    race: 'text-yellow-400 border-yellow-500/40 bg-yellow-500/10',
    chain: 'text-green-400 border-green-500/40 bg-green-500/10',
    critical_path: 'text-orange-400 border-orange-500/40 bg-orange-500/10',
  }

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#060c0f]">
      <IntroOverlay />

      {/* 3D scene — full screen */}
      <div className="absolute inset-0">
        <Scene3D />
      </div>

      {/* UI layer */}
      <div className="absolute inset-0 pointer-events-none">

        {/* ── Top bar ─────────────────────────────────────────── */}
        <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-5 py-3.5 pointer-events-auto">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg glass flex items-center justify-center">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="text-cyan-400">
                <rect x="3" y="3" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.5"/>
                <rect x="14" y="3" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.5"/>
                <rect x="3" y="14" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.5"/>
                <rect x="14" y="14" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.5"/>
                <path d="M7 10v4M17 10v4M10 7h4M10 17h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-semibold text-white tracking-tight">DiscreteALU</span>
                <span className="text-[10px] text-slate-600 font-mono">8-bit</span>
              </div>
              <p className="text-[9px] text-slate-600 font-mono tracking-wide hidden sm:block">
                CMOS · SPICE-verified · ngspice
              </p>
            </div>
          </div>

          {/* Status chips */}
          <div className="flex items-center gap-2">
            {isLoading && (
              <div className="glass flex items-center gap-2 px-3 py-1.5 rounded-full text-[10px] text-cyan-400 font-mono">
                <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                SIMULATING
              </div>
            )}
            {mode !== 'normal' && !isLoading && (
              <div className={`glass flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-mono border ${modeColors[mode] ?? 'text-slate-400'}`}>
                <div className="w-1.5 h-1.5 rounded-full bg-current" />
                {mode.replace('_', ' ').toUpperCase()}
              </div>
            )}
            {trace && !isLoading && (
              <div className="glass flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] text-green-400 font-mono border border-green-500/20">
                <div className="w-1.5 h-1.5 rounded-full bg-green-400" />
                READY
              </div>
            )}
          </div>
        </div>

        {/* ── Left panel ─────────────────────────────────────── */}
        <div className="absolute left-4 top-16 bottom-20 w-64 pointer-events-auto overflow-y-auto rounded-2xl">
          <ControlPanel />
        </div>

        {/* ── Bottom toolbar — power features ────────────────── */}
        <div className="absolute bottom-4 left-72 right-4 flex items-center justify-center pointer-events-auto">
          <div className="glass flex items-center gap-1 px-2 py-1.5 rounded-2xl">
            <FeatureButton icon="◈" label="Silicon" color="purple">
              <SiliconScalePanel />
            </FeatureButton>
            <Divider />
            <FeatureButton icon="⚡" label="Critical" color="orange">
              <CriticalPathToggle />
            </FeatureButton>
            <Divider />
            <FeatureButton icon="⚠" label="Fault" color="red">
              <FaultModePanel />
            </FeatureButton>
            <Divider />
            <FeatureButton icon="⚔" label="Race" color="yellow">
              <RaceModeView />
            </FeatureButton>
            <Divider />
            <FeatureButton icon="⛓" label="Chain" color="green">
              <ChainedOpsBuilder />
            </FeatureButton>
          </div>
        </div>

        {/* ── Legend (top right, shown after simulate) ──────── */}
        {trace && (
          <div className="absolute top-16 right-4 glass rounded-xl p-3 space-y-1.5 pointer-events-none">
            {[
              { color: 'bg-cyan-400',   label: 'Signal HIGH' },
              { color: 'bg-slate-600',  label: 'Signal LOW' },
              { color: 'bg-orange-500', label: 'Critical path' },
              { color: 'bg-red-500',    label: 'Fault source' },
              { color: 'bg-orange-400', label: 'Fault propagated' },
            ].map(({ color, label }) => (
              <div key={label} className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${color}`} />
                <span className="text-[9px] text-slate-500 font-mono">{label}</span>
              </div>
            ))}
          </div>
        )}

        {/* ── Bottom right hint ─────────────────────────────── */}
        <div className="absolute bottom-4 right-4 text-[9px] text-slate-700 font-mono pointer-events-none">
          drag · scroll · right-click
        </div>
      </div>
    </main>
  )
}

// ─── Feature button wrapper ────────────────────────────────────────────────────
function Divider() {
  return <div className="w-px h-6 bg-white/5 mx-0.5" />
}

interface FeatureButtonProps {
  icon: string
  label: string
  color: string
  children: React.ReactNode
}

function FeatureButton({ icon, label, color, children }: FeatureButtonProps) {
  const colorMap: Record<string, string> = {
    purple: 'hover:text-purple-400 hover:bg-purple-500/10',
    orange: 'hover:text-orange-400 hover:bg-orange-500/10',
    red:    'hover:text-red-400 hover:bg-red-500/10',
    yellow: 'hover:text-yellow-400 hover:bg-yellow-500/10',
    green:  'hover:text-green-400 hover:bg-green-500/10',
  }
  return (
    <div className="relative">
      {children}
      {/* The actual button rendering is inside each panel component */}
    </div>
  )
}
