import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { ListSkeleton, Loading } from "@/components/skeletons"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { SettingsHeader } from "@/components/settings-header"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemTitle } from "@/components/ui/item"
import { letterTemplatesQuery } from "@/lib/api"
import { cn } from "@/lib/utils"

export function LetterTemplatesPage() {
  const { data: templates, error, refetch } = useQuery(letterTemplatesQuery)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        page="Letters"
        actions={
          !error && (
            <Link to="/settings/letters/new" className={cn(buttonVariants())}>
              Add template
            </Link>
          )
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : templates ? (
        <ListCard title="Templates" empty="No templates yet.">
          {templates.map(({ id, name, active }) => (
            <div role="listitem" key={id}>
              <Item
                variant="outline"
                size="sm"
                render={<Link to={`/settings/letters/${id}`} />}
              >
                <ItemContent className="min-w-0">
                  <ItemTitle>{name}</ItemTitle>
                </ItemContent>
                {!active && (
                  <ItemActions>
                    <Badge variant="secondary">Off</Badge>
                  </ItemActions>
                )}
              </Item>
            </div>
          ))}
        </ListCard>
      ) : (
        <Loading>
          <ListSkeleton title="Templates" />
        </Loading>
      )}
    </div>
  )
}
