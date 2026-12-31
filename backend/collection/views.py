from django.db import transaction
from django.db.models import Count, Prefetch, Q
from django.http import Http404, HttpResponse
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from pricing.services import can_refresh_price, fetch_price
from games.models import GameRelease

from .csv_export import collection_csv_filename, render_collection_csv
from .csv_import import CSVImportError, csv_template, import_values, parse_resolutions, parse_upload, prepare_preview
from .models import Collection, CollectionItem, WishlistItem
from .permissions import MODERATION_ROLES, CanHideCollection, CanUnhideCollection, IsCollectionOwner, IsItemOwner
from .serializers import (
    CollectionDetailSerializer,
    CollectionListSerializer,
    CollectionSerializer,
    ComparisonItemSerializer,
    ItemDetailSerializer,
    ItemSerializer,
    PublicCollectionDetailSerializer,
    PublicCollectionSerializer,
    WishlistItemSerializer,
    collection_totals,
)

PUBLIC_PAGE_SIZE = 20


class CollectionViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsCollectionOwner]
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']

    def get_queryset(self):
        collections = Collection.objects.filter(user=self.request.user)
        if self.action in ('list', 'retrieve', 'export_csv'):
            items = CollectionItem.objects.select_related('game', 'platform').order_by('game__title', 'id')
            if self.action in ('list', 'retrieve'):
                collections = collection_totals(collections.annotate(item_count=Count('items')))
            collections = collections.prefetch_related(Prefetch('items', queryset=items, to_attr='items_by_title'))
        return collections.order_by('created_at', 'id')

    def get_serializer_class(self):
        if self.action == 'list':
            return CollectionListSerializer
        if self.action == 'retrieve':
            return CollectionDetailSerializer
        return CollectionSerializer

    @action(detail=True, methods=['get'], url_path='export-csv')
    def export_csv(self, request, pk=None):
        collection = self.get_object()
        response = HttpResponse(
            render_collection_csv(collection.items_by_title),
            content_type='text/csv; charset=utf-8',
        )
        response['Content-Disposition'] = (
            f'attachment; filename="{collection_csv_filename(collection.name)}"'
        )
        return response

    @action(detail=False, methods=['get'], url_path='csv-import-template')
    def csv_import_template(self, request):
        response = HttpResponse(csv_template(), content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = 'attachment; filename="collection-import-template.csv"'
        return response

    @action(detail=True, methods=['post'], url_path='csv-import-preview')
    def csv_import_preview(self, request, pk=None):
        collection = self.get_object()
        try:
            rows, counts = prepare_preview(parse_upload(request.FILES.get('file')))
        except CSVImportError as error:
            raise ValidationError({'file': [str(error)]}) from error
        return Response({'collection': collection.id, 'rows': rows, 'counts': counts})

    @action(detail=True, methods=['post'], url_path='csv-import')
    def csv_import(self, request, pk=None):
        collection = self.get_object()
        try:
            source_rows = parse_upload(request.FILES.get('file'))
            rows, _ = prepare_preview(source_rows)
            resolutions = parse_resolutions(request.data.get('resolutions'))
        except CSVImportError as error:
            raise ValidationError({'file': [str(error)]}) from error

        selected_rows = []
        for row in rows:
            if row['status'] == 'invalid':
                continue
            selected_id = row.get('game_id')
            if row['status'] == 'multiple matches':
                selected_id = resolutions.get(row['row_number'])
                candidate_ids = {game['id'] for game in row['candidates']}
                if selected_id not in candidate_ids:
                    selected_id = None
            elif row['status'] == 'not found':
                selected_id = resolutions.get(row['row_number'])
            if selected_id is None:
                continue
            selected_rows.append((row, selected_id))

        selected_game_ids = {game_id for _, game_id in selected_rows}
        selected_platform_ids = {row['platform_id'] for row, _ in selected_rows}
        releases = GameRelease.objects.filter(
            game_id__in=selected_game_ids,
            platform_id__in=selected_platform_ids,
            platform__is_supported=True,
        ).select_related('game')
        games_by_release = {(release.game_id, release.platform_id): release.game for release in releases}
        games_to_import = [
            (row, games_by_release[(game_id, row['platform_id'])])
            for row, game_id in selected_rows
            if (game_id, row['platform_id']) in games_by_release
        ]

        with transaction.atomic():
            items = []
            for row, game in games_to_import:
                values = import_values(row, game)
                items.append(CollectionItem(collection=collection, **values))
            CollectionItem.objects.bulk_create(items)
        for item in items:
            fetch_price(item)
        imported = len(games_to_import)
        return Response({'imported': imported, 'skipped': len(rows) - imported})


class ItemViewSet(
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsItemOwner]
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']

    def get_queryset(self):
        return CollectionItem.objects.filter(collection__user=self.request.user).select_related('game', 'platform')

    def get_serializer_class(self):
        if self.action in ('retrieve', 'partial_update', 'refresh_price'):
            return ItemDetailSerializer
        return ItemSerializer

    def perform_create(self, serializer):
        fetch_price(serializer.save())

    def perform_update(self, serializer):
        item = serializer.save()
        if serializer.changed_edition:
            fetch_price(item)

    @action(detail=True, methods=['post'], url_path='refresh-price')
    def refresh_price(self, request, pk=None):
        item = self.get_object()
        if not can_refresh_price(item):
            return Response({'detail': 'Available again tomorrow'}, status=status.HTTP_429_TOO_MANY_REQUESTS)
        if fetch_price(item) is None:
            return Response(
                {'detail': 'The price cannot be refreshed right now'}, status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response(self.get_serializer(item).data)


class WishlistItemViewSet(
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    mixins.ListModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsAuthenticated]
    serializer_class = WishlistItemSerializer
    http_method_names = ['get', 'post', 'delete', 'head', 'options']

    def get_queryset(self):
        return WishlistItem.objects.filter(user=self.request.user).select_related('game', 'platform')


class PublicPageSerializer(serializers.Serializer):
    page = serializers.IntegerField(min_value=1, default=1)


class CompareCollectionSerializer(serializers.Serializer):
    collection_id = serializers.IntegerField(min_value=1)


class PublicCollectionViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [AllowAny]

    def get_queryset(self):
        user = self.request.user
        collections = Collection.objects.filter(user__is_active=True)
        if user.is_authenticated and user.role in MODERATION_ROLES:
            collections = collections.filter(Q(is_public=True) | Q(is_hidden=True))
        else:
            collections = collections.filter(is_public=True, is_hidden=False)
        collections = collection_totals(
            collections.select_related('user').annotate(item_count=Count('items')),
            include_purchase=False,
        )
        if self.action == 'retrieve':
            items = CollectionItem.objects.select_related('game', 'platform').order_by('game__title', 'id')
            collections = collections.prefetch_related(Prefetch('items', queryset=items, to_attr='items_by_title'))
        return collections.order_by('-created_at', '-id')

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return PublicCollectionDetailSerializer
        return PublicCollectionSerializer

    def get_object(self):
        try:
            return super().get_object()
        except Http404:
            raise NotFound('Collection not found')

    def list(self, request):
        params = PublicPageSerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        page = params.validated_data['page']
        collections = self.get_queryset()
        offset = (page - 1) * PUBLIC_PAGE_SIZE
        return Response({
            'count': collections.count(),
            'page': page,
            'results': self.get_serializer(collections[offset:offset + PUBLIC_PAGE_SIZE], many=True).data,
        })

    @action(detail=True, methods=['get'], permission_classes=[IsAuthenticated])
    def compare(self, request, pk=None):
        params = CompareCollectionSerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        theirs = Collection.objects.filter(
            pk=pk, user__is_active=True, is_public=True, is_hidden=False,
        ).select_related('user').first()
        if theirs is None or theirs.user_id == request.user.id:
            raise NotFound('Collection not found')
        mine = Collection.objects.filter(pk=params.validated_data['collection_id'], user=request.user).first()
        if mine is None:
            raise NotFound('Collection not found')

        mine_items = {
            (item.game_id, item.platform_id): item
            for item in CollectionItem.objects.filter(collection=mine).select_related('game', 'platform')
        }
        their_items = {
            (item.game_id, item.platform_id): item
            for item in CollectionItem.objects.filter(collection=theirs).select_related('game', 'platform')
        }
        common_keys = mine_items.keys() & their_items.keys()
        only_mine_keys = mine_items.keys() - their_items.keys()
        only_theirs_keys = their_items.keys() - mine_items.keys()

        def serialize(items, keys):
            ordered = sorted(keys, key=lambda key: (items[key].game.title.casefold(), items[key].platform.name.casefold()))
            return ComparisonItemSerializer([items[key] for key in ordered], many=True).data

        in_both = serialize(mine_items, common_keys)
        only_mine = serialize(mine_items, only_mine_keys)
        only_theirs = serialize(their_items, only_theirs_keys)
        return Response({
            'mine': {'id': mine.id, 'name': mine.name},
            'theirs': {'id': theirs.id, 'name': theirs.name, 'owner': theirs.user.username},
            'in_both': in_both,
            'only_mine': only_mine,
            'only_theirs': only_theirs,
            'counts': {
                'in_both': len(in_both),
                'only_mine': len(only_mine),
                'only_theirs': len(only_theirs),
            },
        })

    @action(detail=True, methods=['post'], permission_classes=[CanHideCollection])
    def hide(self, request, pk=None):
        collection = self.get_object()
        if collection.is_hidden:
            raise ValidationError({'detail': 'This collection is already hidden.'})
        collection.is_hidden = True
        collection.hidden_by = request.user
        collection.hidden_at = timezone.now()
        collection.save(update_fields=['is_hidden', 'hidden_by', 'hidden_at'])
        return Response(PublicCollectionSerializer(collection).data)

    @action(detail=True, methods=['post'], permission_classes=[CanUnhideCollection])
    def unhide(self, request, pk=None):
        collection = self.get_object()
        if not collection.is_hidden:
            raise ValidationError({'detail': 'This collection is not hidden.'})
        collection.is_hidden = False
        collection.hidden_by = None
        collection.hidden_at = None
        collection.save(update_fields=['is_hidden', 'hidden_by', 'hidden_at'])
        return Response(PublicCollectionSerializer(collection).data)
