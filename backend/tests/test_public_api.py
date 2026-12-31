from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from collection.models import Collection, CollectionItem
from games import search
from games.models import Game, Platform
from pricing.services import record_price_check

User = get_user_model()

pytestmark = pytest.mark.django_db

URL = '/api/public/collections/'


def make_user(username, role=User.Role.COLLECTOR, **fields):
    return User.objects.create_user(username, f'{username}@example.com', 'dolgo-geslo-1', role=role, **fields)


def client_for(user=None):
    client = APIClient()
    if user:
        client.force_authenticate(user)
    return client


def names(response):
    return [collection['name'] for collection in response.data['results']]


@pytest.fixture
def owner():
    return make_user('marko')


@pytest.fixture
def collections(owner):
    hidden_by = make_user('ana', User.Role.MODERATOR)
    return {
        'public': Collection.objects.create(user=owner, name='Javna', is_public=True),
        'private': Collection.objects.create(user=owner, name='Zasebna'),
        'hidden': Collection.objects.create(
            user=owner, name='Skrita', is_public=True, is_hidden=True, hidden_by=hidden_by, hidden_at=timezone.now(),
        ),
        'blocked': Collection.objects.create(user=make_user('blokiran', is_active=False), name='Blokirana', is_public=True),
    }


def test_url_names():
    assert reverse('public-collection-list') == URL
    assert reverse('public-collection-detail', args=[4]) == f'{URL}4/'


@pytest.mark.parametrize('viewer', [None, 'collector', 'owner'])
def test_guests_and_collectors_see_only_visible_public_collections(collections, owner, viewer):
    user = {None: None, 'collector': make_user('obiskovalec'), 'owner': owner}[viewer]
    response = client_for(user).get(URL)
    assert response.status_code == 200
    assert names(response) == ['Javna']
    assert response.data['count'] == 1


@pytest.mark.parametrize('role', [User.Role.MODERATOR, User.Role.ADMIN])
def test_moderators_also_see_hidden_public_collections(collections, role):
    response = client_for(make_user('mod', role)).get(URL)
    assert sorted(names(response)) == ['Javna', 'Skrita']
    hidden = next(entry for entry in response.data['results'] if entry['name'] == 'Skrita')
    assert hidden['is_hidden'] is True


def test_list_entry_has_owner_and_item_count(owner):
    ps2 = Platform.objects.create(igdb_id=8, name='PlayStation 2', abbreviation='PS2', is_supported=True)
    game = Game.objects.create(igdb_id=1, title='Okami', synced_at=timezone.now())
    collection = Collection.objects.create(user=owner, name='Javna', is_public=True)
    for _ in range(2):
        CollectionItem.objects.create(collection=collection, game=game, platform=ps2, region='pal', condition='cib')
    [entry] = client_for().get(URL).data['results']
    assert (entry['owner'], entry['item_count']) == ('marko', 2)
    assert (entry['estimated_value'], entry['items_without_price']) == ('0.00', 2)
    assert 'purchase_total' not in entry


def test_newest_first_and_20_per_page(owner):
    for n in range(25):
        Collection.objects.create(user=owner, name=f'Zbirka {n:02}', is_public=True)
    first = client_for().get(URL)
    assert first.data['count'] == 25
    assert names(first)[:2] == ['Zbirka 24', 'Zbirka 23']
    assert len(names(first)) == 20
    second = client_for().get(URL, {'page': 2})
    assert names(second) == [f'Zbirka {n:02}' for n in range(4, -1, -1)]
    assert client_for().get(URL, {'page': 5}).data['results'] == []


@pytest.mark.parametrize('page', ['0', 'abc'])
def test_invalid_page_is_rejected(page):
    assert client_for().get(URL, {'page': page}).status_code == 400


