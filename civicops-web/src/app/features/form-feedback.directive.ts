import {
  Directive,
  ElementRef,
  Renderer2,
  contentChildren,
  effect,
  inject,
} from "@angular/core";
import {
  AbstractControl,
  FormControlName,
  FormGroupDirective,
  FormSubmittedEvent,
  Validators,
} from "@angular/forms";

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
let nextId = 0;

/** Expose reactive validators even when the form disables its submit button. */
@Directive({ selector: "form[copFormFeedback]" })
export class FormFeedbackDirective {
  private readonly group = inject(FormGroupDirective);
  private readonly renderer = inject(Renderer2);
  private readonly fields = contentChildren(FormControlName, {
    descendants: true,
    read: ElementRef<Field>,
  });

  constructor() {
    // The field list changes when, for example, restricted funding is selected.
    effect((cleanup) => {
      const fields = this.fields();
      const bindings = fields.map(({ nativeElement }) =>
        this.describe(nativeElement),
      );
      const submitted = this.group.form.events.subscribe((event) => {
        // This event follows ngSubmit, including any date-range errors it set.
        if (!(event instanceof FormSubmittedEvent) || !this.group.invalid)
          return;
        this.group.form.markAllAsTouched();
        fields
          .find(
            ({ nativeElement }) =>
              nativeElement.getAttribute("aria-invalid") === "true",
          )
          ?.nativeElement.focus();
      });
      cleanup(() => {
        submitted.unsubscribe();
        bindings.forEach((remove) => remove());
      });
    });
  }

  private describe(field: Field): () => void {
    // An @if can insert the element before FormControlName.control is assigned.
    const name = field.getAttribute("formControlName");
    const control = name && this.group.form.get(name);
    if (!control || !name) return () => undefined;
    const label = field.labels?.[0];
    const renderer = this.renderer;
    const required =
      control.hasValidator(Validators.required) &&
      !field.hasAttribute("aria-required");
    const marker = renderer.createText(" (required)");
    if (required && label) {
      renderer.setAttribute(field, "aria-required", "true");
      renderer.insertBefore(
        label,
        marker,
        label.contains(field) ? field : null,
      );
    }

    const id = "field-error-" + nextId++;
    const description = field.getAttribute("aria-describedby");
    const feedback = renderer.createElement("span");
    renderer.setAttribute(feedback, "id", id);
    renderer.addClass(feedback, "field-error");
    renderer.setAttribute(feedback, "role", "status");
    const text = renderer.createText("");
    renderer.appendChild(feedback, text);
    renderer.insertBefore(field.parentNode, feedback, field.nextSibling);

    const update = () => {
      const invalid =
        control.invalid && (control.touched || control.hasError("server"));
      if (invalid) {
        renderer.setAttribute(field, "aria-invalid", "true");
        renderer.setAttribute(
          field,
          "aria-describedby",
          description ? description + " " + id : id,
        );
      } else {
        renderer.removeAttribute(field, "aria-invalid");
        if (description)
          renderer.setAttribute(field, "aria-describedby", description);
        else renderer.removeAttribute(field, "aria-describedby");
      }
      const message = invalid ? errorMessage(control, name) : "";
      if (text.nodeValue !== message) renderer.setValue(text, message);
      renderer.setProperty(feedback, "hidden", !invalid);
    };
    update();
    const subscription = control.events.subscribe(update);
    return () => {
      subscription.unsubscribe();
      if (required) renderer.removeAttribute(field, "aria-required");
      renderer.removeAttribute(field, "aria-invalid");
      if (description)
        renderer.setAttribute(field, "aria-describedby", description);
      else renderer.removeAttribute(field, "aria-describedby");
      if (marker.parentNode) renderer.removeChild(marker.parentNode, marker);
      if (feedback.parentNode)
        renderer.removeChild(feedback.parentNode, feedback);
    };
  }
}

function errorMessage(control: AbstractControl, name: string): string {
  if (control.hasError("server")) return control.getError("server");
  if (control.hasError("required")) return "This field is required.";
  if (control.hasError("email")) return "Enter a valid email address.";
  if (control.hasError("maxlength"))
    return `Use ${control.getError("maxlength").requiredLength} characters or fewer.`;
  if (control.hasError("min"))
    return `Enter a value of at least ${control.getError("min").min}.`;
  if (control.hasError("max"))
    return `Enter a value of at most ${control.getError("max").max}.`;
  if (control.hasError("dateRange"))
    return name === "reportingPeriodEnd"
      ? "Choose a date on or after the start date."
      : "Choose an end time after the start time.";
  if (control.hasError("pattern") && name === "sectionKey")
    return "Start with a lowercase letter. Use lowercase letters, numbers, periods, underscores or hyphens.";
  return "Check this value.";
}
