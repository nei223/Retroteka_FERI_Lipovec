import { useEffect, useRef, useState } from 'react'
import client from '../api/client'

const MAX_FILE_SIZE = 2 * 1024 * 1024
const labelClass = 'mb-1 block text-xs font-semibold tracking-wide text-gray-600 uppercase'

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function gameOptionLabel(game) {
  return [game.title, game.release_year, ...(game.genres ?? [])].filter(Boolean).join(' · ') + ` (#${game.id})`
}

export default function CsvImportDialog({ collection, onClose, onImported }) {
  const dialog = useRef(null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [resolutions, setResolutions] = useState({})
  const [searchText, setSearchText] = useState({})
  const [searchResults, setSearchResults] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState(null)

  useEffect(() => {
    dialog.current.showModal()
  }, [])

  function chooseFile(event) {
    setFile(event.target.files[0] ?? null)
    setPreview(null)
    setResolutions({})
    setSearchResults({})
    setSummary(null)
    setError('')
  }

  async function downloadTemplate() {
    setError('')
    try {
      const response = await client.get('/collections/csv-import-template/', { responseType: 'blob' })
      saveBlob(response.data, 'collection-import-template.csv')
    } catch {
      setError('Could not download the CSV template. Try again.')
    }
  }

  function uploadBody() {
    const body = new FormData()
    body.append('file', file)
    return body
  }

  async function handlePreview(event) {
    event.preventDefault()
    setError('')
    setPreview(null)
    setSummary(null)
    if (!file) {
      setError('Choose a CSV file first.')
      return
    }
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Please choose a CSV file (.csv).')
      return
    }
    if (file.size > MAX_FILE_SIZE) {
      setError('The CSV file must be no larger than 2 MB.')
      return
    }
    setBusy(true)
    try {
      const response = await client.post(`/collections/${collection.id}/csv-import-preview/`, uploadBody())
      setPreview(response.data)
      setResolutions(Object.fromEntries(
        response.data.rows.filter((row) => row.status === 'found').map((row) => [row.row_number, row.game_id]),
      ))
    } catch (requestError) {
      setError(requestError.response?.data?.file?.[0] ?? 'Could not preview this file. Check it and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function searchGames(row) {
    setError('')
    const query = (searchText[row.row_number] ?? row.title).trim()
    if (query.length < 3) {
      setError('Enter at least 3 characters to search for a game.')
      return
    }
    setBusy(true)
    try {
      const response = await client.get('/games/search/', { params: { q: query, platform: row.platform_id } })
      setSearchResults((current) => ({ ...current, [row.row_number]: response.data.results }))
    } catch {
      setError('Could not search for games. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function handleImport() {
    setBusy(true)
    setError('')
    try {
      const body = uploadBody()
      body.append('resolutions', JSON.stringify(resolutions))
      const response = await client.post(`/collections/${collection.id}/csv-import/`, body)
      setSummary(response.data)
    } catch (requestError) {
      setError(requestError.response?.data?.file?.[0] ?? 'Could not import this file. Preview it again and retry.')
    } finally {
      setBusy(false)
    }
  }

  const statusClass = 'rounded-full border border-gray-300 px-2 py-0.5 text-xs font-medium'

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="csv-import-title"
      className="m-auto w-[calc(100%-2rem)] max-w-4xl rounded-lg border border-gray-300 p-0 backdrop:bg-black/40"
    >
      <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
        <h2 id="csv-import-title" className="text-xl font-semibold">Import CSV to {collection.name}</h2>
        <button type="button" onClick={() => dialog.current.close()} aria-label="Close" className="rounded-md px-2 text-2xl leading-none hover:bg-gray-100">
          ×
        </button>
      </div>

      <div className="max-h-[75vh] overflow-y-auto p-6">
        {summary ? (
          <div role="status" className="rounded-md border border-gray-300 bg-gray-50 p-4">
            <p className="text-lg font-semibold">Import complete</p>
            <p>{summary.imported} imported, {summary.skipped} skipped.</p>
            <button type="button" onClick={() => { onImported(); dialog.current.close() }} className="mt-4 rounded-md bg-gray-800 px-4 py-2 font-medium text-white">
              Done
            </button>
          </div>
        ) : (
          <>
            <button type="button" onClick={downloadTemplate} className="mb-4 underline">
              Download CSV template
            </button>
            <form onSubmit={handlePreview}>
              <label htmlFor="csv-import-file" className={labelClass}>CSV file (UTF-8, max 2 MB)</label>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input id="csv-import-file" type="file" accept=".csv,text/csv" onChange={chooseFile} className="min-w-0 flex-1" />
                <button type="submit" disabled={busy} className="rounded-md bg-gray-800 px-4 py-2 font-medium text-white disabled:opacity-50">
                  {busy ? 'Please wait…' : 'Preview'}
                </button>
              </div>
            </form>

            {preview && (
              <section aria-label="CSV preview" className="mt-6">
                <h3 className="text-lg font-semibold">Preview</h3>
                <div className="my-3 flex flex-wrap gap-2" aria-label="Row totals">
                  {Object.entries(preview.counts).map(([status, count]) => (
                    <span key={status} className={statusClass}>{status}: {count}</span>
                  ))}
                </div>
                <ol className="divide-y divide-gray-200 border-y border-gray-200">
                  {preview.rows.map((row) => (
                    <li key={row.row_number} className="grid gap-3 py-4 md:grid-cols-[1fr_auto]">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={statusClass}>{row.status}</span>
                          <span className="text-sm text-gray-500">Row {row.row_number}</span>
                          <strong className="break-words">{row.title || '(missing title)'}</strong>
                        </div>
                        <p className="mt-1 text-sm text-gray-600">
                          {[row.platform, row.region, row.condition, row.purchase_price, row.notes].filter(Boolean).join(' · ')}
                        </p>
                        {row.reasons?.map((reason) => <p key={reason} className="mt-1 text-sm text-gray-900">⚠ {reason}</p>)}
                        {row.status === 'found' && <p className="mt-1 text-sm">Matched: {row.candidates[0].title}</p>}
                        {row.status === 'multiple matches' && (
                          <label className="mt-2 block text-sm">
                            Choose the matching game
                            <select
                              aria-label={`Choose game for row ${row.row_number}`}
                              value={resolutions[row.row_number] ?? ''}
                              onChange={(event) => setResolutions((current) => ({ ...current, [row.row_number]: event.target.value }))}
                              className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2"
                            >
                              <option value="">Skip this row</option>
                              {row.candidates.map((game) => <option key={game.id} value={game.id}>{gameOptionLabel(game)}</option>)}
                            </select>
                          </label>
                        )}
                        {row.status === 'not found' && (
                          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                            <input
                              aria-label={`Search game for row ${row.row_number}`}
                              value={searchText[row.row_number] ?? row.title}
                              onChange={(event) => setSearchText((current) => ({ ...current, [row.row_number]: event.target.value }))}
                              className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-2"
                            />
                            <button type="button" disabled={busy} onClick={() => searchGames(row)} className="rounded-md border border-gray-300 px-3 py-2 disabled:opacity-50">
                              Search games
                            </button>
                            {(searchResults[row.row_number]?.length > 0) && (
                              <select
                                aria-label={`Select game for row ${row.row_number}`}
                                value={resolutions[row.row_number] ?? ''}
                                onChange={(event) => setResolutions((current) => ({ ...current, [row.row_number]: event.target.value }))}
                                className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-3 py-2"
                              >
                                <option value="">Skip this row</option>
                                {searchResults[row.row_number].map((game) => <option key={game.id} value={game.id}>{gameOptionLabel(game)}</option>)}
                              </select>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
                <button type="button" onClick={handleImport} disabled={busy || preview.rows.length === 0} className="mt-5 rounded-md bg-gray-800 px-4 py-2 font-medium text-white disabled:opacity-50">
                  {busy ? 'Importing…' : 'Import selected rows'}
                </button>
              </section>
            )}
          </>
        )}
        {error && <p role="alert" className="mt-4 rounded-md border border-dashed border-gray-500 p-3">⚠ {error}</p>}
      </div>
    </dialog>
  )
}
