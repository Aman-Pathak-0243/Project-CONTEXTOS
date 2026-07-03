import * as Dialog from '@radix-ui/react-dialog';
import { Pencil, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { type ContextObject } from '@domain';
import { EditContextForm } from './EditContextForm';
import { HighlightedText } from './HighlightedText';
import { RelatedContextsSection } from './RelatedContextsSection';
import { formatDateTime } from '../view-models/format';

function Field({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactElement | string;
}) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-content-muted">{label}</dt>
      <dd className="mt-0.5 text-content">{children}</dd>
    </div>
  );
}

/**
 * The full Context Object, shown in an accessible Radix Dialog (focus trap, Escape-to-close, correct
 * ARIA — the behaviour we do not hand-build, per ADR-0006). Opening a search result here is the
 * user "acting on" it — the moment a retrieval becomes meaningful (PDR-0005). Body text is rendered
 * as plain React nodes with preserved whitespace (XSS-safe — SECURITY.md). The dialog is also where
 * an object is maintained: an edit mode for title/content/tags, and a linked-context panel that
 * resolves outgoing edges, navigates between objects, and creates/removes links.
 */
export function ContextDetailDialog({
  object,
  terms,
  open,
  onOpenChange,
  onObjectMutated,
  onNavigate,
}: {
  readonly object: ContextObject | null;
  readonly terms: ReadonlyArray<string>;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** A mutation succeeded: the dialog's object was replaced by `updated`. */
  readonly onObjectMutated: (updated: ContextObject) => void;
  /** The user followed a link — show `target` in this dialog. */
  readonly onNavigate: (target: ContextObject) => void;
}): ReactElement {
  const [editing, setEditing] = useState(false);
  // Mutation confirmations are announced INSIDE the dialog (a status line), not via the global
  // toast: an open toast is a Radix dismissable layer above the dialog and would swallow the
  // Escape that should close the dialog — and a status region re-announces every change.
  const [notice, setNotice] = useState<string | null>(null);
  const objectId = object?.id ?? null;
  const editButtonRef = useRef<HTMLButtonElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const previousRef = useRef<{ id: string | null; editing: boolean }>({
    id: null,
    editing: false,
  });

  // A different object (navigation) or a re-open always starts in view mode, unconfirmed.
  useEffect(() => {
    setEditing(false);
    setNotice(null);
  }, [objectId, open]);

  // Content swaps unmount whatever held keyboard focus; land it somewhere sensible instead of
  // letting the focus trap drop it on the (invisible) dialog container. Leaving edit mode
  // returns focus to the Edit button; following a link moves it to the new title.
  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = { id: objectId, editing };
    if (!open) {
      return;
    }
    if (previous.editing && !editing) {
      editButtonRef.current?.focus();
      return;
    }
    if (previous.id !== null && objectId !== null && previous.id !== objectId) {
      titleRef.current?.focus();
    }
  }, [objectId, editing, open]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-overlay bg-overlay" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-modal max-h-[85vh] w-[min(92vw,42rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-line bg-surface-raised p-6 shadow-elevation-3 focus:outline-none">
          {object !== null ? (
            <>
              <div className="flex items-start justify-between gap-4">
                <Dialog.Title
                  ref={titleRef}
                  tabIndex={-1}
                  className="text-xl font-semibold text-content focus:outline-none"
                >
                  <HighlightedText text={object.title} terms={terms} />
                </Dialog.Title>
                <div className="flex shrink-0 items-center gap-1">
                  {!editing ? (
                    <button
                      type="button"
                      ref={editButtonRef}
                      onClick={() => setEditing(true)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-content-secondary hover:bg-surface hover:text-content"
                    >
                      <Pencil aria-hidden size={14} />
                      Edit
                    </button>
                  ) : null}
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      aria-label="Close"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-content-secondary hover:bg-surface hover:text-content"
                    >
                      <X aria-hidden size={18} />
                    </button>
                  </Dialog.Close>
                </div>
              </div>
              <Dialog.Description className="sr-only">
                Full details of the captured Context Object, including its content, provenance, and
                links to related objects.
              </Dialog.Description>

              <p role="status" className="mt-1 text-sm text-content-secondary">
                {notice}
              </p>

              {editing ? (
                <EditContextForm
                  object={object}
                  onSaved={(updated) => {
                    setEditing(false);
                    setNotice(`Updated “${updated.title}”`);
                    onObjectMutated(updated);
                  }}
                  onCancel={() => setEditing(false)}
                />
              ) : (
                <>
                  {object.body.length > 0 ? (
                    <div className="mt-4 whitespace-pre-wrap text-base leading-relaxed text-content-secondary">
                      <HighlightedText text={object.body} terms={terms} />
                    </div>
                  ) : (
                    <p className="mt-4 text-sm italic text-content-muted">No body content.</p>
                  )}

                  <dl className="mt-6 grid grid-cols-1 gap-3 border-t border-line pt-4 text-sm sm:grid-cols-2">
                    <Field label="Source">
                      <span className="font-mono">{object.provenance.source}</span>
                    </Field>
                    <Field label="Captured">{formatDateTime(object.provenance.capturedAt)}</Field>
                    <Field label="Status">{object.status}</Field>
                    {object.provenance.rationale !== undefined ? (
                      <div className="sm:col-span-2">
                        <dt className="text-xs uppercase tracking-wide text-content-muted">Why</dt>
                        <dd className="mt-0.5 text-content-secondary">
                          {object.provenance.rationale}
                        </dd>
                      </div>
                    ) : null}
                  </dl>

                  {object.tags.length > 0 ? (
                    <div className="mt-4">
                      <p className="text-xs uppercase tracking-wide text-content-muted">Tags</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {object.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-selection px-2 py-0.5 text-xs text-content-secondary"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <RelatedContextsSection
                    key={object.id}
                    object={object}
                    onNavigate={onNavigate}
                    onMutated={(updated, message) => {
                      setNotice(message);
                      onObjectMutated(updated);
                    }}
                  />
                </>
              )}
            </>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
