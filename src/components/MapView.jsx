import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { CATEGORY_META, formatDistance } from '../utils/format';

function createPinIcon(category, isSelected) {
  const color = CATEGORY_META[category]?.color || '#14201C';
  const size = isSelected ? 22 : 15;
  const html = `<div class="radius3-pin-dot ${isSelected ? 'active' : ''}" style="
    width:${size}px;
    height:${size}px;
    border-radius:9999px;
    background:${color};
    border:2.5px solid #ffffff;
    box-shadow:0 2px 8px rgba(20,32,28,0.28);
  "></div>`;
  return L.divIcon({
    className: 'radius3-pin',
    html,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2 - 2],
  });
}

function createCenterIcon() {
  return L.divIcon({
    className: 'radius3-pin',
    html: `<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
      <div style="position:absolute;width:24px;height:24px;border-radius:9999px;background:rgba(20,32,28,0.18);"></div>
      <div style="position:relative;width:13px;height:13px;border-radius:9999px;background:#14201C;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>
    </div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

function buildSafePopupNode(place, onSelectPlace) {
  const root = document.createElement('div');
  root.style.minWidth = '190px';
  root.style.maxWidth = '240px';

  const badge = document.createElement('div');
  badge.style.display = 'inline-block';
  badge.style.fontSize = '10px';
  badge.style.fontWeight = '700';
  badge.style.textTransform = 'uppercase';
  badge.style.letterSpacing = '0.04em';
  badge.style.color = CATEGORY_META[place.category]?.color || '#14201C';
  badge.textContent = `${CATEGORY_META[place.category]?.label || place.category} · ${place.subtypeLabel}`;
  root.appendChild(badge);

  const title = document.createElement('div');
  title.style.fontWeight = '700';
  title.style.fontSize = '13px';
  title.style.color = '#14201C';
  title.style.marginTop = '3px';
  title.textContent = place.name;
  root.appendChild(title);

  const meta = document.createElement('div');
  meta.style.fontSize = '11px';
  meta.style.color = '#54645E';
  meta.style.marginTop = '3px';
  const ratingText =
    place.rating !== null
      ? ` · ★ ${place.rating}`
      : place.localRatingAvg !== null
        ? ` · ★ ${place.localRatingAvg} (local)`
        : '';
  meta.textContent = `${formatDistance(place.distanceM)} ${place.direction}${ratingText}`;
  root.appendChild(meta);

  if (place.phone) {
    const phone = document.createElement('div');
    phone.style.fontSize = '11px';
    phone.style.color = '#14201C';
    phone.style.fontWeight = '600';
    phone.style.marginTop = '4px';
    phone.textContent = `Tel: ${place.phone}`;
    root.appendChild(phone);
  }

  if (place.products && place.products.length > 0) {
    const prods = document.createElement('div');
    prods.style.fontSize = '11px';
    prods.style.color = '#54645E';
    prods.style.marginTop = '4px';
    prods.textContent = place.products.slice(0, 3).join(', ');
    root.appendChild(prods);
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'View full details';
  btn.style.marginTop = '8px';
  btn.style.width = '100%';
  btn.style.padding = '5px 8px';
  btn.style.borderRadius = '8px';
  btn.style.border = 'none';
  btn.style.background = '#14201C';
  btn.style.color = '#ffffff';
  btn.style.fontSize = '11px';
  btn.style.fontWeight = '600';
  btn.style.cursor = 'pointer';
  btn.addEventListener('click', () => onSelectPlace(place));
  root.appendChild(btn);

  return root;
}

export default function MapView({
  center,
  radiusM = 3000,
  places,
  selectedUid,
  onSelectPlace,
  onHighlightUid,
  className = 'h-[520px]',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const overlayLayerRef = useRef(null);
  const markersLayerRef = useRef(null);
  const markersByUidRef = useRef(new Map());
  const onSelectRef = useRef(onSelectPlace);
  const onHighlightRef = useRef(onHighlightUid);
  onSelectRef.current = onSelectPlace;
  onHighlightRef.current = onHighlightUid;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [center.lat, center.lon],
      zoom: 13,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    overlayLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      overlayLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Re-center and draw 3 km + 1 km radius rings when search origin changes
  useEffect(() => {
    const map = mapRef.current;
    const overlays = overlayLayerRef.current;
    if (!map || !overlays || !center) return;

    overlays.clearLayers();

    // Outer 3 km crawl circle
    L.circle([center.lat, center.lon], {
      radius: radiusM,
      color: '#14201C',
      weight: 2,
      dashArray: '8 6',
      fillColor: '#0B828C',
      fillOpacity: 0.04,
      interactive: false,
    }).addTo(overlays);

    // Inner 1 km walkable ring
    L.circle([center.lat, center.lon], {
      radius: Math.min(1000, radiusM / 3),
      color: '#0B828C',
      weight: 1,
      opacity: 0.4,
      dashArray: '4 4',
      fill: false,
      interactive: false,
    }).addTo(overlays);

    // Search origin pin
    const originMarker = L.marker([center.lat, center.lon], {
      icon: createCenterIcon(),
      zIndexOffset: 500,
    });
    const popupNode = document.createElement('div');
    popupNode.style.fontSize = '12px';
    popupNode.style.fontWeight = '700';
    popupNode.textContent = `Search Center: ${center.shortName || 'Selected location'}`;
    originMarker.bindPopup(popupNode);
    originMarker.addTo(overlays);

    map.setView([center.lat, center.lon], 13, { animate: true });
    setTimeout(() => map.invalidateSize(), 100);
  }, [center.lat, center.lon, center.shortName, radiusM]);

  // Draw filtered place markers
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;

    layer.clearLayers();
    markersByUidRef.current.clear();

    // Guarantee all Water & Stay markers are visible across the full 3 km ring,
    // plus closest Food markers up to 500 total so Leaflet remains responsive
    const cap = 500;
    let visiblePlaces;
    if (places.length <= cap) {
      visiblePlaces = places;
    } else {
      const waterPins = places.filter((p) => p.category === 'water').slice(0, 150);
      const stayPins = places.filter((p) => p.category === 'stay').slice(0, 150);
      const reserved = new Set([...waterPins, ...stayPins].map((p) => p.uid));
      const remaining = cap - reserved.size;
      const foodPins = places.filter((p) => !reserved.has(p.uid)).slice(0, Math.max(0, remaining));
      visiblePlaces = [...waterPins, ...stayPins, ...foodPins];
    }
    for (const place of visiblePlaces) {
      const marker = L.marker([place.lat, place.lon], {
        icon: createPinIcon(place.category, place.uid === selectedUid),
        zIndexOffset: place.uid === selectedUid ? 400 : 0,
      });

      marker.bindPopup(() => buildSafePopupNode(place, (p) => onSelectRef.current?.(p)));
      marker.on('click', () => onHighlightRef.current?.(place.uid));
      marker.addTo(layer);
      markersByUidRef.current.set(place.uid, { marker, category: place.category });
    }
  }, [places]);

  // Update active marker highlight & flyTo when selectedUid changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const [uid, entry] of markersByUidRef.current.entries()) {
      entry.marker.setIcon(createPinIcon(entry.category, uid === selectedUid));
      entry.marker.setZIndexOffset(uid === selectedUid ? 400 : 0);
    }

    if (selectedUid && markersByUidRef.current.has(selectedUid)) {
      const entry = markersByUidRef.current.get(selectedUid);
      const latLng = entry.marker.getLatLng();
      map.panTo(latLng, { animate: true, duration: 0.35 });
    }
  }, [selectedUid, places]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#E2E6E1] bg-white shadow-xs">
      <div ref={containerRef} className={`w-full ${className}`} />

      {/* Crisp floating legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-2 rounded-xl border border-[#E2E6E1] bg-white/92 px-3 py-1.5 text-[11px] font-semibold text-[#31423C] shadow-sm backdrop-blur-xs">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#D95D24]" /> Food
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#2B59C3]" /> Stay
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#0B828C]" /> Water
        </span>
        <span className="hidden border-l border-[#E2E6E1] pl-2 text-[#6B7A74] sm:inline">
          Dashed ring = 3 km
        </span>
      </div>
    </div>
  );
}
