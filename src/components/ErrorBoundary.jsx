import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error) {
    // Keep failure contained with a clean recovery path
    if (typeof console !== 'undefined' && console.error) {
      console.error('VX-99 Runtime ErrorBoundary:', error);
    }
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    if (this.props.onReset) this.props.onReset();
    else window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: '#040811',
            color: '#e6f4ff',
          }}
        >
          <div className="game-modal-card" style={{ textAlign: 'center', maxWidth: 480 }}>
            <AlertTriangle size={40} color="#ff445d" style={{ marginBottom: 14 }} />
            <h1 className="modal-title danger" style={{ marginBottom: 10 }}>
              AVIONICS SYSTEM FAULT
            </h1>
            <p style={{ color: 'var(--text-muted)', marginBottom: 20, lineHeight: 1.5 }}>
              {this.state.message} Make sure WebGL hardware acceleration is enabled in your browser.
            </p>
            <button type="button" className="btn-primary" onClick={this.handleReload}>
              <RotateCcw size={14} />
              REBOOT SYSTEM
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
