"use client"

import {
  IconActivity,
  IconBolt,
  IconBrandGithub,
  IconBug,
  IconDashboard,
  IconMessageChatbot,
  IconPlug,
  IconPuzzle,
  IconRocket,
  IconRobot,
  IconSettings,
} from "@tabler/icons-react"

import { useDashboard, type DashboardSection } from "@/lib/dashboard-context"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"

const navItems: { title: string; section: DashboardSection; icon: React.ElementType }[] = [
  { title: "Overview", section: "overview", icon: IconDashboard },
  { title: "Chat", section: "chat", icon: IconMessageChatbot },
  { title: "Agents", section: "agents", icon: IconRobot },
  { title: "Skills", section: "skills", icon: IconPuzzle },
  { title: "GitHub", section: "github", icon: IconBrandGithub },
  { title: "Deployments", section: "deployments", icon: IconRocket },
  { title: "Issues & Errors", section: "issues", icon: IconBug },
  { title: "Automations", section: "automations", icon: IconBolt },
  { title: "Integrations", section: "integrations", icon: IconPlug },
  { title: "Activity Log", section: "activity", icon: IconActivity },
  { title: "Settings", section: "settings", icon: IconSettings },
]

export function CommandPalette() {
  const { commandOpen, setCommandOpen, setActiveSection } = useDashboard()

  const handleSelect = (section: DashboardSection) => {
    setActiveSection(section)
    setCommandOpen(false)
  }

  return (
    <CommandDialog open={commandOpen} onOpenChange={setCommandOpen}>
      <CommandInput placeholder="Search sections, agents, commands..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        <CommandGroup heading="Navigation">
          {navItems.map((item) => (
            <CommandItem
              key={item.section}
              onSelect={() => handleSelect(item.section)}
              className="gap-2"
            >
              <item.icon className="size-4" />
              <span>{item.title}</span>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Quick Actions">
          <CommandItem onSelect={() => handleSelect("agents")} className="gap-2">
            <IconRobot className="size-4" />
            <span>Create New Agent</span>
          </CommandItem>
          <CommandItem onSelect={() => handleSelect("automations")} className="gap-2">
            <IconBolt className="size-4" />
            <span>Create Automation</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
