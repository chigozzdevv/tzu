export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="wait" role="status" aria-label={label}>
      <span aria-hidden="true" />
    </div>
  )
}
