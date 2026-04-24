import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { normalizeDomainInput } from '../shared/domains'
import { clearExpiredTemporaryOverrides } from '../shared/schedule'
import {
  createSiteRule,
  getExtensionData,
  saveExtensionData,
  watchExtensionData,
} from '../shared/storage'
import type { ExtensionData, NamedSchedule, SiteRule } from '../shared/types'

import { HomeScreen } from './components/HomeScreen'
import { PopupSponsorSupport } from './components/PopupSponsorSupport'
import { SiteSettingsPanel } from './components/SiteSettingsPanel'

function pruneUnusedSchedules(siteRules: SiteRule[], schedules: NamedSchedule[]): NamedSchedule[] {
  const usedScheduleIds = new Set(siteRules.flatMap((siteRule) => siteRule.scheduleIds))
  return schedules.filter((schedule) => usedScheduleIds.has(schedule.id))
}

function sortSiteRules(siteRules: SiteRule[]): SiteRule[] {
  return [...siteRules].sort((left, right) => left.createdAt.localeCompare(right.createdAt))
}

function sortSchedules(schedules: NamedSchedule[]): NamedSchedule[] {
  return [...schedules].sort((left, right) => left.name.localeCompare(right.name))
}

function normalizeExtensionData(extensionData: ExtensionData): ExtensionData {
  return {
    siteRules: sortSiteRules(extensionData.siteRules),
    schedules: sortSchedules(extensionData.schedules),
  }
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong while saving changes.'
}

function siteRulesChanged(left: SiteRule[], right: SiteRule[]): boolean {
  if (left.length !== right.length) {
    return true
  }

  // The timer path only needs to know whether temporary override fields changed.
  return left.some((rule, index) => {
    const nextRule = right[index]

    return (
      !nextRule ||
      rule.id !== nextRule.id ||
      rule.temporaryBlockUntil !== nextRule.temporaryBlockUntil ||
      rule.temporaryUnblockUntil !== nextRule.temporaryUnblockUntil
    )
  })
}

