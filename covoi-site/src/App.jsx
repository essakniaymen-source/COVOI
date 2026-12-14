import { useEffect, useMemo, useState } from 'react'
import { T, CITIES } from './i18n.js'
import { AVATAR_PRESETS, Avatar, resizeAvatarFile } from './avatars.jsx'
import {
  supabase,
  isSupabaseConfigured,
  fetchTrips,
  createTrip,
  updateTrip,
  deleteTrip,
  saveLocalTrips,
  uploadAvatarToCloud,
  fetchProfile,
  upsertProfile,
  normalizeMoroccanPhone,
  isValidMoroccanPhone,
} from './supabase.js'

const PROFILE_KEY = 'covoi_profile'

function detectBrowserLang() {
  const list = navigator.languages?.length ? navigator.languages : [navigator.language || 'en']
  for (const code of list) {
    const short = String(code).slice(0, 2).toLowerCase()
    if (short === 'en' || short === 'fr' || short === 'ar') return short
  }
  return 'en'
}
const todayStr = () => new Date().toISOString().slice(0, 10)
const blankTrip = () => ({
  from: '', to: '', date: todayStr(), time: '09:00',
  seats: 1, price: '', car: '', notes: '', name: '', phone: '', avatar: AVATAR_PRESETS[0],
})

function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (!parsed.localId) parsed.localId = 'local-' + Math.random().toString(36).slice(2, 10)
      return parsed
    }
  } catch { /* ignore */ }
  return { localId: 'local-' + Math.random().toString(36).slice(2, 10), name: '', phone: '', email: '', avatar: AVATAR_PRESETS[0], signedIn: false }
}

const CarIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 17H3a1 1 0 0 1-1-1v-4l2.4-5.4A2 2 0 0 1 6.2 5h11.6a2 2 0 0 1 1.8 1.6L22 12v4a1 1 0 0 1-1 1h-2" />
    <circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" /><path d="M9 17h6" />
  </svg>
)

const HandIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 11V6a2 2 0 0 0-4 0v4" /><path d="M14 10V4a2 2 0 0 0-4 0v6" />
    <path d="M10 10.5V6a2 2 0 0 0-4 0v8" /><path d="M6 14l-1.5-1.5a2 2 0 0 0-2.8 2.8l4.6 5.2A4 4 0 0 0 9.3 22H15a5 5 0 0 0 5-5v-5a2 2 0 0 0-2-2z" />
  </svg>
)

