import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { PlaneBasic } from './flight-data';
import { aircraftLabel } from './flight-data';
import { Icon, planePath } from './icons';
import './FlightMap.css';

type Props = {
  planes: PlaneBasic[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
};

function readBearings(): Map<string, number> {
  try {
    const saved: unknown = JSON.parse(
      sessionStorage.getItem('flight-radar:bearings') ?? '{}',
    );

    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      return new Map(
        Object.entries(saved).filter(
          (entry): entry is [string, number] =>
            typeof entry[1] === 'number' && Number.isFinite(entry[1]),
        ),
      );
    }
  } catch {
    // Storage is optional; an unavailable or invalid cache must not stop the map.
  }

  return new Map();
}

function planeIcon(plane: PlaneBasic, selected: boolean, bearing: number) {
  const icon = document.createElement('span');
  icon.className = `plane-icon${selected ? ' selected' : ''}`;
  icon.style.setProperty('--plane-color', plane.color);
  icon.style.setProperty('--plane-bearing', `${bearing}deg`);
  // Static artwork only; server-provided strings never become HTML.
  icon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" stroke-linejoin="round"><path d="${planePath}"/></svg>`;

  return L.divIcon({
    html: icon,
    className: 'aircraft-marker',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

function fitAircraft(map: L.Map, planes: PlaneBasic[]) {
  if (planes.length) {
    map.fitBounds(
      L.latLngBounds(planes.map((plane) => [plane.latitude, plane.longitude])),
      {
        padding: [48, 48],
        maxZoom: 6,
      },
    );
  }
}

export function FlightMap({ planes, selectedId, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const bearings = useRef(new Map<string, number>());
  const fitted = useRef(false);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    if (!container.current) {
      return;
    }

    const instance = L.map(container.current, {
      zoomControl: false,
      // Leaflet ignores new zoom requests while a zoom animation is running.
      zoomAnimation: false,
      minZoom: 2,
      maxZoom: 12,
    }).setView([49, -95], 3);

    map.current = instance;
    const planeMarkers = markers.current;
    const planeBearings = (bearings.current = readBearings());

    function rememberBearings() {
      try {
        sessionStorage.setItem(
          'flight-radar:bearings',
          JSON.stringify(Object.fromEntries(planeBearings)),
        );
      } catch {
        // The map still works when browser storage is unavailable.
      }
    }

    function cancelMovement() {
      for (const marker of planeMarkers.values()) {
        marker
          .getElement()
          ?.getAnimations()
          .forEach((animation) => animation.cancel());
      }
    }

    window.addEventListener('pagehide', rememberBearings);
    instance.on('movestart resize', cancelMovement);
    L.control.zoom({ position: 'bottomright' }).addTo(instance);
    const tiles = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      },
    ).addTo(instance);

    tiles.on('tileerror', () => setTileError(true));
    tiles.on('tileload', () => setTileError(false));
    instance.on('click', () => onSelect(null));
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(container.current);

    return () => {
      window.removeEventListener('pagehide', rememberBearings);
      rememberBearings();
      cancelMovement();
      observer.disconnect();
      instance.remove();
      planeMarkers.clear();
      map.current = null;
      fitted.current = false;
    };
  }, [onSelect]);

  useEffect(() => {
    const instance = map.current;

    if (!instance) {
      return;
    }

    const ids = new Set(planes.map((plane) => plane.id));

    for (const [id, marker] of markers.current) {
      if (!ids.has(id)) {
        marker.remove();
        markers.current.delete(id);
        bearings.current.delete(id);
      }
    }

    for (const plane of planes) {
      const selected = plane.id === selectedId;
      let marker = markers.current.get(plane.id);

      if (!marker) {
        marker = L.marker([plane.latitude, plane.longitude], {
          icon: planeIcon(plane, selected, bearings.current.get(plane.id) ?? 0),
          keyboard: true,
          riseOnHover: true,
        }).addTo(instance);
        marker.on('click', () => onSelect(plane.id));
        markers.current.set(plane.id, marker);
      } else {
        const previous = marker.getLatLng();
        const next = L.latLng(plane.latitude, plane.longitude);

        if (!previous.equals(next)) {
          // The basic feed omits heading; infer the visible direction of travel.
          const from = instance.project(previous);
          const to = instance.project(next);
          // Whole degrees avoid restarting rotation for imperceptible drift.
          const heading = Math.round(
            (Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI,
          );
          const previousBearing = bearings.current.get(plane.id) ?? heading;
          // Follow the shortest turn rather than spinning across the north boundary.
          const bearing =
            previousBearing +
            ((((heading - previousBearing + 180) % 360) + 360) % 360) -
            180;
          const element = marker.getElement();
          const icon = element?.firstElementChild;

          bearings.current.set(plane.id, bearing);

          if (icon instanceof HTMLElement) {
            icon.style.setProperty('--plane-bearing', `${bearing}deg`);
          }

          const start = element ? getComputedStyle(element).transform : '';
          element?.getAnimations().forEach((animation) => animation.cancel());
          marker.setLatLng(next);

          if (
            element &&
            !document.hidden &&
            !window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ) {
            element.animate(
              [{ transform: start }, { transform: element.style.transform }],
              { duration: 1000, easing: 'linear' },
            );
          }
        }
      }

      marker.setZIndexOffset(selected ? 1000 : 0);
      const element = marker.getElement();
      const icon = element?.firstElementChild;

      if (icon instanceof HTMLElement) {
        icon.classList.toggle('selected', selected);
        icon.style.setProperty('--plane-color', plane.color);
      }

      element?.setAttribute('aria-label', `Select ${aircraftLabel(plane.id)}`);
      element?.setAttribute('aria-pressed', String(selected));
      element?.setAttribute('data-plane-id', plane.id);

      if (element) {
        element.onkeydown = (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            onSelect(plane.id);
          }
        };
      }
    }

    if (!fitted.current && planes.length) {
      fitAircraft(instance, planes);
      fitted.current = true;
    }
  }, [planes, selectedId, onSelect]);

  return (
    <section className="map-shell" aria-label="Live aircraft map">
      <div ref={container} className="map" />
      <button
        className="icon-button fit-button"
        aria-label="Fit aircraft"
        title="Fit aircraft"
        onClick={() => {
          if (map.current) {
            fitAircraft(map.current, planes);
          }
        }}
        disabled={!planes.length}
      >
        <Icon name="fit" />
      </button>
      {tileError && (
        <p className="tile-warning" role="status">
          Map tiles unavailable. Aircraft positions continue updating.
        </p>
      )}
    </section>
  );
}
