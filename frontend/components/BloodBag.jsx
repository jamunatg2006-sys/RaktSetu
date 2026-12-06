'use client'
import { useRef } from 'react'
import { motion } from 'framer-motion'
import StatusPill from './StatusPill'

const RISK_META = {
  healthy: { liquid: '#10B981', liquidLight: '#34D399', glow: 'shadow-emerald-500/15', border: 'border-emerald-200' },
  expiring: { liquid: '#F59E0B', liquidLight: '#FBBF24', glow: 'shadow-amber-500/20', border: 'border-amber-300' },
  critical: { liquid: '#D91E3F', liquidLight: '#FB7185', glow: 'shadow-[#D91E3F]/20', border: 'border-rose-300' },
  stale: { liquid: '#9CA3AF', liquidLight: '#D1D5DB', glow: 'shadow-slate-400/15', border: 'border-dashed border-slate-400' },
}

export default function BloodBag({
  group = 'O+',
  units = 0,
  maxUnits = 12,
  risk = 'healthy',
  stale = false,
  component = 'Platelets',
  expiryLabel = '4.2d left',
  onClick,
}) {
  const cardRef = useRef(null)
  const effectiveRisk = stale ? 'stale' : risk
  const meta = RISK_META[effectiveRisk] || RISK_META.healthy
  const fillPct = units <= 0 ? 0 : Math.max(18, Math.min(95, Math.round((units / Math.max(1, maxUnits)) * 95)))

  const handleMove = (e) => {
    if (!cardRef.current) return
    const rect = cardRef.current.getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width - 0.5
    const y = (e.clientY - rect.top) / rect.height - 0.5
    cardRef.current.style.transform = `perspective(700px) rotateY(${x * 10}deg) rotateX(${-y * 10}deg) translateY(-4px)`
  }
  const handleLeave = () => {
    if (cardRef.current) cardRef.current.style.transform = ''
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.3 }}
      ref={cardRef}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      onClick={onClick}
      className={`glass relative p-5 sm:p-6 flex flex-col items-center text-center cursor-pointer transition-all duration-200 border-2 ${meta.border} shadow-lg ${meta.glow}`}
    >
      <div className="w-9 h-2.5 rounded-full border-2 border-[#2A0810]/20 mb-2" />

      <div className="relative w-24 h-32 rounded-2xl rounded-t-xl border-2 border-[#2A0810]/15 bg-white overflow-hidden shadow-inner flex items-center justify-center">
        <div
          className="absolute bottom-0 left-0 right-0 transition-all duration-700 ease-out overflow-hidden"
          style={{ height: `${fillPct}%`, backgroundColor: meta.liquid }}
        >
          <svg viewBox="0 0 200 24" preserveAspectRatio="none" className="absolute -top-3 left-0 w-[200%] h-4 animate-liquid-wave">
            <path d="M0,12 Q25,2 50,12 T100,12 T150,12 T200,12 L200,24 L0,24 Z" fill={meta.liquidLight} opacity="0.75" />
          </svg>
        </div>

        <div className="relative z-10 px-3 py-1 rounded-xl bg-white/95 shadow-sm border border-[#D91E3F]/15">
          <span className="font-serif-display font-extrabold text-xl text-[#2A0810]">{group}</span>
        </div>
      </div>

      <div className="w-1.5 h-3 bg-[#D91E3F]/30 rounded-b-full mb-3" />

      <div className="text-2xl font-extrabold text-[#2A0810] num leading-snug">
        {units} <span className="text-base font-semibold text-[#2A0810]/70">units</span>
      </div>
      <div className="text-sm font-medium text-[#2A0810]/75 mt-1 mb-3">
        {component} · {expiryLabel}
      </div>
      <StatusPill status={effectiveRisk} />
    </motion.div>
  )
}
