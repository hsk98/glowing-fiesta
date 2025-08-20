import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import ChatPage from '@/pages/ChatPage';

// Mock WebSocket
const mockSocket = {
  on: jest.fn(),
  off: jest.fn(),
  emit: jest.fn(),
  connected: true
};

// Mock API service
const mockApiService = {
  getConversations: jest.fn(),
  getMessages: jest.fn(),
  sendMessage: jest.fn(),
  markMessageAsRead: jest.fn(),
  markConversationAsRead: jest.fn(),
  assignConversation: jest.fn(),
  createConversation: jest.fn()
};

jest.mock('@/services/api', () => ({
  apiService: mockApiService
}));

jest.mock('socket.io-client', () => ({
  io: () => mockSocket
}));

// Test wrapper with all providers
const TestWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false }
    }
  });

  return (
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        {children}
      </QueryClientProvider>
    </BrowserRouter>
  );
};

describe('Chat Integration Tests', () => {
  const user = userEvent.setup();

  const mockConversations = [
    {
      id: '550e8400-e29b-41d4-a716-446655440040',
      title: 'Enterprise Software Inquiry',
      status: 'active',
      contact: {
        id: '550e8400-e29b-41d4-a716-446655440030',
        name: 'Carlos Silva',
        phone: '+5511999888777',
        avatar: null
      },
      unreadCount: 2,
      lastMessageAt: '2024-01-01T12:00:00Z',
      lastMessage: 'Hello! I need help with your product.',
      assignedTo: null,
      priority: 1
    },
    {
      id: '550e8400-e29b-41d4-a716-446655440041',
      title: 'CRM Integration Questions',
      status: 'active',
      contact: {
        id: '550e8400-e29b-41d4-a716-446655440031',
        name: 'Maria Santos',
        phone: '+5511888777666',
        avatar: null
      },
      unreadCount: 1,
      lastMessageAt: '2024-01-01T11:00:00Z',
      lastMessage: 'Can you help me with the integration?',
      assignedTo: '550e8400-e29b-41d4-a716-446655440004',
      priority: 0
    }
  ];

  const mockMessages = [
    {
      id: '550e8400-e29b-41d4-a716-446655440050',
      conversationId: '550e8400-e29b-41d4-a716-446655440040',
      content: 'Hello! I need help with your product.',
      direction: 'inbound',
      status: 'read',
      createdAt: '2024-01-01T12:00:00Z',
      fromNumber: '+5511999888777',
      type: 'text'
    },
    {
      id: '550e8400-e29b-41d4-a716-446655440051',
      conversationId: '550e8400-e29b-41d4-a716-446655440040',
      content: 'How can we help you today?',
      direction: 'outbound',
      status: 'delivered',
      createdAt: '2024-01-01T12:05:00Z',
      sentByUserName: 'Mike Agent',
      type: 'text'
    }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    
    mockApiService.getConversations.mockResolvedValue({
      data: mockConversations,
      pagination: {
        page: 1,
        limit: 20,
        total: mockConversations.length,
        totalPages: 1
      }
    });

    mockApiService.getMessages.mockResolvedValue(mockMessages);
    mockApiService.sendMessage.mockResolvedValue({
      id: 'new-message-id',
      success: true
    });
  });

  it('renders complete chat interface', async () => {
    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    // Should show conversation list
    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
      expect(screen.getByText('Maria Santos')).toBeInTheDocument();
    });

    // Should show search and filters
    expect(screen.getByPlaceholderText('Search conversations...')).toBeInTheDocument();
    expect(screen.getByText('All')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('Unassigned')).toBeInTheDocument();
  });

  it('loads and displays conversation messages when selected', async () => {
    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Click on first conversation
    const conversationItem = screen.getByTestId(`conversation-${mockConversations[0].id}`);
    await user.click(conversationItem);

    // Should load messages
    await waitFor(() => {
      expect(mockApiService.getMessages).toHaveBeenCalledWith(mockConversations[0].id);
    });

    // Should display messages
    expect(screen.getByText('Hello! I need help with your product.')).toBeInTheDocument();
    expect(screen.getByText('How can we help you today?')).toBeInTheDocument();

    // Should show conversation details in header
    expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    expect(screen.getByText('+5511999888777')).toBeInTheDocument();
  });

  it('sends message and updates UI optimistically', async () => {
    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Select conversation
    const conversationItem = screen.getByTestId(`conversation-${mockConversations[0].id}`);
    await user.click(conversationItem);

    await waitFor(() => {
      expect(screen.getByText('Hello! I need help with your product.')).toBeInTheDocument();
    });

    // Type and send message
    const messageInput = screen.getByPlaceholderText('Type a message...');
    await user.type(messageInput, 'Thank you for contacting us!');

    const sendButton = screen.getByRole('button', { name: /send/i });
    await user.click(sendButton);

    // Should show optimistic update
    expect(screen.getByText('Thank you for contacting us!')).toBeInTheDocument();

    // Should call API
    await waitFor(() => {
      expect(mockApiService.sendMessage).toHaveBeenCalledWith(
        mockConversations[0].id,
        {
          content: 'Thank you for contacting us!',
          type: 'text'
        }
      );
    });

    // Input should be cleared
    expect(messageInput).toHaveValue('');
  });

  it('handles real-time message updates via WebSocket', async () => {
    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Select conversation
    const conversationItem = screen.getByTestId(`conversation-${mockConversations[0].id}`);
    await user.click(conversationItem);

    await waitFor(() => {
      expect(screen.getByText('Hello! I need help with your product.')).toBeInTheDocument();
    });

    // Verify WebSocket listeners are set up
    expect(mockSocket.on).toHaveBeenCalledWith(
      `conversation:${mockConversations[0].id}:message`,
      expect.any(Function)
    );

    // Simulate incoming message
    const messageHandler = mockSocket.on.mock.calls.find(
      call => call[0] === `conversation:${mockConversations[0].id}:message`
    )[1];

    const newMessage = {
      id: 'realtime-message-id',
      conversationId: mockConversations[0].id,
      content: 'I have a specific question about pricing.',
      direction: 'inbound',
      status: 'delivered',
      createdAt: new Date().toISOString(),
      fromNumber: '+5511999888777',
      type: 'text'
    };

    messageHandler(newMessage);

    // Should display new message
    await waitFor(() => {
      expect(screen.getByText('I have a specific question about pricing.')).toBeInTheDocument();
    });
  });

  it('updates conversation list when new message arrives', async () => {
    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Verify conversation list WebSocket listeners
    expect(mockSocket.on).toHaveBeenCalledWith(
      'conversation:updated',
      expect.any(Function)
    );

    // Simulate conversation update
    const conversationHandler = mockSocket.on.mock.calls.find(
      call => call[0] === 'conversation:updated'
    )[1];

    const updatedConversation = {
      ...mockConversations[0],
      unreadCount: 3,
      lastMessage: 'Latest message from customer',
      lastMessageAt: new Date().toISOString()
    };

    conversationHandler(updatedConversation);

    // Should update conversation in list
    await waitFor(() => {
      expect(screen.getByText('Latest message from customer')).toBeInTheDocument();
      expect(screen.getByText('3')).toBeInTheDocument(); // Updated unread count
    });
  });

  it('filters conversations by status', async () => {
    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Click on Active filter
    const activeFilter = screen.getByText('Active');
    await user.click(activeFilter);

    await waitFor(() => {
      expect(mockApiService.getConversations).toHaveBeenCalledWith({
        status: 'active',
        page: 1,
        limit: 20
      });
    });

    // Filter should be highlighted
    expect(activeFilter).toHaveClass('active');
  });

  it('searches conversations by contact name', async () => {
    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Search conversations...');
    await user.type(searchInput, 'Carlos');

    // Should trigger search with debounce
    await waitFor(() => {
      expect(mockApiService.getConversations).toHaveBeenCalledWith({
        search: 'Carlos',
        page: 1,
        limit: 20
      });
    }, { timeout: 2000 });
  });

  it('assigns conversation to agent', async () => {
    mockApiService.assignConversation.mockResolvedValue({ success: true });

    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Select unassigned conversation
    const conversationItem = screen.getByTestId(`conversation-${mockConversations[0].id}`);
    await user.click(conversationItem);

    await waitFor(() => {
      expect(screen.getByText('Hello! I need help with your product.')).toBeInTheDocument();
    });

    // Click assign button
    const assignButton = screen.getByText('Assign to Me');
    await user.click(assignButton);

    await waitFor(() => {
      expect(mockApiService.assignConversation).toHaveBeenCalledWith(
        mockConversations[0].id,
        expect.any(String) // Current user ID
      );
    });

    // Should show success feedback
    expect(screen.getByText(/assigned successfully/i)).toBeInTheDocument();
  });

  it('handles message sending errors gracefully', async () => {
    mockApiService.sendMessage.mockRejectedValue(new Error('Network error'));

    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Select conversation
    const conversationItem = screen.getByTestId(`conversation-${mockConversations[0].id}`);
    await user.click(conversationItem);

    await waitFor(() => {
      expect(screen.getByText('Hello! I need help with your product.')).toBeInTheDocument();
    });

    // Try to send message
    const messageInput = screen.getByPlaceholderText('Type a message...');
    await user.type(messageInput, 'Test message');

    const sendButton = screen.getByRole('button', { name: /send/i });
    await user.click(sendButton);

    // Should show error message
    await waitFor(() => {
      expect(screen.getByText(/failed to send message/i)).toBeInTheDocument();
    });

    // Should show retry option
    expect(screen.getByText('Retry')).toBeInTheDocument();
  });

  it('shows typing indicators', async () => {
    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Select conversation
    const conversationItem = screen.getByTestId(`conversation-${mockConversations[0].id}`);
    await user.click(conversationItem);

    await waitFor(() => {
      expect(screen.getByText('Hello! I need help with your product.')).toBeInTheDocument();
    });

    // Simulate typing event
    const typingHandler = mockSocket.on.mock.calls.find(
      call => call[0] === `conversation:${mockConversations[0].id}:typing`
    )[1];

    typingHandler({ isTyping: true, contactName: 'Carlos Silva' });

    // Should show typing indicator
    await waitFor(() => {
      expect(screen.getByText('Carlos Silva is typing...')).toBeInTheDocument();
    });

    // Stop typing
    typingHandler({ isTyping: false, contactName: 'Carlos Silva' });

    await waitFor(() => {
      expect(screen.queryByText('Carlos Silva is typing...')).not.toBeInTheDocument();
    });
  });

  it('handles pagination in conversation list', async () => {
    // Mock paginated response
    mockApiService.getConversations.mockResolvedValueOnce({
      data: [mockConversations[0]],
      pagination: {
        page: 1,
        limit: 1,
        total: 2,
        totalPages: 2
      }
    });

    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Mock next page
    mockApiService.getConversations.mockResolvedValueOnce({
      data: [mockConversations[1]],
      pagination: {
        page: 2,
        limit: 1,
        total: 2,
        totalPages: 2
      }
    });

    // Scroll to bottom to load more
    const conversationList = screen.getByTestId('conversation-list-container');
    fireEvent.scroll(conversationList, { target: { scrollTop: 1000 } });

    await waitFor(() => {
      expect(screen.getByText('Maria Santos')).toBeInTheDocument();
    });
  });

  it('maintains conversation selection across updates', async () => {
    render(
      <TestWrapper>
        <ChatPage />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Select conversation
    const conversationItem = screen.getByTestId(`conversation-${mockConversations[0].id}`);
    await user.click(conversationItem);

    await waitFor(() => {
      expect(screen.getByText('Hello! I need help with your product.')).toBeInTheDocument();
    });

    // Simulate conversation list update
    const conversationHandler = mockSocket.on.mock.calls.find(
      call => call[0] === 'conversation:updated'
    )[1];

    conversationHandler({
      ...mockConversations[0],
      lastMessage: 'Updated message'
    });

    // Should still show selected conversation
    await waitFor(() => {
      expect(screen.getByText('Updated message')).toBeInTheDocument();
    });

    // Messages should still be visible
    expect(screen.getByText('Hello! I need help with your product.')).toBeInTheDocument();
  });
});