from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from django.urls import reverse
from rest_framework.test import APIClient

from collection import views
from collection.csv_export import render_collection_csv
from collection.models import Collection, CollectionItem
from games.models import Game, GameRelease, Platform

pytestmark = pytest.mark.django_db

User = get_user_model()
HEADERS = 'title,platform,region,condition,purchase_price,notes'


@pytest.fixture(autouse=True)
def prevent_external_price_requests(monkeypatch):
    monkeypatch.setattr(views, 'fetch_price', lambda item: None)


@pytest.fixture
def owner():
    return User.objects.create_user('collector', 'collector@example.com', 'dolgo-geslo-1')


@pytest.fixture
def collection(owner):
    return Collection.objects.create(user=owner, name='Main shelf')


@pytest.fixture
def ps2():
    return Platform.objects.create(igdb_id=8, name='PlayStation 2', abbreviation='PS2', is_supported=True)


def make_game(title, platform, igdb_id):
    game = Game.objects.create(igdb_id=igdb_id, title=title, synced_at=timezone.now())
    GameRelease.objects.create(game=game, platform=platform)
    return game


def csv_file(text, name='games.csv'):
    return SimpleUploadedFile(name, text.encode('utf-8'), content_type='text/csv')


def post_file(client, url, text, **extra):
    return client.post(url, {'file': csv_file(text), **extra}, format='multipart')


def client_for(user=None):
    client = APIClient()
    if user is not None:
        client.force_authenticate(user)
    return client


def preview_url(collection):
    return reverse('collection-csv-import-preview', args=[collection.id])


def import_url(collection):
    return reverse('collection-csv-import', args=[collection.id])


def test_template_downloads_canonical_six_headers():
    user = User.objects.create_user('template', 'template@example.com', 'long-password')
    response = client_for(user).get(
        reverse('collection-csv-import-template'),
    )
    assert response.status_code == 200
    assert response['Content-Disposition'] == 'attachment; filename="collection-import-template.csv"'
    assert response.content.startswith(b'\xef\xbb\xbf')
    assert response.content.decode('utf-8-sig') == (
        'title,platform,region,condition,purchase_price,notes\r\n'
    )


def test_preview_accepts_utf8_bom_semicolon_and_optional_estimated_price(owner, collection, ps2):
    game = make_game('Čarobni naslov', ps2, 801)
    text = '\ufefftitle;platform;region;condition;purchase_price;notes;estimated_price\r\n'
    text += 'Čarobni naslov;PS2;pal;cib;12,50;Opomba;999.99\r\n'
    response = post_file(client_for(owner), preview_url(collection), text)
    assert response.status_code == 200
    assert response.data['counts'] == {'found': 1, 'multiple matches': 0, 'not found': 0, 'invalid': 0}
    assert response.data['rows'][0]['game_id'] == game.id
    assert response.data['rows'][0]['purchase_price'] == '12,50'
    assert response.data['rows'][0]['notes'] == 'Opomba'
    assert not CollectionItem.objects.exists()


def test_preview_reports_each_invalid_row_without_affecting_valid_rows(owner, collection, ps2):
    game = make_game('Gran Turismo 4', ps2, 802)
    text = f'{HEADERS}\r\n'
    text += 'Gran Turismo 4,PS2,pal,cib,12.00,Valid\r\n'
    text += 'Unknown,PS5,pal,excellent,,Bad row\r\n'
    response = post_file(client_for(owner), preview_url(collection), text)
    assert response.status_code == 200
    assert [row['status'] for row in response.data['rows']] == ['found', 'invalid']
    assert any('Unsupported platform "PS5"' in reason for reason in response.data['rows'][1]['reasons'])
    assert any('Unsupported condition "excellent"' in reason for reason in response.data['rows'][1]['reasons'])
    assert response.data['rows'][0]['game_id'] == game.id
    assert response.data['counts'] == {'found': 1, 'multiple matches': 0, 'not found': 0, 'invalid': 1}
    assert not CollectionItem.objects.exists()


@pytest.mark.parametrize(('name', 'content', 'reason'), [
    ('games.txt', b'title', 'CSV file'),
    ('games.csv', b'\xff\xfe', 'UTF-8'),
    ('games.csv', (HEADERS + ',unexpected\n').encode(), 'headers'),
])
def test_preview_rejects_bad_file_types_encoding_and_headers(owner, collection, name, content, reason):
    uploaded = SimpleUploadedFile(name, content)
    response = client_for(owner).post(preview_url(collection), {'file': uploaded}, format='multipart')
    assert response.status_code == 400
    assert reason in response.data['file'][0]


def test_preview_rejects_files_over_two_megabytes(owner, collection):
    content = (HEADERS + '\n').encode() + b'x' * (2 * 1024 * 1024)
    response = client_for(owner).post(
        preview_url(collection),
        {'file': SimpleUploadedFile('large.csv', content)},
        format='multipart',
    )
    assert response.status_code == 400
    assert '2 MB' in response.data['file'][0]


def test_preview_requires_owner_and_hides_other_users_collection(collection):
    assert client_for().post(preview_url(collection), {'file': csv_file(HEADERS)}, format='multipart').status_code == 401
    other = User.objects.create_user('other', password='long-password')
    response = post_file(client_for(other), preview_url(collection), HEADERS + '\n')
    assert response.status_code == 404


