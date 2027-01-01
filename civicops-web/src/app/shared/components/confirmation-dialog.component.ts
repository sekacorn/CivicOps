import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  input,
  OnDestroy,
  output,
  ViewChild,
} from "@angular/core";

@Component({
  selector: "cop-confirmation-dialog",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dialog
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-message"
      (cancel)="cancelDialog($event)"
    >
      <h2 id="confirm-title">{{ title() }}</h2>
      <p id="confirm-message">{{ message() }}</p>
      <div>
        <button
          #cancelButton
          type="button"
          class="button button--secondary"
          (click)="cancelled.emit()"
        >
          Cancel
        </button>
        <button
          type="button"
          class="button button--danger"
          (click)="confirmed.emit()"
        >
          {{ confirmLabel() }}
        </button>
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      width: min(30rem, calc(100% - 2rem));
      max-height: calc(100dvh - 2rem);
      overflow: auto;
      padding: clamp(1rem, 4vw, 1.5rem);
      background: white;
      border: 0;
      border-radius: 0.7rem;
      box-shadow: var(--shadow);
    }
    dialog::backdrop {
      background: rgb(8 30 34 / 62%);
    }
    h2 {
      margin-top: 0;
    }
    div {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0.75rem;
    }
    button {
      max-width: 100%;
      overflow-wrap: anywhere;
    }
    @media (forced-colors: active) {
      dialog {
        border: 2px solid CanvasText;
      }
    }
  `,
})
export class ConfirmationDialogComponent implements AfterViewInit, OnDestroy {
  @ViewChild("cancelButton")
  private cancelButton!: ElementRef<HTMLButtonElement>;
  @ViewChild("dialog")
  private dialog!: ElementRef<HTMLDialogElement>;
  private readonly previouslyFocused =
    document.activeElement as HTMLElement | null;
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly confirmLabel = input("Confirm");
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  ngAfterViewInit(): void {
    try {
      if (typeof this.dialog.nativeElement.showModal === "function") {
        this.dialog.nativeElement.showModal();
      } else {
        this.dialog.nativeElement.setAttribute("open", "");
      }
    } catch {
      // A modal may be unavailable in an embedded renderer; retain the
      // labelled dialog and explicit focus management as a safe fallback.
      this.dialog.nativeElement.setAttribute("open", "");
    }
    // Never reset focus on a timer after the user has begun tabbing.
    this.cancelButton.nativeElement.focus();
  }

  ngOnDestroy(): void {
    this.dialog.nativeElement.close?.();
    if (this.previouslyFocused?.isConnected) this.previouslyFocused.focus();
  }

  @HostListener("document:keydown.escape", ["$event"])
  cancelDialog(event: Event): void {
    // Prevent Escape from triggering a second cancellation via native dialog handling.
    event.preventDefault();
    this.cancelled.emit();
  }

  @HostListener("document:keydown", ["$event"])
  trapFocus(event: Event): void {
    if (!(event instanceof KeyboardEvent) || event.key !== "Tab") return;
    const dialog = this.dialog.nativeElement;
    const buttons = dialog.querySelectorAll("button");
    if (buttons.length < 2) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (!dialog.contains(document.activeElement)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
