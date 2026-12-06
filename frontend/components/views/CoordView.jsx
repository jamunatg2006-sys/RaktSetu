'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, Legend, ComposedChart } from 'recharts'
import { Users, AlertCircle, PackageCheck } from 'lucide-react'
import { api, daysLeft, speak } from '@/components/api'
import ImpactCounter from '@/components/ImpactCounter'
import StatusPill from '@/components/StatusPill'
import { GlassCard, Btn, Chip, Skeleton, NumberTicker } from '@/components/ui'

const RouteMap = dynamic(() => import('@/components/RouteMap'), { ssr: false })

export default function CoordView({ tick, say, lang, go }) {
  const [ov, setOv] = useState(null)
  const [sites, setSites] = useState([])
  const [units, setUnits] = useState([])
  const [transfers, setTransfers] = useState([])
  const [fleet, setFleet] = useState([])
  const [brief, setBrief] = useState('')
  const [optOn, setOptOn] = useState(true)
  const [revPeriod, setRevPeriod] = useState('weekly')

  const load = () => {
    Promise.allSettled([api.overview(), api.sites(), api.units(), api.transfers(), api.agents()])
      .then(([o, s, u, tr, fl]) => {
        if (o.status === 'fulfilled') setOv(o.value)
        if (s.status === 'fulfilled') setSites(s.value)
        if (u.status === 'fulfilled') setUnits(u.value)
        if (tr.status === 'fulfilled') setTransfers(tr.value)
        if (fl.status === 'fulfilled') setFleet(fl.value)
      })
  }

  useEffect(() => { load() }, [tick, lang])
  if (!ov) return <Skeleton h={200} />

  const expiringUnits = units.filter(u => u.status === 'available' && daysLeft(u.expires_at) <= 3)
  const shortages = sites.filter(s => s.type !== 'hospital' && units.filter(u => u.site_id === s.id && u.status === 'available').length < s.safety_stock)
  const onShiftAgents = fleet.filter(a => a.status === 'on_shift')

  const perSite = sites.map(s => ({
    name: s.name.split('·')[0].trim(),
    stock: units.filter(u => u.site_id === s.id && u.status === 'available').length,
    demand: Math.round(s.daily_demand * 7),
  }))

  const baseOff = Math.max(ov.waste_off || 0, 14)
  const baseOn = Math.min(baseOff - 2, Math.max(ov.waste_on || 0, 2))
  const trend = Array.from({ length: 7 }, (_, i) => ({
    d: `D${i + 1}`,
    off: Number(((baseOff / 7) * (i + 1)).toFixed(1)),
    on: Number(((baseOn / 7) * (i + 1)).toFixed(1)),
  }))

  const TRIPS_REV = {
    weekly: [
      { label: 'Mon', trips: 6, revenue: 2400 },
      { label: 'Tue', trips: 9, revenue: 3600 },
      { label: 'Wed', trips: 7, revenue: 2800 },
      { label: 'Thu', trips: 11, revenue: 4400 },
      { label: 'Fri', trips: 14, revenue: 5600 },
      { label: 'Sat', trips: 10, revenue: 4000 },
      { label: 'Sun', trips: 8, revenue: 3200 },
    ],
    monthly: [
      { label: 'Week 1', trips: 42, revenue: 26800 },
      { label: 'Week 2', trips: 56, revenue: 32400 },
      { label: 'Week 3', trips: 64, revenue: 35600 },
      { label: 'Week 4', trips: 78, revenue: 41200 },
    ],
    yearly: [
      { label: 'Jan', trips: 140, revenue: 181000 },
      { label: 'Feb', trips: 165, revenue: 191000 },
      { label: 'Mar', trips: 190, revenue: 201000 },
      { label: 'Apr', trips: 215, revenue: 211000 },
      { label: 'May', trips: 240, revenue: 221000 },
      { label: 'Jun', trips: 275, revenue: 235000 },
      { label: 'Jul', trips: 290, revenue: 241000 },
      { label: 'Aug', trips: 310, revenue: 249000 },
      { label: 'Sep', trips: 335, revenue: 259000 },
      { label: 'Oct', trips: 360, revenue: 269000 },
      { label: 'Nov', trips: 390, revenue: 281000 },
      { label: 'Dec', trips: 420, revenue: 293000 },
    ],
  }
  const revData = TRIPS_REV[revPeriod] || TRIPS_REV.weekly
  const totalTrips = revData.reduce((a, x) => a + x.trips, 0)
  const totalRev = revData.reduce((a, x) => a + x.revenue, 0)

  const redPct = ov.waste_off > 0 ? Math.round((ov.units_saved / ov.waste_off) * 100) : 0

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          ['Active Transfers', transfers.filter(t => t.status !== 'closed').length, PackageCheck, 'red'],
          ['Expiring Units (≤3d)', expiringUnits.length, AlertCircle, 'amber'],
          ['Sites Below Safety', shortages.length, AlertCircle, 'red'],
          ['Agents On Shift', `${onShiftAgents.length}/${fleet.length}`, Users, 'green'],
        ].map(([label, val, Icon, color]) => (
          <GlassCard key={label} className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-[#3B0A16]/65">{label}</div>
              <div className="text-3xl font-extrabold text-[#3B0A16] mt-1 num">
                {typeof val === 'number' ? <NumberTicker value={val} /> : val}
              </div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-[#D91E3F]/10 flex items-center justify-center text-[#D91E3F]">
              <Icon size={20} />
            </div>
          </GlassCard>
        ))}
      </div>

      {/* Interactive RouteMap */}
      <RouteMap sites={sites} transfers={transfers} agents={fleet} />

      {/* Before / After Impact Simulation */}
      <ImpactCounter
        offWasted={ov.waste_off}
        onWasted={ov.waste_on}
        savedUnits={ov.units_saved}
        reductionPct={redPct}
        externalOn={optOn}
        onToggle={setOptOn}
      />

      {/* Charts */}
      <div className="grid md:grid-cols-2 gap-5">
        <GlassCard>
          <h3 className="font-serif-display text-xl font-bold text-[#3B0A16] mb-2">Stock vs 7-Day Demand</h3>
          <div style={{ height: 230 }}>
            <ResponsiveContainer>
              <BarChart data={perSite}>
                <XAxis dataKey="name" tick={{ fill: '#3B0A16', fontSize: 10 }} interval={0} />
                <YAxis tick={{ fill: '#3B0A16', fontSize: 10 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="stock" fill="#0D9488" radius={[6, 6, 0, 0]} name="Available" />
                <Bar dataKey="demand" fill="#D91E3F" radius={[6, 6, 0, 0]} name="7d Demand" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
        <GlassCard>
          <h3 className="font-serif-display text-xl font-bold text-[#3B0A16] mb-2">Cumulative Waste: OFF vs ON</h3>
          <div style={{ height: 230 }}>
            <ResponsiveContainer>
              <LineChart data={trend}>
                <XAxis dataKey="d" tick={{ fill: '#3B0A16', fontSize: 10 }} />
                <YAxis tick={{ fill: '#3B0A16', fontSize: 10 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="off" stroke="#D91E3F" strokeWidth={2.5} name="Optimizer OFF" dot={false} />
                <Line type="monotone" dataKey="on" stroke="#10B981" strokeWidth={2.5} name="Optimizer ON" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>

      {/* Active Transfers */}
      <GlassCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif-display text-xl font-bold text-[#3B0A16]">Transfers</h3>
          <Btn small kind="ghost" onClick={async () => { try { const b = await api.aiBriefing(lang); setBrief(b.brief); speak(b.brief, lang) } catch (e) { say(e.message, 'err') } }}>
            🤖 AI Briefing
          </Btn>
        </div>
        {brief && <div className="text-xs bg-rose-50/70 border border-[#D91E3F]/15 rounded-2xl p-3 text-[#3B0A16]">{brief}</div>}

        {transfers.map(tr => (
          <div key={tr.id} className="flex flex-wrap items-center justify-between gap-3 bg-white/85 border border-[#D91E3F]/12 rounded-2xl p-3.5 text-sm">
            <div>
              <div className="font-bold text-[#3B0A16]">{tr.id} · {tr.from_site} → {tr.to_site}</div>
              <div className="text-xs text-[#3B0A16]/65 num">{tr.units}× {tr.component} · {tr.type} · SBTC: {tr.sbtc_reference || 'Pending (Simulated)'}</div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <StatusPill status={tr.status} label={tr.status} />
              {['failed_delivery', 'delayed', 'quarantined_review'].includes(tr.status) && (
                <>
                  <Btn small kind="ok" onClick={async () => { try { await api.quarantineDecision(tr.id, 'return', 'Coordinator approved return'); say(`Return decision logged for ${tr.id}`); load() } catch (e) { say(e.message, 'err') } }}>Return to Stock</Btn>
                  <Btn small kind="danger" onClick={async () => { try { await api.quarantineDecision(tr.id, 'discard', 'Coordinator marked discarded'); say(`Quarantined units discarded for ${tr.id}`); load() } catch (e) { say(e.message, 'err') } }}>Discard</Btn>
                </>
              )}
            </div>
          </div>
        ))}
      </GlassCard>

      {/* Trips & Revenue Analytics (Simulated / Demo) */}
      <GlassCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif-display text-xl font-bold text-[#3B0A16]">Trips Completed & Revenue Generated</h3>
            <div className="text-xs text-[#3B0A16]/65">Simulated demo data · Software subscription + Rs 400 delivery fee (never for blood)</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Chip color="blue">{totalTrips.toLocaleString()} Trips</Chip>
            <Chip color="green">₹{totalRev.toLocaleString()} Revenue</Chip>
            <div className="flex gap-1 bg-[#D91E3F]/8 rounded-xl p-1">
              {[['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']].map(([k, lbl]) => (
                <button
                  key={k}
                  onClick={() => setRevPeriod(k)}
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    revPeriod === k ? 'bg-[#D91E3F] text-white shadow-sm' : 'text-[#3B0A16]/75 hover:bg-white/70'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div style={{ height: 260 }}>
          <ResponsiveContainer>
            <ComposedChart data={revData}>
              <XAxis dataKey="label" tick={{ fill: '#3B0A16', fontSize: 11 }} />
              <YAxis yAxisId="left" tick={{ fill: '#3B0A16', fontSize: 11 }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fill: '#0D9488', fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar yAxisId="left" dataKey="trips" fill="#D91E3F" radius={[6, 6, 0, 0]} name="Trips Done" />
              <Line yAxisId="right" type="monotone" dataKey="revenue" stroke="#0D9488" strokeWidth={2.5} name="Revenue (₹)" dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </GlassCard>
    </div>
  )
}
