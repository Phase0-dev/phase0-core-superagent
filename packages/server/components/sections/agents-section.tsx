"use client"

import * as React from "react"
import {
  IconRobot,
  IconPlus,
  IconPlayerPlay,
  IconSettings,
  IconTrash,
  IconChevronLeft,
  IconHistory,
  IconShield,
  IconBrain,
  IconPuzzle,
  IconFileText,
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
import { Progress } from "@/components/ui/progress"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

interface Agent {
  id: string
  name: string
  role: string
  status: "active" | "idle" | "error"
  permissions: string
  integrations: string[]
  tasksCompleted: number
  lastActivity: string
  contextUsage: number
  skills: string[]
}

const agents: Agent[] = [
  {
    id: "1",
    name: "Bug Fixer",
    role: "Automated bug detection and resolution",
    status: "active",
    permissions: "Read/Write",
    integrations: ["GitHub", "Sentry"],
    tasksCompleted: 142,
    lastActivity: "2m ago",
    contextUsage: 68,
    skills: ["Code Analysis", "Test Generation", "Git Operations"],
  },
  {
    id: "2",
    name: "Refactorer",
    role: "Code quality improvement and optimization",
    status: "active",
    permissions: "Read/Write",
    integrations: ["GitHub"],
    tasksCompleted: 89,
    lastActivity: "8m ago",
    contextUsage: 45,
    skills: ["AST Manipulation", "Code Metrics", "Pattern Matching"],
  },
  {
    id: "3",
    name: "Deploy Manager",
    role: "Deployment orchestration and monitoring",
    status: "idle",
    permissions: "Admin",
    integrations: ["GitHub", "Vercel", "Slack"],
    tasksCompleted: 234,
    lastActivity: "15m ago",
    contextUsage: 12,
    skills: ["CI/CD", "Environment Management", "Rollback"],
  },
  {
    id: "4",
    name: "Security Agent",
    role: "Vulnerability scanning and patching",
    status: "active",
    permissions: "Read/Write",
    integrations: ["GitHub", "Snyk"],
    tasksCompleted: 56,
    lastActivity: "1h ago",
    contextUsage: 32,
    skills: ["CVE Detection", "Dependency Audit", "SAST"],
  },
  {
    id: "5",
    name: "Docs Generator",
    role: "Automated documentation creation",
    status: "error",
    permissions: "Read",
    integrations: ["GitHub"],
    tasksCompleted: 23,
    lastActivity: "3h ago",
    contextUsage: 0,
    skills: ["JSDoc", "README Generation", "API Docs"],
  },
]

const taskHistory = [
  { task: "Fixed null pointer in auth middleware", status: "success", time: "2m ago" },
  { task: "Resolved race condition in WebSocket handler", status: "success", time: "14m ago" },
  { task: "Attempted fix for flaky test - needs review", status: "warning", time: "28m ago" },
  { task: "Patched SQL injection in user query", status: "success", time: "1h ago" },
  { task: "Failed to resolve type error in legacy module", status: "error", time: "2h ago" },
]

export function AgentsSection() {
  const [selectedAgent, setSelectedAgent] = React.useState<Agent | null>(null)

  if (selectedAgent) {
    return <AgentDetail agent={selectedAgent} onBack={() => setSelectedAgent(null)} />
  }

  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <div className="flex items-center justify-between px-4 lg:px-6">
        <div>
          <h2 className="text-lg font-semibold text-foreground">AI Agents</h2>
          <p className="text-sm text-muted-foreground">Manage your autonomous development agents</p>
        </div>
        <Button size="sm" className="gap-1.5">
          <IconPlus className="size-4" />
          Create Agent
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 px-4 md:grid-cols-2 lg:px-6 xl:grid-cols-3">
        {agents.map((agent) => (
          <Card
            key={agent.id}
            className="cursor-pointer transition-colors hover:bg-accent/50"
            onClick={() => setSelectedAgent(agent)}
          >
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10">
                    <IconRobot className="size-4 text-primary" />
                  </div>
                  <div>
                    <CardTitle className="text-sm">{agent.name}</CardTitle>
                    <CardDescription className="text-xs">{agent.role}</CardDescription>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`status-dot ${
                      agent.status === "active"
                        ? "status-dot-active"
                        : agent.status === "idle"
                        ? "status-dot-idle"
                        : "status-dot-error"
                    }`}
                  />
                  <span className="text-xs capitalize text-muted-foreground">{agent.status}</span>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Permissions: {agent.permissions}</span>
                <span>{agent.tasksCompleted} tasks</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {agent.integrations.map((int) => (
                  <Badge key={int} variant="secondary" className="text-[10px] px-1.5 py-0">
                    {int}
                  </Badge>
                ))}
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Last: {agent.lastActivity}</span>
                <span>Context: {agent.contextUsage}%</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

function AgentDetail({ agent, onBack }: { agent: Agent; onBack: () => void }) {
  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <div className="flex items-center gap-3 px-4 lg:px-6">
        <Button variant="ghost" size="icon" onClick={onBack} className="size-8">
          <IconChevronLeft className="size-4" />
        </Button>
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10">
            <IconRobot className="size-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">{agent.name}</h2>
            <p className="text-sm text-muted-foreground">{agent.role}</p>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="outline" className="gap-1.5">
            <IconPlayerPlay className="size-3.5" />
            Run Task
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5">
            <IconSettings className="size-3.5" />
            Configure
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5 text-destructive hover:text-destructive">
            <IconTrash className="size-3.5" />
            Remove
          </Button>
        </div>
      </div>

      <div className="px-4 lg:px-6">
        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="tasks">Tasks</TabsTrigger>
            <TabsTrigger value="permissions">Permissions</TabsTrigger>
            <TabsTrigger value="skills">Skills</TabsTrigger>
            <TabsTrigger value="logs">Logs</TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            <div className="grid grid-cols-1 gap-4 pt-4 md:grid-cols-2">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium">Context Window</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Usage</span>
                    <span className="font-mono text-foreground">{agent.contextUsage}%</span>
                  </div>
                  <Progress value={agent.contextUsage} className="h-2" />
                  <p className="text-xs text-muted-foreground">
                    {Math.round(agent.contextUsage * 1.28)}k / 128k tokens used
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium">Statistics</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Tasks completed</span>
                    <span className="text-foreground">{agent.tasksCompleted}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Success rate</span>
                    <span className="text-foreground">94.2%</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Avg. task time</span>
                    <span className="text-foreground">3.2 min</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Last activity</span>
                    <span className="text-foreground">{agent.lastActivity}</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="tasks">
            <div className="flex flex-col gap-3 pt-4">
              {taskHistory.map((task, i) => (
                <div key={i} className="flex items-start gap-3 rounded-lg border bg-secondary/30 p-3">
                  <span
                    className={`mt-1 status-dot ${
                      task.status === "success"
                        ? "status-dot-active"
                        : task.status === "warning"
                        ? "status-dot-idle"
                        : "status-dot-error"
                    }`}
                  />
                  <div className="flex flex-1 items-center justify-between">
                    <span className="text-sm text-foreground">{task.task}</span>
                    <span className="text-xs text-muted-foreground">{task.time}</span>
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="permissions">
            <div className="flex flex-col gap-3 pt-4">
              {[
                { label: "Read repository code", enabled: true },
                { label: "Write/push to branches", enabled: true },
                { label: "Create pull requests", enabled: true },
                { label: "Merge pull requests", enabled: false },
                { label: "Access secrets/env vars", enabled: false },
                { label: "Deploy to production", enabled: false },
                { label: "Modify CI/CD pipelines", enabled: true },
              ].map((perm, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg border p-3">
                  <div className="flex items-center gap-2">
                    <IconShield className="size-4 text-muted-foreground" />
                    <span className="text-sm text-foreground">{perm.label}</span>
                  </div>
                  <Switch defaultChecked={perm.enabled} />
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="skills">
            <div className="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-2">
              {agent.skills.map((skill) => (
                <div key={skill} className="flex items-center gap-3 rounded-lg border p-3">
                  <IconPuzzle className="size-4 text-primary" />
                  <span className="text-sm text-foreground">{skill}</span>
                  <Badge variant="secondary" className="ml-auto text-[10px]">Active</Badge>
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="logs">
            <div className="flex flex-col gap-2 pt-4">
              <Card>
                <CardContent className="p-4">
                  <pre className="max-h-64 overflow-auto rounded-lg bg-secondary p-4 font-mono text-xs text-muted-foreground">
{`[2026-02-19 14:32:01] INFO  Agent initialized
[2026-02-19 14:32:02] INFO  Connected to GitHub: devcontrol/main-app
[2026-02-19 14:32:05] INFO  Scanning open issues...
[2026-02-19 14:32:12] INFO  Found 3 actionable issues
[2026-02-19 14:32:15] INFO  Starting task: Fix #432 - NPE in auth flow
[2026-02-19 14:34:22] INFO  Generated fix, creating PR...
[2026-02-19 14:34:28] INFO  PR #891 created successfully
[2026-02-19 14:34:30] INFO  Task completed in 2m 15s`}
                  </pre>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
