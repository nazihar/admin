import { formatDate } from "@/lib/format"

export type Control = Pick<
  HTMLInputElement,
  | "type"
  | "value"
  | "required"
  | "disabled"
  | "title"
  | "min"
  | "max"
  | "step"
  | "minLength"
  | "validity"
> & { getAttribute: (name: string) => string | null }

const emptyWords: Record<string, string> = {
  date: "Choose a date.",
  time: "Choose a time.",
  number: "Enter a number.",
  email: "Enter an email address.",
  tel: "Enter a phone number.",
  password: "Enter a password.",
  file: "Choose a file.",
}

/** What to say under a field that breaks one of its own rules. */
export function problemOf(control: Control): string | null {
  const { type, value, validity, min, max } = control
  if (control.disabled) return null

  if (validity.badInput) {
    return type === "number" ? "Enter a number." : "Enter the full date."
  }
  if (control.required && value.trim() === "") {
    // The input that keeps the value of a choice is hidden from people.
    return type !== "date" && control.getAttribute("aria-hidden") === "true"
      ? "Choose one from the list."
      : (emptyWords[type] ?? "Fill this in.")
  }
  if (validity.typeMismatch) {
    return "Enter a full email address, such as name@company.com."
  }
  if (validity.rangeUnderflow || validity.rangeOverflow) {
    const show = type === "date" ? formatDate : (text: string) => text
    const what = type === "date" ? "Choose a date" : "Enter a number"
    if (min && max) return `${what} from ${show(min)} to ${show(max)}.`
    if (type === "date") {
      return min
        ? `${what} from ${show(min)} on.`
        : `${what} up to ${show(max)}.`
    }
    return min ? `${what} from ${min} up.` : `${what} up to ${max}.`
  }
  if (validity.stepMismatch) {
    return control.step === "0.5"
      ? "Enter a whole or a half number."
      : "Enter a whole number."
  }
  if (validity.tooShort) {
    return `Enter at least ${control.minLength} characters.`
  }
  if (validity.patternMismatch) return control.title || "Check this value."
  return validity.valid ? null : "Check this value."
}
