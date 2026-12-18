import { format as formatDate, isValid, parseISO } from "date-fns";
import { load } from "js-yaml";
import { z } from "zod";

// ─── Field types ──────────────────────────────────────────────────────────────

// Standard HTML <input> types that render as a plain input element.
export const HTML_INPUT_TYPES = [
  "text",
  "number",
  "range",
  "tel",
  "email",
  "url",
  "search",
  "password",
  "color",
  "time",
  "month",
  "week",
] as const;

export type HtmlInputType = (typeof HTML_INPUT_TYPES)[number];

export function isHtmlInputType(type: string): type is HtmlInputType {
  return (HTML_INPUT_TYPES as readonly string[]).includes(type);
}

export const CustomFieldTypeSchema = z.enum([
  ...HTML_INPUT_TYPES,
  "textarea",
  "richtext",
  "date",
  "datetime-local",
  "select",
  "section",
  "address",
  "list",
  "timeseries",
  "keyvalue",
]);

export type CustomFieldType = z.infer<typeof CustomFieldTypeSchema>;

// ─── Field definition (recursive via z.lazy) ─────────────────────────────────

export interface CustomFieldDef {
  title: string;
  type: CustomFieldType;
  showOnBoard?: boolean;
  multiple?: boolean;
  style?: "checkbox" | "radio" | "dropdown" | "autofill";
  alwaysExpanded?: boolean;
  hideLabel?: boolean;
  /** section fields: render compactly as "label: value" beneath the previous field, sharing its layout cell */
  inline?: boolean;
  // coraggio: a note attached to the previous field: "+ note" under it until it's filled in
  note?: boolean;
  placeholder?: string;
  description?: string;
  autofillLimit?: number;
  autofillFromCards?: boolean;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  /** checkbox/radio styles: append an "Other" option with a free-text input. A string sets its label. */
  allowOther?: boolean | string;
  /** date/datetime-local: date-fns display format (e.g. "MMMM d, yyyy") */
  format?: string;
  /** encrypted at rest and only shown to users allowed to see sensitive data */
  sensitive?: boolean;
  default?: string | string[];
  options?: Record<string, string>;
  fields?: Record<string, CustomFieldDef>;
}

export const CustomFieldDefSchema: z.ZodType<CustomFieldDef> = z.lazy(() =>
  z.object({
    title: z.string(),
    type: CustomFieldTypeSchema,
    showOnBoard: z.boolean().optional(),
    multiple: z.boolean().optional(),
    style: z.enum(["checkbox", "radio", "dropdown", "autofill"]).optional(),
    alwaysExpanded: z.boolean().optional(),
    hideLabel: z.boolean().optional(),
    inline: z.boolean().optional(),
    note: z.boolean().optional(), // coraggio
    placeholder: z.string().optional(),
    description: z.string().optional(),
    autofillLimit: z.number().optional(),
    autofillFromCards: z.boolean().optional(),
    min: z.union([z.number(), z.string()]).optional(),
    max: z.union([z.number(), z.string()]).optional(),
    step: z.union([z.number(), z.string()]).optional(),
    allowOther: z.union([z.boolean(), z.string()]).optional(),
    format: z.string().optional(),
    sensitive: z.boolean().optional(),
    default: z.union([z.string(), z.array(z.string())]).optional(),
    options: z.record(z.string(), z.string()).optional(),
    fields: z.record(z.string(), CustomFieldDefSchema).optional(),
  }),
);

// ─── Built-in field override (only title is overridable) ─────────────────────

export const BuiltinFieldOverrideSchema = z.object({
  title: z.string().optional(),
  showOnBoard: z.boolean().optional(),
  placeholder: z.string().optional(),
  /** description only: encrypted at rest and hidden from users who can't see sensitive data */
  sensitive: z.boolean().optional(),
});

export type BuiltinFieldOverride = z.infer<typeof BuiltinFieldOverrideSchema>;

// ─── main section ─────────────────────────────────────────────────────────────
// Supports overriding built-in field titles (description, etc.)
// AND adding custom fields/sections.

const MainFieldSchema = z.union([
  CustomFieldDefSchema,
  BuiltinFieldOverrideSchema,
]);

export const MainSectionSchema = z.object({
  newCardTitle: z.string().optional(),
  /** explanation of each list (status), keyed by list name; shown as an info popover on the board */
  listInfo: z.record(z.string(), z.string()).optional(),
  fields: z.record(z.string(), MainFieldSchema).optional(),
});

export type MainSection = z.infer<typeof MainSectionSchema>;

// ─── sidebar section ──────────────────────────────────────────────────────────
// Supports overriding built-in labels (list, labels, members, dueDate)
// AND adding custom fields/sections.

const SidebarFieldSchema = z.union([
  // Custom field
  CustomFieldDefSchema,
  // Built-in override (only has title/showOnBoard, no type)
  BuiltinFieldOverrideSchema,
]);

export const SidebarSectionSchema = z.object({
  fields: z.record(z.string(), SidebarFieldSchema).optional(),
});

export type SidebarSection = z.infer<typeof SidebarSectionSchema>;