def test_import_saves_duplicates_only_after_confirmation_and_ignores_estimated_price(
    owner, collection, ps2, monkeypatch,
):
    game = make_game('Gran Turismo 4', ps2, 803)
    fetched = []
    monkeypatch.setattr(views, 'fetch_price', lambda item: fetched.append(item.id))
    csv_text = 'title,platform,region,condition,purchase_price,notes,estimated_price\r\n'
    csv_text += 'Gran Turismo 4,PS2,pal,cib,12.50,First,999.99\r\n'
    csv_text += 'Gran Turismo 4,PlayStation 2,ntsc_u,loose,,Second,888.88\r\n'
    client = client_for(owner)

    preview = post_file(client, preview_url(collection), csv_text)
    assert preview.status_code == 200
    assert not CollectionItem.objects.exists()
    assert not fetched

    response = post_file(client, import_url(collection), csv_text, resolutions='{}')
    assert response.status_code == 200
    assert response.data == {'imported': 2, 'skipped': 0}
    items = list(CollectionItem.objects.order_by('id'))
    assert len(items) == 2
    assert [item.game_id for item in items] == [game.id, game.id]
    assert [item.purchase_price for item in items] == [Decimal('12.50'), None]
    assert [item.estimated_price for item in items] == [None, None]
    assert [item.notes for item in items] == ['First', 'Second']
    assert fetched == [item.id for item in items]


def test_import_skips_invalid_row_and_imports_other_rows(owner, collection, ps2):
    make_game('Gran Turismo 4', ps2, 804)
    text = f'{HEADERS}\r\nGran Turismo 4,PS2,pal,cib,5.00,Valid\r\nWrong,PS5,pal,cib,,Invalid\r\n'
    response = post_file(client_for(owner), import_url(collection), text, resolutions='{}')
    assert response.status_code == 200
    assert response.data == {'imported': 1, 'skipped': 1}
    assert CollectionItem.objects.filter(collection=collection).count() == 1


def test_multiple_matches_require_a_candidate_selection(owner, collection, ps2):
    first = make_game('Same title', ps2, 805)
    second = make_game('Same title', ps2, 806)
    text = f'{HEADERS}\nSame title,PS2,pal,cib,,\n'
    client = client_for(owner)
    preview = post_file(client, preview_url(collection), text)
    assert preview.data['rows'][0]['status'] == 'multiple matches'
    assert {candidate['id'] for candidate in preview.data['rows'][0]['candidates']} == {first.id, second.id}
    assert post_file(client, import_url(collection), text, resolutions='{}').data == {'imported': 0, 'skipped': 1}

    response = post_file(client, import_url(collection), text, resolutions=f'{{"2": {second.id}}}')
    assert response.data == {'imported': 1, 'skipped': 0}
    assert CollectionItem.objects.get().game_id == second.id


def test_not_found_can_be_manually_resolved_by_game_id(owner, collection, ps2):
    chosen = make_game('Different title', ps2, 807)
    text = f'{HEADERS}\nMisspelled title,PS2,pal,cib,,\n'
    response = post_file(client_for(owner), import_url(collection), text, resolutions=f'{{"2": {chosen.id}}}')
    assert response.data == {'imported': 1, 'skipped': 0}
    assert CollectionItem.objects.get().game_id == chosen.id


def test_import_reverses_export_formula_protection_and_keeps_price_null(owner, collection, ps2):
    game = make_game('Gran Turismo 4', ps2, 808)
    item = CollectionItem.objects.create(
        collection=collection, game=game, platform=ps2, region='pal', condition='cib',
        notes='=SUM(1,2)', purchase_price=None, estimated_price=Decimal('45.50'),
    )
    exported = render_collection_csv([item]).decode('utf-8-sig')
    response = post_file(client_for(owner), import_url(collection), exported, resolutions='{}')
    assert response.data == {'imported': 1, 'skipped': 0}
    imported = CollectionItem.objects.exclude(pk=item.pk).get()
    assert imported.notes == '=SUM(1,2)'
    assert imported.purchase_price is None
    assert imported.estimated_price is None
    assert not imported.price_checks.exists()


def test_export_with_estimated_price_is_not_marked_invalid(owner, collection, ps2):
    make_game('Title', ps2, 809)
    response = post_file(
        client_for(owner), preview_url(collection),
        'title,platform,region,condition,purchase_price,notes,estimated_price\nTitle,PS2,pal,cib,,,-1\n',
    )
    assert response.status_code == 200
    assert response.data['rows'][0]['status'] == 'found'
    assert response.data['rows'][0]['purchase_price'] == ''


def test_import_guest_and_non_owner_are_rejected_without_writes(collection):
    text = f'{HEADERS}\n'
    assert client_for().post(import_url(collection), {'file': csv_file(text)}, format='multipart').status_code == 401
    other = User.objects.create_user('intruder', password='long-password')
    response = post_file(client_for(other), import_url(collection), text, resolutions='{}')
    assert response.status_code == 404
    assert not CollectionItem.objects.exists()
