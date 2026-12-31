import { useEffect, useRef, useState } from 'react'
import client from '../api/client'

const GROUPS = [
  ['in_both', 'In both'],
  ['only_mine', 'Only mine'],
  ['only_theirs', 'Only theirs'],
]

function ComparisonGroup({ name, label, items, count }) {
  return (
    <section aria-labelledby={`compare-${name}`} className="rounded border border-gray-200 p-3">
      <h3 id={`compare-${name}`} className="mb-2 font-semibold">{label} ({count})</h3>
      {items.length > 0 ? (
        <ul className="space-y-1 text-sm">
          {items.map((item) => (
            <li key={`${item.game.id}-${item.platform.id}`}>
              {item.game.title} · {item.platform.abbreviation || item.platform.name}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-gray-500">No games</p>}
    </section>
  )
}

export default function CompareCollectionsDialog({ collection, onClose }) {
  const dialog = useRef(null)
  const [collections, setCollections] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [comparison, setComparison] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    dialog.current?.showModal()
    client.get('/collections/')
      .then((response) => {
        setCollections(response.data)
        if (response.data.length > 0) setSelectedId(String(response.data[0].id))
      })
      .catch(() => setError('Could not load your collections.'))
  }, [])

  async function compare(event) {
    event.preventDefault()
    setError('')
    setComparison(null)
    setLoading(true)
    try {
      const response = await client.get(`/public/collections/${collection.id}/compare/`, {
        params: { collection_id: selectedId },
      })
      setComparison(response.data)
    } catch (requestError) {
      setError(requestError.response?.status === 404
        ? 'This collection is no longer available for comparison.'
        : 'Could not compare these collections. Try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="compare-dialog-title"
      className="m-auto w-[calc(100%-2rem)] max-w-3xl rounded-lg border border-gray-300 p-0 backdrop:bg-black/40"
    >
      <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
        <h2 id="compare-dialog-title" className="text-xl font-semibold">Compare with mine</h2>
        <button type="button" onClick={() => dialog.current.close()} aria-label="Close" className="rounded px-2 text-2xl">×</button>
      </div>
      <div className="space-y-4 p-6">
        {collections === null && !error && <p className="text-gray-500">Loading your collections…</p>}
        {collections?.length === 0 && <p>You need a collection before you can compare.</p>}
        {collections?.length > 0 && (
          <form onSubmit={compare} className="flex flex-wrap items-end gap-3">
            <label className="min-w-60 flex-1">
              <span className="mb-1 block text-sm font-medium">Your collection</span>
              <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} className="w-full rounded border border-gray-300 bg-white px-3 py-2">
                {collections.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
            </label>
            <button type="submit" disabled={loading || !selectedId} className="rounded bg-gray-800 px-4 py-2 font-medium text-white disabled:opacity-50">
              {loading ? 'Comparing…' : 'Compare'}
            </button>
          </form>
        )}
        {error && <p role="alert" className="rounded border border-gray-400 p-3">{error}</p>}
        {comparison && (
          <>
            <p className="text-sm text-gray-600">
              {comparison.mine.name} and {comparison.theirs.owner}’s {comparison.theirs.name}. Games match by game and platform.
            </p>
            <div className="grid gap-3 md:grid-cols-3">
              {GROUPS.map(([key, label]) => (
                <ComparisonGroup key={key} name={key} label={label} items={comparison[key]} count={comparison.counts[key]} />
              ))}
            </div>
          </>
        )}
      </div>
      <div className="flex justify-end border-t border-gray-200 px-6 py-4">
        <button type="button" onClick={() => dialog.current.close()} className="rounded border border-gray-300 px-4 py-2">Close</button>
      </div>
    </dialog>
  )
}
