import { useEffect, useMemo, useState } from 'react'
import { T, CITIES } from './i18n.js'
import { AVATAR_PRESETS, Avatar, resizeAvatarFile } from './avatars.jsx'
import {
  supabase,
  isSupabaseConfigured,
  fetchTrips,
  fetchTripContact,
  createTrip,
  updateTrip,
  deleteTrip,
  saveLocalTrips,
  uploadAvatarToCloud,
  fetchProfile,
  fetchPublicProfile,
  upsertProfile,
  fetchReviews,
  submitReview,
  fetchVerificationStatus,
  submitVerificationRequest,
  fetchBookingRequests,
  createBookingRequest,
  updateBookingStatus,
  fetchConversations,
  getOrCreateConversation,
  fetchMessages,
  sendMessage,
  fetchNotifications,
  markAllNotificationsRead,
  normalizeMoroccanPhone,
  isValidMoroccanPhone,
} from './supabase.js'

const PROFILE_KEY = 'covoi_profile'
const DEFAULT_FILTERS = { sortBy: 'date', maxPrice: '', minSeats: '', hideFull: false }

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
      return {
        showCity: true,
        showBio: true,
        showTripHistory: true,
        showPhoneOnProfile: false,
        ...parsed,
      }
    }
  } catch { /* ignore */ }
  return {
    localId: 'local-' + Math.random().toString(36).slice(2, 10),
    name: '', phone: '', email: '', city: '', bio: '',
    avatar: AVATAR_PRESETS[0], signedIn: false,
    showCity: true, showBio: true, showTripHistory: true, showPhoneOnProfile: false,
  }
}

const CarIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 17H3a1 1 0 0 1-1-1v-4l2.4-5.4A2 2 0 0 1 6.2 5h11.6a2 2 0 0 1 1.8 1.6L22 12v4a1 1 0 0 1-1 1h-2" />
    <circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" /><path d="M9 17h6" />
  </svg>
)

const HandIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 11V6a2 2 0 0 0-4 0v4" /><path d="M14 10V4a2 2 0 0 0-4 0v6" />
    <path d="M10 10.5V6a2 2 0 0 0-4 0v8" /><path d="M6 14l-1.5-1.5a2 2 0 0 0-2.8 2.8l4.6 5.2A4 4 0 0 0 9.3 22H15a5 5 0 0 0 5-5v-5a2 2 0 0 0-2-2z" />
  </svg>
)

const BellIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </svg>
)

const MsgIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
)

const TicketIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1a2 2 0 0 0 0 4v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1a2 2 0 0 0 0-4z" />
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
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [form, setForm] = useState(null)
  const [formErr, setFormErr] = useState('')
  const [profile, setProfile] = useState(loadProfile)
  const [profileForm, setProfileForm] = useState(null)
  const [profileErr, setProfileErr] = useState('')
  const [myReviews, setMyReviews] = useState([])
  const [verifState, setVerifState] = useState({ verified: false, status: 'unverified' })
  const [verifForm, setVerifForm] = useState({ idType: 'cin', documentRef: '', phone: '' })
  const [verifErr, setVerifErr] = useState('')
  const [viewUser, setViewUser] = useState(null)
  const [viewReviews, setViewReviews] = useState([])
  const [reviewDraft, setReviewDraft] = useState({ rating: 5, comment: '' })
  const [authModal, setAuthModal] = useState(false)
  const [authEmail, setAuthEmail] = useState('')
  const [authMsg, setAuthMsg] = useState('')
  const [pendingPost, setPendingPost] = useState(false)
  const [toast, setToast] = useState('')

  // Bookings, Inbox & Notifications
  const [bookingModal, setBookingModal] = useState(null)
  const [bookingDraft, setBookingDraft] = useState({ seats: 1, note: '' })
  const [bookingsOpen, setBookingsOpen] = useState(false)
  const [bookings, setBookings] = useState([])
  const [inboxOpen, setInboxOpen] = useState(false)
  const [conversations, setConversations] = useState([])
  const [activeConv, setActiveConv] = useState(null)
  const [messages, setMessages] = useState([])
  const [msgDraft, setMsgDraft] = useState('')
  const [notifsOpen, setNotifsOpen] = useState(false)
  const [notifications, setNotifications] = useState([])

  const t = T[lang]
  const isAuthed = isSupabaseConfigured ? Boolean(user) : Boolean(profile.signedIn)
  const ownerId = isSupabaseConfigured ? (user?.id || null) : (profile.signedIn ? profile.localId : null)
  const myDisplayName = profile.name || user?.email?.split('@')[0] || 'Traveler'
  const unreadCount = notifications.filter(n => !n.read).length

  const showToast = msg => {
    setToast(msg)
    setTimeout(() => setToast(prev => (prev === msg ? '' : prev)), 3200)
  }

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
    if (!isAuthed || !ownerId) {
      setNotifications([])
      setBookings([])
      return
    }
    fetchNotifications(ownerId).then(setNotifications).catch(() => {})
    fetchBookingRequests(ownerId).then(setBookings).catch(() => {})
  }, [isAuthed, ownerId])

  useEffect(() => {
    if (isAuthed && pendingPost) {
      setPendingPost(false)
      setFormErr('')
      setForm({
        ...blankTrip(),
        name: myDisplayName,
        phone: profile.phone || '',
        avatar: profile.avatar || AVATAR_PRESETS[0],
      })
    }
  }, [isAuthed, pendingPost, myDisplayName, profile.phone, profile.avatar])

  useEffect(() => {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)) } catch { /* ignore */ }
  }, [profile])

  useEffect(() => {
    if (!isSupabaseConfigured && trips.length) saveLocalTrips(trips)
  }, [trips])

  const hasActiveFilters = Boolean(
    q.from || q.to || q.date ||
    filters.maxPrice !== '' || filters.minSeats !== '' ||
    filters.hideFull || filters.sortBy !== 'date'
  )

  const filtered = useMemo(() => {
    const base = trips.filter(x =>
      x.status !== 'completed' &&
      (!q.from || x.from === q.from) &&
      (!q.to || x.to === q.to) &&
      (!q.date || x.date === q.date) &&
      (filters.maxPrice === '' || x.price <= Number(filters.maxPrice)) &&
      (filters.minSeats === '' || x.seats >= Number(filters.minSeats)) &&
      (!filters.hideFull || x.status === 'open')
    )
    return [...base].sort((a, b) => {
      if (filters.sortBy === 'price') return a.price - b.price
      if (filters.sortBy === 'priceDesc') return b.price - a.price
      const da = `${a.date} ${a.time || '00:00'}`
      const db = `${b.date} ${b.time || '00:00'}`
      return da.localeCompare(db)
    })
  }, [trips, q, filters])

  const counts = useMemo(() => ({
    offer: filtered.filter(x => x.type === 'offer').length,
    demand: filtered.filter(x => x.type === 'demand').length,
  }), [filtered])

  const list = useMemo(() => filtered.filter(x => x.type === tab), [filtered, tab])

  const requireAuth = (msg = t.authRequired) => {
    if (isAuthed) return true
    setAuthMsg(msg)
    setAuthModal(true)
    return false
  }

  const openPost = () => {
    if (!isAuthed) {
      setPendingPost(true)
      setAuthMsg(t.authRequired)
      setAuthModal(true)
      return
    }
    setFormErr('')
    setForm({
      ...blankTrip(),
      name: myDisplayName,
      phone: profile.phone || '',
      avatar: profile.avatar || AVATAR_PRESETS[0],
    })
  }

  const openEdit = async trip => {
    if (!requireAuth()) return
    setFormErr('')
    let phone = trip.phone || ''
    if (!phone && isSupabaseConfigured) {
      try { phone = await fetchTripContact(trip.id) } catch { /* ignore */ }
    }
    setForm({ ...trip, phone, editingId: trip.id })
  }

  const submitTrip = async e => {
    e.preventDefault()
    if (!requireAuth()) return
    if (!isValidMoroccanPhone(form.phone)) {
      setFormErr(t.phoneErr)
      return
    }
    setFormErr('')
    try {
      const avatarUrl = await uploadAvatarToCloud(user?.id, form.avatar)
      const phone = normalizeMoroccanPhone(form.phone)
      if (form.editingId) {
        const updated = await updateTrip(form.editingId, { ...form, phone, avatar: avatarUrl })
        setTrips(prev => prev.map(x => x.id === form.editingId ? { ...x, ...updated, phone } : x))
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
        setTrips(prev => [{ ...created, phone }, ...prev])
      }
      setForm(null)
    } catch (err) {
      setFormErr(err?.message || t.authRequired)
    }
  }

  const setTripStatus = async (trip, nextStatus) => {
    if (!requireAuth()) return
    await updateTrip(trip.id, { status: nextStatus })
    setTrips(prev => prev.map(x => x.id === trip.id ? { ...x, status: nextStatus } : x))
  }

  const removeTrip = async id => {
    if (!requireAuth()) return
    await deleteTrip(id)
    setTrips(prev => prev.filter(x => x.id !== id))
  }

  const handleContact = async trip => {
    if (!requireAuth(t.authContactRequired)) return
    try {
      const phone = trip.phone ? normalizeMoroccanPhone(trip.phone) : await fetchTripContact(trip.id)
      if (!phone) {
        showToast(t.contactUnavailable)
        return
      }
      window.open(`https://wa.me/${phone}`, '_blank', 'noopener,noreferrer')
    } catch {
      showToast(t.contactUnavailable)
    }
  }

  const openBookModal = trip => {
    if (!requireAuth()) return
    setBookingDraft({ seats: 1, note: '' })
    setBookingModal(trip)
  }

  const submitBooking = async e => {
    e.preventDefault()
    if (!requireAuth() || !bookingModal) return
    const created = await createBookingRequest({
      tripId: bookingModal.id,
      requesterId: ownerId,
      requesterName: myDisplayName,
      tripOwnerId: bookingModal.userId,
      seats: bookingDraft.seats,
      note: bookingDraft.note,
    })
    setBookings(prev => [created, ...prev])
    setBookingModal(null)
    showToast(t.bookSent)
  }

  const openBookingsModal = async () => {
    if (!requireAuth()) return
    setBookingsOpen(true)
    const list = await fetchBookingRequests(ownerId)
    setBookings(list)
  }

  const handleBookingAction = async (id, status) => {
    const updated = await updateBookingStatus(id, status)
    if (updated) {
      setBookings(prev => prev.map(b => b.id === id ? updated : b))
    }
  }

  const openInbox = async () => {
    if (!requireAuth()) return
    setInboxOpen(true)
    const convs = await fetchConversations(ownerId)
    setConversations(convs)
    if (convs.length && !activeConv) {
      setActiveConv(convs[0])
      const msgs = await fetchMessages(convs[0].id)
      setMessages(msgs)
    }
  }

  const startConversationWith = async ({ tripId = null, targetId, targetName }) => {
    if (!requireAuth() || !targetId || targetId === ownerId) return
    const conv = await getOrCreateConversation({
      tripId,
      userA: ownerId,
      userAName: myDisplayName,
      userB: targetId,
      userBName: targetName,
    })
    setConversations(prev => (prev.some(c => c.id === conv.id) ? prev : [conv, ...prev]))
    setActiveConv(conv)
    const msgs = await fetchMessages(conv.id)
    setMessages(msgs)
    setInboxOpen(true)
  }

  const selectConversation = async conv => {
    setActiveConv(conv)
    const msgs = await fetchMessages(conv.id)
    setMessages(msgs)
  }

  const handleSendMsg = async e => {
    e.preventDefault()
    if (!activeConv || !msgDraft.trim()) return
    const sent = await sendMessage({
      conversationId: activeConv.id,
      senderId: ownerId,
      senderName: myDisplayName,
      body: msgDraft,
    })
    setMessages(prev => [...prev, sent])
    setConversations(prev => prev.map(c => c.id === activeConv.id ? { ...c, lastMessage: sent.body } : c))
    setMsgDraft('')
  }

  const openNotifications = async () => {
    if (!requireAuth()) return
    setNotifsOpen(true)
    const list = await fetchNotifications(ownerId)
    setNotifications(list)
  }

  const handleMarkAllRead = async () => {
    await markAllNotificationsRead(ownerId)
    setNotifications(prev => prev.map(n => ({ ...n, read: true })))
  }

  const openOwnProfile = async () => {
    if (!requireAuth()) return
    setProfileErr('')
    setVerifErr('')
    setProfileForm({ ...profile })
    setVerifForm(v => ({ ...v, phone: profile.phone || '' }))
    if (ownerId) {
      const [revs, ver] = await Promise.all([
        fetchReviews(ownerId),
        fetchVerificationStatus(ownerId),
      ])
      setMyReviews(revs)
      setVerifState(ver)
    }
  }

  const saveProfile = async e => {
    e.preventDefault()
    if (!requireAuth()) return
    if (profileForm.phone && !isValidMoroccanPhone(profileForm.phone)) {
      setProfileErr(t.phoneErr)
      return
    }
    setProfileErr('')
    const avatarUrl = await uploadAvatarToCloud(user?.id, profileForm.avatar)
    const phone = profileForm.phone ? normalizeMoroccanPhone(profileForm.phone) : ''
    const next = { ...profileForm, avatar: avatarUrl, phone }
    if (ownerId) await upsertProfile(ownerId, next).catch(() => {})
    setProfile(next)
    setProfileForm(null)
  }

  const handleVerificationSubmit = async e => {
    e.preventDefault()
    if (!requireAuth()) return
    if (!isValidMoroccanPhone(verifForm.phone) || !verifForm.documentRef.trim()) {
      setVerifErr(t.verifyErr)
      return
    }
    setVerifErr('')
    const res = await submitVerificationRequest({
      userId: ownerId,
      idType: verifForm.idType,
      documentRef: verifForm.documentRef,
      phone: verifForm.phone,
    })
    setVerifState({ verified: false, ...res })
  }

  const openPublicProfile = async trip => {
    const base = {
      userId: trip.userId,
      name: trip.name,
      avatar: trip.avatar,
      rating: trip.rating ?? 5,
      reviewsCount: trip.reviewsCount ?? 0,
      verified: Boolean(trip.verified),
      city: '',
      bio: '',
      phone: '',
      showTripHistory: true,
    }
    setReviewDraft({ rating: 5, comment: '' })
    setViewUser(base)
    setViewReviews([])
    if (trip.userId) {
      const [pub, revs] = await Promise.all([
        fetchPublicProfile(trip.userId, { viewerAuthed: isAuthed }),
        fetchReviews(trip.userId),
      ])
      if (pub) {
        setViewUser(prev => prev ? {
          ...prev,
          name: pub.name || prev.name,
          avatar: pub.avatar || prev.avatar,
          city: pub.city,
          bio: pub.bio,
          phone: pub.phone,
          rating: pub.rating,
          reviewsCount: pub.reviewsCount,
          completedTripsCount: pub.completedTripsCount,
          verified: pub.verified,
          showTripHistory: pub.showTripHistory,
        } : null)
      }
      setViewReviews(revs)
    }
  }

  const handleReviewSubmit = async e => {
    e.preventDefault()
    if (!requireAuth()) return
    if (!viewUser?.userId || viewUser.userId === ownerId) return
    const created = await submitReview({
      revieweeId: viewUser.userId,
      reviewerId: ownerId,
      reviewerName: myDisplayName,
      rating: reviewDraft.rating,
      comment: reviewDraft.comment,
    })
    const nextRevs = [created, ...viewReviews]
    setViewReviews(nextRevs)
    const avg = Math.round((nextRevs.reduce((s, r) => s + Number(r.rating), 0) / nextRevs.length) * 10) / 10
    setViewUser(prev => prev ? { ...prev, rating: avg, reviewsCount: nextRevs.length } : null)
    setReviewDraft({ rating: 5, comment: '' })
  }

  const handleSignIn = async e => {
    e.preventDefault()
    if (supabase) {
      const { error } = await supabase.auth.signInWithOtp({
        email: authEmail,
        options: { emailRedirectTo: window.location.origin },
      })
      setAuthMsg(error ? error.message : t.magicSent)
    } else {
      const nextName = profile.name || authEmail.split('@')[0]
      const nextProf = { ...profile, email: authEmail, signedIn: true, name: nextName }
      setProfile(nextProf)
      upsertProfile(profile.localId, nextProf).catch(() => {})
      setAuthModal(false)
      setAuthMsg('')
    }
  }

  const handleSignOut = async () => {
    if (supabase) await supabase.auth.signOut()
    setProfile(p => ({ ...p, signedIn: false }))
    setProfileForm(null)
    setPendingPost(false)
  }

  const set = k => e => setForm({ ...form, [k]: e.target.value })
  const sel = (v, on, ph) => (
    <select value={v} onChange={on}><option value="">{ph}</option>{CITIES.map(c => <option key={c}>{c}</option>)}</select>
  )
  const swapCities = () => setQ(prev => ({ ...prev, from: prev.to, to: prev.from }))
  const clearFilters = () => {
    setQ({ from: '', to: '', date: '' })
    setFilters(DEFAULT_FILTERS)
  }

  const myActiveTrips = trips.filter(x => x.userId === ownerId && x.status !== 'completed')
  const myCompletedTrips = trips.filter(x => x.userId === ownerId && x.status === 'completed')
  const bookingStatusLabel = s => ({
    pending: t.statusPending,
    accepted: t.statusAccepted,
    declined: t.statusDeclined,
    cancelled: t.statusCancelled,
  }[s] || s)

  return (
    <div dir={t.dir} lang={lang} className={lang === 'ar' ? 'ar' : ''}>
      <header className={`top${scrolled ? ' scrolled' : ''}`}>
        <img src="/img/logo.png" alt="COVOI" className="logo" />
        <div className="top-right">
          {isAuthed && (
            <>
              <button type="button" className="icon-btn" onClick={openBookingsModal} aria-label={t.bookings} title={t.bookings}>
                <TicketIcon /><span className="lbl">{t.bookings}</span>
                {bookings.some(b => b.tripOwnerId === ownerId && b.status === 'pending') && <span className="badge-dot">•</span>}
              </button>
              <button type="button" className="icon-btn" onClick={openInbox} aria-label={t.inbox}>
                <MsgIcon /><span className="lbl">{t.inbox}</span>
              </button>
              <button type="button" className="icon-btn" onClick={openNotifications} aria-label={t.notifications}>
                <BellIcon />
                {unreadCount > 0 && <span className="badge-dot">{unreadCount}</span>}
              </button>
            </>
          )}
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
            <button className="pfp-btn" onClick={openOwnProfile} title={t.profile}>
              <Avatar src={profile.avatar} name={myDisplayName} size="sm" />
              <span>{myDisplayName}</span>
            </button>
          ) : (
            <button className="pfp-btn" onClick={() => { setPendingPost(false); setAuthMsg(''); setAuthModal(true) }}>
              <Avatar src={profile.avatar} name={profile.name || '?'} size="sm" />
              <span>{t.signIn}</span>
            </button>
          )}
        </div>
      </header>

      <section className="hero" style={{ backgroundImage: 'linear-gradient(180deg,rgba(248,248,245,.52),#f8f8f5),url(/img/hero.jpg)' }}>
        <h1>{t.hero}</h1><p>{t.sub}</p>
        <div className="card search">
          <label>{t.from}{sel(q.from, e => setQ({ ...q, from: e.target.value }), '—')}</label>
          <button type="button" className="swap-btn" onClick={swapCities} title={t.swap} aria-label={t.swap}>⇄</button>
          <label>{t.to}{sel(q.to, e => setQ({ ...q, to: e.target.value }), '—')}</label>
          <label>{t.date}<input type="date" value={q.date} onChange={e => setQ({ ...q, date: e.target.value })} /></label>
          <a className="btn" href="#trips">{t.search}</a>
        </div>
        <div className="hero-offer-row">
          <button type="button" className="hero-offer-btn" onClick={() => { setTab('offer'); openPost() }}>
            <CarIcon /><span>{t.offerCta}</span>
          </button>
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

        <div className="filters">
          <select
            aria-label={t.sortBy}
            value={filters.sortBy}
            onChange={e => setFilters(f => ({ ...f, sortBy: e.target.value }))}
          >
            <option value="date">{t.sortBy}: {t.sortDate}</option>
            <option value="price">{t.sortBy}: {t.sortPrice}</option>
            <option value="priceDesc">{t.sortBy}: {t.sortPriceDesc}</option>
          </select>
          <input
            type="number"
            min="0"
            placeholder={t.maxPrice}
            aria-label={t.maxPrice}
            value={filters.maxPrice}
            onChange={e => setFilters(f => ({ ...f, maxPrice: e.target.value }))}
          />
          <input
            type="number"
            min="1"
            max="8"
            placeholder={t.minSeats}
            aria-label={t.minSeats}
            value={filters.minSeats}
            onChange={e => setFilters(f => ({ ...f, minSeats: e.target.value }))}
          />
          <label className="chk">
            <input
              type="checkbox"
              checked={filters.hideFull}
              onChange={e => setFilters(f => ({ ...f, hideFull: e.target.checked }))}
            />
            <span>{t.hideFull}</span>
          </label>
          {hasActiveFilters && (
            <button type="button" className="clear-btn" onClick={clearFilters}>{t.clear}</button>
          )}
        </div>

        {list.length === 0 && <p className="empty">{t.none}</p>}
        <div className="grid">{list.map(x => {
          const isMine = Boolean(isAuthed && x.userId && x.userId === ownerId)
          const isFull = x.status === 'full'
          return (
            <article className={`card trip${x.type === 'demand' ? ' is-demand' : ''}${isFull ? ' trip-full' : ''}`} key={x.id}>
              <div className="trip-top">
                <div className="trip-when">
                  {x.time && <span className="trip-time">{x.time}</span>}
                  <span className="trip-date">{x.date}</span>
                </div>
                <div className="trip-top-right">
                  {isFull ? (
                    <span className="full-badge">{t.full}</span>
                  ) : (
                    <>
                      <span className="trip-seats">{x.seats} {t.seatsLeft}</span>
                      <span className="trip-price">{x.price} MAD</span>
                    </>
                  )}
                </div>
              </div>
              <div className="route-track" aria-label={`${x.from} → ${x.to}`}>
                <div className="route-stop"><span>{x.from}</span></div>
                <div className="route-stop dest"><span>{x.to}</span></div>
              </div>
              {x.car && x.type === 'offer' && (
                <div className="trip-chips">
                  <span className="trip-chip neutral">{x.car}</span>
                </div>
              )}
              {x.notes && <p className="trip-notes">{x.notes}</p>}
              <div className="who-row">
                <button
                  type="button"
                  className="who-user"
                  onClick={() => openPublicProfile(x)}
                  title={t.profile}
                >
                  <Avatar src={x.avatar} name={x.name} size="md" ring={x.type} />
                  <div className="who-info">
                    <span className="who-name">
                      {x.name}
                      {x.verified && <span className="ver-badge" title={t.verified}>✓</span>}
                    </span>
                    <span className={`role-tag ${x.type}`}>
                      {x.type === 'demand' ? t.needs : t.driver} · ★ {Number(x.rating ?? 5).toFixed(1)}
                    </span>
                  </div>
                </button>
                {!isFull && !isMine && (
                  <div className="trip-cta">
                    <button type="button" className="btn sm outline" onClick={() => startConversationWith({ tripId: x.id, targetId: x.userId, targetName: x.name })}>{t.message}</button>
                    <button type="button" className="btn sm" onClick={() => openBookModal(x)}>{t.book}</button>
                  </div>
                )}
              </div>
              {isMine && (
                <div className="card-actions">
                  <button type="button" className="mini-btn" onClick={() => openEdit(x)}>{t.edit}</button>
                  <button type="button" className="mini-btn" onClick={() => setTripStatus(x, isFull ? 'open' : 'full')}>{isFull ? t.reopen : t.markFull}</button>
                  <button type="button" className="mini-btn" onClick={() => setTripStatus(x, 'completed')}>{t.markCompleted}</button>
                  <button type="button" className="mini-btn danger" onClick={() => removeTrip(x.id)}>{t.delete}</button>
                </div>
              )}
            </article>
          )
        })}
        </div>

        <section className="why-section">
          <h2>{t.why}</h2>
          <div className="grid3">{[['b1', t.b1], ['b2', t.b2], ['b3', t.b3]].map(([k, l]) =>
            <div className="benefit" key={k}><img src={`/img/${k}.jpg`} alt="" /><b>{l}</b></div>)}
          </div>
        </section>
        <img className="banner" src="/img/banner.jpg" alt="COVOI" />
      </main>

      <footer>
        <span>{t.footer} · COVOI</span>
        <span className="db-badge">{isSupabaseConfigured ? t.liveBadge : t.demoBadge}</span>
      </footer>

      {toast && <div className="toast" role="status">{toast}</div>}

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

      {bookingModal && (
        <div className="modal" onClick={() => setBookingModal(null)}>
          <form className="card" onClick={e => e.stopPropagation()} onSubmit={submitBooking}>
            <h3>{t.bookTitle}</h3>
            <p className="hint">{bookingModal.from} → {bookingModal.to} · {bookingModal.date} · {bookingModal.price} MAD</p>
            <label>{t.seats}
              <input required type="number" min="1" max={bookingModal.seats} value={bookingDraft.seats} onChange={e => setBookingDraft(d => ({ ...d, seats: Number(e.target.value) }))} />
            </label>
            <label>{t.bookNote}
              <input placeholder={t.bookNotePh} value={bookingDraft.note} onChange={e => setBookingDraft(d => ({ ...d, note: e.target.value }))} />
            </label>
            <div className="row">
              <button type="button" className="ghost" onClick={() => setBookingModal(null)}>{t.cancel}</button>
              <button type="button" className="btn outline sm" onClick={() => handleContact(bookingModal)}>{t.contact}</button>
              <button className="btn">{t.book}</button>
            </div>
          </form>
        </div>
      )}

      {bookingsOpen && (
        <div className="modal" onClick={() => setBookingsOpen(false)}>
          <div className="card modal-wide" onClick={e => e.stopPropagation()}>
            <div className="row">
              <h3>{t.bookings}</h3>
              <button type="button" className="ghost" onClick={() => setBookingsOpen(false)}>{t.cancel}</button>
            </div>
            {bookings.length === 0 ? <p className="hint">{t.noBookings}</p> : bookings.map(b => {
              const trip = trips.find(tr => tr.id === b.tripId)
              const isIncoming = b.tripOwnerId === ownerId
              return (
                <div className="booking-card" key={b.id}>
                  <div className="row">
                    <b>{trip ? `${trip.from} → ${trip.to} (${trip.date})` : `Trip #${b.tripId}`}</b>
                    <span className={`status-pill ${b.status === 'accepted' ? 'ok' : b.status === 'pending' ? 'pending' : b.status === 'declined' ? 'rejected' : ''}`}>
                      {bookingStatusLabel(b.status)}
                    </span>
                  </div>
                  <p className="hint">{b.requesterName} · {b.seats} {t.seatsLeft}{b.note ? ` · ${b.note}` : ''}</p>
                  {isIncoming && b.status === 'pending' && (
                    <div className="row">
                      <button type="button" className="btn sm" onClick={() => handleBookingAction(b.id, 'accepted')}>{t.accept}</button>
                      <button type="button" className="btn sm outline" onClick={() => handleBookingAction(b.id, 'declined')}>{t.decline}</button>
                    </div>
                  )}
                  {!isIncoming && b.status === 'pending' && (
                    <button type="button" className="mini-btn danger" onClick={() => handleBookingAction(b.id, 'cancelled')}>{t.cancelBooking}</button>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {inboxOpen && (
        <div className="modal" onClick={() => setInboxOpen(false)}>
          <div className="card modal-wide" onClick={e => e.stopPropagation()}>
            <div className="row">
              <h3>{t.inbox}</h3>
              <button type="button" className="ghost" onClick={() => setInboxOpen(false)}>{t.cancel}</button>
            </div>
            {conversations.length === 0 ? (
              <p className="hint">{t.noMessages}</p>
            ) : (
              <div className="chat-shell">
                <div className="chat-list">
                  {conversations.map(c => {
                    const peer = c.userA === ownerId ? c.userBName : c.userAName
                    return (
                      <button
                        type="button"
                        key={c.id}
                        className={`chat-conv${activeConv?.id === c.id ? ' on' : ''}`}
                        onClick={() => selectConversation(c)}
                      >
                        <b>{peer}</b>
                        <span className="hint">{c.lastMessage || '…'}</span>
                      </button>
                    )
                  })}
                </div>
                {activeConv && (
                  <>
                    <div className="chat-thread">
                      {messages.map(m => (
                        <div key={m.id} className={`chat-bubble${m.senderId === ownerId ? ' me' : ''}`}>
                          {m.body}
                        </div>
                      ))}
                    </div>
                    <form className="chat-compose" onSubmit={handleSendMsg}>
                      <input placeholder={t.typeMsg} value={msgDraft} onChange={e => setMsgDraft(e.target.value)} />
                      <button className="btn sm">{t.send}</button>
                    </form>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {notifsOpen && (
        <div className="modal" onClick={() => setNotifsOpen(false)}>
          <div className="card modal-wide" onClick={e => e.stopPropagation()}>
            <div className="row">
              <h3>{t.notifications}</h3>
              <div className="row">
                {unreadCount > 0 && <button type="button" className="mini-btn" onClick={handleMarkAllRead}>{t.markRead}</button>}
                <button type="button" className="ghost" onClick={() => setNotifsOpen(false)}>{t.cancel}</button>
              </div>
            </div>
            {notifications.length === 0 ? <p className="hint">{t.noNotifs}</p> : notifications.map(n => (
              <div key={n.id} className={`notif-item${n.read ? '' : ' unread'}`}>
                <b>{n.title}</b>
                {n.body && <span className="hint">{n.body}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {profileForm && (
        <div className="modal" onClick={() => setProfileForm(null)}>
          <form className="card profile-modal" onClick={e => e.stopPropagation()} onSubmit={saveProfile}>
            <div className="row">
              <div className="profile-title-row">
                <h3>{t.profile}</h3>
                <span className={`status-pill ${verifState.verified ? 'ok' : verifState.status}`}>
                  {verifState.verified ? `✓ ${t.verified}` : verifState.status === 'pending' ? t.pendingVerif : verifState.status === 'rejected' ? t.rejectedVerif : t.unverified}
                </span>
              </div>
              <button type="button" className="mini-btn danger" onClick={handleSignOut}>{t.signOut}</button>
            </div>

            <AvatarPicker value={profileForm.avatar} name={profileForm.name} onChange={avatar => setProfileForm({ ...profileForm, avatar })} label={t.avatar} uploadLabel={t.uploadPhoto} />
            <div className="two">
              <label>{t.name}<input required value={profileForm.name} onChange={e => setProfileForm({ ...profileForm, name: e.target.value })} /></label>
              <label>{t.phone}<input inputMode="tel" placeholder="06… / 2126…" value={profileForm.phone} onChange={e => setProfileForm({ ...profileForm, phone: e.target.value })} /></label>
            </div>
            <label>{t.city}{sel(profileForm.city || '', e => setProfileForm({ ...profileForm, city: e.target.value }), '—')}</label>
            <label>{t.bio}<input placeholder={t.bioPh} value={profileForm.bio || ''} onChange={e => setProfileForm({ ...profileForm, bio: e.target.value })} /></label>

            <div className="profile-section">
              <span className="pfp-picker-label">{t.privacy}</span>
              <label className="chk"><input type="checkbox" checked={profileForm.showCity ?? true} onChange={e => setProfileForm({ ...profileForm, showCity: e.target.checked })} /><span>{t.showCity}</span></label>
              <label className="chk"><input type="checkbox" checked={profileForm.showBio ?? true} onChange={e => setProfileForm({ ...profileForm, showBio: e.target.checked })} /><span>{t.showBio}</span></label>
              <label className="chk"><input type="checkbox" checked={profileForm.showTripHistory ?? true} onChange={e => setProfileForm({ ...profileForm, showTripHistory: e.target.checked })} /><span>{t.showHistory}</span></label>
              <label className="chk"><input type="checkbox" checked={profileForm.showPhoneOnProfile ?? false} onChange={e => setProfileForm({ ...profileForm, showPhoneOnProfile: e.target.checked })} /><span>{t.showPhoneProfile}</span></label>
            </div>

            {!verifState.verified && (
              <div className="profile-section">
                <span className="pfp-picker-label">{t.verification}</span>
                {verifState.status === 'pending' ? (
                  <p className="hint">{t.verifyPendingNote}</p>
                ) : (
                  <div className="verif-box">
                    <div className="two">
                      <label>{t.idType}
                        <select value={verifForm.idType} onChange={e => setVerifForm({ ...verifForm, idType: e.target.value })}>
                          <option value="cin">{t.idCin}</option>
                          <option value="passport">{t.idPassport}</option>
                          <option value="driver_license">{t.idLicense}</option>
                        </select>
                      </label>
                      <label>{t.docRef}<input placeholder={t.docRefPh} maxLength={16} value={verifForm.documentRef} onChange={e => setVerifForm({ ...verifForm, documentRef: e.target.value })} /></label>
                    </div>
                    <label>{t.phone}<input inputMode="tel" placeholder="06… / 2126…" value={verifForm.phone} onChange={e => setVerifForm({ ...verifForm, phone: e.target.value })} /></label>
                    {verifErr && <p className="err">{verifErr}</p>}
                    <button type="button" className="mini-btn" onClick={handleVerificationSubmit}>{t.verifyBtn}</button>
                  </div>
                )}
              </div>
            )}

            {profileErr && <p className="err">{profileErr}</p>}

            {myActiveTrips.length > 0 && (
              <div className="profile-trips">
                <span className="pfp-picker-label">{t.myTrips}</span>
                {myActiveTrips.map(x => (
                  <div className="profile-trip-item" key={x.id}>
                    <span>{x.from} → {x.to} · {x.date}</span>
                    <b>{x.price} MAD</b>
                  </div>
                ))}
              </div>
            )}

            <div className="profile-trips">
              <span className="pfp-picker-label">{t.completedTrips} ({myCompletedTrips.length})</span>
              {myCompletedTrips.length === 0 ? (
                <p className="hint">{t.noCompleted}</p>
              ) : myCompletedTrips.map(x => (
                <div className="profile-trip-item" key={x.id}>
                  <span>{x.from} → {x.to} · {x.date}</span>
                  <b>{x.price} MAD</b>
                </div>
              ))}
            </div>

            <div className="profile-trips">
              <span className="pfp-picker-label">{t.reviews} ({myReviews.length})</span>
              {myReviews.length === 0 ? (
                <p className="hint">{t.noReviews}</p>
              ) : myReviews.map(r => (
                <div className="review-item" key={r.id}>
                  <div className="row"><b>{r.reviewerName}</b><span>{'★'.repeat(r.rating)}</span></div>
                  {r.comment && <p className="hint">{r.comment}</p>}
                </div>
              ))}
            </div>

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
                <h3 className="who-name">
                  {viewUser.name}
                  {viewUser.verified && <span className="ver-badge" title={t.verified}>✓</span>}
                </h3>
                <p className="hint">★ {Number(viewUser.rating ?? 5).toFixed(1)} ({viewUser.reviewsCount ?? viewReviews.length})</p>
                {viewUser.city && <p className="hint">{viewUser.city}</p>}
                {viewUser.bio && <p className="hint">{viewUser.bio}</p>}
              </div>
            </div>

            <div className="profile-trips">
              <span className="pfp-picker-label">{t.userTrips}</span>
              {trips.filter(x => x.status !== 'completed' && (viewUser.userId ? x.userId === viewUser.userId : x.name === viewUser.name)).map(x => (
                <div className="profile-trip-item" key={x.id}>
                  <span>{x.from} → {x.to} · {x.date}{x.time ? ` ${x.time}` : ''}</span>
                  <b>{x.price} MAD</b>
                </div>
              ))}
            </div>

            <div className="profile-trips">
              <span className="pfp-picker-label">{t.completedTrips}</span>
              {!(viewUser.showTripHistory ?? true) && viewUser.userId !== ownerId ? (
                <p className="hint">{t.privateProfile}</p>
              ) : (() => {
                const done = trips.filter(x => x.status === 'completed' && (viewUser.userId ? x.userId === viewUser.userId : x.name === viewUser.name))
                return done.length === 0 ? (
                  <p className="hint">{t.noCompleted}</p>
                ) : done.map(x => (
                  <div className="profile-trip-item" key={x.id}>
                    <span>{x.from} → {x.to} · {x.date}</span>
                    <b>{x.price} MAD</b>
                  </div>
                ))
              })()}
            </div>

            <div className="profile-trips">
              <span className="pfp-picker-label">{t.reviews} ({viewReviews.length})</span>
              {viewReviews.length === 0 ? (
                <p className="hint">{t.noReviews}</p>
              ) : viewReviews.map(r => (
                <div className="review-item" key={r.id}>
                  <div className="row"><b>{r.reviewerName}</b><span>{'★'.repeat(r.rating)}</span></div>
                  {r.comment && <p className="hint">{r.comment}</p>}
                </div>
              ))}
              {isAuthed && viewUser.userId && viewUser.userId !== ownerId && (
                <form className="review-form" onSubmit={handleReviewSubmit}>
                  <span className="pfp-picker-label">{t.leaveReview}</span>
                  <div className="two">
                    <label>{t.ratingLabel}
                      <select value={reviewDraft.rating} onChange={e => setReviewDraft(d => ({ ...d, rating: Number(e.target.value) }))}>
                        {[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{'★'.repeat(n)} ({n})</option>)}
                      </select>
                    </label>
                    <label>{t.reviews}
                      <input placeholder={t.reviewPh} value={reviewDraft.comment} onChange={e => setReviewDraft(d => ({ ...d, comment: e.target.value }))} />
                    </label>
                  </div>
                  <button className="btn sm">{t.submitReview}</button>
                </form>
              )}
            </div>

            <div className="row">
              <button type="button" className="ghost" onClick={() => setViewUser(null)}>{t.cancel}</button>
              {isAuthed && viewUser.userId && viewUser.userId !== ownerId && (
                <button type="button" className="btn sm outline" onClick={() => { setViewUser(null); startConversationWith({ targetId: viewUser.userId, targetName: viewUser.name }) }}>{t.message}</button>
              )}
              {isAuthed && viewUser.phone && (
                <a className="btn sm" href={`https://wa.me/${normalizeMoroccanPhone(viewUser.phone)}`} target="_blank" rel="noreferrer">{t.contact}</a>
              )}
            </div>
          </div>
        </div>
      )}

      {authModal && (
        <div className="modal" onClick={() => { setAuthModal(false); setPendingPost(false) }}>
          <form className="card" onClick={e => e.stopPropagation()} onSubmit={handleSignIn}>
            <h3>{t.signIn}</h3>
            <p className="hint">{t.emailHint}</p>
            <label>{t.email}<input required type="email" placeholder="you@example.com" value={authEmail} onChange={e => setAuthEmail(e.target.value)} /></label>
            {authMsg && <p className="hint">{authMsg}</p>}
            <div className="row">
              <button type="button" className="ghost" onClick={() => { setAuthModal(false); setPendingPost(false) }}>{t.cancel}</button>
              <button className="btn">{t.signIn}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
