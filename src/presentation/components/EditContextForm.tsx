import { useState, type FormEvent, type ReactElement } from 'react';
import { MAX_TITLE_LENGTH, type ContextObject } from '@domain';
import { useServices } from '../services-context';
import { FIELD_CLASS, LABEL_CLASS } from './form-styles';

/**
 * In-dialog editing of a captured object's mutable facets: title, content, and tags. Provenance,
 * relationships and status are untouched by design — provenance records the original capture;
 * links are managed in the related-objects panel. Validation failures and storage failures are
 * surfaced honestly and never lose the user's input (Permanent Runnable Rule).
 */
export function EditContextForm({
  object,
  onSaved,
  onCancel,
}: {
  readonly object: ContextObject;
  readonly onSaved: (updated: ContextObject) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { updateContext } = useServices();
  const [title, setTitle] = useState(object.title);
  const [body, setBody] = useState(object.body);
  const [tags, setTags] = useState(object.tags.join(', '));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setSaving(true);
    setError(null);

    const tagList = tags
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);

    try {
      const result = await updateContext.execute({ id: object.id, title, body, tags: tagList });
      if (result.ok) {
        onSaved(result.value);
      } else {
        setError(result.error.message);
      }
    } catch {
      setError('Could not save — your local storage may be full or unavailable. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      aria-label="Edit context object"
      className="mt-4 flex flex-col gap-3"
    >
      <div>
        <label htmlFor="edit-title" className={LABEL_CLASS}>
          Title <span className="text-danger">*</span>
        </label>
        <input
          id="edit-title"
          required
          // Entering edit mode unmounts the Edit button; land keyboard focus on the first field.
          autoFocus
          value={title}
          maxLength={MAX_TITLE_LENGTH}
          onChange={(event) => setTitle(event.target.value)}
          className={FIELD_CLASS}
        />
      </div>

      <div>
        <label htmlFor="edit-body" className={LABEL_CLASS}>
          Content
        </label>
        <textarea
          id="edit-body"
          rows={6}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          className={`${FIELD_CLASS} resize-y`}
        />
      </div>

      <div>
        <label htmlFor="edit-tags" className={LABEL_CLASS}>
          Tags
        </label>
        <input
          id="edit-tags"
          value={tags}
          onChange={(event) => setTags(event.target.value)}
          placeholder="comma, separated"
          className={FIELD_CLASS}
        />
      </div>

      {error !== null ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving || title.trim().length === 0}
          className="inline-flex items-center justify-center rounded-md bg-action px-4 py-2 text-sm font-semibold text-action-foreground transition-colors duration-fast ease-standard hover:bg-action-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        <button
          type="button"
          // Disabled while saving: cancelling mid-save would show the old content and then
          // silently swap to the saved result when the in-flight write lands.
          disabled={saving}
          onClick={onCancel}
          className="inline-flex items-center justify-center rounded-md border border-line px-4 py-2 text-sm font-medium text-content-secondary hover:bg-surface hover:text-content disabled:cursor-not-allowed disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