function AvatarPicker({ value, name, onChange, label, uploadLabel }) {
  const onFile = async e => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const dataUrl = await resizeAvatarFile(file)
      onChange(dataUrl)
    } catch { /* ignore invalid image */ }
  }
  return (
    <div className="pfp-picker">
      <span className="pfp-picker-label">{label}</span>
      <div className="pfp-picker-row">
        <Avatar src={value} name={name} size="lg" />
        <div className="pfp-picker-controls">
          <label className="upload-btn">
            {uploadLabel}
            <input type="file" accept="image/*" onChange={onFile} hidden />
          </label>
          <div className="pfp-presets">
            {AVATAR_PRESETS.map((preset, i) => (
              <button
                type="button"
                key={i}
                className={`pfp-preset${value === preset ? ' on' : ''}`}
                onClick={() => onChange(preset)}
                aria-label={`Avatar ${i + 1}`}
              >
                <img src={preset} alt="" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [lang, setLang] = useState(detectBrowserLang)
  const [langOpen, setLangOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [tab, setTab] = useState('offer')
  const [trips, setTrips] = useState([])
  const [user, setUser] = useState(null)
  const [q, setQ] = useState({ from: '', to: '', date: '' })
  const [form, setForm] = useState(null)
  const [formErr, setFormErr] = useState('')
  const [profile, setProfile] = useState(loadProfile)
  const [profileForm, setProfileForm] = useState(null)
  const [profileErr, setProfileErr] = useState('')
  const [viewUser, setViewUser] = useState(null)
  const [authModal, setAuthModal] = useState(false)
  const [authEmail, setAuthEmail] = useState('')
  const [authMsg, setAuthMsg] = useState('')
  const t = T[lang]

  const ownerId = user?.id || profile.localId
  const isAuthed = Boolean(user || profile.signedIn)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    fetchTrips().then(setTrips).catch(() => {})
    if (!supabase) return
    const syncUser = async u => {
      setUser(u ?? null)
      if (!u) return
      const remote = await fetchProfile(u.id)
      if (remote) setProfile(p => ({ ...p, ...remote, email: u.email || p.email }))
    }
    supabase.auth.getUser().then(({ data }) => syncUser(data?.user))
    const { data: sub } = supabase.auth.onAuthStateChange((_ev, session) => syncUser(session?.user))
    return () => sub?.subscription?.unsubscribe()
  }, [])

  useEffect(() => {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)) } catch { /* ignore */ }
  }, [profile])

  useEffect(() => {
    if (!isSupabaseConfigured && trips.length) saveLocalTrips(trips)
  }, [trips])

  const filtered = useMemo(() => trips.filter(x =>
    (!q.from || x.from === q.from) &&
    (!q.to || x.to === q.to) &&
    (!q.date || x.date === q.date)
  ), [trips, q])

  const counts = useMemo(() => ({
    offer: filtered.filter(x => x.type === 'offer').length,
    demand: filtered.filter(x => x.type === 'demand').length,
  }), [filtered])

  const list = useMemo(() => filtered.filter(x => x.type === tab), [filtered, tab])

  const openPost = () => {
    setFormErr('')
    setForm({
      ...blankTrip(),
      name: profile.name || '',
      phone: profile.phone || '',
      avatar: profile.avatar || AVATAR_PRESETS[0],
    })
  }

  const openEdit = trip => {
    setFormErr('')
    setForm({ ...trip, editingId: trip.id })
  }

  const submitTrip = async e => {
    e.preventDefault()
    if (!isValidMoroccanPhone(form.phone)) {
      setFormErr(t.phoneErr)
      return
    }
    setFormErr('')
    const avatarUrl = await uploadAvatarToCloud(user?.id, form.avatar)
    const phone = normalizeMoroccanPhone(form.phone)
    if (form.editingId) {
      const updated = await updateTrip(form.editingId, { ...form, phone, avatar: avatarUrl })
      setTrips(prev => prev.map(x => x.id === form.editingId ? { ...x, ...updated } : x))
    } else {
      const created = await createTrip({
        ...form,
        id: Date.now(),
        userId: ownerId,
        type: tab,
        seats: +form.seats,
        price: +form.price,
        phone,
        avatar: avatarUrl,
        status: 'open',
      })
      setTrips(prev => [created, ...prev])
    }
    setForm(null)
  }

  const toggleFull = async trip => {
    const nextStatus = trip.status === 'full' ? 'open' : 'full'
    await updateTrip(trip.id, { status: nextStatus })
    setTrips(prev => prev.map(x => x.id === trip.id ? { ...x, status: nextStatus } : x))
  }

  const removeTrip = async id => {
    await deleteTrip(id)
    setTrips(prev => prev.filter(x => x.id !== id))
  }

  const saveProfile = async e => {
    e.preventDefault()
    if (profileForm.phone && !isValidMoroccanPhone(profileForm.phone)) {
      setProfileErr(t.phoneErr)
      return
    }
    setProfileErr('')
    const avatarUrl = await uploadAvatarToCloud(user?.id, profileForm.avatar)
    const phone = profileForm.phone ? normalizeMoroccanPhone(profileForm.phone) : ''
    const next = { ...profileForm, avatar: avatarUrl, phone }
    if (user?.id) await upsertProfile(user.id, next).catch(() => {})
    setProfile(next)
    setProfileForm(null)
  }

  const handleSignIn = async e => {
    e.preventDefault()
    if (supabase) {
      const { error } = await supabase.auth.signInWithOtp({ email: authEmail })
      setAuthMsg(error ? error.message : t.magicSent)
    } else {
      setProfile(p => ({ ...p, email: authEmail, signedIn: true, name: p.name || authEmail.split('@')[0] }))
      setAuthModal(false)
      setAuthMsg('')
    }
  }

  const handleSignOut = async () => {
    if (supabase) await supabase.auth.signOut()
    setProfile(p => ({ ...p, signedIn: false }))
    setProfileForm(null)
  }

  const set = k => e => setForm({ ...form, [k]: e.target.value })
  const sel = (v, on, ph) => (
    <select value={v} onChange={on}><option value="">{ph}</option>{CITIES.map(c => <option key={c}>{c}</option>)}</select>
  )
  const swapCities = () => setQ(prev => ({ ...prev, from: prev.to, to: prev.from }))

  return (
    <div dir={t.dir} lang={lang} className={lang === 'ar' ? 'ar' : ''}>
      <header className={`top${scrolled ? ' scrolled' : ''}`}>
        <img src="/img/logo.png" alt="COVOI" className="logo" />
        <div className="top-right">
          <div className="lang-dd">
            <button
              type="button"
              className="lang-trigger on"
              onClick={() => setLangOpen(o => !o)}
              aria-expanded={langOpen}
              aria-haspopup="listbox"
            >
              {lang.toUpperCase()}
            </button>
            {langOpen && (
              <>
                <div className="lang-backdrop" onClick={() => setLangOpen(false)} />
                <div className="lang-menu" role="listbox">
                  {['en', 'fr', 'ar'].map(l => (
                    <button
                      type="button"
                      key={l}
                      role="option"
                      aria-selected={l === lang}
                      className={l === lang ? 'on' : ''}
                      onClick={() => { setLang(l); setLangOpen(false) }}
                    >
                      {l.toUpperCase()}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          {isAuthed ? (
            <button className="pfp-btn" onClick={() => { setProfileErr(''); setProfileForm({ ...profile }) }} title={t.profile}>
              <Avatar src={profile.avatar} name={profile.name || user?.email || 'COVOI'} size="sm" />
              <span>{profile.name || user?.email?.split('@')[0] || t.profile}</span>
            </button>
          ) : (
            <button className="pfp-btn" onClick={() => { setAuthMsg(''); setAuthModal(true) }}>
              <Avatar src={profile.avatar} name={profile.name || '?'} size="sm" />
              <span>{t.signIn}</span>
            </button>
          )}
        </div>
      </header>

      <section className="hero" style={{ backgroundImage: 'linear-gradient(180deg,rgba(253,243,226,.2),#fdf3e2),url(/img/hero.jpg)' }}>
        <h1>{t.hero}</h1><p>{t.sub}</p>
        <div className="card search">
          <label>{t.from}{sel(q.from, e => setQ({ ...q, from: e.target.value }), '—')}</label>
          <button type="button" className="swap-btn" onClick={swapCities} title={t.swap} aria-label={t.swap}>⇄</button>
          <label>{t.to}{sel(q.to, e => setQ({ ...q, to: e.target.value }), '—')}</label>
          <label>{t.date}<input type="date" value={q.date} onChange={e => setQ({ ...q, date: e.target.value })} /></label>
          <a className="btn" href="#trips">{t.search} ⌕</a>
        </div>
      </section>

      <main id="trips" className="wrap">
        <div className="tabs">
          <div className={`seg ${tab}`} role="tablist" aria-label="Trip type">
            <span className="seg-pill" aria-hidden="true" />
            <button role="tab" aria-selected={tab === 'offer'} className={tab === 'offer' ? 'on' : ''} onClick={() => setTab('offer')}>
              <CarIcon /><span>{t.offers}</span><span className="seg-count">{counts.offer}</span>
            </button>
            <button role="tab" aria-selected={tab === 'demand'} className={tab === 'demand' ? 'on' : ''} onClick={() => setTab('demand')}>
              <HandIcon /><span>{t.demands}</span><span className="seg-count">{counts.demand}</span>
            </button>
          </div>
          <button className="btn plus" onClick={openPost}>+ {tab === 'offer' ? t.postOffer : t.postDemand}</button>
        </div>

        {list.length === 0 && <p className="empty">{t.none}</p>}
        <div className="grid">{list.map(x => {
          const isMine = x.userId && x.userId === ownerId
          const isFull = x.status === 'full'
          return (
            <article className={`card trip${isFull ? ' trip-full' : ''}`} key={x.id}>
              <div className="route">
                <b>{x.from}</b><span className="road">➜</span><b>{x.to}</b>
                {isFull && <span className="full-badge">{t.full}</span>}
              </div>
              <p className="meta">
                📅 {x.date}{x.time ? ` · 🕒 ${x.time}` : ''} · 👥 {x.seats} {t.seatsLeft} · <strong>{x.price} MAD</strong>
              </p>
              {x.car && x.type === 'offer' && <p className="trip-extra">🚗 {x.car}</p>}
              {x.notes && <p className="trip-notes">{x.notes}</p>}
              <div className="who-row">
                <button
                  type="button"
                  className="who-user"
                  onClick={() => setViewUser({ userId: x.userId, name: x.name, phone: x.phone, avatar: x.avatar })}
                  title={t.profile}
                >
                  <Avatar src={x.avatar} name={x.name} size="md" ring={x.type} />
                  <div className="who-info">
                    <span className="who-name">{x.name}</span>
                    <span className={`role-tag ${x.type}`}>{x.type === 'demand' ? t.needs : t.driver}</span>
                  </div>
                </button>
                {!isFull && (
                  <a className="btn sm" href={`https://wa.me/${normalizeMoroccanPhone(x.phone)}`} target="_blank" rel="noreferrer">{t.contact}</a>
                )}
              </div>
              {isMine && (
                <div className="card-actions">
                  <button type="button" className="mini-btn" onClick={() => openEdit(x)}>{t.edit}</button>
                  <button type="button" className="mini-btn" onClick={() => toggleFull(x)}>{isFull ? t.reopen : t.markFull}</button>
                  <button type="button" className="mini-btn danger" onClick={() => removeTrip(x.id)}>{t.delete}</button>
                </div>
              )}
            </article>
          )
        })}
        </div>

        <h2>{t.why}</h2>
        <div className="grid3">{[['b1', t.b1], ['b2', t.b2], ['b3', t.b3]].map(([k, l]) =>
          <div className="benefit" key={k}><img src={`/img/${k}.jpg`} alt="" /><b>{l}</b></div>)}
        </div>
        <img className="banner" src="/img/banner.jpg" alt="COVOI" />
      </main>

      <footer>
        <span>{t.footer} · COVOI</span>
        <span className="db-badge">{isSupabaseConfigured ? t.liveBadge : t.demoBadge}</span>
      </footer>

      {form && (
        <div className="modal" onClick={() => setForm(null)}>
          <form className="card" onClick={e => e.stopPropagation()} onSubmit={submitTrip}>
            <h3>{form.editingId ? t.editTrip : (tab === 'offer' ? t.postOffer : t.postDemand)}</h3>
            <AvatarPicker value={form.avatar} name={form.name} onChange={avatar => setForm({ ...form, avatar })} label={t.avatar} uploadLabel={t.uploadPhoto} />
            <div className="two">
              <label>{t.from}{sel(form.from, set('from'), '—')}</label>
              <label>{t.to}{sel(form.to, set('to'), '—')}</label>
            </div>
            <div className="two">
              <label>{t.date}<input required type="date" min={todayStr()} value={form.date} onChange={set('date')} /></label>
              <label>{t.time}<input type="time" value={form.time} onChange={set('time')} /></label>
            </div>
            <div className="two">
              <label>{t.seats}<input required type="number" min="1" max="8" value={form.seats} onChange={set('seats')} /></label>
              <label>{t.price}<input required type="number" min="0" value={form.price} onChange={set('price')} /></label>
            </div>
            {(form.type || tab) === 'offer' && (
              <label>{t.car}<input placeholder={t.carPh} value={form.car} onChange={set('car')} /></label>
            )}
            <label>{t.notes}<input placeholder={t.notesPh} value={form.notes} onChange={set('notes')} /></label>
            <div className="two">
              <label>{t.name}<input required value={form.name} onChange={set('name')} /></label>
              <label>{t.phone}<input required inputMode="tel" placeholder="06… / 2126…" value={form.phone} onChange={set('phone')} /></label>
            </div>
            {formErr && <p className="err">{formErr}</p>}
            <div className="row">
              <button type="button" className="ghost" onClick={() => setForm(null)}>{t.cancel}</button>
              <button className="btn" disabled={!form.from || !form.to}>{form.editingId ? t.save : t.publish}</button>
            </div>
          </form>
        </div>
      )}

      {profileForm && (
        <div className="modal" onClick={() => setProfileForm(null)}>
          <form className="card" onClick={e => e.stopPropagation()} onSubmit={saveProfile}>
            <div className="row">
              <h3>{t.profile}</h3>
              <button type="button" className="mini-btn danger" onClick={handleSignOut}>{t.signOut}</button>
            </div>
            <AvatarPicker value={profileForm.avatar} name={profileForm.name} onChange={avatar => setProfileForm({ ...profileForm, avatar })} label={t.avatar} uploadLabel={t.uploadPhoto} />
            <div className="two">
              <label>{t.name}<input required value={profileForm.name} onChange={e => setProfileForm({ ...profileForm, name: e.target.value })} /></label>
              <label>{t.phone}<input inputMode="tel" placeholder="06… / 2126…" value={profileForm.phone} onChange={e => setProfileForm({ ...profileForm, phone: e.target.value })} /></label>
            </div>
            <label>{t.city}{sel(profileForm.city || '', e => setProfileForm({ ...profileForm, city: e.target.value }), '—')}</label>
            <label>{t.bio}<input placeholder={t.bioPh} value={profileForm.bio || ''} onChange={e => setProfileForm({ ...profileForm, bio: e.target.value })} /></label>
            {profileErr && <p className="err">{profileErr}</p>}
            {trips.some(x => x.userId === ownerId) && (
              <div className="profile-trips">
                <span className="pfp-picker-label">{t.myTrips}</span>
                {trips.filter(x => x.userId === ownerId).map(x => (
                  <div className="profile-trip-item" key={x.id}>
                    <span>{x.from} ➜ {x.to} · {x.date}</span>
                    <b>{x.price} MAD</b>
                  </div>
                ))}
              </div>
            )}
            <div className="row">
              <button type="button" className="ghost" onClick={() => setProfileForm(null)}>{t.cancel}</button>
              <button className="btn">{t.saveProfile}</button>
            </div>
          </form>
        </div>
      )}

      {viewUser && (
        <div className="modal" onClick={() => setViewUser(null)}>
          <div className="card profile-view" onClick={e => e.stopPropagation()}>
            <div className="profile-head">
              <Avatar src={viewUser.avatar} name={viewUser.name} size="lg" />
              <div>
                <h3>{viewUser.name}</h3>
                {viewUser.userId === ownerId && profile.city && <p className="hint">📍 {profile.city}</p>}
                {viewUser.userId === ownerId && profile.bio && <p className="hint">{profile.bio}</p>}
              </div>
            </div>
            <div className="profile-trips">
              <span className="pfp-picker-label">{t.userTrips}</span>
              {trips.filter(x => (viewUser.userId ? x.userId === viewUser.userId : x.name === viewUser.name)).map(x => (
                <div className="profile-trip-item" key={x.id}>
                  <span>{x.from} ➜ {x.to} · {x.date}{x.time ? ` ${x.time}` : ''}</span>
                  <b>{x.price} MAD</b>
                </div>
              ))}
            </div>
            <div className="row">
              <button type="button" className="ghost" onClick={() => setViewUser(null)}>{t.cancel}</button>
              {viewUser.phone && (
                <a className="btn sm" href={`https://wa.me/${normalizeMoroccanPhone(viewUser.phone)}`} target="_blank" rel="noreferrer">{t.contact}</a>
              )}
            </div>
          </div>
        </div>
      )}

      {authModal && (
        <div className="modal" onClick={() => setAuthModal(false)}>
          <form className="card" onClick={e => e.stopPropagation()} onSubmit={handleSignIn}>
            <h3>{t.signIn}</h3>
            <p className="hint">{t.emailHint}</p>
            <label>{t.email}<input required type="email" placeholder="you@example.com" value={authEmail} onChange={e => setAuthEmail(e.target.value)} /></label>
            {authMsg && <p className="hint">{authMsg}</p>}
            <div className="row">
              <button type="button" className="ghost" onClick={() => setAuthModal(false)}>{t.cancel}</button>
              <button className="btn">{t.signIn}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
