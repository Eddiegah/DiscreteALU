'use client'

import { useRef, useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, Environment, ContactShadows } from '@react-three/drei'
import * as THREE from 'three'

import { GateModel, Wire, SignalPulse, LED, PALETTE } from './TransistorModel'
import { useALUStore } from '../lib/store'
import type { Stage, Gate } from '../lib/types'

// ─── Layout constants ─────────────────────────────────────────────────────────
const STAGE_SPACING_X = 2.0    // horizontal spacing between FA stages
const STAGE_OFFSET_Y = 0       // all stages on same Y (can fan out for clarity)
const GATE_SPACING_Y = 0.8     // vertical spacing within a stage
const FA_STAGE_COLS = 2        // gates per column within a stage

// Gate layout within a single full-adder stage
const FA_GATE_POSITIONS: Record<string, [number, number, number]> = {
  XN1: [-0.45, 1.2, 0],
  XN2: [-0.45, 0.4, 0],
  XN3: [0.45, 0.4, 0],
  XN4: [0, -0.3, 0],
  XN5: [0, -1.0, 0],
  XN6: [-0.45, -1.6, 0],
  XN7: [0.45, -1.6, 0],
  XN8: [0, -2.2, 0],
  XN9: [0.9, -1.0, 0],
}

function stageWorldPos(stageId: number): [number, number, number] {
  return [stageId * STAGE_SPACING_X - 7, 0, 0]
}

function gateWorldPos(stageId: number, gateName: string): [number, number, number] {
  const [sx, sy, sz] = stageWorldPos(stageId)
  const local = FA_GATE_POSITIONS[gateName] ?? [0, 0, 0]
  return [sx + local[0], sy + local[1], sz + local[2]]
}

// ─── One Full Adder stage group ────────────────────────────────────────────────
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
  stage,
  criticalPath,
  showCriticalPath,
  faultGateIds,
  faultPropagatedIds,
  animProgress,
  onGateClick,
}: FAStageProps) {
  const { stage_id } = stage
  const [sx, sy, sz] = stageWorldPos(stage_id)

  // Stage label plane
  return (
    <group position={[sx, sy, sz]}>
      {/* Stage backdrop */}
      <mesh position={[0, -0.5, -0.15]} receiveShadow>
        <boxGeometry args={[2.0, 5.0, 0.05]} />
        <meshStandardMaterial
          color={PALETTE.base}
          roughness={0.95}
          metalness={0}
          transparent
          opacity={0.7}
        />
      </mesh>

      {/* Stage border — rendered as thin outline mesh */}
      <mesh position={[0, -0.5, -0.13]}>
        <boxGeometry args={[2.02, 5.02, 0.01]} />
        <meshStandardMaterial
          color={PALETTE.inactive}
          roughness={1}
          transparent
          opacity={0.3}
          wireframe
        />
      </mesh>

      {/* Gates */}
      {stage.gates.map((gate) => {
        const shortName = gate.id.split('.').pop() ?? gate.id
        const localPos = FA_GATE_POSITIONS[shortName] ?? [0, 0, 0]
        const isCritical = showCriticalPath && criticalPath.has(gate.id)
        const isFaulted = faultGateIds.has(gate.id)
        const isPropagated = faultPropagatedIds.has(gate.id)

        // Animate: only show gate as active if animation has reached it
        const gateActivationTime = gate.cumulative_delay_ns
        const maxDelay = stage.gates.reduce(
          (m, g) => Math.max(m, g.cumulative_delay_ns), 0.01
        )
        const gateProgress = gateActivationTime / maxDelay
        const isAnimActive = gate.active && animProgress >= gateProgress

        return (
          <GateModel
            key={gate.id}
            position={localPos as [number, number, number]}
            gateId={gate.id}
            gateType={gate.type}
            active={isAnimActive}
            onCriticalPath={isCritical}
            faulted={isFaulted}
            faultPropagated={isPropagated}
            onClick={onGateClick}
          />
        )
      })}

      {/* Internal wires — key signal paths */}
      <InternalWires stage={stage} showCriticalPath={showCriticalPath} criticalPath={criticalPath} animProgress={animProgress} />
    </group>
  )
}

