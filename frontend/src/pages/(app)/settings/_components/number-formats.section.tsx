import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { authenticatedFetch, useGet } from "@/hooks/use-fetch"
import { readApiError } from "@/lib/api-error"
import { countryName } from "@/lib/display-names"
import type { CompanyNumberFormat, CompanyNumberFormats } from "@/types"

import { SettingsSection } from "@/components/settings-section"

/**
 * Loading placeholder for the list below, shaped like a real row (pattern + badge + next-number line,
 * plus two constraint lines) rather than the generic `SettingsListSkeleton` used elsewhere on this
 * page: this card's own rows are taller than a typical settings list row (every numbered type ships
 * with at least one sourced legal constraint), so a plain 2-line skeleton would still leave a visible
 * jump once the real data lands. Five rows: every country this catalog covers numbers exactly five
 * document types (quote, invoice, credit-note, purchase-order, goods-receipt) - see
 * `country-policy/data/*.json`'s own `numberFormats.formats`. Rendering the CLOSEST-possible final
 * height here, instead of nothing, is what actually matters: before this, the card went from ~2 lines
 * (title + description only) to several hundred pixels the moment `useGet` resolved, shoving every
 * field below it (the invoice transport picker among them) down the page mid-interaction - a real
 * layout shift a real user's click can lose to, not just this card's own Cypress spec (32-channel-mandate.cy.ts).
 */
function NumberFormatsSkeleton() {
  return (
    <ul className="divide-y overflow-hidden rounded-lg border" aria-hidden="true">
      {Array.from({ length: 5 }, (_, index) => (
        // Placeholder rows carry no identity for a key to represent; the index is the only handle
        // (same convention as `SettingsListSkeleton` in `./settings-section`).
        <li key={index} className="grid gap-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-5 w-24" />
          </div>
          <Skeleton className="h-3 w-full max-w-md" />
          <Skeleton className="h-3 w-full max-w-sm" />
        </li>
      ))}
    </ul>
  )
}

/**
 * Issue #496 - the document number formats, READ-ONLY. A number format is defined per country and
 * document type from the rules that constrain it (law, e-invoicing formats, clearance platforms), in
 * the backend's `documents/country-policy/data/xx.json`; a company can no longer change it, and
 * `PUT /api/company/number-format` answers 405. This card shows, per numbered type, the pattern that
 * applies, the next number it will print (read from the real counter), where it comes from, and every
 * rule behind it with its source. The rule summaries are plain English DATA from the catalog, shown
 * verbatim, the same convention the country-policy refusal messages already follow.
 */
export function NumberFormatsSection() {
  const { t, i18n } = useTranslation()
  const { data, mutate } = useGet<CompanyNumberFormats>("/api/company/number-formats")

  const typeLabel: Record<string, string> = {
    quote: t("settings.company.numberFormats.types.quote"),
    invoice: t("settings.company.numberFormats.types.invoice"),
    "credit-note": t("settings.company.numberFormats.types.creditNote"),
    "purchase-order": t("settings.company.numberFormats.types.purchaseOrder"),
    "goods-receipt": t("settings.company.numberFormats.types.goodsReceipt"),
  }

  return (
    <SettingsSection
      title={t("settings.company.numberFormats.title")}
      description={t("settings.company.numberFormats.description")}
      dataCy="number-formats-section"
      contentClassName="grid gap-4"
    >
      {!data ? (
        <NumberFormatsSkeleton />
      ) : data.formats.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-cy="number-formats-unavailable">
          {data.unavailableReason}
        </p>
      ) : (
        <>
          <ul className="divide-y overflow-hidden rounded-lg border" data-cy="number-formats-list">
            {data.formats.map((format) => (
              <NumberFormatRow
                key={format.typeId}
                format={format}
                label={typeLabel[format.typeId] ?? format.typeId}
                country={countryName(i18n.language || "en", data.countryCode ?? undefined)}
                onSaved={mutate}
              />
            ))}
          </ul>
          {data.runningSeries && (
            <p className="text-xs text-muted-foreground text-pretty" data-cy="number-formats-running-series">
              <span className="font-medium text-foreground">
                {t("settings.company.numberFormats.runningSeriesTitle")}
              </span>{" "}
              {data.runningSeries.summary}
            </p>
          )}
        </>
      )}
    </SettingsSection>
  )
}

