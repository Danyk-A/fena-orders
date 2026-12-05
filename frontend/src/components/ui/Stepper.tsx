interface StepperProps {
  value: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
}

/** − n + quantity control with large touch targets. */
export function Stepper({ value, max, onChange, label }: StepperProps) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(value - 1)} aria-label="Remove one">
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Add one">
        +
      </button>
    </div>
  );
}
