import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import client from '../api/client'
import AddToWishlistDialog from './AddToWishlistDialog'

vi.mock('../api/client', () => ({ default: { post: vi.fn() } }))

afterEach(() => {
  vi.clearAllMocks()
  delete HTMLDialogElement.prototype.showModal
  delete HTMLDialogElement.prototype.close
})

const game = {
  id: 8,
  title: 'Okami',
  wishlist: [],
  platforms: [
    { id: 2, name: 'PlayStation 2', abbreviation: 'PS2' },
    { id: 7, name: 'PlayStation', abbreviation: 'PS1' },
  ],
}

describe('AddToWishlistDialog', () => {
  it('adds a game and platform with optional details', async () => {
    const user = userEvent.setup()
    const onAdded = vi.fn()
    HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open') }
    client.post.mockResolvedValue({ data: { id: 41, game: { id: 8 }, platform: { id: 2 } } })
    render(<AddToWishlistDialog game={game} onClose={vi.fn()} onAdded={onAdded} />)

    await user.selectOptions(screen.getByLabelText('Region (optional)'), 'pal')
    await user.type(screen.getByLabelText('Notes (optional)'), 'Look for a complete copy')
    await user.click(screen.getByRole('button', { name: 'Add to wishlist' }))

    await waitFor(() => expect(client.post).toHaveBeenCalledWith('/wishlist/', {
      game: 8,
      platform: '2',
      region: 'pal',
      condition: '',
      notes: 'Look for a complete copy',
    }))
    expect(onAdded).toHaveBeenCalledWith({ id: 41, game: { id: 8 }, platform: { id: 2 } })
  })
})
