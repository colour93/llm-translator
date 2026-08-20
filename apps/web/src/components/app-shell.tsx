import {
  BriefcaseBusinessIcon,
  CpuIcon,
  LanguagesIcon,
  MoonIcon,
  NetworkIcon,
  Settings2Icon,
  SunIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const navigation = [
  { label: "Projects", href: "/projects", icon: BriefcaseBusinessIcon },
  { label: "Jobs", href: "/jobs", icon: NetworkIcon },
  { label: "Providers", href: "/providers", icon: CpuIcon },
  { label: "Profiles", href: "/profiles", icon: Settings2Icon },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="lg"
                render={<Link to="/projects" aria-label="llm-translator 首页" />}
              >
                <span className="flex size-8 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
                  <LanguagesIcon />
                </span>
                <span className="grid flex-1 text-left leading-tight">
                  <span className="font-display text-base font-semibold">llm-translator</span>
                  <span className="text-xs text-sidebar-foreground/60">Localization ops</span>
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {navigation.map((item) => (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      isActive={location.pathname.startsWith(item.href)}
                      tooltip={item.label}
                      render={<Link to={item.href} />}
                    >
                      <item.icon />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <div className="flex items-center justify-between gap-2 group-data-[collapsible=icon]:justify-center">
            <span className="font-mono text-[10px] text-sidebar-foreground/50 group-data-[collapsible=icon]:hidden">
              LOCAL / SQLITE
            </span>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Toggle color theme"
                    onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                  />
                }
              >
                {resolvedTheme === "dark" ? <SunIcon /> : <MoonIcon />}
              </TooltipTrigger>
              <TooltipContent>Toggle theme</TooltipContent>
            </Tooltip>
          </div>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset>
        <div className="sticky top-0 flex h-12 items-center border-b bg-background/85 px-4 backdrop-blur-sm md:hidden">
          <SidebarTrigger />
        </div>
        <main className="mx-auto flex w-full max-w-[1500px] flex-1 flex-col gap-8 p-5 sm:p-8 lg:p-10">
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
