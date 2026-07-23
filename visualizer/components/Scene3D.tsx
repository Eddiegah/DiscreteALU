'use client'

import { Canvas } from '@react-three/fiber'
import { Suspense } from 'react'
import CircuitScene from './CircuitScene'

export default function Scene3D() {
  return (
    <Canvas
      camera={{
        position: [0, 2, 14],
        fov: 55,
        near: 0.1,
        far: 200,
      }}
      shadows
      dpr={[1, 2]}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      }}
      style={{ background: '#0f1319' }}
    >
      <Suspense fallback={null}>
        <CircuitScene />
      </Suspense>
    </Canvas>
  )
}
