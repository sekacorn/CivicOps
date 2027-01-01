import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import { ApiError } from "../../core/models/api.models";

@Component({
  selector: "cop-api-error",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error(); as problem) {
      <div class="alert" role="alert" aria-atomic="true">
        <strong>{{
          problem.status === 403 ? "Access restricted" : "Request not completed"
        }}</strong>
        <span>{{ problem.message }}</span>
        @if (fieldErrors().length) {
          <ul>
            @for (item of fieldErrors(); track item.field) {
              <li>
                <strong>{{ item.label }}</strong> — {{ item.message }}
              </li>
            }
          </ul>
        }
      </div>
    }
  `,
  styles: `
    .alert {
      display: grid;
      overflow-wrap: anywhere;
      gap: 0.25rem;
      padding: 0.9rem 1rem;
      color: #772b2b;
      background: #fff0f0;
      border: 1px solid #efc4c4;
      border-radius: 0.5rem;
    }
    ul {
      margin: 0;
      padding-inline-start: 1.25rem;
    }
  `,
})
export class ApiErrorComponent {
  readonly error = input<ApiError | null>();
  readonly fieldErrors = computed(() =>
    Object.entries(this.error()?.fieldErrors ?? {}).map(([field, message]) => ({
      field,
      label: field
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/^./, (letter) => letter.toUpperCase()),
      message,
    })),
  );
}
