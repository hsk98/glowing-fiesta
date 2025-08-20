import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import ConversationList from '../ConversationList';

// Mock API service
const mockApiService = {
  getConversations: jest.fn(),
  markConversationAsRead: jest.fn(),
  assignConversation: jest.fn()
};

jest.mock('@/services/api', () => ({
  apiService: mockApiService
}));

// Test wrapper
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

describe('ConversationList', () => {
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
    },
    {
      id: '550e8400-e29b-41d4-a716-446655440042',
      title: 'Technical Support Request',
      status: 'closed',
      contact: {
        id: '550e8400-e29b-41d4-a716-446655440032',
        name: 'João Oliveira',
        phone: '+5511777666555',
        avatar: null
      },
      unreadCount: 0,
      lastMessageAt: '2024-01-01T10:00:00Z',
      lastMessage: 'Issue resolved, thank you!',
      assignedTo: '550e8400-e29b-41d4-a716-446655440003',
      priority: 2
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
  });

  it('renders conversation list with all conversations', async () => {
    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
      expect(screen.getByText('Maria Santos')).toBeInTheDocument();
      expect(screen.getByText('João Oliveira')).toBeInTheDocument();
    });

    // Check conversation details
    expect(screen.getByText('Enterprise Software Inquiry')).toBeInTheDocument();
    expect(screen.getByText('Hello! I need help with your product.')).toBeInTheDocument();
    expect(screen.getByText('+5511999888777')).toBeInTheDocument();
  });

  it('shows unread count badges', async () => {
    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      // Should show unread count badges
      expect(screen.getByText('2')).toBeInTheDocument(); // Carlos Silva
      expect(screen.getByText('1')).toBeInTheDocument(); // Maria Santos
      // João Oliveira should not have badge (unreadCount: 0)
    });
  });

  it('displays conversation status indicators', async () => {
    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Active')).toHaveLength(2);
      expect(screen.getByText('Closed')).toBeInTheDocument();
    });
  });

  it('shows priority indicators', async () => {
    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      // High priority (Carlos Silva)
      expect(screen.getByTestId('priority-high')).toBeInTheDocument();
      
      // Normal priority (Maria Santos) - no special indicator
      expect(screen.queryByTestId('priority-normal')).toBeInTheDocument();
      
      // Urgent priority (João Oliveira)
      expect(screen.getByTestId('priority-urgent')).toBeInTheDocument();
    });
  });

  it('filters conversations by status', async () => {
    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Click on "Active" filter
    const activeFilter = screen.getByTestId('filter-active');
    fireEvent.click(activeFilter);

    await waitFor(() => {
      expect(mockApiService.getConversations).toHaveBeenCalledWith({
        status: 'active',
        page: 1,
        limit: 20
      });
    });
  });

  it('filters conversations by assigned status', async () => {
    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Click on "Unassigned" filter
    const unassignedFilter = screen.getByTestId('filter-unassigned');
    fireEvent.click(unassignedFilter);

    await waitFor(() => {
      expect(mockApiService.getConversations).toHaveBeenCalledWith({
        assigned: false,
        page: 1,
        limit: 20
      });
    });
  });

  it('searches conversations by contact name or phone', async () => {
    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    const searchInput = screen.getByPlaceholderText('Search conversations...');
    fireEvent.change(searchInput, { target: { value: 'Carlos' } });

    // Debounced search should trigger after delay
    await waitFor(() => {
      expect(mockApiService.getConversations).toHaveBeenCalledWith({
        search: 'Carlos',
        page: 1,
        limit: 20
      });
    }, { timeout: 2000 });
  });

  it('selects conversation on click', async () => {
    const onConversationSelect = jest.fn();

    render(
      <TestWrapper>
        <ConversationList onConversationSelect={onConversationSelect} />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    const conversationItem = screen.getByTestId(`conversation-${mockConversations[0].id}`);
    fireEvent.click(conversationItem);

    expect(onConversationSelect).toHaveBeenCalledWith(mockConversations[0]);
  });

  it('marks conversation as read when clicked', async () => {
    mockApiService.markConversationAsRead.mockResolvedValue({ success: true });

    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    const conversationItem = screen.getByTestId(`conversation-${mockConversations[0].id}`);
    fireEvent.click(conversationItem);

    await waitFor(() => {
      expect(mockApiService.markConversationAsRead).toHaveBeenCalledWith(
        mockConversations[0].id
      );
    });
  });

  it('shows loading state', () => {
    mockApiService.getConversations.mockImplementation(
      () => new Promise(resolve => setTimeout(() => resolve({ data: [], pagination: {} }), 1000))
    );

    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    expect(screen.getByTestId('conversations-loading')).toBeInTheDocument();
    expect(screen.getByText('Loading conversations...')).toBeInTheDocument();
  });

  it('handles loading error', async () => {
    mockApiService.getConversations.mockRejectedValue(new Error('Failed to load conversations'));

    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText(/Failed to load conversations/)).toBeInTheDocument();
    });

    // Should show retry button
    expect(screen.getByText('Retry')).toBeInTheDocument();
  });

  it('shows empty state when no conversations', async () => {
    mockApiService.getConversations.mockResolvedValue({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }
    });

    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('No conversations found')).toBeInTheDocument();
      expect(screen.getByText('Start a new conversation or adjust your filters')).toBeInTheDocument();
    });
  });

  it('loads more conversations on scroll', async () => {
    // Mock initial load
    mockApiService.getConversations.mockResolvedValueOnce({
      data: mockConversations.slice(0, 2),
      pagination: { page: 1, limit: 2, total: 3, totalPages: 2 }
    });

    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
      expect(screen.getByText('Maria Santos')).toBeInTheDocument();
    });

    // Mock next page load
    mockApiService.getConversations.mockResolvedValueOnce({
      data: [mockConversations[2]],
      pagination: { page: 2, limit: 2, total: 3, totalPages: 2 }
    });

    // Simulate scroll to bottom
    const scrollContainer = screen.getByTestId('conversation-list-container');
    fireEvent.scroll(scrollContainer, { target: { scrollTop: 1000 } });

    await waitFor(() => {
      expect(screen.getByText('João Oliveira')).toBeInTheDocument();
    });

    expect(mockApiService.getConversations).toHaveBeenCalledWith({
      page: 2,
      limit: 20
    });
  });

  it('sorts conversations by priority and last message time', async () => {
    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      const conversationElements = screen.getAllByTestId(/^conversation-/);
      
      // Should be ordered: High priority first, then by last message time
      expect(conversationElements[0]).toHaveAttribute('data-testid', `conversation-${mockConversations[0].id}`);
      expect(conversationElements[1]).toHaveAttribute('data-testid', `conversation-${mockConversations[1].id}`);
    });
  });

  it('shows real-time updates via WebSocket', async () => {
    const mockWebSocket = {
      on: jest.fn(),
      off: jest.fn(),
      emit: jest.fn()
    };

    // Mock WebSocket context
    jest.doMock('@/contexts/WebSocketContext', () => ({
      useWebSocket: () => ({
        socket: mockWebSocket,
        isConnected: true
      })
    }));

    render(
      <TestWrapper>
        <ConversationList />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Silva')).toBeInTheDocument();
    });

    // Simulate new message event
    const messageHandler = mockWebSocket.on.mock.calls.find(
      call => call[0] === 'conversation:updated'
    )[1];

    const updatedConversation = {
      ...mockConversations[0],
      unreadCount: 3,
      lastMessage: 'New message received!',
      lastMessageAt: new Date().toISOString()
    };

    messageHandler(updatedConversation);

    await waitFor(() => {
      expect(screen.getByText('New message received!')).toBeInTheDocument();
      expect(screen.getByText('3')).toBeInTheDocument(); // New unread count
    });
  });
});