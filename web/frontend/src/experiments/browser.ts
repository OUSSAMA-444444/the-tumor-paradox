import { catalog } from './manifest.json'
import { model } from './mobilenet.json'

// The workspace serializes requests. Release the worker and its sessions on exit.
let worker: Worker | undefined
export function closeBrowser() {
  worker?.terminate()
  worker = undefined
}

export async function browserRequest<T>(path: string, signal: AbortSignal, body?: unknown): Promise<T> {
  signal.throwIfAborted()
  if (path === 'models') return { ...catalog, models: [...catalog.models, model] } as T
  if (!self.isSecureContext || !self.WebAssembly || !self.OffscreenCanvas || !self.DecompressionStream)
    throw Error('Use a modern browser over HTTPS or localhost to run these experiments.')
  const current = (worker ??= new Worker(new URL('./inference.worker.ts', import.meta.url), { type: 'module' }))
  return new Promise<T>((resolve, reject) => {
    const abort = () => {
      closeBrowser()
      reject(signal.reason)
    }
    function finish() {
      signal.removeEventListener('abort', abort)
      current.onmessage = current.onerror = null
    }
    signal.addEventListener('abort', abort, { once: true })
    current.onerror = () => {
      finish()
      closeBrowser()
      reject(Error('The experiment worker stopped. Reload and retry.'))
    }
    current.onmessage = ({ data }) => {
      finish()
      if (data.error) reject(Error(data.error))
      else resolve(data.result)
    }
    current.postMessage({ path, body })
  })
}
