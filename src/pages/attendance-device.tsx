import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { DeviceStatus } from "@/components/device-status"
import { FormButtons } from "@/components/form-footer"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { WaitingButton } from "@/components/waiting-button"
import { Button, buttonVariants } from "@/components/ui/button"
import { deviceQuery, useReplaceDeviceAddress } from "@/lib/api"
import { formatMoment } from "@/lib/format"
import { cn } from "@/lib/utils"
import {
  devicePath,
  type DeviceConnection,
} from "../../shared/attendance-device"

const settingsPath = "/settings/attendance"
const drawerPath = `${settingsPath}/device`
const notMade = "Not made. Check your connection, then try again."

/** How the attendance device is connected, and whether it is. */
export function DevicePage() {
  const { data, error, refetch } = useQuery({ ...deviceQuery, staleTime: 0 })

  return (
    <Modal title="Attendance device" parent={settingsPath}>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        data.key ? (
          <Connection
            connection={data}
            address={`${window.location.origin}${devicePath(data.key)}`}
            checkAgain={() => void refetch()}
          />
        ) : (
          <FirstAddress />
        )
      ) : (
        <Loading>
          <FormSkeleton fields={2} />
        </Loading>
      )}
    </Modal>
  )
}

function FirstAddress() {
  const { mutate, error, isPending } = useReplaceDeviceAddress()
  return (
    <>
      <p className="text-sm">
        A ZKTeco device can send its punches here by itself. It needs an address
        that only it knows.
      </p>
      <FormButtons problem={error && notMade} cancelTo={settingsPath}>
        <WaitingButton isWaiting={isPending} onClick={() => mutate(null)}>
          Make the address
        </WaitingButton>
      </FormButtons>
    </>
  )
}

function Connection({
  connection: { devices, refusedAt },
  address,
  checkAgain,
}: {
  connection: DeviceConnection
  address: string
  checkAgain: () => void
}) {
  return (
    <>
      <section aria-label="Now" className="flex flex-col gap-3 text-sm">
        {devices.length === 0 && (
          <p>No device has used this address yet. Follow the steps below.</p>
        )}
        {devices.map((device) => (
          <dl key={device.serial} className="grid gap-3 sm:grid-cols-2">
            <Fact label={`Device ${device.serial}`}>
              <DeviceStatus device={device} />
            </Fact>
            <Fact label="Last contact">{formatMoment(device.seenAt)}</Fact>
            <Fact label="Last sent punches">
              {device.punchedAt ? formatMoment(device.punchedAt) : "Not yet"}
            </Fact>
            {device.problemAt && (
              <Fact label="Check the device's date and time">
                It sent punches with an unreadable time, or one still to come,
                on {formatMoment(device.problemAt)}.
              </Fact>
            )}
          </dl>
        ))}
        {refusedAt && (
          <p>
            A device called with a wrong address on {formatMoment(refusedAt)}.
          </p>
        )}
      </section>
      <section
        aria-label="On the device"
        className="flex flex-col gap-3 border-t pt-4 text-sm"
      >
        <h3 className="font-medium">On the device</h3>
        <ol className="flex list-decimal flex-col gap-2 pl-5">
          <li>
            Open Menu, then Comm., then Cloud Server Setting. Some devices call
            it ADMS.
          </li>
          <li>Switch on Enable Domain Name, and HTTPS if it is there.</li>
          <li>
            Enter this as the server address:
            <span className="mt-1 block rounded-md bg-muted px-2 py-1.5 font-mono break-all">
              {address}
            </span>
          </li>
          <li>If it asks for a port, enter 443. Leave the proxy off.</li>
          <li>Restart the device. It should connect within a few minutes.</li>
        </ol>
        <p className="text-muted-foreground">
          Keep the address private. Anyone who has it could send made-up
          punches.
        </p>
      </section>
      <FormButtons>
        <Link
          to={`${drawerPath}/replace`}
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          Replace address
        </Link>
        <Button onClick={checkAgain}>Check again</Button>
      </FormButtons>
    </>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  )
}

export function ReplaceDevicePage() {
  return (
    <Modal title="Replace the address?" parent={settingsPath} kind="dialog">
      <ReplaceQuestion />
    </Modal>
  )
}

function ReplaceQuestion() {
  const leave = useLeave()
  const { data } = useQuery(deviceQuery)
  const { mutate, error, isPending } = useReplaceDeviceAddress()
  return (
    <>
      <p className="text-sm">
        The device stops sending punches until you enter the new address on it.
        It keeps them meanwhile, and sends them afterwards.
      </p>
      <FormButtons problem={error && notMade} cancelTo={drawerPath}>
        <WaitingButton
          variant="destructive"
          isWaiting={isPending}
          disabled={!data}
          onClick={() =>
            mutate(data?.key ?? null, { onSuccess: () => leave(drawerPath) })
          }
        >
          Replace address
        </WaitingButton>
      </FormButtons>
    </>
  )
}
