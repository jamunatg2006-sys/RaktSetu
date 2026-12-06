'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { QrCode, Thermometer, KeyRound, Truck, CheckCircle2, AlertTriangle, Navigation, Sparkles, MapPin } from 'lucide-react'
import { api, speak } from '@/components/api'
import { useLeaflet, makeDot } from '@/components/leafletIcon'
import { t } from '@/components/i18n'
import StatusPill from '@/components/StatusPill'
import { GlassCard, Btn, Chip, Empty, Skeleton, CountdownRing } from '@/components/ui'

const MapContainer = dynamic(() => import('react-leaflet').then(m => m.MapContainer), { ssr: false })
const TileLayer = dynamic(() => import('react-leaflet').then(m => m.TileLayer), { ssr: false })
const Marker = dynamic(() => import('react-leaflet').then(m => m.Marker), { ssr: false })
const Polyline = dynamic(() => import('react-leaflet').then(m => m.Polyline), { ssr: false })

function useIcon() {
  const L = useLeaflet()
  return (c) => makeDot(L, c, 14)
}

export default function AgentView({ tick, say, lang }) {
  const [agents, setAgents] = useState([])
  const [aid, setAid] = useState('agent-1')
  const [allTasks, setAllTasks] = useState([])
  const [tasks, setTasks] = useState([])
  const [transfers, setTransfers] = useState([])
  const [sites, setSites] = useState([])
  const [locLat, setLocLat] = useState('')
  const [locLng, setLocLng] = useState('')
  const [selTrId, setSelTrId] = useState('')
  const [optData, setOptData] = useState(null)
  const [optLoading, setOptLoading] = useState(false)
  const [optErr, setOptErr] = useState('')
  const [previewAgentId, setPreviewAgentId] = useState('')
  const [qrOpen, setQrOpen] = useState(null)
  const [qrUnitId, setQrUnitId] = useState('')
  const [tempInput, setTempInput] = useState({})
  const [otpInput, setOtpInput] = useState({})
  const [failReason, setFailReason] = useState({})
  const [brief, setBrief] = useState('')
  const icon = useIcon()

  const load = () => {
    Promise.all([api.agents(), api.tasks(), api.sites(), api.transfers()])
      .then(([a, tks, s, trs]) => {
        setAgents(a)
        setAllTasks(tks)
        setTasks(tks.filter(x => !x.agent_id || x.agent_id === aid))
        setSites(s)
        setTransfers(trs)
      }).catch(() => {})
  }

  useEffect(() => { load() }, [tick, aid])
  useEffect(() => {
    const cur = agents.find(a => a.id === aid)
    if (cur) {
      setLocLat(String(cur.last_lat ?? ''))
      setLocLng(String(cur.last_lng ?? ''))
    }
  }, [agents, aid])

  const pendingTransfers = transfers.filter(tr =>
    !['closed', 'settled', 'declined', 'failed_delivery', 'quarantined_review'].includes(tr.status)
  ).sort((a, b) => {
    const aUn = !a.agent_id ? 0 : 1
    const bUn = !b.agent_id ? 0 : 1
    return aUn - bUn
  })

  useEffect(() => {
    if (!selTrId && pendingTransfers.length) {
      setSelTrId(pendingTransfers[0].id)
    }
  }, [pendingTransfers.length])

  const runRouteOptimize = async (trid = selTrId) => {
    if (!trid) return
    setOptLoading(true)
    setOptErr('')
    try {
      const res = await api.routeOptimize(trid)
      setOptData(res)
      setPreviewAgentId(res?.optimization?.recommended?.agent_id || '')
    } catch (e) {
      setOptErr(e.message || 'Route optimization failed')
    } finally {
      setOptLoading(false)
    }
  }

  useEffect(() => {
    if (selTrId) runRouteOptimize(selTrId)
    else { setOptData(null); setPreviewAgentId('') }
  }, [selTrId, tick])

  if (!agents.length) return <Skeleton />

  const me = agents.find(a => a.id === aid)
  const onShift = me?.status !== 'off_shift'
  const opt = optData?.optimization
  const exp = optData?.explanation
  const activeCandidate = (opt?.eligible_agents || []).find(c => c.agent_id === previewAgentId) || opt?.recommended
  const optPickup = optData?.transfer ? sites.find(s => s.id === optData.transfer.from_site) : null
  const optDrop = optData?.transfer ? sites.find(s => s.id === optData.transfer.to_site) : null
  const act = async (fn, msg) => {
    try {
      const r = await fn
      say(msg + (r?.reassigned ? ` → reassigned ${r.reassigned}` : ''))
      load()
    } catch (e) { say(e.message || msg, 'err') }
  }

  const voiceStatus = (st, task) => {
    speak(st === 'picked_up' ? `Picked up from ${task.pickup_site}. ${t(lang, 'plateletsCold')}` : `Delivered to ${task.drop_site}.`, lang)
    act(api.taskStatus(task.id, st), st)
  }

  const submitTemp = async (task, val) => {
    try {
      const res = await api.logTemp(task.id, Number(val))
      if (res.temp_ok) say(`Temp ${res.reading_c}°C OK (${res.log_id}) — Simulated`)
      else say(`Temp ${res.reading_c}°C FAILED — units flagged for quarantine (Simulated)`, 'err')
      load()
    } catch (e) { say(e.message, 'err') }
  }

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      {/* Mobile-first Agent Header + Simulated Location Updater */}
      <div className="glass p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Truck size={18} className="text-[#D91E3F]" />
          <select value={aid} onChange={e => setAid(e.target.value)} className="text-sm bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-1.5 text-[#3B0A16] font-semibold flex-1 min-w-[160px]">
            {agents.map(a => {
              const activeCnt = allTasks.filter(t => t.agent_id === a.id && !['closed', 'delivered', 'failed_temp', 'declined', 'failed_delivery'].includes(t.status)).length
              return <option key={a.id} value={a.id}>{a.name} · {a.kind === 'partner_c' ? 'courier' : a.vehicle}{activeCnt ? ` (${activeCnt} active)` : ''}</option>
            })}
          </select>
          <StatusPill status={onShift ? 'healthy' : 'stale'} label={onShift ? 'On Shift' : 'Off Shift'} />
          <Btn small kind={onShift ? 'danger' : 'ok'} onClick={() => act(api.shift(aid, onShift ? 'off_shift' : 'on_shift'), onShift ? 'Shift off' : 'Shift on')}>
            {onShift ? 'Go Off Shift' : 'Go On Shift'}
          </Btn>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#D91E3F]/10 text-xs">
          <span className="font-semibold text-[#3B0A16]/75 flex items-center gap-1"><MapPin size={13} className="text-[#D91E3F]" /> Demo Location:</span>
          <input type="number" step="0.0001" value={locLat} onChange={e => setLocLat(e.target.value)} placeholder="Lat" className="w-24 bg-white border border-[#D91E3F]/20 rounded-xl px-2 py-1 num" />
          <input type="number" step="0.0001" value={locLng} onChange={e => setLocLng(e.target.value)} placeholder="Lng" className="w-24 bg-white border border-[#D91E3F]/20 rounded-xl px-2 py-1 num" />
          <Btn small kind="ghost" onClick={() => act(api.updateAgentLocation(aid, Number(locLat), Number(locLng)), 'Updated simulated agent location')}>Update Location</Btn>
          <span className="text-[11px] text-[#3B0A16]/60">
            Equip: <b>{me?.equipment || 'none'}</b> · Cap: <b>{me?.capacity_units ?? 0}u</b>
          </span>
        </div>
      </div>

      {/* AI Transport Route Optimization & Intelligent Agent Assignment */}
      <GlassCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif-display text-xl font-bold text-[#3B0A16] flex items-center gap-1.5">
              <Navigation size={18} className="text-[#D91E3F]" /> AI Route Optimization &amp; Agent Assignment
            </h3>
            <div className="text-xs text-[#3B0A16]/65">OSRM road routing (estimated duration without live traffic) · Operator confirmation required</div>
          </div>
          {pendingTransfers.length > 0 && (
            <div className="flex items-center gap-2">
              <select value={selTrId} onChange={e => setSelTrId(e.target.value)} className="text-xs bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-1.5 font-semibold">
                {pendingTransfers.map(tr => (
                  <option key={tr.id} value={tr.id}>{tr.id} · {tr.from_site} → {tr.to_site} ({tr.units}u {tr.component}) [{tr.agent_id ? `assigned: ${tr.agent_id}` : 'needs agent'}]</option>
                ))}
              </select>
              <Btn small kind="ghost" onClick={() => runRouteOptimize(selTrId)}>Optimize</Btn>
            </div>
          )}
        </div>

        {!pendingTransfers.length ? (
          <Empty msg="No unassigned approved transfers awaiting route optimization right now." />
        ) : optErr ? (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 flex items-center justify-between text-xs text-rose-900">
            <span>{optErr}</span>
            <Btn small onClick={() => runRouteOptimize(selTrId)}>Retry</Btn>
          </div>
        ) : optLoading && !opt ? (
          <Skeleton h={120} />
        ) : opt && (
          <div className="space-y-3">
            {!opt.ok || !activeCandidate ? (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 space-y-1">
                <div className="font-bold">{opt.reason}</div>
                {(opt.ineligible_agents || []).map(x => (
                  <div key={x.agent_id}>• <b>{x.name}</b>: {(x.ineligible_reasons || []).join('; ')}</div>
                ))}
              </div>
            ) : (
              <>
                <div className="rounded-2xl bg-white/85 border border-[#D91E3F]/20 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Chip color={activeCandidate.agent_id === opt.recommended?.agent_id ? 'green' : 'blue'}>
                        {activeCandidate.agent_id === opt.recommended?.agent_id ? `Recommended #1` : `Selected #${activeCandidate.rank}`}
                      </Chip>
                      <span className="font-bold text-sm text-[#3B0A16]">{activeCandidate.name} ({activeCandidate.vehicle})</span>
                      <Chip color="slate">Score {activeCandidate.score}/100</Chip>
                    </div>
                    <Btn
                      small
                      kind="ok"
                      disabled={Boolean(optData?.transfer?.agent_id)}
                      onClick={() => act(api.assignTransferAgent(selTrId, activeCandidate.agent_id), `Assigned ${activeCandidate.name} to ${selTrId}`)}
                    >
                      {optData?.transfer?.agent_id ? `Assigned (${optData.transfer.agent_id})` : 'Confirm Assignment'}
                    </Btn>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs num text-[#3B0A16]/80">
                    <div><b>Total Distance:</b> {activeCandidate.total_distance_km} km</div>
                    <div><b>Est. Journey:</b> {activeCandidate.total_duration_min} min</div>
                    <div><b>Equipment:</b> {opt.required_equipment} ✓</div>
                    <div><b>Capacity:</b> {activeCandidate.capacity_units}u ✓</div>
                  </div>
                  <div className="text-[11px] text-[#3B0A16]/65">
                    {activeCandidate.duration_label} · Urgency: <b>{opt.urgency}</b> · Deadline: <b>{activeCandidate.meets_deadline ? 'Met ✓' : 'Missed ⚠️'}</b>
                  </div>
                </div>

                {exp && (
                  <div className="rounded-2xl bg-rose-50/70 border border-[#D91E3F]/15 p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#D91E3F] flex items-center gap-1"><Sparkles size={13} /> AI Assignment Explanation</span>
                      <Chip color={exp.llm_used ? 'green' : 'blue'}>{exp.llm_used ? `Groq (${exp.model})` : 'Deterministic Fallback'}</Chip>
                    </div>
                    <p className="text-[#3B0A16]/85 font-medium">{exp.summary}</p>
                    {(exp.why_others_lower || []).length > 0 && (
                      <div className="text-[11px] text-[#3B0A16]/70">
                        <b>Comparison:</b> {exp.why_others_lower.join(' · ')}
                      </div>
                    )}
                  </div>
                )}

                {optPickup && optDrop && (
                  <div className="rounded-2xl overflow-hidden border border-[#D91E3F]/15">
                    <MapContainer center={[optPickup.lat, optPickup.lng]} zoom={12} style={{ height: 190, width: '100%' }}>
                      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                      <Marker position={[activeCandidate.last_lat, activeCandidate.last_lng]} icon={icon('#3B0A16')} />
                      <Marker position={[optPickup.lat, optPickup.lng]} icon={icon('#D91E3F')} />
                      <Marker position={[optDrop.lat, optDrop.lng]} icon={icon('#0D9488')} />
                      <Polyline positions={activeCandidate.route_geometry?.length ? activeCandidate.route_geometry : [[activeCandidate.last_lat, activeCandidate.last_lng], [optPickup.lat, optPickup.lng], [optDrop.lat, optDrop.lng]]} pathOptions={{ color: '#D91E3F', weight: 3.5 }} />
                    </MapContainer>
                  </div>
                )}

                {(opt.eligible_agents || []).length > 1 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[#3B0A16]/75 uppercase">Compare Alternative Eligible Agents (click to preview route)</div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {opt.eligible_agents.map(c => (
                        <button
                          key={c.agent_id}
                          onClick={() => setPreviewAgentId(c.agent_id)}
                          className={`text-left rounded-xl p-2.5 text-xs border transition cursor-pointer ${previewAgentId === c.agent_id ? 'bg-rose-50 border-[#D91E3F]' : 'bg-white/80 border-[#D91E3F]/15 hover:border-[#D91E3F]/40'}`}
                        >
                          <div className="font-bold text-[#3B0A16]">#{c.rank} {c.name} ({c.vehicle}) · {c.score}/100</div>
                          <div className="text-[#3B0A16]/70 num">{c.total_distance_km} km · {c.total_duration_min} min · {c.ranking_reason}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </GlassCard>

      {/* Agent Trip KPIs */}
      <div className="grid grid-cols-3 gap-3">
        {[
          ['Completed', tasks.filter(x => x.status === 'closed' || x.status === 'delivered').length, 'text-emerald-700'],
          ['Pending / Active', tasks.filter(x => !['closed', 'delivered', 'failed_temp', 'declined'].includes(x.status)).length, 'text-[#D91E3F]'],
          ['Failed / Cancelled', tasks.filter(x => ['failed_temp', 'declined'].includes(x.status)).length, 'text-amber-700'],
        ].map(([lbl, val, cls]) => (
          <div key={lbl} className="glass p-3 text-center">
            <div className="text-[11px] font-semibold text-[#3B0A16]/65">{lbl}</div>
            <div className={`text-2xl font-extrabold num ${cls}`}>{val}</div>
          </div>
        ))}
      </div>

      {!tasks.length && <Empty msg="No active tasks for this agent right now." />}

      {tasks.map(task => {
        const a = sites.find(s => s.id === task.pickup_site)
        const b = sites.find(s => s.id === task.drop_site)
        const remainH = Math.max(0, (task.time_limit || 6) - (Date.now() - new Date(task.assigned_at).getTime()) / 3600000)

        return (
          <GlassCard key={task.id} className="space-y-3.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-serif-display font-bold text-lg text-[#3B0A16]">{task.id}</span>
              <StatusPill status={task.status} label={task.status} />
              <StatusPill status="simulated" label="Simulated Checks" />
              <div className="flex-1" />
              <CountdownRing frac={Math.min(1, remainH / (task.time_limit || 6))} label={`${remainH.toFixed(1)}h`} />
            </div>

            <div className="text-xs font-medium text-[#3B0A16]/75 bg-white/75 rounded-2xl p-3 border border-[#D91E3F]/10 num">
              Pickup: <b>{a?.name || task.pickup_site}</b> → Drop: <b>{b?.name || task.drop_site}</b>
              {task.request_id && <span className="ml-2 text-[#D91E3F] font-bold">· Req: {task.request_id}</span>}
              {task.urgency && <span className="ml-2 uppercase font-bold">· {task.urgency}</span>}
              {task.component && (
                <div className="mt-1">Units: <b>{task.units || 1}× {task.component}</b>{task.unit_ids?.length ? ` (${task.unit_ids.join(', ')})` : ''} · Equip: <b>{task.required_equipment || 'standard'}</b> ({task.required_temp_range || '20-24°C'})</div>
              )}
              <div className="mt-1 flex flex-wrap gap-3">
                {task.route_distance_km != null && <span>Route: <b>{task.route_distance_km} km</b> (~{task.eta_min}m est., no live traffic)</span>}
                <span>QR: {task.qr_confirmed ? '✓ Verified' : 'Pending'}</span>
                <span>Temp: {task.temp_ok === 0 ? '⚠️ Failed (Quarantined)' : task.temperature_log_ref ? `✓ ${task.temperature_log_ref}` : 'Pending'}</span>
              </div>
            </div>

            {a && b && (
              <div className="rounded-2xl overflow-hidden border border-[#D91E3F]/15">
                <MapContainer center={[(a.lat + b.lat) / 2, (a.lng + b.lng) / 2]} zoom={12} style={{ height: 165, width: '100%' }} zoomControl={false} dragging={false}>
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  <Marker position={[a.lat, a.lng]} icon={icon('#D91E3F')} />
                  <Marker position={[b.lat, b.lng]} icon={icon('#0D9488')} />
                  <Polyline positions={task.route_geometry?.length ? task.route_geometry : [[a.lat, a.lng], [b.lat, b.lng]]} pathOptions={{ color: '#D91E3F', weight: 3, dashArray: task.route_geometry?.length ? undefined : '6 6' }} />
                </MapContainer>
              </div>
            )}

            {/* Step 1: Accept / Decline → Step 2: QR Pickup Scan → Step 3: Start Transit */}
            <div className="flex flex-wrap gap-2">
              {(task.status === 'requested' || task.status === 'assigned') && (
                <>
                  <Btn small kind="ok" onClick={() => act(api.taskAccept(task.id), 'Task accepted')}>Accept Task</Btn>
                  <Btn small kind="danger" onClick={() => act(api.taskDecline(task.id), 'Declined — reassigned')}>Decline</Btn>
                </>
              )}
              {task.status === 'accepted' && !task.qr_confirmed && (
                <Btn small onClick={() => setQrOpen(task.id)}>
                  <span className="flex items-center gap-1"><QrCode size={14} /> QR Pickup Scan (Simulated)</span>
                </Btn>
              )}
              {task.status === 'picked_up' && (
                <Btn small onClick={() => voiceStatus('in_transit', task)}>Start Transit</Btn>
              )}
              <Btn small kind="ghost" onClick={async () => { try { const r = await api.aiDispatch(task.transfer_id, lang); setBrief(r.brief); speak(r.brief, lang) } catch (e) { say(e.message, 'err') } }}>
                🔊 Nav Brief
              </Btn>
            </div>

            {qrOpen === task.id && (
              <div className="rounded-2xl bg-rose-50 border border-[#D91E3F]/25 p-4 text-center space-y-2">
                <div className="text-xs font-bold text-[#D91E3F] uppercase">Simulated QR Pickup Verification</div>
                <div className="text-4xl tracking-widest text-[#3B0A16]">▦▦▦</div>
                <p className="text-xs text-[#3B0A16]/75">Verify Unit ID & record pickup timestamp{task.unit_ids?.length ? ` (Expected: ${task.unit_ids[0]})` : ''}</p>
                <input
                  value={qrUnitId}
                  onChange={e => setQrUnitId(e.target.value)}
                  placeholder={task.unit_ids?.[0] || 'Unit ID (optional)'}
                  className="text-xs bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-1.5 w-44 text-[#3B0A16] num mx-auto block"
                />
                <div className="flex gap-2 justify-center">
                  <Btn small kind="ok" onClick={() => { act(api.qr(task.id, qrUnitId), 'QR pickup verified (Simulated)'); setQrOpen(null); setQrUnitId('') }}>Confirm QR Scan</Btn>
                  <Btn small kind="ghost" onClick={() => { setQrOpen(null); setQrUnitId('') }}>Cancel</Btn>
                </div>
              </div>
            )}

            {/* Step 2: Transport Temperature Check (Simulated) */}
            <div className="rounded-2xl bg-white/80 border border-[#D91E3F]/15 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#3B0A16]">
                <span className="flex items-center gap-1.5"><Thermometer size={14} className="text-[#D91E3F]" /> Transport Temperature Check (Simulated)</span>
                {task.temp_ok === 0 ? <span className="text-[#D91E3F] flex items-center gap-1"><AlertTriangle size={12} /> Failed</span> : <span className="text-emerald-700 flex items-center gap-1"><CheckCircle2 size={12} /> Range OK</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  step="0.1"
                  value={tempInput[task.id] ?? '22.0'}
                  onChange={e => setTempInput({ ...tempInput, [task.id]: e.target.value })}
                  className="text-xs bg-white border border-[#D91E3F]/20 rounded-xl px-2.5 py-1.5 w-24 text-[#3B0A16] num"
                />
                <span className="text-[11px] text-[#3B0A16]/65">°C (Platelets 20–24°C)</span>
                <Btn small kind="ok" onClick={() => submitTemp(task, tempInput[task.id] ?? '22.0')}>Log Pass (22°C)</Btn>
                <Btn small kind="danger" onClick={() => submitTemp(task, '4.0')}>Simulate Fail (4°C)</Btn>
              </div>
            </div>

            {/* Step 4: OTP Delivery Confirmation (available as soon as task is accepted) */}
            {['accepted', 'picked_up', 'in_transit'].includes(task.status) && (
              <div className="rounded-2xl bg-white/80 border border-[#D91E3F]/15 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[#3B0A16]">
                  <span className="flex items-center gap-1.5"><KeyRound size={14} className="text-[#D91E3F]" /> OTP Delivery Confirmation (Single Handover)</span>
                  <Chip color="amber">Demo OTP: {task.otp}</Chip>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    value={otpInput[task.id] || ''}
                    onChange={e => setOtpInput({ ...otpInput, [task.id]: e.target.value })}
                    placeholder="Enter 4-digit OTP"
                    className="text-xs bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-1.5 flex-1 text-[#3B0A16] num"
                  />
                  <Btn small kind="ok" onClick={() => act(api.otp(task.id, otpInput[task.id]), 'Handover confirmed via OTP (Simulated)')}>
                    Confirm Delivery
                  </Btn>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#D91E3F]/10">
                  <input
                    value={failReason[task.id] || ''}
                    onChange={e => setFailReason({ ...failReason, [task.id]: e.target.value })}
                    placeholder="Delay / rejection reason…"
                    className="text-xs bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-1 flex-1 min-w-[140px]"
                  />
                  <Btn small kind="ghost" onClick={() => act(api.failDelivery(task.id, 'delayed', failReason[task.id] || 'Traffic/handover delay'), 'Delivery delay reported to coordinator')}>Report Delay</Btn>
                  <Btn small kind="danger" onClick={() => act(api.failDelivery(task.id, 'rejected', failReason[task.id] || 'Recipient rejected delivery'), 'Rejected delivery flagged for quarantine')}>Reject Delivery</Btn>
                </div>
              </div>
            )}

            {brief && <div className="text-xs text-[#3B0A16]/80 bg-rose-50/60 rounded-xl p-2.5">🤖 {brief}</div>}
          </GlassCard>
        )
      })}

      {/* Agent Trip History Table */}
      {tasks.length > 0 && (
        <GlassCard className="space-y-3">
          <h3 className="font-serif-display text-lg font-bold text-[#3B0A16]">Agent Trip History</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D91E3F]/15 text-[#3B0A16]/70">
                <tr>
                  <th className="py-2 pr-2">Trip ID</th>
                  <th className="py-2 pr-2">Route</th>
                  <th className="py-2 pr-2">QR / Temp (Sim)</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D91E3F]/10">
                {tasks.map(t => (
                  <tr key={t.id}>
                    <td className="py-2 pr-2 font-bold num">{t.id}</td>
                    <td className="py-2 pr-2">{t.pickup_site} → {t.drop_site}</td>
                    <td className="py-2 pr-2">{t.qr_confirmed ? 'QR✓' : 'QR…'} · {t.temp_ok ? 'Temp✓' : 'Temp✗'}</td>
                    <td className="py-2"><StatusPill status={t.status} label={t.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}
    </div>
  )
}
