/**
 * Connection Status Component
 * Displays WhatsApp and Bitrix24 connection status indicators
 */

import React, { useState, useEffect } from 'react';
import { apiClient } from '@/services/api';
import { socketClient } from '@/services/socket';
import { 
  Smartphone, 
  Building, 
  CheckCircle, 
  XCircle, 
  AlertCircle,
  Loader2
} from 'lucide-react';
import type { Bitrix24Status, WhatsAppInstance } from '@/types/api';

interface ConnectionStatusState {
  whatsapp: {
    status: 'connected' | 'disconnected' | 'error' | 'loading';
    instances: WhatsAppInstance[];
    connectedCount: number;
  };
  bitrix24: {
    status: 'connected' | 'disconnected' | 'error' | 'loading';
    portalUrl?: string;
  };
}

export default function ConnectionStatus() {
  const [status, setStatus] = useState<ConnectionStatusState>({
    whatsapp: {
      status: 'loading',
      instances: [],
      connectedCount: 0
    },
    bitrix24: {
      status: 'loading'
    }
  });

  // Check connection status on mount and periodically
  useEffect(() => {
    checkAllConnections();
    
    // Request initial connection status via Socket.io
    socketClient.requestConnectionStatus();
    
    // Set up periodic checks every 30 seconds
    const interval = setInterval(checkAllConnections, 30000);
    
    return () => clearInterval(interval);
  }, []);

  // Listen for real-time connection updates
  useEffect(() => {
    const unsubscribeConnectionStatus = socketClient.on('connectionStatus', (data) => {
      updateConnectionStatusFromSocket(data);
    });

    const unsubscribeConnectionChange = socketClient.on('connectionStatusChange', (data) => {
      updateConnectionChange(data);
    });

    return () => {
      unsubscribeConnectionStatus();
      unsubscribeConnectionChange();
    };
  }, []);

  const updateConnectionStatusFromSocket = (data: any) => {
    // Update WhatsApp status
    const whatsappConnected = data.whatsapp?.filter((instance: any) => instance.status === 'connected') || [];
    
    setStatus(prev => ({
      ...prev,
      whatsapp: {
        status: whatsappConnected.length > 0 ? 'connected' : 'disconnected',
        instances: data.whatsapp || [],
        connectedCount: whatsappConnected.length
      },
      bitrix24: {
        status: data.bitrix24?.some((conn: any) => conn.status === 'connected') ? 'connected' : 'disconnected',
        portalUrl: data.bitrix24?.[0]?.domain
      }
    }));
  };

  const updateConnectionChange = (data: any) => {
    if (data.service === 'whatsapp') {
      setStatus(prev => ({
        ...prev,
        whatsapp: {
          ...prev.whatsapp,
          status: data.status === 'connected' ? 'connected' : 'disconnected'
        }
      }));
    } else if (data.service === 'bitrix24') {
      setStatus(prev => ({
        ...prev,
        bitrix24: {
          ...prev.bitrix24,
          status: data.status === 'connected' ? 'connected' : 'disconnected'
        }
      }));
    }
  };

  const checkAllConnections = async () => {
    await Promise.all([
      checkWhatsAppStatus(),
      checkBitrix24Status()
    ]);
  };

  const checkWhatsAppStatus = async () => {
    try {
      const response = await apiClient.getWhatsAppInstances();
      const instances = response.instances || [];
      const connectedInstances = instances.filter(instance => 
        instance.status === 'connected'
      );

      setStatus(prev => ({
        ...prev,
        whatsapp: {
          status: connectedInstances.length > 0 ? 'connected' : 'disconnected',
          instances,
          connectedCount: connectedInstances.length
        }
      }));
    } catch (error) {
      console.error('Failed to check WhatsApp status:', error);
      setStatus(prev => ({
        ...prev,
        whatsapp: {
          ...prev.whatsapp,
          status: 'error'
        }
      }));
    }
  };

  const checkBitrix24Status = async () => {
    try {
      const bitrix24Status = await apiClient.getBitrix24Status();
      
      setStatus(prev => ({
        ...prev,
        bitrix24: {
          status: bitrix24Status.connected ? 'connected' : 'disconnected',
          portalUrl: bitrix24Status.portalUrl
        }
      }));
    } catch (error) {
      console.error('Failed to check Bitrix24 status:', error);
      setStatus(prev => ({
        ...prev,
        bitrix24: {
          ...prev.bitrix24,
          status: 'error'
        }
      }));
    }
  };

  const updateWhatsAppStatus = (data: {
    instanceName: string;
    status: string;
    online: boolean;
  }) => {
    setStatus(prev => {
      const updatedInstances = prev.whatsapp.instances.map(instance => 
        instance.instanceName === data.instanceName
          ? { ...instance, status: data.online ? 'connected' : 'disconnected' }
          : instance
      );
      
      const connectedCount = updatedInstances.filter(instance => 
        instance.status === 'connected'
      ).length;

      return {
        ...prev,
        whatsapp: {
          ...prev.whatsapp,
          instances: updatedInstances,
          connectedCount,
          status: connectedCount > 0 ? 'connected' : 'disconnected'
        }
      };
    });
  };

  const getStatusIcon = (connectionStatus: string) => {
    switch (connectionStatus) {
      case 'connected':
        return <CheckCircle className="w-4 h-4 text-green-500" />;
      case 'disconnected':
        return <XCircle className="w-4 h-4 text-red-500" />;
      case 'error':
        return <AlertCircle className="w-4 h-4 text-yellow-500" />;
      case 'loading':
        return <Loader2 className="w-4 h-4 text-gray-400 animate-spin" />;
      default:
        return <XCircle className="w-4 h-4 text-gray-400" />;
    }
  };

  const getStatusText = (service: 'whatsapp' | 'bitrix24') => {
    const serviceStatus = status[service].status;
    
    switch (serviceStatus) {
      case 'connected':
        if (service === 'whatsapp') {
          return `${status.whatsapp.connectedCount} instance${status.whatsapp.connectedCount !== 1 ? 's' : ''} connected`;
        }
        return 'Connected';
      case 'disconnected':
        return 'Disconnected';
      case 'error':
        return 'Error';
      case 'loading':
        return 'Checking...';
      default:
        return 'Unknown';
    }
  };

  const getStatusColor = (connectionStatus: string) => {
    switch (connectionStatus) {
      case 'connected':
        return 'text-green-600';
      case 'disconnected':
        return 'text-red-600';
      case 'error':
        return 'text-yellow-600';
      case 'loading':
        return 'text-gray-500';
      default:
        return 'text-gray-400';
    }
  };

  return (
    <div className="flex items-center space-x-4">
      {/* WhatsApp Status */}
      <div className="flex items-center space-x-2">
        <div className="flex items-center space-x-1">
          <Smartphone className="w-4 h-4 text-gray-600" />
          {getStatusIcon(status.whatsapp.status)}
        </div>
        <div className="hidden sm:block">
          <span className={`text-xs font-medium ${getStatusColor(status.whatsapp.status)}`}>
            {getStatusText('whatsapp')}
          </span>
        </div>
      </div>

      {/* Separator */}
      <div className="h-4 border-l border-gray-300" />

      {/* Bitrix24 Status */}
      <div className="flex items-center space-x-2">
        <div className="flex items-center space-x-1">
          <Building className="w-4 h-4 text-gray-600" />
          {getStatusIcon(status.bitrix24.status)}
        </div>
        <div className="hidden sm:block">
          <span className={`text-xs font-medium ${getStatusColor(status.bitrix24.status)}`}>
            {getStatusText('bitrix24')}
          </span>
        </div>
      </div>

      {/* Detailed tooltip on hover */}
      <div className="relative group">
        <button className="text-gray-400 hover:text-gray-600">
          <AlertCircle className="w-4 h-4" />
        </button>
        
        {/* Tooltip */}
        <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-lg shadow-lg border border-gray-200 p-4 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50">
          <div className="space-y-3">
            <h4 className="font-medium text-gray-900">Connection Status</h4>
            
            {/* WhatsApp Details */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">WhatsApp</span>
                <div className="flex items-center space-x-1">
                  {getStatusIcon(status.whatsapp.status)}
                  <span className={`text-xs ${getStatusColor(status.whatsapp.status)}`}>
                    {getStatusText('whatsapp')}
                  </span>
                </div>
              </div>
              
              {status.whatsapp.instances.length > 0 && (
                <div className="pl-2 space-y-1">
                  {status.whatsapp.instances.map((instance) => (
                    <div key={instance.id} className="flex items-center justify-between text-xs">
                      <span className="text-gray-500">{instance.instanceName}</span>
                      <div className="flex items-center space-x-1">
                        {getStatusIcon(instance.status)}
                        <span className={getStatusColor(instance.status)}>
                          {instance.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bitrix24 Details */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Bitrix24</span>
                <div className="flex items-center space-x-1">
                  {getStatusIcon(status.bitrix24.status)}
                  <span className={`text-xs ${getStatusColor(status.bitrix24.status)}`}>
                    {getStatusText('bitrix24')}
                  </span>
                </div>
              </div>
              
              {status.bitrix24.portalUrl && (
                <div className="text-xs text-gray-500 pl-2">
                  {status.bitrix24.portalUrl}
                </div>
              )}
            </div>

            {/* Last checked */}
            <div className="text-xs text-gray-400 pt-2 border-t border-gray-100">
              Last checked: {new Date().toLocaleTimeString()}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}