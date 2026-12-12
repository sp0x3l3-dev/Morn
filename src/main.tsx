import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import App from "./App"
import { defaultLook, readAppearance } from "./lib/desktop"
import { initializeLook, useUi } from "./lib/store"
import "@fontsource-variable/sora"
import "./tailwind.css"

async function start() {
  const container = document.getElementById("root")
  if (!container) throw new Error("Missing application root.")
  const client = new QueryClient()
  let warning = ""
  try {
    initializeLook(await readAppearance())
  } catch {
    initializeLook(defaultLook)
    warning = "Could not load your saved look. Using Hot for now."
  }
  createRoot(container).render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  )
  if (warning) useUi.getState().notify(warning)
}

void start()
