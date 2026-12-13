<script setup>
import { computed, ref, watch } from 'vue';
import { formatNumber, getLocale, t } from '../../../i18n/index.js';
import { recordMatches } from '../../../data/entityContext.js';
import { countryName } from '../../../data/wikidataCities.js';
import { COUNTRY_CENTRES } from '../../../data/homeCountries.js';
import { CCTV_FOCUS_REQUEST_EVENT } from '../../../cctvFocusRequest.js';
import { CONTEXT_SHOW_VIEW_EVENT } from '../../contextEvents.js';
import { placeIdentity } from '../../placeCard.js';
import {
  cameraIdsInView,
  cameraViewAvailable,
  countryCameraRows,
  CAMERA_WALL_REGIONS,
} from '../../cameraWallModel.js';
import { useCameraCountriesStore } from '../../stores/cameraCountries.js';
import { useEntityCardStore } from '../../stores/entityCard.js';
import UiButton from '../../kit/UiButton.vue';
import UiCheckbox from '../../kit/UiCheckbox.vue';
import UiCloseButton from '../../kit/UiCloseButton.vue';
import UiDialog from '../../kit/UiDialog.vue';
import UiIcon from '../../kit/UiIcon.vue';
import UiSearchField from '../../kit/UiSearchField.vue';

const props = defineProps({
  open: { type: Boolean, default: false },
});
const emit = defineEmits(['close']);
const cards = useEntityCardStore();
const countryIndex = useCameraCountriesStore();
const search = ref('');
const region = ref('all');
const nearView = ref(false);
const videoOnly = ref(false);
const status = ref('');

const layer = computed(() => {
  void cards.layerRevision;
  return cards.liveLayers().find((row) => row.id === 'cctv');
});
const catalogLoading = computed(() => Boolean(layer.value?.stats?.loading));
const catalogKey = computed(() => {
  void cards.layerRevision;
  if (!layer.value) return null;
  const stats = layer.value.stats;
  return `${cards.managerVersion}:${stats?.count ?? ''}:${stats?.lastUpdate ?? ''}:${stats?.recordsRevision ?? ''}:${catalogLoading.value}`;
});
const cctv = () => cards.layerModule('cctv');
const catalog = computed((previous) => {
  if (catalogKey.value === null) return { items: [], failed: false };
  const module = cctv();
  if (catalogLoading.value && previous?.module === module && previous.items.length)
    return previous;
  try {
    const source = module?.getInspectorContextPoints?.();
    const items = source ? [...source.points] : module?.getAnalystRecords?.() ?? [];
    return { module, items, failed: false };
  } catch {
    return { module, items: [], failed: true };
  }
});
watch(
  [catalogKey, () => props.open],
  async ([key, open]) => {
    if (key !== null && open && !catalogLoading.value)
      await countryIndex.classify(catalog.value.items);
  },
  { immediate: true, flush: 'post' },
);

const countryData = computed(() => countryIndex.data);
const where = computed(() => cards.settledView);
const canScopeNear = computed(
  () => !cards.scopeTier?.globe && cameraViewAvailable(where.value),
);
watch(canScopeNear, (available) => {
  if (!available) nearView.value = false;
});
const inViewIds = computed(() =>
  nearView.value && canScopeNear.value
    ? cameraIdsInView(countryData.value.cameras, where.value)
    : null,
);
const localizedCountry = (country) =>
  countryName(country.code, getLocale()) || country.name;
const rows = computed(() =>
  countryCameraRows({
    countries: countryData.value.countries,
    cameras: countryData.value.cameras,
    byCamera: countryData.value.byCamera,
    region: region.value,
    inViewIds: inViewIds.value,
    videoOnly: videoOnly.value,
    search: search.value,
    locale: getLocale(),
    countryLabel: localizedCountry,
    cameraMatches: (camera, needle) =>
      recordMatches(camera, needle, t('Cameras'), 'cctv'),
  }),
);
const catalogState = computed(() => {
  if (catalog.value.items.length) return 'ready';
  const stats = layer.value?.stats;
  if (
    catalog.value.failed ||
    stats?.sourceUnavailable ||
    stats?.status === 'unavailable' ||
    stats?.error ||
    stats?.managerRefreshError
  )
    return 'failed';
  return stats?.loading ? 'loading' : 'ready';
});
const hasCountrySnapshot = computed(
  () => countryData.value.state === 'ready' && countryData.value.countries.length > 0,
);
const initialLoading = computed(
  () =>
    !hasCountrySnapshot.value &&
    (countryData.value.state === 'loading' || catalogState.value === 'loading'),
);
const initialFailure = computed(
  () =>
    !hasCountrySnapshot.value &&
    (countryData.value.state === 'failed' || catalogState.value === 'failed'),
);
const regionLabel = (item) =>
  ({
    all: t('All'),
    africa: t('Africa'),
    europe: t('Europe'),
    asia: t('Asia'),
    oceania: t('Oceania'),
    americas: t('Americas'),
  })[item.id];
