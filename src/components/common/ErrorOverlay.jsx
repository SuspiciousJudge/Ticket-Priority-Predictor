import { Component, useEffect, useState } from 'react';

/** Catches render-time errors from child component tree */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: '#0f172a', fontFamily: 'monospace', padding: 24,
        }}>
          <div style={{ maxWidth: 640, width: '100%' }}>
            <div style={{
              background: '#1e293b', border: '1px solid #ef4444', borderRadius: 12,
              padding: '24px 28px', color: '#f1f5f9',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <span style={{ fontSize: 24 }}>💥</span>
                <strong style={{ fontSize: 18, color: '#ef4444' }}>React render error</strong>
              </div>
              <div style={{
                background: '#0f172a', borderRadius: 8, padding: '12px 16px',
                fontSize: 13, color: '#fca5a5', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                maxHeight: 300, overflow: 'auto', marginBottom: 16,
              }}>
                {this.state.error?.message}
                {'\n\n'}
                {this.state.error?.stack}
              </div>
              <button
                onClick={() => location.reload()}
                style={{
                  background: '#ef4444', color: 'white', border: 'none',
                  padding: '8px 20px', borderRadius: 8, cursor: 'pointer', fontSize: 14,
                }}
              >
                Reload page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/** Catches global JS errors and unhandled promise rejections (after React mounts) */
export default function ErrorOverlay() {
  const [error, setError] = useState(null);

  useEffect(() => {
    const onError = (message, source, lineno, colno, err) => {
      setError({ message: err?.message || message, source, lineno });
      return false;
    };
    const onRejection = (ev) => {
      const reason = ev?.reason || ev;
      setError({ message: reason?.message || String(reason) });
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  if (!error) return null;
  return (
    <div style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 99999, maxWidth: 'min(90%, 560px)' }}>
      <div style={{ background: 'rgba(220,38,38,0.95)', color: 'white', padding: '12px 16px', borderRadius: 8, boxShadow: '0 6px 18px rgba(0,0,0,0.3)' }}>
        <strong style={{ display: 'block', marginBottom: 6 }}>Runtime error</strong>
        <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{error.message}</div>
        {error.source && <div style={{ fontSize: 12, opacity: 0.85, marginTop: 8 }}>{error.source}:{error.lineno}</div>}
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button onClick={() => location.reload()} style={{ background: 'rgba(255,255,255,0.12)', color: 'white', border: 'none', padding: '6px 10px', borderRadius: 6 }}>Reload</button>
          <button onClick={() => setError(null)} style={{ background: 'transparent', color: 'rgba(255,255,255,0.7)', border: '1px solid rgba(255,255,255,0.2)', padding: '6px 10px', borderRadius: 6 }}>Dismiss</button>
        </div>
      </div>
    </div>
  );
}
