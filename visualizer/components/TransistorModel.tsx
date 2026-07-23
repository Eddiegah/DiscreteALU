'use client'

import { useRef, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

// Color palette — consistent across the entire scene
export const PALETTE = {
  base: '#1a1f2e',          // dark charcoal substrate
  inactive: '#2d3550',      // inactive gate — muted blue-grey
  active: '#4fc3f7',        // active/conducting — cool cyan
  critical: '#ff9800',      // critical path — warm amber
  fault: '#ef5350',         // faulted transistor — alert red
  faultPropagated: '#ff7043', // propagated fault — orange
  wire: '#37474f',          // wire — dark slate
  wireActive: '#80deea',    // active wire — teal
  chip: '#263238',          // chip body — very dark teal
  chipEdge: '#546e7a',      // chip edge/pin — medium grey-blue
  led: '#b9f6ca',           // LED indicator — pale green
  ledOn: '#69f0ae',         // LED on — bright green
}

interface TransistorModelProps {
  position: [number, number, number]
  rotation?: [number, number, number]
  scale?: number
  type: 'PMOS' | 'NMOS'
  conducting: boolean
  faulted?: boolean
  faultType?: 'stuck_at_0' | 'stuck_at_1'
  id?: string
  onClick?: (id: string) => void
}

export function TransistorModel({
  position,
  rotation = [0, 0, 0],
  scale = 1,
  type,
  conducting,
  faulted = false,
  faultType,
  id = '',
  onClick,
}: TransistorModelProps) {
  const bodyRef = useRef<THREE.Mesh>(null)
  const glowRef = useRef<THREE.Mesh>(null)

  // Determine color
  const color = faulted
    ? PALETTE.fault
    : conducting
    ? PALETTE.active
    : PALETTE.inactive

  // Pulse animation for conducting transistors
  useFrame((state) => {
    if (!glowRef.current) return
    const t = state.clock.getElapsedTime()
    if (conducting && !faulted) {
      const pulse = 0.6 + 0.4 * Math.sin(t * 4)
      glowRef.current.scale.setScalar(pulse)
      ;(glowRef.current.material as THREE.MeshStandardMaterial).opacity = 0.15 * pulse
    } else if (faulted) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 8)
      glowRef.current.scale.setScalar(1 + pulse * 0.3)
      ;(glowRef.current.material as THREE.MeshStandardMaterial).opacity = 0.25 * pulse
    } else {
      glowRef.current.scale.setScalar(0.8)
      ;(glowRef.current.material as THREE.MeshStandardMaterial).opacity = 0
    }
  })

  return (
    <group
      position={position}
      rotation={rotation}
      scale={scale}
      onClick={() => onClick?.(id)}
    >
      {/* Main transistor body — matte rectangular prism */}
      <mesh ref={bodyRef} castShadow receiveShadow>
        <boxGeometry args={[0.3, 0.5, 0.2]} />
        <meshStandardMaterial
          color={color}
          roughness={0.85}
          metalness={0.15}
        />
      </mesh>

      {/* Gate terminal — thin horizontal bar across the body */}
      <mesh position={[0, 0, 0.12]} castShadow>
        <boxGeometry args={[0.4, 0.06, 0.04]} />
        <meshStandardMaterial
          color={conducting ? PALETTE.active : PALETTE.chipEdge}
          roughness={0.6}
          metalness={0.4}
          emissive={conducting ? PALETTE.active : '#000000'}
          emissiveIntensity={conducting ? 0.3 : 0}
        />
      </mesh>

      {/* Source/Drain pins */}
      {[-0.2, 0.2].map((y, i) => (
        <mesh key={i} position={[0.2, y, 0]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, 0.15, 6]} />
          <meshStandardMaterial
            color={PALETTE.chipEdge}
            roughness={0.5}
            metalness={0.6}
          />
        </mesh>
      ))}

      {/* PMOS indicator stripe */}
      {type === 'PMOS' && (
        <mesh position={[0, 0.28, 0.01]}>
          <boxGeometry args={[0.28, 0.04, 0.01]} />
          <meshStandardMaterial color="#80cbc4" roughness={0.9} metalness={0} />
        </mesh>
      )}

      {/* Glow sphere for conducting/fault state */}
      <mesh ref={glowRef}>
        <sphereGeometry args={[0.35, 8, 8]} />
        <meshStandardMaterial
          color={faulted ? PALETTE.fault : PALETTE.active}
          transparent
          opacity={0}
          roughness={1}
          metalness={0}
          side={THREE.BackSide}
        />
      </mesh>
    </group>
  )
}

// ─── NAND2 Gate group ──────────────────────────────────────────────────────────
interface GateModelProps {
  position: [number, number, number]
  gateId: string
  gateType: string
  active: boolean
  onCriticalPath?: boolean
  faulted?: boolean
  faultPropagated?: boolean
  onClick?: (gateId: string) => void
}

