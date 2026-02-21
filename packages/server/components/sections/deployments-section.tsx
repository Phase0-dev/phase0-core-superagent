"use client"

import * as React from "react"
import {
  IconRocket,
  IconCheck,
  IconX,
  IconClock,
  IconArrowBackUp,
  IconExternalLink,
  IconChevronDown,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

const deployments = [
  { id: 1, version: "v2.4.1", env: "Production", status: "success", time: "15m ago", duration: "2m 34s", commit: "a3f2b1c", author: "Deploy Manager" },
  { id: 2, version: "v2.4.1-rc.2", env: "Staging", status: "success", time: "1h ago", duration: "2m 12s", commit: "e7d4f2a", author: "Refactorer Bot" },
  { id: 3, version: "v2.4.1-rc.1", env: "Staging", status: "failed", time: "3h ago", duration: "1m 45s", commit: "b1c3e5d", author: "sestinj" },
  { id: 4, version: "v2.4.0", env: "Production", status: "success", time: "2d ago", duration: "3m 01s", commit: "f9a2c4b", author: "Deploy Manager" },
  { id: 5, version: "v2.3.9", env: "Production", status: "success", time: "5d ago", duration: "2m 48s", commit: "d6e8f1a", author: "Deploy Manager" },
  { id: 6, version: "v2.3.9-dev.4", env: "Dev", status: "success", time: "5d ago", duration: "1m 22s", commit: "c4b2a1f", author: "uinstinct" },
]

export function DeploymentsSection() {
  const [envFilter, setEnvFilter] = React.useState("all")

  const filtered = envFilter === "all"
    ? deployments
    : deployments.filter((d) => d.env.toLowerCase() === envFilter)

  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <div className="flex flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between lg:px-6">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Deployments</h2>
          <p className="text-sm text-muted-foreground">Manage and track deployments across environments</p>
        </div>
        <Select value={envFilter} onValueChange={setEnvFilter}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Environments</SelectItem>
            <SelectItem value="production">Production</SelectItem>
            <SelectItem value="staging">Staging</SelectItem>
            <SelectItem value="dev">Dev</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 px-4 sm:grid-cols-2 lg:px-6 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Last Deployment</CardDescription>
            <CardTitle className="text-lg tabular-nums">15m ago</CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-xs text-muted-foreground">v2.4.1 to Production</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Failure Rate</CardDescription>
            <CardTitle className="text-lg tabular-nums">4.2%</CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-xs text-muted-foreground">Last 30 days</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Avg Build Time</CardDescription>
            <CardTitle className="text-lg tabular-nums">2m 18s</CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-xs text-muted-foreground">-12% from last week</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pending Jobs</CardDescription>
            <CardTitle className="text-lg tabular-nums">0</CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-xs text-muted-foreground">Queue clear</span>
          </CardContent>
        </Card>
      </div>

      {/* Deployment timeline */}
      <div className="px-4 lg:px-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Deployment Timeline</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="flex flex-col">
              {filtered.map((dep) => (
                <div key={dep.id} className="flex items-center gap-4 border-b px-6 py-3 last:border-0">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary">
                    {dep.status === "success" ? (
                      <IconCheck className="size-4 text-success" />
                    ) : dep.status === "failed" ? (
                      <IconX className="size-4 text-destructive" />
                    ) : (
                      <IconClock className="size-4 text-warning" />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-foreground">{dep.version}</span>
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">{dep.env}</Badge>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <code className="rounded bg-secondary px-1 py-0.5 font-mono">{dep.commit}</code>
                      <span>{dep.author}</span>
                      <span>{dep.duration}</span>
                    </div>
                  </div>
                  <span className="text-xs text-muted-foreground">{dep.time}</span>
                  {dep.status === "success" && dep.env === "Production" && (
                    <Button size="sm" variant="ghost" className="gap-1 text-xs text-muted-foreground">
                      <IconArrowBackUp className="size-3" />
                      Rollback
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Build logs preview */}
        <Card className="mt-4">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Latest Build Logs</CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="max-h-48 overflow-auto rounded-lg bg-secondary p-4 font-mono text-xs text-muted-foreground">
{`[14:30:01] Starting build for v2.4.1...
[14:30:02] Installing dependencies...
[14:30:18] Dependencies installed (16s)
[14:30:19] Running type checks...
[14:30:32] Type checks passed
[14:30:33] Building application...
[14:31:45] Build completed (72s)
[14:31:46] Running tests...
[14:32:10] All 284 tests passed
[14:32:11] Deploying to production...
[14:32:35] Deployment successful
[14:32:35] Build completed in 2m 34s`}
            </pre>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
