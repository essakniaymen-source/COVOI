import { createClient } from '@supabase/supabase-js'
import { seed, seedProfiles, seedReviews } from './data.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(url && key && !url.includes('your-project'))
export const supabase = isSupabaseConfigured ? createClient(url, key) : null

const TRIPS_KEY = 'covoi_trips_v2'
const REPORTS_KEY = 'covoi_reports'
const REVIEWS_KEY = 'covoi_reviews_v1'
const VERIF_KEY = 'covoi_verifications_v1'
const LOCAL_PROFILES_KEY = 'covoi_local_profiles_v1'

export function normalizeMoroccanPhone(raw = '') {
  const digits = String(raw).replace(/\D/g, '')
  if (digits.startsWith('00212')) return digits.slice(2)
  if (digits.startsWith('212')) return digits
  if ((digits.startsWith('06') || digits.startsWith('07')) && digits.length === 10) {
    return '212' + digits.slice(1)
  }
  if ((digits.startsWith('6') || digits.startsWith('7')) && digits.length === 9) {
    return '212' + digits
  }
  return digits
}

export function isValidMoroccanPhone(raw = '') {
  const norm = normalizeMoroccanPhone(raw)
  return /^212[67]\d{8}$/.test(norm)
}

function mapRowFromDb(r) {
  return {
    id: r.id,
    userId: r.user_id,
    type: r.type,
    from: r.from_city,
    to: r.to_city,
    date: r.date,
    time: r.time || '',
    seats: r.seats,
    price: r.price,
    car: r.car || '',
    notes: r.notes || '',
    status: r.status || 'open',
    name: r.name,
    avatar: r.avatar || '',
    rating: Number(r.rating ?? 5),
    reviewsCount: Number(r.reviews_count ?? 0),
    tripsCount: Number(r.trips_count ?? 0),
    verified: Boolean(r.verified),
  }
}

function mapTripToDb(t, userId) {
  return {
    user_id: userId,
    type: t.type,
    from_city: t.from,
    to_city: t.to,
    date: t.date,
    time: t.time || '',
    seats: +t.seats,
    price: +t.price,
    car: t.car || '',
    notes: t.notes || '',
    status: t.status || 'open',
    name: t.name,
    avatar: t.avatar || '',
  }
}

export function loadLocalTrips() {
  try {
    const raw = localStorage.getItem(TRIPS_KEY)
    return raw ? JSON.parse(raw) : seed
  } catch {
    return seed
  }
}

export function saveLocalTrips(trips) {
  try { localStorage.setItem(TRIPS_KEY, JSON.stringify(trips)) } catch { /* ignore */ }
}

function loadLocalReviews() {
  try {
    const raw = localStorage.getItem(REVIEWS_KEY)
    return raw ? JSON.parse(raw) : seedReviews
  } catch {
    return seedReviews
  }
}

function saveLocalReviews(reviews) {
  try { localStorage.setItem(REVIEWS_KEY, JSON.stringify(reviews)) } catch { /* ignore */ }
}

function loadLocalVerifications() {
  try {
    const raw = localStorage.getItem(VERIF_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveLocalVerifications(map) {
  try { localStorage.setItem(VERIF_KEY, JSON.stringify(map)) } catch { /* ignore */ }
}

function loadLocalProfiles() {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILES_KEY)
    return raw ? { ...seedProfiles, ...JSON.parse(raw) } : { ...seedProfiles }
  } catch {
    return { ...seedProfiles }
  }
}

export function saveLocalProfileEntry(userId, profile) {
  if (!userId) return
  try {
    const all = loadLocalProfiles()
    all[userId] = { ...all[userId], ...profile, id: userId }
    localStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(all))
  } catch { /* ignore */ }
}

async function requireSupabaseUser() {
  if (!supabase) return null
  const { data, error } = await supabase.auth.getUser()
  if (error || !data?.user) {
    throw new Error('Authentication required')
  }
  return data.user
}

export async function fetchTrips() {
  if (!supabase) return loadLocalTrips()
  const { data, error } = await supabase
    .from('public_trips')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data.map(mapRowFromDb)
}

