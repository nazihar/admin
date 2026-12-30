import { MonitorSmartphoneIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { useIsPhone } from "@/hooks/use-is-phone"
import { closeInstallOffer, useInstall } from "@/lib/install"

/** On a phone that can install the tool, until someone installs or closes it. */
export function InstallOffer() {
  const isPhone = useIsPhone()
  const { install, isOffered } = useInstall()
  if (!isPhone || !isOffered || !install) return null

  return (
    <Item
      variant="outline"
      role="group"
      aria-label="Install the app"
      className="flex-nowrap"
    >
      <ItemMedia variant="icon">
        <MonitorSmartphoneIcon />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle>Install the app</ItemTitle>
        <ItemDescription>Open it from your home screen</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button className="h-10" onClick={() => void install()}>
          Install
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="size-10"
          aria-label="Don't offer this again"
          onClick={closeInstallOffer}
        >
          <XIcon />
        </Button>
      </ItemActions>
    </Item>
  )
}
