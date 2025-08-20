/**
 * Conversation List Component
 * Sidebar with contacts and conversations
 */

import React, { useState, useEffect, useMemo } from 'react';
import { apiClient } from '@/services/api';
import { socketClient } from '@/services/socket';
import { 
  Search, 
  User, 
  MessageCircle, 
  Clock,
  Filter,
  Loader2,
  Phone,
  Mail
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import type { Conversation, Message } from '@/types/api';

interface ConversationListProps {
  selectedConversationId?: string;
  onConversationSelect: (conversation: Conversation) => void;
  className?: string;
}

interface ConversationListState {
  conversations: Conversation[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  filter: 'all' | 'active' | 'unread' | 'closed';
  hasMore: boolean;
  page: number;
}

export default function ConversationList({
  selectedConversationId,
  onConversationSelect,
  className = ''
}: ConversationListProps) {
  const [state, setState] = useState<ConversationListState>({
    conversations: [],
    loading: true,
    error: null,
    searchQuery: '',
    filter: 'all',
    hasMore: true,
    page: 1
  });

  // Load conversations
  const loadConversations = async (reset = false) => {
    const page = reset ? 1 : state.page;
    
    if (!reset) {
      setState(prev => ({ ...prev, loading: true }));
    }

    try {
      const params: any = {
        page,
        limit: 20,
        ...(state.filter !== 'all' && { 
          status: state.filter === 'unread' ? 'active' : state.filter 
        }),
        ...(state.searchQuery && { search: state.searchQuery })
      };

      const response = await apiClient.getConversations(params);
      const newConversations = response.conversations || [];

      setState(prev => ({
        ...prev,
        conversations: reset ? newConversations : [...prev.conversations, ...newConversations],
        loading: false,
        error: null,
        hasMore: newConversations.length === 20,
        page: page + 1
      }));

    } catch (error: any) {
      const errorMessage = error.response?.data?.error || 'Failed to load conversations';
      setState(prev => ({
        ...prev,
        loading: false,
        error: errorMessage
      }));
    }
  };

  // Initial load
  useEffect(() => {
    loadConversations(true);
  }, [state.filter, state.searchQuery]);

  // Listen for real-time updates
  useEffect(() => {
    const unsubscribeMessage = socketClient.on('messageReceived', (data) => {
      updateConversationWithNewMessage(data.conversation, data.message);
    });

    const unsubscribeStatus = socketClient.on('messageStatusUpdate', (data) => {
      updateMessageStatus(data.messageId, data.status);
    });

    return () => {
      unsubscribeMessage();
      unsubscribeStatus();
    };
  }, []);

  // Update conversation with new message
  const updateConversationWithNewMessage = (conversation: Conversation, message: Message) => {
    setState(prev => {
      const existingIndex = prev.conversations.findIndex(c => c.id === conversation.id);
      
      if (existingIndex >= 0) {
        // Update existing conversation
        const updatedConversations = [...prev.conversations];
        updatedConversations[existingIndex] = {
          ...conversation,
          lastMessage: message,
          unreadCount: conversation.unreadCount + (message.direction === 'inbound' ? 1 : 0)
        };
        
        // Move to top
        const [updated] = updatedConversations.splice(existingIndex, 1);
        updatedConversations.unshift(updated);
        
        return {
          ...prev,
          conversations: updatedConversations
        };
      } else {
        // Add new conversation
        return {
          ...prev,
          conversations: [conversation, ...prev.conversations]
        };
      }
    });
  };

  // Update message status in conversations
  const updateMessageStatus = (messageId: string, status: Message['status']) => {
    setState(prev => ({
      ...prev,
      conversations: prev.conversations.map(conv => ({
        ...conv,
        lastMessage: conv.lastMessage?.id === messageId 
          ? { ...conv.lastMessage, status }
          : conv.lastMessage
      }))
    }));
  };

  // Filter conversations based on current filter
  const filteredConversations = useMemo(() => {
    let filtered = state.conversations;

    if (state.filter === 'unread') {
      filtered = filtered.filter(conv => conv.unreadCount > 0);
    }

    return filtered;
  }, [state.conversations, state.filter]);

  // Handle search input change with debounce
  useEffect(() => {
    const debounceTimer = setTimeout(() => {
      if (state.searchQuery !== '') {
        setState(prev => ({ ...prev, page: 1 }));
      }
    }, 500);

    return () => clearTimeout(debounceTimer);
  }, [state.searchQuery]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setState(prev => ({ ...prev, searchQuery: e.target.value }));
  };

  const handleFilterChange = (filter: ConversationListState['filter']) => {
    setState(prev => ({ 
      ...prev, 
      filter, 
      page: 1, 
      conversations: [] 
    }));
  };

  const getLastMessagePreview = (conversation: Conversation) => {
    if (!conversation.lastMessage) {
      return 'No messages yet';
    }

    const { content, type, direction } = conversation.lastMessage;
    const prefix = direction === 'outbound' ? 'You: ' : '';
    
    switch (type) {
      case 'text':
        return `${prefix}${content}`;
      case 'image':
        return `${prefix}📷 Image`;
      case 'audio':
        return `${prefix}🎵 Audio`;
      case 'video':
        return `${prefix}🎥 Video`;
      case 'document':
        return `${prefix}📄 Document`;
      default:
        return `${prefix}${type}`;
    }
  };

  const getMessageStatusIcon = (message: Message) => {
    if (message.direction === 'inbound') return null;
    
    switch (message.status) {
      case 'sent':
        return '✓';
      case 'delivered':
        return '✓✓';
      case 'read':
        return <span className="text-blue-500">✓✓</span>;
      case 'failed':
        return <span className="text-red-500">!</span>;
      default:
        return '⏳';
    }
  };

  return (
    <div className={`flex flex-col h-full bg-white border-r border-gray-200 ${className}`}>
      {/* Header */}
      <div className="p-4 border-b border-gray-200">
        <h2 className="text-lg font-semibold text-gray-900 mb-3">Conversations</h2>
        
        {/* Search */}
        <div className="relative mb-3">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search className="h-4 w-4 text-gray-400" />
          </div>
          <input
            type="text"
            placeholder="Search conversations..."
            value={state.searchQuery}
            onChange={handleSearchChange}
            className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md leading-5 bg-white placeholder-gray-500 focus:outline-none focus:placeholder-gray-400 focus:ring-1 focus:ring-green-500 focus:border-green-500 text-sm"
          />
        </div>

        {/* Filters */}
        <div className="flex space-x-1">
          {(['all', 'active', 'unread', 'closed'] as const).map((filter) => (
            <button
              key={filter}
              onClick={() => handleFilterChange(filter)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                state.filter === filter
                  ? 'bg-green-100 text-green-800'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
              }`}
            >
              {filter}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto">
        {state.loading && state.conversations.length === 0 ? (
          <div className="flex items-center justify-center p-8">
            <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
          </div>
        ) : state.error ? (
          <div className="p-4 text-center text-red-600">
            <p className="text-sm">{state.error}</p>
            <button
              onClick={() => loadConversations(true)}
              className="mt-2 text-xs text-green-600 hover:text-green-700"
            >
              Try again
            </button>
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="p-4 text-center text-gray-500">
            <MessageCircle className="w-8 h-8 mx-auto mb-2 text-gray-400" />
            <p className="text-sm">No conversations found</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {filteredConversations.map((conversation) => (
              <ConversationItem
                key={conversation.id}
                conversation={conversation}
                isSelected={conversation.id === selectedConversationId}
                onClick={() => onConversationSelect(conversation)}
                lastMessagePreview={getLastMessagePreview(conversation)}
                getMessageStatusIcon={getMessageStatusIcon}
              />
            ))}
            
            {/* Load More */}
            {state.hasMore && (
              <div className="p-4 text-center">
                <button
                  onClick={() => loadConversations(false)}
                  disabled={state.loading}
                  className="text-sm text-green-600 hover:text-green-700 disabled:opacity-50"
                >
                  {state.loading ? (
                    <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                  ) : (
                    'Load more'
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface ConversationItemProps {
  conversation: Conversation;
  isSelected: boolean;
  onClick: () => void;
  lastMessagePreview: string;
  getMessageStatusIcon: (message: Message) => React.ReactNode;
}

function ConversationItem({
  conversation,
  isSelected,
  onClick,
  lastMessagePreview,
  getMessageStatusIcon
}: ConversationItemProps) {
  const { contact, unreadCount, lastMessage, lastMessageAt } = conversation;

  return (
    <div
      onClick={onClick}
      className={`p-4 cursor-pointer hover:bg-gray-50 transition-colors ${
        isSelected ? 'bg-green-50 border-r-2 border-green-500' : ''
      }`}
    >
      <div className="flex items-start space-x-3">
        {/* Avatar */}
        <div className="flex-shrink-0">
          <div className="w-10 h-10 bg-gray-300 rounded-full flex items-center justify-center">
            <User className="w-6 h-6 text-gray-600" />
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-gray-900 truncate">
              {contact?.name || contact?.phone || 'Unknown Contact'}
            </h3>
            <div className="flex items-center space-x-2">
              {lastMessage && getMessageStatusIcon(lastMessage)}
              {lastMessageAt && (
                <span className="text-xs text-gray-500">
                  {formatDistanceToNow(new Date(lastMessageAt), { addSuffix: true })}
                </span>
              )}
            </div>
          </div>

          {/* Contact info */}
          {contact && (
            <div className="flex items-center space-x-4 mt-1">
              {contact.phone && (
                <div className="flex items-center space-x-1">
                  <Phone className="w-3 h-3 text-gray-400" />
                  <span className="text-xs text-gray-500">{contact.phone}</span>
                </div>
              )}
              {contact.email && (
                <div className="flex items-center space-x-1">
                  <Mail className="w-3 h-3 text-gray-400" />
                  <span className="text-xs text-gray-500">{contact.email}</span>
                </div>
              )}
            </div>
          )}

          {/* Last message */}
          <div className="flex items-center justify-between mt-2">
            <p className="text-sm text-gray-600 truncate">{lastMessagePreview}</p>
            {unreadCount > 0 && (
              <span className="inline-flex items-center justify-center px-2 py-1 text-xs font-bold leading-none text-white bg-green-600 rounded-full">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}