export async function fetchTripContact(tripId) {
  if (!supabase) {
    const found = loadLocalTrips().find(t => t.id === tripId)
    return found?.phone ? normalizeMoroccanPhone(found.phone) : ''
  }
  await requireSupabaseUser()
  const { data, error } = await supabase
    .from('trip_contacts')
    .select('phone')
    .eq('trip_id', tripId)
    .maybeSingle()
  if (error) throw error
  return data?.phone || ''
}

export async function createTrip(trip) {
  const normalizedPhone = normalizeMoroccanPhone(trip.phone)
  if (!supabase) {
    return { ...trip, phone: normalizedPhone, id: Date.now() }
  }
  const user = await requireSupabaseUser()
  const { data, error } = await supabase
    .from('trips')
    .insert([mapTripToDb(trip, user.id)])
    .select()
    .single()
  if (error) throw error

  const { error: contactErr } = await supabase
    .from('trip_contacts')
    .insert([{ trip_id: data.id, user_id: user.id, phone: normalizedPhone }])
  if (contactErr) throw contactErr

  return mapRowFromDb(data)
}

export async function updateTrip(id, patch) {
  if (!supabase) return { id, ...patch }
  const user = await requireSupabaseUser()
  const dbPatch = {}
  if (patch.from !== undefined) dbPatch.from_city = patch.from
  if (patch.to !== undefined) dbPatch.to_city = patch.to
  if (patch.date !== undefined) dbPatch.date = patch.date
  if (patch.time !== undefined) dbPatch.time = patch.time
  if (patch.seats !== undefined) dbPatch.seats = +patch.seats
  if (patch.price !== undefined) dbPatch.price = +patch.price
  if (patch.car !== undefined) dbPatch.car = patch.car
  if (patch.notes !== undefined) dbPatch.notes = patch.notes
  if (patch.status !== undefined) dbPatch.status = patch.status
  if (patch.name !== undefined) dbPatch.name = patch.name
  if (patch.avatar !== undefined) dbPatch.avatar = patch.avatar

  const { data, error } = await supabase
    .from('trips')
    .update(dbPatch)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error

  if (patch.phone !== undefined) {
    const normalizedPhone = normalizeMoroccanPhone(patch.phone)
    await supabase
      .from('trip_contacts')
      .upsert({ trip_id: id, user_id: user.id, phone: normalizedPhone })
  }
  return mapRowFromDb(data)
}

export async function deleteTrip(id) {
  if (!supabase) return
  await requireSupabaseUser()
  const { error } = await supabase.from('trips').delete().eq('id', id)
  if (error) throw error
}

export async function uploadAvatarToCloud(userId, dataUrl) {
  if (!supabase || !userId || !dataUrl.startsWith('data:image/')) return dataUrl
  const res = await fetch(dataUrl)
  const blob = await res.blob()
  const path = `${userId}/${Date.now()}.jpg`
  const { error } = await supabase.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' })
  if (error) return dataUrl
  const { data } = supabase.storage.from('avatars').getPublicUrl(path)
  return data.publicUrl
}

export async function fetchProfile(userId) {
  if (!userId) return null
  if (!supabase) {
    const all = loadLocalProfiles()
    const p = all[userId]
    if (!p) return null
    return {
      name: p.name || '',
      phone: p.phone || '',
      city: p.city || '',
      bio: p.bio || '',
      avatar: p.avatar || '',
      showCity: p.showCity ?? true,
      showBio: p.showBio ?? true,
      showTripHistory: p.showTripHistory ?? true,
      showPhoneOnProfile: p.showPhoneOnProfile ?? false,
    }
  }
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle()
  if (error || !data) return null
  return {
    name: data.name || '',
    phone: data.phone || '',
    city: data.city || '',
    bio: data.bio || '',
    avatar: data.avatar_url || '',
    showCity: data.show_city ?? true,
    showBio: data.show_bio ?? true,
    showTripHistory: data.show_trip_history ?? true,
    showPhoneOnProfile: data.show_phone_on_profile ?? false,
  }
}

