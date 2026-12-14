import { AVATAR_PRESETS } from './avatars.jsx'

// Demo data. Used when Supabase env vars are not set.
export const seed = [
  { id:1, userId:'demo-youssef', type:'offer', from:'Safi', to:'Marrakech', date:'2026-12-20', time:'08:30', seats:3, price:60, car:'Dacia Logan · White', notes:'AC on, leaving near Marjane. 1 medium bag.', status:'open', name:'Youssef', phone:'212600000001', avatar: AVATAR_PRESETS[0], rating:4.9, tripsCount:18, verified:true },
  { id:2, userId:'demo-salma', type:'offer', from:'Casablanca', to:'Marrakech', date:'2026-12-20', time:'14:00', seats:2, price:90, car:'Renault Clio · Silver', notes:'Highway A3, pickup at Casa Voyageurs.', status:'open', name:'Salma', phone:'212600000002', avatar: AVATAR_PRESETS[1], rating:5.0, tripsCount:24, verified:true },
  { id:3, userId:'demo-karim', type:'offer', from:'Rabat', to:'Tangier', date:'2026-12-21', time:'09:15', seats:4, price:70, car:'Peugeot 208 · Blue', notes:'Direct via Kenitra, music & good vibes.', status:'open', name:'Karim', phone:'212600000003', avatar: AVATAR_PRESETS[2], rating:4.8, tripsCount:11, verified:true },
  { id:4, userId:'demo-aymen', type:'demand', from:'Safi', to:'Casablanca', date:'2026-12-22', time:'10:00', seats:1, price:80, car:'', notes:'Flexible ±1h, carrying a backpack.', status:'open', name:'Aymen', phone:'212600000004', avatar: AVATAR_PRESETS[3], rating:4.9, tripsCount:7, verified:false },
  { id:5, userId:'demo-imane', type:'demand', from:'Agadir', to:'Essaouira', date:'2026-12-23', time:'16:00', seats:2, price:50, car:'', notes:'2 friends heading to Essaouira center.', status:'open', name:'Imane', phone:'212600000005', avatar: AVATAR_PRESETS[4], rating:5.0, tripsCount:12, verified:true }
]
