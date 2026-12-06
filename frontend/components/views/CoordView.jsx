'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, Legend, ComposedChart } from 'recharts'
import { Users, AlertCircle, PackageCheck, RefreshCw, Sparkles, X } from 'lucide-react'
import { api, daysLeft, speak } from '@/components/api'
import ImpactCounter from '@/components/ImpactCounter'
import StatusPill from '@/components/StatusPill'
import { GlassCard, Btn, Chip, Empty, Skeleton, NumberTicker } from '@/components/ui'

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
  const [pred, setPred] = useState(null)
  const [predErr, setPredErr] = useState('')
  const [predLoading, setPredLoading] = useState(false)
  const [wFilters, setWFilters] = useState({ site_id: '', abo_rh: '', component: '', risk_level: '', horizon: '7d' })
  const [selUnit, setSelUnit] = useState(null)
  const [explainData, setExplainData] = useState(null)
  const [explainLoading, setExplainLoading] = useState(false)

  const loadPred = (f = wFilters) => {
    setPredLoading(true)
    setPredErr('')
    const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v))
    api.predictWastage(params)
      .then(setPred)
      .catch((e) => setPredErr(e.message || 'Failed to load predictions'))
      .finally(() => setPredLoading(false))
  }

  const load = () => {
    Promise.allSettled([api.overview(), api.sites(), api.units(), api.transfers(), api.agents()])
      .then(([o, s, u, tr, fl]) => {
        if (o.status === 'fulfilled') setOv(o.value)
        if (s.status === 'fulfilled') setSites(s.value)
        if (u.status === 'fulfilled') setUnits(u.value)
        if (tr.status === 'fulfilled') setTransfers(tr.value)
        if (fl.status === 'fulfilled') setFleet(fl.value)
      })
    loadPred(wFilters)
  }

  useEffect(() => { load() }, [tick, lang])
  useEffect(() => { loadPred(wFilters) }, [wFilters])

  const openExplain = async (recRef) => {
    setExplainLoading(true)
    try {
      const res = await api.explainRec(recRef || {})
      setExplainData(res)
    } catch (e) {
      say(e.message, 'err')
    } finally {
      setExplainLoading(false)
    }
  }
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

      {/* AI Predictive Wastage Intelligence */}
      <GlassCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif-display text-xl font-bold text-[#3B0A16] flex items-center gap-1.5">
                <Sparkles size={18} className="text-[#D91E3F]" /> AI Predictive Wastage Intelligence
              </h3>
              {pred?.method_label && <Chip color="blue">{pred.method_label}</Chip>}
            </div>
            <div className="text-xs text-[#3B0A16]/65 mt-0.5">
              Advisory estimates from live DB inventory · {pred?.generated_at ? `Updated ${new Date(pred.generated_at).toLocaleTimeString()}` : 'Loading…'}
            </div>
          </div>
          <Btn small kind="ghost" onClick={async () => { try { const r = await api.refreshWastage(); setPred(r); say('Wastage predictions refreshed') } catch (e) { say(e.message, 'err') } }}>
            <span className="flex items-center gap-1"><RefreshCw size={13} /> Refresh Predictions</span>
          </Btn>
        </div>

        {predErr ? (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-center justify-between text-xs text-rose-900">
            <span>{predErr}</span>
            <Btn small onClick={() => loadPred(wFilters)}>Retry</Btn>
          </div>
        ) : !pred && predLoading ? (
          <Skeleton h={140} />
        ) : pred && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                ['Total At Risk', pred.summary?.total_at_risk ?? 0, 'text-[#D91E3F]'],
                ['Predicted Waste (24h)', pred.horizons?.next_24h ?? 0, 'text-rose-700'],
                ['Predicted Waste (48h)', pred.horizons?.next_48h ?? 0, 'text-amber-600'],
                ['Predicted Waste (7d)', pred.horizons?.next_7d ?? 0, 'text-[#3B0A16]'],
              ].map(([lbl, val, cls]) => (
                <div key={lbl} className="bg-white/80 border border-[#D91E3F]/10 rounded-2xl p-3 text-center">
                  <div className="text-[11px] font-semibold text-[#3B0A16]/65">{lbl}</div>
                  <div className={`text-2xl font-extrabold num mt-0.5 ${cls}`}>{val}</div>
                </div>
              ))}
            </div>

            {/* Filters */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <select value={wFilters.site_id} onChange={e => setWFilters({ ...wFilters, site_id: e.target.value })} className="bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-1.5">
                <option value="">All Blood Banks</option>
                {sites.filter(s => s.type !== 'hospital').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={wFilters.abo_rh} onChange={e => setWFilters({ ...wFilters, abo_rh: e.target.value })} className="bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-1.5">
                <option value="">All Blood Groups</option>
                {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map(g => <option key={g}>{g}</option>)}
              </select>
              <select value={wFilters.component} onChange={e => setWFilters({ ...wFilters, component: e.target.value })} className="bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-1.5">
                <option value="">All Components</option>
                <option value="platelet">Platelets</option>
                <option value="redcell">Red Cells</option>
              </select>
              <select value={wFilters.risk_level} onChange={e => setWFilters({ ...wFilters, risk_level: e.target.value })} className="bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-1.5">
                <option value="">All Risk Levels</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <select value={wFilters.horizon} onChange={e => setWFilters({ ...wFilters, horizon: e.target.value })} className="bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-1.5">
                <option value="7d">Next 7 Days</option>
                <option value="72h">Next 72 Hours</option>
                <option value="48h">Next 48 Hours</option>
                <option value="24h">Next 24 Hours</option>
              </select>
            </div>

            {/* Component & Site Risk + 7d Predicted Trend */}
            <div className="grid md:grid-cols-2 gap-4">
              <div className="bg-white/75 border border-[#D91E3F]/10 rounded-2xl p-3 space-y-2">
                <div className="text-xs font-bold text-[#3B0A16] uppercase">Component & Bank Risk Breakdown</div>
                <div className="flex flex-wrap gap-2">
                  {(pred.by_component || []).map(c => (
                    <Chip key={c.component} color={c.predicted_wasted > 0 ? 'amber' : 'green'}>
                      {c.component}: {c.at_risk} at-risk ({c.predicted_wasted} pred. waste)
                    </Chip>
                  ))}
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
                  {(pred.by_site || []).map(st => (
                    <div key={st.site_id} className="flex items-center justify-between bg-white rounded-xl px-2.5 py-1.5 border border-[#D91E3F]/10">
                      <span className="font-semibold text-[#3B0A16]">{st.site_name} {st.stale && <span className="text-amber-700">(Stale &gt;12h)</span>}</span>
                      <span className="num text-[#3B0A16]/75">Crit: <b>{st.critical}</b> · High: <b>{st.high}</b> · Pred Waste: <b>{st.predicted_wasted}</b></span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-white/75 border border-[#D91E3F]/10 rounded-2xl p-3">
                <div className="text-xs font-bold text-[#3B0A16] uppercase mb-1">Predicted Wastage Trend (7d)</div>
                <div style={{ height: 165 }}>
                  <ResponsiveContainer>
                    <LineChart data={pred.trend || []}>
                      <XAxis dataKey="day" tick={{ fill: '#3B0A16', fontSize: 10 }} />
                      <YAxis tick={{ fill: '#3B0A16', fontSize: 10 }} />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="predicted_waste" stroke="#D91E3F" strokeWidth={2} name="Predicted Waste" />
                      <Line type="monotone" dataKey="high_risk_units" stroke="#F59E0B" strokeWidth={2} name="Critical/High Risk" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Unit-Level Risk Table */}
            {!(pred.filtered_units || []).length ? (
              <Empty msg="No units match the selected wastage filters." />
            ) : (
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#D91E3F]/15 text-[#3B0A16]/70">
                    <tr>
                      <th className="py-2 pr-2">Unit ID</th>
                      <th className="py-2 pr-2">Bank</th>
                      <th className="py-2 pr-2">Component / Group</th>
                      <th className="py-2 pr-2">Remaining</th>
                      <th className="py-2 pr-2">Risk</th>
                      <th className="py-2 pr-2">Reason</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D91E3F]/10">
                    {(pred.filtered_units || []).slice(0, 25).map(u => (
                      <tr key={u.unit_id} className="hover:bg-white/70">
                        <td className="py-2 pr-2 font-bold num">{u.unit_id}</td>
                        <td className="py-2 pr-2">{u.site_name.split('·')[0].trim()}</td>
                        <td className="py-2 pr-2">{u.component} · <b>{u.abo_rh}</b></td>
                        <td className="py-2 pr-2 num">{u.remaining_hours}h</td>
                        <td className="py-2 pr-2">
                          <StatusPill status={u.risk_level === 'critical' ? 'critical' : u.risk_level === 'high' || u.risk_level === 'medium' ? 'expiring' : 'healthy'} label={u.risk_level} />
                        </td>
                        <td className="py-2 pr-2 text-[#3B0A16]/75 max-w-xs truncate">{u.reason}</td>
                        <td className="py-2">
                          <button onClick={() => setSelUnit(u)} className="px-2 py-1 rounded-lg bg-[#D91E3F]/10 text-[#D91E3F] font-semibold hover:bg-[#D91E3F]/20 cursor-pointer">Inspect</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </GlassCard>

      {/* Unit Risk Detail Modal */}
      {selUnit && (
        <div className="fixed inset-0 z-50 bg-[#2A0810]/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setSelUnit(null)}>
          <div className="glass-strong w-full max-w-md p-6 space-y-3" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h4 className="font-serif-display text-xl font-bold text-[#3B0A16]">Unit {selUnit.unit_id} · Risk Detail</h4>
              <button onClick={() => setSelUnit(null)} className="p-1 rounded-lg hover:bg-rose-50 cursor-pointer"><X size={18} /></button>
            </div>
            <div className="text-xs space-y-1.5 text-[#3B0A16]/85">
              <div><b>Blood Bank:</b> {selUnit.site_name}</div>
              <div><b>Component & Group:</b> {selUnit.component} · {selUnit.abo_rh}</div>
              <div><b>Expiry:</b> {new Date(selUnit.expires_at).toLocaleString()} ({selUnit.remaining_hours}h remaining)</div>
              <div><b>Status:</b> {selUnit.status} · <b>FEFO Position:</b> #{selUnit.fefo_position}</div>
              <div><b>Expected Local Consumption:</b> {selUnit.expected_consumption}u · <b>Waste Likelihood:</b> {Math.round(selUnit.waste_likelihood * 100)}%</div>
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950"><b>Reason:</b> {selUnit.reason}</div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {selUnit.recommendation_ref && (
                <Btn small onClick={() => { openExplain(selUnit.recommendation_ref); setSelUnit(null) }}>
                  Explain AI Redistribution
                </Btn>
              )}
              <Btn small kind="ghost" onClick={() => setSelUnit(null)}>Close</Btn>
            </div>
          </div>
        </div>
      )}

      {/* Explainable AI Modal */}
      {(explainData || explainLoading) && (
        <div className="fixed inset-0 z-50 bg-[#2A0810]/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setExplainData(null)}>
          <div className="glass-strong w-full max-w-2xl p-6 space-y-3 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h4 className="font-serif-display text-xl font-bold text-[#3B0A16]">Explainable AI Redistribution</h4>
                {explainData && <Chip color={explainData.llm_used ? 'green' : 'blue'}>{explainData.llm_used ? `Groq (${explainData.model})` : 'Deterministic Fallback'}</Chip>}
              </div>
              <button onClick={() => setExplainData(null)} className="p-1 rounded-lg hover:bg-rose-50 cursor-pointer"><X size={18} /></button>
            </div>
            {explainLoading ? <Skeleton h={120} /> : explainData && (
              <div className="space-y-3 text-xs text-[#3B0A16]/85">
                <div className="p-3 rounded-2xl bg-rose-50 border border-[#D91E3F]/20 font-semibold">{explainData.summary}</div>
                <div><b>Why Recommended:</b><ul className="list-disc pl-5 mt-1 space-y-0.5">{(explainData.why_recommended || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                <div><b>Expected Benefit:</b><ul className="list-disc pl-5 mt-1 space-y-0.5">{(explainData.expected_benefit || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                <div><b>Alternative Decisions & Constraints:</b><ul className="list-disc pl-5 mt-1 space-y-0.5">{(explainData.alternative_decisions || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                {(explainData.unit_explanations || []).length > 0 && (
                  <div>
                    <b>Exact Optimizer-Selected Units (FEFO):</b>
                    <div className="mt-1 space-y-1">
                      {explainData.unit_explanations.map(u => (
                        <div key={u.id} className="bg-white rounded-xl px-3 py-1.5 border border-[#D91E3F]/10 flex flex-wrap justify-between gap-2">
                          <span><b>{u.id}</b> · {u.component} {u.abo_rh} · {u.remaining_hours}h left</span>
                          <span className="text-[#3B0A16]/65">{u.selection_reason}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div className="text-[11px] text-[#3B0A16]/60">Advisory only — human approval required before any transfer.</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