// Internal wiring for one FA stage
function InternalWires({ stage, showCriticalPath, criticalPath, animProgress }: {
  stage: Stage
  showCriticalPath: boolean
  criticalPath: Set<string>
  animProgress: number
}) {
  // Key connections in the 9-NAND FA
  const connections = [
    { from: 'XN1', to: 'XN2', node: 'w1' },
    { from: 'XN1', to: 'XN3', node: 'w1' },
    { from: 'XN2', to: 'XN4', node: 'w2' },
    { from: 'XN3', to: 'XN4', node: 'w3' },
    { from: 'XN4', to: 'XN5', node: 'w4' },
    { from: 'XN5', to: 'XN6', node: 'w5' },
    { from: 'XN5', to: 'XN7', node: 'w5' },
    { from: 'XN6', to: 'XN8', node: 'w6' },
    { from: 'XN7', to: 'XN8', node: 'w7' },
    { from: 'XN1', to: 'XN9', node: 'w1' },
    { from: 'XN5', to: 'XN9', node: 'w5' },
  ]

  const gateMap = useMemo(() => {
    const m = new Map<string, Gate>()
    stage.gates.forEach((g) => {
      const short = g.id.split('.').pop() ?? g.id
      m.set(short, g)
    })
    return m
  }, [stage.gates])

  return (
    <>
      {connections.map(({ from, to, node }) => {
        const fromPos = FA_GATE_POSITIONS[from]
        const toPos = FA_GATE_POSITIONS[to]
        if (!fromPos || !toPos) return null

        const fromGate = gateMap.get(from)
        const isCritical = showCriticalPath && (
          criticalPath.has(`XFA${stage.stage_id}.${from}`) ||
          criticalPath.has(`XFA${stage.stage_id}.${to}`)
        )
        const fromActive = fromGate?.active ?? false
        const nodeVal = stage.node_values?.[node] ?? 0

        // Mid-point for wire routing (simple L-route)
        const midX = (fromPos[0] + toPos[0]) / 2
        const start: [number, number, number] = [fromPos[0] + 0.35, fromPos[1], 0.02]
        const end: [number, number, number] = [toPos[0] - 0.35, toPos[1], 0.02]

        return (
          <Wire
            key={`${from}-${to}`}
            start={start}
            end={end}
            active={fromActive && nodeVal === 1 && animProgress > 0.2}
            critical={isCritical}
          />
        )
      })}
    </>
  )
}

// ─── Inter-stage carry wires ───────────────────────────────────────────────────
function CarryWires({
  stages,
  showCriticalPath,
  criticalPath,
  animProgress,
}: {
  stages: Stage[]
  showCriticalPath: boolean
  criticalPath: Set<string>
  animProgress: number
}) {
  return (
    <>
      {stages.slice(0, -1).map((stage, i) => {
        const fromStageX = stageWorldPos(i)[0]
        const toStageX = stageWorldPos(i + 1)[0]
        const coutLocalY = FA_GATE_POSITIONS['XN9'][1]
        const cinLocalY = FA_GATE_POSITIONS['XN5'][1]

        const carryActive = stage.outputs?.cout === 1

        const start: [number, number, number] = [fromStageX + 0.9 + 0.35, coutLocalY, 0.05]
        const end: [number, number, number] = [toStageX - 0.45 - 0.35, cinLocalY, 0.05]

        const isCritical = showCriticalPath && (
          criticalPath.has(`XFA${i}.XN9`) || criticalPath.has(`XFA${i + 1}.XN5`)
        )

        return (
          <Wire
            key={`carry-${i}`}
            start={start}
            end={end}
            active={carryActive && animProgress > (i + 1) / stages.length}
            critical={isCritical}
          />
        )
      })}
    </>
  )
}

// ─── Output LED row ────────────────────────────────────────────────────────────
function OutputLEDs({ resultBits, overflow }: { resultBits: number[]; overflow: number }) {
  return (
    <group position={[0, -4.5, 0]}>
      {resultBits.map((bit, i) => (
        <LED
          key={i}
          position={[i * 0.55 - 1.925 + i * STAGE_SPACING_X / 8, 0, 0]}
          on={bit === 1}
          bit={i}
        />
      ))}
      {/* Overflow LED */}
      <LED position={[8 * 0.55 + 0.3, 0, 0]} on={overflow === 1} bit={8} />
    </group>
  )
}

// ─── PCB substrate ────────────────────────────────────────────────────────────
function PCBSubstrate() {
  return (
    <mesh position={[0, -0.5, -0.25]} receiveShadow>
      <boxGeometry args={[18, 7.5, 0.1]} />
      <meshStandardMaterial
        color="#1b2838"
        roughness={0.9}
        metalness={0.05}
      />
    </mesh>
  )
}

// ─── Lighting ─────────────────────────────────────────────────────────────────
function SceneLighting() {
  return (
    <>
      {/* Three-point lighting setup */}

      {/* Key light — warm, from upper-right front */}
      <directionalLight
        position={[8, 10, 6]}
        intensity={1.8}
        color="#fff5e0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-near={0.1}
        shadow-camera-far={50}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={10}
        shadow-camera-bottom={-10}
      />

      {/* Fill light — cool, from left, lower intensity */}
      <directionalLight
        position={[-6, 4, 3]}
        intensity={0.7}
        color="#c8d8ff"
      />

      {/* Rim light — behind circuit, creates edge definition */}
      <directionalLight
        position={[0, -3, -8]}
        intensity={0.9}
        color="#80cbc4"
      />

      {/* Ambient — very low, just lifts deep shadows */}
      <ambientLight intensity={0.12} color="#1a2030" />
    </>
  )
}

