"use client"

import * as React from "react"

export type DashboardSection =
  | "onboarding"
  | "overview"
  | "agents"
  | "chat"
  | "skills"
  | "github"
  | "deployments"
  | "issues"
  | "automations"
  | "integrations"
  | "activity"
  | "settings"

interface DashboardContextValue {
  activeSection: DashboardSection
  setActiveSection: (section: DashboardSection) => void
  hasCompletedOnboarding: boolean
  setHasCompletedOnboarding: (completed: boolean) => void
  commandOpen: boolean
  setCommandOpen: (open: boolean) => void
}

const DashboardContext = React.createContext<DashboardContextValue | null>(null)

export function useDashboard() {
  const context = React.useContext(DashboardContext)
  if (!context) {
    throw new Error("useDashboard must be used within a DashboardProvider")
  }
  return context
}

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const [activeSection, setActiveSection] = React.useState<DashboardSection>("onboarding")
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = React.useState(false)
  const [commandOpen, setCommandOpen] = React.useState(false)

  React.useEffect(() => {
    if (hasCompletedOnboarding && activeSection === "onboarding") {
      setActiveSection("overview")
    }
  }, [hasCompletedOnboarding, activeSection])

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setCommandOpen((prev) => !prev)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  return (
    <DashboardContext.Provider
      value={{
        activeSection,
        setActiveSection,
        hasCompletedOnboarding,
        setHasCompletedOnboarding,
        commandOpen,
        setCommandOpen,
      }}
    >
      {children}
    </DashboardContext.Provider>
  )
}
