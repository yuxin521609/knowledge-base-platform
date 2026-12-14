interface ImportMetaEnv {
  readonly VITE_APP_MODE: "micro" | undefined
  readonly VITE_KB_MOCK: "true" | "false"
  readonly VITE_BASE_URL: string
  readonly VITE_PUBLIC_PATH: string
  readonly VITE_MICRO_ROUTE_BASE: string
  readonly VITE_CLIENT_KNOWLEDGE_BASE?: string
  readonly VITE_CLIENT_PROXY_TARGET?: string
}

interface ImportMeta { readonly env: ImportMetaEnv }
