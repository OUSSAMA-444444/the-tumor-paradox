// Vercel and showcase previews use on-device ONNX. Only local development may call FastAPI.
export const localWorkspace = import.meta.env.MODE !== 'showcase'
  && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
