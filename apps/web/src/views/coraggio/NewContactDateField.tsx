import { format } from "date-fns";
import { useState } from "react";
import { HiChevronDown, HiXMark } from "react-icons/hi2";

import DateSelector from "~/components/DateSelector";

/**
 * Labelled date field for the new contact form (the follow-up date): a button
 * that opens a calendar, with a clear button once a date is picked.
 */
export function NewContactDateField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: Date | null | undefined;
  onChange: (date: Date | null) => void;
  placeholder: string;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="new-contact-date-field flex flex-col">
      <label className="mb-2 block text-xs font-medium text-[rgb(126,126,126)] dark:text-dark-800">
        {label}
      </label>
      <div className="relative">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className={`flex w-full items-center justify-between rounded border border-light-400 bg-light-50 px-2 py-1.5 text-left text-sm dark:border-dark-700 dark:bg-dark-100 ${
            value
              ? "text-neutral-900 dark:text-dark-1000"
              : "text-neutral-400 dark:text-dark-600"
          }`}
        >
          <span>{value ? format(value, "MMM d, yyyy") : placeholder}</span>
          <HiChevronDown className="h-4 w-4 shrink-0" />
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute right-7 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-400 hover:bg-light-200 dark:text-dark-700 dark:hover:bg-dark-200"
            aria-label="Clear date"
          >
            <HiXMark className="h-3.5 w-3.5" />
          </button>
        )}
        {isOpen && (
          <>
            <div
              className="fixed inset-0 z-10"
              onClick={() => setIsOpen(false)}
            />
            <div
              className="absolute left-0 top-full z-20 mt-1 rounded-md border border-light-200 bg-light-50 shadow-lg dark:border-dark-200 dark:bg-dark-100"
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <DateSelector
                selectedDate={value ?? undefined}
                onDateSelect={(date) => {
                  onChange(date ?? null);
                  setIsOpen(false);
                }}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
