import { Badge } from "@/components/ui/badge"
import { badgeTones, statuses, type Status } from "@/lib/status"

export function StatusBadge({ status }: { status: Status }) {
  const { label, tone } = statuses[status]
  return <Badge className={badgeTones[tone]}>{label}</Badge>
}
