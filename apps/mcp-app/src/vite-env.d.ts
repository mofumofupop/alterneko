/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** VRM と VRMA を取得する元の URL。ホストの CSP の connectDomains に同じ origin が要る (#39) */
  readonly VITE_AVATAR_URL?: string;
}
