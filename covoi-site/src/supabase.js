import { createClient } from '@supabase/supabase-js'
import { seed } from './data.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(url && key && !url.includes('your-project'))
export const supabase = isSupabaseConfigured ? createClient(url, key) : null

const TRIPS_KEY = 'covoi_trips_v2'
const REPORTS_KEY = 'covoi_reports'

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
    phone: r.phone,
    avatar: r.avatar || '',
    rating: Number(r.rating || 5),
    tripsCount: r.trips_count || 0,
    verified: Boolean(r.verified),
  }
}

function mapTripToDb(t) {
  return {
    user_id: t.userId || null,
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
    phone: normalizeMoroccanPhone(t.phone),
    avatar: t.avatar || '',
    rating: t.rating ?? 5.0,
    trips_count: t.tripsCount ?? 0,
    verified: Boolean(t.verified),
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

export async function fetchTrips() {
  if (!supabase) return loadLocalTrips()
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data.map(mapRowFromDb)
}

export async function createTrip(trip) {
  const normalized = { ...trip, phone: normalizeMoroccanPhone(trip.phone) }
  if (!supabase) {
    return { ...normalized, id: Date.now() }
  }
  const { data, error } = await supabase
    .from('trips')
    .insert([mapTripToDb(normalized)])
    .select()
    .single()
  if (error) throw error
  return mapRowFromDb(data)
}

export async function updateTrip(id, patch) {
  if (!supabase) return { id, ...patch }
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
  if (patch.phone !== undefined) dbPatch.phone = normalizeMoroccanPhone(patch.phone)
  if (patch.avatar !== undefined) dbPatch.avatar = patch.avatar

  const { data, error } = await supabase
    .from('trips')
    .update(dbPatch)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return mapRowFromDb(data)
}

export async function deleteTrip(id) {
  if (!supabase) return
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
  if (!supabase || !userId) return null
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
  }
}

export async function upsertProfile(userId, profile) {
  if (!supabase || !userId) return
  const { error } = await supabase.from('profiles').upsert({
    id: userId,
    name: profile.name || '',
    phone: profile.phone ? normalizeMoroccanPhone(profile.phone) : '',
    city: profile.city || '',
    bio: profile.bio || '',
    avatar_url: profile.avatar || '',
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}

export async function submitReport(report) {
  if (!supabase) {
    try {
      const prev = JSON.parse(localStorage.getItem(REPORTS_KEY) || '[]')
      localStorage.setItem(REPORTS_KEY, JSON.stringify([{ ...report, id: Date.now() }, ...prev]))
    } catch { /* ignore */ }
    return
  }
  const { error } = await supabase.from('reports').insert([{
    trip_id: report.tripId,
    reason: report.reason,
    details: report.details || '',
    reporter_id: report.reporterId || null,
  }])
  if (error) throw error
}