// ─── Top-level custom section ─────────────────────────────────────────────────
// Any section key outside of main/sidebar is a custom section.

export const CustomTopLevelSectionSchema = z.object({
  title: z.string().optional(),
  type: z.enum(["section", "timeseries"]).optional(),
  fields: z.record(z.string(), CustomFieldDefSchema).optional(),
  alwaysExpanded: z.boolean().optional(),
  /** the whole section is encrypted at rest and hidden from users who can't see sensitive data */
  sensitive: z.boolean().optional(),
});

export type CustomTopLevelSection = z.infer<typeof CustomTopLevelSectionSchema>;

// ─── Full config ──────────────────────────────────────────────────────────────

export const CustomFieldsConfigSchema = z
  .object({
    main: MainSectionSchema.optional(),
    sidebar: SidebarSectionSchema.optional(),
  })
  .catchall(CustomTopLevelSectionSchema);

export type CustomFieldsConfig = z.infer<typeof CustomFieldsConfigSchema>;

// ─── Parse + validate YAML ────────────────────────────────────────────────────

/**
 * Parse a YAML string into a validated CustomFieldsConfig.
 * Throws a descriptive error if the YAML is invalid or the schema does not match.
 */
export function parseCustomFieldsConfig(yaml: string): CustomFieldsConfig {
  let raw: unknown;

  try {
    raw = load(yaml);
  } catch (err) {
    throw new Error(
      `Custom fields config is not valid YAML: ${(err as Error).message}`,
    );
  }

  if (raw === null || raw === undefined) {
    return {};
  }

  const result = CustomFieldsConfigSchema.safeParse(raw);

  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const path = firstIssue?.path.join(".") ?? "unknown";
    const message = firstIssue?.message ?? "Unknown validation error";
    throw new Error(`Custom fields config error at "${path}": ${message}`);
  }

  return result.data;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Returns all custom sections (excludes the reserved main/sidebar keys).
 */
/** The configured explanation for a list (status), matched by name ignoring case. */
export function getListInfo(
  config: CustomFieldsConfig | null | undefined,
  listName: string,
): string | undefined {
  const listInfo = config?.main?.listInfo;
  if (!listInfo) return undefined;
  const name = listName.trim().toLowerCase();
  return Object.entries(listInfo).find(
    ([key]) => key.trim().toLowerCase() === name,
  )?.[1];
}

export function getCustomSections(
  config: CustomFieldsConfig,
): { key: string; section: CustomTopLevelSection }[] {
  return Object.entries(config)
    .filter(([key]) => key !== "main" && key !== "sidebar")
    .map(([key, section]) => ({
      key,
      section: section as CustomTopLevelSection,
    }));
}

/**
 * Returns sidebar custom fields (excludes the built-in keys).
 */
const BUILTIN_SIDEBAR_KEYS = new Set(["list", "labels", "members", "dueDate"]);

export function getSidebarCustomFields(
  config: CustomFieldsConfig,
): { key: string; field: CustomFieldDef }[] {
  const sidebar = config.sidebar;
  if (!sidebar?.fields) return [];

  return Object.entries(sidebar.fields)
    .filter(([key]) => !BUILTIN_SIDEBAR_KEYS.has(key))
    .filter(
      (entry): entry is [string, CustomFieldDef] =>
        "type" in (entry[1] as object),
    )
    .map(([key, field]) => ({ key, field }));
}

/**
 * Returns main custom fields (excludes the built-in keys).
 */
const BUILTIN_MAIN_KEYS = new Set(["id", "description", "title", "checklists"]);

export function getMainCustomFields(
  config: CustomFieldsConfig,
): { key: string; field: CustomFieldDef }[] {
  const main = config.main;
  if (!main?.fields) return [];

  return Object.entries(main.fields)
    .filter(([key]) => !BUILTIN_MAIN_KEYS.has(key))
    .filter(
      (entry): entry is [string, CustomFieldDef] =>
        "type" in (entry[1] as object),
    )
    .map(([key, field]) => ({ key, field }));
}

export const DEFAULT_DATE_DISPLAY_FORMAT = "MMM d, yyyy";
export const DEFAULT_DATETIME_DISPLAY_FORMAT = "MMM d, yyyy HH:mm";

// ─── Validation ───────────────────────────────────────────────────────────────

export const MIN_PHONE_DIGITS = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Why a typed value isn't valid for the field, or null when it is (or is blank).
 * Phone numbers (`tel`) need at least 10 digits; emails need the `name@domain.tld` shape.
 */
export function validateFieldValue(
  field: Pick<CustomFieldDef, "type">,
  text: string,
): string | null {
  const value = text.trim();
  if (!value) return null;

  if (field.type === "tel") {
    const digits = value.replace(/\D/g, "").length;
    return digits >= MIN_PHONE_DIGITS
      ? null
      : `Enter a phone number with at least ${MIN_PHONE_DIGITS} digits`;
  }
  if (field.type === "email") {
    return EMAIL_PATTERN.test(value) ? null : "Enter a valid email address";
  }
  return null;
}

/**
 * Human-readable text for a field value, e.g. for board cards.
 * Dates use the field's `format` (date-fns pattern) or the defaults above.
 */
