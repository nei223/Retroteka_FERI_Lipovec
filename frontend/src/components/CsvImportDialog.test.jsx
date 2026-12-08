import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import client from '../api/client'
import CsvImportDialog from './CsvImportDialog'

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function renderDialog() {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function showModal() { this.setAttribute('open', '') },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function close() { this.dispatchEvent(new Event('close')) },
  })
  const onClose = vi.fn()
  const onImported = vi.fn()
  render(<CsvImportDialog collection={{ id: 7, name: 'Main Shelf' }} onClose={onClose} onImported={onImported} />)
  return { onClose, onImported }
}

describe('CsvImportDialog', () => {
  it('downloads the CSV template through the authenticated client', async () => {
    const user = userEvent.setup()
    const createObjectURL = vi.fn(() => 'blob:template')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    client.get.mockResolvedValueOnce({ data: new Blob(['title']) })
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Download CSV template' }))

    expect(client.get).toHaveBeenCalledWith('/collections/csv-import-template/', { responseType: 'blob' })
    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(click).toHaveBeenCalledOnce()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:template')
  })

  it('previews rows and saves only when the collector confirms import', async () => {
    const user = userEvent.setup()
    const { onImported } = renderDialog()
    const file = new File(['title,platform,region,condition,purchase_price,notes\n'], 'games.csv', { type: 'text/csv' })
    client.post.mockResolvedValueOnce({
      data: {
        counts: { found: 1, 'multiple matches': 1, 'not found': 1, invalid: 1 },
        rows: [
          { row_number: 2, status: 'found', title: 'Found Game', platform: 'PS2', region: 'pal', condition: 'cib',
            purchase_price: '5.00', notes: '', platform_id: 8, game_id: 11, candidates: [{ id: 11, title: 'Found Game' }], reasons: [] },
          { row_number: 3, status: 'multiple matches', title: 'Repeated', platform: 'PS2', region: 'pal', condition: 'cib',
            purchase_price: '', notes: '', platform_id: 8, candidates: [{ id: 12, title: 'Repeated' }, { id: 13, title: 'Repeated' }], reasons: [] },
          { row_number: 4, status: 'not found', title: 'Manual Game', platform: 'PS2', region: 'pal', condition: 'loose',
            purchase_price: '', notes: '', platform_id: 8, candidates: [], reasons: [] },
          { row_number: 5, status: 'invalid', title: 'Bad Game', platform: 'PS5', region: 'pal', condition: 'excellent',
            purchase_price: '', notes: '', platform_id: null, candidates: [], reasons: ['Unsupported platform "PS5"'] },
        ],
      },
    })
    client.get.mockResolvedValueOnce({ data: { results: [{ id: 14, title: 'Manual Game', platforms: [{ id: 8 }] }] } })
    client.post.mockResolvedValueOnce({ data: { imported: 3, skipped: 1 } })

    await user.upload(screen.getByLabelText('CSV file (UTF-8, max 2 MB)'), file)
    await user.click(screen.getByRole('button', { name: 'Preview' }))

    expect(await screen.findByText('multiple matches: 1')).toBeInTheDocument()
    expect(screen.getByText(/Unsupported platform "PS5"/)).toBeInTheDocument()
    expect(client.post).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Import selected rows' })).toBeInTheDocument()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Choose game for row 3' }), '13')
    await user.click(screen.getByRole('button', { name: 'Search games' }))
    await screen.findByRole('option', { name: 'Manual Game (#14)' })
    await user.selectOptions(screen.getByRole('combobox', { name: 'Select game for row 4' }), '14')

    expect(client.post).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Import selected rows' }))
    await waitFor(() => expect(client.post).toHaveBeenCalledTimes(2))
    expect(client.post).toHaveBeenLastCalledWith('/collections/7/csv-import/', expect.any(FormData))
    expect(await screen.findByText('3 imported, 1 skipped.')).toBeInTheDocument()
    expect(onImported).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onImported).toHaveBeenCalledOnce()
  })

  it('shows a server-provided reason when a CSV file is rejected', async () => {
    const user = userEvent.setup()
    renderDialog()
    client.post.mockRejectedValueOnce({ response: { data: { file: ['The CSV file must use UTF-8 encoding.'] } } })
    const file = new File(['bad'], 'games.csv', { type: 'text/csv' })
    await user.upload(screen.getByLabelText('CSV file (UTF-8, max 2 MB)'), file)
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The CSV file must use UTF-8 encoding.')
  })
})
