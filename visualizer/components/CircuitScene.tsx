'use client'

import { useRef, useMemo, Suspense } from 'react'
import { useFrame } from '@react-three/fiber'
import { OrbitControls, ContactShadows, Grid, Environment, Float } from '@react-three/drei'
import * as THREE from 'three'

import { ChipIC, PCBTrace, SignalPulse, LED, Via, PALETTE, Mosfet } from './TransistorModel'
import { useALUStore } from '../lib/store'
import type { Stage, Gate } from '../lib/types'

// ─── Layout ───────────────────────────────────────────────────────────────────
const STAGE_X = 2.2       // spacing between FA stages
const PCB_W = 19.5
const PCB_H = 8.5

// Gate positions inside one FA stage (local coordinates)
const FA_GATES: Record<string, [number, number, number]> = {
  XN1: [-0.42,  1.25, 0],
  XN2: [-0.42,  0.42, 0],
  XN3: [ 0.42,  0.42, 0],
  XN4: [ 0,    -0.28, 0],
  XN5: [ 0,    -0.95, 0],
  XN6: [-0.42, -1.55, 0],
  XN7: [ 0.42, -1.55, 0],
  XN8: [ 0,    -2.15, 0],
  XN9: [ 0.9,  -0.95, 0],
}

// Connections between gates (for traces)
const FA_CONNECTIONS = [
  { from: 'XN1', to: 'XN2', node: 'w1' },
  { from: 'XN1', to: 'XN3', node: 'w1' },
  { from: 'XN2', to: 'XN4', node: 'w2' },
  { from: 'XN3', to: 'XN4', node: 'w3' },
  { from: 'XN4', to: 'XN5', node: 'w4' },
  { from: 'XN5', to: 'XN6', node: 'w5' },
  { from: 'XN5', to: 'XN7', node: 'w5' },
  { from: 'XN6', to: 'XN8', node: 'w6' },
  { from: 'XN7', to: 'XN8', node: 'w7' },
  { from: 'XN1', to: 'XN9', node: 'w1_9' },
  { from: 'XN5', to: 'XN9', node: 'w5_9' },
]

function stagePos(id: number): [number, number, number] {
  return [id * STAGE_X - (3.5 * STAGE_X), 0.3, 0]
}

// ─── PCB substrate ────────────────────────────────────────────────────────────
function PCBBoard() {
  return (
    <group>
      {/* Main FR4 board */}
      <mesh position={[0, -0.8, -0.18]} receiveShadow castShadow>
        <boxGeometry args={[PCB_W, PCB_H, 0.14]} />
        <meshStandardMaterial color={PALETTE.pcbGreen} roughness={0.85} metalness={0.05} />
      </mesh>

      {/* Copper ground plane layer (just below surface) */}
      <mesh position={[0, -0.8, -0.105]}>
        <boxGeometry args={[PCB_W - 0.3, PCB_H - 0.3, 0.005]} />
        <meshStandardMaterial color="#8B6914" roughness={0.3} metalness={0.8}
          transparent opacity={0.25} />
      </mesh>

      {/* Board edge gold fingers */}
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={i} position={[-PCB_W / 2 + 0.8 + i * 1.3, -PCB_H / 2 - 0.785, -0.18]}>
          <boxGeometry args={[0.5, 0.5, 0.15]} />
          <meshStandardMaterial color={PALETTE.via} roughness={0.1} metalness={1} />
        </mesh>
      ))}

      {/* Mounting holes */}
      {[[-PCB_W/2 + 0.5, -PCB_H/2 + 0.5], [PCB_W/2 - 0.5, -PCB_H/2 + 0.5],
        [-PCB_W/2 + 0.5,  PCB_H/2 - 0.5], [PCB_W/2 - 0.5,  PCB_H/2 - 0.5]].map(([x, y], i) => (
        <group key={`mh-${i}`} position={[x as number, y as number, -0.1]}>
          <mesh>
            <cylinderGeometry args={[0.12, 0.12, 0.3, 16]} />
            <meshStandardMaterial color="#111" roughness={0.9} metalness={0} />
          </mesh>
          <mesh position={[0, 0, 0.07]}>
            <torusGeometry args={[0.18, 0.04, 8, 16]} />
            <meshStandardMaterial color={PALETTE.via} roughness={0.1} metalness={1} />
          </mesh>
        </group>
      ))}

      {/* Silkscreen labels for each stage */}
      {Array.from({ length: 8 }, (_, i) => {
        const [sx] = stagePos(i)
        return (
          <mesh key={`sk-${i}`} position={[sx, -3.6, -0.09]}>
            <planeGeometry args={[1.4, 0.22]} />
            <meshStandardMaterial color={PALETTE.silk} roughness={0.95} transparent opacity={0.15} />
          </mesh>
        )
      })}

      {/* Power rail traces (VDD at top, GND at bottom) */}
      <mesh position={[0, PCB_H / 2 - 0.7, -0.105]}>
        <boxGeometry args={[PCB_W - 0.6, 0.06, 0.004]} />
        <meshStandardMaterial color="#cc4444" roughness={0.2} metalness={0.8}
          emissive="#cc2222" emissiveIntensity={0.1} />
      </mesh>
      <mesh position={[0, -PCB_H / 2 + 0.5, -0.105]}>
        <boxGeometry args={[PCB_W - 0.6, 0.06, 0.004]} />
        <meshStandardMaterial color="#4488cc" roughness={0.2} metalness={0.8}
          emissive="#2244aa" emissiveIntensity={0.1} />
      </mesh>
    </group>
  )
}

