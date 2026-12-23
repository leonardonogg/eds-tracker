import { X } from 'lucide-react';
import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  maxWidthClassName?: string;
  closeDisabled?: boolean;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  maxWidthClassName = 'max-w-lg',
  closeDisabled = false,
  children,
}: ModalProps) {
  if (!open) {
    return null;
  }

  return (
    <OpenModalDialog
      onClose={onClose}
      title={title}
      description={description}
      maxWidthClassName={maxWidthClassName}
      closeDisabled={closeDisabled}
    >
      {children}
    </OpenModalDialog>
  );
}

interface OpenModalDialogProps {
  onClose: () => void;
  title: string;
  description?: string;
  maxWidthClassName: string;
  closeDisabled: boolean;
  children: ReactNode;
}

function OpenModalDialog({
  onClose,
  title,
  description,
  maxWidthClassName,
  closeDisabled,
  children,
}: OpenModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mouseDownOnBackdropRef = useRef(false);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (!dialog.open) {
      dialog.showModal();
    }

    return () => {
      if (dialog.open) {
        dialog.close();
      }
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        if (!closeDisabled) {
          onClose();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeDisabled, onClose]);

  function handleMouseDown(event: MouseEvent<HTMLDialogElement>) {
    mouseDownOnBackdropRef.current = event.target === dialogRef.current;
  }

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    const startedOnBackdrop = mouseDownOnBackdropRef.current;
    mouseDownOnBackdropRef.current = false;

    if (!closeDisabled && startedOnBackdrop && event.target === dialogRef.current) {
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!closeDisabled) {
          onClose();
        }
      }}
      onMouseDown={handleMouseDown}
      onClick={handleBackdropClick}
      className={`m-auto w-[calc(100%-2rem)] ${maxWidthClassName} rounded-2xl border border-border-subtle bg-surface p-0 text-text-primary shadow-2xl shadow-black/70 backdrop:bg-black/75`}
    >
      <div className="p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-lg font-semibold tracking-tight text-text-primary"
            >
              {title}
            </h2>
            {description && (
              <p
                id={descriptionId}
                className="mt-1 text-sm text-text-secondary"
              >
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="Close modal"
            className="shrink-0 rounded-lg border border-transparent p-1.5 text-text-muted transition-colors hover:border-border-subtle hover:bg-surface-elevated hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-cyan disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-transparent disabled:hover:bg-transparent disabled:hover:text-text-muted"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {children}
      </div>
    </dialog>
  );
}