export async function fetchPublicProfile(userId, { viewerAuthed = false } = {}) {
  if (!userId) return null
  if (!supabase) {
    const all = loadLocalProfiles()
    const p = all[userId] || {}
    const reviews = loadLocalReviews().filter(r => r.revieweeId === userId)
    const trips = loadLocalTrips().filter(t => t.userId === userId && t.status === 'completed')
    const avg = reviews.length
      ? Math.round((reviews.reduce((s, r) => s + Number(r.rating), 0) / reviews.length) * 10) / 10
      : 5.0
    const showCity = p.showCity ?? true
    const showBio = p.showBio ?? true
    const showTripHistory = p.showTripHistory ?? true
    const showPhoneOnProfile = p.showPhoneOnProfile ?? false
    return {
      id: userId,
      name: p.name || '',
      city: showCity ? (p.city || '') : '',
      bio: showBio ? (p.bio || '') : '',
      avatar: p.avatar || '',
      phone: viewerAuthed && showPhoneOnProfile ? (p.phone || '') : '',
      showCity,
      showBio,
      showTripHistory,
      showPhoneOnProfile,
      rating: avg,
      reviewsCount: reviews.length,
      completedTripsCount: trips.length,
      verified: Boolean(p.verified),
    }
  }
  const { data, error } = await supabase.rpc('get_public_profile', { p_user_id: userId })
  if (error || !data?.length) return null
  const row = data[0]
  return {
    id: row.id,
    name: row.name || '',
    city: row.city || '',
    bio: row.bio || '',
    avatar: row.avatar_url || '',
    phone: row.phone || '',
    showCity: row.show_city ?? true,
    showBio: row.show_bio ?? true,
    showTripHistory: row.show_trip_history ?? true,
    showPhoneOnProfile: row.show_phone_on_profile ?? false,
    rating: Number(row.rating ?? 5),
    reviewsCount: Number(row.reviews_count ?? 0),
    completedTripsCount: Number(row.completed_trips_count ?? 0),
    verified: Boolean(row.verified),
  }
}