@pytest.fixture
def public_with_item(owner):
    ps2 = Platform.objects.create(igdb_id=8, name='PlayStation 2', abbreviation='PS2', is_supported=True)
    collection = Collection.objects.create(user=owner, name='Javna', is_public=True)
    for title in ['Okami', 'Gran Turismo 4']:
        game = Game.objects.create(igdb_id=abs(hash(title)) % 10**8, title=title, synced_at=timezone.now())
        CollectionItem.objects.create(
            collection=collection, game=game, platform=ps2, region='pal', condition='cib',
            purchase_price=Decimal('12.00'), notes='Skrivna opomba',
        )
    return collection


def test_guest_opens_public_collection_without_prices_or_notes(public_with_item):
    response = client_for().get(f'{URL}{public_with_item.id}/')
    assert response.status_code == 200
    assert (response.data['owner'], response.data['item_count']) == ('marko', 2)
    assert [item['game']['title'] for item in response.data['items']] == ['Gran Turismo 4', 'Okami']
    for item in response.data['items']:
        assert not {'purchase_price', 'notes', 'can_refresh_price', 'price_checks'} & item.keys()
    assert b'Skrivna opomba' not in response.content
    assert b'12.00' not in response.content


def test_public_items_show_estimated_price(public_with_item):
    record_price_check(public_with_item.items.get(game__title='Okami'), '24.00', 10)
    response = client_for().get(f'{URL}{public_with_item.id}/')
    assert [(item['game']['title'], item['estimated_price']) for item in response.data['items']] == [
        ('Gran Turismo 4', None), ('Okami', '24.00'),
    ]
    assert b'12.00' not in response.content


def test_public_collection_value_excludes_purchase_prices_and_counts_missing_estimates(public_with_item):
    okami = public_with_item.items.get(game__title='Okami')
    okami.purchase_price = Decimal('12.00')
    okami.save()
    record_price_check(okami, '24.00', 10)

    data = client_for().get(f'{URL}{public_with_item.id}/').data
    assert (data['estimated_value'], data['items_without_price']) == ('24.00', 1)
    assert 'purchase_total' not in data
    assert b'12.00' not in client_for().get(f'{URL}{public_with_item.id}/').content


def test_collector_compares_game_and_platform_ignoring_region_and_condition(owner):
    other = make_user('ana')
    ps2 = Platform.objects.create(igdb_id=8, name='PlayStation 2', abbreviation='PS2', is_supported=True)
    games = {
        title: Game.objects.create(igdb_id=index, title=title, synced_at=timezone.now())
        for index, title in enumerate(['Gran Turismo 4', 'Okami', 'God of War'], start=100)
    }
    mine = Collection.objects.create(user=owner, name='Mine')
    theirs = Collection.objects.create(user=other, name='Public shelf', is_public=True)
    CollectionItem.objects.create(collection=mine, game=games['Gran Turismo 4'], platform=ps2, region='pal', condition='cib', purchase_price='12.00', notes='private')
    CollectionItem.objects.create(collection=mine, game=games['Gran Turismo 4'], platform=ps2, region='ntsc_u', condition='loose')
    CollectionItem.objects.create(collection=mine, game=games['Okami'], platform=ps2, region='pal', condition='new')
    CollectionItem.objects.create(collection=theirs, game=games['Gran Turismo 4'], platform=ps2, region='ntsc_u', condition='loose', purchase_price='88.00', notes='secret')
    CollectionItem.objects.create(collection=theirs, game=games['God of War'], platform=ps2, region='pal', condition='cib')

    response = client_for(owner).get(f'{URL}{theirs.id}/compare/', {'collection_id': mine.id})

    assert response.status_code == 200
    assert response.data['counts'] == {'in_both': 1, 'only_mine': 1, 'only_theirs': 1}
    assert response.data['in_both'][0]['game']['title'] == 'Gran Turismo 4'
    assert response.data['only_mine'][0]['game']['title'] == 'Okami'
    assert response.data['only_theirs'][0]['game']['title'] == 'God of War'
    assert 'purchase_price' not in response.data['in_both'][0]
    assert 'notes' not in str(response.data)
    assert '88.00' not in str(response.data)