// ─── Stage backdrop chip carrier ──────────────────────────────────────────────
function StageCarrier({ stageId, active }: { stageId: number; active: boolean }) {
  const [sx, sy, sz] = stagePos(stageId)
  return (
    <group position={[sx, sy, sz - 0.08]}>
      {/* Chip carrier outline */}
      <mesh receiveShadow>
        <boxGeometry args={[1.92, 5.0, 0.04]} />
        <meshStandardMaterial
          color={active ? '#0a1f0a' : '#050d05'}
          roughness={0.9} metalness={0.05}
          transparent opacity={0.6} />
      </mesh>
      {/* Stage border traces */}
      {[[-0.96, 0], [0.96, 0]].map(([x], i) => (
        <mesh key={i} position={[x, 0, 0.021]}>
          <boxGeometry args={[0.025, 4.94, 0.002]} />
          <meshStandardMaterial color={active ? '#1a4a1a' : '#0d1f0d'}
            roughness={0.3} metalness={0.8} />
        </mesh>
      ))}
      {/* Stage index via */}
      <Via position={[0.8, 2.3, 0.02]} />
    </group>
  )
}

// ─── FA Stage component ───────────────────────────────────────────────────────
interface FAStageProps {
  stage: Stage
  criticalPath: Set<string>
  showCriticalPath: boolean
  faultGateIds: Set<string>
  faultPropagatedIds: Set<string>
  animProgress: number
  onGateClick: (gateId: string) => void
}

function FAStage({
  stage, criticalPath, showCriticalPath,
  faultGateIds, faultPropagatedIds, animProgress, onGateClick,
}: FAStageProps) {
  const { stage_id } = stage
  const basePos = stagePos(stage_id)
  const hasActivity = stage.gates.some(g => g.active)

  return (
    <group position={basePos}>
      <StageCarrier stageId={0} active={hasActivity} />

      {/* Render each gate as a realistic IC chip */}
      {stage.gates.map((gate) => {
        const shortName = gate.id.split('.').pop() ?? gate.id
        const localPos = FA_GATES[shortName]
        if (!localPos) return null

        const isCritical = showCriticalPath && criticalPath.has(gate.id)
        const isFaulted = faultGateIds.has(gate.id)
        const isPropagated = faultPropagatedIds.has(gate.id)

        const maxDelay = Math.max(...stage.gates.map(g => g.cumulative_delay_ns), 0.01)
        const gateProgress = gate.cumulative_delay_ns / maxDelay
        const isAnimActive = gate.active && animProgress >= gateProgress

        return (
          <ChipIC
            key={gate.id}
            position={localPos}
            gateId={gate.id}
            gateType={gate.type}
            active={isAnimActive}
            onCriticalPath={isCritical}
            faulted={isFaulted}
            faultPropagated={isPropagated}
            pinCount={4}
            onClick={onGateClick}
          />
        )
      })}

      {/* Internal PCB traces */}
      <StageTraces stage={stage} showCriticalPath={showCriticalPath}
        criticalPath={criticalPath} animProgress={animProgress} />
    </group>
  )
}

