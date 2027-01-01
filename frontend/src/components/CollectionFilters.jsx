const REGIONS = [['pal', 'PAL'], ['ntsc_u', 'NTSC-U'], ['ntsc_j', 'NTSC-J']]
const CONDITIONS = [['loose', 'Loose'], ['cib', 'Complete in box'], ['new', 'New / sealed']]

export function filterCollectionItems(items, filters) {
  return items.filter((item) =>
    (!filters.platform || String(item.platform.id) === filters.platform) &&
    (!filters.region || item.region === filters.region) &&
    (!filters.condition || item.condition === filters.condition))
}

export default function CollectionFilters({ items, filters, onChange }) {
  const platforms = [...new Map(items.map((item) => [item.platform.id, item.platform])).values()]
    .sort((left, right) => (left.abbreviation || left.name).localeCompare(right.abbreviation || right.name))
  const labels = {
    platform: platforms.find((entry) => String(entry.id) === filters.platform)?.abbreviation ||
      platforms.find((entry) => String(entry.id) === filters.platform)?.name || filters.platform,
    region: REGIONS.find(([value]) => value === filters.region)?.[1] || filters.region,
    condition: CONDITIONS.find(([value]) => value === filters.condition)?.[1] || filters.condition,
  }
  const active = Object.entries(labels).filter(([key, label]) => filters[key] && label)

  return (
    <section aria-label="Collection filters" className="mb-5 rounded-lg border border-gray-300 bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-medium">
          Platform
          <select value={filters.platform} onChange={(event) => onChange('platform', event.target.value)} className="mt-1 block w-full rounded border border-gray-300 bg-white px-3 py-2">
            <option value="">All platforms</option>
            {platforms.map((platform) => (
              <option key={platform.id} value={platform.id}>{platform.abbreviation || platform.name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Region
          <select value={filters.region} onChange={(event) => onChange('region', event.target.value)} className="mt-1 block w-full rounded border border-gray-300 bg-white px-3 py-2">
            <option value="">All regions</option>
            {REGIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Condition
          <select value={filters.condition} onChange={(event) => onChange('condition', event.target.value)} className="mt-1 block w-full rounded border border-gray-300 bg-white px-3 py-2">
            <option value="">All conditions</option>
            {CONDITIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      {active.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {active.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key, '')}
              aria-label={`Remove ${key} filter: ${label}`}
              className="rounded-full border border-gray-400 bg-gray-50 px-3 py-1 text-sm hover:bg-gray-100"
            >
              {label} ×
            </button>
          ))}
          <button type="button" onClick={() => onChange('clear', '')} className="ml-auto text-sm underline">
            Clear filters
          </button>
        </div>
      )}
    </section>
  )
}
