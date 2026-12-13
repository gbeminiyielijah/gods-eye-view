import { cctvVisualFeedKind } from '../data/cctvFeedKind.js';
import { inViewTest } from '../data/entityContext.js';
import { inspectorScope } from './stores/entityCard.js';

export const CAMERA_WALL_REGIONS = Object.freeze([
  Object.freeze({ id: 'all', continent: null }),
  Object.freeze({ id: 'africa', continent: 'Africa' }),
  Object.freeze({ id: 'europe', continent: 'Europe' }),
  Object.freeze({ id: 'asia', continent: 'Asia' }),
  Object.freeze({ id: 'oceania', continent: 'Oceania' }),
  Object.freeze({ id: 'americas', continent: 'Americas' }),
]);

export function cameraRegion(continent, sourceRegion = null) {
  const source =
    continent === 'Seven seas (open ocean)' ? sourceRegion : continent;
  if (source === 'Americas') return 'Americas';
  if (source === 'North America' || source === 'South America')
    return 'Americas';
  return (
    CAMERA_WALL_REGIONS.find((region) => region.continent === source)
      ?.continent ?? null
  );
}

export function cameraIdsInView(cameras, where) {
  if (!where?.rect || !where.center) return null;
  const scope = inspectorScope(where);
  if (scope.noGround) return new Set();
  const isInView = inViewTest(where.rect, where.center, {
    hemisphere: scope.hemisphere,
    clipViewport: true,
    heightM: where.heightM,
    eye: where.eye,
    corners: where.corners,
  });
  return new Set(cameras.filter(isInView).map((camera) => String(camera.id)));
}

export function cameraViewAvailable(where) {
  return Boolean(
    where?.rect && where.center && !inspectorScope(where).noGround,
  );
}

export function countryCameraRows({
  countries,
  cameras,
  byCamera,
  region = 'all',
  inViewIds = null,
  videoOnly = false,
  search = '',
  locale,
  countryLabel = (country) => country.name,
  cameraMatches = () => false,
}) {
  const needle = search.trim().toLocaleLowerCase(locale);
  const collator = new Intl.Collator(locale);
  const rows = [];
  for (const country of countries) {
    const countryRegion = cameraRegion(country.continent, country.region);
    if (region !== 'all' && countryRegion?.toLowerCase() !== region) continue;

    const assigned = cameras.filter(
      (camera) => byCamera.get(String(camera.id)) === country.code,
    );
    const inScope = inViewIds
      ? assigned.filter((camera) => inViewIds.has(String(camera.id)))
      : assigned;
    const label = countryLabel(country);
    const matchesCountry =
      !needle ||
      label.toLocaleLowerCase(locale).includes(needle) ||
      country.name.toLocaleLowerCase(locale).includes(needle);
    const searched =
      !needle || matchesCountry
        ? inScope
        : inScope.filter((camera) => cameraMatches(camera, needle));
    if (needle && !matchesCountry && searched.length === 0) continue;

    const videoCount = searched.filter(
      (camera) => cctvVisualFeedKind(camera) === 'video',
    ).length;
    const snapshotCount = searched.filter(
      (camera) => cctvVisualFeedKind(camera) === 'still',
    ).length;
    const unknownCount = searched.filter(
      (camera) => cctvVisualFeedKind(camera) === 'unknown',
    ).length;
    const visible = videoOnly
      ? searched.filter((camera) => cctvVisualFeedKind(camera) === 'video')
      : searched;
    const state =
      assigned.length === 0
        ? 'no-feeds'
        : inViewIds && inScope.length === 0
          ? 'outside-view'
          : videoOnly && videoCount === 0
            ? 'no-video'
            : visible.length === 0
              ? 'no-matches'
              : 'available';
    const cameraPriority = (camera) =>
      cctvVisualFeedKind(camera) === 'video'
        ? 0
        : cctvVisualFeedKind(camera) === 'still'
          ? 1
          : 2;
    rows.push({
      country,
      label,
      region: countryRegion,
      cameraCount: visible.length,
      videoCount: videoOnly ? visible.length : videoCount,
      snapshotCount: videoOnly ? 0 : snapshotCount,
      unknownCount: videoOnly ? 0 : unknownCount,
      state,
      cameras: [...visible].sort(
        (a, b) =>
          cameraPriority(a) - cameraPriority(b) ||
          String(a.id).localeCompare(String(b.id)),
      ),
    });
  }
  return rows.sort(
    (a, b) =>
      b.cameraCount - a.cameraCount || collator.compare(a.label, b.label),
  );
}
