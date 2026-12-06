import csv
import io
from decimal import Decimal
from types import SimpleNamespace

import pytest

from collection.csv_export import CSV_HEADERS, collection_csv_filename, protect_text_cell, render_collection_csv


def item(**overrides):
    values = {
        'game': SimpleNamespace(title='Pokémon: Žuti zmaj'),
        'platform': SimpleNamespace(abbreviation='PS2', name='PlayStation 2'),
        'region': 'pal',
        'condition': 'cib',
        'purchase_price': Decimal('12.50'),
        'notes': 'Contains "quotes", commas, and\nmultiple lines',
        'estimated_price': None,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def test_csv_serialization_uses_canonical_encoding_and_round_trips_fields():
    game_item = item(
        game=SimpleNamespace(title='\t=SUM(1,2), Pokémon'),
        platform=SimpleNamespace(abbreviation='', name=' +Play,Station 2'),
        purchase_price=Decimal('12.50'),
        estimated_price=Decimal('-2.50'),
        notes=' \t@SUM("one, two")\nsecond line',
    )

    content = render_collection_csv([game_item])
    decoded = content.decode('utf-8-sig')
    rows = list(csv.reader(io.StringIO(decoded, newline='')))

    assert content.startswith(b'\xef\xbb\xbf')
    assert content.endswith(b'\r\n')
    assert decoded.startswith(','.join(CSV_HEADERS) + '\r\n')
    assert rows == [
        list(CSV_HEADERS),
        [
            "'\t=SUM(1,2), Pokémon",
            "' +Play,Station 2",
            'pal',
            'cib',
            '12.50',
            "' \t@SUM(\"one, two\")\nsecond line",
            '-2.50',
        ],
    ]


def test_empty_collection_produces_header_only_csv():
    content = render_collection_csv([])

    assert content == b'\xef\xbb\xbf' + ','.join(CSV_HEADERS).encode() + b'\r\n'


def test_null_prices_are_empty_cells_and_duplicate_items_are_not_grouped():
    game_item = item(purchase_price=None, estimated_price=None)
    rows = list(csv.reader(io.StringIO(render_collection_csv([game_item, game_item]).decode('utf-8-sig'))))

    assert len(rows) == 3
    assert rows[1][4] == rows[1][6] == ''
    assert rows[1] == rows[2]


@pytest.mark.parametrize(
    ('value', 'expected'),
    [
        ('=1+1', "'=1+1"),
        (' \t\x01@formula', "' \t\x01@formula"),
        ("'literal", "''literal"),
        ('ordinary text', 'ordinary text'),
        ('', ''),
    ],
)
def test_formula_protection_applies_only_to_text_cells(value, expected):
    assert protect_text_cell(value) == expected


@pytest.mark.parametrize(
    ('name', 'expected'),
    [
        ('Main Shelf', 'main-shelf.csv'),
        ('../Main Shelf\r\n', 'main-shelf.csv'),
        ('Želve & Pokémon', 'zelve-pokemon.csv'),
        ('/:*?"<>|', 'collection.csv'),
    ],
)
def test_export_filename_is_safe_and_deterministic(name, expected):
    assert collection_csv_filename(name) == expected
