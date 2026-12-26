import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { ListSkeleton, Loading } from "@/components/skeletons"
import { LoadProblem } from "@/components/load-problem"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import { customFieldsQuery } from "@/lib/api"
import { customFieldKindLabels } from "@/lib/labels"
import { cn } from "@/lib/utils"

/** The fields HR added to the employee record. Each row opens one. */
export function CustomFieldsCard() {
  const { data: fields, error, refetch } = useQuery(customFieldsQuery)

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!fields)
    return (
      <Loading>
        <ListSkeleton title="Custom fields" />
      </Loading>
    )

  return (
    <Card role="group" aria-label="Custom fields">
      <CardHeader className="border-b">
        <CardTitle>Custom fields</CardTitle>
        <CardDescription>
          Extra details to keep on every employee's record. Don't use them for
          ID numbers, salary, bank or health details.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing here yet.</p>
        ) : (
          <ItemGroup className="gap-2">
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
          </ItemGroup>
        )}
      </CardContent>
      <CardFooter className="justify-end">
        <Link
          to="/settings/fields/new"
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          Add custom field
        </Link>
      </CardFooter>
    </Card>
  )
}
