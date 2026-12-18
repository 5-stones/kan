import { useId, useState } from "react";

interface Props {
  value: string;
  /** called with the typed text, or the chosen item's text */
  onChange: (text: string) => void;
  /** suggestions in order (option labels first, then values from other cards) */
  items: string[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * coraggio: free-text input whose suggestions open on focus and filter as you
 * type (a native <datalist> only shows them after typing or a double-click,
 * and differs per browser). Arrow keys move, Enter picks, Escape closes.
 */
export function AutofillInput({
  value,
  onChange,
  items,
  placeholder,
  disabled = false,
  className = "",
}: Props) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  // what the user typed since focusing: the list is unfiltered until they type
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState(-1);

  const unique = Array.from(new Set(items.filter(Boolean)));
  const needle = filter.trim().toLowerCase();
  const shown = needle
    ? unique.filter((item) => item.toLowerCase().includes(needle))
    : unique;
  const showList = open && !disabled && shown.length > 0;

  const choose = (item: string) => {
    onChange(item);
    setFilter("");
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className="kan-autofill relative w-full">
      <input
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        className={className}
        onFocus={() => {
          setFilter("");
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
        }}
        onChange={(e) => {
          setFilter(e.target.value);
          setOpen(true);
          setActive(-1);
          onChange(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, shown.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && showList && active >= 0) {
            e.preventDefault();
            const item = shown[active];
            if (item !== undefined) choose(item);
          } else if (e.key === "Escape" && showList) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="kan-autofill-list absolute left-0 right-0 top-full z-50 mt-1 max-h-48 overflow-y-auto rounded border border-light-300 bg-white py-1 shadow-lg dark:border-dark-600 dark:bg-dark-200"
        >
          {shown.map((item, index) => (
            <li
              key={item}
              role="option"
              aria-selected={index === active}
              // mousedown: before the input's blur closes the list
              onMouseDown={(e) => {
                e.preventDefault();
                choose(item);
              }}
              onMouseEnter={() => setActive(index)}
              className={`cursor-pointer px-2 py-1.5 text-sm text-neutral-900 dark:text-dark-1000 ${
                index === active ? "bg-light-100 dark:bg-dark-300" : ""
              }`}
            >
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
