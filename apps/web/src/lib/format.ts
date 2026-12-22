const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31536000000],
  ['month', 2592000000],
  ['week', 604800000],
  ['day', 86400000],
  ['hour', 3600000],
  ['minute', 60000],
  ['second', 1000],
]

export function relativeTime(value: string) {
  const diff = new Date(value).getTime() - Date.now()
  for (const [unit, ms] of units) {
    if (Math.abs(diff) >= ms || unit === 'second') {
      return relative.format(Math.round(diff / ms), unit)
    }
  }
  return 'just now'
}

export function fullDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

export function ownerName(owner: {
  displayName: string | null
  email: string | null
}) {
  return owner.displayName || owner.email || 'Unknown owner'
}

export function roleLabel(role: 'OWNER' | 'EDITOR' | 'VIEWER') {
  if (role === 'OWNER') return 'Owner'
  return role === 'EDITOR' ? 'Can edit' : 'View only'
}
