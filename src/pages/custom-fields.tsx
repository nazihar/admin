import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { ListSkeleton, Loading } from "@/components/skeletons"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { SettingsHeader } from "@/components/settings-header"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { customFieldsQuery } from "@/lib/api"
import { customFieldKindLabels } from "@/lib/labels"
import { cn } from "@/lib/utils"

/** The fields HR added to the employee record. Each row opens one. */
export function CustomFieldsPage() {
  const { data: fields, error, refetch } = useQuery(customFieldsQuery)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        page="Custom fields"
        actions={
          !error && (
            <Link to="/settings/fields/new" className={cn(buttonVariants())}>
              Add custom field
            </Link>
          )
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : fields ? (
        <ListCard
          title="Fields"
          empty="Nothing here yet."
          before={
            <p className="text-sm text-muted-foreground">
              Extra details to keep on every employee's record. Don't use them
              for ID numbers, salary, bank or health details.
            </p>
          }
        >
          {fields.map(({ id, name, kind, employeeCanSee, active }) => (
            <div role="listitem" key={id}>
              <Item
                variant="outline"
                size="sm"
                render={<Link to={`/settings/fields/${id}`} />}
              >
                <ItemContent className="min-w-0">
                  <ItemTitle>{name}</ItemTitle>
                  <ItemDescription>
                    {customFieldKindLabels[kind]},{" "}
                    {employeeCanSee ? "HR and the employee" : "HR only"}
                  </ItemDescription>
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
          <ListSkeleton title="Fields" />
        </Loading>
      )}
    </div>
  )
}
