'use client'
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, Activity, RefreshCw, ShieldCheck, Building2, Truck, Lock, UserPlus, LogIn } from 'lucide-react'
import { api, daysLeft } from '../api'
import BloodBag from '../BloodBag'
import ImpactCounter from '../ImpactCounter'
import StatusPill from '../StatusPill'
import { Btn, NumberTicker } from '../ui'

const ALL_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']

export default function LandingView({ tick, onNavigate, user, onAuth, onLogout, say }) {
  const [units, setUnits] = useState([])
  const [sites, setSites] = useState([])
  const [sim, setSim] = useState({ off: { wasted: 14 }, on: { wasted: 2, saved: 12 } })
  const [optOn, setOptOn] = useState(true)
  const [authTab, setAuthTab] = useState('signin') // signin | register
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('hospital')
  const [authLoading, setAuthLoading] = useState(false)
  const [authErr, setAuthErr] = useState('')

  const submitAuth = async (e) => {
    e.preventDefault()
    setAuthErr('')
    setAuthLoading(true)
    try {
      const res = authTab === 'signin'
        ? await api.login({ email, password })
        : await api.register({ email, password, role })
      onAuth && onAuth(res)
    } catch (err) {
      let msg = err.message || 'Authentication failed'
      try { msg = JSON.parse(msg).detail || msg } catch {}
      setAuthErr(msg)
      say && say(msg, 'err')
    } finally {
      setAuthLoading(false)
    }
  }

  useEffect(() => {
    api.units().then(setUnits).catch(() => {})
    api.sites().then(setSites).catch(() => {})
    api.simulate(7).then(setSim).catch(() => {})
  }, [tick])

  const staleSites = sites.filter((s) => (Date.now() - new Date(s.last_updated).getTime()) / 3600000 > 12)
  const bankCount = sites.filter((s) => s.type === 'bank').length || 6
  const hospCount = sites.filter((s) => s.type === 'hospital').length || 2

  const groupCards = ALL_GROUPS.map((grp) => {
    const matching = units.filter((u) => u.abo_rh === grp && u.status === 'available')
    const minDays = matching.length ? Math.min(...matching.map((u) => daysLeft(u.expires_at))) : 4.5
    const risk = matching.length === 0 ? 'stale' : minDays < 2 ? 'critical' : minDays < 3.5 ? 'expiring' : 'healthy'
    return {
      group: grp,
      units: matching.length,
      risk,
      stale: grp === 'AB-' && staleSites.length > 0,
      expiryLabel: matching.length ? `${minDays.toFixed(1)}d min shelf` : 'No stock',
    }
  })

  const offW = sim?.off?.wasted ?? 14
  const onW = sim?.on?.wasted ?? 2
  const saved = sim?.on?.saved ?? Math.max(0, offW - onW)
  const pct = offW > 0 ? Math.round((saved / offW) * 100) : 0

  return (
    <div className="space-y-12 pb-12">
      {/* HERO: Problem + Solution + 3D Bag */}
      <section className="glass p-7 sm:p-10 md:p-12 relative overflow-hidden">
        <svg viewBox="0 0 800 70" className="w-full h-12 opacity-25 mb-4 pointer-events-none" preserveAspectRatio="none">
          <path
            d="M0,35 L180,35 L205,15 L225,58 L248,6 L270,62 L290,35 L460,35 L485,15 L505,58 L528,6 L550,62 L570,35 L800,35"
            fill="none"
            stroke="#D91E3F"
            strokeWidth="2.5"
            className="animate-ecg"
          />
        </svg>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="lg:col-span-7 space-y-6"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusPill status="simulated" label="Synthetic Prototype · Human-Approved Transfers" />
            </div>

            <h1 className="font-serif-display text-4xl sm:text-5xl font-bold text-[#2A0810] leading-[1.2] tracking-normal">
              Stop Blood Expiry <span className="text-[#D91E3F] block sm:inline">Before It Happens.</span>
            </h1>

            <p className="text-lg text-[#2A0810]/85 max-w-2xl leading-relaxed font-normal">
              Platelets expire in 5 days. One blood bank discards unused units while a hospital 6 km away faces a shortage.
              <strong className="font-semibold text-[#2A0810]"> RAKTSETU</strong> forecasts expiry, recommends safe <strong className="font-semibold">Swap / Give / Take Back</strong> moves, and tracks verified cold-chain delivery.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Btn onClick={() => onNavigate('bank')} className="animate-heartbeat flex items-center gap-2 px-6 py-3.5 text-base">
                Open Blood Bank Dashboard <ArrowRight size={18} />
              </Btn>
              <Btn kind="ghost" onClick={() => onNavigate('hospital')} className="px-6 py-3.5 text-base">
                Hospital Blood Search
              </Btn>
            </div>

            {/* 3 Bold KPI Counters */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-[#D91E3F]/15">
              <div className="bg-white/75 rounded-2xl p-4 border border-[#D91E3F]/10">
                <div className="text-3xl sm:text-4xl font-extrabold text-[#D91E3F] num"><NumberTicker value={units.length || 39} /></div>
                <div className="text-sm font-semibold text-[#2A0810]/75 mt-1">Live Units Tracked</div>
              </div>
              <div className="bg-white/75 rounded-2xl p-4 border border-[#D91E3F]/10">
                <div className="text-3xl sm:text-4xl font-extrabold text-[#2A0810] num"><NumberTicker value={bankCount} /> + <NumberTicker value={hospCount} /></div>
                <div className="text-sm font-semibold text-[#2A0810]/75 mt-1">Banks & Hospitals</div>
              </div>
              <div className="bg-white/75 rounded-2xl p-4 border border-[#D91E3F]/10">
                <div className="text-3xl sm:text-4xl font-extrabold text-emerald-700 num"><NumberTicker value={pct} />%</div>
                <div className="text-sm font-semibold text-[#2A0810]/75 mt-1">Waste Reduced (Sim)</div>
              </div>
            </div>
          </motion.div>

          <div className="lg:col-span-5">
            <img
              src="/hero-raktsetu.jpg"
              alt="RaktSetu — Connect. Save. Life."
              className="w-full h-auto rounded-3xl shadow-lg border border-[#D91E3F]/15 object-cover"
            />
          </div>
        </div>
      </section>

      {/* ROLE-BASED SIGN IN & REGISTER */}
      <section id="auth-portal" className="glass p-6 sm:p-8">
        {user ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-widest text-[#D91E3F]">Authenticated Session</div>
              <h2 className="font-serif-display text-2xl font-bold text-[#2A0810]">
                Signed in as {user.email} <span className="text-sm font-sans font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-[#D91E3F]/10 text-[#D91E3F] ml-1">{user.role}</span>
              </h2>
              <p className="text-xs text-[#2A0810]/70">
                {user.role === 'hospital' && 'Access: Hospital Dashboard & Live Agent Map Tracking'}
                {user.role === 'bank' && 'Access: Blood Bank Dashboard & Agent Dashboard'}
                {user.role === 'admin' && 'Access: Admin Dashboard'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn onClick={() => onNavigate(user.role === 'admin' ? 'coord' : user.role)}>
                Open {user.role === 'admin' ? 'Admin' : user.role === 'bank' ? 'Blood Bank' : 'Hospital'} Dashboard →
              </Btn>
              {user.role === 'bank' && (
                <Btn kind="ghost" onClick={() => onNavigate('agent')}>Open Agent Dashboard</Btn>
              )}
              <Btn kind="danger" onClick={onLogout}>Sign Out</Btn>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#D91E3F]">
                <Lock size={14} /> Role-Based Access Portal
              </div>
              <h2 className="font-serif-display text-3xl font-bold text-[#2A0810]">
                Sign In or Register
              </h2>
              <p className="text-sm text-[#2A0810]/75 leading-relaxed">
                Access is scoped to your role: <b>Hospital</b> (Hospital Dashboard &amp; Agent Map), <b>Blood Bank</b> (Blood Bank &amp; Agent Dashboards), or <b>Admin</b> (Admin Dashboard).
              </p>
              <div className="pt-2 space-y-1.5">
                <div className="text-[11px] font-bold uppercase text-[#2A0810]/55">Quick Demo Accounts (Password: demo123)</div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ['hospital@raktsetu.demo', 'Hospital'],
                    ['bank@raktsetu.demo', 'Blood Bank'],
                    ['admin@raktsetu.demo', 'Admin'],
                  ].map(([em, lbl]) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => { setAuthTab('signin'); setEmail(em); setPassword('demo123'); setAuthErr('') }}
                      className="text-xs px-2.5 py-1 rounded-xl bg-white border border-[#D91E3F]/20 hover:border-[#D91E3F] text-[#2A0810] font-semibold cursor-pointer"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white/85 rounded-3xl border border-[#D91E3F]/15 p-5 sm:p-6 space-y-4">
              <div className="flex gap-1.5 bg-[#D91E3F]/8 rounded-2xl p-1 w-fit">
                <button
                  type="button"
                  onClick={() => { setAuthTab('signin'); setAuthErr('') }}
                  className={`text-xs sm:text-sm font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition ${authTab === 'signin' ? 'bg-[#D91E3F] text-white shadow-sm' : 'text-[#2A0810]/75 hover:bg-white/70'}`}
                >
                  <LogIn size={14} /> Sign In
                </button>
                <button
                  type="button"
                  onClick={() => { setAuthTab('register'); setAuthErr('') }}
                  className={`text-xs sm:text-sm font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition ${authTab === 'register' ? 'bg-[#D91E3F] text-white shadow-sm' : 'text-[#2A0810]/75 hover:bg-white/70'}`}
                >
                  <UserPlus size={14} /> Register
                </button>
              </div>

              <form onSubmit={submitAuth} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs font-semibold text-[#2A0810]/80">
                  Gmail / Email
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@gmail.com"
                    className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-3.5 py-2.5 text-sm text-[#2A0810]"
                  />
                </label>
                <label className="text-xs font-semibold text-[#2A0810]/80">
                  Password
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-3.5 py-2.5 text-sm text-[#2A0810]"
                  />
                </label>
                {authTab === 'register' && (
                  <label className="text-xs font-semibold text-[#2A0810]/80 sm:col-span-2">
                    Role
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="mt-1 w-full bg-white border border-[#D91E3F]/20 rounded-xl px-3.5 py-2.5 text-sm text-[#2A0810] font-semibold"
                    >
                      <option value="hospital">Hospital</option>
                      <option value="bank">Blood Bank</option>
                      <option value="admin">Admin</option>
                    </select>
                  </label>
                )}
                {authErr && (
                  <div className="sm:col-span-2 text-xs font-semibold text-[#D91E3F] bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    {authErr}
                  </div>
                )}
                <div className="sm:col-span-2 pt-1">
                  <Btn type="submit" disabled={authLoading} className="w-full sm:w-auto px-6">
                    {authLoading ? 'Please wait…' : authTab === 'signin' ? 'Sign In' : 'Create Account'}
                  </Btn>
                </div>
              </form>
            </div>
          </div>
        )}
      </section>

      {/* LIVE STOCK PREVIEW: Spacious 4x2 grid */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="text-sm font-bold uppercase tracking-widest text-[#D91E3F]">Live Network Inventory</span>
            <h2 className="font-serif-display text-3xl sm:text-4xl font-bold text-[#2A0810] mt-1 leading-snug">Blood-Group Stock & Expiry Risk</h2>
          </div>
          <Btn kind="ghost" onClick={() => onNavigate('bank')}>Manage Bank Inventory →</Btn>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {groupCards.map((c) => (
            <BloodBag key={c.group} {...c} onClick={() => onNavigate('bank')} />
          ))}
        </div>
      </section>

      {/* OPTIMIZER OFF / ON IMPACT */}
      <ImpactCounter offWasted={offW} onWasted={onW} savedUnits={saved} reductionPct={pct} externalOn={optOn} onToggle={setOptOn} />

      {/* 3-STEP WORKFLOW + SWAP/GIVE/TAKE BACK */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          {
            badge: '01 · DETECT & GUARDRAIL',
            title: '12h Stale-Data Lock + FEFO',
            desc: 'Tracks remaining shelf life and daily demand. Any bank without a stock refresh in 12h is blocked from swaps until updated.',
            icon: Activity,
          },
          {
            badge: '02 · SWAP / GIVE / TAKE BACK',
            title: 'Human-Approved Ledger',
            desc: 'Swap near-expiry units for fresher ones, Give surplus for component credits on the ledger, or Take Back owed units when needed.',
            icon: RefreshCw,
          },
          {
            badge: '03 · VERIFIED DELIVERY',
            title: 'QR + Temp + OTP',
            desc: 'Transfer agents verify QR pickup, log simulated cold-chain temperature (20–24°C / 2–6°C), and confirm handover with a 4-digit OTP.',
            icon: ShieldCheck,
          },
        ].map((item) => (
          <div key={item.badge} className="glass p-7 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-[#D91E3F]">{item.badge}</span>
              <item.icon size={20} className="text-[#D91E3F]" />
            </div>
            <h3 className="font-serif-display text-2xl font-bold text-[#2A0810]">{item.title}</h3>
            <p className="text-sm sm:text-base text-[#2A0810]/75 leading-relaxed">{item.desc}</p>
          </div>
        ))}
      </section>

      {/* QUICK ROLE JUMP */}
      <section className="glass p-8 flex flex-wrap items-center justify-between gap-6">
        <div className="space-y-1">
          <h2 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#2A0810]">Test Every Role in the Network</h2>
          <p className="text-sm sm:text-base text-[#2A0810]/75">Jump straight into any live workflow using synthetic Bengaluru blood-bank data.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Btn kind="ghost" onClick={() => onNavigate('hospital')} className="flex items-center gap-2"><Building2 size={16} /> Hospital Portal</Btn>
          <Btn kind="ghost" onClick={() => onNavigate('agent')} className="flex items-center gap-2"><Truck size={16} /> Agent App</Btn>
          <Btn onClick={() => onNavigate('coord')}>Admin & Live Map →</Btn>
        </div>
      </section>
    </div>
  )
}