const emptyText = (row) => {
  if (row.state === 'no-feeds')
    return t('No cameras located in {country} in connected sources.', {
      country: row.label,
    });
  if (row.state === 'outside-view')
    return t('No cameras in this view for {country}.', { country: row.label });
  if (row.state === 'no-video') return t('No live video feeds');
  if (row.state === 'no-matches') return t('No cameras match this search.');
  return '';
};

function close() {
  emit('close');
}

function openCameraList() {
  globalThis.dispatchEvent?.(
    new CustomEvent(CONTEXT_SHOW_VIEW_EVENT, {
      detail: { inspect: true, overview: true, reveal: true },
    }),
  );
  close();
}

function watchCamera(row) {
  const camera = row.cameras.find((item) =>
    catalog.value.items.some((current) => String(current.id) === String(item.id)),
  );
  if (!camera) return;
  const cameraId = String(camera.id);
  const opened = cards.open(
    {
      layerId: 'cctv',
      id: cameraId,
      label: camera.name,
      lat: camera.lat,
      lon: camera.lon,
    },
    { follow: false },
  );
  if (!opened) {
    status.value = t('Country filter is unavailable.');
    return;
  }
  globalThis.dispatchEvent?.(
    new CustomEvent(CCTV_FOCUS_REQUEST_EVENT, { detail: { cameraId } }),
  );
  close();
}

function flyToCountry(row) {
  const centre = COUNTRY_CENTRES[row.country.code];
  if (!centre) return;
  const [lat, lon] = centre;
  const identity = placeIdentity({
    name: row.label,
    lat,
    lon,
    from: 'search',
  });
  if (!cards.open(identity, { follow: false })) {
    status.value = t('Country filter is unavailable.');
    return;
  }
  cards.flyTo();
}
</script>

<template>
  <UiDialog
    :open="open"
    class="country-camera-wall"
    :aria-label="t('Country Camera Wall')"
    backdrop-dismiss
    @dismiss="close"
    @browser-close="close"
  >
    <header class="country-camera-wall__header">
      <div>
        <p class="country-camera-wall__eyebrow">{{ t('Live Camera') }}</p>
        <h2>{{ t('Country Camera Wall') }}</h2>
      </div>
      <UiCloseButton
        glyph="icon"
        :label="t('Close')"
        :title="t('Close')"
        @click="close"
      />
    </header>

    <div class="country-camera-wall__controls">
      <UiSearchField
        v-model="search"
        class="country-camera-wall__search"
        role="search"
        :label="t('Search country, city or road')"
        :placeholder="t('Search country, city or road')"
        autocomplete="off"
        spellcheck="false"
        :clear-label="t('Clear search')"
      />
      <div class="country-camera-wall__toggles">
        <UiCheckbox
          v-model="nearView"
          :input-attrs="{ disabled: !canScopeNear }"
        >
          {{ t('Wall near my view') }}
        </UiCheckbox>
        <UiCheckbox v-model="videoOnly">
          {{ t('Video only') }}
        </UiCheckbox>
      </div>
    </div>

    <nav class="country-camera-wall__regions" :aria-label="t('Region')">
      <UiButton
        v-for="item in CAMERA_WALL_REGIONS"
        :key="item.id"
        size="compact"
        :pressed="region === item.id"
        @click="region = item.id"
      >
        {{ regionLabel(item) }}
      </UiButton>
    </nav>

    <p class="country-camera-wall__caveat">
      {{ t('Counts reflect camera locations in connected sources only.') }}
      {{ t('Country is inferred from catalog coordinates; locations may be incomplete or mislocated.') }}
    </p>
    <p v-if="initialLoading" class="country-camera-wall__status" role="status">
      {{ t('Loading country locations…') }}
    </p>
    <p v-else-if="initialFailure" class="country-camera-wall__status" role="status">
      {{ t('Country filter is unavailable.') }}
    </p>
    <p v-else-if="status" class="country-camera-wall__status" role="status">
      {{ status }}
    </p>
    <p
      v-else-if="rows.length === 0"
      class="country-camera-wall__status"
      role="status"
    >
      {{ t('No countries match this search.') }}
    </p>

    <div v-else class="country-camera-wall__rows ui-scroll">
      <article
        v-for="row in rows"
        :key="row.country.code"
        class="country-camera-wall__country"
        :data-country-code="row.country.code"
      >
        <div class="country-camera-wall__country-heading">
          <h3>{{ row.label }}</h3>
          <span class="country-camera-wall__count">
            {{ formatNumber(row.cameraCount) }} {{ t('Cameras') }}
          </span>
        </div>
        <p class="country-camera-wall__breakdown">
          <span>{{ formatNumber(row.videoCount) }} {{ t('VIDEO') }}</span>
          <span>{{ formatNumber(row.snapshotCount) }} {{ t('Snapshot') }}</span>
          <span>{{ formatNumber(row.unknownCount) }} {{ t('Unknown') }}</span>
        </p>
        <p v-if="row.state !== 'available'" class="country-camera-wall__empty">
          {{ emptyText(row) }}
        </p>
        <div class="country-camera-wall__actions">
          <UiButton
            size="compact"
            :disabled="row.cameras.length === 0"
            @click="watchCamera(row)"
          >
            {{ t('WATCH') }}
          </UiButton>
          <UiButton
            size="compact"
            :disabled="!COUNTRY_CENTRES[row.country.code]"
            @click="flyToCountry(row)"
          >
            {{ t('FLY') }}
          </UiButton>
        </div>
      </article>
    </div>

    <footer class="country-camera-wall__footer">
      <UiButton variant="action" size="compact" @click="openCameraList">
        <UiIcon name="view_list" :size="null" />
        {{ t('Open Cameras list') }}
      </UiButton>
    </footer>
  </UiDialog>
