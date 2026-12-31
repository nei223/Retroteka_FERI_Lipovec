import { useEffect, useRef, useState } from 'react'
import client from '../api/client'

const REGIONS = [['pal', 'PAL'], ['ntsc_u', 'NTSC-U'], ['ntsc_j', 'NTSC-J']]
const CONDITIONS = [['loose', 'Loose'], ['cib', 'Complete in box'], ['new', 'New / sealed']]

export default function AddToWishlistDialog({ game, onClose, onAdded }) {
  const dialog = useRef(null)
  const existing = game.wishlist ?? []
  const existingIds = new Set(existing.map((item) => String(item.platform.id)))
  const platforms = game.platforms.filter((platform) => !existingIds.has(String(platform.id)))
  const [platform, setPlatform] = useState(String(platforms[0]?.id ?? ''))
  const [region, setRegion] = useState('')
  const [condition, setCondition] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const response = await client.post('/wishlist/', {
        game: game.id,
        platform,
        region,
        condition,
        notes,
      })
      onAdded(response.data)
      dialog.current.close()
    } catch (requestError) {
      setError(requestError.response?.data?.detail?.[0] ?? 'Could not add this game to your wishlist.')
      setSubmitting(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="wishlist-dialog-title"
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-lg border border-gray-300 p-0 backdrop:bg-black/40"
    >
      <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
        <h2 id="wishlist-dialog-title" className="text-xl font-semibold">Add to wishlist</h2>
        <button type="button" onClick={() => dialog.current.close()} aria-label="Close" className="rounded px-2 text-2xl">×</button>
      </div>
      <form onSubmit={submit} className="space-y-4 p-6">
        <p className="font-medium">{game.title}</p>
        {platforms.length === 0 ? (
          <p>All available platforms for this game are already on your wishlist.</p>
        ) : (
          <>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Platform *</span>
              <select value={platform} onChange={(event) => setPlatform(event.target.value)} required className="w-full rounded border border-gray-300 bg-white px-3 py-2">
                {platforms.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.name} {entry.abbreviation ? `(${entry.abbreviation})` : ''}</option>
                ))}
              </select>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Region (optional)</span>
                <select value={region} onChange={(event) => setRegion(event.target.value)} className="w-full rounded border border-gray-300 bg-white px-3 py-2">
                  <option value="">Any region</option>
                  {REGIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Condition (optional)</span>
                <select value={condition} onChange={(event) => setCondition(event.target.value)} className="w-full rounded border border-gray-300 bg-white px-3 py-2">
                  <option value="">Any condition</option>
                  {CONDITIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Notes (optional)</span>
              <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} rows={3} className="w-full rounded border border-gray-300 px-3 py-2" />
            </label>
          </>
        )}
        {error && <p role="alert" className="rounded border border-gray-400 p-3">{error}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={() => dialog.current.close()} className="rounded border border-gray-300 px-4 py-2">Close</button>
          {platforms.length > 0 && <button type="submit" disabled={submitting} className="rounded bg-gray-800 px-4 py-2 font-medium text-white disabled:opacity-50">Add to wishlist</button>}
        </div>
      </form>
    </dialog>
  )
}
