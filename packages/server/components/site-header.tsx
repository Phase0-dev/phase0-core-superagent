"use client"

import {
  IconCommand,
  IconSearch,
} from "@tabler/icons-react"

import { useDashboard } from "@/lib/dashboard-context"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Kbd } from "@/components/ui/kbd"

const sectionTitles: Record<string, string> = {
  overview: "Overview",
  agents: "Agents",
  skills: "Skills",
  github: "GitHub",
  deployments: "Deployments",
  issues: "Issues & Errors",
  automations: "Automations",
  integrations: "Integrations",
  activity: "Activity Log",
  settings: "Settings",
}

export function SiteHeader() {
  const { activeSection, setCommandOpen } = useDashboard()

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator
          orientation="vertical"
          className="mx-2 data-[orientation=vertical]:h-4"
        />
        <h1 className="text-base font-medium">{sectionTitles[activeSection] || "Dashboard"}</h1>
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="hidden gap-2 text-muted-foreground sm:flex"
            onClick={() => setCommandOpen(true)}
          >
            <IconSearch className="size-3.5" />
            <span className="text-xs">Search...</span>
            <Kbd className="ml-2">
              <IconCommand className="size-3" />K
            </Kbd>
          </Button>
          <div className="flex items-center gap-1.5">
            <span className="status-dot status-dot-active" />
            <span className="text-xs text-muted-foreground">System Online</span>
          </div>
        </div>
      </div>
    </header>
  )
}
