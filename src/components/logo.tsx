import fullLogo from "@/assets/logo.png"
import { appName } from "../../shared/brand"

/** The NG mark without its words, in the color of the text around it. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="25 10 283 325"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M146.4 22.4 166.2 10.9 307.1 92.4V129H268V116.6L187 69.7V274.6L268 227.7V200.9H220.2V161H307.1V251.9L166.2 333.5 144.3 320.8 66.85 172.1V276.1L26.1 252.5V91.8L62.7 70.7 146.4 232.7Z" />
    </svg>
  )
}

/** The whole logo. It is black, so the dark theme turns it white. */
export function Logo({ className }: { className?: string }) {
  return (
    <img
      src={fullLogo}
      alt={appName}
      width={314}
      height={373}
      className={className}
    />
  )
}
