import type { NamedSchedule, ResolvedSiteRule, SiteRule, StrictSchedule, Weekday } from './types'

type TemporaryRule = Pick<SiteRule, 'temporaryBlockUntil'>
type TemporaryUnblockRule = Pick<SiteRule, 'temporaryUnblockUntil'>

const JAVASCRIPT_DAY_TO_WEEKDAY: readonly Weekday[] = [
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
]

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
}

export const DEFAULT_SCHEDULE: StrictSchedule = {
  weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'],
  startHour: 9,
  endHour: 17,
}

export function getWeekdayForDate(date: Date): Weekday {
  return JAVASCRIPT_DAY_TO_WEEKDAY[date.getDay()]
}

export function getPreviousWeekday(weekday: Weekday): Weekday {
  const index = JAVASCRIPT_DAY_TO_WEEKDAY.indexOf(weekday)

  return JAVASCRIPT_DAY_TO_WEEKDAY[(index + 6) % JAVASCRIPT_DAY_TO_WEEKDAY.length]
}

export function isScheduleActive(schedule: StrictSchedule, at = new Date()): boolean {
  if (schedule.weekdays.length === 0) {
    return false
  }

  const currentWeekday = getWeekdayForDate(at)
  const currentHour = at.getHours()
  const activeDays = new Set(schedule.weekdays)

  if (schedule.startHour === schedule.endHour) {
    return activeDays.has(currentWeekday)
  }

  if (schedule.startHour < schedule.endHour) {
    return (
      activeDays.has(currentWeekday) &&
      currentHour >= schedule.startHour &&
      currentHour < schedule.endHour
    )
  }

  return (
    (activeDays.has(currentWeekday) && currentHour >= schedule.startHour) ||
    (activeDays.has(getPreviousWeekday(currentWeekday)) && currentHour < schedule.endHour)
  )
}

export function isSiteRuleBlockingNow(rule: ResolvedSiteRule, at = new Date()): boolean {
  if (rule.blockingMode === 'always') {
    return true
  }

  if (rule.blockingMode === 'temporary') {
    return isTemporaryBlockActive(rule, at)
  }

  if (isTemporaryUnblockActive(rule, at)) {
    return false
  }

  return rule.schedules.some((schedule) => isScheduleActive(schedule, at))
}

function getNextHourBoundary(at: Date): Date {
  const nextBoundary = new Date(at)

  nextBoundary.setMinutes(0, 0, 0)
  nextBoundary.setHours(nextBoundary.getHours() + 1)

  return nextBoundary
}

export function getNextScheduleTransition(schedule: StrictSchedule, at = new Date()): Date | null {
  if (schedule.weekdays.length === 0) {
    return null
  }

  const boundary = getNextHourBoundary(at)
  const horizon = boundary.getTime() + 8 * 24 * 60 * 60 * 1000

  for (let timestamp = boundary.getTime(); timestamp <= horizon; timestamp += 60 * 60 * 1000) {
    const currentBoundary = new Date(timestamp)

    if (
      isScheduleActive(schedule, new Date(currentBoundary.getTime() - 1)) !==
      isScheduleActive(schedule, currentBoundary)
    ) {
      return currentBoundary
    }
  }

  return null
}

export function getActiveSchedules(rule: ResolvedSiteRule, at = new Date()): NamedSchedule[] {
  if (rule.blockingMode !== 'scheduled') {
    return []
  }

  return rule.schedules.filter((schedule) => isScheduleActive(schedule, at))
}

export function formatHourLabel(hour: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM'
  const normalized = hour % 12 === 0 ? 12 : hour % 12

  return `${normalized}:00 ${suffix}`
}

export function getTemporaryBlockRemainingMs(rule: TemporaryRule, at = new Date()): number | null {
  if (typeof rule.temporaryBlockUntil !== 'string') {
    return null
  }

  const endTimestamp = new Date(rule.temporaryBlockUntil).getTime()

  if (Number.isNaN(endTimestamp)) {
    return 0
  }

  return Math.max(0, endTimestamp - at.getTime())
}

