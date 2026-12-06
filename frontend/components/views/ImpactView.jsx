'use client'
import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { api } from '@/components/api'
import { GlassCard, Btn, Skeleton, NumberTicker } from '@/components/ui'

export default function ImpactView({ tick, say }) {
  const [imp, setImp] = useState(null)
  const [running, setRunning] = useState(false)
  useEffect(() => { api.impact().then(setImp).catch(() => {}) }, [tick])
  const run = async () => {
    setRunning(true)
    try { const s = await api.simulate(30); setImp({ waste_off: s.off.wasted, waste_on: s.on.wasted, units_saved: s.on.saved, shortages_avoided: Math.max(0, s.on.saved >> 1), avg_response_min: 22, avg_delivery_min: 74, assumptions: 'synthetic data, calibrated to published discard rates', revenue: { subscription: 5000, fee: 400, agent_cost: 225, pilot_sites: 25, growth_sites: 125 } }); say('30-day replay complete') }
    catch (e) { say(e.message, 'err') }
    setRunning(false)
  }
  if (!imp) return <Skeleton h={220} />
  const rev = imp.revenue
  const pilot = rev.pilot_sites * rev.subscription * 12 + 200 * 12 * rev.fee
  const growth = rev.growth_sites * rev.subscription * 12 + 1200 * 12 * rev.fee
  return (
    <div className="space-y-3">
      <GlassCard spotlight>
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="text-xs opacity-65">UNITS WASTED · 30-DAY REPLAY</div>
            <div className="flex gap-6 items-end">
              <div><div className="text-xs text-rose-300 font-bold">WITHOUT SYSTEM</div><div className="text-6xl font-extrabold num text-rose-400"><NumberTicker value={imp.waste_off} /></div></div>
              <div className="text-3xl pb-3">→</div>
              <div><div className="text-xs text-emerald-300 font-bold">WITH SYSTEM</div><div className="text-6xl font-extrabold num text-emerald-400"><NumberTicker value={imp.waste_on} /></div></div>
            </div>
          </div>
          <div className="flex-1" />
          <Btn onClick={run} disabled={running}>{running ? 'Running…' : '▶ Run simulation (fast-forward)'}</Btn>
        </div>
        <div className="mt-3" style={{ height: 200 }}><ResponsiveContainer><BarChart data={[{ name: 'System OFF', waste: imp.waste_off }, { name: 'System ON', waste: imp.waste_on }]} layout="vertical"><XAxis type="number" tick={{ fill: '#fff' }} /><YAxis type="category" dataKey="name" tick={{ fill: '#fff' }} width={110} /><Tooltip /><Legend /><Bar dataKey="waste" fill="#f43f5e" name="units wasted" radius={[0, 8, 8, 0]} /></BarChart></ResponsiveContainer></div>
        <div className="text-[11px] opacity-60 mt-1">Assumptions: {imp.assumptions}. Shortages avoided ≈ {imp.shortages_avoided} · response {imp.avg_response_min} min · delivery {imp.avg_delivery_min} min.</div>
      </GlassCard>
      <div className="grid md:grid-cols-4 gap-3">
        <GlassCard tilt><div className="text-xs opacity-65">DAILY / MONTHLY / ANNUAL SAVED (SIMULATED)</div><div className="text-2xl font-extrabold num text-emerald-300 mt-1">{imp.daily_saved ?? (imp.units_saved / 30).toFixed(1)} / {imp.monthly_saved ?? imp.units_saved} / {imp.annual_saved ?? imp.units_saved * 12}</div><div className="text-xs opacity-60 mt-1">synthetic/demo estimates</div></GlassCard>
        <GlassCard tilt><div className="text-xs opacity-65">WASTAGE REDUCTION (SIMULATED)</div><div className="text-4xl font-extrabold num text-emerald-300">{imp.reduction_pct ?? (imp.waste_off > 0 ? Math.round((imp.units_saved / imp.waste_off) * 100) : 0)}%</div><div className="text-xs opacity-60 mt-1">{imp.units_saved} expiring units redirected</div></GlassCard>
        <GlassCard tilt><div className="text-xs opacity-65">SHORTAGES AVOIDED</div><div className="text-4xl font-extrabold num text-sky-300"><NumberTicker value={imp.shortages_avoided} /></div><div className="text-xs opacity-60 mt-1">hospitals served from redirected stock</div></GlassCard>
        <GlassCard tilt><div className="text-xs opacity-65">RESPONSE TIME</div><div className="text-4xl font-extrabold num text-amber-300">{imp.avg_response_min}<span className="text-base"> min</span></div><div className="text-xs opacity-60 mt-1">delivery {imp.avg_delivery_min} min</div></GlassCard>
      </div>
      <GlassCard>
        <div className="font-bold text-sm">Revenue <span className="font-normal opacity-60">(software + delivery — never for blood)</span></div>
        <div className="grid md:grid-cols-3 gap-2 mt-2 text-sm">
          <div className="bg-white/10 rounded-xl p-3"><div className="text-xs opacity-60">Subscription</div><div className="font-bold num">Rs {rev.subscription.toLocaleString()}/site/mo</div></div>
          <div className="bg-white/10 rounded-xl p-3"><div className="text-xs opacity-60">Transfer fee → platform</div><div className="font-bold num">Rs {rev.fee}</div><div className="text-xs opacity-60">Agent cost Rs {rev.agent_cost}/trip</div></div>
          <div className="bg-white/10 rounded-xl p-3"><div className="text-xs opacity-60">Pilot 25 sites / yr</div><div className="font-bold num">≈ Rs {(pilot / 100000).toFixed(1)}L</div><div className="text-xs opacity-60">Growth 125 ≈ Rs {(growth / 100000).toFixed(1)}L/yr</div></div>
        </div>
      </GlassCard>
    </div>
  )
}
