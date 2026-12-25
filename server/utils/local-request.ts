const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i
// vite（5173）轉送過來的請求保留瀏覽器送的 `Origin`，`Host` 則被換成 Nitro（3210）的
const APP_ORIGINS = new Set([5173, 3210].flatMap(port => [`http://localhost:${port}`, `http://127.0.0.1:${port}`]))

export function isAllowedRequest(host: string | undefined, origin: string | undefined): boolean {
  if (!host || !LOCAL_HOST.test(host))
    return false
  // vite 預設讓任何 localhost 網頁跨來源讀回應，所以 `GET` 也要比對
  return origin === undefined || APP_ORIGINS.has(origin)
}
