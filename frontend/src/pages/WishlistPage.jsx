import { useEffect, useState } from 'react'
import client from '../api/client'
import { useAuth } from '../context/AuthContext'

export default function WishlistPage() {
  const { user } = useAuth()
  const [items, setItems] = useState(null)
  const [failed, setFailed] = useState(false)

  async function loadWishlist() {
    setFailed(false)
    try {
      const response = await client.get('/wishlist/')
      setItems(response.data)
    } catch {
      setFailed(true)
    }
  }

  useEffect(() => {
    loadWishlist()
  }, [])

  async function remove(item) {
    try {
      await client.delete(`/wishlist/${item.id}/`)
      setItems((current) => current.filter((entry) => entry.id !== item.id))
    } catch {
      setFailed(true)
    }
  }

  return (
    <div>
      <h1 className="mb-2 text-3xl font-bold">Wishlist</h1>
      <p className="mb-6 text-gray-600">Games you are still looking for, {user.username}.</p>
      {failed && (
        <div role="alert" className="mb-4 rounded-md border border-dashed border-gray-500 p-3">
          <p>Could not load or update your wishlist.</p>
          <button type="button" onClick={loadWishlist} className="mt-2 underline">Try again</button>
        </div>
      )}
      {!items && !failed && <p className="text-gray-500">Loading…</p>}
      {items?.length === 0 && <p className="rounded-lg border border-dashed border-gray-400 py-12 text-center">Your wishlist is empty.</p>}
      {items?.length > 0 && (
        <ul className="divide-y divide-gray-200 rounded-lg border border-gray-300 bg-white">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-4 p-4">
              {item.game.cover_url ? (
                <img src={item.game.cover_url} alt="" className="h-20 w-15 rounded bg-gray-200 object-cover" />
              ) : <div className="h-20 w-15 rounded border border-gray-300 bg-gray-200" />}
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">{item.game.title}</h2>
                <p className="text-sm text-gray-600">
                  {[item.platform.abbreviation || item.platform.name, item.region_label, item.condition_label].filter(Boolean).join(' · ')}
                </p>
                {item.notes && <p className="mt-1 text-sm text-gray-600">{item.notes}</p>}
              </div>
              <button type="button" onClick={() => remove(item)} className="rounded border border-gray-300 px-3 py-2 hover:bg-gray-100">
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-sm text-gray-500">Wishlist games do not count toward collection value.</p>
    </div>
  )
}
