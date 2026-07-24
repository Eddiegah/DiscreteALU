'use client'

import { useRef, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox, Torus } from '@react-three/drei'
import * as THREE from 'three'

// ─── Design system palette ────────────────────────────────────────────────────
export const PALETTE = {
  pcbGreen:       '#0d2b1a',   // PCB substrate — deep forest green
  pcbTrace:       '#b5a642',   // gold copper trace
  pcbTraceDim:    '#5a4e1a',   // dim trace
  chipBody:       '#1a1a2e',   // IC body — near black with blue tint
  chipBodyActive: '#0f3460',   // active IC
  pinMetal:       '#c0c0c0',   // silver IC pins
  pinGold:        '#ffd700',   // gold conducting pin
  transistorSi:   '#2d3561',   // silicon transistor body
  transistorGate: '#6c63ff',   // gate electrode — purple
  transistorActive:'#00d4ff',  // conducting channel — electric blue
  ledHousing:     '#1a1a1a',   // LED black housing
  ledLensGreen:   '#00ff7f',   // LED lens green
  ledLensRed:     '#ff2d55',   // LED lens red (overflow)
  ledLensOff:     '#1a1a1a',   // LED off
  critical:       '#ff9500',   // amber — critical path
  fault:          '#ff3b30',   // red — fault
  faultPropagated:'#ff6b35',   // orange — propagated fault
  wireHi:         '#00d4ff',   // logic HIGH wire
  wireLo:         '#1e3a4a',   // logic LOW wire
  wireCritical:   '#ff9500',   // critical path wire
  wireFault:      '#ff3b30',   // fault wire
  silk:           '#e8e8d0',   // PCB silkscreen white
  via:            '#c0a000',   // PCB via
  bg:             '#060c0f',   // scene background
}

// ─── MOSFET Transistor (realistic) ───────────────────────────────────────────
interface MosfetProps {
  position: [number, number, number]
  rotation?: [number, number, number]
  type: 'PMOS' | 'NMOS'
  conducting: boolean
  faulted?: boolean
  id?: string
  onClick?: (id: string) => void
  scale?: number
}

export function Mosfet({
  position, rotation = [0, 0, 0], type, conducting,
  faulted = false, id = '', onClick, scale = 1
}: MosfetProps) {
  const channelRef = useRef<THREE.Mesh>(null)
  const glowRef = useRef<THREE.PointLight>(null)

  const isP = type === 'PMOS'
  const bodyColor = faulted ? PALETTE.fault
    : conducting ? PALETTE.transistorActive : PALETTE.transistorSi
  const gateColor = isP ? '#ff6b9e' : '#6c63ff'

  useFrame(({ clock }) => {
    if (!channelRef.current) return
    const mat = channelRef.current.material as THREE.MeshStandardMaterial
    const t = clock.getElapsedTime()
    if (conducting && !faulted) {
      mat.emissiveIntensity = 0.4 + 0.3 * Math.sin(t * 5)
    } else if (faulted) {
      mat.emissiveIntensity = 0.6 + 0.4 * Math.sin(t * 10)
    } else {
      mat.emissiveIntensity = 0
    }
    if (glowRef.current) {
      glowRef.current.intensity = conducting ? (0.3 + 0.2 * Math.sin(t * 5)) : 0
    }
  })

  return (
    <group position={position} rotation={rotation} scale={scale}
      onClick={() => onClick?.(id)}>

      {/* Silicon die body */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.22, 0.38, 0.08]} />
        <meshStandardMaterial color={bodyColor} roughness={0.3} metalness={0.6}
          emissive={bodyColor} emissiveIntensity={0} />
      </mesh>

      {/* Gate oxide — thin strip across the middle */}
      <mesh position={[0, 0, 0.05]}>
        <boxGeometry args={[0.28, 0.055, 0.012]} />
        <meshStandardMaterial color={gateColor} roughness={0.1} metalness={0.9}
          emissive={gateColor} emissiveIntensity={0.4} />
      </mesh>

      {/* Gate lead coming out the front */}
      <mesh position={[0, 0, 0.085]}>
        <boxGeometry args={[0.04, 0.055, 0.025]} />
        <meshStandardMaterial color={PALETTE.pinGold} roughness={0.1} metalness={1.0} />
      </mesh>

      {/* Conducting channel (lights up when active) */}
      <mesh ref={channelRef} position={[0, 0, 0.04]}>
        <boxGeometry args={[0.14, 0.038, 0.005]} />
        <meshStandardMaterial
          color={conducting ? PALETTE.transistorActive : '#001a26'}
          emissive={conducting ? PALETTE.transistorActive : '#000000'}
          emissiveIntensity={0}
          roughness={0.1} metalness={0.8} transparent opacity={0.9} />
      </mesh>

      {/* Source pin (bottom) */}
      <mesh position={[0, -0.24, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 0.12, 6]} />
        <meshStandardMaterial color={PALETTE.pinMetal} roughness={0.2} metalness={0.95} />
      </mesh>

      {/* Drain pin (top) */}
      <mesh position={[0, 0.24, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 0.12, 6]} />
        <meshStandardMaterial color={PALETTE.pinMetal} roughness={0.2} metalness={0.95} />
      </mesh>

      {/* P/N indicator ring */}
      <mesh position={[0, 0.2, 0.04]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.04, 0.008, 8, 16]} />
        <meshStandardMaterial color={isP ? '#ff6b9e' : '#6c63ff'}
          emissive={isP ? '#ff6b9e' : '#6c63ff'} emissiveIntensity={0.5}
          roughness={0.3} metalness={0.7} />
      </mesh>

      {/* Glow point light when conducting */}
      <pointLight ref={glowRef} position={[0, 0, 0.1]}
        color={faulted ? PALETTE.fault : PALETTE.transistorActive}
        intensity={0} distance={0.8} decay={2} />
    </group>
  )
}

