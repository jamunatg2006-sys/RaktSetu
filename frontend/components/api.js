'use client'
const B = '/api'
async function j(r) { if (!r.ok) { throw new Error(await r.text() || r.statusText) } return r.json() }
const post = (u, b = {}) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(j)
export const api = {
  register: (b) => post('/auth/register', b),
  login: (b) => post('/auth/login', b),
  me: (token) => fetch(B + '/auth/me', { headers: { Authorization: `Bearer ${token}` } }).then(j),
  sites: () => fetch(B + '/sites').then(j),
  refreshSite: (sid) => post(`/sites/${sid}/refresh`),
  updateSiteSettings: (sid, b, role = 'bank', siteId = '') => fetch(B + `/sites/${sid}/settings`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-role': role, 'x-site-id': siteId }, body: JSON.stringify(b) }).then(j),
  units: (s = '') => fetch(B + `/units?site_id=${s}`).then(j),
  addUnits: (b, role = 'bank', siteId = '') => fetch(B + '/units', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-role': role, 'x-site-id': siteId }, body: JSON.stringify(b) }).then(j),
  updateUnitStatus: (uid, status, role = 'bank', siteId = '') => fetch(B + `/units/${uid}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-role': role, 'x-site-id': siteId }, body: JSON.stringify({ status }) }).then(j),
  stockHistory: (siteId = '', role = 'bank') => fetch(B + `/stock-history?site_id=${siteId}`, { headers: { 'x-role': role, 'x-site-id': siteId } }).then(j),
  forecast: (site_id, c = 'platelet', days = 7) => fetch(B + `/forecast?site_id=${site_id}&component=${c}&days=${days}`).then(j),
  recs: () => fetch(B + '/recommendations').then(j),
  predictWastage: (p = {}) => fetch(B + '/wastage/predict?' + new URLSearchParams(p)).then(j),
  refreshWastage: () => post('/wastage/predict/refresh'),
  explainRec: (b = {}) => post('/recommendations/explain', b),
  approveRec: (b) => post('/recommendations/approve', b),
  declineRec: (b) => post('/recommendations/decline', b),
  allocRun: (b = {}) => post('/allocation/run', b),
  allocApprove: (id) => post(`/allocation/approve`, { action_id: id }),
  ledger: (siteId = '', role = 'bank') => fetch(B + `/ledger?site_id=${siteId}`, { headers: { 'x-role': role, 'x-site-id': siteId } }).then(j),
  repayLedger: (id, units, component) => post(`/ledger/${id}/repay`, { units, component }),
  partnerApprove: (tid) => post(`/transfers/${tid}/partner-approve`),
  settle: (id) => post(`/ledger/settle/${id}`),
  claim: (b) => post('/ledger/claim', b),
  rank: (hid, p) => fetch(B + `/requests/rank?hospital_id=${hid}&` + new URLSearchParams(p)).then(j),
  hospitalAvailability: (hid, component = '', abo_rh = '') => fetch(B + `/hospital/availability?hospital_id=${hid}&component=${encodeURIComponent(component)}&abo_rh=${encodeURIComponent(abo_rh)}`).then(j),
  createReq: (b, role = 'hospital', siteId = '') => fetch(B + '/requests', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-role': role, 'x-site-id': siteId || b.hospital_id }, body: JSON.stringify(b) }).then(j),
  requests: () => fetch(B + '/requests').then(j),
  reqAccept: (id, units, siteId = '') => fetch(B + `/requests/${id}/accept`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-role': 'bank', 'x-site-id': siteId }, body: JSON.stringify({ units }) }).then(j),
  reqPartial: (id, units, siteId = '') => fetch(B + `/requests/${id}/partial`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-role': 'bank', 'x-site-id': siteId }, body: JSON.stringify({ units }) }).then(j),
  reqDecline: (id, siteId = '') => fetch(B + `/requests/${id}/decline`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-role': 'bank', 'x-site-id': siteId }, body: JSON.stringify({}) }).then(j),
  transfers: () => fetch(B + '/transfers').then(j),
  requestAgent: (b) => post('/transfers/request-agent', b),
  routeOptimize: (trid) => fetch(B + `/transfers/${trid}/route-optimize`).then(j),
  assignTransferAgent: (trid, agent_id) => post(`/transfers/${trid}/assign-agent`, { agent_id }),
  updateAgentLocation: (aid, lat, lng) => post(`/agents/${aid}/location`, { lat, lng }),
  createReturn: (b) => post('/returns', b),
  returnQualityCheck: (trid, b) => post(`/returns/${trid}/quality-check`, b),
  quarantineDecision: (trid, decision, note = '') => post(`/transfers/${trid}/quarantine-decision`, { decision, note }),
  agents: () => fetch(B + '/agents').then(j),
  shift: (id, status) => post(`/agents/${id}/shift`, { status }),
  tasks: (a = '') => fetch(B + `/tasks?agent_id=${a}`).then(j),
  taskAccept: (id) => post(`/tasks/${id}/accept`),
  taskDecline: (id) => post(`/tasks/${id}/decline`),
  taskStatus: (id, s) => post(`/tasks/${id}/status`, { status: s }),
  taskReassign: (id, reason) => post(`/tasks/${id}/reassign`, { reason }),
  qr: (id, unit_id = '') => post(`/tasks/${id}/qr-confirm`, unit_id ? { unit_id } : {}),
  failDelivery: (id, outcome, reason) => post(`/tasks/${id}/fail-delivery`, { outcome, reason }),
  logTemp: (id, reading_c) => post(`/tasks/${id}/temperature`, { reading_c }),
  tempLogs: () => fetch(B + '/temperature-logs').then(j),
  manifests: () => fetch(B + '/manifests').then(j),
  generateManifest: (trid) => post(`/transfers/${trid}/manifest`),
  otp: (id, otp) => post(`/tasks/${id}/otp-confirm`, { otp }),
  simulate: (days = 7) => post('/simulate', { days }),
  impact: () => fetch(B + '/impact').then(j),
  overview: () => fetch(B + '/overview').then(j),
  scenarios: () => fetch(B + '/scenarios').then(j),
  setScenario: (n) => post(`/scenarios/${n}`),
  reset: (scenario = 'demo') => post('/reset', { scenario }),
  audit: () => fetch(B + '/audit').then(j),
  // AI — Phase 1: full ctx (role/site/page/entity/scenario) + debug flag
  aiChat: (messages, language = 'en', role = 'coordinator', ctx = {}) => post('/ai/chat', { messages, language, role, site_id: ctx.site_id || '', page: ctx.page || '', entity: ctx.entity || '', scenario: ctx.scenario || 'demo', debug: !!ctx.debug }),
  aiChatStreamUrl: (q, language = 'en', role = 'coordinator', ctx = {}) => `/api/ai/chat/stream?q=${encodeURIComponent(q)}&language=${encodeURIComponent(language)}&role=${encodeURIComponent(role)}&site_id=${encodeURIComponent(ctx.site_id || '')}&page=${encodeURIComponent(ctx.page || '')}&entity=${encodeURIComponent(ctx.entity || '')}&scenario=${encodeURIComponent(ctx.scenario || 'demo')}${ctx.debug ? '&debug=1' : ''}`,
  aiParse: (text, language = 'en') => post('/ai/parse-request', { text, language }),
  aiExplain: (site_id, language = 'en') => post('/ai/explain-forecast', { site_id, language }),
  aiAllocExplain: (language = 'en') => post('/ai/allocate-explain', { language }),
  aiDispatch: (transfer_id, language = 'en') => post('/ai/dispatch-brief', { transfer_id, language }),
  aiNegotiate: (request_id, language = 'en') => post('/ai/negotiate', { request_id, language }),
  aiBriefing: (language = 'en') => fetch(B + `/ai/briefing?language=${language}`).then(j),
  aiWatchdog: (language = 'en') => fetch(B + `/ai/watchdog?language=${language}`).then(j),
  aiVoice: (text, language = 'en', hospital_id = 'hosp-1') => post('/ai/voice-intent', { text, language, hospital_id }),
  aiAgents: () => fetch(B + '/ai/agents').then(j),
  aiKill: (name, killed) => post(`/ai/agents/${name}/kill`, { killed }),
  aiActions: () => fetch(B + '/ai/actions').then(j),
  aiApprove: (id) => post(`/ai/actions/${id}/approve`),
}
export function daysLeft(exp) { return (new Date(exp).getTime() - Date.now()) / 86400000 }
export function bucket(d) { return d > 3 ? 'green' : d >= 2 ? 'amber' : 'red' }
// Browser speech helpers: live STT via Web Speech API, TTS via speechSynthesis
export function speak(text, lang = 'en') {
  try {
    const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = 1
    speechSynthesis.cancel(); speechSynthesis.speak(u)
  } catch { }
}
export function listenOnce(lang = 'en', onResult, onError) {
  try {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) { onError && onError('no-sr'); return null }
    const r = new SR(); r.lang = lang; r.interimResults = true
    r.onresult = (e) => { const t = Array.from(e.results).map(x => x[0].transcript).join(''); onResult(t, e.results[e.results.length - 1].isFinal) }
    r.onerror = (e) => onError && onError(e.error)
    r.start(); return r
  } catch (e) { onError && onError('err'); return null }
}
