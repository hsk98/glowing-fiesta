/**
 * Chat Window Component
 * Main chat interface with message display and input
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { apiClient } from '@/services/api';
import { socketClient } from '@/services/socket';
import MessageBubble from './MessageBubble';
import { 
  Send, 
  Paperclip, 
  Smile, 
  MoreVertical,
  Phone,
  Video,
  Info,
  User,
  Loader2,
  AlertCircle,
  ArrowDown
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import type { Conversation, Message, SendMessageRequest } from '@/types/api';
import toast from 'react-hot-toast';

interface ChatWindowProps {
  conversation: Conversation | null;
  onConversationUpdate?: (conversation: Conversation) => void;
  className?: string;
}

interface ChatState {
  messages: Message[];
  loading: boolean;
  sending: boolean;
  error: string | null;
  hasMore: boolean;
  page: number;
  newMessageContent: string;
  showScrollButton: boolean;
  typingIndicator: boolean;
}

export default function ChatWindow({
  conversation,
  onConversationUpdate,
  className = ''
}: ChatWindowProps) {
  const [state, setState] = useState<ChatState>({
    messages: [],
    loading: false,
    sending: false,
    error: null,
    hasMore: true,
    page: 1,
    newMessageContent: '',
    showScrollButton: false,
    typingIndicator: false
  });

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Load messages when conversation changes
  useEffect(() => {
    if (conversation) {
      loadMessages(true);
    } else {
      setState(prev => ({ ...prev, messages: [], page: 1 }));
    }
  }, [conversation?.id]);

  // Listen for real-time message updates
  useEffect(() => {
    if (!conversation) return;

    // Join the conversation room
    socketClient.joinConversation(conversation.id);

    const unsubscribeMessage = socketClient.on('messageReceived', (message: Message) => {
      if (message.conversationId === conversation.id) {
        addNewMessage(message);
        markMessagesAsRead();
      }
    });

    const unsubscribeMessageSent = socketClient.on('messageSent', (data) => {
      // Handle message sent confirmation
      updateMessageWithConfirmation(data.tempId, data.messageId);
    });

    const unsubscribeStatus = socketClient.on('messageStatusUpdate', (data) => {
      updateMessageStatus(data.messageId, data.status);
    });

    const unsubscribeTypingStart = socketClient.on('typingStart', (data) => {
      if (data.conversationId === conversation.id) {
        setState(prev => ({ ...prev, typingIndicator: true }));
      }
    });

    const unsubscribeTypingStop = socketClient.on('typingStop', (data) => {
      if (data.conversationId === conversation.id) {
        setState(prev => ({ ...prev, typingIndicator: false }));
      }
    });

    return () => {
      unsubscribeMessage();
      unsubscribeMessageSent();
      unsubscribeStatus();
      unsubscribeTypingStart();
      unsubscribeTypingStop();
      
      // Leave the conversation room
      socketClient.leaveConversation(conversation.id);
    };
  }, [conversation?.id]);

  // Handle scroll events
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;

    const handleScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = container;
      const isNearBottom = scrollHeight - scrollTop - clientHeight < 100;
      
      setState(prev => ({
        ...prev,
        showScrollButton: !isNearBottom
      }));

      // Load more messages when scrolling to top
      if (scrollTop === 0 && state.hasMore && !state.loading) {
        loadMessages(false);
      }
    };

    container.addEventListener('scroll', handleScroll);
    return () => container.removeEventListener('scroll', handleScroll);
  }, [state.hasMore, state.loading]);

  // Auto-scroll to bottom when new messages arrive
  const scrollToBottom = useCallback((force = false) => {
    if (messagesEndRef.current) {
      const container = messagesContainerRef.current;
      if (container && (force || !state.showScrollButton)) {
        messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [state.showScrollButton]);

  // Load messages from API
  const loadMessages = async (reset = false) => {
    if (!conversation) return;

    const page = reset ? 1 : state.page;
    setState(prev => ({ ...prev, loading: true, error: null }));

    try {
      const response = await apiClient.getConversationMessages(conversation.id, {
        page,
        limit: 50
      });

      const newMessages = response.messages || [];

      setState(prev => ({
        ...prev,
        messages: reset ? newMessages : [...newMessages, ...prev.messages],
        loading: false,
        hasMore: newMessages.length === 50,
        page: page + 1
      }));

      if (reset) {
        setTimeout(() => scrollToBottom(true), 100);
        markMessagesAsRead();
      }

    } catch (error: any) {
      const errorMessage = error.response?.data?.error || 'Failed to load messages';
      setState(prev => ({
        ...prev,
        loading: false,
        error: errorMessage
      }));
    }
  };

  // Add new message to the list
  const addNewMessage = (message: Message) => {
    setState(prev => ({
      ...prev,
      messages: [...prev.messages, message]
    }));
    
    setTimeout(() => scrollToBottom(), 100);
  };

  // Update message with confirmation (for temp messages)
  const updateMessageWithConfirmation = (tempId: string | undefined, messageId: string) => {
    if (!tempId) return;
    
    setState(prev => ({
      ...prev,
      messages: prev.messages.map(msg =>
        msg.tempId === tempId ? { ...msg, id: messageId, status: 'sent' } : msg
      )
    }));
  };

  // Update message status
  const updateMessageStatus = (messageId: string, status: Message['status']) => {
    setState(prev => ({
      ...prev,
      messages: prev.messages.map(msg =>
        msg.id === messageId ? { ...msg, status } : msg
      )
    }));
  };

  // Mark messages as read
  const markMessagesAsRead = async () => {
    if (!conversation) return;

    try {
      // This will be handled by the API when we load messages
      // The backend should automatically mark messages as read
      if (onConversationUpdate) {
        onConversationUpdate({
          ...conversation,
          unreadCount: 0
        });
      }
    } catch (error) {
      console.error('Failed to mark messages as read:', error);
    }
  };

  // Send message
  const sendMessage = async () => {
    if (!conversation || !state.newMessageContent.trim() || state.sending) {
      return;
    }

    const content = state.newMessageContent.trim();
    const tempId = `temp_${Date.now()}_${Math.random()}`;
    
    setState(prev => ({ 
      ...prev, 
      sending: true, 
      newMessageContent: '' 
    }));

    // Create optimistic message
    const optimisticMessage: Message = {
      id: '',
      tempId,
      conversationId: conversation.id,
      content,
      type: 'text',
      direction: 'outbound',
      status: 'sending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      metadata: {}
    };

    // Add optimistic message to UI
    setState(prev => ({
      ...prev,
      messages: [...prev.messages, optimisticMessage]
    }));

    // Scroll to bottom to show new message
    setTimeout(() => scrollToBottom(), 100);

    try {
      // Send via Socket.io for real-time delivery
      socketClient.sendMessage({
        conversationId: conversation.id,
        content,
        type: 'text',
        tempId
      });

      // Also send via API as fallback
      const messageData: SendMessageRequest = {
        content,
        type: 'text',
        instanceId: conversation.whatsappInstanceId
      };

      await apiClient.sendMessage(conversation.id, messageData);
      
    } catch (error: any) {
      const errorMessage = error.response?.data?.error || 'Failed to send message';
      toast.error(errorMessage);
      
      // Remove the optimistic message on error
      setState(prev => ({
        ...prev,
        messages: prev.messages.filter(msg => msg.tempId !== tempId),
        newMessageContent: content
      }));
    } finally {
      setState(prev => ({ ...prev, sending: false }));
      inputRef.current?.focus();
    }
  };

  // Handle input changes
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setState(prev => ({ ...prev, newMessageContent: value }));

    // Send typing indicator
    if (conversation && value.trim()) {
      socketClient.startTyping(conversation.id);
      
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      
      typingTimeoutRef.current = setTimeout(() => {
        socketClient.stopTyping(conversation.id);
      }, 1000);
    } else if (conversation) {
      socketClient.stopTyping(conversation.id);
    }
  };

  // Handle key press
  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // Group messages by sender and time
  const groupedMessages = state.messages.reduce((groups: Message[][], message, index) => {
    const previousMessage = state.messages[index - 1];
    const shouldGroup = previousMessage && 
      previousMessage.direction === message.direction &&
      new Date(message.createdAt).getTime() - new Date(previousMessage.createdAt).getTime() < 60000; // 1 minute

    if (shouldGroup && groups.length > 0) {
      groups[groups.length - 1].push(message);
    } else {
      groups.push([message]);
    }
    
    return groups;
  }, []);

  if (!conversation) {
    return (
      <div className={`flex-1 flex items-center justify-center bg-gray-50 ${className}`}>
        <div className="text-center">
          <MessageCircle className="w-12 h-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">
            Select a conversation
          </h3>
          <p className="text-gray-600">
            Choose a conversation from the list to start messaging
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col h-full bg-white ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-gray-200 bg-white">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-gray-300 rounded-full flex items-center justify-center">
            <User className="w-6 h-6 text-gray-600" />
          </div>
          <div>
            <h3 className="text-lg font-medium text-gray-900">
              {conversation.contact?.name || conversation.contact?.phone || 'Unknown Contact'}
            </h3>
            <div className="flex items-center space-x-2 text-sm text-gray-500">
              {conversation.contact?.phone && (
                <span>{conversation.contact.phone}</span>
              )}
              {conversation.status && (
                <>
                  <span>•</span>
                  <span className="capitalize">{conversation.status}</span>
                </>
              )}
              {conversation.lastMessageAt && (
                <>
                  <span>•</span>
                  <span>
                    Last seen {formatDistanceToNow(new Date(conversation.lastMessageAt), { addSuffix: true })}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <button className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100">
            <Phone className="w-5 h-5" />
          </button>
          <button className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100">
            <Video className="w-5 h-5" />
          </button>
          <button className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100">
            <Info className="w-5 h-5" />
          </button>
          <button className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100">
            <MoreVertical className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div 
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto p-4 space-y-4"
      >
        {state.loading && state.messages.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
          </div>
        ) : state.error ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-2" />
              <p className="text-red-600">{state.error}</p>
              <button
                onClick={() => loadMessages(true)}
                className="mt-2 text-sm text-green-600 hover:text-green-700"
              >
                Try again
              </button>
            </div>
          </div>
        ) : (
          <>
            {state.loading && state.messages.length > 0 && (
              <div className="flex justify-center py-2">
                <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
              </div>
            )}
            
            {groupedMessages.map((messageGroup, groupIndex) => (
              <div key={groupIndex}>
                {messageGroup.map((message, messageIndex) => (
                  <MessageBubble
                    key={message.id}
                    message={message}
                    isGrouped={messageIndex > 0}
                    showTimestamp={messageIndex === messageGroup.length - 1}
                  />
                ))}
              </div>
            ))}

            {state.typingIndicator && (
              <div className="flex items-center space-x-2 text-gray-500">
                <div className="w-8 h-8 bg-gray-300 rounded-full flex items-center justify-center">
                  <User className="w-5 h-5 text-gray-600" />
                </div>
                <div className="flex space-x-1">
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" />
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }} />
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }} />
                </div>
              </div>
            )}
            
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Scroll to bottom button */}
      {state.showScrollButton && (
        <div className="absolute bottom-20 right-6">
          <button
            onClick={() => scrollToBottom(true)}
            className="w-10 h-10 bg-green-600 text-white rounded-full shadow-lg hover:bg-green-700 flex items-center justify-center"
          >
            <ArrowDown className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Message Input */}
      <div className="border-t border-gray-200 p-4 bg-white">
        <div className="flex items-end space-x-3">
          <button className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100">
            <Paperclip className="w-5 h-5" />
          </button>
          
          <div className="flex-1">
            <textarea
              ref={inputRef}
              value={state.newMessageContent}
              onChange={handleInputChange}
              onKeyPress={handleKeyPress}
              placeholder="Type a message..."
              rows={1}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent resize-none"
              disabled={state.sending}
            />
          </div>

          <button className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100">
            <Smile className="w-5 h-5" />
          </button>

          <button
            onClick={sendMessage}
            disabled={!state.newMessageContent.trim() || state.sending}
            className="p-2 bg-green-600 text-white rounded-full hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {state.sending ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Send className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}