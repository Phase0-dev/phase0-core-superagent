"use client"

import * as React from "react"
import {
  IconTrendingUp,
  IconTrendingDown,
  IconAlertTriangle,
  IconBrandGithub,
  IconRocket,
  IconRobot,
  IconBolt,
  IconBug,
  IconCpu,
  IconCoin,
} from "@tabler/icons-react"
import { Area, AreaChart, CartesianGrid, XAxis, Bar, BarChart, YAxis } from "recharts"

import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { Progress } from "@/components/ui/progress"

const activityData = Array.from({ length: 30 }, (_, i) => ({
  date: `Feb ${i + 1}`,
  tasks: Math.floor(Math.random() * 40) + 5,
  errors: Math.floor(Math.random() * 8),
}))

const chartConfig = {
  tasks: { label: "Tasks", color: "hsl(var(--primary))" },
  errors: { label: "Errors", color: "hsl(var(--destructive))" },
} satisfies ChartConfig

const weeklyData = [
  { day: "Mon", commits: 12 },
  { day: "Tue", commits: 28 },
  { day: "Wed", commits: 19 },
  { day: "Thu", commits: 34 },
  { day: "Fri", commits: 22 },
  { day: "Sat", commits: 8 },
  { day: "Sun", commits: 5 },
]

const weeklyConfig = {
  commits: { label: "Commits", color: "hsl(var(--primary))" },
} satisfies ChartConfig

const recentActions = [
  { agent: "Bug Fixer", action: "Resolved issue #432 - NPE in auth flow", time: "2m ago", type: "success" },
  { agent: "Refactorer", action: "Refactored utils/api.ts - reduced complexity", time: "8m ago", type: "success" },
  { agent: "Deploy Manager", action: "Deployed v2.4.1 to staging", time: "15m ago", type: "info" },
  { agent: "Bug Fixer", action: "Investigating failing test in user-service", time: "23m ago", type: "warning" },
  { agent: "Security Agent", action: "Patched CVE-2026-1234 in dependencies", time: "1h ago", type: "success" },
]

const alerts = [
  { title: "Token usage spike detected", severity: "warning", time: "5m ago" },
  { title: "Webhook delivery failed for repo/main", severity: "error", time: "12m ago" },
  { title: "Agent 'Refactorer' idle for 2h", severity: "info", time: "2h ago" },
]

