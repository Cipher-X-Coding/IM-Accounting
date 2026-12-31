export {}

declare global {
  interface Window {
    tarazDesktop?: {
      isDesktop: true
      platform: string
      updateApp: () => Promise<{ ok: boolean; upToDate?: boolean; tag?: string; error?: string }>
      getVersion: () => Promise<string>
      onUpdateStatus: (cb: (s: string) => void) => void
    }
  }
}
