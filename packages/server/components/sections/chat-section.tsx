"use client"

import * as React from "react"
import { useChat } from "@ai-sdk/react"
import { DefaultChatTransport } from "ai"
import type { UIMessage } from "ai"
import {
  IconSend,
  IconRobot,
  IconUser,
  IconBrain,
  IconCode,
  IconBug,
  IconBuildingArch,
  IconChevronDown,
  IconChevronUp,
  IconLoader2,
  IconTrash,
  IconCopy,
  IconCheck,
  IconSparkles,
  IconAdjustments,
} from "@tabler/icons-react"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

type ChatMode = "general" | "code" | "debug" | "architect"

interface ModelOption {
  id: string
  name: string
  provider: string
  description: string
}

const models: ModelOption[] = [
  { id: "openai/gpt-4o-mini", name: "GPT-4o Mini", provider: "OpenAI", description: "Fast and efficient" },
  { id: "openai/gpt-4o", name: "GPT-4o", provider: "OpenAI", description: "Balanced performance" },
  { id: "anthropic/claude-sonnet-4-20250514", name: "Claude Sonnet 4", provider: "Anthropic", description: "Strong reasoning" },
  { id: "anthropic/claude-haiku-3.5-20241022", name: "Claude Haiku 3.5", provider: "Anthropic", description: "Fast responses" },
]

const modes: { id: ChatMode; label: string; icon: React.ElementType; description: string }[] = [
  { id: "general", label: "General", icon: IconSparkles, description: "General-purpose assistant" },
  { id: "code", label: "Code", icon: IconCode, description: "Code writing and review" },
  { id: "debug", label: "Debug", icon: IconBug, description: "Debugging with reasoning" },
  { id: "architect", label: "Architect", icon: IconBuildingArch, description: "System design with reasoning" },
]

function getUIMessageText(msg: UIMessage): string {
  if (!msg.parts || !Array.isArray(msg.parts)) return ""
  return msg.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("")
}

function getReasoningParts(msg: UIMessage) {
  if (!msg.parts || !Array.isArray(msg.parts)) return []
  return msg.parts.filter(
    (p): p is { type: "reasoning"; reasoning: string; details: Array<{ type: "text"; text: string }> } =>
      p.type === "reasoning"
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false)

  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }}
      className="inline-flex items-center justify-center rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
    >
      {copied ? <IconCheck className="size-3.5" /> : <IconCopy className="size-3.5" />}
    </button>
  )
}

function ThinkingBlock({ reasoning }: { reasoning: string }) {
  const [expanded, setExpanded] = React.useState(false)

  if (!reasoning) return null

  return (
    <div className="mb-3 rounded-lg border border-border/60 bg-muted/30">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <IconBrain className="size-3.5 shrink-0" />
        <span className="font-medium">Reasoning</span>
        <span className="ml-auto">
          {expanded ? <IconChevronUp className="size-3.5" /> : <IconChevronDown className="size-3.5" />}
        </span>
      </button>
      {expanded && (
        <div className="border-t border-border/60 px-3 py-2">
          <p className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-muted-foreground">{reasoning}</p>
        </div>
      )}
    </div>
  )
}

function StreamingIndicator() {
  return (
    <div className="flex items-center gap-1.5 py-1">
      <span className="size-1.5 animate-pulse rounded-full bg-foreground/60" style={{ animationDelay: "0ms" }} />
      <span className="size-1.5 animate-pulse rounded-full bg-foreground/60" style={{ animationDelay: "150ms" }} />
      <span className="size-1.5 animate-pulse rounded-full bg-foreground/60" style={{ animationDelay: "300ms" }} />
    </div>
  )
}

