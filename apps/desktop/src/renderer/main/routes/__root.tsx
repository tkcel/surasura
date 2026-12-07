import { createRootRoute, Outlet } from "@tanstack/react-router";
// import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, trpcClient } from "@/trpc/react";
import { usePresetNotifications } from "@/hooks/usePresetNotifications";
import { PermissionWarningBanner } from "../components/permission-warning-banner";
import { UpdateProgressOverlay } from "../components/update-progress-overlay";

// Create a client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

export const Route = createRootRoute({
  component: RootComponent,
});

// Inner component that uses hooks requiring provider context
function AppShell() {
  usePresetNotifications(); // Listen for preset change notifications

  return (
    <>
      <PermissionWarningBanner />
      <Outlet />
      <UpdateProgressOverlay />
      {/* {process.env.NODE_ENV === "development" && (
        <TanStackRouterDevtools position="bottom-right" />
      )} */}
    </>
  );
}

function RootComponent() {
  return (
    <api.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <AppShell />
      </QueryClientProvider>
    </api.Provider>
  );
}