</template>

<style>
.country-camera-wall {
  box-sizing: border-box;
  width: min(940px, calc(100vw - 28px));
  max-width: none;
  max-height: min(860px, calc(100vh - 28px));
  margin: auto;
  padding: 0;
  overflow: hidden;
  color: var(--text-primary, #e3faff);
  background: var(--panel-bg, #08141e);
  border: 1px solid var(--panel-border, #397080);
  border-radius: 8px;
}

.country-camera-wall::backdrop {
  background: rgb(0 0 0 / 48%);
}

.country-camera-wall__header,
.country-camera-wall__country-heading,
.country-camera-wall__actions,
.country-camera-wall__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.country-camera-wall__header {
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--panel-border, #397080);
}

.country-camera-wall__header h2,
.country-camera-wall__country h3 {
  margin: 0;
}

.country-camera-wall__eyebrow {
  margin: 0 0 2px;
  color: var(--text-muted, #9cb4bd);
  font-size: 0.72rem;
  text-transform: uppercase;
}

.country-camera-wall__controls {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 12px 18px 8px;
}

.country-camera-wall__toggles {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 0.82rem;
}

.country-camera-wall__toggles label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.country-camera-wall__regions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 4px 18px 10px;
}

.country-camera-wall__regions button {
  text-transform: uppercase;
}

.country-camera-wall__caveat,
.country-camera-wall__status {
  margin: 0;
  padding: 0 18px 10px;
  color: var(--text-muted, #9cb4bd);
  font-size: 0.76rem;
}

.country-camera-wall__rows {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: 10px;
  max-height: min(58vh, 590px);
  padding: 0 18px 14px;
  overflow: auto;
  overscroll-behavior: contain;
}

.country-camera-wall__country {
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--panel-border, #397080);
  border-radius: 5px;
  background: color-mix(in srgb, var(--panel-bg, #08141e), white 4%);
}

.country-camera-wall__country-heading h3 {
  overflow: hidden;
  font-size: 0.94rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.country-camera-wall__count {
  flex: 0 0 auto;
  color: var(--text-primary, #e3faff);
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}

.country-camera-wall__breakdown {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 8px 0;
  color: var(--text-muted, #9cb4bd);
  font-size: 0.72rem;
  font-variant-numeric: tabular-nums;
}

.country-camera-wall__empty {
  min-height: 2.2em;
  margin: 8px 0;
  color: var(--text-muted, #9cb4bd);
  font-size: 0.75rem;
}

.country-camera-wall__actions {
  justify-content: flex-start;
  margin-top: 10px;
}

.country-camera-wall__footer {
  justify-content: flex-end;
  padding: 10px 18px;
  border-top: 1px solid var(--panel-border, #397080);
}

@media (max-width: 640px) {
  .country-camera-wall__controls {
    grid-template-columns: 1fr;
  }

  .country-camera-wall__rows {
    grid-template-columns: 1fr;
    max-height: 52vh;
  }
}
</style>
