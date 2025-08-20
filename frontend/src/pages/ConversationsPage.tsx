/**
 * Conversations Page Component
 * Main chat interface with conversation list and chat window
 */

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import ConversationList from '@/components/ConversationList';
import ChatWindow from '@/components/ChatWindow';
import { MessageCircle } from 'lucide-react';
import type { Conversation } from '@/types/api';

export default function ConversationsPage() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null);

  // Update selected conversation when URL changes
  useEffect(() => {
    if (conversationId && selectedConversation?.id !== conversationId) {
      // Clear selection if the URL doesn't match current selection
      setSelectedConversation(null);
    }
  }, [conversationId, selectedConversation]);

  const handleConversationSelect = (conversation: Conversation) => {
    setSelectedConversation(conversation);
    navigate(`/conversations/${conversation.id}`);
  };

  const handleConversationUpdate = (updatedConversation: Conversation) => {
    setSelectedConversation(updatedConversation);
  };

  return (
    <div className="flex h-full">
      {/* Conversation List Sidebar */}
      <div className="w-80 flex-shrink-0">
        <ConversationList
          selectedConversationId={selectedConversation?.id}
          onConversationSelect={handleConversationSelect}
        />
      </div>

      {/* Chat Window */}
      <div className="flex-1">
        {selectedConversation ? (
          <ChatWindow
            conversation={selectedConversation}
            onConversationUpdate={handleConversationUpdate}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center bg-gray-50">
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
        )}
      </div>
    </div>
  );
}