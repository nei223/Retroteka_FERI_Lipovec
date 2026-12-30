import { formatEuro } from './CollectionItems'

export default function CollectionValue({ collection, showPurchase = false, compact = false }) {
  return (
    <dl className={`grid gap-x-6 gap-y-2 ${compact ? 'grid-cols-1' : 'sm:grid-cols-3'}`}>
      <div>
        <dt className="text-xs font-semibold tracking-wide text-gray-600 uppercase">Estimated value</dt>
        <dd className="font-semibold">{formatEuro(collection.estimated_value)}</dd>
      </div>
      <div>
        <dt className="text-xs font-semibold tracking-wide text-gray-600 uppercase">Items without a price</dt>
        <dd>{collection.items_without_price}</dd>
      </div>
      {showPurchase && (
        <div>
          <dt className="text-xs font-semibold tracking-wide text-gray-600 uppercase">Purchase total</dt>
          <dd className="font-semibold">{formatEuro(collection.purchase_total)}</dd>
        </div>
      )}
    </dl>
  )
}
