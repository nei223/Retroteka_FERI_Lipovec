from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Count, DecimalField, Q, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import serializers

from games.models import Game, GameRelease, Platform
from pricing.serializers import PriceCheckSerializer
from pricing.services import can_refresh_price, clear_price_checks, price_difference

from .models import Collection, CollectionItem, WishlistItem

DUPLICATE_NAME = 'You already have a collection with this name'
HIDDEN_CANNOT_BE_PUBLIC = 'A collection hidden by a moderator cannot be made public.'
NOT_OWN_COLLECTION = 'Select one of your collections.'
NOT_RELEASED_ON_PLATFORM = 'Select a platform the game was released on.'
UNKNOWN_GAME = 'Select a game from the search results.'
PRICE_FIELDS = ('platform', 'region', 'condition')


def collection_totals(queryset, include_purchase=True):
    totals = {
        'estimated_value': Coalesce(
            Sum('items__estimated_price'), Value(Decimal('0.00')),
            output_field=DecimalField(max_digits=12, decimal_places=2),
        ),
        'items_without_price': Count('items', filter=Q(items__estimated_price__isnull=True)),
    }
    if include_purchase:
        totals['purchase_total'] = Coalesce(
            Sum('items__purchase_price'), Value(Decimal('0.00')),
            output_field=DecimalField(max_digits=12, decimal_places=2),
        )
    return queryset.annotate(**totals)


def required(field):
    message = f'{field} is required'
    return {'required': message, 'null': message, 'blank': message}


class CollectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Collection
        fields = ['id', 'name', 'description', 'is_public', 'is_hidden', 'created_at']
        read_only_fields = ['id', 'is_hidden', 'created_at']

    def validate_name(self, value):
        collections = Collection.objects.filter(user=self.context['request'].user, name__iexact=value)
        if self.instance is not None:
            collections = collections.exclude(pk=self.instance.pk)
        if collections.exists():
            raise serializers.ValidationError(DUPLICATE_NAME)
        return value

    def validate_is_public(self, value):
        collection = self.instance
        if collection is not None and collection.is_hidden and value and not collection.is_public:
            raise serializers.ValidationError(HIDDEN_CANNOT_BE_PUBLIC)
        return value

    def create(self, validated_data):
        try:
            with transaction.atomic():
                return Collection.objects.create(user=self.context['request'].user, **validated_data)
        except IntegrityError:
            raise serializers.ValidationError({'name': [DUPLICATE_NAME]})

    def update(self, instance, validated_data):
        try:
            with transaction.atomic():
                return super().update(instance, validated_data)
        except IntegrityError:
            raise serializers.ValidationError({'name': [DUPLICATE_NAME]})


class CollectionListSerializer(CollectionSerializer):
    item_count = serializers.IntegerField(read_only=True)
    covers = serializers.SerializerMethodField()
    estimated_value = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    purchase_total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    items_without_price = serializers.IntegerField(read_only=True)

    class Meta(CollectionSerializer.Meta):
        fields = CollectionSerializer.Meta.fields + [
            'item_count', 'covers', 'estimated_value', 'purchase_total', 'items_without_price',
        ]

    def get_covers(self, collection):
        return [item.game.cover_url for item in collection.items_by_title[:5]]


class ItemGameSerializer(serializers.ModelSerializer):
    class Meta:
        model = Game
        fields = ['id', 'title', 'cover_url']


class ItemPlatformSerializer(serializers.ModelSerializer):
    class Meta:
        model = Platform
        fields = ['id', 'name', 'abbreviation']


class WishlistItemSerializer(serializers.ModelSerializer):
    game = serializers.PrimaryKeyRelatedField(queryset=Game.objects.all())
    platform = serializers.PrimaryKeyRelatedField(queryset=Platform.objects.filter(is_supported=True))

    class Meta:
        model = WishlistItem
        fields = ['id', 'game', 'platform', 'region', 'condition', 'notes', 'created_at']
        read_only_fields = ['id', 'created_at']
        extra_kwargs = {'notes': {'max_length': 1000}}

    def validate(self, attrs):
        game = attrs['game']
        platform = attrs['platform']
        user = self.context['request'].user
        if not GameRelease.objects.filter(game=game, platform=platform, platform__is_supported=True).exists():
            raise serializers.ValidationError({'platform': ['Select a platform the game was released on.']})
        if WishlistItem.objects.filter(user=user, game=game, platform=platform).exists():
            raise serializers.ValidationError({'detail': ['This game and platform are already on your wishlist.']})
        return attrs

    def create(self, validated_data):
        return WishlistItem.objects.create(user=self.context['request'].user, **validated_data)

    def to_representation(self, item):
        return {
            'id': item.id,
            'game': ItemGameSerializer(item.game).data,
            'platform': ItemPlatformSerializer(item.platform).data,
            'region': item.region,
            'region_label': item.get_region_display() if item.region else '',
            'condition': item.condition,
            'condition_label': item.get_condition_display() if item.condition else '',
            'notes': item.notes,
            'created_at': item.created_at,
        }


class ComparisonItemSerializer(serializers.ModelSerializer):
    game = ItemGameSerializer(read_only=True)
    platform = ItemPlatformSerializer(read_only=True)

    class Meta:
        model = CollectionItem
        fields = ['game', 'platform']


class CollectionItemSerializer(serializers.ModelSerializer):
    game = ItemGameSerializer(read_only=True)
    platform = ItemPlatformSerializer(read_only=True)
    region_label = serializers.CharField(source='get_region_display', read_only=True)
    condition_label = serializers.CharField(source='get_condition_display', read_only=True)

    class Meta:
        model = CollectionItem
        fields = [
            'id', 'game', 'platform', 'region', 'region_label', 'condition', 'condition_label', 'purchase_price',
            'estimated_price',
        ]


