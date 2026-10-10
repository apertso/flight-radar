import { useCallback, useEffect, useState } from 'react';
import { FlightMap } from './FlightMap';
import { AircraftList } from './AircraftList';
import { PlaneDetails } from './PlaneDetails';
import { aircraftLabel, parseBasic, parseDetails } from './flight-data';
import { useFlightSocket } from './useFlightSocket';
import { Icon } from './icons';
import './App.css';

export function App() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const basic = useFlightSocket('/ws/planes/basic', parseBasic);

  // Reconcile a removed aircraft before committing the selected UI.
  if (
    selectedId &&
    basic.data &&
    !basic.data.some((plane) => plane.id === selectedId)
  ) {
    setSelectedId(null);
  }

  const details = useFlightSocket(
    '/ws/planes/details',
    parseDetails,
    selectedId
      ? JSON.stringify({ type: 'subscribe', planeId: selectedId })
      : undefined,
    selectedId !== null,
  );

  const planes = basic.data ?? [];
  const detail = details.data?.id === selectedId ? details.data : null;
  const select = useCallback(
    (id: string | null) =>
      setSelectedId((current) => (current === id ? null : id)),
    [],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedId(null);
      }
    };

    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
                  onClick={() => setSelectedId(null)}
                  aria-label="Close flight details"
                  title="Close flight details"
                >
                  <Icon name="close" />
                </button>
              </div>
            )}
            {selectedId ? (
              <>
                {details.error && (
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