@pytest.mark.parametrize('visibility', ['private', 'hidden'])
def test_private_or_hidden_collection_cannot_be_compared(owner, visibility):
    mine = Collection.objects.create(user=owner, name='Mine')
    other = make_user('ana')
    theirs = Collection.objects.create(
        user=other,
        name='Unavailable',
        is_public=visibility == 'hidden',
        is_hidden=visibility == 'hidden',
    )
    response = client_for(owner).get(f'{URL}{theirs.id}/compare/', {'collection_id': mine.id})
    assert response.status_code == 404
    assert response.data == {'detail': 'Collection not found'}


def test_comparison_requires_authentication_and_an_owned_collection(owner):
    theirs = Collection.objects.create(user=make_user('ana'), name='Public', is_public=True)
    assert client_for().get(f'{URL}{theirs.id}/compare/', {'collection_id': 1}).status_code == 401
    response = client_for(owner).get(f'{URL}{theirs.id}/compare/', {'collection_id': 99999})
    assert response.status_code == 404


def test_collector_cannot_compare_their_public_collection_to_itself(owner):
    collection = Collection.objects.create(user=owner, name='Public', is_public=True)
    response = client_for(owner).get(f'{URL}{collection.id}/compare/', {'collection_id': collection.id})
    assert response.status_code == 404


@pytest.mark.parametrize('name', ['private', 'hidden', 'blocked'])
@pytest.mark.parametrize('viewer', [None, 'collector', 'owner'])
def test_invisible_collections_are_not_found(collections, owner, name, viewer):
    user = {None: None, 'collector': make_user('obiskovalec'), 'owner': owner}[viewer]
    response = client_for(user).get(f"{URL}{collections[name].id}/")
    assert response.status_code == 404
    assert response.data == {'detail': 'Collection not found'}


def test_missing_collection_is_not_found():
    assert client_for().get(f'{URL}99999/').data == {'detail': 'Collection not found'}


def test_moderator_opens_hidden_but_not_private_collection(collections):
    moderator = make_user('mod', User.Role.MODERATOR)
    assert client_for(moderator).get(f"{URL}{collections['hidden'].id}/").status_code == 200
    assert client_for(moderator).get(f"{URL}{collections['private'].id}/").status_code == 404


@pytest.mark.parametrize('method', ['post', 'patch', 'put', 'delete'])
def test_public_collections_cannot_be_changed(collections, owner, method):
    collection = collections['public']
    url = URL if method == 'post' else f'{URL}{collection.id}/'
    response = getattr(client_for(owner), method)(url, {'name': 'Spremenjeno'}, format='json')
    assert response.status_code == 405
    collection.refresh_from_db()
    assert collection.name == 'Javna'


def test_public_endpoints_never_call_igdb(public_with_item, monkeypatch):
    def fail():
        raise AssertionError('Collection endpoints must never call IGDB')
    monkeypatch.setattr(search, 'get_client', fail)
    assert client_for().get(URL).status_code == 200
    assert client_for().get(f'{URL}{public_with_item.id}/').status_code == 200


def test_list_query_count_does_not_grow(owner):
    def queries():
        with CaptureQueriesContext(connection) as context:
            assert client_for().get(URL).status_code == 200
        return len(context)

    Collection.objects.create(user=owner, name='Prva', is_public=True)
    one = queries()
    for n in range(5):
        Collection.objects.create(user=make_user(f'u{n}'), name=f'Zbirka {n}', is_public=True)
    assert queries() == one


@pytest.mark.parametrize('role', [User.Role.MODERATOR, User.Role.ADMIN])
def test_moderators_see_hidden_collection_made_private_by_owner(owner, role):
    hidden_private = Collection.objects.create(
        user=owner, name='Skrita zasebna', is_public=False, is_hidden=True, hidden_at=timezone.now(),
    )
    moderator = make_user('mod', role)
    assert 'Skrita zasebna' in names(client_for(moderator).get(URL))
    assert client_for(moderator).get(f'{URL}{hidden_private.id}/').status_code == 200
    assert client_for().get(f'{URL}{hidden_private.id}/').status_code == 404
    assert client_for(owner).get(f'{URL}{hidden_private.id}/').status_code == 404
