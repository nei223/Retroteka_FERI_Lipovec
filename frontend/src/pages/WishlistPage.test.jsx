import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import client from '../api/client'
import WishlistPage from './WishlistPage'

vi.mock('../api/client', () => ({ default: { get: vi.fn(), delete: vi.fn() } }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { username: 'ana' } }) }))

afterEach(() => vi.clearAllMocks())

describe('WishlistPage', () => {
  it('lists the collector wishes and removes one from the wishlist', async () => {
    const user = userEvent.setup()
    client.get.mockResolvedValue({ data: [{
      id: 5,
      game: { id: 9, title: 'Okami', cover_url: '' },
      platform: { id: 2, name: 'PlayStation 2', abbreviation: 'PS2' },
      region: '', region_label: '', condition: '', condition_label: '', notes: '',
    }] })
    client.delete.mockResolvedValue({ status: 204 })
    render(<WishlistPage />)

    expect(await screen.findByRole('heading', { name: 'Okami' })).toBeInTheDocument()
    expect(screen.getByText('PS2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(client.delete).toHaveBeenCalledWith('/wishlist/5/'))
    expect(await screen.findByText('Your wishlist is empty.')).toBeInTheDocument()
  })
})
