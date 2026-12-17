import { type PickerProps, scenarios } from '@/site/tour'
import '@/site/picker.css'

const labels = {
  delivery: ['Delivery', 'Project delivery'],
  service: ['Service', 'Service agreement'],
  lease: ['Finance', 'Financial agreement'],
} as const
export function Picker({ scenario, onSelect }: PickerProps) {
  return (
    <fieldset aria-label="Contract scenario" className="case-picker">
      {scenarios.map((value) => (
        <button
          key={value}
          type="button"
          aria-label={labels[value][1]}
          aria-pressed={value === scenario}
          onClick={() => onSelect(value)}
        >
          {labels[value][0]}
        </button>
      ))}
    </fieldset>
  )
}
