import { t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";

import type {
  CustomFieldDef,
  CustomFieldsConfig,
  CustomTopLevelSection,
} from "@kan/shared";
import {
  getCustomSections,
  getSidebarCustomFields,
  getMainCustomFields,
} from "@kan/shared";
import type { WorkspaceMember } from "~/components/Editor";
import { api } from "~/utils/api";

import { FieldRenderer } from "./custom-fields/FieldRenderer";
import { FieldHeader } from "./custom-fields/FieldHeader";
import { SensitiveIcon, SensitivePlaceholder } from "./custom-fields/Sensitive";
import { TimeseriesField } from "./custom-fields/TimeseriesField";

interface Props {
  panel: "main" | "sidebar";
  cardPublicId: string;
  boardPublicId: string;
  config: CustomFieldsConfig;
  customData: Record<string, unknown> | null;
  workspaceMembers: WorkspaceMember[];
  canEdit?: boolean;
  /** False: sensitive fields and sections show a placeholder and can't be edited */
  canViewSensitive?: boolean;
}

export function CustomFields({
  panel,
  cardPublicId,
  boardPublicId,
  config,
  customData,
  workspaceMembers,
  canEdit = true,
  canViewSensitive = true,
}: Props) {
  const utils = api.useUtils();

  const updateCard = api.card.update.useMutation({
    onSettled: () => {
      void utils.card.byId.invalidate({ cardPublicId });
      // coraggio: the server may add/remove the "minor" label (date of birth)
      void utils.board.byId.invalidate();
    },
  });

  const handleSectionChange = (sectionKey: string, newSectionValue: unknown) => {
    const merged: Record<string, unknown> = {
      ...(customData ?? {}),
      [sectionKey]: newSectionValue,
    };
    updateCard.mutate({ cardPublicId, customData: merged });
  };

  const handleFieldChange = (
    sectionKey: string,
    fieldKey: string,
    newValue: unknown,
  ) => {
    const section =
      customData?.[sectionKey] != null &&
      typeof customData[sectionKey] === "object" &&
      !Array.isArray(customData[sectionKey])
        ? (customData[sectionKey] as Record<string, unknown>)
        : {};
    handleSectionChange(sectionKey, { ...section, [fieldKey]: newValue });
  };

  if (panel === "main") {
    const sections = getCustomSections(config);
    const mainFields = getMainCustomFields(config);
    if (!sections.length && !mainFields.length) return null;

    return (
      <div className="kan-custom-sections flex flex-col gap-5 pb-4">
        {mainFields.length > 0 && (
          <div className="kan-custom-section kan-section-main flex flex-col gap-3 border-t border-light-200 pt-4 dark:border-dark-300">
            {mainFields.map(({ key, field }) => (
              <CardDetailField
                key={key}
                fieldKey={key}
                field={field}
                value={
                  (customData?.main as Record<string, unknown> | undefined)?.[
                    key
                  ]
                }
                onChange={(v) => handleFieldChange("main", key, v)}
                workspaceMembers={workspaceMembers}
                canEdit={canEdit}
                canViewSensitive={canViewSensitive}
                boardPublicId={boardPublicId}
                sectionKey="main"
              />
            ))}
          </div>
        )}

        {sections.map(({ key, section }) =>
          section.type === "timeseries" ? (
            <TimeseriesSection
              key={key}
              sectionKey={key}
              section={section}
              customData={customData}
              workspaceMembers={workspaceMembers}
              canEdit={canEdit}
              canViewSensitive={canViewSensitive}
              boardPublicId={boardPublicId}
              onSectionChange={handleSectionChange}
            />
          ) : (
            <RegularSection
              key={key}
              sectionKey={key}
              section={section}
              customData={customData}
              workspaceMembers={workspaceMembers}
              canEdit={canEdit}
              canViewSensitive={canViewSensitive}
              boardPublicId={boardPublicId}
              onFieldChange={handleFieldChange}
            />
          ),
        )}
      </div>
    );
  }

  // sidebar panel — render sidebar custom fields (beyond built-ins)
  const sidebarCustom = getSidebarCustomFields(config);
  if (!sidebarCustom.length) return null;

  return (
    <div className="flex flex-col">
      {sidebarCustom.map(({ key, field }) => (
        <CardDetailField
          key={key}
          fieldKey={key}
          field={field}
          value={
            (customData?.sidebar as Record<string, unknown> | undefined)?.[key]
          }
          onChange={(v) => handleFieldChange("sidebar", key, v)}
          workspaceMembers={workspaceMembers}
          canEdit={canEdit}
          canViewSensitive={canViewSensitive}
          boardPublicId={boardPublicId}
          sectionKey="sidebar"
          isSidebar={true}
        />
      ))}
    </div>
  );
}


// ─── Card Detail Fields ──────────────────────────────────────────────────────

interface CardDetailFieldProps {
  fieldKey: string;
  field: any;
  value: any;
  onChange: (v: any) => void;
  workspaceMembers: WorkspaceMember[];
  canEdit: boolean;
  canViewSensitive?: boolean;
  boardPublicId: string;
  sectionKey?: string;
  isSidebar?: boolean;
}

function CardDetailField({
  fieldKey,
  field,
  value,
  onChange,
  workspaceMembers,
  canEdit,
  canViewSensitive = true,
  boardPublicId,
  sectionKey,
  isSidebar = false,
}: CardDetailFieldProps) {
  const sensitive = Boolean((field as CustomFieldDef).sensitive);
  const hidden = sensitive && !canViewSensitive;
  const isComplex =
    field.type === "list" ||
    field.type === "timeseries" ||
    field.type === "keyvalue" ||
    field.type === "address";

  const empty =
    value == null ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === "object" && Object.keys(value).length === 0);

  const [collapsed, setCollapsed] = useState(!field.alwaysExpanded && empty);
  const [triggerAddCount, setTriggerAddCount] = useState(0);

  const handleAdd = () => {
    setCollapsed(false);
    setTriggerAddCount((c) => c + 1);
  };

  const handleToggle = () => {
    if (collapsed && empty) {
      handleAdd();
    } else {
      setCollapsed(!collapsed);
    }
  };

  // coraggio: a note attached to the previous field ("+ note" until it's filled in)
  if (!isComplex && (field as CustomFieldDef).note && !isSidebar) {
    return (
      <NoteField
        fieldKey={fieldKey}
        field={field as CustomFieldDef}
        value={value as unknown}
        onChange={onChange}
        workspaceMembers={workspaceMembers}
        canEdit={canEdit}
        hidden={hidden}
        boardPublicId={boardPublicId}
        sectionKey={sectionKey}
      />
    );
  }

  if (!isComplex && field.inline && !isSidebar) {
    return (
      <div
        key={fieldKey}
        className={`kan-field-row kan-field-row-${fieldKey} kan-field-row-inline flex flex-row items-baseline gap-1`}
      >
        <label className="kan-field-label inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[rgb(126,126,126)] dark:text-dark-800">
          {field.title}
          {sensitive && <SensitiveIcon />}:
        </label>
        <div className="min-w-0 flex-1">
          {hidden ? <SensitivePlaceholder /> : <FieldRenderer
            fieldKey={fieldKey}
            field={field}
            value={value}
            onChange={onChange}
            workspaceMembers={workspaceMembers}
            canEdit={canEdit}
            boardPublicId={boardPublicId}
            sectionKey={sectionKey}
          />}
        </div>
      </div>
    );
  }

  if (!isComplex) {
    return (
      <div
        key={fieldKey}
        className={`kan-field-row kan-field-row-${fieldKey} flex ${isSidebar ? "flex-row mb-4" : "flex-col"}`}
      >
        {!field.hideLabel && (
          <label
            className={`kan-field-label ${
              isSidebar
                ? "my-2 w-[100px] shrink-0 text-sm font-medium"
                : "mb-2 block text-xs font-medium text-[rgb(126,126,126)] dark:text-dark-800"
            }`}
          >
            <span className="inline-flex items-center gap-1">
              {field.title}
              {sensitive && <SensitiveIcon />}
            </span>
          </label>
        )}
        <div className="flex-1">
          {hidden ? <SensitivePlaceholder /> : <FieldRenderer
            fieldKey={fieldKey}
            field={field}
            value={value}
            onChange={onChange}
            workspaceMembers={workspaceMembers}
            canEdit={canEdit}
            boardPublicId={boardPublicId}
            sectionKey={sectionKey}
            isSidebar={isSidebar}
          />}
          {field.description && (
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-dark-700">
              {field.description}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      key={fieldKey}
      className={`kan-field-row kan-field-row-${fieldKey} flex flex-col`}
    >
      <FieldHeader
        title={field.title}
        sensitive={sensitive}
        onToggle={hidden ? undefined : handleToggle}
        onAdd={
          !hidden && canEdit && !(field.type === "address" && !collapsed)
            ? field.type === "address"
              ? handleToggle
              : handleAdd
            : undefined
        }
        collapsed={collapsed}
      />
      {hidden && <SensitivePlaceholder className="pl-4" />}
      {!hidden && !collapsed && (
        <div className="pl-4">
          <FieldRenderer
            fieldKey={fieldKey}
            field={field}
            value={value}
            onChange={onChange}
            workspaceMembers={workspaceMembers}
            canEdit={canEdit}
            boardPublicId={boardPublicId}
            sectionKey={sectionKey}
            triggerAddCount={triggerAddCount}
          />
        </div>
      )}
    </div>
  );
}

// coraggio: a field's note, e.g. under a slider. While empty it's just a
// "+ note" button; it closes again if left empty.
function NoteField({
  fieldKey,
  field,
  value,
  onChange,
  workspaceMembers,
  canEdit,
  hidden,
  boardPublicId,
  sectionKey,
}: {
  fieldKey: string;
  field: CustomFieldDef;
  value: unknown;
  onChange: (value: unknown) => void;
  workspaceMembers: WorkspaceMember[];
  canEdit: boolean;
  hidden: boolean;
  boardPublicId: string;
  sectionKey?: string;
}) {
  const hasValue = value != null && String(value).trim() !== "";
  const [open, setOpen] = useState(false);
  const [focusOnOpen, setFocusOnOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focusOnOpen) return;
    containerRef.current?.querySelector("textarea")?.focus();
    setFocusOnOpen(false);
  }, [focusOnOpen]);

  if (!hasValue && !open && !hidden) {
    if (!canEdit) return null;
    return (
      <div className={`kan-field-row kan-field-row-${fieldKey} kan-field-row-note flex justify-end`}>
        <button
          type="button"
          className="kan-field-note-add text-xs text-neutral-500 hover:text-neutral-900 dark:text-dark-700 dark:hover:text-dark-1000"
          onClick={() => {
            setOpen(true);
            setFocusOnOpen(true);
          }}
        >
          + {t`note`}
        </button>
      </div>
    );
  }

  const sensitive = Boolean(field.sensitive);
  return (
    <div
      ref={containerRef}
      className={`kan-field-row kan-field-row-${fieldKey} kan-field-row-note flex flex-col`}
      onBlur={(e) => {
        // left empty: back to "+ note"
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        const textarea = e.currentTarget.querySelector("textarea");
        if (!textarea || textarea.value.trim() === "") setOpen(false);
      }}
    >
      <label className="kan-field-label mb-2 block text-xs font-medium text-[rgb(126,126,126)] dark:text-dark-800">
        <span className="inline-flex items-center gap-1">
          {t`notes`}
          {sensitive && <SensitiveIcon />}
        </span>
      </label>
      {hidden ? (
        <SensitivePlaceholder />
      ) : (
        <FieldRenderer
          fieldKey={fieldKey}
          field={field}
          value={value}
          onChange={onChange}
          workspaceMembers={workspaceMembers}
          canEdit={canEdit}
          boardPublicId={boardPublicId}
          sectionKey={sectionKey}
        />
      )}
    </div>
  );
}

// ─── Section sub-components ───────────────────────────────────────────────────

/**
 * Groups each field with the `inline` fields that directly follow it.
 */
function groupInlineFields(fields: Record<string, CustomFieldDef>) {
  const groups: { key: string; fields: [string, CustomFieldDef][] }[] = [];
  for (const entry of Object.entries(fields)) {
    const last = groups[groups.length - 1];
    // coraggio: notes stay with the field they belong to
    if ((entry[1].inline || entry[1].note) && last) {
      last.fields.push(entry);
    } else {
      groups.push({ key: entry[0], fields: [entry] });
    }
  }
  return groups;
}

interface SectionProps {
  sectionKey: string;
  section: CustomTopLevelSection;
  customData: Record<string, unknown> | null;
  workspaceMembers: WorkspaceMember[];
  canEdit: boolean;
  canViewSensitive: boolean;
  boardPublicId: string;
  onFieldChange: (sectionKey: string, fieldKey: string, value: unknown) => void;
}

function RegularSection({
  sectionKey,
  section,
  customData,
  workspaceMembers,
  canEdit,
  canViewSensitive,
  boardPublicId,
  onFieldChange,
}: SectionProps) {
  const hidden = !!section.sensitive && !canViewSensitive;
  const fields = section.fields ?? {};
  const sectionData =
    customData?.[sectionKey] != null &&
    typeof customData[sectionKey] === "object" &&
    !Array.isArray(customData[sectionKey])
      ? (customData[sectionKey] as Record<string, unknown>)
      : {};

  const allFieldsEmpty = Object.keys(fields).every((key) => {
    const val = sectionData[key];
    return (
      val == null ||
      val === "" ||
      (Array.isArray(val) && val.length === 0) ||
      (typeof val === "object" && Object.keys(val).length === 0)
    );
  });

  const [collapsed, setCollapsed] = useState(
    !section.alwaysExpanded && allFieldsEmpty,
  );

  const handleToggle = () => {
    setCollapsed(!collapsed);
  };

  if (!Object.keys(fields).length) return null;

  const handlePlusClick = () => {
    setCollapsed(false);
  };

  return (
    <div
      className={`kan-custom-section kan-section-${sectionKey} border-t border-light-200 pt-4 dark:border-dark-300`}
      data-section-key={sectionKey}
    >
      <FieldHeader
        title={section.title ?? sectionKey}
        sensitive={!!section.sensitive}
        onToggle={hidden ? undefined : handleToggle}
        onAdd={
          !hidden && canEdit && section.type !== "section" && section.type !== undefined
            ? handlePlusClick
            : undefined
        }
        collapsed={collapsed}
        canEdit={canEdit && !hidden}
        isSection={section.type === "section" || section.type === undefined}
      />

      {hidden && <SensitivePlaceholder className="pl-5 pt-1" />}
      {!hidden && !collapsed && (
        <div className="kan-section-fields flex flex-col gap-3 pl-5 pt-2">
          {groupInlineFields(fields).map(({ key, fields: group }) => {
            const rows = group.map(([fieldKey, field]) => (
              <CardDetailField
                key={fieldKey}
                fieldKey={fieldKey}
                field={field}
                value={sectionData[fieldKey]}
                onChange={(v) => onFieldChange(sectionKey, fieldKey, v)}
                workspaceMembers={workspaceMembers}
                canEdit={canEdit}
                canViewSensitive={canViewSensitive}
                boardPublicId={boardPublicId}
                sectionKey={sectionKey}
              />
            ));
            // a field followed by inline fields shares a single layout cell with them
            return group.length > 1 ? (
              <div
                key={key}
                className={`kan-field-group kan-field-group-${key} flex flex-col`}
              >
                {rows}
              </div>
            ) : (
              rows
            );
          })}
        </div>
      )}
    </div>
  );
}

interface TimeseriesSectionProps {
  sectionKey: string;
  section: CustomTopLevelSection;
  customData: Record<string, unknown> | null;
  workspaceMembers: WorkspaceMember[];
  canEdit: boolean;
  canViewSensitive: boolean;
  boardPublicId: string;
  onSectionChange: (sectionKey: string, value: unknown) => void;
}

function TimeseriesSection({
  sectionKey,
  section,
  customData,
  workspaceMembers,
  canEdit: canEditSection,
  canViewSensitive,
  boardPublicId,
  onSectionChange,
}: TimeseriesSectionProps) {
  // Entries have no ids, so the server keeps the stored entries when someone who
  // may not see their sensitive fields saves the section: read-only for them.
  const hasSensitiveFields = Object.values(section.fields ?? {}).some((f) => f.sensitive);
  const canEdit = canEditSection && (canViewSensitive || !hasSensitiveFields);
  const value = customData?.[sectionKey];
  const empty =
    value == null ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === "object" && Object.keys(value).length === 0);

  const [collapsed, setCollapsed] = useState(!section.alwaysExpanded && empty);
  const [triggerAddCount, setTriggerAddCount] = useState(0);

  // Fake a CustomFieldDef to pass to TimeseriesField
  const pseudoField = {
    title: section.title ?? sectionKey,
    type: "timeseries" as const,
    fields: section.fields,
  };

  const handleAdd = () => {
    setCollapsed(false);
    setTriggerAddCount((c) => c + 1);
  };

  const handleToggle = () => {
    if (collapsed && empty) {
      handleAdd();
    } else {
      setCollapsed(!collapsed);
    }
  };

  return (
    <div
      className={`kan-custom-section kan-section-${sectionKey} border-t border-light-200 pt-4 dark:border-dark-300`}
      data-section-key={sectionKey}
    >
      <FieldHeader
        title={section.title ?? sectionKey}
        onToggle={handleToggle}
        onAdd={canEdit ? handleAdd : undefined}
        collapsed={collapsed}
        canEdit={canEdit}
      />

      {!collapsed && (
        <div className="kan-section-fields pl-5 pt-2">
          <TimeseriesField
            sectionKey={sectionKey}
            field={pseudoField}
            value={value}
            onChange={(v) => onSectionChange(sectionKey, v)}
            workspaceMembers={workspaceMembers}
            canEdit={canEdit}
            triggerAddCount={triggerAddCount}
            boardPublicId={boardPublicId}
            canViewSensitive={canViewSensitive}
          />
        </div>
      )}
    </div>
  );
}
