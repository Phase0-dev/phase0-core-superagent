"use client"

import * as React from "react"
import {
  IconGitPullRequest,
  IconGitBranch,
  IconGitCommit,
  IconAlertCircle,
  IconWebhook,
  IconRobot,
  IconCheck,
  IconX,
  IconDots,
  IconExternalLink,
  IconMessageCircle,
  IconGitMerge,
  IconCircleDot,
  IconChevronDown,
  IconRefresh,
  IconSearch,
  IconFilter,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"

interface PullRequest {
  id: number
  title: string
  number: number
  repo: string
  author: string
  status: "open" | "merged" | "closed"
  labels: { name: string; color: string }[]
  checks: "pass" | "fail" | "pending"
  comments: number
  summary: string
  branch: string
  createdAt: string
  reviewStatus: "approved" | "changes_requested" | "pending"
}

const pullRequests: PullRequest[] = [
  {
    id: 1, title: "feat: add tool prompt override support in .continuerc.json", number: 9314,
    repo: "continuedev/continue", author: "shanevcantwell", status: "open",
    labels: [{ name: "size:L", color: "bg-warning text-warning-foreground" }],
    checks: "pass", comments: 4, summary: "Adds the ability to customize tool prompts via config file, plus fixes two bugs that were causing prompt injection issues.",
    branch: "feat/tool-prompt-override", createdAt: "2h ago", reviewStatus: "approved",
  },
  {
    id: 2, title: "fix: compact conversation with dangling tool calls", number: 9465,
    repo: "continuedev/continue", author: "uinstinct", status: "open",
    labels: [{ name: "size:M", color: "bg-warning text-warning-foreground" }],
    checks: "pass", comments: 2, summary: "Fixes conversation compaction when there are tool calls without corresponding responses, preventing context corruption.",
    branch: "fix/dangling-tools", createdAt: "5h ago", reviewStatus: "pending",
  },
  {
    id: 3, title: "[Snyk] Upgrade react-hook-form from 7.62.0 to 7.69.0", number: 9588,
    repo: "continuedev/continue", author: "sestinj", status: "open",
    labels: [{ name: "size:XS", color: "bg-success text-success-foreground" }],
    checks: "pass", comments: 0, summary: "Automated dependency upgrade. No breaking changes detected.",
    branch: "snyk-upgrade-react-hook-form", createdAt: "1d ago", reviewStatus: "pending",
  },
  {
    id: 4, title: "[Snyk] Upgrade @tiptap/extension-mention from 2.2.4 to 2.5.0", number: 9589,
    repo: "continuedev/continue", author: "sestinj", status: "open",
    labels: [{ name: "size:XS", color: "bg-success text-success-foreground" }],
    checks: "fail", comments: 2, summary: "Dependency upgrade with minor API change in mention extension. Needs compatibility review.",
    branch: "snyk-upgrade-tiptap", createdAt: "1d ago", reviewStatus: "changes_requested",
  },
  {
    id: 5, title: "refactor: extract shared LLM provider interface", number: 9401,
    repo: "continuedev/continue", author: "devcontrol-bot", status: "open",
    labels: [{ name: "size:L", color: "bg-warning text-warning-foreground" }, { name: "ai-generated", color: "bg-primary text-primary-foreground" }],
    checks: "pending", comments: 6, summary: "AI-generated refactoring to extract a shared interface for all LLM providers, reducing code duplication by 40%.",
    branch: "refactor/llm-interface", createdAt: "3h ago", reviewStatus: "pending",
  },
]

const issues = [
  { id: 1, title: "Memory leak in long-running agent sessions", number: 423, labels: ["bug", "critical"], status: "open", author: "admin" },
  { id: 2, title: "Add support for custom model endpoints", number: 418, labels: ["enhancement"], status: "open", author: "user1" },
  { id: 3, title: "WebSocket disconnects after 30 min idle", number: 412, labels: ["bug"], status: "open", author: "user2" },
  { id: 4, title: "Rate limiting not applied to webhook endpoints", number: 405, labels: ["security"], status: "open", author: "admin" },
]

const commits = [
  { sha: "a3f2b1c", message: "fix: resolve auth middleware NPE", author: "Bug Fixer Bot", time: "2m ago" },
  { sha: "e7d4f2a", message: "refactor: simplify WebSocket handler", author: "Refactorer Bot", time: "14m ago" },
  { sha: "b1c3e5d", message: "chore: update dependencies", author: "sestinj", time: "1h ago" },
  { sha: "f9a2c4b", message: "feat: add streaming response support", author: "shanevcantwell", time: "2h ago" },
  { sha: "d6e8f1a", message: "test: add integration tests for LLM providers", author: "uinstinct", time: "3h ago" },
]

export function GithubSection() {
  const [selectedPR, setSelectedPR] = React.useState<PullRequest | null>(pullRequests[0])

  return (
    <div className="flex flex-col gap-0 py-0 md:py-0">
      {/* Top controls */}
      <div className="flex items-center justify-between border-b px-4 py-3 lg:px-6">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-foreground">continuedev/continue</span>
          <Badge variant="outline" className="gap-1 text-xs font-normal">
            <IconGitBranch className="size-3" />
            main
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="gap-1.5">
            <IconRefresh className="size-3.5" />
            Sync
          </Button>
        </div>
      </div>

      <Tabs defaultValue="prs" className="flex flex-col">
        <div className="border-b px-4 lg:px-6">
          <TabsList className="h-auto bg-transparent p-0">
            <TabsTrigger value="prs" className="rounded-none border-b-2 border-transparent px-4 py-2.5 text-sm data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">
              <IconGitPullRequest className="mr-1.5 size-4" />
              Pull Requests
              <Badge className="ml-1.5 size-5 items-center justify-center rounded-full bg-foreground p-0 text-[10px] text-background">{pullRequests.length}</Badge>
            </TabsTrigger>
            <TabsTrigger value="issues" className="rounded-none border-b-2 border-transparent px-4 py-2.5 text-sm data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">
              <IconAlertCircle className="mr-1.5 size-4" />
              Issues
              <Badge className="ml-1.5 size-5 items-center justify-center rounded-full bg-foreground p-0 text-[10px] text-background">{issues.length}</Badge>
            </TabsTrigger>
            <TabsTrigger value="commits" className="rounded-none border-b-2 border-transparent px-4 py-2.5 text-sm data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">
              <IconGitCommit className="mr-1.5 size-4" />
              Commits
            </TabsTrigger>
            <TabsTrigger value="webhooks" className="rounded-none border-b-2 border-transparent px-4 py-2.5 text-sm data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">
              <IconWebhook className="mr-1.5 size-4" />
              Webhooks
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="prs" className="mt-0">
          {/* GitHub-style list + detail layout */}
          <div className="flex min-h-[calc(100svh-12rem)]">
            {/* Left list */}
            <div className="flex w-full flex-col border-r md:w-[420px] md:shrink-0 lg:w-[480px]">
              <div className="flex items-center gap-2 border-b px-4 py-2">
                <div className="relative flex-1">
                  <IconSearch className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input placeholder="Filter pull requests..." className="h-8 pl-8 text-xs" />
                </div>
                <Button variant="outline" size="sm" className="h-8 gap-1 text-xs">
                  <IconFilter className="size-3" />
                  Filter
                </Button>
              </div>
              <ScrollArea className="flex-1">
                {pullRequests.map((pr) => (
                  <button
                    key={pr.id}
                    onClick={() => setSelectedPR(pr)}
                    className={`flex w-full flex-col gap-2 border-b px-4 py-3 text-left transition-colors hover:bg-accent/50 ${
                      selectedPR?.id === pr.id ? "bg-accent" : ""
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <IconGitPullRequest
                        className={`mt-0.5 size-4 shrink-0 ${
                          pr.status === "merged" ? "text-primary" : pr.status === "open" ? "text-success" : "text-destructive"
                        }`}
                      />
                      <div className="flex flex-col gap-1">
                        <span className="text-sm font-medium text-foreground leading-snug">{pr.title}</span>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{pr.repo}</span>
                          <span>#{pr.number}</span>
                          <span>{pr.author}</span>
                        </div>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {pr.labels.map((label) => (
                            <Badge key={label.name} className={`${label.color} text-[10px] px-1.5 py-0 font-normal`}>
                              {label.name}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </ScrollArea>
            </div>

            {/* Right detail panel */}
            <div className="hidden flex-1 flex-col md:flex">
              {selectedPR ? (
                <PRDetail pr={selectedPR} />
              ) : (
                <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
                  Select a pull request to view details
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="issues" className="mt-0">
          <div className="flex flex-col gap-0">
            {issues.map((issue) => (
              <div key={issue.id} className="flex items-start gap-3 border-b px-4 py-3 lg:px-6">
                <IconCircleDot className="mt-0.5 size-4 shrink-0 text-success" />
                <div className="flex flex-1 flex-col gap-1">
                  <span className="text-sm font-medium text-foreground">{issue.title}</span>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>#{issue.number}</span>
                    <span>opened by {issue.author}</span>
                    <div className="flex gap-1">
                      {issue.labels.map((l) => (
                        <Badge key={l} variant="secondary" className="text-[10px] px-1.5 py-0">{l}</Badge>
                      ))}
                    </div>
                  </div>
                </div>
                <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                  <IconRobot className="size-3" />
                  Let AI Handle
                </Button>
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="commits" className="mt-0">
          <div className="flex flex-col gap-0">
            {commits.map((commit) => (
              <div key={commit.sha} className="flex items-center gap-3 border-b px-4 py-3 lg:px-6">
                <IconGitCommit className="size-4 shrink-0 text-muted-foreground" />
                <div className="flex flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">{commit.message}</span>
                  <span className="text-xs text-muted-foreground">{commit.author} -- {commit.time}</span>
                </div>
                <code className="rounded bg-secondary px-2 py-0.5 font-mono text-xs text-muted-foreground">
                  {commit.sha}
                </code>
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="webhooks" className="mt-0">
          <div className="flex flex-col gap-4 p-4 lg:p-6">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Active Webhooks</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {[
                  { url: "https://devcontrol.io/api/webhook/push", events: "push, pull_request", status: "active" },
                  { url: "https://devcontrol.io/api/webhook/issues", events: "issues, issue_comment", status: "active" },
                  { url: "https://devcontrol.io/api/webhook/deploy", events: "deployment, deployment_status", status: "error" },
                ].map((wh, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-lg border p-3">
                    <span className={`status-dot ${wh.status === "active" ? "status-dot-active" : "status-dot-error"}`} />
                    <div className="flex flex-1 flex-col gap-0.5">
                      <code className="font-mono text-xs text-foreground">{wh.url}</code>
                      <span className="text-xs text-muted-foreground">{wh.events}</span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function PRDetail({ pr }: { pr: PullRequest }) {
  return (
    <ScrollArea className="flex-1">
      <div className="flex flex-col gap-4 p-6">
        {/* Header */}
        <div className="flex items-start gap-3">
          <IconGitPullRequest className="mt-1 size-5 text-success" />
          <div className="flex flex-col gap-1">
            <h3 className="text-base font-semibold text-foreground leading-snug">{pr.title}</h3>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>{pr.repo}</span>
              <span>#{pr.number}</span>
            </div>
          </div>
        </div>

        <Separator />

        {/* Summary */}
        <div>
          <h4 className="mb-2 text-sm font-semibold text-foreground">Summary</h4>
          <p className="text-sm leading-relaxed text-muted-foreground">{pr.summary}</p>
        </div>

        <Separator />

        {/* Status badges */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
              pr.reviewStatus === "approved" ? "border-success/30 bg-success/10" : pr.reviewStatus === "changes_requested" ? "border-destructive/30 bg-destructive/10" : "border-border"
            }`}>
              {pr.reviewStatus === "approved" ? (
                <>
                  <IconCheck className="size-4 text-success" />
                  <span className="text-sm font-medium text-success">Approved</span>
                </>
              ) : pr.reviewStatus === "changes_requested" ? (
                <>
                  <IconX className="size-4 text-destructive" />
                  <span className="text-sm font-medium text-destructive">Changes Requested</span>
                </>
              ) : (
                <>
                  <IconCircleDot className="size-4 text-warning" />
                  <span className="text-sm font-medium text-warning">Review Pending</span>
                </>
              )}
            </div>
          </div>

          {/* Checks */}
          <div className="flex items-center gap-2">
            {pr.checks === "pass" ? (
              <IconCheck className="size-4 text-success" />
            ) : pr.checks === "fail" ? (
              <IconX className="size-4 text-destructive" />
            ) : (
              <IconCircleDot className="size-4 text-warning" />
            )}
            <span className="text-sm text-foreground">
              Checks {pr.checks === "pass" ? "passed" : pr.checks === "fail" ? "failing" : "running"}
            </span>
          </div>

          {/* Comments */}
          <div className="flex items-center gap-2">
            <IconMessageCircle className="size-4 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">{pr.comments} comments</span>
          </div>
        </div>

        <Separator />

        {/* Actions */}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="gap-1.5">
            <IconGitMerge className="size-3.5" />
            Merge
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5">
            <IconRobot className="size-3.5" />
            Let AI Handle
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5">
            <IconExternalLink className="size-3.5" />
            View on GitHub
          </Button>
        </div>
      </div>
    </ScrollArea>
  )
}
