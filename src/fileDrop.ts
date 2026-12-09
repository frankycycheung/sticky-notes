import { getCurrentWebview } from '@tauri-apps/api/webview'

export function listenForFileDrop(handler: (paths: string[]) => void): Promise<() => void> {
  return getCurrentWebview().listen<{ paths: string[] | null }>('tauri://drag-drop', (event) => {
    handler(event.payload.paths ?? [])
  })
}