// ─── Internal traces for one FA stage ────────────────────────────────────────
function StageTraces({ stage, showCriticalPath, criticalPath, animProgress }: {
  stage: Stage; showCriticalPath: boolean
  criticalPath: Set<string>; animProgress: number
}) {
  const gateMap = useMemo(() => {
    const m = new Map<string, Gate>()
    stage.gates.forEach(g => {
      const short = g.id.split('.').pop() ?? g.id
      m.set(short, g)
    })
    return m
  }, [stage.gates])

  return (
    <>
      {FA_CONNECTIONS.map(({ from, to, node }) => {
        const fp = FA_GATES[from]
        const tp = FA_GATES[to]
        if (!fp || !tp) return null

        const fromGate = gateMap.get(from)
        const isCritical = showCriticalPath && (
          criticalPath.has(`XFA${stage.stage_id}.${from}`) ||
          criticalPath.has(`XFA${stage.stage_id}.${to}`)
        )
        const nodeVal = stage.node_values?.[node.split('_')[0]] ?? 0
        const isActive = (fromGate?.active ?? false) && nodeVal === 1 && animProgress > 0.2

        // L-shaped routing: exit right of source, enter left of dest
        const midX = (fp[0] + tp[0]) / 2
        const zTrace = 0.02
        const pts: [number, number, number][] = [
          [fp[0] + 0.34, fp[1], zTrace],
          [midX,          fp[1], zTrace],
          [midX,          tp[1], zTrace],
          [tp[0] - 0.34,  tp[1], zTrace],
        ]

        return (
          <PCBTrace key={`${from}-${to}`} points={pts}
            active={isActive} critical={isCritical} width={0.016} />
        )
      })}
    </>
  )
}

// ─── Inter-stage carry bus ─────────────────────────────────────────────────────
function CarryBus({ stages, showCriticalPath, criticalPath, animProgress }: {
  stages: Stage[]; showCriticalPath: boolean
  criticalPath: Set<string>; animProgress: number
}) {
  return (
    <>
      {stages.slice(0, -1).map((stage, i) => {
        const [sx] = stagePos(i)
        const [nx] = stagePos(i + 1)
        const cout9pos = FA_GATES['XN9']
        const cin5pos  = FA_GATES['XN5']
        const carryActive = stage.outputs?.cout === 1 && animProgress > (i + 1) / stages.length
        const isCritical = showCriticalPath && (
          criticalPath.has(`XFA${i}.XN9`) || criticalPath.has(`XFA${i+1}.XN5`)
        )

        const pts: [number, number, number][] = [
          [sx + cout9pos[0] + 0.34, cout9pos[1], 0.03],
          [sx + STAGE_X / 2,         cout9pos[1], 0.03],
          [sx + STAGE_X / 2,         cin5pos[1],  0.03],
          [nx + cin5pos[0]  - 0.34,  cin5pos[1],  0.03],
        ]

        return (
          <group key={`carry-${i}`}>
            <PCBTrace points={pts} active={carryActive} critical={isCritical} width={0.024} />
            {/* Carry pulse */}
            {carryActive && (
              <SignalPulse points={pts} progress={
                Math.min(((animProgress - (i + 1) / stages.length) / (1 / stages.length)), 1)
              } active={carryActive} />
            )}
          </group>
        )
      })}
    </>
  )
}

// ─── Output LED strip ─────────────────────────────────────────────────────────
function OutputDisplay({ resultBits, overflow }: { resultBits: number[]; overflow: number }) {
  // LED positions spaced evenly across the bottom of the board
  const startX = -3.85
  const spacing = 0.98
  return (
    <group position={[0, -3.5, 0]}>
      {/* LED strip PCB */}
      <mesh position={[0.4, 0, -0.09]} receiveShadow>
        <boxGeometry args={[10.2, 0.55, 0.08]} />
        <meshStandardMaterial color="#0a1f0a" roughness={0.9} metalness={0.05} />
      </mesh>
      {/* Gold trace under LEDs */}
      <mesh position={[0.4, 0, -0.045]}>
        <boxGeometry args={[9.8, 0.025, 0.003]} />
        <meshStandardMaterial color={PALETTE.via} roughness={0.2} metalness={0.9}
          emissive={PALETTE.via} emissiveIntensity={0.1} />
      </mesh>

      {resultBits.map((bit, i) => (
        <LED key={i}
          position={[startX + i * spacing, 0, 0]}
          on={bit === 1} bit={i} />
      ))}
      {/* Overflow LED — red */}
      <LED position={[startX + 8 * spacing + 0.3, 0, 0]}
        on={overflow === 1} bit={8} isOverflow />

      {/* Input trace connectors going up to stages */}
      {Array.from({ length: 8 }, (_, i) => {
        const ledX = startX + i * spacing
        const [sx] = stagePos(i)
        return (
          <PCBTrace key={`out-${i}`}
            points={[[ledX, 0.28, 0.02], [ledX, 1.0, 0.02], [sx, 1.0, 0.02]]}
            active={resultBits[i] === 1} width={0.018} />
        )
      })}
    </group>
  )
}

