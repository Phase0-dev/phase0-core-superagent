"use client"

import * as React from "react"
import {
  IconPuzzle,
  IconDownload,
  IconLink,
  IconPlus,
  IconSearch,
  IconRefresh,
  IconTrash,
  IconExternalLink,
  IconChevronLeft,
  IconSettings,
  IconHistory,
  IconShield,
  IconActivity,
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
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

interface Skill {
  id: string
  name: string
  version: string
  description: string
  permissions: string[]
  usageCount: number
  enabled: boolean
  category: string
  hasUpdate: boolean
}

const skills: Skill[] = [
  {
    id: "1", name: "Code Analysis", version: "2.4.1", description: "Deep static analysis with AST parsing and pattern detection",
    permissions: ["Read Code", "Read Config"], usageCount: 1243, enabled: true, category: "Analysis", hasUpdate: false,
  },
  {
    id: "2", name: "Test Generation", version: "1.8.0", description: "Automatic unit and integration test generation",
    permissions: ["Read Code", "Write Code"], usageCount: 892, enabled: true, category: "Testing", hasUpdate: true,
  },
  {
    id: "3", name: "Git Operations", version: "3.1.2", description: "Branch management, commit, push, and PR operations",
    permissions: ["Read Code", "Write Code", "Git Access"], usageCount: 2341, enabled: true, category: "DevOps", hasUpdate: false,
  },
  {
    id: "4", name: "CI/CD Pipeline", version: "1.2.0", description: "Build, test, and deployment pipeline management",
    permissions: ["Read Config", "Write Config", "Deploy"], usageCount: 567, enabled: true, category: "DevOps", hasUpdate: false,
  },
  {
    id: "5", name: "Security Scan", version: "2.0.3", description: "CVE detection, dependency audit, and SAST scanning",
    permissions: ["Read Code", "Read Config", "Network"], usageCount: 234, enabled: false, category: "Security", hasUpdate: true,
  },
  {
    id: "6", name: "Documentation", version: "1.5.0", description: "Auto-generate JSDoc, README, and API documentation",
    permissions: ["Read Code", "Write Code"], usageCount: 456, enabled: true, category: "Writing", hasUpdate: false,
  },
  {
    id: "7", name: "Refactor Engine", version: "2.1.0", description: "Automated code refactoring with complexity reduction",
    permissions: ["Read Code", "Write Code"], usageCount: 678, enabled: true, category: "Analysis", hasUpdate: false,
  },
  {
    id: "8", name: "Environment Manager", version: "1.0.2", description: "Environment variable and secret management",
    permissions: ["Read Config", "Write Config", "Secrets"], usageCount: 123, enabled: true, category: "DevOps", hasUpdate: true,
  },
]

const categories = ["All", "Analysis", "Testing", "DevOps", "Security", "Writing"]

export function SkillsSection() {
  const [search, setSearch] = React.useState("")
  const [category, setCategory] = React.useState("All")
  const [selectedSkill, setSelectedSkill] = React.useState<Skill | null>(null)

  const filtered = skills.filter((s) => {
    const matchSearch = s.name.toLowerCase().includes(search.toLowerCase())
    const matchCategory = category === "All" || s.category === category
    return matchSearch && matchCategory
  })

  if (selectedSkill) {
    return <SkillDetail skill={selectedSkill} onBack={() => setSelectedSkill(null)} />
  }

  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <div className="flex flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between lg:px-6">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Skills</h2>
          <p className="text-sm text-muted-foreground">{skills.length} installed skills</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="gap-1.5">
            <IconDownload className="size-3.5" />
            Marketplace
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5">
            <IconLink className="size-3.5" />
            Install URL
          </Button>
          <Button size="sm" className="gap-1.5">
            <IconPlus className="size-3.5" />
            Custom Skill
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 px-4 sm:flex-row sm:items-center lg:px-6">
        <div className="relative flex-1">
          <IconSearch className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search skills..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 gap-4 px-4 md:grid-cols-2 lg:px-6 xl:grid-cols-3">
        {filtered.map((skill) => (
          <Card
            key={skill.id}
            className="cursor-pointer transition-colors hover:bg-accent/50"
            onClick={() => setSelectedSkill(skill)}
          >
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10">
                    <IconPuzzle className="size-4 text-primary" />
                  </div>
                  <div>
                    <CardTitle className="text-sm">{skill.name}</CardTitle>
                    <CardDescription className="text-xs">v{skill.version}</CardDescription>
                  </div>
                </div>
                <Switch checked={skill.enabled} onClick={(e) => e.stopPropagation()} />
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-xs text-muted-foreground line-clamp-2">{skill.description}</p>
              <div className="flex flex-wrap gap-1">
                {skill.permissions.map((p) => (
                  <Badge key={p} variant="secondary" className="text-[10px] px-1.5 py-0">{p}</Badge>
                ))}
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{skill.usageCount} uses</span>
                <div className="flex items-center gap-2">
                  {skill.hasUpdate && (
                    <Badge className="bg-info text-info-foreground text-[10px] px-1.5 py-0">Update</Badge>
                  )}
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">{skill.category}</Badge>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

function SkillDetail({ skill, onBack }: { skill: Skill; onBack: () => void }) {
  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <div className="flex items-center gap-3 px-4 lg:px-6">
        <Button variant="ghost" size="icon" onClick={onBack} className="size-8">
          <IconChevronLeft className="size-4" />
        </Button>
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10">
            <IconPuzzle className="size-5 text-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-foreground">{skill.name}</h2>
              <Badge variant="outline" className="text-xs">v{skill.version}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{skill.description}</p>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {skill.hasUpdate && (
            <Button size="sm" variant="outline" className="gap-1.5">
              <IconRefresh className="size-3.5" />
              Update
            </Button>
          )}
          <Button size="sm" variant="outline" className="gap-1.5 text-destructive hover:text-destructive">
            <IconTrash className="size-3.5" />
            Remove
          </Button>
        </div>
      </div>

      <div className="px-4 lg:px-6">
        <Tabs defaultValue="docs">
          <TabsList>
            <TabsTrigger value="docs">Documentation</TabsTrigger>
            <TabsTrigger value="config">Configuration</TabsTrigger>
            <TabsTrigger value="access">Access Scope</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>

          <TabsContent value="docs">
            <Card className="mt-4">
              <CardContent className="p-6">
                <div className="prose prose-sm max-w-none text-foreground">
                  <h3 className="text-base font-semibold text-foreground">{skill.name}</h3>
                  <p className="text-sm text-muted-foreground">{skill.description}</p>
                  <h4 className="mt-4 text-sm font-medium text-foreground">Usage</h4>
                  <pre className="rounded-lg bg-secondary p-3 font-mono text-xs text-muted-foreground">
{`// This skill is automatically invoked by agents
// with the appropriate permissions.
agent.useSkill("${skill.name.toLowerCase().replace(/ /g, "-")}")`}
                  </pre>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="config">
            <div className="flex flex-col gap-3 pt-4">
              {["Verbosity Level", "Max Execution Time", "Auto-retry on Failure"].map((label) => (
                <div key={label} className="flex items-center justify-between rounded-lg border p-3">
                  <span className="text-sm text-foreground">{label}</span>
                  <Switch defaultChecked />
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="access">
            <div className="flex flex-col gap-3 pt-4">
              {skill.permissions.map((perm) => (
                <div key={perm} className="flex items-center gap-3 rounded-lg border p-3">
                  <IconShield className="size-4 text-muted-foreground" />
                  <span className="text-sm text-foreground">{perm}</span>
                  <Badge variant="secondary" className="ml-auto text-[10px]">Required</Badge>
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="activity">
            <Card className="mt-4">
              <CardContent className="p-4">
                <div className="flex flex-col gap-2">
                  {["Invoked 12 times today", "Last used by Bug Fixer agent", "Average execution: 1.2s", "Error rate: 0.3%"].map((line, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                      <IconActivity className="size-3.5" />
                      {line}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
