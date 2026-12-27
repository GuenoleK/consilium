import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { MAX_TOPIC_DESCRIPTION_LENGTH, MAX_TOPIC_TITLE_LENGTH } from "@consilium/core";
import { useTranslation } from "../../../../i18n";
import { Icon } from "../../../../shared/components/Icon/Icon";
import "./EditTopicDialog.scss";

interface EditTopicDialogProps {
  open: boolean;
  initialTitle: string;
  initialDescription: string;
  onClose: () => void;
  onSave: (input: { title: string; description: string }) => Promise<void>;
}

export function EditTopicDialog({ open, initialTitle, initialDescription, onClose, onSave }: EditTopicDialogProps) {
  const { t } = useTranslation();
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTitle(initialTitle);
      setDescription(initialDescription);
      setError(false);
      setSubmitting(false);
      setRendered(true);
      setClosing(false);
      return;
    }

    if (!rendered) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
      setError(false);
      setSubmitting(false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [initialDescription, initialTitle, open, rendered]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.requestAnimationFrame(() => titleRef.current?.focus());

    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [open]);

  if (!rendered) return null;

  const closeWithAnimation = () => {
    if (submitting || closing) return;
    setClosing(true);
    window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
      setError(false);
      onClose();
    }, 180);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    setError(false);
    try {
      await onSave({ title: title.trim(), description: description.trim() });
      onClose();
    } catch {
      setError(true);
      setSubmitting(false);
    }
  };

  return <div
    className={`edit-topic-dialog${closing ? " edit-topic-dialog--closing" : ""}`}
    role="presentation"
    onClick={(event) => { if (event.target === event.currentTarget) closeWithAnimation(); }}
    onKeyDown={(event) => { if (event.key === "Escape") closeWithAnimation(); }}
  >
    <section className="edit-topic-dialog__panel" role="dialog" aria-modal="true" aria-labelledby="edit-topic-dialog-title">
      <header className="edit-topic-dialog__header">
        <span className="edit-topic-dialog__icon"><Icon name="edit" /></span>
        <div>
          <span>{t("editTopicDialog.eyebrow")}</span>
          <h2 id="edit-topic-dialog-title">{t("editTopicDialog.title")}</h2>
        </div>
        <button type="button" onClick={closeWithAnimation} disabled={submitting} aria-label={t("common.close")}><Icon name="close" /></button>
      </header>

      <form className="edit-topic-dialog__form" onSubmit={(event) => void submit(event)}>
        <label>
          <span>{t("editTopicDialog.name")}</span>
          <input
            ref={titleRef}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={MAX_TOPIC_TITLE_LENGTH}
            disabled={submitting}
            required
          />
        </label>

        <label>
          <span>{t("editTopicDialog.context")} <small>{t("editTopicDialog.optional")}</small></span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={MAX_TOPIC_DESCRIPTION_LENGTH}
            disabled={submitting}
          />
          <small className="edit-topic-dialog__count">{description.length}/{MAX_TOPIC_DESCRIPTION_LENGTH}</small>
        </label>

        {error && <p className="edit-topic-dialog__error" role="alert"><Icon name="error" />{t("editTopicDialog.error")}</p>}

        <footer className="edit-topic-dialog__actions">
          <button type="button" className="edit-topic-dialog__cancel" onClick={closeWithAnimation} disabled={submitting}>{t("common.cancel")}</button>
          <button
            type="submit"
            className={`edit-topic-dialog__submit${submitting ? " edit-topic-dialog__submit--loading" : ""}`}
            disabled={!title.trim() || submitting}
          >
            <Icon name={submitting ? "progress_activity" : "check"} />
            {submitting ? t("editTopicDialog.submitting") : t("editTopicDialog.submit")}
          </button>
        </footer>
      </form>
    </section>
  </div>;
}
