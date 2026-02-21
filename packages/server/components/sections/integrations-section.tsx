"use client"

import * as React from "react"
import {
  IconPlug,
  IconBrandGithub,
  IconBrandSlack,
  IconBrandDocker,
  IconCloud,
  IconShield,
  IconRefresh,
  IconCheck,
  IconSettings,
  IconLink,
  IconExternalLink,
  IconAlertTriangle,
} from "@tabler/icons-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

interface Integration {
  id: string
  name: string
  description: string
  icon: React.ElementType
  status: "connected" | "disconnected" | "error"
  category: string
  lastSync: string | null
  features: string[]
}

const integrations: Integration[] = [
  {
    id: "1", name: "GitHub", description: "Repository access, PR management, issue tracking, and webhook delivery",
    icon: IconBrandGithub, status: "connected", category: "Version Control",
    lastSync: "2m ago", features: ["Repos", "PRs", "Issues", "Webhooks"],
  },
  {
    id: "2", name: "Vercel", description: "Deployment management, preview URLs, and environment configuration",
    icon: IconCloud, status: "connected", category: "Deployment",
    lastSync: "15m ago", features: ["Deploy", "Preview", "Env Vars"],
  },
  {
    id: "3", name: "Slack", description: "Notifications, alerts, and team communication for agent activity",
    icon: IconBrandSlack, status: "connected", category: "Communication",
    lastSync: "5m ago", features: ["Notifications", "Commands"],
  },
  {
    id: "4", name: "Docker", description: "Container orchestration and image management for build pipelines",
    icon: IconBrandDocker, status: "disconnected", category: "Infrastructure",
    lastSync: null, features: ["Containers", "Images", "Registry"],
  },
  {
    id: "5", name: "Sentry", description: "Error tracking, performance monitoring, and alerting",
    icon: IconAlertTriangle, status: "error", category: "Monitoring",
    lastSync: "1h ago", features: ["Errors", "Performance", "Alerts"],
  },
  {
    id: "6", name: "Snyk", description: "Dependency vulnerability scanning and automated patching",
    icon: IconShield, status: "connected", category: "Security",
    lastSync: "30m ago", features: ["CVE Scan", "Auto-patch", "Reports"],
  },
]

export function IntegrationsSection() {
  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <div className="flex flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between lg:px-6">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Integrations</h2>
          <p className="text-sm text-muted-foreground">
            {integrations.filter((i) => i.status === "connected").length} connected, {integrations.filter((i) => i.status !== "connected").length} need attention
          </p>
        </div>
        <Button size="sm" variant="outline" className="gap-1.5">
          <IconLink className="size-3.5" />
          Browse All Integrations
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 px-4 md:grid-cols-2 lg:px-6 xl:grid-cols-3">
        {integrations.map((integration) => (
          <Card key={integration.id} className="overflow-hidden">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex size-10 items-center justify-center rounded-lg bg-secondary">
                    <integration.icon className="size-5 text-foreground" />
                  </div>
                  <div>
                    <CardTitle className="text-sm">{integration.name}</CardTitle>
                    <CardDescription className="text-xs">{integration.category}</CardDescription>
                  </div>
                </div>
                <Badge
                  variant="outline"
                  className={`text-[10px] px-1.5 py-0 ${
                    integration.status === "connected"
                      ? "border-success/40 text-success"
                      : integration.status === "error"
                      ? "border-destructive/40 text-destructive"
                      : "text-muted-foreground"
                  }`}
                >
                  {integration.status === "connected" && <IconCheck className="mr-1 size-2.5" />}
                  {integration.status}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-xs text-muted-foreground line-clamp-2">{integration.description}</p>
              <div className="flex flex-wrap gap-1">
                {integration.features.map((f) => (
                  <Badge key={f} variant="secondary" className="text-[10px] px-1.5 py-0">{f}</Badge>
                ))}
              </div>
              <div className="flex items-center justify-between pt-1">
                {integration.lastSync ? (
                  <span className="text-[10px] text-muted-foreground">Last sync: {integration.lastSync}</span>
                ) : (
                  <span className="text-[10px] text-muted-foreground">Not connected</span>
                )}
                <div className="flex items-center gap-1">
                  {integration.status === "connected" ? (
                    <>
                      <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs">
                        <IconRefresh className="size-3" />
                        Sync
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs">
                        <IconSettings className="size-3" />
                      </Button>
                    </>
                  ) : integration.status === "error" ? (
                    <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs text-destructive">
                      <IconRefresh className="size-3" />
                      Reconnect
                    </Button>
                  ) : (
                    <Button size="sm" className="h-7 gap-1 px-2 text-xs">
                      <IconPlug className="size-3" />
                      Connect
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
