import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import client from '../api/client'
import CollectionCard from '../components/CollectionCard'
import NewCollectionDialog from '../components/NewCollectionDialog'
import { formatEuro } from '../components/CollectionItems'

export default function MyCollectionsPage() {
  const [collections, setCollections] = useState(null)
  const [wishlistCount, setWishlistCount] = useState(null)
  const [wishlistFailed, setWishlistFailed] = useState(false)
  const [failed, setFailed] = useState(false)
  const [creating, setCreating] = useState(false)

  async function loadCollections() {
    setFailed(false)
    try {
      const response = await client.get('/collections/')
      setCollections(response.data)
    } catch {
      setFailed(true)
    }
  }

  async function loadWishlistCount() {
    setWishlistFailed(false)
    try {
      const response = await client.get('/wishlist/')
      setWishlistCount(response.data.length)
    } catch {
      setWishlistFailed(true)
    }
  }

  useEffect(() => {
    loadCollections()
    loadWishlistCount()
  }, [])

  function handleCreated() {
    setCreating(false)
    loadCollections()
  }

  const newCollectionButton = (
    <button
      type="button"
      onClick={() => setCreating(true)}
      className="shrink-0 rounded-md bg-gray-800 px-4 py-2 font-medium whitespace-nowrap text-white hover:bg-gray-700"
    >
      + New collection
    </button>
  )

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">My collections</h1>
        {newCollectionButton}
      </div>

      {failed && (
        <div role="alert" className="rounded-md border border-dashed border-gray-500 p-3">
          <p>⚠ Could not load your collections.</p>
          <button type="button" onClick={loadCollections} className="mt-2 underline">
            Try again
          </button>
        </div>
      )}

      {wishlistFailed && <p role="alert" className="mb-4 text-sm">Could not load your wishlist.</p>}

      {!collections && !failed && <p className="text-gray-500">Loading…</p>}

      {collections && (
        <section aria-labelledby="collection-summary" className="mb-6 rounded-lg border border-gray-300 bg-white p-5">
          <h2 id="collection-summary" className="mb-4 text-xl font-semibold">Collection summary</h2>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold tracking-wide text-gray-600 uppercase">Collections</dt>
              <dd className="text-2xl font-semibold">{collections.length}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-gray-600 uppercase">Items</dt>
              <dd className="text-2xl font-semibold">
                {collections.reduce((total, collection) => total + collection.item_count, 0)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-gray-600 uppercase">Estimated value</dt>
              <dd className="text-2xl font-semibold">
                {formatEuro(collections.reduce((total, collection) => total + Number(collection.estimated_value), 0))}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-gray-600 uppercase">Purchase total</dt>
              <dd className="text-2xl font-semibold">
                {formatEuro(collections.reduce((total, collection) => total + Number(collection.purchase_total), 0))}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {collections && (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <li>
            <Link to="/wishlist" className="flex h-full flex-col rounded-lg border border-gray-300 bg-white p-5 hover:border-gray-500 focus:ring-2 focus:ring-gray-400 focus:outline-none">
              <span className="mb-4 text-sm font-semibold tracking-wide text-gray-600 uppercase">Wishlist</span>
              <span className="text-2xl font-semibold">{wishlistCount ?? '…'}</span>
              <span className="mt-1 text-gray-600">games wanted</span>
            </Link>
          </li>
          {collections.map((collection) => (
            <CollectionCard key={collection.id} collection={collection} />
          ))}
          <li>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="flex h-full min-h-40 w-full flex-col items-center justify-center rounded-lg border border-dashed border-gray-400 text-gray-600 hover:bg-white"
            >
              <span className="text-3xl">+</span>
              <span className="text-lg">New collection</span>
            </button>
          </li>
        </ul>
      )}

      {creating && <NewCollectionDialog onClose={() => setCreating(false)} onCreated={handleCreated} />}
    </div>
  )
}
