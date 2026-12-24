import { useState } from "react"
import { SearchIcon, UserPlusIcon } from "lucide-react"
import { Link } from "react-router"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  departments,
  findPeople,
  samplePeople,
  type SamplePerson,
} from "@/lib/sample-people"

const departmentItems = [
  { label: "All departments", value: null },
  ...departments.map((name) => ({ label: name, value: name })),
]

function StatusBadge({ status }: { status: SamplePerson["status"] }) {
  return (
    <Badge variant={status === "Active" ? "secondary" : "outline"}>
      {status}
    </Badge>
  )
}

export function EmployeesPage() {
  const [search, setSearch] = useState("")
  const [department, setDepartment] = useState<string | null>(null)
  const people = findPeople(samplePeople, search, department)

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <InputGroup className="basis-full sm:max-w-xs sm:basis-auto">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search employees"
            placeholder="Name, ID or designation"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
        <Select
          items={departmentItems}
          value={department}
          onValueChange={setDepartment}
        >
          <SelectTrigger
            aria-label="Department"
            className="flex-1 sm:w-44 sm:flex-none"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {departmentItems.map(({ label, value }) => (
              <SelectItem key={label} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Link
          to="/employees/new"
          className={buttonVariants({ className: "sm:ml-auto" })}
        >
          <UserPlusIcon />
          Add employee
        </Link>
      </div>

      <p role="status" className="text-xs text-muted-foreground">
        {people.length} {people.length === 1 ? "person" : "people"}
      </p>

      {people.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No one matches</EmptyTitle>
            <EmptyDescription>
              Try fewer words or another department.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <ItemGroup className="gap-2 md:hidden">
            {people.map((person) => (
              <Item key={person.id} role="listitem" variant="outline" size="sm">
                <ItemContent className="min-w-0">
                  <ItemTitle>{person.name}</ItemTitle>
                  <ItemDescription>
                    {person.designation}, {person.department}
                  </ItemDescription>
                  <span className="text-xs text-muted-foreground">
                    {person.id}
                  </span>
                </ItemContent>
                <ItemActions>
                  <StatusBadge status={person.status} />
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>

          <div className="hidden rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Designation</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {people.map((person) => (
                  <TableRow key={person.id}>
                    <TableCell className="tabular-nums">{person.id}</TableCell>
                    <TableCell className="font-medium">{person.name}</TableCell>
                    <TableCell>{person.designation}</TableCell>
                    <TableCell>{person.department}</TableCell>
                    <TableCell>{person.email}</TableCell>
                    <TableCell>
                      <StatusBadge status={person.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </>
  )
}
