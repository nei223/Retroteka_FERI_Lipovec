import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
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
