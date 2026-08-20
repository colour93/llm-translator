import { ThemeProvider } from "next-themes";
import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { SWRConfig } from "swr";
import { AppShell } from "@/components/app-shell";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { apiFetcher } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";

const ProjectsPage = lazy(() =>
  import("@/pages/projects").then((module) => ({ default: module.ProjectsPage })),
);
const ProjectPage = lazy(() =>
  import("@/pages/project").then((module) => ({ default: module.ProjectPage })),
);
const JobsPage = lazy(() =>
  import("@/pages/jobs").then((module) => ({ default: module.JobsPage })),
);
const JobPage = lazy(() => import("@/pages/job").then((module) => ({ default: module.JobPage })));
const ProvidersPage = lazy(() =>
  import("@/pages/providers").then((module) => ({ default: module.ProvidersPage })),
);
const ProfilesPage = lazy(() =>
  import("@/pages/profiles").then((module) => ({ default: module.ProfilesPage })),
);

export function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <SWRConfig value={{ fetcher: apiFetcher, revalidateOnFocus: true, dedupingInterval: 1500 }}>
        <TooltipProvider>
          <AppShell>
            <Suspense fallback={<Skeleton className="h-[70vh]" />}>
              <Routes>
                <Route path="/projects" element={<ProjectsPage />} />
                <Route path="/projects/:projectId" element={<ProjectPage />} />
                <Route path="/jobs" element={<JobsPage />} />
                <Route path="/jobs/:jobId" element={<JobPage />} />
                <Route path="/providers" element={<ProvidersPage />} />
                <Route path="/profiles" element={<ProfilesPage />} />
                <Route path="*" element={<Navigate to="/projects" replace />} />
              </Routes>
            </Suspense>
          </AppShell>
          <Toaster richColors position="bottom-right" />
        </TooltipProvider>
      </SWRConfig>
    </ThemeProvider>
  );
}