// ─── Decorative components (passives: caps, resistors) ────────────────────────
function PassiveComponents() {
  // Decoupling capacitors near each stage
  return (
    <>
      {Array.from({ length: 8 }, (_, i) => {
        const [sx] = stagePos(i)
        return (
          <group key={`cap-${i}`} position={[sx - 0.7, 2.8, 0]}>
            {/* Tantalum capacitor body */}
            <mesh castShadow>
              <boxGeometry args={[0.16, 0.22, 0.12]} />
              <meshStandardMaterial color="#c4a000" roughness={0.4} metalness={0.3} />
            </mesh>
            {/* Polarity stripe */}
            <mesh position={[0.06, 0, 0.062]}>
              <planeGeometry args={[0.03, 0.18]} />
              <meshStandardMaterial color="#111" roughness={0.9} />
            </mesh>
            {/* Leads */}
            {[-0.1, 0.1].map((x, j) => (
              <mesh key={j} position={[x, 0, 0]}>
                <boxGeometry args={[0.08, 0.022, 0.015]} />
                <meshStandardMaterial color={PALETTE.pinMetal} roughness={0.1} metalness={1} />
              </mesh>
            ))}
          </group>
        )
      })}

      {/* Resistors on supply rails */}
      {Array.from({ length: 4 }, (_, i) => (
        <group key={`res-${i}`} position={[-7 + i * 4, 3.5, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.065, 0.065, 0.32, 10]} />
            <meshStandardMaterial color="#d4a060" roughness={0.5} metalness={0.1} />
          </mesh>
          {/* Color bands */}
          {[0.08, 0, -0.08].map((x, j) => (
            <mesh key={j} position={[x, 0, 0.066]}>
              <cylinderGeometry args={[0.067, 0.067, 0.04, 10]} />
              <meshStandardMaterial color={['#4a0', '#222', '#888'][j]} roughness={0.4} />
            </mesh>
          ))}
          {/* Leads */}
          {[-0.22, 0.22].map((x, j) => (
            <mesh key={j} position={[x, 0, 0]}>
              <cylinderGeometry args={[0.01, 0.01, 0.22, 6]} />
              <meshStandardMaterial color={PALETTE.pinMetal} roughness={0.1} metalness={0.95} />
            </mesh>
          ))}
        </group>
      ))}
    </>
  )
}

// ─── Lighting ─────────────────────────────────────────────────────────────────
function SceneLighting() {
  return (
    <>
      {/* Key light — warm white, upper right */}
      <directionalLight position={[10, 14, 8]} intensity={2.2} color="#fff8f0"
        castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-near={0.5} shadow-camera-far={60}
        shadow-camera-left={-20} shadow-camera-right={20}
        shadow-camera-top={12} shadow-camera-bottom={-12}
        shadow-bias={-0.001} />

      {/* Fill light — cool blue, left */}
      <directionalLight position={[-8, 6, 4]} intensity={0.6} color="#b8d8ff" />

      {/* Rim light — teal, from behind */}
      <directionalLight position={[0, -2, -10]} intensity={1.0} color="#80d8cc" />

      {/* Under light — bounce from PCB */}
      <pointLight position={[0, -5, 2]} intensity={0.4} color="#00ff80" distance={20} decay={2} />

      {/* Ambient — minimal */}
      <ambientLight intensity={0.08} color="#101828" />
    </>
  )
}

// ─── Idle scene (before simulate) ────────────────────────────────────────────
function IdleScene() {
  return (
    <>
      <SceneLighting />
      <OrbitControls enableDamping dampingFactor={0.04}
        minDistance={3} maxDistance={32} target={[0, -0.5, 0]} />
      <PCBBoard />
      <PassiveComponents />

      {/* Placeholder chip silhouettes */}
      {Array.from({ length: 8 }, (_, i) => {
        const [sx, sy, sz] = stagePos(i)
        return (
          <group key={i} position={[sx, sy, sz]}>
            {Object.entries(FA_GATES).map(([name, pos]) => (
              <mesh key={name} position={pos} castShadow>
                <boxGeometry args={[0.65, 0.38, 0.12]} />
                <meshStandardMaterial color="#0d1117" roughness={0.7} metalness={0.3}
                  transparent opacity={0.5} />
              </mesh>
            ))}
          </group>
        )
      })}

      <ContactShadows position={[0, -5.5, 0]} opacity={0.5} scale={30}
        blur={2.5} far={12} color="#000010" />
    </>
  )
}

