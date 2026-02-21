"use client"

import * as React from "react"
import {
  IconSettings,
  IconUser,
  IconBell,
  IconPalette,
  IconKey,
  IconCode,
  IconTrash,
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
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export function SettingsSection() {
  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <div className="px-4 lg:px-6">
        <h2 className="text-lg font-semibold text-foreground">Settings</h2>
        <p className="text-sm text-muted-foreground">Configure your DevControl environment</p>
      </div>

      <div className="px-4 lg:px-6">
        <Tabs defaultValue="general">
          <TabsList>
            <TabsTrigger value="general">General</TabsTrigger>
            <TabsTrigger value="notifications">Notifications</TabsTrigger>
            <TabsTrigger value="api">API Keys</TabsTrigger>
            <TabsTrigger value="advanced">Advanced</TabsTrigger>
          </TabsList>

          <TabsContent value="general">
            <div className="flex flex-col gap-6 pt-4">
              {/* Profile */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <IconUser className="size-4" />
                    Profile
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="workspace-name">Workspace Name</Label>
                      <Input id="workspace-name" defaultValue="DevControl" />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="workspace-email">Admin Email</Label>
                      <Input id="workspace-email" defaultValue="admin@devcontrol.io" type="email" />
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="project-url">Project URL</Label>
                    <Input id="project-url" defaultValue="https://github.com/devcontrol/main-app" />
                  </div>
                  <Button size="sm" className="self-start">Save Changes</Button>
                </CardContent>
              </Card>

              {/* Appearance */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <IconPalette className="size-4" />
                    Appearance
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Theme</Label>
                      <p className="text-xs text-muted-foreground">Choose your preferred color scheme</p>
                    </div>
                    <Select defaultValue="dark">
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="dark">Dark</SelectItem>
                        <SelectItem value="light">Light</SelectItem>
                        <SelectItem value="system">System</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Compact Mode</Label>
                      <p className="text-xs text-muted-foreground">Reduce spacing and padding in the UI</p>
                    </div>
                    <Switch />
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="notifications">
            <div className="flex flex-col gap-6 pt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <IconBell className="size-4" />
                    Notification Preferences
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {[
                    { label: "Agent task completed", desc: "Get notified when an agent finishes a task", enabled: true },
                    { label: "Deployment status", desc: "Notifications for successful or failed deployments", enabled: true },
                    { label: "Critical errors", desc: "Immediate alerts for critical severity issues", enabled: true },
                    { label: "PR review reminders", desc: "Reminders for pending pull request reviews", enabled: false },
                    { label: "Security alerts", desc: "New CVE detections and security patches", enabled: true },
                    { label: "Weekly digest", desc: "Summary of all agent and automation activity", enabled: false },
                  ].map((item, i) => (
                    <div key={i} className="flex items-center justify-between">
                      <div>
                        <Label>{item.label}</Label>
                        <p className="text-xs text-muted-foreground">{item.desc}</p>
                      </div>
                      <Switch defaultChecked={item.enabled} />
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="api">
            <div className="flex flex-col gap-6 pt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <IconKey className="size-4" />
                    API Keys
                  </CardTitle>
                  <CardDescription>Manage API keys for external access</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {[
                    { name: "Production API Key", key: "dc_prod_****...x9f2", created: "Jan 15, 2026" },
                    { name: "CI/CD Pipeline Key", key: "dc_ci_****...k3m1", created: "Feb 1, 2026" },
                  ].map((apiKey, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg border p-3">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-sm font-medium text-foreground">{apiKey.name}</span>
                        <code className="font-mono text-xs text-muted-foreground">{apiKey.key}</code>
                        <span className="text-[10px] text-muted-foreground">Created {apiKey.created}</span>
                      </div>
                      <Button size="sm" variant="outline" className="gap-1 text-xs text-destructive hover:text-destructive">
                        <IconTrash className="size-3" />
                        Revoke
                      </Button>
                    </div>
                  ))}
                  <Button size="sm" variant="outline" className="self-start gap-1.5">
                    <IconKey className="size-3.5" />
                    Generate New Key
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="advanced">
            <div className="flex flex-col gap-6 pt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <IconCode className="size-4" />
                    Advanced Settings
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Debug Mode</Label>
                      <p className="text-xs text-muted-foreground">Enable verbose logging for all agents</p>
                    </div>
                    <Switch />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Auto-approve safe fixes</Label>
                      <p className="text-xs text-muted-foreground">Automatically merge PRs with only dependency updates</p>
                    </div>
                    <Switch defaultChecked />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Rate Limit</Label>
                      <p className="text-xs text-muted-foreground">Max API calls per minute per agent</p>
                    </div>
                    <Select defaultValue="60">
                      <SelectTrigger className="w-24">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="30">30/min</SelectItem>
                        <SelectItem value="60">60/min</SelectItem>
                        <SelectItem value="120">120/min</SelectItem>
                        <SelectItem value="unlimited">No limit</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Separator />
                  <div>
                    <h4 className="text-sm font-medium text-destructive">Danger Zone</h4>
                    <p className="mb-3 text-xs text-muted-foreground">Irreversible actions</p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" className="text-destructive hover:text-destructive">
                        Reset All Agents
                      </Button>
                      <Button size="sm" variant="outline" className="text-destructive hover:text-destructive">
                        Delete Workspace
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
