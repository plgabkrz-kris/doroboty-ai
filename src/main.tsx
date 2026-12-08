import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./features/prototype/app";
import "./app/globals.css";
import posthog from "posthog-js";
import { PostHogErrorBoundary, PostHogProvider } from "@posthog/react";

// Read the project token without a fallback value. When it is missing, leave the client uninitialized
// and skip PostHogProvider rather than initializing the SDK with a placeholder key.
const posthogToken = import.meta.env.VITE_POSTHOG_PROJECT_TOKEN?.trim();

if (posthogToken) {
  posthog.init(posthogToken, {
    api_host: import.meta.env.VITE_POSTHOG_HOST,
    defaults: "2026-08-30",
    // Capture uncaught errors and unhandled promise rejections as $exception events.
    capture_exceptions: true,
    // Service identity for PostHog Logs. Only posthog.logger calls are exported; console capture stays off.
    logs: {
      serviceName: "doroboty-ai-web",
      environment: import.meta.env.MODE,
    },
  });
} else if (import.meta.env.DEV) {
  console.error(
    "VITE_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_POSTHOG_PROJECT_TOKEN is configured",
  );
}

const app = <App />;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {posthogToken ? (
      <PostHogProvider client={posthog}>
        <PostHogErrorBoundary>{app}</PostHogErrorBoundary>
      </PostHogProvider>
    ) : (
      app
    )}
  </StrictMode>,
);