// ─── IC Chip (DIP/SOIC style — looks like a real logic gate IC) ───────────────
interface ChipProps {
  position: [number, number, number]
  gateId: string
  gateType: string
  active: boolean
  onCriticalPath?: boolean
  faulted?: boolean
  faultPropagated?: boolean
  pinCount?: number
  onClick?: (gateId: string) => void
  scale?: number
}

export function ChipIC({
  position, gateId, gateType, active,
  onCriticalPath = false, faulted = false,
  faultPropagated = false, pinCount = 4,
  onClick, scale = 1,
}: ChipProps) {
  const bodyMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const topDotRef = useRef<THREE.Mesh>(null)
  const glowRef = useRef<THREE.PointLight>(null)

  const W = 0.65, H = 0.38, D = 0.12
  const pinsPerSide = pinCount / 2

  const bodyColor = faulted ? '#3d0000'
    : faultPropagated ? '#3d1a00'
    : onCriticalPath ? '#2d1800'
    : active ? '#001826'
    : '#0d1117'

  const accentColor = faulted ? PALETTE.fault
    : faultPropagated ? PALETTE.faultPropagated
    : onCriticalPath ? PALETTE.critical
    : active ? PALETTE.transistorActive
    : '#2a3a4a'

  useFrame(({ clock }) => {
    if (!bodyMatRef.current) return
    const t = clock.getElapsedTime()
    if (faulted) {
      bodyMatRef.current.emissiveIntensity = 0.3 + 0.3 * Math.sin(t * 8)
    } else if (active && onCriticalPath) {
      bodyMatRef.current.emissiveIntensity = 0.2 + 0.15 * Math.sin(t * 3)
    } else {
      bodyMatRef.current.emissiveIntensity = active ? 0.15 : 0
    }
    if (glowRef.current) {
      glowRef.current.intensity = active ? (0.4 + 0.2 * Math.sin(t * 4)) : 0
    }
    if (topDotRef.current) {
      const dotMat = topDotRef.current.material as THREE.MeshStandardMaterial
      dotMat.emissiveIntensity = active ? (0.8 + 0.2 * Math.sin(t * 4)) : 0.05
    }
  })

  // Pin positions on left and right sides
  const leftPins = Array.from({ length: pinsPerSide }, (_, i) => {
    const spacing = H / (pinsPerSide + 1)
    return (i + 1) * spacing - H / 2
  })

  return (
    <group position={position} scale={scale} onClick={() => onClick?.(gateId)}>

      {/* IC body — slightly rounded black rectangle */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[W, H, D]} />
        <meshStandardMaterial
          ref={bodyMatRef}
          color={bodyColor}
          roughness={0.6}
          metalness={0.3}
          emissive={accentColor}
          emissiveIntensity={0}
        />
      </mesh>

      {/* Top surface marking — notch on left end */}
      <mesh position={[-W / 2 + 0.055, 0, D / 2 + 0.001]}>
        <circleGeometry args={[0.028, 16]} />
        <meshStandardMaterial color="#444" roughness={0.9} metalness={0} />
      </mesh>

      {/* Gate type label area — colored stripe on top */}
      <mesh position={[0, 0, D / 2 + 0.001]}>
        <planeGeometry args={[W - 0.04, 0.06]} />
        <meshStandardMaterial
          color={accentColor} roughness={0.5} metalness={0.2}
          emissive={accentColor} emissiveIntensity={0.3} transparent opacity={0.7} />
      </mesh>

      {/* Activity LED dot on top */}
      <mesh ref={topDotRef} position={[W / 2 - 0.06, 0, D / 2 + 0.002]}>
        <circleGeometry args={[0.018, 16]} />
        <meshStandardMaterial
          color={accentColor} roughness={0.1}
          emissive={accentColor} emissiveIntensity={0.05} />
      </mesh>

      {/* Left pins */}
      {leftPins.map((y, i) => (
        <group key={`lp-${i}`}>
          <mesh position={[-W / 2 - 0.055, y, -D / 2 + 0.02]}>
            <boxGeometry args={[0.1, 0.022, 0.016]} />
            <meshStandardMaterial
              color={active ? PALETTE.pinGold : PALETTE.pinMetal}
              roughness={0.1} metalness={1.0}
              emissive={active ? PALETTE.pinGold : '#000'}
              emissiveIntensity={active ? 0.2 : 0} />
          </mesh>
          {/* Pin foot bend down */}
          <mesh position={[-W / 2 - 0.1, y - 0.025, -D / 2 + 0.02]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.011, 0.011, 0.04, 8]} />
            <meshStandardMaterial color={PALETTE.pinMetal} roughness={0.1} metalness={0.95} />
          </mesh>
        </group>
      ))}

      {/* Right pins */}
      {leftPins.map((y, i) => (
        <group key={`rp-${i}`}>
          <mesh position={[W / 2 + 0.055, y, -D / 2 + 0.02]}>
            <boxGeometry args={[0.1, 0.022, 0.016]} />
            <meshStandardMaterial
              color={active ? PALETTE.pinGold : PALETTE.pinMetal}
              roughness={0.1} metalness={1.0}
              emissive={active ? PALETTE.pinGold : '#000'}
              emissiveIntensity={active ? 0.2 : 0} />
          </mesh>
          <mesh position={[W / 2 + 0.1, y - 0.025, -D / 2 + 0.02]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.011, 0.011, 0.04, 8]} />
            <meshStandardMaterial color={PALETTE.pinMetal} roughness={0.1} metalness={0.95} />
          </mesh>
        </group>
      ))}

      {/* PCB via holes in corners */}
      {[[-W/2+0.06, -H/2+0.06], [W/2-0.06, -H/2+0.06],
        [-W/2+0.06,  H/2-0.06], [W/2-0.06,  H/2-0.06]].map(([x, y], i) => (
        <mesh key={`via-${i}`} position={[x as number, y as number, D / 2 + 0.001]}>
          <circleGeometry args={[0.012, 8]} />
          <meshStandardMaterial color={PALETTE.via} roughness={0.1} metalness={1} />
        </mesh>
      ))}

      {/* Glow when active */}
      <pointLight ref={glowRef}
        position={[0, 0, D / 2 + 0.1]}
        color={faulted ? PALETTE.fault : onCriticalPath ? PALETTE.critical : PALETTE.transistorActive}
        intensity={0} distance={1.2} decay={2} />
    </group>
  )
}

