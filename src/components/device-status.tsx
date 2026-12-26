import { StatusBadge } from "@/components/status-badge"
import { isSilent, type AttendanceDevice } from "../../shared/attendance-device"

export const DeviceStatus = ({ device }: { device: AttendanceDevice }) => (
  <StatusBadge status={isSilent(device) ? "silent" : "connected"} />
)
