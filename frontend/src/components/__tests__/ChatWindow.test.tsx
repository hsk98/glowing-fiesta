import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WebSocketProvider } from '@/contexts/WebSocketContext';
import { AuthProvider } from '@/contexts/AuthContext';
import ChatWindow from '../ChatWindow';

// Mock components
jest.mock('../MessageList', () => {
  return function MockMessageList({ messages, onMessageRead }: any) {
    return (
      <div data-testid="message-list">
        {messages.map((msg: any) => (
          <div key={msg.id} data-testid={`message-${msg.id}`}>
            <span>{msg.content}</span>
            <button onClick={() => onMessageRead(msg.id)}>Mark as Read</button>
          </div>
        ))}
      </div>
    );
  };
});

jest.mock('../MessageInput', () => {
  return function MockMessageInput({ onSendMessage, disabled }: any) {
    return (
      <div data-testid="message-input">
        <input 
          data-testid="message-input-field"
          placeholder="Type a message..."
          disabled={disabled}
        />
        <button 
          data-testid="send-button"
          onClick={() => onSendMessage('Test message')}
          disabled={disabled}
        >
          Send
        </button>
      </div>
    );
  };
});

// Mock API service
const mockApiService = {
  getMessages: jest.fn(),
  sendMessage: jest.fn(),
  markMessageAsRead: jest.fn()
};

jest.mock('@/services/api', () => ({
  apiService: mockApiService
}));

// Test wrapper with providers
const TestWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false }
    }
  });

  const mockAuthContext = {
    user: {
      id: '550e8400-e29b-41d4-a716-446655440003',
      username: 'agent1',
      role: 'agent'
    },
    isAuthenticated: true,
    login: jest.fn(),
    logout: jest.fn(),
    token: 'mock-jwt-token'
  };

  const mockWebSocketContext = {
    socket: {
      emit: jest.fn(),
      on: jest.fn(),
      off: jest.fn()
    },
    isConnected: true,
    reconnect: jest.fn()
  };

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider value={mockAuthContext}>
        <WebSocketProvider value={mockWebSocketContext}>
          {children}
        </WebSocketProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

