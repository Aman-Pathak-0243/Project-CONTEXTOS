import { useState, type FormEvent, type ReactElement } from 'react';
import { type CaptureContextCommand } from '@application';
import { MAX_TITLE_LENGTH } from '@domain';
import { useServices } from '../services-context';
import { FIELD_CLASS, LABEL_CLASS } from './form-styles';

/**
 * The always-reachable capture surface (UI_DESIGN_SYSTEM.md). Capture is intentional and
 * low-ceremony: a title is required; content, source, rationale, and tags are optional. On success
 * the form clears and confirms; validation failures are shown honestly as an inline alert. Provenance
 * (source + captured-at + why) is recorded so the object is trustworthy and findable later.
 */
export function CaptureForm({
  onCaptured,
}: {
  readonly onCaptured: (title: string) => void;
}): ReactElement {
  const { captureContext } = useServices();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [source, setSource] = useState('');
  const [rationale, setRationale] = useState('');
  const [tags, setTags] = useState('');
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
    const trimmedSource = source.trim();
    const trimmedRationale = rationale.trim();

    const command: CaptureContextCommand = {
      title,
      body,
      tags: tagList,
      ...(trimmedSource.length > 0 ? { source: trimmedSource } : {}),
      ...(trimmedRationale.length > 0 ? { rationale: trimmedRationale } : {}),
    };

    try {
      const result = await captureContext.execute(command);
      if (result.ok) {
        setTitle('');
        setBody('');
        setSource('');
        setRationale('');
        setTags('');
        onCaptured(result.value.title);
      } else {
        setError(result.error.message);
      }
    } catch {
      // An infrastructure failure (e.g. storage quota/unavailable) must not dead-end the form:
      // surface it honestly and keep the user's input for retry (Permanent Runnable Rule).
      setError('Could not save — your local storage may be full or unavailable. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      aria-label="Capture context"
      className="flex flex-col gap-3"
    >
      <div>
        <label htmlFor="capture-title" className={LABEL_CLASS}>
          Title <span className="text-danger">*</span>
        </label>
        <input
          id="capture-title"
          required
          value={title}
          maxLength={MAX_TITLE_LENGTH}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="What is this?"
          className={FIELD_CLASS}
        />
      </div>

      <div>
        <label htmlFor="capture-body" className={LABEL_CLASS}>
          Content
        </label>
        <textarea
          id="capture-body"
          rows={5}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="The knowledge worth keeping…"
          className={`${FIELD_CLASS} resize-y`}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="capture-source" className={LABEL_CLASS}>
            Source
          </label>
          <input
            id="capture-source"
            value={source}
            onChange={(event) => setSource(event.target.value)}
            placeholder="manual"
            className={FIELD_CLASS}
          />
        </div>
        <div>
          <label htmlFor="capture-tags" className={LABEL_CLASS}>
            Tags
          </label>
          <input
            id="capture-tags"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder="comma, separated"
            className={FIELD_CLASS}
          />
        </div>
      </div>

      <div>
        <label htmlFor="capture-rationale" className={LABEL_CLASS}>
          Why it matters
        </label>
        <input
          id="capture-rationale"
          value={rationale}
          onChange={(event) => setRationale(event.target.value)}
          placeholder="Optional — the reason this is worth keeping"
          className={FIELD_CLASS}
        />
      </div>

      {error !== null ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div>
        <button
          type="submit"
          disabled={saving || title.trim().length === 0}
          className="inline-flex items-center justify-center rounded-md bg-action px-4 py-2 text-sm font-semibold text-action-foreground transition-colors duration-fast ease-standard hover:bg-action-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Capture'}
        </button>
      </div>
    </form>
  );
}