// ─── Main scene ───────────────────────────────────────────────────────────────
export default function CircuitScene() {
  const {
    trace,
    faultTrace,
    showCriticalPath,
    activeFault,
    mode,
    animationProgress,
    isAnimating,
    setAnimationProgress,
    setIsAnimating,
  } = useALUStore()

  const setActiveFaultStore = useALUStore((s) => s.setActiveFault)

  // Animate signal progress
  useFrame((_, delta) => {
    if (isAnimating) {
      const next = Math.min(animationProgress + delta * 0.6, 1)
      setAnimationProgress(next)
      if (next >= 1) setIsAnimating(false)
    }
  })

  // Determine which trace to show
  const activeTrace = mode === 'fault' && faultTrace
    ? faultTrace.faulted_trace
    : trace

  // Build sets for critical path and fault highlighting
  const criticalPathSet = useMemo(() => {
    const s = new Set<string>()
    if (activeTrace?.critical_path) {
      activeTrace.critical_path.forEach((id) => s.add(id))
    }
    return s
  }, [activeTrace])

  const faultGateIds = useMemo(() => {
    const s = new Set<string>()
    if (mode === 'fault' && faultTrace) {
      const fault = faultTrace.fault_analysis?.fault
      if (fault) {
        s.add(`XFA${fault.stage}.${fault.gate}`)
      }
    }
    return s
  }, [mode, faultTrace])

  const faultPropagatedIds = useMemo(() => {
    const s = new Set<string>()
    if (mode === 'fault' && faultTrace) {
      faultTrace.fault_analysis?.propagation_path?.forEach((p) => {
        if (p.fault_propagated) s.add(p.gate)
      })
    }
    return s
  }, [mode, faultTrace])

  const handleGateClick = (gateId: string) => {
    if (mode === 'fault') {
      // Parse gate ID to extract stage and gate name
      const match = gateId.match(/XFA(\d+)\.(XN\d+)/)
      if (match) {
        const stage = parseInt(match[1])
        const gate = match[2]
        setActiveFaultStore({
          stage,
          gate,
          type: 'stuck_at_0',
          id: `${gateId}_stuck_at_0`,
          description: `Gate ${gate} in stage ${stage}`,
        })
      }
    }
  }

  if (!activeTrace) {
    // Empty scene — show just the substrate and lights waiting for simulation
    return (
      <>
        <SceneLighting />
        <OrbitControls
          enableDamping
          dampingFactor={0.05}
          minDistance={4}
          maxDistance={30}
          target={[0, -0.5, 0]}
        />
        <PCBSubstrate />
        <ContactShadows
          position={[0, -5, 0]}
          opacity={0.4}
          scale={25}
          blur={2}
          far={10}
          color="#000020"
        />
        {/* Waiting message mesh — simple plane */}
        <mesh position={[0, 0, 0]}>
          <planeGeometry args={[8, 1]} />
          <meshStandardMaterial color={PALETTE.inactive} roughness={0.95} transparent opacity={0.4} />
        </mesh>
      </>
    )
  }

  const stages = activeTrace.stages.filter((s) => s.type === 'full_adder')
  const resultBits = activeTrace.result_bits ?? []
  const overflow = activeTrace.overflow ?? 0

  return (
    <>
      <SceneLighting />

      <OrbitControls
        enableDamping
        dampingFactor={0.05}
        minDistance={4}
        maxDistance={35}
        target={[0, -0.5, 0]}
      />

      <PCBSubstrate />

      <ContactShadows
        position={[0, -5, 0]}
        opacity={0.35}
        scale={25}
        blur={2}
        far={10}
        color="#000020"
      />

      {/* FA stages — only render for ADD (8 stages); logic ops show simplified view */}
      {stages.map((stage) => (
        <FAStage
          key={stage.stage_id}
          stage={stage}
          criticalPath={criticalPathSet}
          showCriticalPath={showCriticalPath}
          faultGateIds={faultGateIds}
          faultPropagatedIds={faultPropagatedIds}
          animProgress={animationProgress}
          onGateClick={handleGateClick}
        />
      ))}

      {/* Logic operation stages */}
      {activeTrace.stages
        .filter((s) => s.type.startsWith('logic_'))
        .map((stage, i) => (
          <group key={`logic-${i}`} position={[i * STAGE_SPACING_X - 7, 0, 0]}>
            {stage.gates.map((gate) => (
              <GateModel
                key={gate.id}
                position={[0, i * 0.5 - 1.5, 0]}
                gateId={gate.id}
                gateType={gate.type}
                active={gate.active && animationProgress > 0.3}
                onClick={handleGateClick}
              />
            ))}
          </group>
        ))}

      {/* Inter-stage carry wires */}
      {stages.length > 1 && (
        <CarryWires
          stages={stages}
          showCriticalPath={showCriticalPath}
          criticalPath={criticalPathSet}
          animProgress={animationProgress}
        />
      )}

      {/* Output LEDs */}
      <OutputLEDs resultBits={resultBits} overflow={overflow} />
    </>
  )
}
