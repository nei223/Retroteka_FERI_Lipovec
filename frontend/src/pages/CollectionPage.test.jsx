import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import client from '../api/client'
import CollectionPage from './CollectionPage'

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }))

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

const emptyCollection = {
  id: 7,
  name: 'Main Shelf',
  description: '',
  is_public: false,
  is_hidden: false,
  estimated_value: '0.00',
  items_without_price: 0,
  purchase_total: '0.00',
  items: [],
}
const NativeURL = globalThis.URL

function mockObjectUrls(createObjectURL, revokeObjectURL) {
  class MockURL extends NativeURL {
    static createObjectURL = createObjectURL
    static revokeObjectURL = revokeObjectURL
  }
  vi.stubGlobal('URL', MockURL)
}

describe('CollectionPage value summary', () => {
  it('shows estimated value, unpriced item count, and the owner purchase total', async () => {
    const collection = {
      ...emptyCollection,
      estimated_value: '125.50',
      items_without_price: 2,
      purchase_total: '75.00',
    }
    await renderCollectionPage(collection)

    const summary = within(screen.getByRole('region', { name: 'Collection value' }))
    expect(summary.getByText('Estimated value')).toBeInTheDocument()
    expect(summary.getByText('€125.50')).toBeInTheDocument()
    expect(summary.getByText('Items without a price')).toBeInTheDocument()
    expect(summary.getByText('2')).toBeInTheDocument()
    expect(summary.getByText('Purchase total')).toBeInTheDocument()
    expect(summary.getByText('€75.00')).toBeInTheDocument()
  })

  it('shows zero totals and no unpriced items for an empty collection', async () => {
    await renderCollectionPage()

    const summary = within(screen.getByRole('region', { name: 'Collection value' }))
    expect(summary.getAllByText('€0.00')).toHaveLength(2)
    expect(summary.getByText('0')).toBeInTheDocument()
  })
})

async function renderCollectionPage(collection = emptyCollection) {
  client.get.mockResolvedValueOnce({ data: collection })
  const view = render(
    <MemoryRouter initialEntries={['/collections/7']}>
      <Routes>
        <Route path="/collections/:id" element={<CollectionPage />} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: collection.name })
  return view
}

describe('CollectionPage CSV export', () => {
  it('offers export for an empty collection', async () => {
    await renderCollectionPage()

    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled()
  })

  it('opens the CSV importer for the current collection', async () => {
    const user = userEvent.setup()
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value: function showModal() { this.setAttribute('open', '') },
    })
    await renderCollectionPage()

    await user.click(screen.getByRole('button', { name: 'Import CSV' }))

    expect(screen.getByRole('heading', { name: 'Import CSV to Main Shelf' })).toBeInTheDocument()
  })

  it('requests a blob and downloads it using the server filename', async () => {
    const user = userEvent.setup()
    const createObjectURL = vi.fn(() => 'blob:csv-export')
    const revokeObjectURL = vi.fn()
    let download
    mockObjectUrls(createObjectURL, revokeObjectURL)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
      download = { href: this.href, filename: this.download }
    })
    client.get.mockResolvedValueOnce({ data: emptyCollection })
    client.get.mockResolvedValueOnce({
      data: new Blob(['title\r\nGame\r\n'], { type: 'text/csv' }),
      headers: { 'content-disposition': 'attachment; filename="server-copy.csv"' },
    })
    render(
      <MemoryRouter initialEntries={['/collections/7']}>
        <Routes>
          <Route path="/collections/:id" element={<CollectionPage />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByRole('heading', { name: 'Main Shelf' })
    await user.click(screen.getByRole('button', { name: 'Export CSV' }))

    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:csv-export'))
    expect(client.get).toHaveBeenNthCalledWith(
      2,
      '/collections/7/export-csv/',
      { responseType: 'blob' },
    )
    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(download).toEqual({ href: 'blob:csv-export', filename: 'server-copy.csv' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('uses a safe collection-name fallback when the server filename is unsafe', async () => {
    const user = userEvent.setup()
    let downloadedFilename
    mockObjectUrls(vi.fn(() => 'blob:csv-export'), vi.fn())
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
      downloadedFilename = this.download
    })
    client.get.mockResolvedValueOnce({ data: emptyCollection })
    client.get.mockResolvedValueOnce({
      data: new Blob(['csv']),
      headers: { 'content-disposition': 'attachment; filename="../unsafe.csv"' },
    })
    render(
      <MemoryRouter initialEntries={['/collections/7']}>
        <Routes>
          <Route path="/collections/:id" element={<CollectionPage />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByRole('heading', { name: 'Main Shelf' })
    await user.click(screen.getByRole('button', { name: 'Export CSV' }))

    await waitFor(() => expect(downloadedFilename).toBe('main-shelf.csv'))
  })

  it('reports an export error without starting a download', async () => {
    const user = userEvent.setup()
    const createObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    mockObjectUrls(createObjectURL, vi.fn())
    client.get.mockResolvedValueOnce({ data: emptyCollection })
    client.get.mockRejectedValueOnce(new Error('Network error'))
    render(
      <MemoryRouter initialEntries={['/collections/7']}>
        <Routes>
          <Route path="/collections/:id" element={<CollectionPage />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByRole('heading', { name: 'Main Shelf' })
    await user.click(screen.getByRole('button', { name: 'Export CSV' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not export this collection. Try again.')
    expect(createObjectURL).not.toHaveBeenCalled()
    expect(click).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled()
  })
})

describe('CollectionPage filters', () => {
  it('restores URL filters after load and updates the result count when a chip is removed', async () => {
    const user = userEvent.setup()
    const collection = {
      ...emptyCollection,
      items: [
        {
          id: 1,
          game: { id: 11, title: 'Okami', cover_url: '' },
          platform: { id: 2, name: 'PlayStation 2', abbreviation: 'PS2' },
          region: 'pal', region_label: 'PAL', condition: 'cib', condition_label: 'Complete in box',
          purchase_price: null, estimated_price: null,
        },
        {
          id: 2,
          game: { id: 12, title: 'Gran Turismo 4', cover_url: '' },
          platform: { id: 2, name: 'PlayStation 2', abbreviation: 'PS2' },
          region: 'ntsc_u', region_label: 'NTSC-U', condition: 'loose', condition_label: 'Loose',
          purchase_price: null, estimated_price: null,
        },
      ],
    }
    client.get.mockResolvedValueOnce({ data: collection })
    render(
      <MemoryRouter initialEntries={['/collections/7?platform=2&region=pal']}>
        <Routes>
          <Route path="/collections/:id" element={<CollectionPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Showing 1 of 2 items')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Okami' })).toHaveLength(2)
    expect(screen.queryByRole('link', { name: 'Gran Turismo 4' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove region filter: PAL' }))

    expect(await screen.findByText('Showing 2 of 2 items')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Gran Turismo 4' })).toHaveLength(2)
  })

  it('shows a clear empty state when active filters match no items', async () => {
    client.get.mockResolvedValueOnce({
      data: {
        ...emptyCollection,
        items: [{
          id: 1,
          game: { id: 11, title: 'Okami', cover_url: '' },
          platform: { id: 2, name: 'PlayStation 2', abbreviation: 'PS2' },
          region: 'pal', region_label: 'PAL', condition: 'cib', condition_label: 'Complete in box',
          purchase_price: null, estimated_price: null,
        }],
      },
    })
    render(
      <MemoryRouter initialEntries={['/collections/7?condition=new']}>
        <Routes>
          <Route path="/collections/:id" element={<CollectionPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('No items match the selected filters')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove condition filter: New / sealed' })).toBeInTheDocument()
  })
})