// ─── PCB copper trace wire ────────────────────────────────────────────────────
interface TraceProps {
  points: [number, number, number][]
  active: boolean
  critical?: boolean
  fault?: boolean
  width?: number
}

export function PCBTrace({ points, active, critical = false, fault = false, width = 0.018 }: TraceProps) {
  const color = fault ? PALETTE.wireFault
    : critical ? PALETTE.wireCritical
    : active ? PALETTE.wireHi
    : PALETTE.wireLo

  const emissive = fault ? PALETTE.wireFault
    : critical ? PALETTE.wireCritical
    : active ? PALETTE.wireHi
    : '#000000'

  const segments = useMemo(() => {
    const segs = []
    for (let i = 0; i < points.length - 1; i++) {
      const start = new THREE.Vector3(...points[i])
      const end = new THREE.Vector3(...points[i + 1])
      const dir = end.clone().sub(start)
      const len = dir.length()
      const mid = start.clone().add(end).multiplyScalar(0.5)
      const angle = Math.atan2(dir.y, dir.x)
      segs.push({ mid, len, angle, key: i })
    }
    return segs
  }, [points])

  return (
    <>
      {segments.map(({ mid, len, angle, key }) => (
        <mesh key={key} position={mid.toArray() as [number, number, number]}
          rotation={[0, 0, angle]}>
          <boxGeometry args={[len, width, 0.003]} />
          <meshStandardMaterial
            color={color} roughness={0.2} metalness={0.8}
            emissive={emissive}
            emissiveIntensity={active || critical || fault ? 0.4 : 0} />
        </mesh>
      ))}
      {/* Junction dots at each point */}
      {points.slice(1, -1).map((p, i) => (
        <mesh key={`dot-${i}`} position={p}>
          <sphereGeometry args={[width * 1.4, 8, 8]} />
          <meshStandardMaterial color={color} roughness={0.2} metalness={0.8}
            emissive={emissive} emissiveIntensity={active ? 0.5 : 0} />
        </mesh>
      ))}
    </>
  )
}

