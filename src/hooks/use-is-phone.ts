import { useMediaQuery } from "@/hooks/use-media-query"

/** Below this width the app looks like one on a phone. */
export const useIsPhone = () => useMediaQuery("(max-width: 767px)")