function MessageContent({ text }: { text: string }) {
  const parts = text.split(/(```[\s\S]*?```)/g)

  return (
    <div className="prose-sm max-w-none text-sm leading-relaxed text-foreground">
      {parts.map((part, i) => {
        if (part.startsWith("```") && part.endsWith("```")) {
          const lines = part.slice(3, -3).split("\n")
          const lang = lines[0]?.trim() || ""
          const code = lines.slice(lang ? 1 : 0).join("\n")
          return (
            <div key={i} className="group my-3 overflow-hidden rounded-lg border border-border bg-muted/50">
              <div className="flex items-center justify-between border-b border-border bg-muted/80 px-3 py-1.5">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  {lang || "code"}
                </span>
                <CopyButton text={code} />
              </div>
              <pre className="overflow-x-auto p-3">
                <code className="font-mono text-xs text-foreground">{code}</code>
              </pre>
            </div>
          )
        }

        return part.split("\n").map((line, j) => {
          if (line.startsWith("# ")) {
            return (
              <h1 key={`${i}-${j}`} className="mb-2 mt-4 text-lg font-bold text-foreground first:mt-0">
                {line.slice(2)}
              </h1>
            )
          }
          if (line.startsWith("## ")) {
            return (
              <h2 key={`${i}-${j}`} className="mb-2 mt-3 text-base font-semibold text-foreground first:mt-0">
                {line.slice(3)}
              </h2>
            )
          }
          if (line.startsWith("### ")) {
            return (
              <h3 key={`${i}-${j}`} className="mb-1 mt-2 text-sm font-semibold text-foreground first:mt-0">
                {line.slice(4)}
              </h3>
            )
          }
          if (line.startsWith("- ") || line.startsWith("* ")) {
            return (
              <div key={`${i}-${j}`} className="flex gap-2 py-0.5 pl-2">
                <span className="mt-1.5 size-1 shrink-0 rounded-full bg-foreground/40" />
                <span>{renderInlineCode(line.slice(2))}</span>
              </div>
            )
          }
          if (/^\d+\.\s/.test(line)) {
            const match = line.match(/^(\d+)\.\s(.*)/)
            if (match) {
              return (
                <div key={`${i}-${j}`} className="flex gap-2 py-0.5 pl-2">
                  <span className="shrink-0 text-muted-foreground">{match[1]}.</span>
                  <span>{renderInlineCode(match[2])}</span>
                </div>
              )
            }
          }
          if (line.startsWith("> ")) {
            return (
              <blockquote key={`${i}-${j}`} className="my-2 border-l-2 border-border pl-3 italic text-muted-foreground">
                {line.slice(2)}
              </blockquote>
            )
          }
          if (line.trim() === "") {
            return <div key={`${i}-${j}`} className="h-2" />
          }
          return (
            <p key={`${i}-${j}`} className="py-0.5">
              {renderInlineCode(line)}
            </p>
          )
        })
      })}
    </div>
  )
}

