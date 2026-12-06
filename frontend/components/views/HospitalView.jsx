'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Search, Mic, Volume2, Clock, MapPin, ShieldCheck } from 'lucide-react'
import { api, speak, listenOnce } from '@/components/api'
import StepTracker from '@/components/StepTracker'
import StatusPill from '@/components/StatusPill'
import { GlassCard, Btn, Chip, Empty, Skeleton } from '@/components/ui'

const RouteMap = dynamic(() => import('@/components/RouteMap'), { ssr: false })

const schema = z.object({
  component: z.string(),
  abo_rh: z.string(),
  units: z.coerce.number().min(1).max(20),
  urgency: z.string(),
  delivery_mode: z.string(),
  needs_fresh: z.boolean(),
  needed_by: z.string().optional(),
})

export default function HospitalView({ tick, say, lang }) {
  const [sites, setSites] = useState([])
  const [hosp, setHosp] = useState('hosp-1')
  const defaultBy = new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 16)
  const { register, watch, setValue, getValues } = useForm({
    defaultValues: { component: 'platelet', abo_rh: 'O+', units: 2, urgency: 'routine', delivery_mode: 'agent', needs_fresh: false, needed_by: defaultBy },
  })
  const v = watch()
  const [ranks, setRanks] = useState([])
  const [availability, setAvailability] = useState({ banks: [], rows: [] })
  const [reqs, setReqs] = useState([])
  const [transfers, setTransfers] = useState([])
  const [tasks, setTasks] = useState([])
  const [agents, setAgents] = useState([])
  const [otpMap, setOtpMap] = useState({})
  const [typed, setTyped] = useState('')
  const [listening, setListening] = useState(false)
  const [retBank, setRetBank] = useState('bank-b')
  const [retComp, setRetComp] = useState('platelet')
  const [retGroup, setRetGroup] = useState('O+')
  const [retUnits, setRetUnits] = useState(1)
  const [retMode, setRetMode] = useState('agent')

  const load = () => {
    Promise.allSettled([
      api.sites(),
      api.rank(hosp, { component: v.component, abo_rh: v.abo_rh, urgency: v.urgency, needs_fresh: v.needs_fresh }),
      api.hospitalAvailability(hosp, '', ''),
      api.requests(),
      api.transfers(),
      api.tasks(),
      api.agents(),
    ]).then(([s, rk, av, q, tr, tk, ag]) => {
      if (s.status === 'fulfilled') setSites(s.value)
      if (rk.status === 'fulfilled') setRanks(rk.value)
      if (av.status === 'fulfilled') setAvailability(av.value)
      if (q.status === 'fulfilled') setReqs(q.value.filter(r => r.hospital_id === hosp))
      if (tr.status === 'fulfilled') setTransfers(tr.value)
      if (tk.status === 'fulfilled') setTasks(tk.value)
      if (ag.status === 'fulfilled') setAgents(ag.value)
    })
  }

  useEffect(() => { load() }, [tick, hosp, v.component, v.abo_rh, v.urgency, v.needs_fresh])

  if (!sites.length) return <Skeleton />

  const send = async (bank_id, multi = false) => {
    try {
      const vals = schema.parse({ ...getValues(), needs_fresh: !!getValues().needs_fresh })
      if (multi) {
        const eligibleRanks = ranks.filter(r => r.available > 0).slice(0, 3)
        for (const r of eligibleRanks) {
          await api.createReq({ hospital_id: hosp, bank_id: r.bank_id, ...vals, source: 'form' })
        }
        say(`Emergency broadcast sent to top ${eligibleRanks.length} eligible banks`)
      } else {
        await api.createReq({ hospital_id: hosp, bank_id, ...vals, source: 'form' })
        say(`Request sent to ${bank_id} · fee Rs 400`)
      }
    } catch (e) { say(e.message, 'err') }
  }

  const speakOrType = async (text) => {
    try {
      const p = await api.aiParse(text, lang)
      const r = schema.parse({ component: p.component, abo_rh: p.abo_rh, units: p.units, urgency: p.urgency, delivery_mode: p.delivery_mode || 'agent', needs_fresh: !!p.needs_fresh })
      Object.entries(r).forEach(([k, val]) => setValue(k, val))
      say(`Parsed: ${r.units}× ${r.component} ${r.abo_rh}, ${r.urgency}`)
    } catch { say('Could not parse — adjust fields below', 'err') }
  }

  const mic = () => {
    setListening(true)
    listenOnce(lang === 'en' ? 'en-IN' : lang, async (text, fin) => {
      setTyped(text)
      if (fin) { setListening(false); speakOrType(text) }
    }, () => { setListening(false); say('Mic unavailable', 'err') })
    setTimeout(() => setListening(false), 15000)
  }

  const voiceQuery = async () => {
    try {
      const r = await api.aiVoice(typed || `${v.units} units ${v.component} ${v.abo_rh} ${v.urgency}`, lang, hosp)
      setRanks(r.ranks); speak(r.spoken, lang); say('Spoken availability answer played')
    } catch (e) { say(e.message, 'err') }
  }

  return (
    <div className="space-y-6">
      <div className="glass p-4 flex flex-wrap items-center gap-3">
        <span className="text-sm font-bold text-[#3B0A16]">Hospital Portal</span>
        <select value={hosp} onChange={e => setHosp(e.target.value)} className="text-sm bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-2 text-[#3B0A16] font-semibold">
          {sites.filter(s => s.type === 'hospital').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {v.urgency === 'emergency' && <StatusPill status="critical" label="EMERGENCY PRIORITY" />}
        <div className="flex-1" />
        <StatusPill status="simulated" label="Simulated ETA & OTP" />
      </div>

      {/* Blood Search Form */}
      <GlassCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif-display text-2xl font-bold text-[#3B0A16] flex items-center gap-2">
            <Search size={20} className="text-[#D91E3F]" /> Search Suitable Blood Stock
          </h2>
          <div className="flex gap-2">
            <Btn small kind="ghost" onClick={mic}><span className="flex items-center gap-1"><Mic size={13} /> {listening ? 'Listening…' : 'Voice Input'}</span></Btn>
            <Btn small onClick={voiceQuery}><span className="flex items-center gap-1"><Volume2 size={13} /> Voice Answer</span></Btn>
          </div>
        </div>

        <div className="flex gap-2">
          <input value={typed} onChange={e => setTyped(e.target.value)} placeholder='Optional natural query: "2 units O+ platelets urgent, agent delivery"' className="flex-1 bg-white border border-[#D91E3F]/20 rounded-xl px-3.5 py-2 text-sm text-[#3B0A16]" />
          <Btn small kind="ghost" onClick={() => speakOrType(typed)}>Parse</Btn>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 text-xs font-semibold text-[#3B0A16]/80">
          <label>Component
            <select {...register('component')} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-2 text-sm text-[#3B0A16]">
              <option value="platelet">Platelets (20–24°C)</option>
              <option value="redcell">Red cells (2–6°C)</option>
            </select>
          </label>
          <label>Blood Group
            <select {...register('abo_rh')} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-2 text-sm text-[#3B0A16]">
              {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map(g => <option key={g}>{g}</option>)}
            </select>
          </label>
          <label>Quantity
            <input type="number" min={1} max={20} {...register('units')} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-2 text-sm text-[#3B0A16] num" />
          </label>
          <label>Urgency
            <select {...register('urgency')} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-2 text-sm text-[#3B0A16]">
              <option value="routine">Routine</option>
              <option value="emergency">Emergency</option>
            </select>
          </label>
          <label>Delivery Mode
            <select {...register('delivery_mode')} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-2 text-sm text-[#3B0A16]">
              <option value="agent">Agent Delivery</option>
              <option value="collection">Hospital Collection</option>
            </select>
          </label>
          <label>Required By
            <input type="datetime-local" {...register('needed_by')} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-2 py-2 text-xs text-[#3B0A16]" />
          </label>
          <label className="flex items-end pb-2 gap-2 cursor-pointer">
            <input type="checkbox" {...register('needs_fresh')} className="w-4 h-4 accent-[#D91E3F]" />
            <span>Fresh-only (&le;7d)</span>
          </label>
        </div>

        {v.urgency === 'emergency' && ranks.some(r => r.available > 0) && (
          <div className="pt-1">
            <Btn onClick={() => send(ranks.find(r => r.available > 0).bank_id, true)}>🚨 Broadcast Emergency Request to Top 3 Banks</Btn>
          </div>
        )}
      </GlassCard>

      {/* Ranked Bank Cards */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif-display text-2xl font-bold text-[#3B0A16]">Smart Ranked Blood Banks</h3>
          <span className="text-xs text-[#3B0A16]/65">Ordered by compatible {v.component} ({v.abo_rh}) availability, then distance</span>
        </div>
        {!ranks.length && <Empty msg="No banks found." />}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {ranks.map((r, idx) => {
            const groupEntries = Object.entries(r.by_group || {})
            return (
              <GlassCard key={r.bank_id} className={`space-y-3 ${r.available === 0 ? 'opacity-75' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-extrabold text-[#D91E3F]">RANK #{idx + 1}</span>
                    <h4 className="font-serif-display text-lg font-bold text-[#3B0A16]">{r.bank_name}</h4>
                  </div>
                  <Chip color={r.available === 0 ? 'red' : r.available >= v.units ? 'green' : 'amber'}>
                    {r.available === 0 ? 'Out of stock' : `${r.available} avail`}
                  </Chip>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs text-[#3B0A16]/75 bg-white/75 rounded-2xl p-2.5 border border-[#D91E3F]/10">
                  <div><MapPin size={12} className="inline text-[#D91E3F]" /> {r.km} km</div>
                  <div><Clock size={12} className="inline text-[#D91E3F]" /> ~{Math.round((r.eta_h || 0.4) * 60)}m ETA</div>
                  <div><ShieldCheck size={12} className="inline text-emerald-600" /> {r.min_days != null ? `${r.min_days}d shelf` : 'No stock'}</div>
                </div>
                <div className="text-[11px] text-[#3B0A16]/75 bg-white/60 rounded-xl px-2.5 py-1.5 border border-[#D91E3F]/10">
                  <b>{v.component} groups:</b>{' '}
                  {groupEntries.length
                    ? groupEntries.map(([g, cnt]) => `${g}: ${cnt}u`).join(' · ')
                    : 'Out of stock'}
                </div>
                <Btn small className="w-full" disabled={r.available === 0} onClick={() => send(r.bank_id)}>
                  {r.available === 0 ? `Out of Stock (${v.abo_rh} ${v.component})` : `Request ${v.units}u (${v.delivery_mode === 'collection' ? 'Collection' : 'via Agent'})`}
                </Btn>
              </GlassCard>
            )
          })}
        </div>
      </div>

      {/* Connected Blood Banks: Availability & Expiry Table */}
      <GlassCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif-display text-2xl font-bold text-[#3B0A16]">Connected Blood Banks — Availability & Expiry</h3>
          <span className="text-xs text-[#3B0A16]/65">Available units only (excludes reserved, expired & issued)</span>
        </div>
        <div className="overflow-x-auto max-h-64 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#D91E3F]/15 text-[#3B0A16]/70">
              <tr>
                <th className="py-2 pr-3">Blood Bank</th>
                <th className="py-2 pr-3">Component</th>
                <th className="py-2 pr-3">Blood Group</th>
                <th className="py-2 pr-3">Available</th>
                <th className="py-2 pr-3">Nearest Expiry</th>
                <th className="py-2 pr-3">Remaining Days</th>
                <th className="py-2">Last Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D91E3F]/10">
              {(availability.rows || [])
                .filter(row => (!v.component || row.component === v.component) && (!v.abo_rh || row.abo_rh === v.abo_rh || row.available > 0))
                .slice(0, 24)
                .map((row, idx) => (
                  <tr key={`${row.bank_id}-${row.component}-${row.abo_rh}-${idx}`}>
                    <td className="py-2 pr-3 font-bold text-[#3B0A16]">{row.bank_name}</td>
                    <td className="py-2 pr-3">{row.component}</td>
                    <td className="py-2 pr-3 font-bold">{row.abo_rh}</td>
                    <td className="py-2 pr-3 font-bold num text-emerald-700">{row.available}</td>
                    <td className="py-2 pr-3 num">{new Date(row.nearest_expiry).toLocaleDateString()}</td>
                    <td className="py-2 pr-3 num">{row.remaining_days}d</td>
                    <td className="py-2 text-[#3B0A16]/65 num">{row.last_updated ? new Date(row.last_updated).toLocaleTimeString() : '—'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Request Tracking with StepTracker */}
      <GlassCard className="space-y-4">
        <h3 className="font-serif-display text-2xl font-bold text-[#3B0A16]">My Request Tracking</h3>
        {!reqs.length && <Empty msg="No requests submitted from this hospital yet." />}
        {reqs.map(r => {
          const tr = transfers.find(x => x.request_id === r.id)
          const t = tr ? tasks.find(x => x.transfer_id === tr.id) : null
          const ag = t && t.agent_id ? agents.find(a => a.id === t.agent_id) : null
          const trackerStatus = (t?.status === 'closed' || r.status === 'closed')
            ? 'closed'
            : (t?.status || r.status)
          return (
            <div key={r.id} className="rounded-2xl bg-white/85 border border-[#D91E3F]/15 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm text-[#3B0A16]">
                  {r.id} · {r.units}× {r.component} {r.abo_rh} from {r.bank_id}
                  {ag && <span className="ml-2 text-xs font-medium text-[#D91E3F]">· Agent: {ag.name} ({ag.vehicle})</span>}
                </div>
                <div className="flex items-center gap-2">
                  <Chip color={r.urgency === 'emergency' ? 'red' : 'blue'}>{r.urgency}</Chip>
                  <StatusPill status={trackerStatus} label={trackerStatus === 'accepted' ? 'Agent Accepted' : trackerStatus} />
                </div>
              </div>
              <StepTracker status={trackerStatus} />
              {t && (t.status === 'in_transit' || t.status === 'picked_up') && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#D91E3F]/10">
                  <span className="text-xs font-semibold text-[#3B0A16]/75">Confirm handover with 4-digit OTP (Simulated: <b>{t.otp}</b>):</span>
                  <input
                    value={otpMap[t.id] || ''}
                    onChange={e => setOtpMap({ ...otpMap, [t.id]: e.target.value })}
                    placeholder="Enter OTP"
                    className="text-xs bg-white border border-[#D91E3F]/25 rounded-xl px-3 py-1.5 w-28 text-[#3B0A16] num"
                  />
                  <Btn small kind="ok" onClick={async () => { try { await api.otp(t.id, otpMap[t.id]); say('Delivery confirmed via OTP!'); load() } catch (e) { say(e.message, 'err') } }}>
                    Confirm OTP
                  </Btn>
                </div>
              )}
            </div>
          )
        })}
      </GlassCard>
      {/* Blood Received and Borrowing History */}
      <GlassCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif-display text-2xl font-bold text-[#3B0A16]">Blood Received & Borrowing History</h3>
          <div className="flex flex-wrap gap-2 text-xs font-bold">
            <Chip color="green">Received: {reqs.filter(r => ['approved', 'partial', 'delivered', 'closed'].includes(r.status)).reduce((a, r) => a + r.units, 0)}u</Chip>
            <Chip color="blue">Completed: {reqs.filter(r => ['delivered', 'closed'].includes(r.status)).length}</Chip>
            <Chip color="amber">Pending: {reqs.filter(r => r.status === 'pending').length}</Chip>
            <Chip color="slate">Borrowing Owed: 0u</Chip>
          </div>
        </div>
        {!reqs.length ? <Empty msg="No received blood history for this hospital yet." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D91E3F]/15 text-[#3B0A16]/70">
                <tr>
                  <th className="py-2 pr-3">Request ID</th>
                  <th className="py-2 pr-3">Blood Bank</th>
                  <th className="py-2 pr-3">Component & Group</th>
                  <th className="py-2 pr-3">Units</th>
                  <th className="py-2 pr-3">Delivery Mode</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D91E3F]/10">
                {reqs.map(r => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-bold num">{r.id}</td>
                    <td className="py-2 pr-3">{r.bank_id || 'Auto-matched'}</td>
                    <td className="py-2 pr-3">{r.component} · {r.abo_rh}</td>
                    <td className="py-2 pr-3 num font-bold">{r.units}</td>
                    <td className="py-2 pr-3">{r.delivery_mode}</td>
                    <td className="py-2"><StatusPill status={r.status} label={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
      {/* Live Agent & Delivery Map */}
      <RouteMap sites={sites} transfers={transfers.filter(tr => tr.to_site === hosp || tr.from_site === hosp)} agents={agents} />

      {/* Return Unused Valid Units */}
      <GlassCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif-display text-2xl font-bold text-[#3B0A16]">Return Unused Valid Units</h3>
          <span className="text-xs text-[#3B0A16]/65">Requires transport/storage & receiving-bank quality check before re-entry</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 items-end text-xs font-semibold text-[#3B0A16]/80">
          <label>Return To Bank
            <select value={retBank} onChange={e => setRetBank(e.target.value)} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-2 text-sm text-[#3B0A16]">
              {sites.filter(s => s.type !== 'hospital').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label>Component
            <select value={retComp} onChange={e => setRetComp(e.target.value)} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-2 text-sm text-[#3B0A16]">
              <option value="platelet">Platelet</option>
              <option value="redcell">Red Cell</option>
            </select>
          </label>
          <label>Blood Group
            <select value={retGroup} onChange={e => setRetGroup(e.target.value)} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-2 text-sm text-[#3B0A16]">
              {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map(g => <option key={g}>{g}</option>)}
            </select>
          </label>
          <label>Units
            <input type="number" min={1} max={10} value={retUnits} onChange={e => setRetUnits(e.target.value)} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-2 text-sm text-[#3B0A16] num" />
          </label>
          <label>Transport
            <select value={retMode} onChange={e => setRetMode(e.target.value)} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-2 text-sm text-[#3B0A16]">
              <option value="agent">Agent Pickup</option>
              <option value="collection">Direct Return</option>
            </select>
          </label>
          <Btn small onClick={async () => {
            try {
              const res = await api.createReturn({ hospital_id: hosp, bank_id: retBank, component: retComp, abo_rh: retGroup, units: Number(retUnits), delivery_mode: retMode })
              say(`Return requested (${res.transfer_id}) — awaiting QC at ${retBank}`)
              load()
            } catch (e) { say(e.message, 'err') }
          }}>Submit Return</Btn>
        </div>
        {transfers.some(tr => tr.type === 'return' && tr.from_site === hosp) && (
          <div className="pt-3 border-t border-[#D91E3F]/10 space-y-2">
            <div className="text-xs font-bold text-[#3B0A16]/75 uppercase">My Return Requests</div>
            {transfers.filter(tr => tr.type === 'return' && tr.from_site === hosp).map(tr => {
              const t = tasks.find(x => x.transfer_id === tr.id)
              return (
                <div key={tr.id} className="flex flex-wrap items-center justify-between gap-2 bg-white/85 border border-[#D91E3F]/12 rounded-xl px-3.5 py-2 text-xs">
                  <span>
                    <b>{tr.id}</b> · {tr.units}× {tr.component} → <b>{sites.find(s => s.id === tr.to_site)?.name || tr.to_site}</b>
                    {t && <span className="ml-2 text-[#3B0A16]/65">· Task: {t.status} (OTP: {t.otp})</span>}
                  </span>
                  <StatusPill status={tr.status} label={tr.status} />
                </div>
              )
            })}
          </div>
        )}
      </GlassCard>
    </div>
  )
}
