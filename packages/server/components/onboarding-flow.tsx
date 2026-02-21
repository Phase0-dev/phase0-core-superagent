"use client"

import * as React from "react"
import {
  IconArrowRight,
  IconArrowLeft,
  IconBrandGithub,
  IconRobot,
  IconRocket,
  IconCommand,
  IconPlugConnected,
  IconCode,
} from "@tabler/icons-react"
import { useDashboard } from "@/lib/dashboard-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

const slides = [
  {
    icon: IconCommand,
    title: "Your Autonomous Development Control Center",
    description:
      "Manage AI agents, GitHub integrations, deployable skills, and automated workflows -- all from a single command center. Monitor your entire development pipeline with real-time insights.",
    features: [
      { icon: IconRobot, label: "AI Agents" },
      { icon: IconBrandGithub, label: "GitHub Integration" },
      { icon: IconPlugConnected, label: "Automations" },
    ],
  },
  {
    icon: IconRocket,
    title: "How It Works",
    description:
      "Install the CLI at your project root, connect your integrations, deploy agents, and monitor workflows. Everything stays in sync automatically.",
    steps: [
      "CLI installed at project root",
      "Connect integrations (GitHub, CI/CD, Slack)",
      "Deploy and configure agents",
      "Monitor workflows in real-time",
    ],
  },
  {
    icon: IconCode,
    title: "Choose Your Setup Path",
    description: "Get started by connecting an existing project or creating a brand new one from scratch.",
    isAction: true,
  },
]

export function OnboardingFlow() {
  const { setHasCompletedOnboarding } = useDashboard()
  const [currentSlide, setCurrentSlide] = React.useState(0)

  const slide = slides[currentSlide]

  const handleComplete = () => {
    setHasCompletedOnboarding(true)
  }

  return (
    <div className="flex min-h-svh items-center justify-center bg-background p-4">
      <div className="w-full max-w-2xl">
        {/* Progress dots */}
        <div className="mb-8 flex items-center justify-center gap-2">
          {slides.map((_, i) => (
            <button
              key={i}
              onClick={() => setCurrentSlide(i)}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                i === currentSlide
                  ? "w-8 bg-primary"
                  : i < currentSlide
                  ? "w-4 bg-primary/40"
                  : "w-4 bg-muted"
              }`}
              aria-label={`Go to slide ${i + 1}`}
            />
          ))}
        </div>

        <Card className="border-border/50 bg-card/80 backdrop-blur-sm">
          <CardContent className="flex flex-col items-center gap-6 p-8 text-center md:p-12">
            {/* Icon */}
            <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <slide.icon className="size-8" />
            </div>

            {/* Title and description */}
            <div className="flex flex-col gap-3">
              <h1 className="text-2xl font-bold text-foreground text-balance md:text-3xl">
                {slide.title}
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground md:text-base">
                {slide.description}
              </p>
            </div>

            {/* Slide-specific content */}
            {"features" in slide && slide.features && (
              <div className="flex flex-wrap items-center justify-center gap-3">
                {slide.features.map((f) => (
                  <div
                    key={f.label}
                    className="flex items-center gap-2 rounded-lg border bg-secondary/50 px-4 py-2 text-sm text-foreground"
                  >
                    <f.icon className="size-4 text-primary" />
                    {f.label}
                  </div>
                ))}
              </div>
            )}

            {"steps" in slide && slide.steps && (
              <div className="w-full max-w-sm">
                <ol className="flex flex-col gap-3 text-left">
                  {slide.steps.map((step, i) => (
                    <li key={i} className="flex items-start gap-3 text-sm text-muted-foreground">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {i + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {"isAction" in slide && slide.isAction && (
              <div className="flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
                <Button size="lg" className="gap-2" onClick={handleComplete}>
                  <IconBrandGithub className="size-4" />
                  Connect Existing Project
                </Button>
                <Button size="lg" variant="outline" className="gap-2" onClick={handleComplete}>
                  <IconRocket className="size-4" />
                  Start New Project
                </Button>
              </div>
            )}

            {/* Navigation */}
            {!("isAction" in slide && slide.isAction) && (
              <div className="flex items-center gap-3 pt-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCurrentSlide((p) => Math.max(0, p - 1))}
                  disabled={currentSlide === 0}
                  className="gap-1"
                >
                  <IconArrowLeft className="size-3.5" />
                  Back
                </Button>
                <Button
                  size="sm"
                  onClick={() => setCurrentSlide((p) => Math.min(slides.length - 1, p + 1))}
                  className="gap-1"
                >
                  Next
                  <IconArrowRight className="size-3.5" />
                </Button>
              </div>
            )}

            {/* Skip */}
            <button
              onClick={handleComplete}
              className="text-xs text-muted-foreground underline-offset-4 hover:underline"
            >
              Skip onboarding
            </button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
