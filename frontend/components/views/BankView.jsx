'use client'
import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { AlertTriangle, RefreshCw, Plus, ArrowRightLeft, History, Network, Package, X, Sparkles } from 'lucide-react'
import { api, daysLeft } from '@/components/api'
import BloodBag from '@/components/BloodBag'
import StatusPill from '@/components/StatusPill'
import { GlassCard, Btn, Chip, Empty, Skeleton } from '@/components/ui'

const GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']

function fmtAge(iso) {
  if (!iso) return 'Unknown'
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (mins < 60) return `Updated ${mins} minutes ago`
  const hrs = Math.round(mins / 60)
  return hrs > 12 ? `Update required (${hrs}h ago)` : `Updated ${hrs} hours ago`
}

export default function BankView({ tick, say }) {
  const [sites, setSites] = useState([])
  const [units, setUnits] = useState([])
  const [recs, setRecs] = useState([])
  const [reqs, setReqs] = useState([])
  const [ledger, setLedger] = useState([])
  const [transfers, setTransfers] = useState([])
  const [history, setHistory] = useState([])
  const [forecast, setForecast] = useState([])
  const [bank, setBank] = useState('bank-a')
  const [tab, setTab] = useState('inventory') // inventory | exchanges | network
  const [reason, setReason] = useState('')
  const [detailTx, setDetailTx] = useState(null)
  const [ledgerFilter, setLedgerFilter] = useState('all')

  // Add Stock form
  const [newComp, setNewComp] = useState('platelet')
  const [newGroup, setNewGroup] = useState('O+')
  const [newQty, setNewQty] = useState(2)
  const [newExp, setNewExp] = useState('')
  const [dailyDemand, setDailyDemand] = useState('')
  const [safetyStock, setSafetyStock] = useState('')
  const [partialMap, setPartialMap] = useState({})
  const [bankPred, setBankPred] = useState(null)
  const [explainData, setExplainData] = useState(null)
  const [explainLoading, setExplainLoading] = useState(false)

  const openExplain = async (payload) => {
    setExplainLoading(true)
    try {
      const res = await api.explainRec(payload)
      setExplainData(res)
    } catch (e) {
      say(e.message, 'err')
    } finally {
      setExplainLoading(false)
    }
  }

  const load = () => {
    return Promise.allSettled([
      api.sites(),
      api.units(),
      api.recs(),
      api.requests(),
      api.ledger(bank, 'bank'),
      api.transfers(),
      api.stockHistory(bank, 'bank'),
      api.forecast(bank, 'platelet', 7),
      api.predictWastage({ site_id: bank }),
    ]).then(([s, u, r, q, l, tr, h, f, pw]) => {
      if (s.status === 'fulfilled') setSites(s.value)
      if (u.status === 'fulfilled') setUnits(u.value)
      if (r.status === 'fulfilled') setRecs(r.value)
      if (q.status === 'fulfilled') setReqs(q.value.filter((x) => x.status === 'pending'))
      if (l.status === 'fulfilled') setLedger(l.value)
      if (tr.status === 'fulfilled') setTransfers(tr.value)
      if (h.status === 'fulfilled') setHistory(h.value)
      if (f.status === 'fulfilled') setForecast(f.value.points || f.value.days || [])
      if (pw.status === 'fulfilled') setBankPred(pw.value)
    })
  }

  useEffect(() => { load() }, [tick, bank])
  useEffect(() => {
    const cs = sites.find((s) => s.id === bank)
    if (cs) {
      setDailyDemand(String(cs.daily_demand ?? 1))
      setSafetyStock(String(cs.safety_stock ?? 2))
    }
  }, [sites, bank])
  if (!sites.length) return <Skeleton />

  const currentSite = sites.find((s) => s.id === bank)
  const hoursOld = currentSite ? (Date.now() - new Date(currentSite.last_updated).getTime()) / 3600000 : 0
  const isStale = hoursOld > 12

  const myUnits = units.filter((u) => u.site_id === bank)
  const availUnits = myUnits.filter((u) => u.status === 'available' && daysLeft(u.expires_at) > 0)
  const reservedUnits = myUnits.filter((u) => u.status === 'reserved')
  const expiredUnits = myUnits.filter((u) => u.status === 'expired' || (u.status === 'available' && daysLeft(u.expires_at) <= 0))
  const approachingUnits = availUnits.filter((u) => daysLeft(u.expires_at) <= 6)
  const transferredOut = transfers.filter((tr) => tr.from_site === bank && (tr.status === 'closed' || tr.status === 'settled' || tr.status === 'in_transit'))

  const owedToMe = ledger.filter((l) => l.creditor === bank && l.status !== 'settled').reduce((acc, l) => acc + Math.max(0, l.units - (l.paid_units || 0)), 0)
  const iOwe = ledger.filter((l) => l.debtor === bank && l.status !== 'settled').reduce((acc, l) => acc + Math.max(0, l.units - (l.paid_units || 0)), 0)

  const myRecs = recs.filter((r) => r.from_site === bank || r.to_site === bank)
  const pendingSwaps = transfers.filter((tr) => tr.to_site === bank && tr.status === 'pending_partner_approval')
  const incomingReturns = transfers.filter((tr) => tr.type === 'return' && tr.to_site === bank && !['closed', 'quarantined_review'].includes(tr.status))
  const inbox = reqs.filter((r) => !r.bank_id || r.bank_id === bank)
  const exchangesBadge = inbox.length + pendingSwaps.length + incomingReturns.length

  const act = async (fn, msg) => {
    try {
      await fn
      await load()
      say(msg)
    } catch (e) {
      say(e.message, 'err')
    }
  }

  const handleAddStock = async (e) => {
    e.preventDefault()
    await act(
      api.addUnits({ site_id: bank, component: newComp, abo_rh: newGroup, quantity: Number(newQty), expires_at: newExp ? new Date(newExp).toISOString() : '' }, 'bank', bank),
      `Added ${newQty}× ${newComp} ${newGroup} to ${bank}`
    )
    setNewExp('')
  }

  const maxBagUnits = Math.max(8, ...GROUPS.map((grp) => availUnits.filter((u) => u.abo_rh === grp).length))
  const bagCards = GROUPS.map((grp) => {
    const matching = availUnits.filter((u) => u.abo_rh === grp)
    const minD = matching.length ? Math.min(...matching.map((u) => daysLeft(u.expires_at))) : 0
    const risk = matching.length === 0 ? 'stale' : minD < 2 ? 'critical' : minD <= 6 ? 'expiring' : 'healthy'
    const plt = matching.filter((u) => ['platelet', 'rdp', 'sdp'].includes(u.component.toLowerCase())).length
    const rc = matching.filter((u) => ['redcell', 'prbc'].includes(u.component.toLowerCase())).length
    const ffp = matching.length - plt - rc
    const compLabel = [plt ? `${plt}p` : '', rc ? `${rc}rc` : '', ffp ? `${ffp}ffp` : ''].filter(Boolean).join(' · ') || 'Empty'
    return {
      group: grp,
      units: matching.length,
      maxUnits: maxBagUnits,
      risk,
      stale: isStale,
      component: compLabel,
      expiryLabel: matching.length ? `${minD.toFixed(1)}d left` : '0 units',
    }
  })

  const chartData = (forecast.length ? forecast : Array.from({ length: 7 }, (_, i) => ({ day: `D${i + 1}`, demand: currentSite?.daily_demand || 1.5 }))).slice(0, 7).map((d, i) => ({
    name: `Day ${d.day || i + 1}`,
    demand: d.demand ?? 1.5,
    stock: Math.max(0, availUnits.length - Math.round((d.demand ?? 1.5) * (i + 1))),
  }))

  const otherBanks = sites.filter((s) => s.type !== 'hospital' && s.id !== bank)
  const myBankTransfers = transfers.filter((tr) => (tr.from_site === bank || tr.to_site === bank) && !tr.to_site.startsWith('hosp'))
  const myHospIssues = transfers.filter((tr) => tr.from_site === bank && tr.to_site.startsWith('hosp'))
  const filteredLedger = ledger.filter((l) => ledgerFilter === 'all' || l.status === ledgerFilter)

  return (
    <div className="space-y-6">
      {/* Bank Selector + Sub-tabs */}
      <div className="glass p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-bold text-[#2A0810]">Blood Bank:</span>
          <select value={bank} onChange={(e) => setBank(e.target.value)} className="text-sm bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-2 text-[#2A0810] font-semibold">
            {sites.filter((s) => s.type !== 'hospital').map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <StatusPill status={isStale ? 'stale' : 'healthy'} label={fmtAge(currentSite?.last_updated)} />
        </div>

        <div className="flex flex-wrap gap-1.5 bg-[#D91E3F]/8 rounded-2xl p-1">
          {[
            ['inventory', 'Inventory & Expiry', Package],
            ['exchanges', 'Exchanges & Ledger', ArrowRightLeft],
            ['network', 'Network & History', Network],
          ].map(([k, label, Icon]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`text-xs sm:text-sm font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition cursor-pointer ${
                tab === k ? 'bg-[#D91E3F] text-white shadow-sm' : 'text-[#2A0810]/75 hover:bg-white/70'
              }`}
            >
              <Icon size={14} /> {label}
              {k === 'exchanges' && exchangesBadge > 0 && (
                <span className={`ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${tab === k ? 'bg-white text-[#D91E3F]' : 'bg-[#D91E3F] text-white'}`}>
                  {exchangesBadge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Stale-data guardrail banner */}
      {isStale && (
        <div className="rounded-3xl bg-amber-50 border-2 border-dashed border-amber-400 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-amber-950">
            <AlertTriangle className="text-amber-600 shrink-0" size={22} />
            <div>
              <div className="font-bold text-sm">Stock update required to unlock swaps.</div>
              <div className="text-xs text-amber-900/80">Last updated {hoursOld.toFixed(1)}h ago (system 12h freshness rule).</div>
            </div>
          </div>
          <Btn small onClick={() => act(api.refreshSite(bank), 'Stock timestamp refreshed — swaps unlocked!')}>
            <span className="flex items-center gap-1.5"><RefreshCw size={14} /> Refresh Stock Now</span>
          </Btn>
        </div>
      )}

      {/* A. Overall Stock Overview (8 clear metrics) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {[
          ['Available', availUnits.length, 'text-emerald-700'],
          ['Platelets', availUnits.filter((u) => ['platelet', 'rdp', 'sdp'].includes(u.component.toLowerCase())).length, 'text-[#D91E3F]'],
          ['Red Cells', availUnits.filter((u) => ['redcell', 'prbc'].includes(u.component.toLowerCase())).length, 'text-[#2A0810]'],
          ['Expiring (≤6d)', approachingUnits.length, 'text-amber-600'],
          ['Expired', expiredUnits.length, 'text-rose-700'],
          ['Reserved', reservedUnits.length, 'text-sky-700'],
          ['Transferred', transferredOut.reduce((a, t) => a + t.units, 0), 'text-[#2A0810]'],
          ['Net Ledger', `+${owedToMe} / -${iOwe}`, 'text-[#D91E3F]'],
        ].map(([lbl, val, cls]) => (
          <div key={lbl} className="glass p-3.5 text-center">
            <div className="text-xs font-semibold text-[#2A0810]/65">{lbl}</div>
            <div className={`text-2xl font-extrabold mt-1 num ${cls}`}>{val}</div>
          </div>
        ))}
      </div>

      {/* Incoming Hospital Returns (Quality Check — visible on any tab) */}
      {incomingReturns.length > 0 && (
        <GlassCard className="border-2 border-[#D91E3F]/30 space-y-3">
          <h3 className="font-serif-display text-xl font-bold text-[#D91E3F]">Incoming Hospital Returns (Quality Check & Approval)</h3>
          {incomingReturns.map((tr) => (
            <div key={tr.id} className="flex flex-wrap items-center justify-between gap-3 bg-white/90 border border-[#D91E3F]/15 rounded-2xl p-3.5 text-sm">
              <div>
                <div className="font-bold text-[#2A0810]">{tr.id} · Return from {sites.find((s) => s.id === tr.from_site)?.name || tr.from_site} ({tr.units}× {tr.component})</div>
                <div className="text-xs text-[#2A0810]/65">Status: {tr.status} · Requires transport/storage & receiving-site QC before re-entering stock</div>
              </div>
              <div className="flex gap-2">
                <Btn small kind="ok" onClick={() => act(api.returnQualityCheck(tr.id, { passed: true, temp_ok: true, note: 'Storage & visual QC passed' }), 'QC Passed — units re-entered available stock')}>Pass QC & Restock</Btn>
                <Btn small kind="danger" onClick={() => act(api.returnQualityCheck(tr.id, { passed: false, temp_ok: false, note: 'Cold-chain/QC failed' }), 'QC Failed — units quarantined')}>Fail QC (Quarantine)</Btn>
              </div>
            </div>
          ))}
        </GlassCard>
      )}

      {/* TAB 1: INVENTORY & EXPIRY */}
      {tab === 'inventory' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {bagCards.map((b) => <BloodBag key={b.group} {...b} />)}
          </div>

          {/* Add Stock Form */}
          <GlassCard>
            <h3 className="font-serif-display text-xl font-bold text-[#2A0810] mb-3 flex items-center gap-2">
              <Plus size={18} className="text-[#D91E3F]" /> Add Newly Collected / Received Stock
            </h3>
            <form onSubmit={handleAddStock} className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
              <label className="text-xs font-semibold text-[#2A0810]/75">Component
                <select value={newComp} onChange={(e) => setNewComp(e.target.value)} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-2 text-sm text-[#2A0810]">
                  <option value="platelet">Platelet (5d default)</option>
                  <option value="redcell">PRBC / Red Cell (35d default)</option>
                  <option value="ffp">FFP (365d default)</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-[#2A0810]/75">Blood Group
                <select value={newGroup} onChange={(e) => setNewGroup(e.target.value)} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-2 text-sm text-[#2A0810]">
                  {GROUPS.map((g) => <option key={g}>{g}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-[#2A0810]/75">Quantity
                <input type="number" min={1} max={50} value={newQty} onChange={(e) => setNewQty(e.target.value)} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-2 text-sm text-[#2A0810] num" />
              </label>
              <label className="text-xs font-semibold text-[#2A0810]/75">Actual Expiry Date (optional)
                <input type="date" value={newExp} onChange={(e) => setNewExp(e.target.value)} className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-2 text-sm text-[#2A0810]" />
              </label>
              <Btn type="submit" className="w-full">Add Units</Btn>
            </form>
            <div className="mt-4 pt-3 border-t border-[#D91E3F]/10 flex flex-wrap items-end gap-3">
              <label className="text-xs font-semibold text-[#2A0810]/75">Daily Consumption (units/day)
                <input type="number" step="0.1" min="0" value={dailyDemand} onChange={(e) => setDailyDemand(e.target.value)} className="mt-1 block w-36 bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-1.5 text-sm text-[#2A0810] num" />
              </label>
              <label className="text-xs font-semibold text-[#2A0810]/75">Min Safety Stock (units)
                <input type="number" min="0" value={safetyStock} onChange={(e) => setSafetyStock(e.target.value)} className="mt-1 block w-36 bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-1.5 text-sm text-[#2A0810] num" />
              </label>
              <Btn small kind="ghost" onClick={() => act(api.updateSiteSettings(bank, { daily_demand: Number(dailyDemand), safety_stock: Number(safetyStock) }, 'bank', bank), 'Updated daily consumption & safety stock')}>
                Save Bank Thresholds
              </Btn>
            </div>
          </GlassCard>

          {/* Expiry Monitoring (6-day threshold) + Unit Inventory Table */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <GlassCard className="lg:col-span-5 space-y-3">
              <h3 className="font-serif-display text-xl font-bold text-[#2A0810]">Expiry Monitoring (&le; 6 Days)</h3>
              {!approachingUnits.length && !expiredUnits.length && <Empty msg="No expired or approaching-expiry units." />}
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {expiredUnits.map((u) => (
                  <div key={u.id} className="flex items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-2xl px-3.5 py-2.5 text-xs">
                    <div>
                      <div className="font-bold text-rose-900">{u.id} · {u.component} {u.abo_rh}</div>
                      <div className="text-rose-700">Expired ({new Date(u.expires_at).toLocaleDateString()})</div>
                    </div>
                    <StatusPill status="critical" label="Expired" />
                  </div>
                ))}
                {approachingUnits.map((u) => {
                  const dl = daysLeft(u.expires_at)
                  return (
                    <div key={u.id} className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-2xl px-3.5 py-2.5 text-xs">
                      <div>
                        <div className="font-bold text-amber-950">{u.id} · {u.component} {u.abo_rh}</div>
                        <div className="text-amber-800">{dl.toFixed(1)} days left · Exp {new Date(u.expires_at).toLocaleDateString()}</div>
                      </div>
                      <StatusPill status="expiring" label="Approaching" />
                    </div>
                  )
                })}
              </div>
            </GlassCard>

            <GlassCard className="lg:col-span-7 space-y-3">
              <h3 className="font-serif-display text-xl font-bold text-[#2A0810]">Unit Inventory Table ({myUnits.length})</h3>
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#D91E3F]/15 text-[#2A0810]/70">
                    <tr>
                      <th className="py-2 pr-2">Unit ID</th>
                      <th className="py-2 pr-2">Component</th>
                      <th className="py-2 pr-2">Group</th>
                      <th className="py-2 pr-2">Expiry</th>
                      <th className="py-2 pr-2">Shelf Left</th>
                      <th className="py-2 pr-2">Status</th>
                      <th className="py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D91E3F]/10">
                    {myUnits.map((u) => {
                      const dl = daysLeft(u.expires_at)
                      return (
                        <tr key={u.id}>
                          <td className="py-2 pr-2 font-bold num">{u.id}</td>
                          <td className="py-2 pr-2">{u.component}</td>
                          <td className="py-2 pr-2 font-bold">{u.abo_rh}</td>
                          <td className="py-2 pr-2 num">{new Date(u.expires_at).toLocaleDateString()}</td>
                          <td className="py-2 pr-2 num">{dl <= 0 ? '0d' : `${dl.toFixed(1)}d`}</td>
                          <td className="py-2 pr-2">
                            <StatusPill status={u.status === 'expired' ? 'critical' : u.status === 'reserved' ? 'expiring' : u.status === 'available' ? 'healthy' : 'stale'} label={u.status} />
                          </td>
                          <td className="py-2 flex gap-1">
                            {u.status === 'available' ? (
                              <>
                                <button onClick={() => act(api.updateUnitStatus(u.id, 'issued', 'bank', bank), `${u.id} marked issued`)} className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer">Issue</button>
                                <button onClick={() => act(api.updateUnitStatus(u.id, 'expired', 'bank', bank), `${u.id} marked expired`)} className="px-2 py-1 rounded-lg bg-rose-50 text-[#D91E3F] font-semibold hover:bg-rose-100 cursor-pointer">Expire</button>
                                <button onClick={() => act(api.updateUnitStatus(u.id, 'discarded', 'bank', bank), `${u.id} marked discarded`)} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200 cursor-pointer">Discard</button>
                              </>
                            ) : (
                              <button onClick={() => act(api.updateUnitStatus(u.id, 'available', 'bank', bank), `${u.id} restored to available`)} className="px-2 py-1 rounded-lg bg-sky-50 text-sky-800 font-semibold hover:bg-sky-100 cursor-pointer">Restore</button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </GlassCard>
          </div>

          {/* Stock Additions & Removals History */}
          <GlassCard className="space-y-3">
            <h3 className="font-serif-display text-xl font-bold text-[#2A0810] flex items-center gap-2">
              <History size={18} className="text-[#D91E3F]" /> Stock Additions & Removals History
            </h3>
            <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs">
              {history.slice(0, 20).map((ev) => (
                <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 bg-white/80 border border-[#D91E3F]/10 rounded-xl px-3 py-2">
                  <span><b>{ev.unit_id}</b> · {ev.event_type.toUpperCase()} · {ev.component} {ev.abo_rh} — {ev.detail}</span>
                  <span className="text-[#2A0810]/55 num">{new Date(ev.ts).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </GlassCard>

          {/* Predictive Wastage Intelligence (This Bank) */}
          {bankPred && (() => {
            const sitePred = (bankPred.by_site || []).find((x) => x.site_id === bank)
            const riskUnits = (bankPred.filtered_units || []).filter((u) => u.risk_level !== 'low')
            return (
              <GlassCard className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-serif-display text-xl font-bold text-[#2A0810] flex items-center gap-2">
                    <Sparkles size={18} className="text-[#D91E3F]" /> AI Predictive Wastage Risk
                  </h3>
                  <Chip color="blue">{bankPred.method_label}</Chip>
                </div>
                {sitePred && (
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Chip color="red">Critical: {sitePred.critical}</Chip>
                    <Chip color="amber">High: {sitePred.high}</Chip>
                    <Chip color="slate">Medium: {sitePred.medium}</Chip>
                    <Chip color="green">Predicted Waste (7d): {sitePred.predicted_wasted}</Chip>
                  </div>
                )}
                {(sitePred?.recommendations || []).length > 0 && (
                  <ul className="text-xs text-[#2A0810]/80 list-disc pl-5 space-y-0.5">
                    {sitePred.recommendations.map((recText, idx) => <li key={idx}>{recText}</li>)}
                  </ul>
                )}
                {!riskUnits.length ? (
                  <Empty msg="No medium/high/critical wastage risk units predicted at this bank." />
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto text-xs">
                    {riskUnits.map((u) => (
                      <div key={u.unit_id} className="flex flex-wrap items-center justify-between gap-2 bg-white/85 border border-[#D91E3F]/12 rounded-xl px-3 py-2">
                        <span><b>{u.unit_id}</b> · {u.component} {u.abo_rh} · {u.remaining_hours}h left — {u.reason}</span>
                        <div className="flex items-center gap-1.5">
                          <StatusPill status={u.risk_level === 'critical' ? 'critical' : 'expiring'} label={u.risk_level} />
                          {u.recommendation_ref && (
                            <Btn small kind="ghost" onClick={() => setTab('exchanges')}>View Move</Btn>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </GlassCard>
            )
          })()}
        </div>
      )}

      {/* TAB 2: EXCHANGES, LEDGER & INBOX */}
      {tab === 'exchanges' && (
        <div className="space-y-6">
          {/* Pending Partner Swap Approvals */}
          {pendingSwaps.length > 0 && (
            <GlassCard className="border-2 border-[#D91E3F]/30 space-y-3">
              <h3 className="font-serif-display text-xl font-bold text-[#D91E3F]">Swaps Awaiting Your Bank&apos;s Approval</h3>
              {pendingSwaps.map((tr) => (
                <div key={tr.id} className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl p-4 border border-[#D91E3F]/15">
                  <div className="text-sm">
                    <b>{tr.from_site}</b> offers <b>{tr.units}× {tr.component}</b> in exchange for <b>{tr.return_units}× {tr.component}</b>
                  </div>
                  <Btn small kind="ok" onClick={() => act(api.partnerApprove(tr.id), 'Partner swap approved & settled!')}>Approve Swap</Btn>
                </div>
              ))}
            </GlassCard>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <GlassCard className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif-display text-xl font-bold text-[#2A0810]">Recommended Exchanges</h3>
                {!myRecs.length && (
                  <Btn small kind="ghost" onClick={() => openExplain({ type: 'do_nothing' })}>
                    <span className="flex items-center gap-1"><Sparkles size={13} /> Explain Why Do Nothing</span>
                  </Btn>
                )}
              </div>
              {!myRecs.length && <Empty msg="Do Nothing — no safe/useful transfer available right now." />}
              {myRecs.map((r, i) => {
                const pUnits = Math.max(1, Math.min(r.units, Number(partialMap[i] ?? Math.max(1, r.units - 1))))
                return (
                <div key={i} className="rounded-2xl bg-white/90 border border-[#D91E3F]/15 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-[#D91E3F] text-white uppercase">{r.type.replace('_', ' ')}</span>
                      <span className="font-bold text-sm text-[#2A0810]">{r.units}× {r.component} · {r.from_name} → {r.to_name}</span>
                    </div>
                    <Btn small kind="ghost" onClick={() => openExplain({ from_site: r.from_site, to_site: r.to_site, component: r.component, type: r.type, units: r.units })}>
                      <span className="flex items-center gap-1"><Sparkles size={12} /> Explain AI</span>
                    </Btn>
                  </div>
                  <p className="text-xs text-[#2A0810]/75">{r.explanation}</p>
                  <div className="text-xs text-[#2A0810]/60 num">Waste {r.waste_before} → {r.waste_after} · {r.km} km · FEFO ✓</div>
                  <div className="flex gap-2 pt-1 flex-wrap items-center">
                    {r.type === 'take_back' ? (
                      <Btn small kind="ok" onClick={() => act(api.approveRec({ from_site: r.from_site, to_site: r.to_site, component: r.component, units: r.units, type: 'take_back', return_units: 0 }), 'Take-back approved — ledger credit claimed')}>
                        Accept Take Back (Claim Credit)
                      </Btn>
                    ) : (
                      <>
                        <Btn small kind="ok" onClick={() => act(api.approveRec({ from_site: r.from_site, to_site: r.to_site, component: r.component, units: r.units, type: 'swap', return_units: r.units }), 'Equal swap proposed — awaiting partner bank approval')}>
                          Accept Equal Swap
                        </Btn>
                        <Btn small kind="ghost" onClick={() => act(api.approveRec({ from_site: r.from_site, to_site: r.to_site, component: r.component, units: r.units, type: 'give', return_units: 0 }), 'Give approved — ledger credit recorded')}>
                          Accept as Give (Credit)
                        </Btn>
                      </>
                    )}
                    {r.units > 1 && (
                      <div className="flex items-center gap-1">
                        <input type="number" min={1} max={r.units - 1} value={pUnits} onChange={(e) => setPartialMap({ ...partialMap, [i]: e.target.value })} className="w-14 text-xs bg-white border border-[#D91E3F]/20 rounded-xl px-2 py-1 num" />
                        <Btn small kind="ghost" onClick={() => act(api.approveRec({ from_site: r.from_site, to_site: r.to_site, component: r.component, units: pUnits, type: r.type === 'take_back' ? 'take_back' : 'give', return_units: 0 }), `Partially approved (${pUnits}u)`)}>
                          Partial
                        </Btn>
                      </div>
                    )}
                    <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reject reason…" className="text-xs bg-white border border-[#D91E3F]/20 rounded-xl px-3 py-1.5 flex-1 min-w-[110px]" />
                    <Btn small kind="danger" onClick={() => act(api.declineRec({ from_site: r.from_site, to_site: r.to_site, component: r.component, units: r.units, reason }), 'Recommendation rejected')}>
                      Reject
                    </Btn>
                  </div>
                </div>
                )
              })}
            </GlassCard>

            <GlassCard className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-serif-display text-xl font-bold text-[#2A0810]">Borrowing & Lending Ledger</h3>
                <select value={ledgerFilter} onChange={(e) => setLedgerFilter(e.target.value)} className="text-xs bg-white border border-[#D91E3F]/20 rounded-xl px-2 py-1">
                  <option value="all">All</option>
                  <option value="open">Open</option>
                  <option value="partially_settled">Partial</option>
                  <option value="settled">Settled</option>
                </select>
              </div>
              {!filteredLedger.length && <Empty msg="No ledger transactions match this filter." />}
              {filteredLedger.map((l) => {
                const rem = Math.max(0, l.units - (l.paid_units || 0))
                return (
                  <div key={l.id} className="bg-white/90 border border-[#D91E3F]/12 rounded-2xl p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-[#2A0810]">{l.creditor} → {l.debtor}</span>
                      <StatusPill status={l.status === 'settled' ? 'closed' : 'expiring'} label={l.status} />
                    </div>
                    <div className="text-[#2A0810]/70 num">
                      {l.component} · Total: {l.units}u · Paid: {l.paid_units || 0}u · Remaining: <b>{rem}u</b>
                    </div>
                    {l.status !== 'settled' && (
                      <div className="flex gap-2">
                        <Btn small kind="ghost" onClick={() => act(api.repayLedger(l.id, 1, l.component), 'Repaid 1 unit on ledger')}>Repay 1u</Btn>
                        <Btn small kind="ok" onClick={() => act(api.repayLedger(l.id, rem, l.component), 'Ledger fully settled')}>Settle Full ({rem}u)</Btn>
                      </div>
                    )}
                  </div>
                )
              })}
            </GlassCard>
          </div>

          {/* Incoming Hospital Requests */}
          <GlassCard className="space-y-3">
            <h3 className="font-serif-display text-xl font-bold text-[#2A0810]">Incoming Hospital Requests</h3>
            {!inbox.length && <Empty msg="No pending hospital requests for this bank." />}
            {inbox.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 bg-white/90 border border-[#D91E3F]/12 rounded-2xl p-3.5 text-sm">
                <Chip color={r.urgency === 'emergency' ? 'red' : 'blue'}>{r.urgency}</Chip>
                <div>
                  <div className="font-bold text-[#2A0810]">{r.id} · {sites.find((s) => s.id === r.hospital_id)?.name || r.hospital_id}</div>
                  <div className="text-xs text-[#2A0810]/70 num">
                    {r.units}× {r.component} {r.abo_rh} · {r.delivery_mode} · Needed {new Date(r.needed_by).toLocaleDateString()}
                    {r.created_at ? ` · Sent ${new Date(r.created_at).toLocaleTimeString()}` : ''}
                  </div>
                </div>
                <div className="flex-1" />
                <Btn small kind="ok" onClick={() => act(api.reqAccept(r.id, undefined, bank), 'Approved & stock reserved')}>Approve & Reserve</Btn>
                {r.units > 1 && <Btn small kind="ghost" onClick={() => act(api.reqPartial(r.id, r.units - 1, bank), 'Partially approved & reserved')}>Partial ({r.units - 1}u)</Btn>}
                <Btn small kind="danger" onClick={() => act(api.reqDecline(r.id, bank), 'Request rejected')}>Reject</Btn>
              </div>
            ))}
          </GlassCard>
        </div>
      )}

      {/* TAB 3: NETWORK BLOOD BANKS, FORECAST & TRANSACTION HISTORY */}
      {tab === 'network' && (
        <div className="space-y-6">
          <GlassCard className="space-y-3">
            <h3 className="font-serif-display text-xl font-bold text-[#2A0810]">Network Blood Banks (Public Stock Visibility)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#D91E3F]/15 text-[#2A0810]/70">
                  <tr>
                    <th className="py-2 pr-3">Blood Bank</th>
                    <th className="py-2 pr-3">Available Units</th>
                    <th className="py-2 pr-3">Platelets / Red Cells</th>
                    <th className="py-2 pr-3">Expiring (&le;6d)</th>
                    <th className="py-2">Stock Freshness</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D91E3F]/10">
                  {otherBanks.map((ob) => {
                    const obUnits = units.filter((u) => u.site_id === ob.id && u.status === 'available' && daysLeft(u.expires_at) > 0)
                    const obExp = obUnits.filter((u) => daysLeft(u.expires_at) <= 6).length
                    const obHrs = (Date.now() - new Date(ob.last_updated).getTime()) / 3600000
                    return (
                      <tr key={ob.id}>
                        <td className="py-2.5 pr-3 font-bold text-[#2A0810]">{ob.name}</td>
                        <td className="py-2.5 pr-3 num font-bold">{obUnits.length}</td>
                        <td className="py-2.5 pr-3 num">{obUnits.filter((u) => u.component === 'platelet').length} / {obUnits.filter((u) => u.component === 'redcell').length}</td>
                        <td className="py-2.5 pr-3 num">{obExp}</td>
                        <td className="py-2.5"><StatusPill status={obHrs > 12 ? 'stale' : 'healthy'} label={fmtAge(ob.last_updated)} /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </GlassCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <GlassCard className="space-y-3">
              <h3 className="font-serif-display text-xl font-bold text-[#2A0810]">Transaction History</h3>
              <div className="text-xs font-bold uppercase text-[#D91E3F]">Bank-to-Bank Exchanges ({myBankTransfers.length})</div>
              {myBankTransfers.map((tr) => (
                <div key={tr.id} className="flex items-center justify-between gap-2 bg-white/85 border border-[#D91E3F]/12 rounded-xl px-3.5 py-2.5 text-xs">
                  <button onClick={() => setDetailTx(tr)} className="text-left flex-1 hover:text-[#D91E3F] cursor-pointer">
                    <b>{tr.id}</b> · {tr.from_site} → {tr.to_site} ({tr.units}u {tr.component})
                  </button>
                  {tr.status === 'approved' && !tr.agent_id && (
                    <Btn small kind="ghost" onClick={() => act(api.requestAgent({ transfer_id: tr.id, requested_by: bank }), `Agent requested for ${tr.id}`)}>Request Agent</Btn>
                  )}
                  <StatusPill status={tr.status} label={tr.status} />
                </div>
              ))}
              <div className="text-xs font-bold uppercase text-[#D91E3F] pt-2">Hospital Issues ({myHospIssues.length})</div>
              {myHospIssues.map((tr) => (
                <button key={tr.id} onClick={() => setDetailTx(tr)} className="w-full text-left flex items-center justify-between bg-white/85 border border-[#D91E3F]/12 rounded-xl px-3.5 py-2.5 text-xs hover:border-[#D91E3F] cursor-pointer">
                  <span><b>{tr.id}</b> · Issued to {tr.to_site} ({tr.units}u {tr.component})</span>
                  <StatusPill status={tr.status} label={tr.status} />
                </button>
              ))}
            </GlassCard>

            <GlassCard className="space-y-3">
              <h3 className="font-serif-display text-xl font-bold text-[#2A0810]">7-Day Shortage & Demand Forecast</h3>
              <div className="w-full h-[240px] min-w-0">
                <ResponsiveContainer>
                  <BarChart data={chartData}>
                    <XAxis dataKey="name" tick={{ fill: '#2A0810', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#2A0810', fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="stock" fill="#D91E3F" radius={[6, 6, 0, 0]} name="Projected Stock" />
                    <Bar dataKey="demand" fill="#F59E0B" radius={[6, 6, 0, 0]} name="Daily Demand" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>
          </div>
        </div>
      )}

      {/* Transaction Detail Modal */}
      {detailTx && (
        <div className="fixed inset-0 z-50 bg-[#2A0810]/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setDetailTx(null)}>
          <div className="glass-strong w-full max-w-md p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h4 className="font-serif-display text-xl font-bold text-[#2A0810]">Transaction {detailTx.id}</h4>
              <button onClick={() => setDetailTx(null)} className="p-1 rounded-lg hover:bg-rose-50 cursor-pointer"><X size={18} /></button>
            </div>
            <div className="text-sm space-y-1.5 text-[#2A0810]/85">
              <div><b>Route:</b> {detailTx.from_site} → {detailTx.to_site}</div>
              <div><b>Component & Units:</b> {detailTx.units}× {detailTx.component} (Return: {detailTx.return_units || 0}u)</div>
              <div><b>Type:</b> {detailTx.type} · <b>Status:</b> {detailTx.status}</div>
              <div><b>Approved By:</b> {detailTx.approved_by || 'Pending'} · <b>Partner Approved:</b> {detailTx.partner_approved ? 'Yes' : 'No'}</div>
              <div><b>SBTC (Sim):</b> {detailTx.sbtc_reference || 'Pending'}</div>
            </div>
          </div>
        </div>
      )}
      {/* Explainable AI Modal */}
      {(explainData || explainLoading) && (
        <div className="fixed inset-0 z-50 bg-[#2A0810]/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setExplainData(null)}>
          <div className="glass-strong w-full max-w-2xl p-6 space-y-3 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h4 className="font-serif-display text-xl font-bold text-[#2A0810]">Explainable AI Redistribution</h4>
                {explainData && <Chip color={explainData.llm_used ? 'green' : 'blue'}>{explainData.llm_used ? `Groq (${explainData.model})` : 'Deterministic Fallback'}</Chip>}
              </div>
              <button onClick={() => setExplainData(null)} className="p-1 rounded-lg hover:bg-rose-50 cursor-pointer"><X size={18} /></button>
            </div>
            {explainLoading ? <Skeleton h={120} /> : explainData && (
              <div className="space-y-3 text-xs text-[#2A0810]/85">
                <div className="p-3 rounded-2xl bg-rose-50 border border-[#D91E3F]/20 font-semibold">{explainData.summary}</div>
                <div><b>Why Recommended:</b><ul className="list-disc pl-5 mt-1 space-y-0.5">{(explainData.why_recommended || []).map((x, idx) => <li key={idx}>{x}</li>)}</ul></div>
                <div><b>Expected Benefit:</b><ul className="list-disc pl-5 mt-1 space-y-0.5">{(explainData.expected_benefit || []).map((x, idx) => <li key={idx}>{x}</li>)}</ul></div>
                <div><b>Alternative Decisions &amp; Constraints:</b><ul className="list-disc pl-5 mt-1 space-y-0.5">{(explainData.alternative_decisions || []).map((x, idx) => <li key={idx}>{x}</li>)}</ul></div>
                {(explainData.unit_explanations || []).length > 0 && (
                  <div>
                    <b>Exact Optimizer-Selected Units (FEFO):</b>
                    <div className="mt-1 space-y-1">
                      {explainData.unit_explanations.map((u) => (
                        <div key={u.id} className="bg-white rounded-xl px-3 py-1.5 border border-[#D91E3F]/10 flex flex-wrap justify-between gap-2">
                          <span><b>{u.id}</b> · {u.component} {u.abo_rh} · {u.remaining_hours}h left</span>
                          <span className="text-[#2A0810]/65">{u.selection_reason}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div className="text-[11px] text-[#2A0810]/60">Advisory only — human approval required before any transfer.</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
