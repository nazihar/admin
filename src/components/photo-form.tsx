import { useEffect, useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"

import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { fieldProblem, photosQuery } from "@/lib/api"
import { initials } from "@/lib/initials"
import { makePhoto } from "@/lib/photo"
import { useRecordForm } from "@/lib/record-form"
import type { EmployeeRecord } from "../../shared/employees"

type Choice = { photo: Blob; address: string } | "remove" | null

export function PhotoForm({ record }: { record: EmployeeRecord }) {
  const { code, fullName } = record.identity
  const { data: photos } = useQuery(photosQuery)
  const { error, save, goBack, formProps, footerProps } = useRecordForm(record)
  const [choice, setChoice] = useState<Choice>(null)
  const [unreadable, setUnreadable] = useState(false)

  const chosen = choice !== "remove" ? choice : null
  useEffect(
    () => () => {
      if (chosen) URL.revokeObjectURL(chosen.address)
    },
    [chosen]
  )

  const saved = photos?.[code]
  const shown =
    chosen?.address ??
    (saved && choice !== "remove" ? `/api/photos/${saved}` : null)

  async function choose(file: File | undefined) {
    setUnreadable(false)
    setChoice(null)
    if (!file) return
    try {
      const photo = await makePhoto(file)
      setChoice({ photo, address: URL.createObjectURL(photo) })
    } catch {
      setUnreadable(true)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (unreadable) return
    if (!choice) return goBack()
    save({ type: "photo", photo: chosen?.photo ?? null })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Photo">
        <div className="flex items-center gap-4 sm:col-span-2">
          <Avatar className="size-24" aria-hidden="true">
            {shown && <AvatarImage src={shown} alt="" />}
            <AvatarFallback className="text-2xl">
              {initials(fullName)}
            </AvatarFallback>
          </Avatar>
          {saved && !choice && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setChoice("remove")}
            >
              Remove photo
            </Button>
          )}
        </div>
        <div className="sm:col-span-2">
          <FormField
            id="photo"
            label="New photo"
            help="JPG, PNG or WebP. The middle of the picture is used, so the face should be there."
            problem={
              unreadable
                ? "This picture can't be opened. Choose a JPG, PNG or WebP file."
                : fieldProblem(error, "photo", "Choose another picture.")
            }
          >
            <Input
              id="photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => void choose(event.target.files?.[0])}
            />
          </FormField>
        </div>
      </FormSection>
      <FormFooter label="Save changes" {...footerProps} />
    </Form>
  )
}
