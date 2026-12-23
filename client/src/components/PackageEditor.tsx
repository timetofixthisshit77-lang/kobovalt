import { Calculator, Trash2 } from "lucide-react";
import { calculatePayout, type Plan } from "@shared/vault";
import { ugx } from "@/lib/demo";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

type EditableField =
  "name" | "tagline" | "tier" | "days" | "amount" | "interestRate" | "enabled";
type PackageErrors = Partial<Record<EditableField | "id", string>>;

export function getPackageErrors(plan: Plan): PackageErrors {
  const errors: PackageErrors = {};
  if (
    !plan.id ||
    plan.id.length > 64 ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(plan.id)
  ) {
    errors.id = "Each package needs a valid, unique ID.";
  }
  if (!plan.name.trim() || plan.name.length > 120) {
    errors.name = "Enter a package name of 1–120 characters.";
  }
  if (!plan.tagline.trim() || plan.tagline.length > 160) {
    errors.tagline = "Enter a tagline of 1–160 characters.";
  }
  if (!["short", "medium", "long"].includes(plan.tier)) {
    errors.tier = "Choose a short, medium, or long tier.";
  }
  if (!Number.isInteger(plan.days) || plan.days < 1 || plan.days > 3650) {
    errors.days = "Use a whole duration between 1 and 3,650 days.";
  }
  if (
    !Number.isSafeInteger(plan.amount) ||
    plan.amount < 5000 ||
    plan.amount > 100000000
  ) {
    errors.amount = "Use whole UGX between 5,000 and 100,000,000.";
  }
  if (
    !Number.isFinite(plan.interestRate) ||
    plan.interestRate < 0 ||
    plan.interestRate > 1000 ||
    Math.abs(plan.interestRate * 100 - Math.round(plan.interestRate * 100)) >
      1e-8
  ) {
    errors.interestRate = "Use 0–1,000%, with at most two decimal places.";
  }
  if (typeof plan.enabled !== "boolean") {
    errors.enabled = "Choose whether this package is active.";
  }
  return errors;
}

