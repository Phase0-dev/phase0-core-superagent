"use client"

import * as React from "react"
import {
  IconBolt,
  IconPlus,
  IconPlayerPlay,
  IconPlayerPause,
  IconTrash,
  IconClock,
  IconArrowRight,
  IconCheck,
  IconX,
  IconCopy,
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
import { Switch } from "@/components/ui/switch"

interface Automation {
  id: string
  name: string
  description: string
  trigger: string
  action: string
  enabled: boolean
  lastRun: string
  runCount: number
  status: "active" | "paused" | "error"
}

const automations: Automation[] = [
  {
    id: "1",
    name: "Auto-fix CI Failures",
    description: "When CI fails on a PR, automatically assign Bug Fixer agent to investigate and push a fix",
    trigger: "CI Pipeline Failure",
    action: "Assign Bug Fixer Agent",
    enabled: true,
    lastRun: "14m ago",
    runCount: 23,
    status: "active",
  },
  {
    id: "2",
    name: "Security Patch on CVE",
    description: "When a new CVE is detected in dependencies, auto-create a branch with the fix",
    trigger: "New CVE Detected",
    action: "Create Fix Branch + PR",
    enabled: true,
    lastRun: "2h ago",
    runCount: 8,
    status: "active",
  },
  {
    id: "3",
    name: "Auto-deploy on Merge",
    description: "Deploy to staging when PRs are merged to develop, production when merged to main",
    trigger: "PR Merged",
    action: "Trigger Deployment",
    enabled: true,
    lastRun: "1h ago",
    runCount: 145,
    status: "active",
  },
  {
    id: "4",
    name: "Nightly Code Quality Scan",
    description: "Run full code analysis and generate improvement suggestions every night at 2 AM UTC",
    trigger: "Scheduled (2:00 AM UTC)",
    action: "Run Refactorer Agent",
    enabled: false,
    lastRun: "18h ago",
    runCount: 42,
    status: "paused",
  },
  {
    id: "5",
    name: "PR Review Reminder",
    description: "Remind reviewers if a PR has been open for more than 24h without review",
    trigger: "PR Open > 24h",
    action: "Send Slack Notification",
    enabled: true,
    lastRun: "6h ago",
    runCount: 67,
    status: "active",
  },
  {
    id: "6",
    name: "Auto-generate Docs on Release",
    description: "Generate and publish documentation when a new release tag is pushed",
    trigger: "Release Tag Created",
    action: "Run Docs Generator Agent",
    enabled: true,
    lastRun: "5d ago",
    runCount: 12,
    status: "error",
  },
]

const recentRuns = [
  { automation: "Auto-fix CI Failures", status: "success", duration: "3m 12s", time: "14m ago" },
  { automation: "Auto-deploy on Merge", status: "success", duration: "2m 45s", time: "1h ago" },
  { automation: "Security Patch on CVE", status: "success", duration: "1m 30s", time: "2h ago" },
  { automation: "PR Review Reminder", status: "success", duration: "0.5s", time: "6h ago" },
  { automation: "Auto-generate Docs on Release", status: "error", duration: "4m 22s", time: "5d ago" },
]

export function AutomationsSection() {
  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <div className="flex flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between lg:px-6">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Automations</h2>
          <p className="text-sm text-muted-foreground">
            {automations.filter((a) => a.enabled).length} active workflows
          </p>
        </div>
        <Button size="sm" className="gap-1.5">
          <IconPlus className="size-4" />
          Create Automation
        </Button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-1 gap-4 px-4 sm:grid-cols-3 lg:px-6">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Runs (30d)</CardDescription>
            <CardTitle className="text-lg tabular-nums">297</CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-xs text-muted-foreground">+18% from last month</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Success Rate</CardDescription>
            <CardTitle className="text-lg tabular-nums">96.3%</CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-xs text-muted-foreground">11 failures this month</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Time Saved (est.)</CardDescription>
            <CardTitle className="text-lg tabular-nums">48h</CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-xs text-muted-foreground">Based on manual task estimates</span>
          </CardContent>
        </Card>
      </div>

      {/* Automations list */}
      <div className="flex flex-col gap-3 px-4 lg:px-6">
        {automations.map((auto) => (
          <Card key={auto.id}>
            <CardContent className="p-0">
              <div className="flex items-center gap-4 p-4">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <IconBolt className="size-5 text-primary" />
                </div>
                <div className="flex flex-1 flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{auto.name}</span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] px-1.5 py-0 ${
                        auto.status === "active"
                          ? "border-success/40 text-success"
                          : auto.status === "error"
                          ? "border-destructive/40 text-destructive"
                          : "text-muted-foreground"
                      }`}
                    >
                      {auto.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-1">{auto.description}</p>
                  <div className="flex items-center gap-3 pt-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <IconClock className="size-3" />
                      {auto.trigger}
                    </span>
                    <IconArrowRight className="size-3" />
                    <span>{auto.action}</span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <Switch checked={auto.enabled} />
                  <span className="text-[10px] text-muted-foreground">
                    {auto.runCount} runs -- Last: {auto.lastRun}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Recent runs */}
      <div className="px-4 lg:px-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Recent Runs</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="flex flex-col">
              {recentRuns.map((run, i) => (
                <div key={i} className="flex items-center gap-3 border-b px-6 py-2.5 last:border-0">
                  {run.status === "success" ? (
                    <IconCheck className="size-4 shrink-0 text-success" />
                  ) : (
                    <IconX className="size-4 shrink-0 text-destructive" />
                  )}
                  <span className="flex-1 text-sm text-foreground">{run.automation}</span>
                  <span className="text-xs text-muted-foreground">{run.duration}</span>
                  <span className="text-xs text-muted-foreground">{run.time}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
