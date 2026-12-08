import csv
import io
import json
import re
import unicodedata
from decimal import Decimal, InvalidOperation

from django.db.models import Prefetch
from django.db.models.functions import Lower

from games.models import Game, GameRelease, Platform

from .csv_export import CSV_HEADERS
from .models import Condition, Region

MAX_IMPORT_SIZE = 2 * 1024 * 1024
REQUIRED_HEADERS = set(CSV_HEADERS[:6])
ALLOWED_HEADERS = REQUIRED_HEADERS | {'estimated_price'}
TEMPLATE_HEADERS = CSV_HEADERS[:6]
HEADER_ALIASES = {'purchase price': 'purchase_price'}
PRICE_PATTERN = re.compile(r'^\d+(?:[.,]\d{1,2})?$')


class CSVImportError(ValueError):
    pass


def csv_template():
    output = io.StringIO(newline='')
    csv.writer(output, delimiter=',', lineterminator='\r\n').writerow(TEMPLATE_HEADERS)
    return output.getvalue().encode('utf-8-sig')


def _normalized_header(value):
    value = value.strip().lower()
    return HEADER_ALIASES.get(value, value)


def _rows_for_delimiter(text, delimiter):
    reader = csv.reader(io.StringIO(text, newline=''), delimiter=delimiter, strict=True)
    rows = list(reader)
    if not rows:
        return None
    headers = [_normalized_header(value) for value in rows[0]]
    if len(set(headers)) != len(headers) or not REQUIRED_HEADERS.issubset(headers):
        return None
    if set(headers) - ALLOWED_HEADERS:
        return None
    return headers, rows[1:]


def parse_upload(upload):
    filename = getattr(upload, 'name', '') or ''
    if not filename.lower().endswith('.csv'):
        raise CSVImportError('Please upload a CSV file (.csv).')
    if upload.size > MAX_IMPORT_SIZE:
        raise CSVImportError('The CSV file must be no larger than 2 MB.')
    content = upload.read(MAX_IMPORT_SIZE + 1)
    if len(content) > MAX_IMPORT_SIZE:
        raise CSVImportError('The CSV file must be no larger than 2 MB.')
    try:
        text = content.decode('utf-8-sig')
    except UnicodeDecodeError as error:
        raise CSVImportError('The CSV file must use UTF-8 encoding.') from error

    parsed = []
    parse_errors = 0
    for delimiter in (',', ';'):
        try:
            parsed.append(_rows_for_delimiter(text, delimiter))
        except csv.Error:
            parsed.append(None)
            parse_errors += 1
    candidates = [candidate for candidate in parsed if candidate is not None]
    if not candidates:
        if parse_errors == len(parsed):
            raise CSVImportError('The CSV file contains invalid quoting.')
        raise CSVImportError(
            'CSV headers must be title, platform, region, condition, purchase_price and notes; '
            'estimated_price is allowed as an additional column.'
        )
    headers, records = candidates[0]
    rows = []
    for row_number, record in enumerate(records, start=2):
        if not record or all(not value.strip() for value in record):
            continue
        if len(record) != len(headers):
            rows.append({'row_number': row_number, 'raw': {}, 'errors': ['The row has a different number of columns than the header.']})
            continue
        rows.append({'row_number': row_number, 'raw': dict(zip(headers, record)), 'errors': []})
    return rows


def _unprotect_text(value):
    if value.startswith("''"):
        return value[1:]
    if value.startswith("'") and _is_formula_risk(value[1:]):
        return value[1:]
    return value


def _is_formula_risk(value):
    for character in value:
        if character.isspace() or unicodedata.category(character).startswith('C'):
            continue
        return character in {'=', '+', '-', '@'}
    return False


def _decimal_price(value):
    value = value.strip()
    if not value:
        return None
    if not PRICE_PATTERN.fullmatch(value):
        raise ValueError('Enter a non-negative price with at most two decimal places.')
    try:
        price = Decimal(value.replace(',', '.'))
    except InvalidOperation as error:
        raise ValueError('Enter a valid purchase price.') from error
    if price > Decimal('999999.99'):
        raise ValueError('The purchase price is too large.')
    return price


def _platform_aliases():
    aliases = {}
    for platform in Platform.objects.filter(is_supported=True).order_by('id'):
        for value in (platform.abbreviation, platform.name):
            if value:
                aliases.setdefault(value.strip().casefold(), {})[platform.id] = platform
    return {value: list(platforms.values()) for value, platforms in aliases.items()}