describe('ChatWindow', () => {
  const mockConversation = {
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
    lastMessageAt: '2024-01-01T12:00:00Z'
  };

  const mockMessages = [
    {
      id: '550e8400-e29b-41d4-a716-446655440050',
      content: 'Hello! I need help with your product.',
      direction: 'inbound',
      status: 'read',
      createdAt: '2024-01-01T12:00:00Z',
      fromNumber: '+5511999888777'
    },
    {
      id: '550e8400-e29b-41d4-a716-446655440051',
      content: 'How can we help you?',
      direction: 'outbound',
      status: 'delivered',
      createdAt: '2024-01-01T12:05:00Z',
      sentByUserName: 'Mike Agent'
    }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockApiService.getMessages.mockResolvedValue(mockMessages);
  });

  it('renders chat window with conversation details', async () => {
    render(
      <TestWrapper>
        <ChatWindow conversation={mockConversation} />
      </TestWrapper>
    );

    expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    expect(screen.getByText('+5511999888777')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByTestId('message-list')).toBeInTheDocument();
    expect(screen.getByTestId('message-input')).toBeInTheDocument();
  });

  it('loads and displays messages', async () => {
    render(
      <TestWrapper>
        <ChatWindow conversation={mockConversation} />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(mockApiService.getMessages).toHaveBeenCalledWith(mockConversation.id);
    });

    expect(screen.getByTestId(`message-${mockMessages[0].id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`message-${mockMessages[1].id}`)).toBeInTheDocument();
    expect(screen.getByText(mockMessages[0].content)).toBeInTheDocument();
    expect(screen.getByText(mockMessages[1].content)).toBeInTheDocument();
  });

  it('sends message when user submits', async () => {
    mockApiService.sendMessage.mockResolvedValue({
      id: 'new-message-id',
      success: true
    });

    render(
      <TestWrapper>
        <ChatWindow conversation={mockConversation} />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByTestId('send-button')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('send-button'));

    await waitFor(() => {
      expect(mockApiService.sendMessage).toHaveBeenCalledWith(
        mockConversation.id,
        {
          content: 'Test message',
          type: 'text'
        }
      );
    });
  });

  it('marks messages as read when clicked', async () => {
    mockApiService.markMessageAsRead.mockResolvedValue({ success: true });

    render(
      <TestWrapper>
        <ChatWindow conversation={mockConversation} />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByTestId(`message-${mockMessages[0].id}`)).toBeInTheDocument();
    });

    const markReadButton = screen.getAllByText('Mark as Read')[0];
    fireEvent.click(markReadButton);

    await waitFor(() => {
      expect(mockApiService.markMessageAsRead).toHaveBeenCalledWith(
        mockConversation.id,
        mockMessages[0].id
      );
    });
  });

  it('disables input when conversation is closed', () => {
    const closedConversation = {
      ...mockConversation,
      status: 'closed'
    };

    render(
      <TestWrapper>
        <ChatWindow conversation={closedConversation} />
      </TestWrapper>
    );

    expect(screen.getByTestId('message-input-field')).toBeDisabled();
    expect(screen.getByTestId('send-button')).toBeDisabled();
    expect(screen.getByText('Closed')).toBeInTheDocument();
  });

  it('shows loading state while fetching messages', () => {
    mockApiService.getMessages.mockImplementation(
      () => new Promise(resolve => setTimeout(() => resolve(mockMessages), 1000))
    );

    render(
      <TestWrapper>
        <ChatWindow conversation={mockConversation} />
      </TestWrapper>
    );

    expect(screen.getByTestId('loading-messages')).toBeInTheDocument();
  });

  it('handles message loading error', async () => {
    mockApiService.getMessages.mockRejectedValue(new Error('Failed to load messages'));

    render(
      <TestWrapper>
        <ChatWindow conversation={mockConversation} />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText(/Failed to load messages/)).toBeInTheDocument();
    });

    // Should show retry button
    expect(screen.getByText('Retry')).toBeInTheDocument();
  });

  it('handles message sending error', async () => {
    mockApiService.sendMessage.mockRejectedValue(new Error('Failed to send message'));

    render(
      <TestWrapper>
        <ChatWindow conversation={mockConversation} />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByTestId('send-button')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('send-button'));

    await waitFor(() => {
      expect(screen.getByText(/Failed to send message/)).toBeInTheDocument();
    });
  });

  it('updates messages in real-time via WebSocket', async () => {
    const mockWebSocket = {
      emit: jest.fn(),
      on: jest.fn(),
      off: jest.fn()
    };

    const TestWrapperWithSocket: React.FC<{ children: React.ReactNode }> = ({ children }) => {
      const queryClient = new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false }
        }
      });

      return (
        <QueryClientProvider client={queryClient}>
          <AuthProvider value={{
            user: { id: '550e8400-e29b-41d4-a716-446655440003', username: 'agent1', role: 'agent' },
            isAuthenticated: true,
            login: jest.fn(),
            logout: jest.fn(),
            token: 'mock-jwt-token'
          }}>
            <WebSocketProvider value={{
              socket: mockWebSocket,
              isConnected: true,
              reconnect: jest.fn()
            }}>
              {children}
            </WebSocketProvider>
          </AuthProvider>
        </QueryClientProvider>
      );
    };

    render(
      <TestWrapperWithSocket>
        <ChatWindow conversation={mockConversation} />
      </TestWrapperWithSocket>
    );

    // Verify WebSocket subscription
    expect(mockWebSocket.on).toHaveBeenCalledWith(
      `conversation:${mockConversation.id}:message`,
      expect.any(Function)
    );

    // Simulate receiving a new message
    const newMessage = {
      id: 'new-realtime-message',
      content: 'New message via WebSocket',
      direction: 'inbound',
      status: 'delivered',
      createdAt: new Date().toISOString()
    };

    const messageHandler = mockWebSocket.on.mock.calls.find(
      call => call[0] === `conversation:${mockConversation.id}:message`
    )[1];

    messageHandler(newMessage);

    await waitFor(() => {
      expect(screen.getByText('New message via WebSocket')).toBeInTheDocument();
    });
  });

  it('shows typing indicator when contact is typing', async () => {
    const mockWebSocket = {
      emit: jest.fn(),
      on: jest.fn(),
      off: jest.fn()
    };

    const TestWrapperWithSocket: React.FC<{ children: React.ReactNode }> = ({ children }) => {
      const queryClient = new QueryClient();
      
      return (
        <QueryClientProvider client={queryClient}>
          <AuthProvider value={{
            user: { id: '550e8400-e29b-41d4-a716-446655440003', username: 'agent1', role: 'agent' },
            isAuthenticated: true,
            login: jest.fn(),
            logout: jest.fn(),
            token: 'mock-jwt-token'
          }}>
            <WebSocketProvider value={{
              socket: mockWebSocket,
              isConnected: true,
              reconnect: jest.fn()
            }}>
              {children}
            </WebSocketProvider>
          </AuthProvider>
        </QueryClientProvider>
      );
    };

    render(
      <TestWrapperWithSocket>
        <ChatWindow conversation={mockConversation} />
      </TestWrapperWithSocket>
    );

    // Simulate typing event
    const typingHandler = mockWebSocket.on.mock.calls.find(
      call => call[0] === `conversation:${mockConversation.id}:typing`
    )[1];

    typingHandler({ isTyping: true, contactName: 'Carlos Silva' });

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva is typing...')).toBeInTheDocument();
    });

    // Stop typing
    typingHandler({ isTyping: false, contactName: 'Carlos Silva' });

    await waitFor(() => {
      expect(screen.queryByText('Carlos Silva is typing...')).not.toBeInTheDocument();
    });
  });

  it('handles conversation assignment', async () => {
    const mockApiAssignConversation = jest.fn().mockResolvedValue({ success: true });
    
    jest.doMock('@/services/api', () => ({
      apiService: {
        ...mockApiService,
        assignConversation: mockApiAssignConversation
      }
    }));

    render(
      <TestWrapper>
        <ChatWindow conversation={mockConversation} />
      </TestWrapper>
    );

    const assignButton = screen.getByText('Assign to Me');
    fireEvent.click(assignButton);

    await waitFor(() => {
      expect(mockApiAssignConversation).toHaveBeenCalledWith(
        mockConversation.id,
        '550e8400-e29b-41d4-a716-446655440003'
      );
    });
  });

  it('displays unread message count', () => {
    render(
      <TestWrapper>
        <ChatWindow conversation={mockConversation} />
      </TestWrapper>
    );

    expect(screen.getByText('2')).toBeInTheDocument(); // unread count badge
  });
});