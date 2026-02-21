"use client"

import { DashboardProvider, useDashboard } from "@/lib/dashboard-context"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { SiteHeader } from "@/components/site-header"
import { CommandPalette } from "@/components/command-palette"
import { OnboardingFlow } from "@/components/onboarding-flow"
import { OverviewSection } from "@/components/sections/overview-section"
import { AgentsSection } from "@/components/sections/agents-section"
import { SkillsSection } from "@/components/sections/skills-section"
import { GithubSection } from "@/components/sections/github-section"
import { DeploymentsSection } from "@/components/sections/deployments-section"
import { IssuesSection } from "@/components/sections/issues-section"
import { AutomationsSection } from "@/components/sections/automations-section"
import { IntegrationsSection } from "@/components/sections/integrations-section"
import { ActivitySection } from "@/components/sections/activity-section"
import { SettingsSection } from "@/components/sections/settings-section"
import { ChatSection } from "@/components/sections/chat-section"

function DashboardContent() {
  const { activeSection, hasCompletedOnboarding } = useDashboard()

  if (!hasCompletedOnboarding) {
    return <OnboardingFlow />
  }

  return (
    <SidebarProvider>
      <AppSidebar variant="inset" />
      <SidebarInset>
        <SiteHeader />
        <main className="flex flex-1 flex-col overflow-hidden">
          {activeSection === "overview" && <OverviewSection />}
          {activeSection === "chat" && <ChatSection />}
          {activeSection === "agents" && <AgentsSection />}
          {activeSection === "skills" && <SkillsSection />}
          {activeSection === "github" && <GithubSection />}
          {activeSection === "deployments" && <DeploymentsSection />}
          {activeSection === "issues" && <IssuesSection />}
          {activeSection === "automations" && <AutomationsSection />}
          {activeSection === "integrations" && <IntegrationsSection />}
          {activeSection === "activity" && <ActivitySection />}
          {activeSection === "settings" && <SettingsSection />}
        </main>
      </SidebarInset>
      <CommandPalette />
    </SidebarProvider>
  )
}

export default function Page() {
  return (
    <DashboardProvider>
      <DashboardContent />
    </DashboardProvider>
  )
}
