import csv
import io
import unicodedata

from django.utils.text import slugify


CSV_HEADERS = (
    'title',
    'platform',
    'region',
    'condition',
    'purchase_price',
    'notes',
    'estimated_price',
)
TEXT_COLUMNS = {0, 1, 2, 3, 5}
FORMULA_MARKERS = {'=', '+', '-', '@'}


def _is_formula_leading(value):
    for character in value:
        if character.isspace() or unicodedata.category(character).startswith('C'):
            continue
        return character in FORMULA_MARKERS
    return False


def protect_text_cell(value):
    value = '' if value is None else str(value)
    if value.startswith("'"):
        return "'" + value
    if _is_formula_leading(value):
        return "'" + value
    return value


def _price_cell(value):
    return '' if value is None else format(value, 'f')


def render_collection_csv(items):
    output = io.StringIO(newline='')
    writer = csv.writer(output, delimiter=',', lineterminator='\r\n')
    writer.writerow(CSV_HEADERS)

    for item in items:
        values = (
            item.game.title,
            item.platform.abbreviation or item.platform.name,
            item.region,
            item.condition,
            _price_cell(item.purchase_price),
            item.notes,
            _price_cell(item.estimated_price),
        )
        writer.writerow(
            protect_text_cell(value) if index in TEXT_COLUMNS else value
            for index, value in enumerate(values)
        )

    return output.getvalue().encode('utf-8-sig')


def collection_csv_filename(name):
    return f'{slugify(name, allow_unicode=False) or "collection"}.csv'
