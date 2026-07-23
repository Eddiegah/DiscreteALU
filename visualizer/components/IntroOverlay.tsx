'use client'

import { useState } from 'react'
import { useALUStore } from '../lib/store'

const STEPS = [
  {
    title: 'Built from Transistors Up',
    body: 'This ALU is simulated at the transistor level using SPICE — the same tool real chip designers use. Every gate is made from PMOS and NMOS transistors. Every result is real computed data.',
    icon: '⚡',
  },
  {
    title: 'Watch the Signal Flow',
    body: 'Set two 8-bit numbers, pick an operation, and hit Simulate. Signal pulses animate through the actual circuit gates in the order they fired, based on real timing data.',
    icon: '▶',
  },
  {
    title: 'Five Power Features',
    body: 'Explore the Critical Path to understand CPU speed limits. Inject real faults. Race two adder designs. Chain operations. See how this circuit scales against 50 years of chip history.',
    icon: '◈',
  },
]

export default function IntroOverlay() {
  const { showIntro, dismissIntro } = useALUStore()
  const [step, setStep] = useState(0)

  if (!showIntro) return null

  const current = STEPS[step]
  const isLast = step === STEPS.length - 1

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="intro-title"
    >
      <div className="w-full max-w-md bg-slate-900/98 border border-slate-700/60 rounded-2xl shadow-2xl shadow-black/60 overflow-hidden">
        {/* Header gradient */}
        <div className="h-1 bg-gradient-to-r from-cyan-600 via-purple-600 to-orange-600" />

        <div className="p-8 space-y-6">
          {/* Icon */}
          <div className="w-12 h-12 rounded-xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center text-2xl">
            {current.icon}
          </div>

          {/* Content */}
          <div className="space-y-2">
            <h2 id="intro-title" className="text-xl font-bold text-slate-100">
              {current.title}
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              {current.body}
            </p>
          </div>

          {/* Step indicators */}
          <div className="flex gap-1.5">
            {STEPS.map((_, i) => (
              <div
                key={i}
                className={`h-1 rounded-full transition-all duration-300 ${
                  i === step
                    ? 'w-6 bg-cyan-500'
                    : i < step
                    ? 'w-3 bg-slate-600'
                    : 'w-3 bg-slate-800'
                }`}
              />
            ))}
          </div>

          {/* Actions */}
          <div className="flex gap-3">
            <button
              onClick={dismissIntro}
              className="flex-1 py-2.5 text-sm text-slate-500 hover:text-slate-400 transition-colors"
            >
              Skip
            </button>
            <button
              onClick={() => {
                if (isLast) dismissIntro()
                else setStep(step + 1)
              }}
              className="flex-1 py-2.5 bg-cyan-600/80 hover:bg-cyan-500/90 text-white text-sm font-semibold rounded-lg transition-all shadow-lg shadow-cyan-900/30"
            >
              {isLast ? 'Get Started' : 'Next →'}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-8 pb-6">
          <p className="text-[10px] text-slate-600 text-center">
            Inspired by discrete-transistor ALU builds — expressed as a SPICE simulation + 3D visualizer
          </p>
        </div>
      </div>
    </div>
  )
}
