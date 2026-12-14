import { useState } from 'react'

const svgUri = body =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">${body}</svg>`
  )}`

export const AVATAR_PRESETS = [
  svgUri(`<rect width="80" height="80" fill="#1b4d3a"/><circle cx="40" cy="31" r="14" fill="#f3c69f"/><path d="M16 74c2-15 12-23 24-23s22 8 24 23" fill="#f47b0b"/><path d="M26 28c2-10 26-12 28 0-4-5-24-5-28 0z" fill="#2a2a24"/>`),
  svgUri(`<rect width="80" height="80" fill="#f47b0b"/><circle cx="40" cy="32" r="14" fill="#fde0c6"/><path d="M16 74c2-15 12-23 24-23s22 8 24 23" fill="#1b4d3a"/><path d="M23 33c0-13 34-13 34 0 0 8-3 14-6 16V36c0-7-22-7-22 0v13c-3-2-6-8-6-16z" fill="#3b2618"/>`),
  svgUri(`<rect width="80" height="80" fill="#2d6a4f"/><circle cx="40" cy="31" r="14" fill="#eab892"/><path d="M16 74c2-15 12-23 24-23s22 8 24 23" fill="#fdf3e2"/><rect x="27" y="16" width="26" height="8" rx="4" fill="#c94b1e"/><circle cx="35" cy="31" r="2" fill="#2a2a24"/><circle cx="45" cy="31" r="2" fill="#2a2a24"/>`),
  svgUri(`<rect width="80" height="80" fill="#d95d39"/><circle cx="40" cy="31" r="14" fill="#f6cba8"/><path d="M16 74c2-15 12-23 24-23s22 8 24 23" fill="#264653"/><path d="M25 27c3-12 27-12 30 0-7-3-23-3-30 0z" fill="#1d1a16"/><path d="M35 37q5 4 10 0" stroke="#9e5a42" stroke-width="2" fill="none" stroke-linecap="round"/>`),
  svgUri(`<rect width="80" height="80" fill="#264653"/><circle cx="40" cy="32" r="14" fill="#f1c29d"/><path d="M16 74c2-15 12-23 24-23s22 8 24 23" fill="#e9c46a"/><path d="M24 30c1-13 31-13 32 0v12c-4-4-6-10-16-10s-12 6-16 10z" fill="#4a2c1d"/>`),
  svgUri(`<rect width="80" height="80" fill="#e76f51"/><circle cx="40" cy="31" r="14" fill="#f9d5b7"/><path d="M16 74c2-15 12-23 24-23s22 8 24 23" fill="#1b4d3a"/><circle cx="40" cy="18" r="7" fill="#2a2a24"/><path d="M27 28c4-9 22-9 26 0" fill="#2a2a24"/>`),
]

const PALETTE = ['#1b4d3a', '#f47b0b', '#d95d39', '#264653', '#2d6a4f', '#b5541b']

function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return parts.length === 1
    ? parts[0].slice(0, 2).toUpperCase()
    : (parts[0][0] + parts[1][0]).toUpperCase()
}

function pickColor(name = '') {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0
  return PALETTE[Math.abs(h) % PALETTE.length]
}

export function Avatar({ src, name, size = 'md', ring }) {
  const [broken, setBroken] = useState(false)
  const cls = `pfp pfp-${size}${ring ? ` pfp-ring-${ring}` : ''}`
  if (src && !broken) {
    return <img className={cls} src={src} alt={name || 'Avatar'} onError={() => setBroken(true)} />
  }
  return (
    <span className={`${cls} pfp-init`} style={{ background: pickColor(name) }} aria-hidden={!name}>
      {initials(name)}
    </span>
  )
}

export function resizeAvatarFile(file, max = 160) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Invalid image'))
      img.onload = () => {
        const side = Math.min(img.width, img.height)
        const sx = (img.width - side) / 2
        const sy = (img.height - side) / 2
        const canvas = document.createElement('canvas')
        canvas.width = max
        canvas.height = max
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, sx, sy, side, side, 0, 0, max, max)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}
