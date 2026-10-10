import { useCallback, useEffect, useState } from 'react';
import { FlightMap } from './FlightMap';
import { AircraftList } from './AircraftList';
import { PlaneDetails } from './PlaneDetails';
import type { PlaneDetailed } from './flight-data';
import { aircraftLabel, parseBasic, parseDetails } from './flight-data';
import { useFlightSocket } from './useFlightSocket';
import { Icon } from './icons';
import './App.css';

export function App() {
  const [selection, setSelection] = useState<{
    requestedId: string | null;
    selectedId: string | null;
    plane: PlaneDetailed | null;
  }>({ requestedId: null, selectedId: null, plane: null });
  const { requestedId, selectedId, plane: detail } = selection;
  const basic = useFlightSocket('/ws/planes/basic', parseBasic);

  const details = useFlightSocket(
    '/ws/planes/details',
    parseDetails,
    requestedId
      ? JSON.stringify({ type: 'subscribe', planeId: requestedId })
      : undefined,
    requestedId !== null,
  );

  const planes = basic.data ?? [];
  const incoming = details.data?.id === requestedId ? details.data : null;

  // Commit the marker, list, and details together; fast replies skip placeholders.
  if (
    requestedId &&
    basic.data &&
    !planes.some((plane) => plane.id === requestedId)
  ) {
    setSelection({ requestedId: null, selectedId: null, plane: null });
  } else if (incoming && incoming !== detail) {
    setSelection({ ...selection, selectedId: requestedId, plane: incoming });
  } else if (
    selectedId &&
    basic.data &&
    !planes.some((plane) => plane.id === selectedId)
  ) {
    setSelection({ ...selection, selectedId: null, plane: null });
  }

  const select = useCallback(
    (id: string | null) =>
      setSelection((current) =>
        id === null || id === current.requestedId || id === current.selectedId
          ? { requestedId: null, selectedId: null, plane: null }
          : { ...current, requestedId: id },
      ),
    [],
  );

  useEffect(() => {
    if (!requestedId || requestedId === selectedId) {
      return;
    }

    const timer = setTimeout(() => {
      setSelection((current) =>
        current.requestedId === requestedId &&
        current.selectedId !== requestedId
          ? { ...current, selectedId: requestedId, plane: null }
          : current,
      );
    }, 300);

    return () => clearTimeout(timer);
  }, [requestedId, selectedId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        select(null);
      }
    };

    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, [select]);

  const connectionLabel = {
    connecting: 'Connecting',
    live: 'Live',
    reconnecting: 'Reconnecting',
    error: 'Disconnected',
    idle: 'Idle',
  }[basic.status];

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            <Icon name="plane" />
          </span>
          <h1>Flight Radar</h1>
        </div>
        <span
          className={`connection ${basic.status}`}
          role="status"
          data-testid="connection-status"
        >
          <span />
          {connectionLabel}
        </span>
      </header>
      <main className="workspace">
        <aside className="sidebar" aria-label="Aircraft information">
          {basic.error && (
            <p className="notice" role="alert">
              {basic.error}
              {basic.data && ' Showing the last received positions.'}
            </p>
          )}
          <section className="selection-panel" aria-label="Selected aircraft">
            {selectedId && (
              <div className="section-heading">
                <h3>Flight details</h3>
                <button
                  className="icon-button"
                  onClick={() => select(null)}
                  aria-label="Close flight details"
                  title="Close flight details"
                >
                  <Icon name="close" />
                </button>
              </div>
            )}
            {selectedId ? (
              <>
                {requestedId === selectedId && details.error && (
                  <p className="notice" role="alert">
                    {details.error}
                    {detail && ' Showing the last received details.'}
                  </p>
                )}
                <PlaneDetails
                  plane={detail}
                  aircraftId={selectedId}
                  message={
                    details.status === 'error'
                      ? `Details unavailable for ${aircraftLabel(selectedId)}.`
                      : `Loading details for ${aircraftLabel(selectedId)}…`
                  }
                />
              </>
            ) : (
              <div className="empty-selection">
                <Icon name="plane" />
                <h3>Select an aircraft</h3>
                <p>
                  Choose one on the map or in the list to view its flight
                  details.
                </p>
              </div>
            )}
          </section>
          <AircraftList
            planes={planes}
            selectedId={selectedId}
            connected={basic.status === 'live'}
            onSelect={select}
          />
        </aside>
        <FlightMap planes={planes} selectedId={selectedId} onSelect={select} />
      </main>
    </div>
  );
}
