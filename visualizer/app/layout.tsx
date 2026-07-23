import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'DiscreteALU — Transistor-Level ALU Visualizer',
  description:
    'An 8-bit ALU built from CMOS transistors, verified via SPICE simulation, and visualized in interactive 3D. ' +
    'Features real critical-path analysis, fault injection, carry-lookahead comparison, and chained operations.',
  keywords: ['ALU', 'SPICE', 'transistor', 'CMOS', 'CPU', 'digital logic', 'simulation'],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  )
}