export function formatFieldDisplayValue(
  field: CustomFieldDef,
  value: unknown,
): string {
  if (value == null) return "";
  if (field.type === "date" || field.type === "datetime-local") {
    const date = typeof value === "string" ? parseISO(value) : null;
    if (date && isValid(date)) {
      return formatDate(
        date,
        field.format ??
          (field.type === "date"
            ? DEFAULT_DATE_DISPLAY_FORMAT
            : DEFAULT_DATETIME_DISPLAY_FORMAT),
      );
    }
  }
  if (Array.isArray(value)) return value.map(String).join(", ");
  return String(value);
}

/**
 * Recursively collect all fields with showOnBoard: true from the entire config.
 */
export function getShowOnBoardFields(
  config: CustomFieldsConfig,
): { sectionKey: string; fieldKey: string; field: CustomFieldDef }[] {
  const results: {
    sectionKey: string;
    fieldKey: string;
    field: CustomFieldDef;
  }[] = [];

  function walkFields(
    sectionKey: string,
    fields: Record<string, CustomFieldDef>,
  ) {
    for (const [fieldKey, field] of Object.entries(fields)) {
      if (field.showOnBoard) {
        results.push({ sectionKey, fieldKey, field });
      }
      if (field.fields) {
        walkFields(sectionKey, field.fields);
      }
    }
  }

  // Check sidebar custom fields
  const sidebarCustom = getSidebarCustomFields(config);
  for (const { key, field } of sidebarCustom) {
    if (field.showOnBoard) {
      results.push({ sectionKey: "sidebar", fieldKey: key, field });
    }
    if (field.fields) {
      walkFields("sidebar", field.fields);
    }
  }

  // Check sidebar built-in overrides with showOnBoard
  const sidebar = config.sidebar;
  if (sidebar?.fields) {
    for (const [key, fieldOrOverride] of Object.entries(sidebar.fields)) {
      if (
        BUILTIN_SIDEBAR_KEYS.has(key) &&
        (fieldOrOverride as BuiltinFieldOverride).showOnBoard
      ) {
        // built-in sidebar fields with showOnBoard are already shown natively;
        // skip to avoid double-rendering
        continue;
      }
    }
  }

  // Check main-panel custom fields
  const mainCustom = getMainCustomFields(config);
  for (const { key, field } of mainCustom) {
    if (field.showOnBoard) {
      results.push({ sectionKey: "main", fieldKey: key, field });
    }
    if (field.fields) {
      walkFields("main", field.fields);
    }
  }

  // Check main-panel custom sections
  for (const { key: sectionKey, section } of getCustomSections(config)) {
    if (section.fields) {
      walkFields(sectionKey, section.fields);
    }
  }

  return results;
}

/**
 * Safely get a nested value from customData using a dot-separated path.
 */
export function getCustomDataValue(
  customData: Record<string, unknown> | null | undefined,
  sectionKey: string,
  fieldKey: string,
): unknown {
  if (!customData) return undefined;
  const section = customData[sectionKey];
  if (section === null || section === undefined) return undefined;
  if (typeof section === "object" && !Array.isArray(section)) {
    return (section as Record<string, unknown>)[fieldKey];
  }
  return undefined;
}


// ─── Sensitive data ───────────────────────────────────────────────────────────

/** Where a config's sensitive (encrypted) data lives in card.customData and the description. */
export interface SensitivePaths {
  /** whole top-level sections: customData[section] */
  sections: string[];
  /** single fields of a section (or of main/sidebar): customData[section][field] */
  fields: { section: string; field: string }[];
  /** a field of every entry of a timeseries section: customData[section][i][field] */
  entryFields: { section: string; field: string }[];
  /** card.description (the built-in notes) */
  description: boolean;
}

export function getSensitivePaths(config: CustomFieldsConfig | null | undefined): SensitivePaths {
  const paths: SensitivePaths = { sections: [], fields: [], entryFields: [], description: false };
  if (!config) return paths;

  const description = config.main?.fields?.description;
  paths.description = Boolean(description && "sensitive" in description && description.sensitive);

  for (const sectionKey of ["main", "sidebar"] as const) {
    for (const [key, field] of Object.entries(config[sectionKey]?.fields ?? {})) {
      if (key === "description") continue;
      if ("type" in field && field.sensitive) paths.fields.push({ section: sectionKey, field: key });
    }
  }

  for (const [key, value] of Object.entries(config)) {
    if (key === "main" || key === "sidebar" || typeof value !== "object") continue;
    const section = value as CustomTopLevelSection;
    if (section.sensitive) {
      paths.sections.push(key);
      continue;
    }
    for (const [fieldKey, field] of Object.entries(section.fields ?? {})) {
      if (!field.sensitive) continue;
      if (section.type === "timeseries") paths.entryFields.push({ section: key, field: fieldKey });
      else paths.fields.push({ section: key, field: fieldKey });
    }
  }
  return paths;
}

export function hasSensitivePaths(paths: SensitivePaths) {
  return (
    paths.description ||
    paths.sections.length > 0 ||
    paths.fields.length > 0 ||
    paths.entryFields.length > 0
  );
}
