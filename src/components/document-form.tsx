import { useState, type FormEvent } from "react"

import { FileField } from "@/components/file-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { ReadyFile } from "@/lib/files"
import { documentKindLabels } from "@/lib/labels"
import { readText, useRecordForm } from "@/lib/record-form"
import { documentKinds, type DocumentKind } from "../../shared/documents"
import type { EmployeeRecord } from "../../shared/employees"

/** HR adds a document at once. From the person, it waits for HR. */
export function DocumentForm({ record }: { record: EmployeeRecord }) {
  const { save, formProps, footerProps } = useRecordForm(record)
  const [file, setFile] = useState<ReadyFile | null>(null)
  const isOwn = record.relation === "self"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // It isn't ready yet, or can't be used, which its field says.
    if (!file) return
    const form = new FormData(event.currentTarget)
    const kind = readText(form, "kind") as DocumentKind
    save({ type: "document", kind, file })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      {isOwn && (
        <p className="text-sm text-muted-foreground">
          Only you and HR can see it. HR checks it first.
        </p>
      )}
      <FormSection title="Document">
        <FormField id="kind" label="What it is">
          <Select name="kind" items={documentKindLabels} required>
            <SelectTrigger id="kind" className="w-full">
              <SelectValue placeholder="Choose" />
            </SelectTrigger>
            <SelectContent>
              {documentKinds.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {documentKindLabels[kind]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FileField file={file} setFile={setFile} />
      </FormSection>
      <FormFooter
        label={isOwn ? "Send to HR" : "Add document"}
        {...footerProps}
      />
    </Form>
  )
}