export async function upsertProfile(userId, profile) {
  if (!userId) return
  if (!supabase) {
    saveLocalProfileEntry(userId, {
      name: profile.name || '',
      phone: profile.phone ? normalizeMoroccanPhone(profile.phone) : '',
      city: profile.city || '',
      bio: profile.bio || '',
      avatar: profile.avatar || '',
      showCity: profile.showCity ?? true,
      showBio: profile.showBio ?? true,
      showTripHistory: profile.showTripHistory ?? true,
      showPhoneOnProfile: profile.showPhoneOnProfile ?? false,
    })
    return
  }
  const user = await requireSupabaseUser()
  const { error } = await supabase.from('profiles').upsert({
    id: user.id,
    name: profile.name || '',
    phone: profile.phone ? normalizeMoroccanPhone(profile.phone) : '',
    city: profile.city || '',
    bio: profile.bio || '',
    avatar_url: profile.avatar || '',
    show_city: profile.showCity ?? true,
    show_bio: profile.showBio ?? true,
    show_trip_history: profile.showTripHistory ?? true,
    show_phone_on_profile: profile.showPhoneOnProfile ?? false,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}

export async function fetchReviews(userId) {
  if (!userId) return []
  if (!supabase) {
    return loadLocalReviews()
      .filter(r => r.revieweeId === userId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  }
  const { data, error } = await supabase
    .from('reviews')
    .select('*')
    .eq('reviewee_id', userId)
    .order('created_at', { ascending: false })
  if (error) return []
  return data.map(r => ({
    id: r.id,
    tripId: r.trip_id,
    reviewerId: r.reviewer_id,
    reviewerName: r.reviewer_name || 'User',
    revieweeId: r.reviewee_id,
    rating: Number(r.rating),
    comment: r.comment || '',
    createdAt: r.created_at,
  }))
}

export async function submitReview({ revieweeId, tripId = null, reviewerId, reviewerName, rating, comment }) {
  if (!revieweeId || !reviewerId || revieweeId === reviewerId) {
    throw new Error('Cannot review yourself')
  }
  if (!supabase) {
    const prev = loadLocalReviews()
    const created = {
      id: Date.now(),
      tripId,
      reviewerId,
      reviewerName: reviewerName || 'User',
      revieweeId,
      rating: Number(rating),
      comment: comment || '',
      createdAt: new Date().toISOString(),
    }
    saveLocalReviews([created, ...prev])
    return created
  }
  const user = await requireSupabaseUser()
  const { data, error } = await supabase
    .from('reviews')
    .insert([{
      trip_id: tripId,
      reviewer_id: user.id,
      reviewer_name: reviewerName || 'User',
      reviewee_id: revieweeId,
      rating: Number(rating),
      comment: comment || '',
    }])
    .select()
    .single()
  if (error) throw error
  return {
    id: data.id,
    tripId: data.trip_id,
    reviewerId: data.reviewer_id,
    reviewerName: data.reviewer_name,
    revieweeId: data.reviewee_id,
    rating: Number(data.rating),
    comment: data.comment || '',
    createdAt: data.created_at,
  }
}

export async function fetchVerificationStatus(userId) {
  if (!userId) return { verified: false, status: 'unverified' }
  if (!supabase) {
    const all = loadLocalVerifications()
    const req = all[userId]
    const prof = loadLocalProfiles()[userId]
    if (prof?.verified || req?.status === 'approved') return { verified: true, status: 'approved', ...req }
    if (req?.status === 'pending') return { verified: false, status: 'pending', ...req }
    if (req?.status === 'rejected') return { verified: false, status: 'rejected', ...req }
    return { verified: false, status: 'unverified' }
  }
  const [{ data: trust }, { data: reqs }] = await Promise.all([
    supabase.from('profile_trust').select('verified').eq('user_id', userId).maybeSingle(),
    supabase.from('verification_requests').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1),
  ])
  const latest = reqs?.[0]
  if (trust?.verified) return { verified: true, status: 'approved', ...(latest || {}) }
  return {
    verified: false,
    status: latest?.status || 'unverified',
    idType: latest?.id_type,
    documentRef: latest?.document_ref,
  }
}

export async function submitVerificationRequest({ userId, idType, documentRef, phone }) {
  const normalizedPhone = normalizeMoroccanPhone(phone)
  if (!supabase) {
    const all = loadLocalVerifications()
    const entry = {
      userId,
      idType,
      documentRef: documentRef.trim(),
      phone: normalizedPhone,
      status: 'pending',
      createdAt: new Date().toISOString(),
    }
    all[userId] = entry
    saveLocalVerifications(all)
    return entry
  }
  const user = await requireSupabaseUser()
  const { data, error } = await supabase
    .from('verification_requests')
    .insert([{
      user_id: user.id,
      id_type: idType,
      document_ref: documentRef.trim(),
      phone: normalizedPhone,
      status: 'pending',
    }])
    .select()
    .single()
  if (error) throw error
  return {
    userId: data.user_id,
    idType: data.id_type,
    documentRef: data.document_ref,
    phone: data.phone,
    status: data.status,
  }
}

export async function submitReport(report) {
  if (!supabase) {
    try {
      const prev = JSON.parse(localStorage.getItem(REPORTS_KEY) || '[]')
      localStorage.setItem(REPORTS_KEY, JSON.stringify([{ ...report, id: Date.now() }, ...prev]))
    } catch { /* ignore */ }
    return
  }
  const user = await requireSupabaseUser()
  const { error } = await supabase.from('reports').insert([{
    trip_id: report.tripId,
    reason: report.reason,
    details: report.details || '',
    reporter_id: user.id,
  }])
  if (error) throw error
}


const BOOKINGS_KEY = 'covoi_bookings_v1'
const CONVS_KEY = 'covoi_conversations_v1'
const MSGS_KEY = 'covoi_messages_v1'
const NOTIFS_KEY = 'covoi_notifications_v1'

function readJson(key, fallback = []) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)) } catch { /* ignore */ }
}

function pushLocalNotification({ userId, type, title, body, linkTripId = null }) {
  if (!userId) return
  const list = readJson(NOTIFS_KEY, [])
  list.unshift({
    id: Date.now() + Math.floor(Math.random() * 1000),
    userId,
    type,
    title,
    body,
    linkTripId,
    read: false,
    createdAt: new Date().toISOString(),
  })
  writeJson(NOTIFS_KEY, list.slice(0, 50))
}

