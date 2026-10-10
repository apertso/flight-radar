import { useEffect, useState } from 'react';
import type { FlightFrame } from './flight-data';

export type ConnectionStatus =
  'connecting' | 'live' | 'reconnecting' | 'error' | 'idle';

type Stream<T> = {
  data: T | null;
  status: ConnectionStatus;
  error: string | null;
};

function socketUrl(endpoint: string) {
  const url = new URL(endpoint, window.location.href);
  url.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';

  return url.toString();
}

export function useFlightSocket<T>(
  endpoint: string,
  parse: (raw: unknown) => FlightFrame<T>,
  subscription?: string,
  enabled = true,
): Stream<T> {
  const [stream, setStream] = useState<Stream<T>>({
    data: null,
    status: 'connecting',
    error: null,
  });

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;

    if (!enabled) {
      return;
    }

    function connect() {
      if (disposed) {
        return;
      }

      try {
        socket = new WebSocket(socketUrl(endpoint));
      } catch (error) {
        setStream({
          data: null,
          status: 'error',
          error: error instanceof Error ? error.message : 'Cannot connect.',
        });

        return;
      }

      socket.onopen = () => {
        if (disposed) {
          return;
        }

        if (subscription) {
          socket?.send(subscription);
        }
      };
      socket.onmessage = (event) => {
        if (disposed) {
          return;
        }

        try {
          const frame = parse(event.data);

          if ('error' in frame) {
            setStream((current) => ({ ...current, error: frame.error }));
          } else {
            attempts = 0;
            setStream({ data: frame.data, status: 'live', error: null });
          }
        } catch {
          setStream((current) => ({
            ...current,
            error: 'Received an invalid update. Waiting for valid data.',
          }));
        }
      };
      socket.onerror = () => socket?.close();
      socket.onclose = (event) => {
        if (disposed) {
          return;
        }

        if (event.code === 1008) {
          setStream((current) => ({
            ...current,
            status: 'error',
            error: current.error ?? 'The server rejected this subscription.',
          }));

          return;
        }

        setStream((current) => ({
          ...current,
          status: 'reconnecting',
          error: 'Connection lost. Retrying automatically…',
        }));
        retryTimer = setTimeout(
          connect,
          Math.min(1000 * 2 ** attempts++, 10000),
        );
      };
    }

    // Defer startup so StrictMode's discarded effect never opens a socket.
    queueMicrotask(() => {
      if (disposed) {
        return;
      }

      setStream({ data: null, status: 'connecting', error: null });
      connect();
    });

    return () => {
      disposed = true;
      clearTimeout(retryTimer);

      if (socket) {
        socket.onopen =
          socket.onmessage =
          socket.onerror =
          socket.onclose =
            null;
        socket.close();
      }
    };
  }, [endpoint, parse, subscription, enabled]);

  return enabled ? stream : { data: null, status: 'idle', error: null };
}