export default function App() {
  const [extensionData, setExtensionData] = useState<ExtensionData>({ siteRules: [], schedules: [] })
  const [selectedSiteRuleId, setSelectedSiteRuleId] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [currentTime, setCurrentTime] = useState(() => new Date())
  // Keep a deferred write for expired temporary overrides so the popup does not save every second.
  const pendingExpiredOverrideDataRef = useRef<ExtensionData | null>(null)

  const schedules = extensionData.schedules
  const siteRules = useMemo(() => {
    const normalizedSiteRules = clearExpiredTemporaryOverrides(extensionData.siteRules, currentTime)

    // Show expired overrides as cleared immediately, then persist that cleanup when leaving the view.
    return siteRulesChanged(extensionData.siteRules, normalizedSiteRules)
      ? sortSiteRules(normalizedSiteRules)
      : extensionData.siteRules
  }, [currentTime, extensionData.siteRules])
  const selectedSiteRule = useMemo(
    () => siteRules.find((siteRule) => siteRule.id === selectedSiteRuleId) ?? null,
    [selectedSiteRuleId, siteRules],
  )
  const hasPendingExpiredOverrideSave = siteRulesChanged(extensionData.siteRules, siteRules)

  useEffect(() => {
    pendingExpiredOverrideDataRef.current = hasPendingExpiredOverrideSave
      ? { siteRules, schedules }
      : null
  }, [hasPendingExpiredOverrideSave, schedules, siteRules])

  useEffect(() => {
    let cancelled = false
    let unsubscribe: (() => void) | null = null

    async function loadExtensionData(): Promise<void> {
      try {
        unsubscribe = watchExtensionData((nextExtensionData) => {
          if (!cancelled) {
            pendingExpiredOverrideDataRef.current = null
            setExtensionData(normalizeExtensionData(nextExtensionData))
          }
        })

        const storedExtensionData = await getExtensionData()

        if (!cancelled) {
          pendingExpiredOverrideDataRef.current = null
          setExtensionData(normalizeExtensionData(storedExtensionData))
          setErrorMessage(null)
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(getErrorMessage(error))
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    void loadExtensionData()

    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [])

  useEffect(() => {
    const hasTemporaryOverrides = siteRules.some(
      (siteRule) =>
        siteRule.temporaryBlockUntil !== null || siteRule.temporaryUnblockUntil !== null,
    )

    if (!hasTemporaryOverrides) {
      return
    }

    const intervalId = window.setInterval(() => {
      setCurrentTime(new Date())
    }, 1000)

    return () => {
      window.clearInterval(intervalId)
    }
  }, [siteRules])

  const flushPendingExpiredOverrides = useCallback(async (): Promise<void> => {
    const pendingExtensionData = pendingExpiredOverrideDataRef.current

    if (!pendingExtensionData) {
      return
    }

    pendingExpiredOverrideDataRef.current = null

    try {
      setExtensionData(pendingExtensionData)
      await saveExtensionData(pendingExtensionData)
    } catch (error) {
      pendingExpiredOverrideDataRef.current = pendingExtensionData
      throw error
    }
  }, [])

  useEffect(() => {
    function persistPendingExpiredOverrides(): void {
      void flushPendingExpiredOverrides().catch((error) => {
        setErrorMessage(getErrorMessage(error))
      })
    }

    // Flush deferred cleanup when the popup is being hidden or torn down.
    function handleVisibilityChange(): void {
      if (document.visibilityState === 'hidden') {
        persistPendingExpiredOverrides()
      }
    }

    function handlePageHide(): void {
      persistPendingExpiredOverrides()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', handlePageHide)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', handlePageHide)
      persistPendingExpiredOverrides()
    }
  }, [flushPendingExpiredOverrides])

  function handleViewChange(nextSiteRuleId: string | null): void {
    if (selectedSiteRuleId !== nextSiteRuleId) {
      void flushPendingExpiredOverrides().catch((error) => {
        setErrorMessage(getErrorMessage(error))
      })
    }

    setSelectedSiteRuleId(nextSiteRuleId)
  }

  async function persistExtensionData(nextExtensionData: ExtensionData): Promise<void> {
    const normalized = normalizeExtensionData(nextExtensionData)
    pendingExpiredOverrideDataRef.current = null
    setExtensionData(normalized)
    await saveExtensionData(normalized)
  }

  async function addWebsite(rawInput: string): Promise<void> {
    try {
      const normalizedDomain = normalizeDomainInput(rawInput)
      const existingSiteRule = siteRules.find((siteRule) => siteRule.domain === normalizedDomain)

      if (existingSiteRule) {
        setErrorMessage(null)
        handleViewChange(existingSiteRule.id)
        return
      }

      const nextSiteRule = createSiteRule(normalizedDomain)
      await persistExtensionData({
        siteRules: [...siteRules, nextSiteRule],
        schedules,
      })
      handleViewChange(nextSiteRule.id)
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    }
  }

  async function handleUpdateSiteRule(nextSiteRule: SiteRule): Promise<void> {
    try {
      await persistExtensionData({
        siteRules: siteRules.map((siteRule) => (siteRule.id === nextSiteRule.id ? nextSiteRule : siteRule)),
        schedules,
      })
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    }
  }

  async function handleTemporaryUnblockSiteRule(siteRuleId: string): Promise<void> {
    const siteRule = siteRules.find((candidate) => candidate.id === siteRuleId)

    if (!siteRule || siteRule.blockingMode !== 'scheduled') {
      return
    }

    const now = new Date()

    try {
      await persistExtensionData({
        siteRules: siteRules.map((candidate) =>
          candidate.id === siteRuleId
            ? {
                ...candidate,
                temporaryBlockUntil: null,
                temporaryUnblockUntil: new Date(now.getTime() + 5 * 60 * 1000).toISOString(),
                updatedAt: now.toISOString(),
              }
            : candidate,
        ),
        schedules,
      })
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
      throw error
    }
  }

  async function handleUpdateSchedules(nextSchedules: NamedSchedule[]): Promise<void> {
    try {
      const validIds = new Set(nextSchedules.map((schedule) => schedule.id))
      const nextSiteRules = siteRules.map((siteRule) => ({
        ...siteRule,
        scheduleIds: siteRule.scheduleIds.filter((scheduleId) => validIds.has(scheduleId)),
      }))

      await persistExtensionData({
        siteRules: nextSiteRules,
        schedules: nextSchedules,
      })
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    }
  }

  async function handleCreateSchedule(nextSchedule: NamedSchedule, siteRuleId: string): Promise<void> {
    try {
      await persistExtensionData({
        siteRules: siteRules.map((siteRule) =>
          siteRule.id === siteRuleId
            ? { ...siteRule, scheduleIds: [...siteRule.scheduleIds, nextSchedule.id] }
            : siteRule,
        ),
        schedules: [...schedules, nextSchedule],
      })
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    }
  }

  async function handleAttachSchedule(siteRuleId: string, scheduleId: string): Promise<void> {
    try {
      await persistExtensionData({
        siteRules: siteRules.map((siteRule) =>
          siteRule.id === siteRuleId && !siteRule.scheduleIds.includes(scheduleId)
            ? { ...siteRule, scheduleIds: [...siteRule.scheduleIds, scheduleId] }
            : siteRule,
        ),
        schedules,
      })
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    }
  }

  async function handleDetachSchedule(siteRuleId: string, scheduleId: string): Promise<void> {
    try {
      const nextSiteRules = siteRules.map((siteRule) =>
        siteRule.id === siteRuleId
          ? { ...siteRule, scheduleIds: siteRule.scheduleIds.filter((value) => value !== scheduleId) }
          : siteRule,
      )

      await persistExtensionData({
        siteRules: nextSiteRules,
        schedules: pruneUnusedSchedules(nextSiteRules, schedules),
      })
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    }
  }

  async function handleRemoveSiteRule(siteRuleId: string): Promise<void> {
    try {
      const nextSiteRules = siteRules.filter((siteRule) => siteRule.id !== siteRuleId)

      await persistExtensionData({
        siteRules: nextSiteRules,
        schedules: pruneUnusedSchedules(nextSiteRules, schedules),
      })

      if (selectedSiteRuleId === siteRuleId) {
        handleViewChange(null)
      }

      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    }
  }

  return (
    <div className="relative h-[560px] w-[420px] overflow-hidden bg-background text-foreground">
      {selectedSiteRule ? (
        <SiteSettingsPanel
          now={currentTime}
          rule={selectedSiteRule}
          schedules={schedules}
          siteRules={siteRules}
          errorMessage={errorMessage}
          onClose={() => handleViewChange(null)}
          onChange={(nextSiteRule) => {
            void handleUpdateSiteRule(nextSiteRule)
          }}
          onAttachSchedule={(siteRuleId: string, scheduleId: string) => {
            void handleAttachSchedule(siteRuleId, scheduleId)
          }}
          onCreateSchedule={(nextSchedule, siteRuleId) => {
            void handleCreateSchedule(nextSchedule, siteRuleId)
          }}
          onDetachSchedule={(siteRuleId: string, scheduleId: string) => {
            void handleDetachSchedule(siteRuleId, scheduleId)
          }}
          onSchedulesChange={(nextSchedules) => {
            void handleUpdateSchedules(nextSchedules)
          }}
        />
      ) : (
        <HomeScreen
          now={currentTime}
          siteRules={siteRules}
          schedules={schedules}
          isLoading={isLoading}
          errorMessage={errorMessage}
          onClearError={() => setErrorMessage(null)}
          onAddWebsite={addWebsite}
          onEditSiteRule={handleViewChange}
          onRemoveSiteRule={(siteRuleId) => {
            void handleRemoveSiteRule(siteRuleId)
          }}
          onTemporaryUnblockSiteRule={handleTemporaryUnblockSiteRule}
        />
      )}
      <PopupSponsorSupport />
    </div>
  )
}