// ─── Main scene ───────────────────────────────────────────────────────────────
export default function CircuitScene() {
  const {
    trace, faultTrace, showCriticalPath, mode,
    animationProgress, isAnimating, setAnimationProgress, setIsAnimating,
  } = useALUStore()

  const setActiveFaultStore = useALUStore(s => s.setActiveFault)

  useFrame((_, delta) => {
    if (isAnimating) {
      const next = Math.min(animationProgress + delta * 0.5, 1)
      setAnimationProgress(next)
      if (next >= 1) setIsAnimating(false)
    }
  })

  const activeTrace = mode === 'fault' && faultTrace
    ? faultTrace.faulted_trace : trace

  const criticalPathSet = useMemo(() => {
    const s = new Set<string>()
    activeTrace?.critical_path?.forEach(id => s.add(id))
    return s
  }, [activeTrace])

  const faultGateIds = useMemo(() => {
    const s = new Set<string>()
    if (mode === 'fault' && faultTrace) {
      const fault = faultTrace.fault_analysis?.fault
      if (fault) s.add(`XFA${fault.stage}.${fault.gate}`)
    }
    return s
  }, [mode, faultTrace])

  const faultPropagatedIds = useMemo(() => {
    const s = new Set<string>()
    if (mode === 'fault' && faultTrace) {
      faultTrace.fault_analysis?.propagation_path?.forEach(p => {
        if (p.fault_propagated) s.add(p.gate)
      })
    }
    return s
  }, [mode, faultTrace])

  const handleGateClick = (gateId: string) => {
    if (mode === 'fault') {
      const match = gateId.match(/XFA(\d+)\.(XN\d+)/)
      if (match) {
        setActiveFaultStore({ stage: parseInt(match[1]), gate: match[2],
          type: 'stuck_at_0', id: `${gateId}_stuck_at_0`,
          description: `${match[2]} in stage ${match[1]}` })
      }
    }
  }

  if (!activeTrace) return <IdleScene />

  const stages = activeTrace.stages.filter(s => s.type === 'full_adder')
  const logicStages = activeTrace.stages.filter(s => s.type.startsWith('logic_'))
  const resultBits = activeTrace.result_bits ?? []
  const overflow = activeTrace.overflow ?? 0

  return (
    <>
      <SceneLighting />
      <OrbitControls enableDamping dampingFactor={0.04}
        minDistance={3} maxDistance={38} target={[0, -0.5, 0]} />

      <PCBBoard />
      <PassiveComponents />

      {/* ADD: show FA stages */}
      {stages.map(stage => (
        <FAStage key={stage.stage_id} stage={stage}
          criticalPath={criticalPathSet} showCriticalPath={showCriticalPath}
          faultGateIds={faultGateIds} faultPropagatedIds={faultPropagatedIds}
          animProgress={animationProgress} onGateClick={handleGateClick} />
      ))}

      {/* Logic ops: show chips in a row */}
      {logicStages.length > 0 && logicStages.map((stage, i) => {
        const [sx] = stagePos(i)
        return (
          <group key={`logic-${i}`} position={[sx, 0.3, 0]}>
            {stage.gates.slice(0, 3).map((gate, j) => (
              <ChipIC key={gate.id}
                position={[0, (j - 1) * 0.7, 0]}
                gateId={gate.id} gateType={gate.type}
                active={gate.active && animationProgress > 0.3}
                onClick={handleGateClick} />
            ))}
          </group>
        )
      })}

      {/* Carry bus between stages */}
      {stages.length > 1 && (
        <CarryBus stages={stages} showCriticalPath={showCriticalPath}
          criticalPath={criticalPathSet} animProgress={animationProgress} />
      )}

      {/* Output LED display */}
      <OutputDisplay resultBits={resultBits} overflow={overflow} />

      <ContactShadows position={[0, -5.5, 0]} opacity={0.5} scale={30}
        blur={2.5} far={12} color="#000010" />
    </>
  )
}
