import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import CollectionFilters, { filterCollectionItems } from './CollectionFilters'

const items = [
  { id: 1, platform: { id: 2, name: 'PlayStation 2', abbreviation: 'PS2' }, region: 'pal', condition: 'cib' },
  { id: 2, platform: { id: 2, name: 'PlayStation 2', abbreviation: 'PS2' }, region: 'ntsc_u', condition: 'loose' },
  { id: 3, platform: { id: 7, name: 'PlayStation', abbreviation: 'PS1' }, region: 'pal', condition: 'loose' },
]

describe('CollectionFilters', () => {
  it('combines platform, region and condition filters', () => {
    expect(filterCollectionItems(items, { platform: '2', region: 'pal', condition: 'cib' }).map((item) => item.id)).toEqual([1])
  })

  it('shows active filter chips and lets each be removed or cleared', () => {
    const onChange = vi.fn()
    render(<CollectionFilters items={items} filters={{ platform: '2', region: 'pal', condition: '' }} onChange={onChange} />)

    expect(screen.getByRole('button', { name: 'Remove platform filter: PS2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove region filter: PAL' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove region filter: PAL' }))
    expect(onChange).toHaveBeenCalledWith('region', '')
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onChange).toHaveBeenCalledWith('clear', '')
  })
})
