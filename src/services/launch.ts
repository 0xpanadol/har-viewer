/* Files that the installed app is opened with: see `file_handlers` in public/manifest.webmanifest. */

interface LaunchParams {
  files?: readonly FileSystemFileHandle[]
}

declare global {
  interface Window {
    launchQueue?: { setConsumer: (consumer: (params: LaunchParams) => void) => void }
  }
}

const PARAM = 'open-file'

/** The files come right away, unless the user doesn't let the app have them. */
const PATIENCE = 1500

function handles(): Promise<readonly FileSystemFileHandle[]> {
  return new Promise((resolve) => {
    window.launchQueue?.setConsumer(({ files = [] }) => resolve(files))
    setTimeout(resolve, window.launchQueue ? PATIENCE : 0, [])
  })
}

/** What this window was opened to show. Empty when it was opened in any other way. */
export async function launchedFiles(): Promise<File[]> {
  if (!new URLSearchParams(window.location.search).has(PARAM)) return []
  const files = await handles()
  // After a reload the window goes on with its session, rather than opening the files again.
  const url = new URL(window.location.href)
  url.searchParams.delete(PARAM)
  window.history.replaceState(window.history.state, '', url)
  return Promise.all(files.map((file) => file.getFile()))
}
