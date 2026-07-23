import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Three.js uses browser globals — ensure correct handling
  transpilePackages: ['three', '@react-three/fiber', '@react-three/drei'],
  // Empty turbopack config satisfies Next.js 16 requirement
  turbopack: {},
}

export default nextConfig