export function GateModel({
  position,
  gateId,
  gateType,
  active,
  onCriticalPath = false,
  faulted = false,
  faultPropagated = false,
  onClick,
}: GateModelProps) {
  const chipRef = useRef<THREE.Mesh>(null)
  const emissiveRef = useRef<THREE.MeshStandardMaterial>(null)

  const baseColor = faulted
    ? PALETTE.fault
    : faultPropagated
    ? PALETTE.faultPropagated
    : onCriticalPath
    ? PALETTE.critical
    : active
    ? PALETTE.active
    : PALETTE.chip

  const emissiveColor = faulted
    ? PALETTE.fault
    : faultPropagated
    ? PALETTE.faultPropagated
    : onCriticalPath && active
    ? PALETTE.critical
    : active
    ? PALETTE.active
    : '#000000'

  useFrame((state) => {
    if (!emissiveRef.current) return
    const t = state.clock.getElapsedTime()

    if (faulted) {
      emissiveRef.current.emissiveIntensity = 0.4 + 0.4 * Math.sin(t * 6)
    } else if (onCriticalPath) {
      emissiveRef.current.emissiveIntensity = active ? 0.35 : 0.1
    } else {
      emissiveRef.current.emissiveIntensity = active ? 0.25 : 0
    }
  })

  return (
    <group position={position} onClick={() => onClick?.(gateId)}>
      {/* Chip body */}
      <mesh ref={chipRef} castShadow receiveShadow>
        <boxGeometry args={[0.7, 0.4, 0.15]} />
        <meshStandardMaterial
          ref={emissiveRef}
          color={baseColor}
          roughness={0.8}
          metalness={0.2}
          emissive={emissiveColor}
          emissiveIntensity={0}
        />
      </mesh>

      {/* Pin row — left side (inputs) */}
      {[-0.1, 0.1].map((y, i) => (
        <mesh key={`in-${i}`} position={[-0.45, y, 0]}>
          <boxGeometry args={[0.12, 0.03, 0.03]} />
          <meshStandardMaterial color={PALETTE.chipEdge} roughness={0.5} metalness={0.7} />
        </mesh>
      ))}

      {/* Pin — right side (output) */}
      <mesh position={[0.45, 0, 0]}>
        <boxGeometry args={[0.12, 0.03, 0.03]} />
        <meshStandardMaterial color={PALETTE.chipEdge} roughness={0.5} metalness={0.7} />
      </mesh>

      {/* Gate label indicator — small colored dot */}
      <mesh position={[0, 0, 0.09]}>
        <circleGeometry args={[0.06, 8]} />
        <meshStandardMaterial
          color={active ? PALETTE.active : PALETTE.inactive}
          emissive={active ? PALETTE.active : '#000000'}
          emissiveIntensity={active ? 0.5 : 0}
          roughness={0.9}
          metalness={0}
        />
      </mesh>
    </group>
  )
}

// ─── Signal wire ───────────────────────────────────────────────────────────────
interface WireProps {
  start: [number, number, number]
  end: [number, number, number]
  active: boolean
  critical?: boolean
  faultPropagated?: boolean
  animProgress?: number  // 0-1 for signal travel animation
}

export function Wire({
  start,
  end,
  active,
  critical = false,
  faultPropagated = false,
  animProgress = 1,
}: WireProps) {
  const points = useMemo(
    () => [new THREE.Vector3(...start), new THREE.Vector3(...end)],
    [start, end]
  )

  const color = faultPropagated
    ? PALETTE.faultPropagated
    : critical
    ? PALETTE.critical
    : active
    ? PALETTE.wireActive
    : PALETTE.wire

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry().setFromPoints(points)
    return geo
  }, [points])

  return (
    <primitive object={new THREE.Line(
      geometry,
      new THREE.LineBasicMaterial({ color })
    )} />
  )
}

// ─── Signal pulse (animated dot traveling along a wire) ────────────────────────
interface SignalPulseProps {
  start: [number, number, number]
  end: [number, number, number]
  progress: number  // 0-1
  active: boolean
  faulted?: boolean
}

export function SignalPulse({
  start,
  end,
  progress,
  active,
  faulted = false,
}: SignalPulseProps) {
  const pos: [number, number, number] = [
    start[0] + (end[0] - start[0]) * progress,
    start[1] + (end[1] - start[1]) * progress,
    start[2] + (end[2] - start[2]) * progress,
  ]

  if (!active && !faulted) return null

  return (
    <mesh position={pos}>
      <sphereGeometry args={[0.06, 8, 8]} />
      <meshStandardMaterial
        color={faulted ? PALETTE.fault : PALETTE.active}
        emissive={faulted ? PALETTE.fault : PALETTE.active}
        emissiveIntensity={1.2}
        roughness={0.2}
        metalness={0.3}
      />
    </mesh>
  )
}

// ─── LED output indicator ──────────────────────────────────────────────────────
interface LEDProps {
  position: [number, number, number]
  on: boolean
  bit: number
  label?: string
}

export function LED({ position, on, bit }: LEDProps) {
  const glowRef = useRef<THREE.Mesh>(null)

  useFrame((state) => {
    if (!glowRef.current) return
    if (on) {
      const t = state.clock.getElapsedTime()
      ;(glowRef.current.material as THREE.MeshStandardMaterial).emissiveIntensity =
        0.8 + 0.2 * Math.sin(t * 2)
    } else {
      ;(glowRef.current.material as THREE.MeshStandardMaterial).emissiveIntensity = 0
    }
  })

  return (
    <group position={position}>
      {/* LED housing */}
      <mesh castShadow>
        <cylinderGeometry args={[0.08, 0.1, 0.12, 8]} />
        <meshStandardMaterial
          color={on ? PALETTE.ledOn : PALETTE.chip}
          roughness={0.7}
          metalness={0.1}
        />
      </mesh>
      {/* LED lens */}
      <mesh ref={glowRef} position={[0, 0.08, 0]}>
        <sphereGeometry args={[0.07, 8, 8]} />
        <meshStandardMaterial
          color={on ? PALETTE.ledOn : PALETTE.inactive}
          emissive={PALETTE.ledOn}
          emissiveIntensity={0}
          roughness={0.2}
          metalness={0}
          transparent
          opacity={0.9}
        />
      </mesh>
    </group>
  )
}