export default function PackageEditor({
  plan,
  onChange,
  onDelete,
  disabled = false,
  isNew = false,
}: {
  plan: Plan;
  onChange: (plan: Plan) => void;
  onDelete: () => void;
  disabled?: boolean;
  isNew?: boolean;
}) {
  const errors = getPackageErrors(plan);
  const fieldId = (field: string) => `package-${plan.id}-${field}`;
  const calculatedPayout =
    !errors.amount && !errors.interestRate
      ? calculatePayout(plan.amount, plan.interestRate)
      : null;
  const dailyAccrual =
    calculatedPayout !== null && !errors.days
      ? calculatedPayout / plan.days
      : null;

  function update(field: EditableField, value: string | number | boolean) {
    const next = { ...plan, [field]: value };
    next.payout =
      Number.isFinite(next.amount) && Number.isFinite(next.interestRate)
        ? calculatePayout(next.amount, next.interestRate)
        : Number.NaN;
    onChange(next);
  }

  function numberValue(value: string) {
    return value.trim() === "" ? Number.NaN : Number(value);
  }

  function errorMessage(field: EditableField) {
    return errors[field] ? (
      <small className="package-field-error" id={fieldId(`${field}-error`)}>
        {errors[field]}
      </small>
    ) : null;
  }

  function validationProps(field: EditableField) {
    return {
      "aria-invalid": Boolean(errors[field]),
      "aria-describedby": errors[field] ? fieldId(`${field}-error`) : undefined,
    };
  }

  return (
    <article
      className="admin-plan package-editor"
      data-testid={`package-card-${plan.id}`}
      aria-labelledby={fieldId("heading")}
    >
      <div className="admin-plan-top package-editor-top">
        <div className="min-w-0">
          <h3 id={fieldId("heading")}>
            {plan.name.trim() || "Untitled package"}
          </h3>
          <span className="package-editor-meta">
            {isNew
              ? "New · not published"
              : plan.enabled
                ? "Active package"
                : "Inactive package"}
          </span>
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button
              type="button"
              className="icon-button package-delete-button"
              disabled={disabled}
              aria-label={`Delete package ${plan.name || "Untitled package"}`}
              data-testid={fieldId("delete")}
            >
              <Trash2 size={16} />
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent className="kobo-dialog">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this package?</AlertDialogTitle>
              <AlertDialogDescription>
                “{plan.name || "Untitled package"}” will be removed from this
                editor. Existing vaults are unaffected and retain their original
                terms. This deletion is only persisted when you select Save all
                settings.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="button secondary">
                Keep package
              </AlertDialogCancel>
              <AlertDialogAction
                className="button secondary package-delete-button"
                disabled={disabled}
                onClick={onDelete}
                data-testid={fieldId("confirm-delete")}
              >
                <Trash2 size={14} /> Delete package
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <fieldset disabled={disabled} className="m-0 min-w-0 border-0 p-0">
        <legend className="sr-only">Edit {plan.name || "package"}</legend>
        <div className="package-editor-fields">
          <label className="field-label" htmlFor={fieldId("name")}>
            Package Name
            <input
              id={fieldId("name")}
              data-testid={fieldId("name")}
              value={plan.name}
              maxLength={120}
              required
              onChange={event => update("name", event.target.value)}
              {...validationProps("name")}
            />
            {errorMessage("name")}
          </label>
          <label className="field-label" htmlFor={fieldId("tagline")}>
            Tagline
            <input
              id={fieldId("tagline")}
              data-testid={fieldId("tagline")}
              value={plan.tagline}
              maxLength={160}
              required
              onChange={event => update("tagline", event.target.value)}
              {...validationProps("tagline")}
            />
            {errorMessage("tagline")}
          </label>
          <label className="field-label" htmlFor={fieldId("tier")}>
            Tier
            <select
              id={fieldId("tier")}
              data-testid={fieldId("tier")}
              className="package-editor-select"
              value={plan.tier}
              onChange={event => update("tier", event.target.value)}
              {...validationProps("tier")}
            >
              <option value="short">Short term</option>
              <option value="medium">Medium term</option>
              <option value="long">Long term</option>
            </select>
            {errorMessage("tier")}
          </label>
          <label className="field-label" htmlFor={fieldId("days")}>
            Lock Duration (days)
            <input
              id={fieldId("days")}
              data-testid={fieldId("days")}
              type="number"
              inputMode="numeric"
              value={Number.isFinite(plan.days) ? plan.days : ""}
              min={1}
              max={3650}
              step={1}
              required
              onChange={event =>
                update("days", numberValue(event.target.value))
              }
              {...validationProps("days")}
            />
            {errorMessage("days")}
          </label>
          <label className="field-label" htmlFor={fieldId("amount")}>
            Amount to Lock (UGX)
            <input
              id={fieldId("amount")}
              data-testid={fieldId("amount")}
              type="number"
              inputMode="numeric"
              value={Number.isFinite(plan.amount) ? plan.amount : ""}
              min={5000}
              max={100000000}
              step={1}
              required
              onChange={event =>
                update("amount", numberValue(event.target.value))
              }
              {...validationProps("amount")}
            />
            {errorMessage("amount")}
          </label>
          <label className="field-label" htmlFor={fieldId("interest-rate")}>
            Interest Rate (%)
            <input
              id={fieldId("interest-rate")}
              data-testid={fieldId("interest-rate")}
              type="number"
              inputMode="decimal"
              value={
                Number.isFinite(plan.interestRate) ? plan.interestRate : ""
              }
              min={0}
              max={1000}
              step={0.01}
              required
              onChange={event =>
                update("interestRate", numberValue(event.target.value))
              }
              {...validationProps("interestRate")}
            />
            {errorMessage("interestRate")}
          </label>
        </div>
        <label className="toggle-label" htmlFor={fieldId("enabled")}>
          <input
            id={fieldId("enabled")}
            data-testid={fieldId("enabled")}
            type="checkbox"
            checked={plan.enabled}
            onChange={event => update("enabled", event.target.checked)}
            {...validationProps("enabled")}
          />
          <span>Active</span>
        </label>
        <p className="package-editor-note">
          {plan.enabled
            ? "Visible in the catalog after saving."
            : "Hidden from the catalog after saving."}
        </p>
      </fieldset>

      <div
        className="package-editor-derived"
        aria-live="polite"
        aria-atomic="true"
      >
        <label className="field-label" htmlFor={fieldId("payout")}>
          Total Maturity Payout
          <input
            id={fieldId("payout")}
            data-testid={fieldId("payout")}
            className="emerald"
            value={calculatedPayout === null ? "—" : ugx(calculatedPayout)}
            readOnly
          />
        </label>
        <label className="field-label" htmlFor={fieldId("daily-accrual")}>
          Daily Accrual
          <input
            id={fieldId("daily-accrual")}
            data-testid={fieldId("daily-accrual")}
            value={
              dailyAccrual === null
                ? "—"
                : `UGX ${dailyAccrual.toLocaleString("en-UG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / day`
            }
            readOnly
          />
        </label>
      </div>
      <div className="info-note package-editor-note">
        <Calculator size={15} />
        <p>
          Payout includes principal plus term interest, rounded to whole UGX.
          Daily accrual is total payout ÷ days, for tracking only; fractional
          UGX is not spendable.
        </p>
      </div>
      <p className="package-editor-meta" title={plan.id}>
        Package ID: {plan.id}
      </p>
      {errors.id && (
        <p className="form-error" role="alert">
          {errors.id}
        </p>
      )}
    </article>
  );
}
