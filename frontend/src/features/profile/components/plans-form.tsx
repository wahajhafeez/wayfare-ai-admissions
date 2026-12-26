'use client';

import {
  DEGREE_LEVELS,
  DESTINATION_COUNTRIES,
  INTAKE_SEASONS,
  SUPPORTED_DESTINATIONS,
  type DestinationCountry,
  type Profile,
} from '@wayfare/shared';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { IDLE } from '@/lib/forms/form-state';
import { savePlansAction } from '../actions';
import { COUNTRY_NAMES, DEGREE_LEVEL_LABELS, INTAKE_SEASON_LABELS } from '../labels';
import { keepValuesOnSubmit } from '@/lib/forms/keep-values-on-submit';

const isSupported = (c: DestinationCountry) => (SUPPORTED_DESTINATIONS as readonly string[]).includes(c);
const OTHER_COUNTRIES = DESTINATION_COUNTRIES.filter((c) => !isSupported(c));

function FieldError({ message }: { message?: string | undefined }) {
  return message ? <p className="text-sm text-status-attention-fg">{message}</p> : null;
}

export function PlansForm({ profile, years }: { profile: Profile; years: number[] }) {
  const [state, action, pending] = useActionState(savePlansAction, IDLE);
  const errors = state.fieldErrors ?? {};
  const chosen = new Set(profile.destinationCountries);
  const hasOther = profile.destinationCountries.some((c) => !isSupported(c));

  return (
    <form action={action} onSubmit={keepValuesOnSubmit(action)} noValidate className="flex flex-col gap-5">
      <FormAlert message={state.message} />
      {state.status === 'success' && (
        <p role="status" className="text-sm text-status-ok-fg">
          Plans saved.
        </p>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium text-ink">I want to apply for a</legend>
        <div className="flex flex-wrap gap-2">
          {DEGREE_LEVELS.map((level) => (
            <label key={level} className="flex cursor-pointer items-center gap-2 rounded-md border border-line bg-surface-strong px-3 py-2 text-sm has-[:checked]:border-teal has-[:checked]:bg-teal/5">
              <input type="radio" name="targetDegreeLevel" value={level} defaultChecked={profile.targetDegreeLevel === level} className="accent-teal" />
              {DEGREE_LEVEL_LABELS[level]}
            </label>
          ))}
        </div>
        <FieldError message={errors.targetDegreeLevel} />
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium text-ink">Countries I’m considering</legend>
        <div className="flex flex-wrap gap-2">
          {SUPPORTED_DESTINATIONS.map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-2 rounded-md border border-line bg-surface-strong px-3 py-2 text-sm has-[:checked]:border-teal has-[:checked]:bg-teal/5">
              <input type="checkbox" name="destinationCountries" value={c} defaultChecked={chosen.has(c)} className="accent-teal" />
              {COUNTRY_NAMES[c]}
            </label>
          ))}
        </div>
        <details className="text-sm" open={hasOther}>
          <summary className="cursor-pointer text-ink/70">Other countries</summary>
          <p className="mt-2 text-xs text-ink/60">
            Wayfare has verified program data for Germany and the Netherlands so far. Picking another
            country tells us where to expand next — it won’t produce matches yet.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {OTHER_COUNTRIES.map((c) => (
              <label key={c} className="flex items-center gap-2">
                <input type="checkbox" name="destinationCountries" value={c} defaultChecked={chosen.has(c)} className="accent-teal" />
                {COUNTRY_NAMES[c]}
              </label>
            ))}
          </div>
        </details>
        <FieldError message={errors.destinationCountries} />
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Start year"
          name="targetIntakeYear"
          defaultValue={profile.targetIntakeYear ?? ''}
          error={errors.targetIntakeYear}
        >
          <option value="" disabled>
            Choose a year
          </option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </SelectField>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-sm font-medium text-ink">Intake</legend>
          {INTAKE_SEASONS.map((s) => (
            <label key={s} className="flex items-start gap-2 text-sm">
              <input type="radio" name="targetIntakeSeason" value={s} defaultChecked={profile.targetIntakeSeason === s} className="mt-1 accent-teal" />
              <span>
                {INTAKE_SEASON_LABELS[s].label}
                <span className="block text-xs text-ink/60">{INTAKE_SEASON_LABELS[s].hint}</span>
              </span>
            </label>
          ))}
          <FieldError message={errors.targetIntakeSeason} />
        </fieldset>
      </div>

      <div>
        <Button type="submit" pending={pending}>
          {pending ? 'Saving…' : 'Save plans'}
        </Button>
      </div>
    </form>
  );
}
