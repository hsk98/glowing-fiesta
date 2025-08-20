/**
 * Dashboard Page Component
 * Main dashboard with overview stats and quick actions
 */

import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '@/services/api';
import { 
  MessageCircle, 
  Users, 
  Smartphone, 
  Building, 
  TrendingUp,
  Clock,
  CheckCircle,
  AlertCircle,
  Plus
} from 'lucide-react';
import type { Statistics, Conversation } from '@/types/api';

interface DashboardStats {
  conversations: {
    total: number;
    active: number;
    unread: number;
  };
  messages: {
    today: number;
    thisWeek: number;
    total: number;
  };
  connections: {
    whatsapp: boolean;
    bitrix24: boolean;
  };
}

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats>({
    conversations: { total: 0, active: 0, unread: 0 },
    messages: { today: 0, thisWeek: 0, total: 0 },
    connections: { whatsapp: false, bitrix24: false }
  });
  const [recentConversations, setRecentConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    setLoading(true);

    try {
      const [statsResponse, conversationsResponse, connectionsData] = await Promise.all([
        apiClient.getStatistics(),
        apiClient.getConversations({ limit: 5 }),
        Promise.all([
          apiClient.getWhatsAppInstances(),
          apiClient.getBitrix24Status()
        ])
      ]);

      setStats({
        conversations: {
          total: statsResponse.metrics?.conversationsActive || 0,
          active: statsResponse.metrics?.conversationsActive || 0,
          unread: conversationsResponse.conversations?.filter(c => c.unreadCount > 0).length || 0
        },
        messages: {
          today: statsResponse.metrics?.messagesQueued || 0,
          thisWeek: statsResponse.metrics?.messagesProcessed || 0,
          total: statsResponse.metrics?.messagesProcessed || 0
        },
        connections: {
          whatsapp: connectionsData[0].instances?.some(i => i.status === 'connected') || false,
          bitrix24: connectionsData[1].connected || false
        }
      });

      setRecentConversations(conversationsResponse.conversations || []);

    } catch (error) {
      console.error('Failed to load dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const StatCard = ({ 
    title, 
    value, 
    icon: Icon, 
    change, 
    color = 'blue',
    href 
  }: { 
    title: string; 
    value: number | string; 
    icon: any; 
    change?: string; 
    color?: 'blue' | 'green' | 'yellow' | 'red';
    href?: string;
  }) => {
    const colorClasses = {
      blue: 'bg-blue-50 text-blue-600',
      green: 'bg-green-50 text-green-600',
      yellow: 'bg-yellow-50 text-yellow-600',
      red: 'bg-red-50 text-red-600'
    };

    const content = (
      <div className="bg-white rounded-lg shadow p-6 hover:shadow-md transition-shadow">
        <div className="flex items-center">
          <div className={`rounded-md p-3 ${colorClasses[color]}`}>
            <Icon className="w-6 h-6" />
          </div>
          <div className="ml-4">
            <p className="text-sm font-medium text-gray-600">{title}</p>
            <p className="text-2xl font-semibold text-gray-900">{value}</p>
            {change && (
              <p className="text-sm text-gray-500 mt-1">{change}</p>
            )}
          </div>
        </div>
      </div>
    );

    return href ? <Link to={href}>{content}</Link> : content;
  };

  if (loading) {
    return (
      <div className="p-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-6" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-24 bg-gray-200 rounded-lg" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-600">Welcome to your WhatsApp CRM dashboard</p>
      </div>

      {/* Connection Status Alert */}
      {(!stats.connections.whatsapp || !stats.connections.bitrix24) && (
        <div className="mb-6 bg-yellow-50 border border-yellow-200 rounded-md p-4">
          <div className="flex">
            <AlertCircle className="h-5 w-5 text-yellow-400" />
            <div className="ml-3">
              <h3 className="text-sm font-medium text-yellow-800">
                Setup Required
              </h3>
              <div className="mt-2 text-sm text-yellow-700">
                <p>
                  {!stats.connections.whatsapp && !stats.connections.bitrix24
                    ? 'Both WhatsApp and Bitrix24 connections need to be set up.'
                    : !stats.connections.whatsapp
                    ? 'WhatsApp connection needs to be set up.'
                    : 'Bitrix24 connection needs to be set up.'
                  }
                </p>
              </div>
              <div className="mt-4">
                <Link
                  to="/setup"
                  className="text-sm bg-yellow-100 text-yellow-800 rounded-md px-3 py-2 hover:bg-yellow-200"
                >
                  Complete Setup
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <StatCard
          title="Total Conversations"
          value={stats.conversations.total}
          icon={MessageCircle}
          change="Active chats"
          color="blue"
          href="/conversations"
        />
        <StatCard
          title="Unread Messages"
          value={stats.conversations.unread}
          icon={Clock}
          change="Need attention"
          color={stats.conversations.unread > 0 ? 'red' : 'green'}
          href="/conversations?filter=unread"
        />
        <StatCard
          title="Messages Today"
          value={stats.messages.today}
          icon={TrendingUp}
          change="This week: " + stats.messages.thisWeek}
          color="green"
        />
        <StatCard
          title="Active Contacts"
          value={stats.conversations.active}
          icon={Users}
          change="In conversations"
          color="blue"
          href="/contacts"
        />
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Conversations */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-lg shadow">
            <div className="px-6 py-4 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-medium text-gray-900">
                  Recent Conversations
                </h3>
                <Link
                  to="/conversations"
                  className="text-sm text-blue-600 hover:text-blue-500"
                >
                  View all
                </Link>
              </div>
            </div>
            <div className="divide-y divide-gray-200">
              {recentConversations.length > 0 ? (
                recentConversations.map((conversation) => (
                  <div key={conversation.id} className="px-6 py-4 hover:bg-gray-50">
                    <Link to={`/conversations/${conversation.id}`}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center">
                          <div className="w-10 h-10 bg-gray-300 rounded-full flex items-center justify-center">
                            <Users className="w-5 h-5 text-gray-600" />
                          </div>
                          <div className="ml-3">
                            <p className="text-sm font-medium text-gray-900">
                              {conversation.contact?.name || conversation.contact?.phone || 'Unknown'}
                            </p>
                            <p className="text-sm text-gray-500">
                              {conversation.lastMessage?.content?.substring(0, 50) || 'No messages'}
                              {conversation.lastMessage?.content && conversation.lastMessage.content.length > 50 && '...'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center space-x-2">
                          {conversation.unreadCount > 0 && (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                              {conversation.unreadCount}
                            </span>
                          )}
                          <span className="text-xs text-gray-500">
                            {conversation.lastMessageAt && 
                              new Date(conversation.lastMessageAt).toLocaleDateString()
                            }
                          </span>
                        </div>
                      </div>
                    </Link>
                  </div>
                ))
              ) : (
                <div className="px-6 py-8 text-center">
                  <MessageCircle className="w-8 h-8 text-gray-400 mx-auto mb-2" />
                  <p className="text-gray-500">No conversations yet</p>
                  <Link
                    to="/setup"
                    className="mt-2 text-sm text-blue-600 hover:text-blue-500"
                  >
                    Set up WhatsApp to start receiving messages
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quick Actions & Status */}
        <div className="space-y-6">
          {/* Connection Status */}
          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-lg font-medium text-gray-900 mb-4">
              Connection Status
            </h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <Smartphone className="w-5 h-5 text-gray-400" />
                  <span className="ml-2 text-sm text-gray-900">WhatsApp</span>
                </div>
                <div className="flex items-center">
                  {stats.connections.whatsapp ? (
                    <>
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      <span className="ml-1 text-sm text-green-600">Connected</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-4 h-4 text-red-500" />
                      <span className="ml-1 text-sm text-red-600">Disconnected</span>
                    </>
                  )}
                </div>
              </div>
              
              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <Building className="w-5 h-5 text-gray-400" />
                  <span className="ml-2 text-sm text-gray-900">Bitrix24</span>
                </div>
                <div className="flex items-center">
                  {stats.connections.bitrix24 ? (
                    <>
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      <span className="ml-1 text-sm text-green-600">Connected</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-4 h-4 text-red-500" />
                      <span className="ml-1 text-sm text-red-600">Disconnected</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-lg font-medium text-gray-900 mb-4">
              Quick Actions
            </h3>
            <div className="space-y-3">
              <Link
                to="/conversations"
                className="w-full flex items-center justify-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700"
              >
                <MessageCircle className="w-4 h-4 mr-2" />
                View Conversations
              </Link>
              
              <Link
                to="/whatsapp"
                className="w-full flex items-center justify-center px-4 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
              >
                <Smartphone className="w-4 h-4 mr-2" />
                Manage WhatsApp
              </Link>
              
              <Link
                to="/bitrix24"
                className="w-full flex items-center justify-center px-4 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
              >
                <Building className="w-4 h-4 mr-2" />
                Manage Bitrix24
              </Link>
              
              {(!stats.connections.whatsapp || !stats.connections.bitrix24) && (
                <Link
                  to="/setup"
                  className="w-full flex items-center justify-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-green-600 hover:bg-green-700"
                >
                  <Plus className="w-4 h-4 mr-2" />
                  Complete Setup
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}