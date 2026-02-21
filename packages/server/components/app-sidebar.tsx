"use client"

import * as React from "react"
import {
  IconActivity,
  IconBolt,
  IconBrandGithub,
  IconBug,
  IconChartBar,
  IconCirclePlusFilled,
  IconCommand,
  IconDashboard,
  IconHelp,
  IconMessageChatbot,
  IconPlug,
  IconPuzzle,
  IconRocket,
  IconRobot,
  IconSearch,
  IconSettings,
} from "@tabler/icons-react"

import { useDashboard, type DashboardSection } from "@/lib/dashboard-context"
import { NavUser } from "@/components/nav-user"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarSeparator,
} from "@/components/ui/sidebar"
import { Badge } from "@/components/ui/badge"

const mainNav: { title: string; section: DashboardSection; icon: React.ElementType }[] = [
  { title: "Overview", section: "overview", icon: IconDashboard },
  { title: "Chat", section: "chat", icon: IconMessageChatbot },
  { title: "Agents", section: "agents", icon: IconRobot },
  { title: "Skills", section: "skills", icon: IconPuzzle },
  { title: "GitHub", section: "github", icon: IconBrandGithub },
  { title: "Deployments", section: "deployments", icon: IconRocket },
]

const secondaryNav: { title: string; section: DashboardSection; icon: React.ElementType; badge?: string }[] = [
  { title: "Issues & Errors", section: "issues", icon: IconBug, badge: "3" },
  { title: "Automations", section: "automations", icon: IconBolt },
  { title: "Integrations", section: "integrations", icon: IconPlug },
  { title: "Activity Log", section: "activity", icon: IconActivity },
]

const user = {
  name: "DevControl",
  email: "admin@devcontrol.io",
  avatar: "",
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { activeSection, setActiveSection, setCommandOpen } = useDashboard()

  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="data-[slot=sidebar-menu-button]:!p-1.5"
              onClick={() => setActiveSection("overview")}
            >
              <div className="flex size-6 items-center justify-center rounded-md bg-primary">
                <IconCommand className="!size-3.5 text-primary-foreground" />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-sidebar-accent-foreground">DevControl</span>
                <span className="text-[10px] leading-none text-sidebar-foreground">Autonomous Dev Center</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent className="flex flex-col gap-1">
            <SidebarMenu>
              <SidebarMenuItem className="flex items-center gap-2">
                <SidebarMenuButton
                  tooltip="New Agent"
                  className="bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground min-w-8 duration-200 ease-linear"
                  onClick={() => setActiveSection("agents")}
                >
                  <IconCirclePlusFilled />
                  <span>New Agent</span>
                </SidebarMenuButton>
                <button
                  onClick={() => setCommandOpen(true)}
                  className="flex size-8 shrink-0 items-center justify-center rounded-md border border-sidebar-border text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors group-data-[collapsible=icon]:opacity-0"
                >
                  <IconSearch className="size-4" />
                  <span className="sr-only">Search</span>
                </button>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Platform</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {mainNav.map((item) => (
                <SidebarMenuItem key={item.section}>
                  <SidebarMenuButton
                    tooltip={item.title}
                    isActive={activeSection === item.section}
                    onClick={() => setActiveSection(item.section)}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator />

        <SidebarGroup>
          <SidebarGroupLabel>Operations</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {secondaryNav.map((item) => (
                <SidebarMenuItem key={item.section}>
                  <SidebarMenuButton
                    tooltip={item.title}
                    isActive={activeSection === item.section}
                    onClick={() => setActiveSection(item.section)}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                    {item.badge && (
                      <Badge
                        variant="destructive"
                        className="ml-auto size-5 items-center justify-center rounded-full p-0 text-[10px]"
                      >
                        {item.badge}
                      </Badge>
                    )}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="mt-auto">
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  tooltip="Settings"
                  isActive={activeSection === "settings"}
                  onClick={() => setActiveSection("settings")}
                >
                  <IconSettings />
                  <span>Settings</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Help">
                  <IconHelp />
                  <span>Help & Docs</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <NavUser user={user} />
      </SidebarFooter>
    </Sidebar>
  )
}
