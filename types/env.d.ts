interface ImportMetaEnv {
  readonly VITE_APP_MODE: "micro" | undefined
  readonly VITE_KB_MOCK: "true" | "false"
  readonly VITE_BASE_URL: string
  readonly VITE_PUBLIC_PATH: string
  readonly VITE_MICRO_ROUTE_BASE: string
}

interface ImportMeta { readonly env: ImportMetaEnv }
