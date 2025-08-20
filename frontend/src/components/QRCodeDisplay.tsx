/**
 * QR Code Display Component
 * Shows QR code for WhatsApp connection with auto-refresh
 */

import React, { useState, useEffect, useCallback } from 'react';
import { apiClient } from '@/services/api';
import { socketClient } from '@/services/socket';
import { 
  QrCode, 
  RefreshCw, 
  CheckCircle, 
  AlertCircle,
  Loader2,
  Smartphone,
  Clock
} from 'lucide-react';
import toast from 'react-hot-toast';

interface QRCodeDisplayProps {
  instanceName: string;
  onConnectionSuccess?: () => void;
  onConnectionError?: (error: string) => void;
  autoRefresh?: boolean;
  className?: string;
}

interface QRCodeState {
  qrCode: string | null;
  status: 'loading' | 'ready' | 'scanning' | 'connected' | 'error' | 'expired';
  error: string | null;
  expiresAt: number | null;
  timeRemaining: number;
}

export default function QRCodeDisplay({
  instanceName,
  onConnectionSuccess,
  onConnectionError,
  autoRefresh = true,
  className = ''
}: QRCodeDisplayProps) {
  const [state, setState] = useState<QRCodeState>({
    qrCode: null,
    status: 'loading',
    error: null,
    expiresAt: null,
    timeRemaining: 0
  });

  const [refreshInterval, setRefreshInterval] = useState<NodeJS.Timeout | null>(null);
  const [countdownInterval, setCountdownInterval] = useState<NodeJS.Timeout | null>(null);

  // Fetch QR code from API
  const fetchQRCode = useCallback(async () => {
    setState(prev => ({ ...prev, status: 'loading', error: null }));

    try {
      const response = await apiClient.getQRCode(instanceName);
      
      // QR codes typically expire after 2 minutes
      const expiresAt = Date.now() + (2 * 60 * 1000);
      
      setState({
        qrCode: response.qrCode,
        status: 'ready',
        error: null,
        expiresAt,
        timeRemaining: 120
      });

      // Start countdown timer
      startCountdown(expiresAt);

    } catch (error: any) {
      const errorMessage = error.response?.data?.error || 'Failed to generate QR code';
      setState(prev => ({
        ...prev,
        status: 'error',
        error: errorMessage
      }));
      
      if (onConnectionError) {
        onConnectionError(errorMessage);
      }
      
      toast.error(errorMessage);
    }
  }, [instanceName, onConnectionError]);

  // Start countdown timer
  const startCountdown = useCallback((expiresAt: number) => {
    if (countdownInterval) {
      clearInterval(countdownInterval);
    }

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      
      setState(prev => ({
        ...prev,
        timeRemaining: remaining
      }));

      if (remaining <= 0) {
        setState(prev => ({
          ...prev,
          status: 'expired'
        }));
        clearInterval(interval);
        
        if (autoRefresh) {
          setTimeout(fetchQRCode, 1000);
        }
      }
    }, 1000);

    setCountdownInterval(interval);
  }, [countdownInterval, autoRefresh, fetchQRCode]);

  // Set up auto-refresh
  useEffect(() => {
    if (autoRefresh && refreshInterval) {
      clearInterval(refreshInterval);
    }

    if (autoRefresh) {
      const interval = setInterval(() => {
        if (state.status === 'expired' || state.status === 'error') {
          fetchQRCode();
        }
      }, 5000);
      
      setRefreshInterval(interval);
    }

    return () => {
      if (refreshInterval) {
        clearInterval(refreshInterval);
      }
    };
  }, [autoRefresh, state.status, fetchQRCode]);

  // Listen for connection updates via socket
  useEffect(() => {
    const unsubscribeQR = socketClient.on('qrCodeUpdate', (data) => {
      if (data.instanceName === instanceName) {
        const expiresAt = Date.now() + (2 * 60 * 1000);
        setState(prev => ({
          ...prev,
          qrCode: data.qrCode,
          status: 'ready',
          expiresAt,
          timeRemaining: 120
        }));
        startCountdown(expiresAt);
      }
    });

    const unsubscribeConnection = socketClient.on('whatsappConnectionUpdate', (data) => {
      if (data.instanceName === instanceName && data.online) {
        setState(prev => ({
          ...prev,
          status: 'connected'
        }));
        
        if (onConnectionSuccess) {
          onConnectionSuccess();
        }
        
        toast.success('WhatsApp connected successfully!');
      }
    });

    return () => {
      unsubscribeQR();
      unsubscribeConnection();
    };
  }, [instanceName, onConnectionSuccess, startCountdown]);

  // Fetch QR code on mount
  useEffect(() => {
    fetchQRCode();
  }, [fetchQRCode]);

  // Cleanup intervals on unmount
  useEffect(() => {
    return () => {
      if (refreshInterval) clearInterval(refreshInterval);
      if (countdownInterval) clearInterval(countdownInterval);
    };
  }, [refreshInterval, countdownInterval]);

  const handleManualRefresh = () => {
    fetchQRCode();
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getStatusDisplay = () => {
    switch (state.status) {
      case 'loading':
        return {
          icon: <Loader2 className="w-6 h-6 animate-spin text-blue-500" />,
          text: 'Generating QR code...',
          color: 'text-blue-600'
        };
      case 'ready':
        return {
          icon: <QrCode className="w-6 h-6 text-green-500" />,
          text: 'Scan with WhatsApp',
          color: 'text-green-600'
        };
      case 'scanning':
        return {
          icon: <Smartphone className="w-6 h-6 text-yellow-500" />,
          text: 'Connecting...',
          color: 'text-yellow-600'
        };
      case 'connected':
        return {
          icon: <CheckCircle className="w-6 h-6 text-green-500" />,
          text: 'Connected successfully!',
          color: 'text-green-600'
        };
      case 'expired':
        return {
          icon: <Clock className="w-6 h-6 text-orange-500" />,
          text: 'QR code expired',
          color: 'text-orange-600'
        };
      case 'error':
        return {
          icon: <AlertCircle className="w-6 h-6 text-red-500" />,
          text: state.error || 'Error generating QR code',
          color: 'text-red-600'
        };
      default:
        return {
          icon: <QrCode className="w-6 h-6 text-gray-500" />,
          text: 'Unknown status',
          color: 'text-gray-600'
        };
    }
  };

  const statusDisplay = getStatusDisplay();
  const showQRCode = state.qrCode && ['ready', 'scanning'].includes(state.status);
  const showRefreshButton = ['error', 'expired'].includes(state.status) || !autoRefresh;

  return (
    <div className={`bg-white rounded-lg border border-gray-200 p-6 ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-2">
          {statusDisplay.icon}
          <div>
            <h3 className="text-lg font-medium text-gray-900">WhatsApp Connection</h3>
            <p className={`text-sm ${statusDisplay.color}`}>{statusDisplay.text}</p>
          </div>
        </div>
        
        {showRefreshButton && (
          <button
            onClick={handleManualRefresh}
            disabled={state.status === 'loading'}
            className="inline-flex items-center px-3 py-2 border border-gray-300 shadow-sm text-sm leading-4 font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${state.status === 'loading' ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      </div>

      {/* QR Code Display */}
      {showQRCode && (
        <div className="flex flex-col items-center space-y-4">
          <div className="bg-white p-4 rounded-lg border-2 border-gray-200">
            <img
              src={`data:image/png;base64,${state.qrCode}`}
              alt="WhatsApp QR Code"
              className="w-64 h-64"
            />
          </div>
          
          {/* Countdown Timer */}
          {state.timeRemaining > 0 && (
            <div className="flex items-center space-x-2 text-sm text-gray-600">
              <Clock className="w-4 h-4" />
              <span>Expires in {formatTime(state.timeRemaining)}</span>
            </div>
          )}
        </div>
      )}

      {/* Instructions */}
      {state.status === 'ready' && (
        <div className="mt-4 bg-blue-50 border border-blue-200 rounded-md p-4">
          <div className="flex">
            <div className="flex-shrink-0">
              <Smartphone className="h-5 w-5 text-blue-400" />
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-blue-800">
                How to connect:
              </h3>
              <div className="mt-2 text-sm text-blue-700">
                <ol className="list-decimal list-inside space-y-1">
                  <li>Open WhatsApp on your phone</li>
                  <li>Tap Menu or Settings and select WhatsApp Web</li>
                  <li>Point your phone at this screen to capture the QR code</li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Error Display */}
      {state.status === 'error' && (
        <div className="mt-4 bg-red-50 border border-red-200 rounded-md p-4">
          <div className="flex">
            <div className="flex-shrink-0">
              <AlertCircle className="h-5 w-5 text-red-400" />
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-red-800">Error</h3>
              <div className="mt-2 text-sm text-red-700">
                {state.error}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Connected State */}
      {state.status === 'connected' && (
        <div className="mt-4 bg-green-50 border border-green-200 rounded-md p-4">
          <div className="flex">
            <div className="flex-shrink-0">
              <CheckCircle className="h-5 w-5 text-green-400" />
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-green-800">Connected!</h3>
              <div className="mt-2 text-sm text-green-700">
                Your WhatsApp instance is now connected and ready to send and receive messages.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}