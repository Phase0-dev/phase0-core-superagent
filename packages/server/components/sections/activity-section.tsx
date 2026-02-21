"use client"

import * as React from "react"
import {
  IconRobot,
  IconBolt,
  IconRocket,
  IconBrandGithub,
  IconBug,
  IconShield,
  IconCode,
  IconFilter,
  IconSearch,
} from "@tabler/icons-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface ActivityEntry {
  id: number
  actor: string
  actorType: "agent" | "system" | "user" | "automation"
  action: string
  target: string
  timestamp: string
  icon: React.ElementType
  iconColor: string
}

const activities: ActivityEntry[] = [
  { id: 1, actor: "Bug Fixer", actorType: "agent", action: "resolved issue", target: "#432 - NPE in auth flow", timestamp: "2m ago", icon: IconBug, iconColor: "text-success" },
  { id: 2, actor: "Refactorer", actorType: "agent", action: "opened PR", target: "#891 - Simplify WebSocket handler", timestamp: "8m ago", icon: IconCode, iconColor: "text-info" },
  { id: 3, actor: "Auto-deploy", actorType: "automation", action: "deployed", target: "v2.4.1 to staging", timestamp: "15m ago", icon: IconRocket, iconColor: "text-primary" },
  { id: 4, actor: "Security Agent", actorType: "agent", action: "patched CVE", target: "CVE-2026-1234 in lodash", timestamp: "1h ago", icon: IconShield, iconColor: "text-warning" },
  { id: 5, actor: "CI/CD Pipeline", actorType: "system", action: "build succeeded", target: "v2.4.1-rc.2 (staging)", timestamp: "1h ago", icon: IconRocket, iconColor: "text-success" },
  { id: 6, actor: "GitHub Webhook", actorType: "system", action: "received push", target: "main branch (3 commits)", timestamp: "2h ago", icon: IconBrandGithub, iconColor: "text-foreground" },
  { id: 7, actor: "Bug Fixer", actorType: "agent", action: "investigating", target: "flaky test in user-service", timestamp: "2h ago", icon: IconBug, iconColor: "text-warning" },
  { id: 8, actor: "Nightly Scan", actorType: "automation", action: "completed", target: "code quality analysis (8 suggestions)", timestamp: "6h ago", icon: IconBolt, iconColor: "text-primary" },
  { id: 9, actor: "Deploy Manager", actorType: "agent", action: "rolled back", target: "v2.4.1-rc.1 on staging (test failures)", timestamp: "8h ago", icon: IconRocket, iconColor: "text-destructive" },
  { id: 10, actor: "admin", actorType: "user", action: "updated config", target: "Bug Fixer agent permissions", timestamp: "12h ago", icon: IconRobot, iconColor: "text-foreground" },
  { id: 11, actor: "PR Reminder", actorType: "automation", action: "sent notification", target: "3 PRs awaiting review", timestamp: "18h ago", icon: IconBolt, iconColor: "text-info" },
  { id: 12, actor: "Docs Generator", actorType: "agent", action: "crashed", target: "Out of memory during API docs generation", timestamp: "1d ago", icon: IconRobot, iconColor: "text-destructive" },
]

const actorTypeColors: Record<string, string> = {
  agent: "bg-primary/10 text-primary",
  system: "bg-secondary text-muted-foreground",
  user: "bg-info/10 text-info",
  automation: "bg-warning/10 text-warning",
}

export function ActivitySection() {
  const [typeFilter, setTypeFilter] = React.useState("all")
  const [search, setSearch] = React.useState("")

  const filtered = activities.filter((a) => {
    const matchType = typeFilter === "all" || a.actorType === typeFilter
    const matchSearch = a.action.toLowerCase().includes(search.toLowerCase()) || a.target.toLowerCase().includes(search.toLowerCase()) || a.actor.toLowerCase().includes(search.toLowerCase())
    return matchType && matchSearch
  })

  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <div className="flex flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between lg:px-6">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Activity Log</h2>
          <p className="text-sm text-muted-foreground">Real-time system events and agent actions</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 px-4 sm:flex-row sm:items-center lg:px-6">
        <div className="relative flex-1">
          <IconSearch className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search activity..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="agent">Agent</SelectItem>
            <SelectItem value="automation">Automation</SelectItem>
            <SelectItem value="system">System</SelectItem>
            <SelectItem value="user">User</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="px-4 lg:px-6">
        <Card>
          <CardContent className="p-0">
            <div className="flex flex-col">
              {filtered.map((entry) => (
                <div key={entry.id} className="flex items-start gap-4 border-b px-4 py-3 last:border-0 lg:px-6">
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary">
                    <entry.icon className={`size-4 ${entry.iconColor}`} />
                  </div>
                  <div className="flex flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={`${actorTypeColors[entry.actorType]} text-[10px] px-1.5 py-0 font-normal`}>
                        {entry.actor}
                      </Badge>
                      <span className="text-sm text-foreground">
                        {entry.action}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground">{entry.target}</span>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">{entry.timestamp}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