def _parse_row(source, platforms):
    raw = source['raw']
    values = {key: _unprotect_text(raw.get(key, '')) for key in ('title', 'platform', 'region', 'condition', 'notes')}
    for key in ('title', 'platform', 'region', 'condition'):
        values[key] = values[key].strip()
    row = {
        'row_number': source['row_number'],
        'title': values['title'],
        'platform': values['platform'],
        'region': values['region'],
        'condition': values['condition'],
        'purchase_price': raw.get('purchase_price', '').strip(),
        'notes': values['notes'],
        'errors': list(source['errors']),
    }
    row['platform_id'] = None
    row['purchase_price_value'] = None
    if not row['errors']:
        if not values['title']:
            row['errors'].append('Title is required.')
        platform_matches = platforms.get(values['platform'].casefold(), [])
        if not platform_matches:
            row['errors'].append(f'Unsupported platform "{values["platform"]}".')
        elif len(platform_matches) > 1:
            row['errors'].append(f'Platform "{values["platform"]}" is ambiguous.')
        else:
            row['platform_id'] = platform_matches[0].id
        region_codes = {code for code, _ in Region.choices}
        condition_codes = {code for code, _ in Condition.choices}
        if values['region'].lower() not in region_codes:
            row['errors'].append(f'Unsupported region "{values["region"]}".')
        else:
            row['region'] = values['region'].lower()
        if values['condition'].lower() not in condition_codes:
            row['errors'].append(f'Unsupported condition "{values["condition"]}".')
        else:
            row['condition'] = values['condition'].lower()
        if len(values['notes']) > 1000:
            row['errors'].append('Notes must be no longer than 1000 characters.')
        try:
            row['purchase_price_value'] = _decimal_price(row['purchase_price'])
        except ValueError as error:
            row['errors'].append(str(error))
    return row


def prepare_preview(source_rows):
    platforms = _platform_aliases()
    parsed = [_parse_row(source, platforms) for source in source_rows]
    titles = {row['title'].lower() for row in parsed if row['title'] and not row['errors']}
    games = Game.objects.annotate(normalized_title=Lower('title')).filter(
        normalized_title__in=titles,
    ).prefetch_related(Prefetch(
        'releases', queryset=GameRelease.objects.filter(platform__is_supported=True).select_related('platform'),
    )) if titles else []
    matches = {}
    for game in games:
        for release in game.releases.all():
            matches.setdefault((game.title.lower(), release.platform_id), []).append(game)

    preview = []
    for row in parsed:
        result = {key: row[key] for key in (
            'row_number', 'title', 'platform', 'region', 'condition', 'purchase_price', 'notes', 'platform_id',
        )}
        if row['errors']:
            result.update(status='invalid', reasons=row['errors'], candidates=[])
        else:
            games_for_row = sorted(matches.get((row['title'].lower(), row['platform_id']), []), key=lambda game: game.id)
            candidates = [
                {
                    'id': game.id,
                    'title': game.title,
                    'cover_url': game.cover_url,
                    'release_year': game.release_year,
                    'genres': game.genres,
                }
                for game in games_for_row
            ]
            if len(candidates) == 1:
                result.update(status='found', reasons=[], game_id=candidates[0]['id'], candidates=candidates)
            elif candidates:
                result.update(status='multiple matches', reasons=[], candidates=candidates)
            else:
                result.update(status='not found', reasons=[], candidates=[])
        preview.append(result)
    counts = {status: sum(row['status'] == status for row in preview)
              for status in ('found', 'multiple matches', 'not found', 'invalid')}
    return preview, counts


def parse_resolutions(value):
    if value in (None, ''):
        return {}
    try:
        resolutions = json.loads(value) if isinstance(value, str) else value
    except (TypeError, ValueError) as error:
        raise CSVImportError('Import selections are invalid. Please preview the file again.') from error
    if not isinstance(resolutions, dict):
        raise CSVImportError('Import selections are invalid. Please preview the file again.')
    try:
        return {int(row): int(game) for row, game in resolutions.items() if game not in (None, '')}
    except (TypeError, ValueError) as error:
        raise CSVImportError('Import selections are invalid. Please preview the file again.') from error


def import_values(row, game):
    return {
        'game': game,
        'platform_id': row['platform_id'],
        'region': row['region'],
        'condition': row['condition'],
        'purchase_price': _decimal_price(row['purchase_price']),
        'notes': row['notes'],
    }
