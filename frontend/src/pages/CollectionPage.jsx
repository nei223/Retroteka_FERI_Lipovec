import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import client from '../api/client'
import { VisibilityLabel } from '../components/CollectionCard'
import CollectionItems from '../components/CollectionItems'
import CollectionValue from '../components/CollectionValue'
import CollectionFilters, { filterCollectionItems } from '../components/CollectionFilters'

import CsvImportDialog from '../components/CsvImportDialog'
import DeleteCollectionDialog from '../components/DeleteCollectionDialog'
import EditCollectionDialog from '../components/EditCollectionDialog'

function fallbackCsvFilename(collectionName) {
  const slug = collectionName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return `${slug || 'collection'}.csv`
}

function hasUnsafeFilenameCharacters(filename) {
  return (
    filename.includes('/') ||
    filename.includes('\\') ||
    [...filename].some((character) => {
      const code = character.charCodeAt(0)
      return code < 0x20 || code === 0x7f
    })
  )
}

function responseCsvFilename(response, collectionName) {
  const headers = response.headers ?? {}
  const disposition = headers['content-disposition'] ?? headers.get?.('content-disposition') ?? ''
  const encoded = disposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)
  const regular = disposition.match(/filename\s*=\s*(?:"([^"]+)"|([^;]+))/i)
  let filename = encoded?.[1]?.trim() ?? regular?.[1] ?? regular?.[2]?.trim()

  if (encoded && filename) {
    try {
      filename = decodeURIComponent(filename.replace(/^"|"$/g, ''))
    } catch {
      filename = null
    }
  }

  if (
    !filename ||
    hasUnsafeFilenameCharacters(filename) ||
    !/^[a-z0-9][a-z0-9._-]*\.csv$/i.test(filename)
  ) {
    return fallbackCsvFilename(collectionName)
  }
  return filename
}

export default function CollectionPage() {
  const { id } = useParams()
  const [collection, setCollection] = useState(null)
  const [status, setStatus] = useState('loading')
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)
  const [importing, setImporting] = useState(false)
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const loadCollection = useCallback(async () => {
    setStatus('loading')
    try {
      const response = await client.get(`/collections/${id}/`)
      setCollection(response.data)
      setStatus('ready')
    } catch (error) {
      setStatus(error.response?.status === 404 ? 'not-found' : 'failed')
    }
  }, [id])

  useEffect(() => {
    loadCollection()
  }, [loadCollection])

  function handleSaved(saved) {
    setCollection({ ...collection, ...saved })
    setEditing(false)
  }

  async function handleExport() {
    setExporting(true)
    setExportFailed(false)
    let objectUrl
    let link

    try {
      const response = await client.get(`/collections/${id}/export-csv/`, { responseType: 'blob' })
      objectUrl = URL.createObjectURL(response.data)
      link = document.createElement('a')
      link.href = objectUrl
      link.download = responseCsvFilename(response, collection.name)
      document.body.append(link)
      link.click()
    } catch {
      setExportFailed(true)
    } finally {
      link?.remove()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      setExporting(false)
    }
  }

  if (status === 'loading') {
    return <p className="text-gray-500">Loading…</p>
  }

  if (status === 'not-found') {
    return (
      <div className="py-10 text-center">
        <h1 className="mb-2 text-2xl font-semibold">Collection not found</h1>
        <Link to="/collections" className="underline">
          Back to My collections
        </Link>
      </div>
    )
  }

  if (status === 'failed') {
    return (
      <div role="alert" className="rounded-md border border-dashed border-gray-500 p-3">
        <p>⚠ Could not load this collection.</p>
        <button type="button" onClick={loadCollection} className="mt-2 underline">
          Try again
        </button>
      </div>
    )
  }

  const filters = {
    platform: searchParams.get('platform') ?? '',
    region: searchParams.get('region') ?? '',
    condition: searchParams.get('condition') ?? '',
  }
  const filteredItems = filterCollectionItems(collection.items, filters)

  function changeFilter(name, value) {
    const next = new URLSearchParams(searchParams)
    if (name === 'clear') {
      next.delete('platform')
      next.delete('region')
      next.delete('condition')
    } else if (value) {
      next.set(name, value)
    } else {
      next.delete(name)
    }
    setSearchParams(next, { replace: true })
  }

  return (
    <div>
      <nav aria-label="Breadcrumb" className="mb-2 text-gray-500">
        <Link to="/collections" className="hover:text-gray-900 hover:underline">
          My collections
        </Link>{' '}
        / <span className="text-gray-700">{collection.name}</span>
      </nav>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold break-words">{collection.name}</h1>
            <VisibilityLabel collection={collection} />
          </div>
          {collection.description && <p className="mt-1 text-gray-600">{collection.description}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 font-medium hover:bg-gray-100"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleting(true)}
            className="rounded-md border border-dashed border-gray-400 bg-white px-4 py-2 font-medium hover:bg-gray-100"
          >
            Delete
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 font-medium hover:bg-gray-100 disabled:cursor-wait disabled:opacity-60"
          >
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={() => setImporting(true)}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 font-medium hover:bg-gray-100"
          >
            Import CSV
          </button>
          <Link
            to="/"
            className="rounded-md bg-gray-800 px-4 py-2 font-medium whitespace-nowrap text-white hover:bg-gray-700"
          >
            + Add game
          </Link>
        </div>
      </div>

      <section aria-label="Collection value" className="mb-6 rounded-lg border border-gray-300 bg-white p-5">
        <CollectionValue collection={collection} showPurchase />
      </section>

      {exportFailed && (
        <p role="alert" className="mb-4 rounded-md border border-dashed border-gray-500 p-3">
          Could not export this collection. Try again.
        </p>
      )}

      <CollectionFilters items={collection.items} filters={filters} onChange={changeFilter} />

      {collection.items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-400 py-12 text-center">
          <p className="mb-4 text-lg">This collection is empty</p>
          <Link to="/" className="rounded-md bg-gray-800 px-4 py-2 font-medium text-white hover:bg-gray-700">
            Add game
          </Link>
        </div>
      ) : filteredItems.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-400 py-12 text-center text-lg">
          No items match the selected filters
        </p>
      ) : (
        <>
          <p role="status" className="mb-2 text-sm text-gray-600">
            Showing {filteredItems.length} of {collection.items.length} items
          </p>
          <CollectionItems items={filteredItems} />
        </>
      )}

      {editing && (
        <EditCollectionDialog collection={collection} onClose={() => setEditing(false)} onSaved={handleSaved} />
      )}

      {importing && (
        <CsvImportDialog
          collection={collection}
          onClose={() => setImporting(false)}
          onImported={loadCollection}
        />
      )}

      {deleting && (
        <DeleteCollectionDialog
          collection={collection}
          onClose={() => setDeleting(false)}
          onDeleted={() => navigate('/collections', { replace: true })}
        />
      )}
    </div>
  )
}