class CollectionDetailSerializer(CollectionSerializer):
    item_count = serializers.IntegerField(read_only=True)
    items = CollectionItemSerializer(source='items_by_title', many=True, read_only=True)
    estimated_value = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    purchase_total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    items_without_price = serializers.IntegerField(read_only=True)

    class Meta(CollectionSerializer.Meta):
        fields = CollectionSerializer.Meta.fields + [
            'item_count', 'items', 'estimated_value', 'purchase_total', 'items_without_price',
        ]


class ItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = CollectionItem
        fields = [
            'id', 'collection', 'game', 'platform', 'region', 'condition', 'purchase_price', 'notes',
            'estimated_price', 'price_checked_at', 'created_at',
        ]
        read_only_fields = ['id', 'estimated_price', 'price_checked_at', 'created_at']
        extra_kwargs = {
            'collection': {'error_messages': {
                **required('Collection'), 'does_not_exist': NOT_OWN_COLLECTION, 'incorrect_type': NOT_OWN_COLLECTION,
            }},
            'game': {'error_messages': {
                **required('Game'), 'does_not_exist': UNKNOWN_GAME, 'incorrect_type': UNKNOWN_GAME,
            }},
            'platform': {'error_messages': {
                **required('Platform'),
                'does_not_exist': NOT_RELEASED_ON_PLATFORM,
                'incorrect_type': NOT_RELEASED_ON_PLATFORM,
            }},
            'region': {'allow_blank': True, 'error_messages': required('Region')},
            'condition': {'allow_blank': True, 'error_messages': required('Condition')},
            'notes': {'max_length': 1000},
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance is not None:
            self.fields['game'].read_only = True

    def validate_collection(self, collection):
        if collection.user_id != self.context['request'].user.id:
            raise serializers.ValidationError(NOT_OWN_COLLECTION)
        return collection

    def validate_region(self, value):
        if not value:
            raise serializers.ValidationError(required('Region')['required'])
        return value

    def validate_condition(self, value):
        if not value:
            raise serializers.ValidationError(required('Condition')['required'])
        return value

    def validate(self, attrs):
        game = attrs.get('game', getattr(self.instance, 'game', None))
        platform = attrs.get('platform', getattr(self.instance, 'platform', None))
        if not GameRelease.objects.filter(game=game, platform=platform, platform__is_supported=True).exists():
            raise serializers.ValidationError({'platform': [NOT_RELEASED_ON_PLATFORM]})
        return attrs

    def update(self, item, validated_data):
        changes_edition = any(
            field in validated_data and validated_data[field] != getattr(item, field) for field in PRICE_FIELDS
        )
        with transaction.atomic():
            item = super().update(item, validated_data)
            if changes_edition:
                clear_price_checks(item)
        self.changed_edition = changes_edition
        return item

    def to_representation(self, item):
        data = CollectionItemSerializer(item).data
        data.update({
            'collection': item.collection_id,
            'notes': item.notes,
            'estimated_price': None if item.estimated_price is None else str(item.estimated_price),
            'price_checked_at': item.price_checked_at,
            'created_at': item.created_at,
        })
        return data


class ItemDetailSerializer(ItemSerializer):
    def to_representation(self, item):
        data = super().to_representation(item)
        game = item.game
        releases = game.releases.filter(platform__is_supported=True).select_related('platform').order_by(
            'platform__generation', 'platform__name',
        )
        checks = list(item.price_checks.all())
        difference, percent = price_difference(item.estimated_price, item.purchase_price)
        data.update({
            'price_checks': PriceCheckSerializer(checks, many=True).data,
            'listing_count': checks[0].listing_count if checks else None,
            'price_difference': None if difference is None else str(difference),
            'price_difference_percent': percent,
            'can_refresh_price': can_refresh_price(item),
        })
        data['game'].update({
            'release_year': game.release_year,
            'genres': game.genres,
            'summary': game.summary,
            'platforms': [
                {
                    'id': release.platform.id,
                    'name': release.platform.name,
                    'abbreviation': release.platform.abbreviation,
                    'release_year': release.release_year,
                }
                for release in releases
            ],
        })
        return data


class PublicItemSerializer(serializers.ModelSerializer):
    game = ItemGameSerializer(read_only=True)
    platform = ItemPlatformSerializer(read_only=True)
    region_label = serializers.CharField(source='get_region_display', read_only=True)
    condition_label = serializers.CharField(source='get_condition_display', read_only=True)

    class Meta:
        model = CollectionItem
        fields = ['id', 'game', 'platform', 'region', 'region_label', 'condition', 'condition_label', 'estimated_price']
        read_only_fields = fields


class PublicCollectionSerializer(serializers.ModelSerializer):
    owner = serializers.CharField(source='user.username', read_only=True)
    item_count = serializers.IntegerField(read_only=True)
    estimated_value = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    items_without_price = serializers.IntegerField(read_only=True)

    class Meta:
        model = Collection
        fields = [
            'id', 'name', 'description', 'owner', 'item_count', 'estimated_value', 'items_without_price',
            'is_hidden', 'created_at',
        ]
        read_only_fields = fields


class PublicCollectionDetailSerializer(PublicCollectionSerializer):
    items = PublicItemSerializer(source='items_by_title', many=True, read_only=True)

    class Meta(PublicCollectionSerializer.Meta):
        fields = PublicCollectionSerializer.Meta.fields + ['items']
        read_only_fields = fields