// ─── Animated signal pulse ─────────────────────────────────────────────────────
interface PulseProps {
  points: [number, number, number][]
  progress: number
  active: boolean
  fault?: boolean
}

export function SignalPulse({ points, progress, active, fault = false }: PulseProps) {
  const pulseRef = useRef<THREE.Mesh>(null)
  const lightRef = useRef<THREE.PointLight>(null)

  // Interpolate position along path
  const pos = useMemo<[number, number, number]>(() => {
    if (points.length < 2) return points[0] ?? [0, 0, 0]
    const totalSegs = points.length - 1
    const t = Math.min(progress, 0.9999)
    const segIdx = Math.floor(t * totalSegs)
    const segT = (t * totalSegs) - segIdx
    const s = new THREE.Vector3(...points[Math.min(segIdx, totalSegs - 1)])
    const e = new THREE.Vector3(...points[Math.min(segIdx + 1, totalSegs)])
    const interp = s.lerp(e, segT)
    return [interp.x, interp.y, interp.z]
  }, [points, progress])

  useFrame(({ clock }) => {
    if (!pulseRef.current) return
    const t = clock.getElapsedTime()
    const sc = 1 + 0.3 * Math.sin(t * 20)
    pulseRef.current.scale.setScalar(sc)
    if (lightRef.current) {
      lightRef.current.intensity = (active || fault) ? (0.6 + 0.4 * Math.sin(t * 20)) : 0
    }
  })

  if (!active && !fault) return null

  const color = fault ? PALETTE.fault : PALETTE.transistorActive

  return (
    <group position={pos}>
      {/* Core sphere */}
      <mesh ref={pulseRef}>
        <sphereGeometry args={[0.055, 12, 12]} />
        <meshStandardMaterial color={color} emissive={color}
          emissiveIntensity={1.5} roughness={0} metalness={0}
          transparent opacity={0.95} />
      </mesh>
      {/* Outer glow ring */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.1, 0.02, 8, 24]} />
        <meshStandardMaterial color={color} emissive={color}
          emissiveIntensity={0.8} roughness={0.1} transparent opacity={0.4} />
      </mesh>
      <pointLight ref={lightRef} color={color} intensity={0} distance={0.8} decay={2} />
    </group>
  )
}

