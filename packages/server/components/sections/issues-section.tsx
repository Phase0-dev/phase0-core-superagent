"use client"

import * as React from "react"
import {
  IconBug,
  IconAlertTriangle,
  IconRobot,
  IconExternalLink,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

interface ErrorEntry {
  id: number
  summary: string
  stackTrace: string
  timestamp: string
  commit: string
  severity: "critical" | "high" | "medium" | "low"
  type: "runtime" | "ci" | "agent" | "deployment"
  count: number
}

const errors: ErrorEntry[] = [
  {
    id: 1, summary: "TypeError: Cannot read properties of undefined (reading 'userId')",
    stackTrace: "at AuthMiddleware.handle (src/middleware/auth.ts:42)\nat processTicksAndRejections (internal)",
    timestamp: "2m ago", commit: "a3f2b1c", severity: "critical", type: "runtime", count: 12,
  },
  {
    id: 2, summary: "ECONNREFUSED: Redis connection refused on port 6379",
    stackTrace: "at TCPConnectWrap.afterConnect [as oncomplete] (net.js:1141:16)",
    timestamp: "8m ago", commit: "e7d4f2a", severity: "high", type: "runtime", count: 5,
  },
  {
    id: 3, summary: "Test failure: user-service integration tests (3/47 failed)",
    stackTrace: "FAIL src/__tests__/user-service.test.ts\n  - should create user with valid email\n  - should handle concurrent requests",
    timestamp: "1h ago", commit: "b1c3e5d", severity: "medium", type: "ci", count: 1,
  },
  {
    id: 4, summary: "Agent 'Docs Generator' crashed: Out of memory (heap allocation failed)",
    stackTrace: "FATAL ERROR: CALL_AND_RETRY_LAST Allocation failed - JavaScript heap out of memory",
    timestamp: "3h ago", commit: "f9a2c4b", severity: "high", type: "agent", count: 2,
  },
  {
    id: 5, summary: "Deployment failed: Build step exceeded timeout (300s)",
    stackTrace: "Error: Build timed out after 300000ms\n  at BuildRunner.execute (runner.ts:89)",
    timestamp: "3h ago", commit: "b1c3e5d", severity: "medium", type: "deployment", count: 1,
  },
  {
    id: 6, summary: "Warning: Unhandled promise rejection in WebSocket handler",
    stackTrace: "UnhandledPromiseRejectionWarning: Error: Connection closed\n  at WebSocket.onClose (ws.ts:234)",
    timestamp: "6h ago", commit: "d6e8f1a", severity: "low", type: "runtime", count: 8,
  },
]

const severityColors: Record<string, string> = {
  critical: "bg-destructive text-destructive-foreground",
  high: "bg-warning text-warning-foreground",
  medium: "bg-info text-info-foreground",
  low: "bg-secondary text-secondary-foreground",
}

export function IssuesSection() {
  const [severity, setSeverity] = React.useState("all")
  const [search, setSearch] = React.useState("")

  const filtered = errors.filter((e) => {
    const matchSeverity = severity === "all" || e.severity === severity
    const matchSearch = e.summary.toLowerCase().includes(search.toLowerCase())
    return matchSeverity && matchSearch
  })

  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <div className="flex flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between lg:px-6">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Issues & Errors</h2>
          <p className="text-sm text-muted-foreground">{errors.length} errors tracked, {errors.filter((e) => e.severity === "critical").length} critical</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 px-4 sm:flex-row sm:items-center lg:px-6">
        <div className="relative flex-1">
          <IconSearch className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search errors..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={severity} onValueChange={setSeverity}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Severity</SelectItem>
            <SelectItem value="critical">Critical</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="low">Low</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="px-4 lg:px-6">
        <Tabs defaultValue="all">
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="runtime">Runtime</TabsTrigger>
            <TabsTrigger value="ci">CI Failures</TabsTrigger>
            <TabsTrigger value="agent">Agent</TabsTrigger>
            <TabsTrigger value="deployment">Deploy</TabsTrigger>
          </TabsList>

          {["all", "runtime", "ci", "agent", "deployment"].map((tab) => (
            <TabsContent key={tab} value={tab}>
              <div className="flex flex-col gap-3 pt-4">
                {filtered
                  .filter((e) => tab === "all" || e.type === tab)
                  .map((error) => (
                    <Card key={error.id} className="overflow-hidden">
                      <CardContent className="p-0">
                        <div className="flex flex-col gap-3 p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <IconBug className="mt-0.5 size-4 shrink-0 text-destructive" />
                              <div className="flex flex-col gap-1">
                                <span className="text-sm font-medium text-foreground">{error.summary}</span>
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge className={`${severityColors[error.severity]} text-[10px] px-1.5 py-0`}>
                                    {error.severity}
                                  </Badge>
                                  <span className="text-xs text-muted-foreground">{error.timestamp}</span>
                                  <code className="rounded bg-secondary px-1 py-0.5 font-mono text-[10px] text-muted-foreground">{error.commit}</code>
                                  {error.count > 1 && (
                                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">{error.count}x</Badge>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Button size="sm" variant="outline" className="gap-1 text-xs">
                                <IconRobot className="size-3" />
                                Assign Agent
                              </Button>
                              <Button size="sm" variant="ghost" className="gap-1 text-xs">
                                <IconExternalLink className="size-3" />
                              </Button>
                            </div>
                          </div>
                          <pre className="max-h-24 overflow-auto rounded-lg bg-secondary p-3 font-mono text-[11px] text-muted-foreground">
                            {error.stackTrace}
                          </pre>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </div>
  )
}
