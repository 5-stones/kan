import { useEffect, useRef, useState } from "react";
import { HiChatBubbleLeft, HiEnvelope, HiPhone } from "react-icons/hi2";

import type { CustomFieldDef } from "@kan/shared";
import { validateFieldValue } from "@kan/shared";
import { api } from "~/utils/api";

interface Props {
  fieldKey: string;
  field: CustomFieldDef;
  value: unknown;
  onChange: (value: string | number | null) => void;
  canEdit?: boolean;
  embedded?: boolean;
  boardPublicId: string;
  sectionKey?: string;
  isSidebar?: boolean;
}

export function TextField({
  fieldKey,
  field,
  value,
  onChange,
  canEdit = true,
  embedded = false,
  boardPublicId,
  sectionKey,
  isSidebar = false,
}: Props) {
  const externalValue = value != null ? String(value) : "";
  const [draft, setDraft] = useState(externalValue);
  const [isFocused, setIsFocused] = useState(embedded);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { data: suggestions } = api.card.getCustomFieldValues.useQuery(
    {
      boardPublicId,
      fieldKey,
      sectionKey,
      limit: field.autofillLimit ?? 10,
    },
    {
      enabled: Boolean(field.autofillFromCards && isFocused && canEdit),
    },
  );

  // Keep draft in sync if external value changes (e.g. server refresh)
  useEffect(() => {
    setDraft(externalValue);
    setError(null);
  }, [externalValue]);

  // Handle auto-resize for textarea
  useEffect(() => {
    if (field.type === "textarea" && textareaRef.current) {
      textareaRef.current.style.height = "auto";
      const newHeight = textareaRef.current.scrollHeight;
      const minHeight = isFocused || embedded ? 80 : 0;
      textareaRef.current.style.height = `${Math.max(newHeight, minHeight)}px`;
    }
  }, [draft, field.type, isFocused, embedded]);

  const isNumeric = field.type === "number" || field.type === "range";
  // phone numbers and emails get call/text/email buttons next to them (not in forms)
  const hasContactLinks =
    !embedded && (field.type === "tel" || field.type === "email");

  const commit = (val: string) => {
    // phone numbers and emails must be valid before they're saved (blank is fine)
    const invalid = validateFieldValue(field, val);
    setError(invalid);
    if (invalid) return;
    if (val === externalValue) return;
    if (isNumeric) {
      onChange(val === "" ? null : Number(val));
    } else {
      onChange(val === "" ? null : val);
    }
  };

  const handleBlur = () => {
    if (!embedded) {
      setIsFocused(false);
    }
    commit(draft);
  };

  const handleSuggestionClick = (val: string) => {
    setDraft(val);
    commit(val);
    setIsFocused(false);
  };

  const baseClass =
    "w-full rounded bg-light-50 px-2 py-1.5 text-sm text-neutral-900 border border-light-400 focus:border-neutral-400 focus:outline-none " +
    "dark:bg-dark-100 dark:text-dark-1000 dark:border-dark-700 dark:focus:border-dark-600";

  const staticClass = `w-full rounded bg-transparent ${
    isSidebar ? "py-1 pl-2 text-xs border-light-50 dark:border-dark-50" : "px-2 py-1 text-sm border-transparent"
  } text-neutral-900 dark:text-dark-1000 border hover:border-light-400 dark:hover:border-dark-400 focus:border-neutral-400 dark:focus:border-dark-600 focus:outline-none ${
    isSidebar ? "" : "-mx-2 w-[calc(100%+1rem)]"
  }`;

  const filteredSuggestions = (
    (suggestions as string[] | undefined) ?? []
  ).filter((val: string) => val.toLowerCase().includes(draft.toLowerCase()) && val !== draft);

  return (
    <div className="relative w-full">
      {field.description && (
        <p className="mb-1 text-[11px] text-neutral-500 dark:text-dark-700">
          {field.description}
        </p>
      )}
      {field.type === "textarea" ? (
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={handleBlur}
          readOnly={!canEdit}
          placeholder={field.placeholder}
          rows={1}
          className={`${
            embedded ? baseClass : staticClass
          } resize-none overflow-hidden`}
        />
      ) : field.type === "range" ? (
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={field.min}
            max={field.max}
            step={field.step}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPointerUp={(e) => commit(e.currentTarget.value)}
            onKeyUp={(e) => commit(e.currentTarget.value)}
            onBlur={handleBlur}
            disabled={!canEdit}
            // exposes the filled portion of the track (0-100) for styling
            style={{ "--range-pct": rangePercent(draft, field) } as React.CSSProperties}
            // unset: the browser still draws the thumb mid-track, so the theme mutes it
            data-empty={draft === "" ? "" : undefined}
            className="flex-1 disabled:opacity-60"
          />
          <span className="w-6 text-right text-sm tabular-nums text-neutral-900 dark:text-dark-1000">
            {draft === "" ? "–" : draft}
          </span>
        </div>
      ) : (
        <div className={hasContactLinks ? "flex min-w-0 items-center gap-1" : ""}>
        <input
          type={field.type}
          min={field.min}
          max={field.max}
          step={field.step}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={handleBlur}
          readOnly={!canEdit}
          // readOnly doesn't stop the color picker from opening
          disabled={!canEdit && field.type === "color"}
          placeholder={field.placeholder}
          aria-invalid={error ? true : undefined}
          className={`${embedded ? baseClass : staticClass} ${
            field.type === "color" ? "h-8 cursor-pointer p-0.5" : ""
          } ${error ? "!border-red-500" : ""} ${
            // the contact buttons sit beside the input
            hasContactLinks ? "min-w-0 flex-1" : ""
          }`}
        />
        {hasContactLinks && !isFocused && !error && (
          <ContactLinks type={field.type} value={externalValue} />
        )}
        </div>
      )}
      {error && (
        <p className="kan-field-error mt-1 text-[11px] text-red-500">{error}</p>
      )}

      {isFocused && filteredSuggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-40 overflow-y-auto rounded border border-light-300 bg-white shadow-lg dark:border-dark-600 dark:bg-dark-200">
          {filteredSuggestions.map((val: string) => (
            <div
              key={val}
              onMouseDown={(e) => {
                e.preventDefault();
                handleSuggestionClick(val);
              }}
              className="cursor-pointer px-2 py-1.5 text-sm hover:bg-light-100 dark:hover:bg-dark-300"
            >
              {val}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function rangePercent(value: string, field: CustomFieldDef) {
  const min = Number(field.min ?? 0);
  const max = Number(field.max ?? 100);
  if (value === "" || max <= min) return 0;
  return Math.min(100, Math.max(0, ((Number(value) - min) / (max - min)) * 100));
}

/** Call/text or email buttons beside a saved, valid phone number or email address. */
function ContactLinks({ type, value }: { type: string; value: string }) {
  const text = value.trim();
  if (!text || (type !== "tel" && type !== "email")) return null;
  if (validateFieldValue({ type: type as CustomFieldDef["type"] }, text)) return null;

  const linkClass =
    "kan-contact-link shrink-0 rounded p-1 text-neutral-500 hover:bg-light-200 hover:text-neutral-900 dark:text-dark-800 dark:hover:bg-dark-300 dark:hover:text-dark-1000";

  const number = text.replace(/[^\d+]/g, "");
  return (
    <span className="kan-contact-links flex shrink-0 items-center">
      {type === "email" ? (
        <a href={`mailto:${text}`} className={linkClass} title="Email" aria-label="Email">
          <HiEnvelope className="h-4 w-4" />
        </a>
      ) : (
        <>
          <a href={`tel:${number}`} className={linkClass} title="Call" aria-label="Call">
            <HiPhone className="h-4 w-4" />
          </a>
          <a href={`sms:${number}`} className={linkClass} title="Text" aria-label="Text">
            <HiChatBubbleLeft className="h-4 w-4" />
          </a>
        </>
      )}
    </span>
  );
}