export function getTemporaryUnblockRemainingMs(rule: TemporaryUnblockRule, at = new Date()): number | null {
  if (typeof rule.temporaryUnblockUntil !== 'string') {
    return null
  }

  const endTimestamp = new Date(rule.temporaryUnblockUntil).getTime()

  if (Number.isNaN(endTimestamp)) {
    return 0
  }

  return Math.max(0, endTimestamp - at.getTime())
}

export function getNextRuleTransition(rule: ResolvedSiteRule, at = new Date()): Date | null {
  if (rule.blockingMode === 'always') {
    return null
  }

  if (rule.blockingMode === 'temporary') {
    if (typeof rule.temporaryBlockUntil !== 'string') {
      return null
    }

    const endTimestamp = new Date(rule.temporaryBlockUntil)

    return Number.isNaN(endTimestamp.getTime()) || endTimestamp.getTime() <= at.getTime()
      ? null
      : endTimestamp
  }

  const nextTransitions = rule.schedules
    .map((schedule) => getNextScheduleTransition(schedule, at))
    .filter((transition): transition is Date => transition !== null)

  const temporaryUnblockRemainingMs = getTemporaryUnblockRemainingMs(rule, at)

  if (temporaryUnblockRemainingMs !== null && temporaryUnblockRemainingMs > 0) {
    nextTransitions.push(new Date(at.getTime() + temporaryUnblockRemainingMs))
  }

  if (nextTransitions.length === 0) {
    return null
  }

  return new Date(Math.min(...nextTransitions.map((transition) => transition.getTime())))
}

export function clearExpiredTemporaryBlock(rule: SiteRule, at = new Date()): SiteRule {
  if (rule.temporaryBlockUntil === null) {
    return rule
  }

  if (getTemporaryBlockRemainingMs(rule, at) !== 0) {
    return rule
  }

  return {
    ...rule,
    temporaryBlockUntil: null,
    updatedAt: at.toISOString(),
  }
}

export function isTemporaryBlockActive(rule: TemporaryRule, at = new Date()): boolean {
  const remainingMs = getTemporaryBlockRemainingMs(rule, at)

  return Boolean(remainingMs !== null && remainingMs > 0)
}

export function clearExpiredTemporaryUnblock(rule: SiteRule, at = new Date()): SiteRule {
  if (rule.temporaryUnblockUntil === null) {
    return rule
  }

  if (getTemporaryUnblockRemainingMs(rule, at) !== 0) {
    return rule
  }

  return {
    ...rule,
    temporaryUnblockUntil: null,
    updatedAt: at.toISOString(),
  }
}

export function clearExpiredTemporaryOverrides(siteRules: SiteRule[], at = new Date()): SiteRule[] {
  return siteRules.map((rule) =>
    clearExpiredTemporaryUnblock(clearExpiredTemporaryBlock(rule, at), at),
  )
}

export function isTemporaryUnblockActive(rule: TemporaryUnblockRule, at = new Date()): boolean {
  const remainingMs = getTemporaryUnblockRemainingMs(rule, at)

  return Boolean(remainingMs !== null && remainingMs > 0)
}

export function formatCountdownDuration(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }

  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function formatWeekdaySummary(weekdays: Weekday[]): string {
  if (weekdays.length === 0) {
    return 'No days'
  }

  const weekdaySet = new Set(weekdays)
  const weekdaysOnly = ['mon', 'tue', 'wed', 'thu', 'fri'] as const

  if (weekdaySet.size === 7) {
    return 'Every day'
  }

  if (weekdaysOnly.every((weekday) => weekdaySet.has(weekday)) && weekdaySet.size === 5) {
    return 'Mon-Fri'
  }

  return weekdays.map((weekday) => WEEKDAY_LABELS[weekday]).join(', ')
}

export function formatScheduleSummary(schedule: StrictSchedule): string {
  if (schedule.startHour === schedule.endHour) {
    return `${formatWeekdaySummary(schedule.weekdays)} • All day`
  }

  return `${formatWeekdaySummary(schedule.weekdays)} • ${formatHourLabel(schedule.startHour)}–${formatHourLabel(schedule.endHour)}`
}