// ─── Realistic LED component ──────────────────────────────────────────────────
interface LEDProps {
  position: [number, number, number]
  on: boolean
  bit: number
  isOverflow?: boolean
}

export function LED({ position, on, bit, isOverflow = false }: LEDProps) {
  const lensRef = useRef<THREE.Mesh>(null)
  const lightRef = useRef<THREE.PointLight>(null)
  const ringRef = useRef<THREE.Mesh>(null)

  const lensColor = isOverflow
    ? (on ? PALETTE.fault : '#200000')
    : (on ? PALETTE.ledLensGreen : '#001a0a')

  useFrame(({ clock }) => {
    if (!lensRef.current || !lightRef.current) return
    const t = clock.getElapsedTime()
    const mat = lensRef.current.material as THREE.MeshStandardMaterial
    if (on) {
      const pulse = 0.85 + 0.15 * Math.sin(t * 1.5 + bit * 0.3)
      mat.emissiveIntensity = pulse
      lightRef.current.intensity = pulse * 0.5
    } else {
      mat.emissiveIntensity = 0
      lightRef.current.intensity = 0
    }
    if (ringRef.current) {
      const rmat = ringRef.current.material as THREE.MeshStandardMaterial
      rmat.emissiveIntensity = on ? 0.3 : 0
    }
  })

  return (
    <group position={position}>
      {/* PCB pad */}
      <mesh position={[0, 0, -0.04]} receiveShadow>
        <cylinderGeometry args={[0.11, 0.11, 0.02, 16]} />
        <meshStandardMaterial color={PALETTE.via} roughness={0.3} metalness={0.9} />
      </mesh>

      {/* LED housing — black cylinder */}
      <mesh castShadow>
        <cylinderGeometry args={[0.085, 0.095, 0.14, 16]} />
        <meshStandardMaterial color="#111" roughness={0.7} metalness={0.2} />
      </mesh>

      {/* LED lens — domed top */}
      <mesh ref={lensRef} position={[0, 0.09, 0]}>
        <sphereGeometry args={[0.082, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial
          color={lensColor} roughness={0.05} metalness={0}
          emissive={lensColor} emissiveIntensity={0}
          transparent opacity={0.92} />
      </mesh>

      {/* Reflective collar ring */}
      <mesh ref={ringRef} position={[0, 0.065, 0]}>
        <torusGeometry args={[0.085, 0.008, 8, 16]} />
        <meshStandardMaterial
          color={on ? lensColor : '#333'} roughness={0.1} metalness={0.9}
          emissive={on ? lensColor : '#000'} emissiveIntensity={0} />
      </mesh>

      {/* Cathode/anode legs */}
      {[-0.035, 0.035].map((x, i) => (
        <mesh key={i} position={[x, -0.12, 0]}>
          <cylinderGeometry args={[0.008, 0.008, 0.1, 6]} />
          <meshStandardMaterial color={PALETTE.pinMetal} roughness={0.2} metalness={0.95} />
        </mesh>
      ))}

      {/* Glow light */}
      <pointLight ref={lightRef} position={[0, 0.1, 0]}
        color={lensColor} intensity={0} distance={1.2} decay={2} />
    </group>
  )
}

// ─── PCB Via ──────────────────────────────────────────────────────────────────
export function Via({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh>
        <cylinderGeometry args={[0.022, 0.022, 0.06, 10]} />
        <meshStandardMaterial color={PALETTE.via} roughness={0.1} metalness={1} />
      </mesh>
      <mesh position={[0, 0.031, 0]}>
        <circleGeometry args={[0.035, 10]} />
        <meshStandardMaterial color={PALETTE.via} roughness={0.1} metalness={1} />
      </mesh>
    </group>
  )
}
