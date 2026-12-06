'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { QrCode, Thermometer, KeyRound, Truck, CheckCircle2, AlertTriangle } from 'lucide-react'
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
  const [sites, setSites] = useState([])
  const [qrOpen, setQrOpen] = useState(null)
  const [qrUnitId, setQrUnitId] = useState('')
  const [tempInput, setTempInput] = useState({})
  const [otpInput, setOtpInput] = useState({})
  const [failReason, setFailReason] = useState({})
  const [brief, setBrief] = useState('')
  const icon = useIcon()

  const load = () => {
    Promise.all([api.agents(), api.tasks(), api.sites()])
      .then(([a, tks, s]) => {
        setAgents(a)
        setAllTasks(tks)
        setTasks(tks.filter(x => !x.agent_id || x.agent_id === aid))
        setSites(s)
      }).catch(() => {})
  }

  useEffect(() => { load() }, [tick, aid])
  if (!agents.length) return <Skeleton />

  const me = agents.find(a => a.id === aid)
  const onShift = me?.status !== 'off_shift'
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
    <div className="space-y-4 max-w-xl mx-auto">
      {/* Mobile-first Agent Header */}
      <div className="glass p-4 flex flex-wrap items-center gap-2.5">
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
              {task.component && (
                <div className="mt-1">Units: <b>{task.units || 1}× {task.component}</b>{task.unit_ids?.length ? ` (${task.unit_ids.join(', ')})` : ''}</div>
              )}
              <div className="mt-1 flex flex-wrap gap-3">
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
                  <Polyline positions={[[a.lat, a.lng], [b.lat, b.lng]]} pathOptions={{ color: '#D91E3F', weight: 3, dashArray: '6 6' }} />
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
