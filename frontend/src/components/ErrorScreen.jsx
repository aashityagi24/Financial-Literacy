import { Component } from 'react';

// Shows what went wrong instead of a white page when a screen crashes
export class ErrorScreen extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="min-h-screen bg-[#E0FBFC] flex items-center justify-center p-6" data-testid="error-screen">
        <div className="bg-white border-2 border-[#1D3557] rounded-2xl p-6 max-w-md w-full text-center space-y-3">
          <h1 className="text-2xl font-bold text-[#1D3557]">Something went wrong</h1>
          <p className="text-sm text-[#3D5A80]">Please reload the page. If it happens again, send us a screenshot of this box.</p>
          <p className="text-xs font-mono text-left bg-gray-100 rounded-lg p-3 break-words" data-testid="error-screen-detail">
            {window.location.pathname}: {String(error.message || error).slice(0, 300)}
          </p>
          <button type="button" onClick={() => window.location.reload()} className="btn-primary px-6 py-2" data-testid="error-screen-reload">
            Reload
          </button>
        </div>
      </div>
    );
  }
}