export async function fetchBookingRequests(userId) {
  if (!userId) return []
  if (!supabase) {
    return readJson(BOOKINGS_KEY, [])
      .filter(b => b.requesterId === userId || b.tripOwnerId === userId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  }
  const { data, error } = await supabase
    .from('booking_requests')
    .select('*')
    .or(`requester_id.eq.${userId},trip_owner_id.eq.${userId}`)
    .order('created_at', { ascending: false })
  if (error) return []
  return data.map(b => ({
    id: b.id,
    tripId: b.trip_id,
    requesterId: b.requester_id,
    requesterName: b.requester_name,
    tripOwnerId: b.trip_owner_id,
    seats: b.seats,
    note: b.note || '',
    status: b.status,
    createdAt: b.created_at,
  }))
}

export async function createBookingRequest({ tripId, requesterId, requesterName, tripOwnerId, seats, note = '' }) {
  if (!requesterId || !tripOwnerId || requesterId === tripOwnerId) {
    throw new Error('Cannot book your own trip')
  }
  if (!supabase) {
    const prev = readJson(BOOKINGS_KEY, [])
    const entry = {
      id: Date.now(),
      tripId,
      requesterId,
      requesterName: requesterName || 'Traveler',
      tripOwnerId,
      seats: Number(seats) || 1,
      note,
      status: 'pending',
      createdAt: new Date().toISOString(),
    }
    writeJson(BOOKINGS_KEY, [entry, ...prev])
    pushLocalNotification({
      userId: tripOwnerId,
      type: 'booking_request',
      title: 'New booking request',
      body: `${entry.requesterName} requested ${entry.seats} seat(s).`,
      linkTripId: tripId,
    })
    return entry
  }
  const user = await requireSupabaseUser()
  const { data, error } = await supabase
    .from('booking_requests')
    .insert([{
      trip_id: tripId,
      requester_id: user.id,
      requester_name: requesterName || 'Traveler',
      trip_owner_id: tripOwnerId,
      seats: Number(seats) || 1,
      note,
      status: 'pending',
    }])
    .select()
    .single()
  if (error) throw error
  return {
    id: data.id,
    tripId: data.trip_id,
    requesterId: data.requester_id,
    requesterName: data.requester_name,
    tripOwnerId: data.trip_owner_id,
    seats: data.seats,
    note: data.note || '',
    status: data.status,
    createdAt: data.created_at,
  }
}

export async function updateBookingStatus(id, status) {
  if (!supabase) {
    const prev = readJson(BOOKINGS_KEY, [])
    let target = null
    const next = prev.map(b => {
      if (b.id !== id) return b
      target = { ...b, status }
      return target
    })
    writeJson(BOOKINGS_KEY, next)
    if (target && (status === 'accepted' || status === 'declined')) {
      pushLocalNotification({
        userId: target.requesterId,
        type: `booking_${status}`,
        title: `Booking ${status}`,
        body: `Your booking request was ${status}.`,
        linkTripId: target.tripId,
      })
    }
    return target
  }
  await requireSupabaseUser()
  const { data, error } = await supabase
    .from('booking_requests')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return {
    id: data.id,
    tripId: data.trip_id,
    requesterId: data.requester_id,
    requesterName: data.requester_name,
    tripOwnerId: data.trip_owner_id,
    seats: data.seats,
    note: data.note || '',
    status: data.status,
    createdAt: data.created_at,
  }
}

export async function fetchConversations(userId) {
  if (!userId) return []
  if (!supabase) {
    return readJson(CONVS_KEY, [])
      .filter(c => c.userA === userId || c.userB === userId)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  }
  const { data, error } = await supabase
    .from('conversations')
    .select('*')
    .or(`user_a.eq.${userId},user_b.eq.${userId}`)
    .order('updated_at', { ascending: false })
  if (error) return []
  return data.map(c => ({
    id: c.id,
    tripId: c.trip_id,
    userA: c.user_a,
    userAName: c.user_a_name,
    userB: c.user_b,
    userBName: c.user_b_name,
    lastMessage: c.last_message || '',
    updatedAt: c.updated_at,
  }))
}

export async function getOrCreateConversation({ tripId = null, userA, userAName, userB, userBName }) {
  if (!userA || !userB || userA === userB) throw new Error('Invalid conversation')
  if (!supabase) {
    const prev = readJson(CONVS_KEY, [])
    const existing = prev.find(c =>
      c.tripId === tripId &&
      ((c.userA === userA && c.userB === userB) || (c.userA === userB && c.userB === userA))
    )
    if (existing) return existing
    const created = {
      id: Date.now(),
      tripId,
      userA,
      userAName: userAName || 'Traveler',
      userB,
      userBName: userBName || 'Traveler',
      lastMessage: '',
      updatedAt: new Date().toISOString(),
    }
    writeJson(CONVS_KEY, [created, ...prev])
    return created
  }
  const user = await requireSupabaseUser()
  const { data: existing } = await supabase
    .from('conversations')
    .select('*')
    .or(`and(user_a.eq.${userA},user_b.eq.${userB}),and(user_a.eq.${userB},user_b.eq.${userA})`)
    .limit(1)
  if (existing?.length) {
    const c = existing[0]
    return {
      id: c.id,
      tripId: c.trip_id,
      userA: c.user_a,
      userAName: c.user_a_name,
      userB: c.user_b,
      userBName: c.user_b_name,
      lastMessage: c.last_message || '',
      updatedAt: c.updated_at,
    }
  }
  const { data, error } = await supabase
    .from('conversations')
    .insert([{
      trip_id: tripId,
      user_a: user.id,
      user_a_name: userAName || 'Traveler',
      user_b: userB,
      user_b_name: userBName || 'Traveler',
    }])
    .select()
    .single()
  if (error) throw error
  return {
    id: data.id,
    tripId: data.trip_id,
    userA: data.user_a,
    userAName: data.user_a_name,
    userB: data.user_b,
    userBName: data.user_b_name,
    lastMessage: data.last_message || '',
    updatedAt: data.updated_at,
  }
}

export async function fetchMessages(conversationId) {
  if (!conversationId) return []
  if (!supabase) {
    return readJson(MSGS_KEY, [])
      .filter(m => m.conversationId === conversationId)
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
  }
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
  if (error) return []
  return data.map(m => ({
    id: m.id,
    conversationId: m.conversation_id,
    senderId: m.sender_id,
    senderName: m.sender_name,
    body: m.body,
    createdAt: m.created_at,
  }))
}

export async function sendMessage({ conversationId, senderId, senderName, body }) {
  const clean = String(body || '').trim()
  if (!clean) throw new Error('Empty message')
  if (!supabase) {
    const prevMsgs = readJson(MSGS_KEY, [])
    const created = {
      id: Date.now(),
      conversationId,
      senderId,
      senderName: senderName || 'Traveler',
      body: clean,
      createdAt: new Date().toISOString(),
    }
    writeJson(MSGS_KEY, [...prevMsgs, created])
    const prevConvs = readJson(CONVS_KEY, [])
    let recipientId = null
    let tripId = null
    writeJson(CONVS_KEY, prevConvs.map(c => {
      if (c.id !== conversationId) return c
      recipientId = c.userA === senderId ? c.userB : c.userA
      tripId = c.tripId
      return { ...c, lastMessage: clean.slice(0, 120), updatedAt: created.createdAt }
    }))
    if (recipientId) {
      pushLocalNotification({
        userId: recipientId,
        type: 'new_message',
        title: `New message from ${created.senderName}`,
        body: clean.slice(0, 100),
        linkTripId: tripId,
      })
    }
    return created
  }
  const user = await requireSupabaseUser()
  const { data, error } = await supabase
    .from('messages')
    .insert([{
      conversation_id: conversationId,
      sender_id: user.id,
      sender_name: senderName || 'Traveler',
      body: clean,
    }])
    .select()
    .single()
  if (error) throw error
  return {
    id: data.id,
    conversationId: data.conversation_id,
    senderId: data.sender_id,
    senderName: data.sender_name,
    body: data.body,
    createdAt: data.created_at,
  }
}

export async function fetchNotifications(userId) {
  if (!userId) return []
  if (!supabase) {
    return readJson(NOTIFS_KEY, [])
      .filter(n => n.userId === userId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  }
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(30)
  if (error) return []
  return data.map(n => ({
    id: n.id,
    userId: n.user_id,
    type: n.type,
    title: n.title,
    body: n.body || '',
    linkTripId: n.link_trip_id,
    read: Boolean(n.read),
    createdAt: n.created_at,
  }))
}

export async function markAllNotificationsRead(userId) {
  if (!userId) return
  if (!supabase) {
    const prev = readJson(NOTIFS_KEY, [])
    writeJson(NOTIFS_KEY, prev.map(n => (n.userId === userId ? { ...n, read: true } : n)))
    return
  }
  await supabase.from('notifications').update({ read: true }).eq('user_id', userId).eq('read', false)
}