function renderInlineCode(text: string) {
  const parts = text.split(/(`[^`]+`)/)
  return parts.map((part, i) => {
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
          {part.slice(1, -1)}
        </code>
      )
    }
    // Handle bold
    const boldParts = part.split(/(\*\*[^*]+\*\*)/)
    return boldParts.map((bp, j) => {
      if (bp.startsWith("**") && bp.endsWith("**")) {
        return <strong key={`${i}-${j}`}>{bp.slice(2, -2)}</strong>
      }
      return <React.Fragment key={`${i}-${j}`}>{bp}</React.Fragment>
    })
  })
}

function ChatMessage({ message, isStreaming }: { message: UIMessage; isStreaming: boolean }) {
  const isUser = message.role === "user"
  const text = getUIMessageText(message)
  const reasoning = getReasoningParts(message)

  return (
    <div className={cn("flex gap-3 px-4 py-4", isUser ? "justify-end" : "justify-start")}>
      {!isUser && (
        <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <IconRobot className="size-4 text-primary" />
        </div>
      )}
      <div className={cn("flex max-w-[85%] flex-col md:max-w-[75%]", isUser && "items-end")}>
        {isUser ? (
          <div className="rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground">
            {text}
          </div>
        ) : (
          <div className="flex flex-col">
            {reasoning.map((r, i) => (
              <ThinkingBlock key={i} reasoning={"reasoning" in r ? r.reasoning : ""} />
            ))}
            {text ? (
              <MessageContent text={text} />
            ) : isStreaming ? (
              <StreamingIndicator />
            ) : null}
          </div>
        )}
      </div>
      {isUser && (
        <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted">
          <IconUser className="size-4 text-muted-foreground" />
        </div>
      )}
    </div>
  )
}

const suggestions = [
  "Review my React component for performance issues",
  "Design a microservices architecture for an e-commerce platform",
  "Help me debug a memory leak in Node.js",
  "Write a custom React hook for infinite scrolling",
]

export function ChatSection() {
  const [input, setInput] = React.useState("")
  const [selectedModel, setSelectedModel] = React.useState("openai/gpt-4o-mini")
  const [selectedMode, setSelectedMode] = React.useState<ChatMode>("general")
  const [showConfig, setShowConfig] = React.useState(false)
  const scrollRef = React.useRef<HTMLDivElement>(null)
  const textareaRef = React.useRef<HTMLTextAreaElement>(null)

  const transport = React.useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ id, messages }) => ({
          body: {
            messages,
            id,
            model: selectedModel,
            mode: selectedMode,
          },
        }),
      }),
    [selectedModel, selectedMode]
  )

  const { messages, sendMessage, status, setMessages } = useChat({ transport })

  const isLoading = status === "streaming" || status === "submitted"

  React.useEffect(() => {
    if (scrollRef.current) {
      const el = scrollRef.current
      el.scrollTop = el.scrollHeight
    }
  }, [messages, status])

  const handleSubmit = (text?: string) => {
    const msg = text || input.trim()
    if (!msg || isLoading) return
    sendMessage({ text: msg })
    setInput("")
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto"
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const handleTextareaInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    const ta = e.target
    ta.style.height = "auto"
    ta.style.height = Math.min(ta.scrollHeight, 160) + "px"
  }

  const currentModel = models.find((m) => m.id === selectedModel)

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-4 py-3 lg:px-6">
        <div className="flex items-center gap-3">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10">
            <IconRobot className="size-4 text-primary" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">DevControl AI</h2>
            <p className="text-xs text-muted-foreground">
              {currentModel?.name} -- {modes.find((m) => m.id === selectedMode)?.label} Mode
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className={cn("gap-1.5", showConfig && "bg-accent")}
                  onClick={() => setShowConfig(!showConfig)}
                >
                  <IconAdjustments className="size-4" />
                  <span className="hidden sm:inline">Configure</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Toggle model and mode settings</TooltipContent>
            </Tooltip>
          </TooltipProvider>
          {messages.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setMessages([])}
            >
              <IconTrash className="size-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </Button>
          )}
        </div>
      </div>

      {/* Configuration Panel */}
      {showConfig && (
        <div className="border-b border-border bg-muted/30 px-4 py-3 lg:px-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">Model</label>
              <Select value={selectedModel} onValueChange={setSelectedModel}>
                <SelectTrigger className="h-9 w-[220px] bg-background text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {models.map((model) => (
                    <SelectItem key={model.id} value={model.id}>
                      <div className="flex items-center gap-2">
                        <span>{model.name}</span>
                        <span className="text-xs text-muted-foreground">({model.provider})</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">Mode</label>
              <div className="flex gap-1">
                {modes.map((mode) => (
                  <TooltipProvider key={mode.id}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          onClick={() => setSelectedMode(mode.id)}
                          className={cn(
                            "flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors",
                            selectedMode === mode.id
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                          )}
                        >
                          <mode.icon className="size-3.5" />
                          <span className="hidden sm:inline">{mode.label}</span>
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>{mode.description}</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                ))}
              </div>
            </div>
            {(selectedMode === "debug" || selectedMode === "architect") && (
              <Badge variant="secondary" className="h-6 gap-1 self-end text-[10px]">
                <IconBrain className="size-3" />
                Thinking enabled
              </Badge>
            )}
          </div>
        </div>
      )}

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 py-12">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10">
              <IconRobot className="size-7 text-primary" />
            </div>
            <h3 className="mt-4 text-balance text-center text-lg font-semibold text-foreground">
              How can I help you today?
            </h3>
            <p className="mt-1 text-balance text-center text-sm text-muted-foreground">
              Ask me about code, debugging, architecture, or anything development-related.
            </p>
            <div className="mt-6 grid max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
              {suggestions.map((s, i) => (
                <button
                  key={i}
                  onClick={() => handleSubmit(s)}
                  className="rounded-lg border border-border bg-card px-3 py-2.5 text-left text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-border/40">
            {messages.map((message, i) => (
              <ChatMessage
                key={message.id}
                message={message}
                isStreaming={isLoading && i === messages.length - 1 && message.role === "assistant"}
              />
            ))}
            {isLoading && messages[messages.length - 1]?.role === "user" && (
              <div className="flex gap-3 px-4 py-4">
                <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <IconLoader2 className="size-4 animate-spin text-primary" />
                </div>
                <div className="flex items-center">
                  <StreamingIndicator />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Input Area */}
      <div className="border-t border-border bg-background px-4 py-3 lg:px-6">
        <div className="mx-auto flex max-w-4xl items-end gap-2">
          <div className="relative flex-1">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={handleTextareaInput}
              onKeyDown={handleKeyDown}
              placeholder={
                selectedMode === "code"
                  ? "Describe the code you need..."
                  : selectedMode === "debug"
                  ? "Paste your error or describe the bug..."
                  : selectedMode === "architect"
                  ? "Describe the system you want to design..."
                  : "Ask DevControl AI anything..."
              }
              rows={1}
              disabled={isLoading}
              className="flex w-full resize-none rounded-xl border border-input bg-muted/30 px-4 py-3 pr-12 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              style={{ minHeight: "48px", maxHeight: "160px" }}
            />
            <Button
              size="icon"
              onClick={() => handleSubmit()}
              disabled={!input.trim() || isLoading}
              className="absolute bottom-1.5 right-1.5 size-8 rounded-lg"
            >
              {isLoading ? <IconLoader2 className="size-4 animate-spin" /> : <IconSend className="size-4" />}
            </Button>
          </div>
        </div>
        <div className="mx-auto mt-2 flex max-w-4xl items-center justify-between">
          <p className="text-[10px] text-muted-foreground">
            {currentModel?.name} -- {modes.find((m) => m.id === selectedMode)?.label} Mode
            {(selectedMode === "debug" || selectedMode === "architect") && " -- Thinking enabled"}
          </p>
          <p className="text-[10px] text-muted-foreground">
            Shift+Enter for new line
          </p>
        </div>
      </div>
    </div>
  )
}
