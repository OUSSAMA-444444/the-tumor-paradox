// Public builds cannot offer uploads, even when previewed on localhost.
export const localWorkspace = import.meta.env.MODE !== 'showcase'
  && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