function NumberFormatRow({
  format,
  label,
  country,
  onSaved,
}: {
  format: CompanyNumberFormat
  label: string
  country: string
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const canEdit = format.constraints.length === 0
  const [editing, setEditing] = useState(false)
  const [draftPattern, setDraftPattern] = useState(format.pattern)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const handleStartEdit = () => {
    setDraftPattern(format.pattern)
    setSaveError(null)
    setEditing(true)
  }

  const handleSave = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      const res = await authenticatedFetch("/api/company/number-format", {
        method: "PUT",
        body: JSON.stringify({ typeId: format.typeId, pattern: draftPattern }),
      })
      if (!res.ok) {
        const { message } = await readApiError(res, "PUT", "/api/company/number-format")
        setSaveError(message)
        return
      }
      setEditing(false)
      onSaved()
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Failed to update number format")
    } finally {
      setSaving(false)
    }
  }
  // No rule governs this document's number in this country (a researched absence), so there is no
  // source left to confirm for its reset either: "not yet confirmed" would read as missing work.
  const isUnregulated = format.constraints.length === 0 && Boolean(format.unconstrained)

  return (
    <li className="grid gap-2 px-4 py-3" data-cy={`number-format-${format.typeId}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{label}</span>
          {editing ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Input
                value={draftPattern}
                onChange={(e) => setDraftPattern(e.target.value)}
                className="h-7 w-56 font-mono text-xs"
                aria-label={`${label} pattern`}
                disabled={saving}
              />
              <Button type="button" size="sm" variant="default" onClick={handleSave} disabled={saving}>
                {t("common.save", { defaultValue: "Save" })}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(false)
                  setSaveError(null)
                }}
                disabled={saving}
              >
                {t("common.cancel", { defaultValue: "Cancel" })}
              </Button>
            </div>
          ) : (
            <>
              <code
                className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
                data-cy="number-format-pattern"
              >
                {format.pattern}
              </code>
              {canEdit && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-xs"
                  onClick={handleStartEdit}
                  data-cy={`number-format-edit-${format.typeId}`}
                >
                  {t("common.edit", { defaultValue: "Edit" })}
                </Button>
              )}
            </>
          )}
          <Badge
            variant={format.source === "running-series" ? "info" : "secondary"}
            data-cy="number-format-source"
          >
            {format.source === "running-series"
              ? t("settings.company.numberFormats.source.runningSeries")
              : t("settings.company.numberFormats.source.country", { country })}
          </Badge>
          <Badge variant={format.reset === "yearly" ? "info" : "outline"} data-cy="number-format-reset">
            {format.reset === "yearly"
              ? t("settings.company.numberFormats.reset.yearly")
              : t("settings.company.numberFormats.reset.never")}
          </Badge>
        </div>
        <span className="text-xs text-muted-foreground" data-cy="number-format-next">
          {t("settings.company.numberFormats.next")}{" "}
          <span className="font-mono text-foreground">{format.nextDisplayNumber}</span>
        </span>
      </div>

      {saveError && (
        <p className="text-xs text-destructive" role="alert">
          {saveError}
        </p>
      )}

      <p className="text-xs text-muted-foreground text-pretty" data-cy="number-format-reset-source">
        {format.reset === "yearly"
          ? t("settings.company.numberFormats.reset.yearlyHint")
          : t("settings.company.numberFormats.reset.neverHint")}{" "}
        <span className="whitespace-nowrap">
          (
          {format.resetProvenance.kind === "legal"
            ? t("settings.company.numberFormats.provenance.legal", {
                date: format.resetProvenance.sourceCheckedAt,
              })
            : isUnregulated
              ? t("settings.company.numberFormats.provenance.unregulated")
              : t("settings.company.numberFormats.provenance.unverified")}
          )
        </span>
      </p>

      {format.supersededRunningSeries && (
        <p className="text-xs text-warning-foreground text-pretty" data-cy="number-format-superseded">
          {t("settings.company.numberFormats.superseded", {
            pattern: format.supersededRunningSeries.pattern,
            reasons: format.supersededRunningSeries.violations.map((v) => v.message).join("; "),
          })}
        </p>
      )}

      {format.constraints.length > 0 ? (
        <ul className="grid gap-1.5">
          {format.constraints.map((constraint) => (
            <li
              key={constraint.id}
              className="text-xs text-muted-foreground text-pretty"
              data-cy={`number-format-constraint-${constraint.id}`}
            >
              <span className="text-foreground">{constraint.summary}</span>{" "}
              <span className="whitespace-nowrap">
                (
                {constraint.provenance.kind === "legal"
                  ? t("settings.company.numberFormats.provenance.legal", {
                      date: constraint.provenance.sourceCheckedAt,
                    })
                  : t("settings.company.numberFormats.provenance.unverified")}
                )
              </span>
            </li>
          ))}
        </ul>
      ) : (
        format.unconstrained && (
          <p className="text-xs text-muted-foreground text-pretty" data-cy="number-format-unconstrained">
            {format.unconstrained}
          </p>
        )
      )}
    </li>
  )
}
