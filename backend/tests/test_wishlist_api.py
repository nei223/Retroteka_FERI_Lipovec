import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from collection.models import WishlistItem
from games.models import Game, GameRelease, Platform

pytestmark = pytest.mark.django_db


def make_user(username):
    return get_user_model().objects.create_user(username, f'{username}@example.com', 'dolgo-geslo-1')


def client_for(user=None):
    client = APIClient()
    if user:
        client.force_authenticate(user)
    return client


@pytest.fixture
def release():
    platform = Platform.objects.create(igdb_id=8, name='PlayStation 2', abbreviation='PS2', is_supported=True)
    game = Game.objects.create(igdb_id=1, title='Okami', cover_url='https://images.example/okami.jpg', synced_at=timezone.now())
    GameRelease.objects.create(game=game, platform=platform)
    return game, platform


def test_new_collector_has_an_empty_wishlist(release):
    game, platform = release
    user = make_user('ana')
    response = client_for(user).get(reverse('wishlist-list'))
    assert response.status_code == 200
    assert response.data == []
    assert not WishlistItem.objects.filter(user=user, game=game, platform=platform).exists()


def test_owner_adds_wishlist_item_with_optional_details(release):
    game, platform = release
    user = make_user('ana')
    response = client_for(user).post(reverse('wishlist-list'), {
        'game': game.id, 'platform': platform.id, 'region': 'pal', 'condition': 'cib', 'notes': 'Complete copy',
    }, format='json')
    assert response.status_code == 201
    assert response.data['game']['title'] == 'Okami'
    assert response.data['platform']['abbreviation'] == 'PS2'
    assert (response.data['region'], response.data['condition'], response.data['notes']) == ('pal', 'cib', 'Complete copy')
    assert WishlistItem.objects.get().user == user


def test_region_condition_and_notes_are_optional(release):
    game, platform = release
    response = client_for(make_user('ana')).post(
        reverse('wishlist-list'), {'game': game.id, 'platform': platform.id}, format='json',
    )
    assert response.status_code == 201
    assert (response.data['region'], response.data['condition'], response.data['notes']) == ('', '', '')


def test_duplicate_game_and_platform_is_rejected(release):
    game, platform = release
    user = make_user('ana')
    client = client_for(user)
    payload = {'game': game.id, 'platform': platform.id}
    assert client.post(reverse('wishlist-list'), payload, format='json').status_code == 201
    response = client.post(reverse('wishlist-list'), payload, format='json')
    assert response.status_code == 400
    assert WishlistItem.objects.count() == 1


def test_game_must_have_a_supported_release_on_selected_platform(release):
    game, _ = release
    unsupported = Platform.objects.create(igdb_id=167, name='PlayStation 5', is_supported=False)
    response = client_for(make_user('ana')).post(
        reverse('wishlist-list'), {'game': game.id, 'platform': unsupported.id}, format='json',
    )
    assert response.status_code == 400
    assert 'platform' in response.data


def test_wishlist_is_private_and_item_removal_is_owner_scoped(release):
    game, platform = release
    owner = make_user('ana')
    other = make_user('marko')
    item = WishlistItem.objects.create(user=owner, game=game, platform=platform)
    assert client_for(other).get(reverse('wishlist-list')).data == []
    assert client_for(other).delete(reverse('wishlist-detail', args=[item.id])).status_code == 404
    assert client_for(owner).delete(reverse('wishlist-detail', args=[item.id])).status_code == 204
    assert not WishlistItem.objects.exists()


def test_guest_cannot_read_or_change_wishlist(release):
    game, platform = release
    guest = client_for()
    assert guest.get(reverse('wishlist-list')).status_code == 401
    assert guest.post(reverse('wishlist-list'), {'game': game.id, 'platform': platform.id}, format='json').status_code == 401
