import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import client from '../api/client'
import CompareCollectionsDialog from './CompareCollectionsDialog'

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }))

afterEach(() => {
  vi.clearAllMocks()
  delete HTMLDialogElement.prototype.showModal
  delete HTMLDialogElement.prototype.close
})

describe('CompareCollectionsDialog', () => {
  it('lets the collector choose a collection and shows all three comparison groups', async () => {
    const user = userEvent.setup()
    HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open') }
    client.get.mockResolvedValueOnce({ data: [{ id: 3, name: 'Mine' }] }).mockResolvedValueOnce({
      data: {
        mine: { id: 3, name: 'Mine' },
        theirs: { id: 9, name: 'Public shelf', owner: 'ana' },
        in_both: [{ game: { id: 1, title: 'Okami' }, platform: { id: 2, abbreviation: 'PS2' } }],
        only_mine: [],
        only_theirs: [],
        counts: { in_both: 1, only_mine: 0, only_theirs: 0 },
      },
    })

    render(<CompareCollectionsDialog collection={{ id: 9 }} onClose={vi.fn()} />)
    await screen.findByRole('option', { name: 'Mine' })
    await user.click(screen.getByRole('button', { name: 'Compare' }))

    await screen.findByText('Okami · PS2')
    expect(screen.getByRole('heading', { name: 'In both (1)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Only mine (0)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Only theirs (0)' })).toBeInTheDocument()
    await waitFor(() => expect(client.get).toHaveBeenNthCalledWith(2, '/public/collections/9/compare/', {
      params: { collection_id: '3' },
    }))
  })
})