export function OverviewSection() {
  const [sysData, setSysData] = React.useState<any>(null)

  React.useEffect(() => {
    fetch('/api/system')
      .then(r => r.json())
      .then(setSysData)
      .catch(console.error)
  }, [])

  const projectName = sysData?.config?.projectName || "phasezero-project"
  const projectRoot = sysData?.projectRoot || process.cwd()
  const agentsActive = sysData?.agentActive ? 1 : 0
  const loadedSkills = sysData?.skills?.length || 0
  const hooksConfigured = sysData?.hooks?.length || 0

  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      {/* Project header */}
      <div className="flex flex-col gap-1 px-4 lg:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold text-foreground">{projectName}</h2>
          <Badge variant="outline" className="gap-1 text-xs font-normal">
            <IconBrandGithub className="size-3" />
            {projectRoot.split(/[\/\\]/).pop() || 'local'}
          </Badge>
          <div className="flex items-center gap-1.5">
            <span className="status-dot status-dot-active" />
            <span className="text-xs text-muted-foreground">{agentsActive} agents active</span>
          </div>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 gap-4 px-4 sm:grid-cols-2 lg:px-6 xl:grid-cols-4">
        <StatCard
          title="Open Issues"
          value="12"
          change="-3"
          trend="down"
          icon={IconBug}
          footer="From last week"
        />
        <StatCard
          title="Active Capabilities"
          value={loadedSkills.toString()}
          change="+"
          trend="neutral"
          icon={IconBolt}
          footer="Loaded Runtime Skills"
        />
        <StatCard
          title="Running Agents"
          value={agentsActive.toString()}
          change="0"
          trend="neutral"
          icon={IconRobot}
          footer={agentsActive > 0 ? "PhaseZero Core" : "None"}
        />
        <StatCard
          title="Automations"
          value={hooksConfigured.toString()}
          change="0"
          trend="neutral"
          icon={IconAlertTriangle}
          footer="Configured Event Hooks"
        />
      </div>

      {/* System health */}
      <div className="grid grid-cols-1 gap-4 px-4 lg:grid-cols-3 lg:px-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">System Health</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <MetricRow label="Uptime" value="99.97%" bar={99.97} />
            <MetricRow label="Memory" value="2.4 GB / 8 GB" bar={30} />
            <MetricRow label="Token Usage" value="124k / 500k" bar={24.8} />
            <MetricRow label="Est. Monthly Cost" value="$42.50" bar={42.5} icon={IconCoin} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Weekly Commits</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={weeklyConfig} className="h-[160px] w-full">
              <BarChart data={weeklyData}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} fontSize={12} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="commits" fill="var(--color-commits)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Alerts</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {alerts.map((alert, i) => (
              <div key={i} className="flex items-start gap-3">
                <IconAlertTriangle
                  className={`mt-0.5 size-4 shrink-0 ${alert.severity === "error"
                      ? "text-destructive"
                      : alert.severity === "warning"
                        ? "text-warning"
                        : "text-info"
                    }`}
                />
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm text-foreground">{alert.title}</span>
                  <span className="text-xs text-muted-foreground">{alert.time}</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Activity chart */}
      <div className="px-4 lg:px-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Agent Activity (30 days)</CardTitle>
            <CardDescription>Tasks completed and errors by your AI agents</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={chartConfig} className="aspect-auto h-[220px] w-full">
              <AreaChart data={activityData}>
                <defs>
                  <linearGradient id="fillTasks" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-tasks)" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="var(--color-tasks)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} fontSize={12} />
                <ChartTooltip content={<ChartTooltipContent indicator="dot" />} />
                <Area dataKey="tasks" type="monotone" fill="url(#fillTasks)" stroke="var(--color-tasks)" strokeWidth={2} />
                <Area dataKey="errors" type="monotone" fill="transparent" stroke="var(--color-errors)" strokeWidth={1.5} strokeDasharray="4 4" />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>

      {/* Recent agent actions */}
      <div className="px-4 lg:px-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Recent Agent Actions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-3">
              {recentActions.map((action, i) => (
                <div key={i} className="flex items-start gap-3 rounded-lg border bg-secondary/30 p-3">
                  <div
                    className={`mt-0.5 status-dot ${action.type === "success"
                        ? "status-dot-active"
                        : action.type === "warning"
                          ? "status-dot-idle"
                          : "status-dot-offline"
                      }`}
                  />
                  <div className="flex flex-1 flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-primary">{action.agent}</span>
                      <span className="text-xs text-muted-foreground">{action.time}</span>
                    </div>
                    <span className="text-sm text-foreground">{action.action}</span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function StatCard({
  title,
  value,
  change,
  trend,
  icon: Icon,
  footer,
}: {
  title: string
  value: string
  change: string
  trend: "up" | "down" | "neutral"
  icon: React.ElementType
  footer: string
}) {
  return (
    <Card>
      <CardHeader>
        <CardDescription className="flex items-center gap-2">
          <Icon className="size-4" />
          {title}
        </CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums">{value}</CardTitle>
      </CardHeader>
      <CardFooter className="flex-col items-start gap-1 text-sm">
        <div className="flex items-center gap-1.5 font-medium">
          {trend === "up" && <IconTrendingUp className="size-4 text-success" />}
          {trend === "down" && <IconTrendingDown className="size-4 text-info" />}
          <span>{change} from last period</span>
        </div>
        <div className="text-xs text-muted-foreground">{footer}</div>
      </CardFooter>
    </Card>
  )
}

function MetricRow({
  label,
  value,
  bar,
  icon: Icon,
}: {
  label: string
  value: string
  bar: number
  icon?: React.ElementType
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          {Icon && <Icon className="size-3.5" />}
          {label}
        </span>
        <span className="font-mono text-xs text-foreground">{value}</span>
      </div>
      <Progress value={bar} className="h-1.5" />
    </div>
  )
}
