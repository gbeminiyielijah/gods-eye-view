import { defineStore } from 'pinia';
import { onScopeDispose, shallowRef } from 'vue';
import {
  countriesAtPoints,
  listAdminCountries,
} from '../../data/adminBoundaries.js';
import { cctvVisualFeedKind } from '../../data/cctvFeedKind.js';

const emptyData = (state) => ({
  state,
  countries: [],
  cameras: [],
  byCamera: new Map(),
  counts: new Map(),
  feedCounts: new Map(),
});

export const sameCameraIds = (left, right) =>
  left?.size === right?.size && [...right].every((id) => left.has(id));

function countsFor(countries, cameras, byCamera) {
  const counts = new Map(countries.map(({ code }) => [code, 0]));
  const feedCounts = new Map(
    countries.map(({ code }) => [code, { video: 0, still: 0, unknown: 0 }]),
  );
  for (const camera of cameras) {
    const code = byCamera.get(String(camera.id));
    if (!code) continue;
    counts.set(code, (counts.get(code) ?? 0) + 1);
    const tally = feedCounts.get(code);
    if (tally) tally[cctvVisualFeedKind(camera)]++;
  }
  return { counts, feedCounts };
}

export const useCameraCountriesStore = defineStore(
  'gev-camera-countries',
  () => {
    const data = shallowRef(emptyData('loading'));
    let observedIds = null;
    let classifiedIds = null;
    let activeClassification = null;

    function refreshClassifiedSnapshot(cameras) {
      const { counts, feedCounts } = countsFor(
        data.value.countries,
        cameras,
        data.value.byCamera,
      );
      data.value = {
        ...data.value,
        cameras: [...cameras],
        counts,
        feedCounts,
      };
    }

    async function classify(cameras) {
      const ids = new Set(cameras.map((camera) => String(camera.id)));
      if (sameCameraIds(ids, observedIds)) {
        if (sameCameraIds(ids, classifiedIds))
          refreshClassifiedSnapshot(cameras);
        return;
      }
      observedIds = ids;

      if (sameCameraIds(ids, classifiedIds)) {
        activeClassification?.controller.abort();
        activeClassification = null;
        refreshClassifiedSnapshot(cameras);
        return;
      }
      if (sameCameraIds(ids, activeClassification?.ids)) return;

      activeClassification?.controller.abort();
      const controller = new AbortController();
      const classification = { ids, controller };
      activeClassification = classification;
      if (classifiedIds === null) data.value = emptyData('loading');

      try {
        const [countries, assignments] = await Promise.all([
          listAdminCountries(),
          countriesAtPoints(cameras, { signal: controller.signal }),
        ]);
        if (
          controller.signal.aborted ||
          activeClassification !== classification
        )
          return;

        const byCamera = new Map();
        cameras.forEach((camera, index) => {
          const code = assignments[index]?.code;
          if (code) byCamera.set(String(camera.id), code);
        });
        const { counts, feedCounts } = countsFor(countries, cameras, byCamera);
        data.value = {
          state: 'ready',
          countries,
          cameras: [...cameras],
          byCamera,
          counts,
          feedCounts,
        };
        classifiedIds = ids;
        activeClassification = null;
      } catch (error) {
        if (
          controller.signal.aborted ||
          activeClassification !== classification
        )
          return;
        console.warn(
          '[Live Camera] Could not classify camera countries:',
          error,
        );
        activeClassification = null;
        observedIds = null;
        if (classifiedIds === null) data.value = emptyData('failed');
      }
    }

    onScopeDispose(() => activeClassification?.controller.abort());
    return { data, classify };
  },
);
